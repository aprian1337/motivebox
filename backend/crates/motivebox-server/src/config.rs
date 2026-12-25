use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use motivebox_core::domain::ProviderVoiceRef;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::levels::{Level, Work};
use motivebox_core::providers::{Effort, ModelUse};
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;

use crate::providers::built_in;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeploymentMode {
    Local,
    Cloud,
}

impl DeploymentMode {
    pub fn parse(raw: &str) -> Result<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "local" => Ok(Self::Local),
            "cloud" => Ok(Self::Cloud),
            other => Err(MotiveboxError::Validation(format!(
                "invalid MOTIVEBOX_MODE '{other}' (expected 'local' or 'cloud')"
            ))),
        }
    }

    pub fn is_local(self) -> bool {
        matches!(self, Self::Local)
    }
}

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub mode: DeploymentMode,
    pub bind_addr: String,
    /// Where the Studio is served, e.g. `https://app.motivebox.com`. Also the origin its requests
    /// must come from.
    pub public_base_url: String,
    /// Where the operations console is served.
    pub admin_base_url: String,
    /// Reachable from internal sibling containers (e.g. `http://motivebox-server:8080` in Docker Compose).
    pub internal_base_url: String,
    pub database_url: SecretString,
    pub local_media_dir: PathBuf,
    pub media_signing_secret: SecretString,
    /// Folder holding the bundled `audio/` and `cast/` libraries registered as assets on boot.
    pub bundled_assets_dir: PathBuf,
    pub renderer_base_url: String,
    pub renderer_hmac_secret: SecretString,
    pub providers_config_path: PathBuf,
    pub providers: ProvidersConfig,
    // Cloud S3 / R2 storage settings (optional in Local mode)
    pub r2_endpoint: Option<String>,
    pub r2_bucket: Option<String>,
    pub r2_access_key_id: Option<String>,
    pub r2_secret_access_key: Option<SecretString>,
    // Optional provider API keys from environment (Phase 0 local / Managed pool)
    pub openrouter_api_key: Option<SecretString>,
    /// Overrides the OpenRouter endpoint, e.g. for `scripts/dev/mock-openrouter.mjs`.
    pub openrouter_base_url: Option<String>,
    pub elevenlabs_api_key: Option<SecretString>,
    pub openai_compat_api_key: Option<SecretString>,
    /// Encrypts provider keys and authenticator secrets. Required in cloud mode.
    pub vault_key: Option<SecretString>,
    /// Whether anyone may create an account, or only people with an invitation.
    pub open_signup: bool,
    /// Payments through Midtrans. Without a key nothing can be bought.
    pub midtrans_server_key: Option<SecretString>,
    pub midtrans_production: bool,
    /// Overrides the endpoint, e.g. for `scripts/dev/mock-services.mjs`.
    pub midtrans_base_url: Option<String>,
    /// Payments in dollars through Dodo Payments. All three are needed together.
    pub dodo_api_key: Option<SecretString>,
    pub dodo_webhook_secret: Option<SecretString>,
    pub dodo_product_id: Option<String>,
    pub dodo_live: bool,
    pub dodo_base_url: Option<String>,
    /// Email through Resend. Without a key, messages wait in the outbox.
    pub resend_api_key: Option<SecretString>,
    pub resend_base_url: Option<String>,
    /// Sender, e.g. `Motivebox <halo@motivebox.com>`.
    pub email_from: String,
    /// Uploads to YouTube through a Google OAuth client. Needs `vault_key` too.
    pub google_client_id: Option<String>,
    pub google_client_secret: Option<SecretString>,
    /// Overrides Google's addresses, e.g. for `scripts/dev/mock-services.mjs`.
    pub google_base_url: Option<String>,
    /// Stands in for Telegram on this computer.
    pub telegram_base_url: Option<String>,
    /// Free stock libraries for camera footage, beside the open archives that need no key.
    pub pexels_api_key: Option<SecretString>,
    pub pixabay_api_key: Option<SecretString>,
    /// An address or a page that Wikimedia can turn to when this server asks too much.
    pub footage_contact: Option<String>,
    /// Overrides both addresses, e.g. for `scripts/dev/mock-services.mjs`.
    pub footage_base_url: Option<String>,
    /// Lets a debug build in cloud mode talk to a provider stand-in on this machine.
    allow_private_providers: bool,
    /// Carries live progress between several servers. Without it PostgreSQL does.
    pub valkey_url: Option<SecretString>,
    /// Jobs worked on at the same time.
    pub worker_concurrency: usize,
}

