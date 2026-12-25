use std::time::Duration;

use async_trait::async_trait;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    ModelUse, StructuredLlmRequest, StructuredLlmResponse, TextLlmProvider,
};
use reqwest::Client;
use rust_decimal::Decimal;
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde_json::json;

use crate::config::DeploymentMode;
use crate::providers::{map_provider_http_error, parse_llm_json};
use crate::security::{build_http_client, validate_external_base_url};

/// Generic OpenAI-compatible Chat Completions adapter (works with direct OpenAI,
/// Ollama/vLLM in Local Mode, or any BYOK HTTPS OpenAI-compatible gateway in Cloud Mode).
#[derive(Clone)]
pub struct OpenAiCompatAdapter {
    http: Client,
    base_url: String,
    api_key: Option<SecretString>,
}

impl OpenAiCompatAdapter {
    pub fn new(
        base_url: &str,
        api_key: Option<SecretString>,
        mode: DeploymentMode,
    ) -> Result<Self> {
        let validated = validate_external_base_url(base_url, mode)?;
        Ok(Self {
            http: build_http_client(mode, Duration::from_secs(120))?,
            base_url: validated.as_str().trim_end_matches('/').to_string(),
            api_key,
        })
    }
}

#[derive(Debug, Deserialize)]
struct CompatResponse {
    #[serde(default)]
    model: Option<String>,
    choices: Vec<CompatChoice>,
    #[serde(default)]
    usage: Option<CompatUsage>,
}

#[derive(Debug, Deserialize)]
struct CompatChoice {
    message: CompatMessage,
}

#[derive(Debug, Deserialize)]
struct CompatMessage {
    #[serde(default)]
    content: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct CompatUsage {
    #[serde(default)]
    prompt_tokens: u64,
    #[serde(default)]
    completion_tokens: u64,
}

#[async_trait]
impl TextLlmProvider for OpenAiCompatAdapter {
    fn provider_id(&self) -> &'static str {
        "openai_compat"
    }

    async fn complete_structured(
        &self,
        model: &ModelUse,
        req: StructuredLlmRequest,
    ) -> Result<StructuredLlmResponse> {
        let url = format!("{}/chat/completions", self.base_url);
        let user_content = if req.images.is_empty() {
            json!(req.user_prompt)
        } else {
            let mut parts = vec![json!({ "type": "text", "text": req.user_prompt })];
            for img_url in &req.images {
                parts.push(json!({ "type": "image_url", "image_url": { "url": img_url } }));
            }
            json!(parts)
        };

        let mut body = json!({
            "model": model.model,
            "messages": [
                { "role": "system", "content": req.system_prompt },
                { "role": "user", "content": user_content }
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": req.json_schema_name,
                    "strict": true,
                    "schema": req.json_schema
                }
            }
        });
        if let Some(temp) = req.temperature {
            body["temperature"] = json!(temp);
        }
        if let Some(effort) = model.effort {
            body["reasoning_effort"] = json!(effort.as_str());
        }

        let mut builder = self.http.post(&url).json(&body);
        if let Some(ref key) = self.api_key {
            builder = builder.bearer_auth(key.expose_secret());
        }

        let resp = builder
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openai_compat", err.to_string()))?;
        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openai_compat", err.to_string()))?;
        if !status.is_success() {
            return Err(map_provider_http_error("openai_compat", status, &text));
        }

        let parsed: CompatResponse = serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("openai_compat", format!("invalid JSON: {err}"))
        })?;
        let content = parsed
            .choices
            .first()
            .and_then(|c| c.message.content.as_deref())
            .ok_or_else(|| {
                MotiveboxError::provider_permanent("openai_compat", "empty choices in response")
            })?;
        let json_output = parse_llm_json("openai_compat", content)?;
        let usage = parsed.usage.unwrap_or_default();

        Ok(StructuredLlmResponse {
            provider: "openai_compat".to_string(),
            model: parsed.model.unwrap_or_else(|| model.model.clone()),
            json_output,
            input_tokens: usage.prompt_tokens,
            cached_tokens: 0,
            output_tokens: usage.completion_tokens,
            reported_usd_cost: Decimal::ZERO,
        })
    }
}

#[cfg(test)]
mod tests {
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    use super::*;

    #[tokio::test]
    async fn handles_local_ollama_compat_and_strips_markdown_json_fences() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/chat/completions"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "model": "qwen2.5:14b",
                "choices": [{
                    "message": {
                        "content": "```json\n{\"hook\":\"Kenapa kopi bikin melek?\"}\n```"
                    }
                }],
                "usage": { "prompt_tokens": 500, "completion_tokens": 80 }
            })))
            .mount(&server)
            .await;

        let adapter =
            OpenAiCompatAdapter::new(&server.uri(), None, DeploymentMode::Local).expect("adapter");
        let res = adapter
            .complete_structured(
                &ModelUse {
                    model: "qwen2.5:14b".to_string(),
                    effort: None,
                },
                StructuredLlmRequest {
                    system_prompt: "sys".to_string(),
                    user_prompt: "user".to_string(),
                    json_schema_name: "Hook".to_string(),
                    json_schema: json!({"type": "object"}),
                    temperature: None,
                    images: vec![],
                },
            )
            .await
            .expect("compat completion");

        assert_eq!(res.json_output["hook"], "Kenapa kopi bikin melek?");
        assert_eq!(res.input_tokens, 500);
    }
}
