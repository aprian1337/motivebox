pub mod built_in;
pub mod elevenlabs;
pub mod openai_compat;
pub mod openrouter;

use std::collections::HashMap;
use std::sync::Arc;

use motivebox_core::domain::BillingMode;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    ImageGenProvider, SearchProvider, SttAlignProvider, TextLlmProvider, VideoGenProvider,
    VoiceTtsProvider,
};
use reqwest::StatusCode;
use secrecy::SecretString;
use serde::Deserialize;
use sqlx::PgPool;
use tracing::{error, warn};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::config::AppConfig;
use crate::providers::built_in::{BUILT_IN_VOICE, BuiltInVoice};
use crate::providers::elevenlabs::ElevenLabsDirectAdapter;
use crate::providers::openai_compat::OpenAiCompatAdapter;
use crate::providers::openrouter::{KeyBudget, OpenRouterClient, OpenRouterExaSearchAdapter};
use crate::settings::Settings;
use crate::vault::{Sealed, Vault};

pub use crate::providers::openrouter::ModelChoice;

/// Shared HTTP error classifier for all AI provider adapters.
pub(crate) fn map_provider_http_error(
    provider: &'static str,
    status: StatusCode,
    body: &str,
) -> MotiveboxError {
    let retryable = status == StatusCode::TOO_MANY_REQUESTS
        || status == StatusCode::REQUEST_TIMEOUT
        || status.is_server_error();
    let msg = format!("HTTP {status}: {}", truncate_utf8(body, 300));
    if retryable {
        MotiveboxError::provider_transient(provider, msg)
    } else {
        MotiveboxError::provider_permanent(provider, msg)
    }
}

/// Parses an LLM JSON response, gracefully stripping optional ```json code fences.
pub(crate) fn parse_llm_json(provider: &'static str, raw: &str) -> Result<serde_json::Value> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .and_then(|s| s.strip_suffix("```"))
        .map(str::trim)
        .unwrap_or(trimmed);

    serde_json::from_str(stripped).map_err(|err| {
        MotiveboxError::provider_permanent(
            provider,
            format!("LLM output was not valid JSON: {err}"),
        )
    })
}

/// Applies project Voice Bible pronunciation rules cleanly to spoken text.
pub(crate) fn apply_pronunciation_rules(text: &str, rules: &[(String, String)]) -> String {
    let mut out = text.to_string();
    for (term, replacement) in rules {
        if !term.is_empty() {
            out = out.replace(term, replacement);
        }
    }
    out
}

pub(crate) fn truncate_utf8(s: &str, max_len: usize) -> &str {
    if s.len() <= max_len {
        return s;
    }
    let mut end = max_len;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    &s[..end]
}

/// Providers a workspace can bring its own key for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum KeyProvider {
    Openrouter,
    Elevenlabs,
}

impl KeyProvider {
    pub fn parse(raw: &str) -> Option<Self> {
        [Self::Openrouter, Self::Elevenlabs]
            .into_iter()
            .find(|provider| provider.as_str() == raw)
    }

    /// Whose key an adapter such as `openrouter_tts` or `elevenlabs_direct` uses.
    pub fn of_adapter(provider_id: &str) -> Self {
        if provider_id.starts_with("elevenlabs") {
            Self::Elevenlabs
        } else {
            Self::Openrouter
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Openrouter => "openrouter",
            Self::Elevenlabs => "elevenlabs",
        }
    }
}

/// Ties an encrypted key to its row, see [`Vault::seal`].
pub fn credential_context(organization_id: Uuid, provider: KeyProvider) -> String {
    format!("{organization_id}/{}", provider.as_str())
}

/// Asks the provider who the key belongs to, which costs nothing.
pub async fn check_provider_key(
    config: &AppConfig,
    provider: KeyProvider,
    key: SecretString,
) -> Result<KeyBudget> {
    let budget = match provider {
        KeyProvider::Openrouter => openrouter_client(config, key)?.key_budget().await?,
        KeyProvider::Elevenlabs => ElevenLabsDirectAdapter::new(key, config.provider_network())?
            .key_is_valid()
            .await?
            .then(KeyBudget::default),
    };
    budget.ok_or_else(|| {
        MotiveboxError::Validation(format!(
            "{} did not accept this key",
            match provider {
                KeyProvider::Openrouter => "OpenRouter",
                KeyProvider::Elevenlabs => "ElevenLabs",
            }
        ))
    })
}

