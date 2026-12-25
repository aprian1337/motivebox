//! The accounts and choices that operators enter in the console, on top of the ones this server was
//! started with. Whatever is saved works at once, without a restart, and on every server.

use std::collections::BTreeMap;
use std::sync::{Arc, PoisonError, RwLock};
use std::time::Duration;

use chrono::{DateTime, Utc};
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::levels::{Level, Work};
use motivebox_core::providers::{Effort, ModelUse};
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use sqlx::PgPool;
use tokio::sync::{Mutex, watch};
use tracing::{error, info};
use utoipa::ToSchema;

use crate::auth::db_error;
use crate::config::{AppConfig, OPENROUTER, RoutingConfig};
use crate::email::Mailer;
use crate::footage::Footage;
use crate::payments::Gateways;
use crate::providers::{
    KeyProvider, ModelChoice, ProviderRegistry, check_provider_key, list_models,
};
use crate::tenancy::as_system;
use crate::vault::{Sealed, Vault};

/// How soon the other servers notice what one of them saved.
const LOOK_EVERY: Duration = Duration::from_secs(5);
const MAX_VALUE_CHARS: usize = 500;

pub type Values = BTreeMap<String, String>;

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, serde::Serialize, Deserialize, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Service {
    Openrouter,
    Models,
    Elevenlabs,
    Footage,
    Midtrans,
    Dodo,
    Resend,
    Signup,
}

pub struct Field {
    pub name: &'static str,
    /// Never shown again after it is saved.
    pub secret: bool,
    pub required: bool,
}

const fn secret(name: &'static str) -> Field {
    Field {
        name,
        secret: true,
        required: true,
    }
}
const fn text(name: &'static str) -> Field {
    Field {
        name,
        secret: false,
        required: true,
    }
}
const fn optional(field: Field) -> Field {
    Field {
        required: false,
        ..field
    }
}