impl AppConfig {
    pub fn from_env() -> Result<Self> {
        let mode = DeploymentMode::parse(
            &env::var("MOTIVEBOX_MODE").unwrap_or_else(|_| "local".to_string()),
        )?;

        let bind_addr =
            env::var("MOTIVEBOX_BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".to_string());
        let public_base_url =
            env::var("MOTIVEBOX_PUBLIC_BASE_URL").unwrap_or_else(|_| format!("http://{bind_addr}"));
        let public_base_url = public_base_url.trim_end_matches('/').to_string();
        let admin_base_url = env::var("MOTIVEBOX_ADMIN_BASE_URL")
            .unwrap_or_default()
            .trim_end_matches('/')
            .to_string();
        let internal_base_url =
            env::var("MOTIVEBOX_INTERNAL_BASE_URL").unwrap_or_else(|_| public_base_url.clone());
        let database_url = env::var("DATABASE_URL").unwrap_or_else(|_| {
            "postgres://motivebox:motivebox_local@127.0.0.1:5432/motivebox".to_string()
        });
        let local_media_dir = PathBuf::from(
            env::var("LOCAL_MEDIA_DIR").unwrap_or_else(|_| "./data/media".to_string()),
        );
        let media_signing_secret = env::var("MEDIA_SIGNING_SECRET").unwrap_or_else(|_| {
            if mode.is_local() {
                "dev-local-media-signing-secret-32c".to_string()
            } else {
                String::new()
            }
        });
        let renderer_hmac_secret = env::var("RENDERER_HMAC_SECRET").unwrap_or_else(|_| {
            if mode.is_local() {
                "dev-local-renderer-hmac-secret-32c".to_string()
            } else {
                String::new()
            }
        });

        validate_cloud_secrets(mode, &media_signing_secret, &renderer_hmac_secret)?;

        let renderer_base_url =
            env::var("RENDERER_BASE_URL").unwrap_or_else(|_| "http://127.0.0.1:4001".to_string());
        let providers_config_path = PathBuf::from(
            env::var("MOTIVEBOX_PROVIDERS_CONFIG")
                .unwrap_or_else(|_| "config/providers.local.toml".to_string()),
        );
        let mut providers = ProvidersConfig::load_or_default(&providers_config_path)?;
        if let Some(provider) = non_empty_env("VOICE_PROVIDER") {
            providers.routing.voice.provider = provider;
        }

        let openai_compat_key_env = providers
            .endpoints
            .openai_compat
            .as_ref()
            .and_then(|e| e.api_key_env.clone())
            .unwrap_or_else(|| "OPENAI_API_KEY".to_string());

        Ok(Self {
            mode,
            bind_addr,
            public_base_url,
            admin_base_url,
            internal_base_url,
            database_url: SecretString::from(database_url),
            local_media_dir,
            media_signing_secret: SecretString::from(media_signing_secret),
            bundled_assets_dir: PathBuf::from(
                env::var("MOTIVEBOX_ASSETS_DIR").unwrap_or_else(|_| "./assets".to_string()),
            ),
            renderer_base_url,
            renderer_hmac_secret: SecretString::from(renderer_hmac_secret),
            providers_config_path,
            providers,
            r2_endpoint: non_empty_env("R2_ENDPOINT"),
            r2_bucket: non_empty_env("R2_BUCKET"),
            r2_access_key_id: non_empty_env("R2_ACCESS_KEY_ID"),
            r2_secret_access_key: non_empty_env("R2_SECRET_ACCESS_KEY").map(SecretString::from),
            openrouter_base_url: non_empty_env("OPENROUTER_BASE_URL"),
            openrouter_api_key: non_empty_env("OPENROUTER_API_KEY").map(SecretString::from),
            elevenlabs_api_key: non_empty_env("ELEVENLABS_API_KEY").map(SecretString::from),
            openai_compat_api_key: non_empty_env(&openai_compat_key_env).map(SecretString::from),
            vault_key: non_empty_env("VAULT_KEY").map(SecretString::from),
            open_signup: match non_empty_env("MOTIVEBOX_SIGNUP").as_deref() {
                Some("open") => true,
                None | Some("invite") => false,
                Some(other) => {
                    return Err(MotiveboxError::Validation(format!(
                        "invalid MOTIVEBOX_SIGNUP '{other}' (expected 'open' or 'invite')"
                    )));
                }
            },
            midtrans_server_key: non_empty_env("MIDTRANS_SERVER_KEY").map(SecretString::from),
            midtrans_production: non_empty_env("MIDTRANS_PRODUCTION").as_deref() == Some("true"),
            midtrans_base_url: non_empty_env("MIDTRANS_BASE_URL"),
            dodo_api_key: non_empty_env("DODO_API_KEY").map(SecretString::from),
            dodo_webhook_secret: non_empty_env("DODO_WEBHOOK_SECRET").map(SecretString::from),
            dodo_product_id: non_empty_env("DODO_PRODUCT_ID"),
            dodo_live: non_empty_env("DODO_LIVE").as_deref() == Some("true"),
            dodo_base_url: non_empty_env("DODO_BASE_URL"),
            valkey_url: non_empty_env("VALKEY_URL").map(SecretString::from),
            resend_api_key: non_empty_env("RESEND_API_KEY").map(SecretString::from),
            resend_base_url: non_empty_env("RESEND_BASE_URL"),
            email_from: non_empty_env("EMAIL_FROM").unwrap_or_default(),
            google_client_id: non_empty_env("GOOGLE_CLIENT_ID"),
            google_client_secret: non_empty_env("GOOGLE_CLIENT_SECRET").map(SecretString::from),
            google_base_url: non_empty_env("GOOGLE_BASE_URL"),
            telegram_base_url: non_empty_env("TELEGRAM_BASE_URL"),
            pexels_api_key: non_empty_env("PEXELS_API_KEY").map(SecretString::from),
            pixabay_api_key: non_empty_env("PIXABAY_API_KEY").map(SecretString::from),
            footage_contact: non_empty_env("FOOTAGE_CONTACT"),
            footage_base_url: non_empty_env("FOOTAGE_BASE_URL"),
            allow_private_providers: cfg!(debug_assertions)
                && non_empty_env("MOTIVEBOX_ALLOW_PRIVATE_PROVIDERS").is_some(),
            worker_concurrency: non_empty_env("MOTIVEBOX_WORKER_CONCURRENCY")
                .and_then(|value| value.parse().ok())
                .unwrap_or(if mode.is_local() { 1 } else { 4 })
                .clamp(1, 32),
        })
    }

