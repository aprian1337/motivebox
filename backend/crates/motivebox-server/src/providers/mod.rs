pub mod elevenlabs;
pub mod openai_compat;
pub mod openrouter;

use std::collections::HashMap;
use std::sync::Arc;

use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    ImageGenProvider, SearchProvider, SttAlignProvider, TextLlmProvider, VoiceTtsProvider,
};
use reqwest::StatusCode;
use tracing::warn;

use crate::config::AppConfig;
use crate::providers::elevenlabs::ElevenLabsDirectAdapter;
use crate::providers::openai_compat::OpenAiCompatAdapter;
use crate::providers::openrouter::{OpenRouterClient, OpenRouterExaSearchAdapter};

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

/// Runtime registry of configured AI capability providers.
/// Resolves providers by string ID from `config/providers.local.toml` so models and providers
/// can be swapped via config without code changes.
#[derive(Clone, Default)]
pub struct ProviderRegistry {
    text_llms: HashMap<String, Arc<dyn TextLlmProvider>>,
    searches: HashMap<String, Arc<dyn SearchProvider>>,
    images: HashMap<String, Arc<dyn ImageGenProvider>>,
    tts: HashMap<String, Arc<dyn VoiceTtsProvider>>,
    stt: HashMap<String, Arc<dyn SttAlignProvider>>,
}

impl ProviderRegistry {
    pub fn from_config(config: &AppConfig) -> Result<Self> {
        let mut reg = Self::default();

        if let Some(key) = config.openrouter_api_key.clone() {
            let or_client = match config.openrouter_base_url.as_deref() {
                Some(raw) => {
                    let base = crate::security::validate_external_base_url(raw, config.mode)?;
                    OpenRouterClient::with_base_url(base, key, config.mode)?
                }
                None => OpenRouterClient::new(key, config.mode)?,
            };
            let search = OpenRouterExaSearchAdapter::new(
                or_client.clone(),
                config.providers.routing.research.synthesis_model.clone(),
            );
            reg.text_llms
                .insert("openrouter".to_string(), Arc::new(or_client.clone()));
            reg.searches
                .insert("openrouter_exa".to_string(), Arc::new(search));
            reg.images
                .insert("openrouter".to_string(), Arc::new(or_client.clone()));
            reg.tts
                .insert("openrouter_tts".to_string(), Arc::new(or_client.clone()));
            reg.stt
                .insert("openrouter_stt".to_string(), Arc::new(or_client));
        }

        if let Some(key) = config.elevenlabs_api_key.clone() {
            reg.tts.insert(
                "elevenlabs_direct".to_string(),
                Arc::new(ElevenLabsDirectAdapter::new(key, config.mode)?),
            );
        }

        if let Some(compat_cfg) = &config.providers.endpoints.openai_compat {
            match OpenAiCompatAdapter::new(
                &compat_cfg.base_url,
                config.openai_compat_api_key.clone(),
                config.mode,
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
                "text LLM provider '{provider_id}' is not configured (check .env / providers.local.toml)"
            ))
        })
    }

    pub fn search(&self, provider_id: &str) -> Result<Arc<dyn SearchProvider>> {
        self.searches.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!("search provider '{provider_id}' is not configured"))
        })
    }

    pub fn image_gen(&self, provider_id: &str) -> Result<Arc<dyn ImageGenProvider>> {
        self.images.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!("image provider '{provider_id}' is not configured"))
        })
    }

    pub fn voice_tts(&self, provider_id: &str) -> Result<Arc<dyn VoiceTtsProvider>> {
        self.tts.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "voice TTS provider '{provider_id}' is not configured"
            ))
        })
    }

    pub fn stt_align(&self, provider_id: &str) -> Result<Arc<dyn SttAlignProvider>> {
        self.stt.get(provider_id).cloned().ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "STT align provider '{provider_id}' is not configured"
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
            .cloned()
            .collect();
        ids.sort();
        ids.dedup();
        ids
    }
}