impl Service {
    pub const ALL: [Self; 8] = [
        Self::Openrouter,
        Self::Models,
        Self::Elevenlabs,
        Self::Footage,
        Self::Midtrans,
        Self::Dodo,
        Self::Resend,
        Self::Signup,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Openrouter => "openrouter",
            Self::Models => "models",
            Self::Elevenlabs => "elevenlabs",
            Self::Footage => "footage",
            Self::Midtrans => "midtrans",
            Self::Dodo => "dodo",
            Self::Resend => "resend",
            Self::Signup => "signup",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|service| service.as_str() == raw)
    }

    pub fn fields(self) -> &'static [Field] {
        const KEY: &[Field] = &[secret("api_key")];
        // In the order of `Level::ALL` and `Work::ALL`.
        const MODELS: &[Field] = &[
            text("saver_model"),
            text("saver_backup"),
            text("saver_effort"),
            text("saver_weight"),
            text("balanced_model"),
            text("balanced_backup"),
            text("balanced_effort"),
            text("balanced_weight"),
            text("smart_model"),
            text("smart_backup"),
            text("smart_effort"),
            text("smart_weight"),
            text("best_model"),
            text("best_backup"),
            text("best_effort"),
            text("best_weight"),
            text("ideas"),
            text("research"),
            text("script"),
            text("scenes"),
            text("translation"),
            text("edits"),
            text("footage"),
            text("drawing"),
            text("publishing"),
            text("checks"),
            text("image_quality"),
        ];
        const FOOTAGE: &[Field] = &[
            optional(secret("pexels_key")),
            optional(secret("pixabay_key")),
            optional(text("contact")),
        ];
        const MIDTRANS: &[Field] = &[secret("server_key"), text("live")];
        const DODO: &[Field] = &[
            secret("api_key"),
            secret("webhook_secret"),
            text("product_id"),
            text("live"),
        ];
        const RESEND: &[Field] = &[secret("api_key"), text("from")];
        const SIGNUP: &[Field] = &[text("open")];
        match self {
            Self::Openrouter | Self::Elevenlabs => KEY,
            Self::Models => MODELS,
            Self::Footage => FOOTAGE,
            Self::Midtrans => MIDTRANS,
            Self::Dodo => DODO,
            Self::Resend => RESEND,
            Self::Signup => SIGNUP,
        }
    }

    /// Ties the sealed values to their row.
    fn context(self) -> String {
        format!("platform/settings/{}", self.as_str())
    }

    /// What `config` says about this service.
    pub fn read(self, config: &AppConfig) -> Values {
        let open = |secret: &Option<SecretString>| {
            secret.as_ref().map(|key| key.expose_secret().to_string())
        };
        let yes_no = |on: bool| Some(on.to_string());
        let routing = &config.providers.routing;
        let values: Vec<Option<String>> = match self {
            Self::Openrouter => vec![open(&config.openrouter_api_key)],
            Self::Elevenlabs => vec![open(&config.elevenlabs_api_key)],
            Self::Models => read_models(routing),
            Self::Footage => vec![
                open(&config.pexels_api_key),
                open(&config.pixabay_api_key),
                config.footage_contact.clone(),
            ],
            Self::Midtrans => vec![
                open(&config.midtrans_server_key),
                yes_no(config.midtrans_production),
            ],
            Self::Dodo => vec![
                open(&config.dodo_api_key),
                open(&config.dodo_webhook_secret),
                config.dodo_product_id.clone(),
                yes_no(config.dodo_live),
            ],
            Self::Resend => vec![
                open(&config.resend_api_key),
                Some(config.email_from.clone()).filter(|from| !from.is_empty()),
            ],
            Self::Signup => vec![yes_no(config.open_signup)],
        };
        self.fields()
            .iter()
            .zip(values)
            .filter_map(|(field, value)| Some((field.name.to_string(), value?)))
            .collect()
    }

    /// Puts `values` in the place of what `config` said about this service.
    fn write(self, values: &Values, config: &mut AppConfig) {
        let text = |name: &str| values.get(name).cloned();
        let secret = |name: &str| text(name).map(SecretString::from);
        let on = |name: &str| values.get(name).is_some_and(|value| value == "true");
        match self {
            Self::Openrouter => config.openrouter_api_key = secret("api_key"),
            Self::Elevenlabs => config.elevenlabs_api_key = secret("api_key"),
            Self::Models => write_models(values, &mut config.providers.routing),
            Self::Footage => {
                config.pexels_api_key = secret("pexels_key");
                config.pixabay_api_key = secret("pixabay_key");
                config.footage_contact = text("contact");
            }
            Self::Midtrans => {
                config.midtrans_server_key = secret("server_key");
                config.midtrans_production = on("live");
            }
            Self::Dodo => {
                config.dodo_api_key = secret("api_key");
                config.dodo_webhook_secret = secret("webhook_secret");
                config.dodo_product_id = text("product_id");
                config.dodo_live = on("live");
            }
            Self::Resend => {
                config.resend_api_key = secret("api_key");
                config.email_from = text("from").unwrap_or_default();
            }
            Self::Signup => config.open_signup = on("open"),
        }
    }

    pub fn is_on(self, config: &AppConfig) -> bool {
        match self {
            Self::Openrouter => config.openrouter_api_key.is_some(),
            // There is always a model for everything.
            Self::Models => true,
            Self::Elevenlabs => config.elevenlabs_api_key.is_some(),
            Self::Footage => config.pexels_api_key.is_some() || config.pixabay_api_key.is_some(),
            Self::Midtrans => config.midtrans_server_key.is_some(),
            Self::Dodo => config.dodo_api_key.is_some(),
            Self::Resend => config.resend_api_key.is_some(),
            Self::Signup => config.open_signup,
        }
    }
}

/// Said instead of an effort when the model decides how long it thinks.
const AUTO: &str = "auto";

fn read_models(routing: &RoutingConfig) -> Vec<Option<String>> {
    let mut values = Vec::new();
    for level in Level::ALL {
        let set = routing.levels.get(level);
        values.push(Some(set.model.clone()));
        values.push(set.backup_model.clone());
        values.push(Some(set.effort.map_or(AUTO, Effort::as_str).to_string()));
        values.push(Some(set.weight.to_string()));
    }
    for work in Work::ALL {
        values.push(Some(routing.usual_level(work).as_str().to_string()));
    }
    values.push(Some(routing.image.quality.clone()));
    values
}