/// The key of the person who just agreed on OpenRouter's page.
pub async fn openrouter_key_from_code(
    config: &AppConfig,
    code: &str,
    code_verifier: &str,
) -> Result<SecretString> {
    let base = config.openrouter_base_url.as_deref();
    OpenRouterClient::key_from_code(base, code, code_verifier, config.provider_network()).await
}

pub async fn list_models(config: &AppConfig) -> Result<Vec<ModelChoice>> {
    let base = config.openrouter_base_url.as_deref();
    OpenRouterClient::models(base, config.provider_network()).await
}

fn openrouter_client(config: &AppConfig, key: SecretString) -> Result<OpenRouterClient> {
    let network = config.provider_network();
    match config.openrouter_base_url.as_deref() {
        Some(raw) => {
            let base = crate::security::validate_external_base_url(raw, network)?;
            OpenRouterClient::with_base_url(base, key, network)
        }
        None => OpenRouterClient::new(key, network),
    }
}

/// Finds the providers a call may use: Motivebox's keys, or only the organization's own. The
/// call's price decides which, and one never stands in for the other.
#[derive(Clone)]
pub struct ProviderAccess {
    settings: Settings,
    pool: PgPool,
    vault: Option<Vault>,
}

impl ProviderAccess {
    pub fn new(settings: Settings, pool: PgPool, vault: Option<Vault>) -> Self {
        Self {
            settings,
            pool,
            vault,
        }
    }

    pub fn managed(&self) -> ProviderRegistry {
        self.settings.now().managed.clone()
    }

    pub async fn registry(
        &self,
        organization_id: Uuid,
        mode: BillingMode,
    ) -> Result<ProviderRegistry> {
        if mode != BillingMode::Byok {
            return Ok(self.managed());
        }
        let db = |err: sqlx::Error| {
            error!(error = %err, "cannot read provider access");
            MotiveboxError::Internal("internal database error".to_string())
        };
        let vault = self
            .vault
            .as_ref()
            .ok_or_else(|| MotiveboxError::Internal("VAULT_KEY is not configured".to_string()))?;
        let rows: Vec<(String, Vec<u8>, Vec<u8>)> = sqlx::query_as(
            r#"
            SELECT provider, nonce, ciphertext FROM org_provider_credentials
            WHERE organization_id = $1
            "#,
        )
        .bind(organization_id)
        .fetch_all(&self.pool)
        .await
        .map_err(db)?;

        let config = self.settings.now().config.clone();
        let mut registry = ProviderRegistry {
            billing: BillingMode::Byok,
            ..Default::default()
        };
        registry.add_built_in(&config)?;
        for (provider, nonce, ciphertext) in rows {
            let Some(provider) = KeyProvider::parse(&provider) else {
                continue;
            };
            let key = vault.open(
                &Sealed { nonce, ciphertext },
                &credential_context(organization_id, provider),
            )?;
            let key = SecretString::from(String::from_utf8(key).map_err(|_| {
                MotiveboxError::Internal("stored provider key is damaged".to_string())
            })?);
            match provider {
                KeyProvider::Openrouter => registry.add_openrouter(&config, key)?,
                KeyProvider::Elevenlabs => registry.add_elevenlabs(&config, key)?,
            }
        }
        Ok(registry)
    }
}

/// Runtime registry of configured AI capability providers.
/// Resolves providers by string ID from `config/providers.local.toml` so models and providers
/// can be swapped via config without code changes.
#[derive(Clone)]
pub struct ProviderRegistry {
    billing: BillingMode,
    text_llms: HashMap<String, Arc<dyn TextLlmProvider>>,
    searches: HashMap<String, Arc<dyn SearchProvider>>,
    images: HashMap<String, Arc<dyn ImageGenProvider>>,
    tts: HashMap<String, Arc<dyn VoiceTtsProvider>>,
    stt: HashMap<String, Arc<dyn SttAlignProvider>>,
    videos: HashMap<String, Arc<dyn VideoGenProvider>>,
}

impl Default for ProviderRegistry {
    fn default() -> Self {
        Self {
            billing: BillingMode::Local,
            text_llms: HashMap::new(),
            searches: HashMap::new(),
            images: HashMap::new(),
            tts: HashMap::new(),
            stt: HashMap::new(),
            videos: HashMap::new(),
        }
    }
}