    /// The network rules for calls to AI providers.
    pub fn provider_network(&self) -> DeploymentMode {
        if self.allow_private_providers {
            DeploymentMode::Local
        } else {
            self.mode
        }
    }

    pub fn ensure_boot_safety(&self) -> Result<()> {
        if !self.mode.is_local() {
            for (name, url) in [
                ("MOTIVEBOX_PUBLIC_BASE_URL", &self.public_base_url),
                ("MOTIVEBOX_ADMIN_BASE_URL", &self.admin_base_url),
            ] {
                // Sign-in cookies are only sent over HTTPS. Browsers treat localhost as safe too.
                if !url.starts_with("https://") && !url.starts_with("http://localhost") {
                    return Err(MotiveboxError::Validation(format!(
                        "{name} must be an https:// address in cloud mode"
                    )));
                }
            }
            if self.public_base_url == self.admin_base_url {
                return Err(MotiveboxError::Validation(
                    "the operations console needs an address of its own".to_string(),
                ));
            }
            if self.resend_api_key.is_some() && self.email_from.is_empty() {
                return Err(MotiveboxError::Validation(
                    "EMAIL_FROM is required with RESEND_API_KEY".to_string(),
                ));
            }
            if self.open_signup && self.resend_api_key.is_none() {
                return Err(MotiveboxError::Validation(
                    "MOTIVEBOX_SIGNUP=open needs RESEND_API_KEY, to confirm email addresses"
                        .to_string(),
                ));
            }
            if self.vault_key.is_none() {
                return Err(MotiveboxError::Validation(
                    "VAULT_KEY is required in cloud mode (openssl rand -base64 32)".to_string(),
                ));
            }
        }
        if self.google_client_id.is_some() && self.vault_key.is_none() {
            return Err(MotiveboxError::Validation(
                "GOOGLE_CLIENT_ID needs VAULT_KEY, to encrypt the connected channels".to_string(),
            ));
        }
        if self.media_signing_secret.expose_secret() == self.renderer_hmac_secret.expose_secret() {
            return Err(MotiveboxError::Validation(
                "MEDIA_SIGNING_SECRET and RENDERER_HMAC_SECRET must be distinct".to_string(),
            ));
        }
        Ok(())
    }
}