/// Leaves the server's own choice where nothing was chosen. A model means OpenRouter.
fn write_models(values: &Values, routing: &mut RoutingConfig) {
    for level in Level::ALL {
        let of = |part: &str| values.get(&format!("{}_{part}", level.as_str()));
        let set = routing.levels.get_mut(level);
        if let Some(model) = of("model").filter(|model| **model != set.model) {
            set.provider = OPENROUTER.to_string();
            set.model.clone_from(model);
        }
        if let Some(model) = of("backup").filter(|model| Some(*model) != set.backup_model.as_ref())
        {
            set.backup_provider = OPENROUTER.to_string();
            set.backup_model = Some(model.clone());
        }
        if let Some(effort) = of("effort") {
            set.effort = Effort::parse(effort);
        }
        if let Some(weight) = of("weight").and_then(|weight| weight.parse().ok()) {
            set.weight = weight;
        }
    }
    for work in Work::ALL {
        if let Some(level) = values
            .get(work.as_str())
            .and_then(|name| Level::parse(name))
        {
            routing.work.insert(work, level);
        }
    }
    if let Some(quality) = values.get("image_quality") {
        routing.image.quality.clone_from(quality);
    }
}

/// Everything that follows from the settings of this moment.
pub struct Live {
    /// The server's settings with the console's on top.
    pub config: Arc<AppConfig>,
    /// The providers that Motivebox pays for.
    pub managed: ProviderRegistry,
    pub gateways: Gateways,
    pub footage: Footage,
    pub mailer: Option<Mailer>,
    /// The rows this was made from, to notice a change.
    rows: Vec<(String, DateTime<Utc>)>,
    pub saved: BTreeMap<Service, Saved>,
}

/// Who entered a service in the console.
#[derive(Clone)]
pub struct Saved {
    pub by: String,
    pub at: DateTime<Utc>,
    /// The vault could not open it, so the server's own settings count.
    pub unreadable: bool,
}

impl Live {
    fn new(config: AppConfig) -> Result<Self> {
        let config = Arc::new(config);
        Ok(Self {
            managed: ProviderRegistry::from_config(&config)?,
            gateways: Gateways::from_config(&config)?,
            footage: Footage::from_config(&config)?,
            mailer: Mailer::from_config(&config)?,
            config,
            rows: Vec::new(),
            saved: BTreeMap::new(),
        })
    }
}

type Row = (String, Vec<u8>, Vec<u8>, String, DateTime<Utc>);

struct Inner {
    /// What this server was started with.
    boot: Arc<AppConfig>,
    pool: PgPool,
    vault: Option<Vault>,
    live: RwLock<Arc<Live>>,
    loading: Mutex<()>,
}

#[derive(Clone)]
pub struct Settings(Arc<Inner>);

impl Settings {
    pub async fn load(boot: Arc<AppConfig>, pool: PgPool, vault: Option<Vault>) -> Result<Self> {
        let live = RwLock::new(Arc::new(Live::new(boot.as_ref().clone())?));
        let settings = Self(Arc::new(Inner {
            boot,
            pool,
            vault,
            live,
            loading: Mutex::new(()),
        }));
        settings.refresh().await?;
        Ok(settings)
    }