impl ProviderRegistry {
    fn add_openrouter(&mut self, config: &AppConfig, key: SecretString) -> Result<()> {
        let client = openrouter_client(config, key)?;
        let search = OpenRouterExaSearchAdapter::new(
            client.clone(),
            config.providers.routing.research.synthesis_model.clone(),
        );
        self.text_llms
            .insert("openrouter".to_string(), Arc::new(client.clone()));
        self.searches
            .insert("openrouter_exa".to_string(), Arc::new(search));
        self.images
            .insert("openrouter".to_string(), Arc::new(client.clone()));
        self.videos
            .insert("openrouter".to_string(), Arc::new(client.clone()));
        self.tts
            .insert("openrouter_tts".to_string(), Arc::new(client.clone()));
        self.stt
            .insert("openrouter_stt".to_string(), Arc::new(client));
        Ok(())
    }

    fn add_elevenlabs(&mut self, config: &AppConfig, key: SecretString) -> Result<()> {
        self.tts.insert(
            "elevenlabs_direct".to_string(),
            Arc::new(ElevenLabsDirectAdapter::new(
                key,
                config.provider_network(),
            )?),
        );
        Ok(())
    }

    fn add_built_in(&mut self, config: &AppConfig) -> Result<()> {
        let voice = BuiltInVoice::new(
            &config.renderer_base_url,
            config.renderer_hmac_secret.clone(),
        )?;
        self.tts.insert(BUILT_IN_VOICE.to_string(), Arc::new(voice));
        Ok(())
    }

    /// Whose money these providers spend.
    pub fn billing(&self) -> BillingMode {
        self.billing
    }

    /// The providers from this server's own configuration.
    pub fn from_config(config: &AppConfig) -> Result<Self> {
        let mut reg = Self {
            billing: if config.mode.is_local() {
                BillingMode::Local
            } else {
                BillingMode::Managed
            },
            ..Default::default()
        };

        reg.add_built_in(config)?;
        if let Some(key) = config.openrouter_api_key.clone() {
            reg.add_openrouter(config, key)?;
        }
        if let Some(key) = config.elevenlabs_api_key.clone() {
            reg.add_elevenlabs(config, key)?;
        }

        if let Some(compat_cfg) = &config.providers.endpoints.openai_compat {
            match OpenAiCompatAdapter::new(
                &compat_cfg.base_url,
                config.openai_compat_api_key.clone(),
                config.provider_network(),
            ) {
                Ok(adapter) => {
                    reg.text_llms
                        .insert("openai_compat".to_string(), Arc::new(adapter));
                }
                Err(err) => {
                    warn!(
                        base_url = %compat_cfg.base_url,
                        error = %err,
                        "skipping invalid openai_compat endpoint configuration"
                    );
                }
            }
        }

        // Dev-only local CLI adapter: double-gated by Cargo feature AND Local Mode.
        #[cfg(feature = "dev-cli-providers")]
        if config.mode.is_local() {
            reg.text_llms.insert(
                "claude_code_cli".to_string(),
                Arc::new(motivebox_dev_providers::ClaudeCodeCliAdapter::default()),
            );
        }

        Ok(reg)
    }

    pub fn text_llm(&self, provider_id: &str) -> Result<Arc<dyn TextLlmProvider>> {
        self.text_llms.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "no key is set up for the text provider '{provider_id}'"
            ))
        })
    }

    pub fn search(&self, provider_id: &str) -> Result<Arc<dyn SearchProvider>> {
        self.searches.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "no key is set up for the search provider '{provider_id}'"
            ))
        })
    }

    pub fn image_gen(&self, provider_id: &str) -> Result<Arc<dyn ImageGenProvider>> {
        self.images.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "no key is set up for the image provider '{provider_id}'"
            ))
        })
    }

    pub fn video_gen(&self, provider_id: &str) -> Result<Arc<dyn VideoGenProvider>> {
        self.videos.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "no key is set up for the video provider '{provider_id}'"
            ))
        })
    }

    pub fn voice_tts(&self, provider_id: &str) -> Result<Arc<dyn VoiceTtsProvider>> {
        self.tts.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "no key is set up for the voice provider '{provider_id}'"
            ))
        })
    }

    pub fn stt_align(&self, provider_id: &str) -> Result<Arc<dyn SttAlignProvider>> {
        self.stt.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "no key is set up for the alignment provider '{provider_id}'"
            ))
        })
    }

    pub fn configured_provider_ids(&self) -> Vec<String> {
        let mut ids: Vec<String> = self
            .text_llms
            .keys()
            .chain(self.searches.keys())
            .chain(self.images.keys())
            .chain(self.tts.keys())
            .chain(self.stt.keys())
            .chain(self.videos.keys())
            .cloned()
            .collect();
        ids.sort();
        ids.dedup();
        ids
    }
}