pub fn validate_cloud_secrets(
    mode: DeploymentMode,
    media_signing_secret: &str,
    renderer_hmac_secret: &str,
) -> Result<()> {
    if !mode.is_local() {
        if media_signing_secret.len() < 32 || renderer_hmac_secret.len() < 32 {
            return Err(MotiveboxError::Validation(
                "MEDIA_SIGNING_SECRET and RENDERER_HMAC_SECRET must be >= 32 characters in cloud mode"
                    .to_string(),
            ));
        }
        if media_signing_secret == renderer_hmac_secret {
            return Err(MotiveboxError::Validation(
                "MEDIA_SIGNING_SECRET and RENDERER_HMAC_SECRET must be distinct in cloud mode"
                    .to_string(),
            ));
        }
    }
    Ok(())
}

fn non_empty_env(key: &str) -> Option<String> {
    env::var(key).ok().filter(|v| !v.trim().is_empty())
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct ProvidersConfig {
    pub routing: RoutingConfig,
    #[serde(default)]
    pub endpoints: EndpointsConfig,
}

impl ProvidersConfig {
    pub fn load_or_default(path: &Path) -> Result<Self> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let raw = fs::read_to_string(path).map_err(|err| {
            MotiveboxError::Validation(format!(
                "failed to read providers config '{}': {err}",
                path.display()
            ))
        })?;
        toml::from_str(&raw).map_err(|err| {
            MotiveboxError::Validation(format!(
                "failed to parse providers config '{}': {err}",
                path.display()
            ))
        })
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct RoutingConfig {
    pub research: ResearchRouting,
    pub levels: LevelModels,
    /// The level of each kind of work when nobody chooses one.
    pub work: BTreeMap<Work, Level>,
    pub image: ImageRouting,
    pub video: VideoRouting,
    pub voice: VoiceRouting,
}

impl RoutingConfig {
    pub fn usual_level(&self, work: Work) -> Level {
        self.work.get(&work).copied().unwrap_or(work.usual_level())
    }
}

pub const OPENROUTER: &str = "openrouter";

fn openrouter() -> String {
    OPENROUTER.to_string()
}

/// The text model of one level, and the one that takes over when it does not answer.
#[derive(Debug, Clone, Deserialize)]
pub struct LevelModel {
    #[serde(default = "openrouter")]
    pub provider: String,
    pub model: String,
    #[serde(default = "openrouter")]
    pub backup_provider: String,
    pub backup_model: Option<String>,
    /// Without one the model decides how long it thinks.
    pub effort: Option<Effort>,
    /// How dear it is compared with the other levels. Only the proportions count.
    pub weight: u32,
}

impl LevelModel {
    fn new(model: &str, backup: &str, effort: Effort, weight: u32) -> Self {
        Self {
            provider: openrouter(),
            model: model.to_string(),
            backup_provider: openrouter(),
            backup_model: Some(backup.to_string()),
            effort: Some(effort),
            weight,
        }
    }

    pub fn main(&self) -> ModelUse {
        ModelUse {
            model: self.model.clone(),
            effort: self.effort,
        }
    }

    pub fn backup(&self) -> Option<ModelUse> {
        Some(ModelUse {
            model: self.backup_model.clone()?,
            effort: self.effort,
        })
    }
}

/// Chosen in December 2026 by price and by what they are good at. Each backup is of another maker,
/// so that both are rarely down together.
#[derive(Debug, Clone, Deserialize)]
#[serde(default)]
pub struct LevelModels {
    pub saver: LevelModel,
    pub balanced: LevelModel,
    pub smart: LevelModel,
    pub best: LevelModel,
}

impl Default for LevelModels {
    fn default() -> Self {
        let sol = "openai/gpt-6.2-sol";
        Self {
            saver: LevelModel::new(
                "deepseek/deepseek-v4.1-flash-1214",
                "anthropic/claude-haiku-5.5",
                Effort::Low,
                25,
            ),
            balanced: LevelModel::new("google/gemini-helium", sol, Effort::Low, 75),
            smart: LevelModel::new("anthropic/claude-sonnet-5.6", sol, Effort::Medium, 100),
            best: LevelModel::new(
                "anthropic/claude-opus-5.6",
                "google/gemini-4-neon",
                Effort::Medium,
                200,
            ),
        }
    }
}

impl LevelModels {
    pub fn get(&self, level: Level) -> &LevelModel {
        match level {
            Level::Saver => &self.saver,
            Level::Balanced => &self.balanced,
            Level::Smart => &self.smart,
            Level::Best => &self.best,
        }
    }

    pub fn get_mut(&mut self, level: Level) -> &mut LevelModel {
        match level {
            Level::Saver => &mut self.saver,
            Level::Balanced => &mut self.balanced,
            Level::Smart => &mut self.smart,
            Level::Best => &mut self.best,
        }
    }
}

/// Makes the clips behind scenes. Prices in `BillableOperation::SceneClip` assume this model.
#[derive(Debug, Clone, Deserialize)]
pub struct VideoRouting {
    pub provider: String,
    pub model: String,
    pub resolution: String,
    /// The lengths the model can make, shortest first.
    pub seconds: Vec<u32>,
}

impl Default for VideoRouting {
    fn default() -> Self {
        Self {
            provider: "openrouter".to_string(),
            model: "google/veo-3.1-lite".to_string(),
            resolution: "720p".to_string(),
            seconds: vec![4, 6, 8],
        }
    }
}

impl VideoRouting {
    /// The shortest clip that covers a scene, or else the longest there is.
    pub fn seconds_for(&self, scene_ms: u32) -> u32 {
        let covers = |seconds: &&u32| **seconds * 1000 >= scene_ms;
        *self
            .seconds
            .iter()
            .find(covers)
            .or(self.seconds.last())
            .unwrap_or(&4)
    }
}

/// Draws characters. The model must support transparent backgrounds and reference images.
#[derive(Debug, Clone, Deserialize)]
pub struct ImageRouting {
    pub provider: String,
    pub model: String,
    pub quality: String,
}

impl Default for ImageRouting {
    fn default() -> Self {
        Self {
            provider: "openrouter".to_string(),
            model: "openai/gpt-image-2.6-sunburst".to_string(),
            quality: "medium".to_string(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct ResearchRouting {
    pub search_provider: String,
}

impl Default for ResearchRouting {
    fn default() -> Self {
        Self {
            search_provider: "openrouter_exa".to_string(),
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct VoiceRouting {
    pub provider: String,
    pub model: String,
    pub voice_id: String,
    pub align_provider: Option<String>,
    pub align_model: Option<String>,
    pub fallback_provider: Option<String>,
    pub fallback_model: Option<String>,
}

impl Default for VoiceRouting {
    fn default() -> Self {
        Self {
            provider: built_in::BUILT_IN_VOICE.to_string(),
            model: "elevenlabs/eleven-v4".to_string(),
            voice_id: "george".to_string(),
            align_provider: Some("openrouter_stt".to_string()),
            align_model: Some("elevenlabs/scribe-v2".to_string()),
            fallback_provider: Some("openrouter_tts".to_string()),
            fallback_model: Some("elevenlabs/eleven-v4-turbo".to_string()),
        }
    }
}

impl VoiceRouting {
    /// The voice a project asks for. What it leaves out comes from this server: `provider` when it
    /// asks for nothing, and `model` and `voice_id` for the voices of an AI provider.
    pub fn voice(
        &self,
        provider: Option<&str>,
        model: Option<&str>,
        voice: Option<&str>,
    ) -> ProviderVoiceRef {
        let given = |value: Option<&str>| {
            value
                .map(str::trim)
                .filter(|v| !v.is_empty() && *v != "default")
                .map(str::to_string)
        };
        let (model, voice) = (given(model), given(voice));
        let provider = given(provider).unwrap_or_else(|| {
            // Whoever named a model or a voice did not mean the built-in one.
            match &self.fallback_provider {
                Some(paid) if model.is_some() || voice.is_some() => paid.clone(),
                _ => self.provider.clone(),
            }
        });
        let built_in = provider == built_in::BUILT_IN_VOICE;
        let or = |value: Option<String>, own: &str, routed: &str| {
            value.unwrap_or_else(|| if built_in { own } else { routed }.to_string())
        };
        ProviderVoiceRef {
            model_id: or(model, built_in::MODEL, &self.model),
            voice_id: or(voice, built_in::DEFAULT_VOICE, &self.voice_id),
            provider,
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct EndpointsConfig {
    pub openai_compat: Option<OpenAiCompatEndpointConfig>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct OpenAiCompatEndpointConfig {
    pub base_url: String,
    pub api_key_env: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_checked_in_providers_local_toml() {
        let path =
            PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../config/providers.local.toml");
        let cfg = ProvidersConfig::load_or_default(&path).expect("valid providers.local.toml");
        assert_eq!(cfg.routing.research.search_provider, "openrouter_exa");
        // The file repeats what the server does without it, for people who want to change it.
        let own = RoutingConfig::default();
        for level in Level::ALL {
            let (said, usual) = (cfg.routing.levels.get(level), own.levels.get(level));
            assert_eq!(format!("{said:?}"), format!("{usual:?}"));
        }
        for work in Work::ALL {
            assert_eq!(cfg.routing.work.get(&work), Some(&work.usual_level()));
        }
        let voice = &cfg.routing.voice;
        let of = |provider, model, voice_id| {
            let found = voice.voice(provider, model, voice_id);
            (found.provider, found.model_id, found.voice_id)
        };
        let is = |provider: &str, model: &str, voice: &str| {
            (provider.to_string(), model.to_string(), voice.to_string())
        };
        // Nobody pays for a voice they did not choose.
        let free = is("motivebox_voice", "supertonic-3", "m1");
        assert_eq!(of(None, None, None), free);
        assert_eq!(of(Some("default"), Some(" "), None), free);
        assert_eq!(
            of(Some("openrouter_tts"), None, None),
            is("openrouter_tts", "elevenlabs/eleven-v4", "george")
        );
        assert_eq!(
            of(None, None, Some("sarah")),
            is("openrouter_tts", "elevenlabs/eleven-v4", "sarah")
        );
        assert_eq!(
            cfg.routing.voice.align_provider.as_deref(),
            Some("openrouter_stt")
        );
    }

    #[test]
    fn cloud_secrets_must_be_distinct_and_long() {
        let same = "a".repeat(32);
        assert!(validate_cloud_secrets(DeploymentMode::Cloud, &same, &same).is_err());
        assert!(validate_cloud_secrets(DeploymentMode::Cloud, "short", &"b".repeat(32)).is_err());
        assert!(
            validate_cloud_secrets(DeploymentMode::Cloud, &"a".repeat(32), &"b".repeat(32)).is_ok()
        );
    }
}