    pub fn now(&self) -> Arc<Live> {
        self.0
            .live
            .read()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    pub fn boot(&self) -> &AppConfig {
        &self.0.boot
    }

    /// Follows what other servers save.
    pub async fn follow(self, mut shutdown: watch::Receiver<bool>) {
        while !*shutdown.borrow() {
            tokio::select! {
                _ = tokio::time::sleep(LOOK_EVERY) => {}
                _ = shutdown.changed() => continue,
            }
            if let Err(err) = self.refresh().await {
                error!(error = %err, "could not look for new settings");
            }
        }
    }

    /// Takes over what is in the database, if it changed.
    pub async fn refresh(&self) -> Result<()> {
        let Some(vault) = &self.0.vault else {
            return Ok(());
        };
        let _one_at_a_time = self.0.loading.lock().await;
        let seen: Vec<(String, DateTime<Utc>)> = as_system(
            sqlx::query_as("SELECT service, updated_at FROM service_settings ORDER BY service")
                .fetch_all(&self.0.pool),
        )
        .await
        .map_err(db_error)?;
        if seen == self.now().rows {
            return Ok(());
        }
        let rows: Vec<Row> = as_system(
            sqlx::query_as(
                r#"
                SELECT service, nonce, ciphertext, updated_by, updated_at
                FROM service_settings ORDER BY service
                "#,
            )
            .fetch_all(&self.0.pool),
        )
        .await
        .map_err(db_error)?;

        let mut config = self.0.boot.as_ref().clone();
        let mut saved = BTreeMap::new();
        let stamps = rows.iter().map(|row| (row.0.clone(), row.4)).collect();
        for (name, nonce, ciphertext, by, at) in rows {
            let Some(service) = Service::parse(&name) else {
                continue;
            };
            let values = vault
                .open(&Sealed { nonce, ciphertext }, &service.context())
                .and_then(|plain| {
                    serde_json::from_slice::<Values>(&plain).map_err(|_| {
                        MotiveboxError::Internal("stored settings are damaged".to_string())
                    })
                });
            match &values {
                Ok(values) => service.write(values, &mut config),
                // One service that cannot be read must not stop the others, or the server.
                Err(err) => error!(service = name, error = %err, "settings from the console"),
            }
            let unreadable = values.is_err();
            saved.insert(service, Saved { by, at, unreadable });
        }
        let mut live = Live::new(config)?;
        live.rows = stamps;
        live.saved = saved;
        *self.0.live.write().unwrap_or_else(PoisonError::into_inner) = Arc::new(live);
        info!("settings from the console are in use");
        Ok(())
    }

    /// What this service would be after `changes`: a value replaces the one in use, an empty one
    /// removes it, and what is left out stays. None if nothing differs from the server's settings.
    pub async fn prepare(&self, service: Service, changes: Values) -> Result<Option<Values>> {
        let now = self.now();
        let mut values = service.read(&now.config);
        for (name, value) in changes {
            let field = service
                .fields()
                .iter()
                .find(|field| field.name == name)
                .ok_or_else(|| refused(format!("there is no setting '{name}'")))?;
            let value = value.trim();
            if value.is_empty() {
                values.remove(&name);
            } else {
                check_shape(service, field, value)?;
                values.insert(name, value.to_string());
            }
        }
        if service == Service::Models {
            // What was not chosen follows the server, also when that changes.
            let own = service.read(&self.0.boot);
            values.retain(|name, value| own.get(name) != Some(value));
            if values.is_empty() {
                return Ok(None);
            }
        } else {
            for field in service.fields() {
                if field.required && !values.contains_key(field.name) {
                    let name = field.name.replace('_', " ");
                    return Err(refused(format!("the {name} is missing")));
                }
            }
            if values.is_empty() {
                return Err(refused("nothing was entered".to_string()));
            }
        }
        let mut config = now.config.as_ref().clone();
        service.write(&values, &mut config);
        check(service, &config, &now.config).await?;
        Ok(Some(values))
    }

    /// Whether the rest still works when this service goes back to the server's settings.
    pub fn may_reset(&self, service: Service) -> Result<()> {
        let mut config = self.now().config.as_ref().clone();
        service.write(&service.read(&self.0.boot), &mut config);
        emails_for_sign_up(&config)
    }

    pub fn seal(&self, service: Service, values: &Values) -> Result<Sealed> {
        let vault = self
            .0
            .vault
            .as_ref()
            .ok_or_else(|| refused("the server has no VAULT_KEY".to_string()))?;
        let plain = serde_json::to_vec(values)
            .map_err(|err| MotiveboxError::Internal(format!("settings: {err}")))?;
        vault.seal(&plain, &service.context())
    }

    pub async fn models(&self) -> Result<Vec<ModelChoice>> {
        list_models(&self.0.boot).await
    }
}

fn refused(why: String) -> MotiveboxError {
    MotiveboxError::Validation(why)
}

fn check_shape(service: Service, field: &Field, value: &str) -> Result<()> {
    let name = field.name.replace('_', " ");
    if value.len() > MAX_VALUE_CHARS || value.chars().any(char::is_control) {
        return Err(refused(format!("the {name} is too long or has odd signs")));
    }
    if field.secret && (value.len() < 8 || !value.bytes().all(|b| b.is_ascii_graphic())) {
        return Err(refused(format!(
            "this does not look like a {name}, copy it again"
        )));
    }
    match (service, field.name) {
        (_, "live" | "open") if !matches!(value, "true" | "false") => {
            Err(refused(format!("{name} is either true or false")))
        }
        (Service::Models, name) => check_model_value(name, value),
        (_, "from") if !is_sender(value) => Err(refused(
            "a sender looks like Motivebox <hello@example.com>".to_string(),
        )),
        (_, "contact") if !(value.starts_with("https://") || value.contains('@')) => Err(refused(
            "the contact is an email address or a page that starts with https://".to_string(),
        )),
        _ => Ok(()),
    }
}

fn check_model_value(name: &str, value: &str) -> Result<()> {
    let is_work = Work::ALL.iter().any(|work| work.as_str() == name);
    let fits = if is_work {
        Level::parse(value).is_some()
    } else if name.ends_with("_effort") {
        value == AUTO || Effort::parse(value).is_some()
    } else if name.ends_with("_weight") {
        value
            .parse()
            .is_ok_and(|weight: u32| (1..=1000).contains(&weight))
    } else if name == "image_quality" {
        matches!(value, "low" | "medium" | "high")
    } else {
        true
    };
    if fits {
        return Ok(());
    }
    Err(refused(if name.ends_with("_weight") {
        "how dear a level is goes from 1 to 1000".to_string()
    } else {
        format!("'{value}' is no choice for {}", name.replace('_', " "))
    }))
}

fn is_sender(value: &str) -> bool {
    let address = match value.split_once('<') {
        Some((_, rest)) => match rest.strip_suffix('>') {
            Some(address) => address,
            None => return false,
        },
        None => value,
    };
    address.split_once('@').is_some_and(|(who, domain)| {
        !who.is_empty()
            && domain.contains('.')
            && !address.contains(|c: char| c.is_whitespace() || "<>,;".contains(c))
    })
}

fn emails_for_sign_up(config: &AppConfig) -> Result<()> {
    if config.open_signup && config.resend_api_key.is_none() {
        return Err(refused(
            "open sign-up needs Resend, to confirm email addresses".to_string(),
        ));
    }
    Ok(())
}

/// Asks the service itself whether it accepts what was entered. None of these costs anything.
async fn check(service: Service, config: &AppConfig, before: &AppConfig) -> Result<()> {
    emails_for_sign_up(config)?;
    match service {
        Service::Openrouter | Service::Elevenlabs => {
            let (provider, key) = if service == Service::Openrouter {
                (KeyProvider::Openrouter, &config.openrouter_api_key)
            } else {
                (KeyProvider::Elevenlabs, &config.elevenlabs_api_key)
            };
            let key = key
                .clone()
                .ok_or_else(|| refused("the key is missing".to_string()))?;
            check_provider_key(config, provider, key).await?;
        }
        Service::Models => {
            let changed: Vec<_> = Level::ALL
                .into_iter()
                .flat_map(|level| {
                    let (new, old) = (
                        config.providers.routing.levels.get(level),
                        before.providers.routing.levels.get(level),
                    );
                    let main = (new.main() != old.main()).then(|| new.main());
                    let backup = new.backup().filter(|_| new.backup() != old.backup());
                    [main, backup]
                })
                .flatten()
                .collect();
            if changed.is_empty() {
                return Ok(());
            }
            let known = list_models(config).await?;
            for ModelUse { model, effort } in changed {
                let Some(choice) = known.iter().find(|choice| choice.id == model) else {
                    return Err(refused(format!(
                        "OpenRouter has no model '{model}' that can fill in a form, pick one from the list"
                    )));
                };
                if let Some(effort) = effort.map(Effort::as_str)
                    && !choice.efforts.is_empty()
                    && !choice.efforts.iter().any(|known| known == effort)
                {
                    return Err(refused(format!(
                        "{} cannot think at '{effort}', it knows {}",
                        choice.name,
                        choice.efforts.join(", ")
                    )));
                }
            }
        }
        Service::Footage => Footage::from_config(config)?.check_keys().await?,
        Service::Midtrans => {
            if let Some(midtrans) = Gateways::from_config(config)?.midtrans {
                midtrans.check(config.midtrans_production).await?;
            }
        }
        Service::Dodo => {
            if let Some(dodo) = Gateways::from_config(config)?.dodo {
                dodo.check(config.dodo_live).await?;
            }
        }
        Service::Resend => {
            if let Some(mailer) = Mailer::from_config(config)? {
                mailer.check().await?;
            }
        }
        Service::Signup => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn values(pairs: &[(&str, &str)]) -> Values {
        pairs
            .iter()
            .map(|(name, value)| (name.to_string(), value.to_string()))
            .collect()
    }

    #[test]
    fn what_is_written_reads_back_the_same() {
        let empty = AppConfig::from_env().expect("config");
        for service in Service::ALL {
            let given: Values = service
                .fields()
                .iter()
                .map(|field| {
                    let value = match field.name {
                        "live" | "open" => "true".to_string(),
                        "image_quality" => "high".to_string(),
                        name if name.ends_with("_effort") => "high".to_string(),
                        name if name.ends_with("_weight") => "333".to_string(),
                        name if Work::ALL.iter().any(|work| work.as_str() == name) => {
                            "best".to_string()
                        }
                        name => format!("new-{name}"),
                    };
                    (field.name.to_string(), value)
                })
                .collect();
            let mut config = empty.clone();
            service.write(&given, &mut config);
            assert_eq!(service.read(&config), given, "{}", service.as_str());
            assert!(service.is_on(&config));
            for other in Service::ALL.into_iter().filter(|other| *other != service) {
                assert_eq!(other.read(&config), other.read(&empty));
            }
        }
    }

    #[test]
    fn a_model_that_was_not_chosen_stays() {
        let mut routing = RoutingConfig::default();
        let before = routing.levels.smart.clone();
        write_models(
            &values(&[
                ("smart_model", "a/b"),
                ("saver_effort", "auto"),
                ("script", "best"),
            ]),
            &mut routing,
        );
        assert_eq!(routing.levels.smart.model, "a/b");
        assert_eq!(routing.levels.smart.backup_model, before.backup_model);
        assert_eq!(routing.levels.smart.effort, before.effort);
        assert_eq!(routing.levels.saver.effort, None);
        assert_eq!(routing.usual_level(Work::Script), Level::Best);
        assert_eq!(
            routing.usual_level(Work::Scenes),
            Work::Scenes.usual_level()
        );
    }

    #[test]
    fn only_choices_that_exist_are_taken() {
        for (name, value) in [
            ("script", "smart"),
            ("smart_effort", "auto"),
            ("best_weight", "300"),
            ("image_quality", "low"),
            ("saver_model", "a/b"),
        ] {
            assert!(check_model_value(name, value).is_ok(), "{name} {value}");
        }
        for (name, value) in [
            ("script", "genius"),
            ("smart_effort", "max"),
            ("best_weight", "0"),
            ("best_weight", "-3"),
            ("image_quality", "4k"),
        ] {
            assert!(check_model_value(name, value).is_err(), "{name} {value}");
        }
    }

    #[test]
    fn senders_have_an_address() {
        for good in ["Motivebox <halo@example.com>", "halo@example.com"] {
            assert!(is_sender(good), "{good}");
        }
        for bad in [
            "Motivebox",
            "Motivebox <halo>",
            "a@b.c, d@e.f",
            "Motivebox <a@b.c",
        ] {
            assert!(!is_sender(bad), "{bad}");
        }
    }
}
