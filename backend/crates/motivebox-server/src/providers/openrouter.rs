use std::time::Duration;

use async_trait::async_trait;
use base64::Engine;
use motivebox_core::domain::WordCue;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    CitedSource, ImageGenProvider, ImageGenRequest, ImageGenResponse, ModelUse, SearchProvider,
    SearchRequest, SearchResponse, StructuredLlmRequest, StructuredLlmResponse, SttAlignProvider,
    SttAlignRequest, SttAlignResponse, TextLlmProvider, TtsRequest, TtsResponse, VideoGenProvider,
    VideoGenRequest, VideoGenState, VoiceTtsProvider,
};
use reqwest::multipart::{Form, Part};
use reqwest::{Client, StatusCode};
use rust_decimal::Decimal;
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;

use crate::audio::extension_of;
use crate::config::DeploymentMode;
use crate::providers::{apply_pronunciation_rules, map_provider_http_error, parse_llm_json};
use crate::security::build_http_client;

const DEFAULT_OPENROUTER_BASE_URL: &str = "https://openrouter.ai/api/v1";

/// A clever model thinks for minutes before a long answer.
const ANSWER_PATIENCE: Duration = Duration::from_secs(5 * 60);

fn add_effort(body: &mut serde_json::Value, model: &ModelUse) {
    if let Some(effort) = model.effort {
        body["reasoning"] = json!({ "effort": effort.as_str() });
    }
}

#[derive(Clone)]
pub struct OpenRouterClient {
    http: Client,
    base_url: String,
    api_key: SecretString,
}

impl OpenRouterClient {
    pub fn new(api_key: SecretString, mode: DeploymentMode) -> Result<Self> {
        Self::with_base_url(DEFAULT_OPENROUTER_BASE_URL, api_key, mode)
    }

    pub fn with_base_url(
        base_url: impl Into<String>,
        api_key: SecretString,
        mode: DeploymentMode,
    ) -> Result<Self> {
        Ok(Self {
            http: build_http_client(mode, Duration::from_secs(120))?,
            base_url: base_url.into().trim_end_matches('/').to_string(),
            api_key,
        })
    }

    /// Trades the code that OpenRouter's page sent back for a key of the person who agreed there.
    pub async fn key_from_code(
        base_url: Option<&str>,
        code: &str,
        code_verifier: &str,
        mode: DeploymentMode,
    ) -> Result<SecretString> {
        #[derive(Deserialize)]
        struct Issued {
            key: String,
        }
        let base = base_url.unwrap_or(DEFAULT_OPENROUTER_BASE_URL);
        let response = build_http_client(mode, Duration::from_secs(30))?
            .post(format!("{}/auth/keys", base.trim_end_matches('/')))
            .json(&json!({
                "code": code,
                "code_verifier": code_verifier,
                "code_challenge_method": "S256",
            }))
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string()))?;
        match response.status() {
            status if status.is_success() => response
                .json::<Issued>()
                .await
                .map(|issued| SecretString::from(issued.key))
                .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string())),
            StatusCode::BAD_REQUEST | StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
                Err(MotiveboxError::Validation(
                    "OpenRouter's permission has expired, connect again".to_string(),
                ))
            }
            status => Err(map_provider_http_error("openrouter", status, "")),
        }
    }

    /// The models that can answer in a given form, which everything Motivebox asks for needs.
    pub async fn models(base_url: Option<&str>, mode: DeploymentMode) -> Result<Vec<ModelChoice>> {
        #[derive(Deserialize)]
        struct Listed {
            data: Vec<Model>,
        }
        #[derive(Deserialize)]
        struct Model {
            id: String,
            name: String,
            pricing: Pricing,
            #[serde(default)]
            supported_parameters: Vec<String>,
            #[serde(default)]
            architecture: Architecture,
            #[serde(default)]
            reasoning: Option<Reasoning>,
        }
        #[derive(Default, Deserialize)]
        struct Architecture {
            #[serde(default)]
            input_modalities: Vec<String>,
        }
        #[derive(Deserialize)]
        struct Reasoning {
            #[serde(default)]
            supported_efforts: Option<Vec<String>>,
        }
        /// Dollars for one token, as text. Below zero when there is no fixed price.
        #[derive(Deserialize)]
        struct Pricing {
            prompt: String,
            completion: String,
        }
        let per_million = |price: &str| {
            let price = price.parse::<f64>().ok().filter(|usd| *usd >= 0.0)?;
            Some((price * 1e9).round() / 1e3)
        };
        let failed =
            |err: reqwest::Error| MotiveboxError::provider_transient("openrouter", err.to_string());
        let base = base_url.unwrap_or(DEFAULT_OPENROUTER_BASE_URL);
        let response = build_http_client(mode, Duration::from_secs(30))?
            .get(format!("{}/models", base.trim_end_matches('/')))
            .send()
            .await
            .map_err(failed)?;
        let status = response.status();
        if !status.is_success() {
            return Err(map_provider_http_error("openrouter", status, ""));
        }
        let listed: Listed = response.json().await.map_err(failed)?;
        Ok(listed
            .data
            .into_iter()
            .filter(|m| {
                m.supported_parameters
                    .iter()
                    .any(|p| p == "structured_outputs")
            })
            .filter_map(|model| {
                Some(ModelChoice {
                    sees: model
                        .architecture
                        .input_modalities
                        .iter()
                        .any(|m| m == "image"),
                    efforts: model
                        .reasoning
                        .and_then(|r| r.supported_efforts)
                        .unwrap_or_default(),
                    usd_in: per_million(&model.pricing.prompt)?,
                    usd_out: per_million(&model.pricing.completion)?,
                    id: model.id,
                    name: model.name,
                })
            })
            .collect())
    }

    pub async fn key_is_valid(&self) -> Result<bool> {
        Ok(self.key_budget().await?.is_some())
    }

    /// What the key may still spend. `None` when OpenRouter does not accept it.
    pub async fn key_budget(&self) -> Result<Option<KeyBudget>> {
        #[derive(Deserialize)]
        struct KeyInfo {
            data: KeyBudget,
        }
        let response = self
            .http
            .get(format!("{}/key", self.base_url))
            .bearer_auth(self.api_key.expose_secret())
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string()))?;
        match response.status() {
            status if status.is_success() => {
                let info: KeyInfo = response.json().await.map_err(|err| {
                    MotiveboxError::provider_transient("openrouter", err.to_string())
                })?;
                Ok(Some(info.data))
            }
            StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Ok(None),
            status => Err(map_provider_http_error("openrouter", status, "")),
        }
    }
}

/// A model that can be chosen, with its price for a million tokens.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ModelChoice {
    pub id: String,
    pub name: String,
    pub usd_in: f64,
    pub usd_out: f64,
    /// Whether it can look at pictures.
    pub sees: bool,
    /// How long it can be told to think. Empty when it cannot, or when nobody says.
    pub efforts: Vec<String>,
}

/// The limit is one the owner set for this key, in dollars. Without one the account's balance counts.
#[derive(Debug, Clone, Copy, Default, Deserialize)]
pub struct KeyBudget {
    #[serde(default)]
    pub limit: Option<f64>,
    #[serde(default)]
    pub limit_remaining: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct ChatCompletionResponse {
    #[serde(default)]
    model: Option<String>,
    choices: Vec<ChatChoice>,
    #[serde(default)]
    usage: Option<ChatUsage>,
}

#[derive(Debug, Deserialize)]
struct ChatChoice {
    message: ChatMessage,
}

#[derive(Debug, Deserialize)]
struct ChatMessage {
    #[serde(default)]
    content: Option<String>,
    #[serde(default)]
    annotations: Vec<UrlAnnotation>,
}

#[derive(Debug, Deserialize)]
struct UrlAnnotation {
    #[serde(rename = "type")]
    kind: String,
    #[serde(default)]
    url_citation: Option<UrlCitation>,
}

#[derive(Debug, Deserialize)]
struct UrlCitation {
    url: String,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    content: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct ChatUsage {
    #[serde(default)]
    prompt_tokens: u64,
    #[serde(default)]
    completion_tokens: u64,
    #[serde(default)]
    prompt_tokens_details: Option<PromptTokensDetails>,
    #[serde(default)]
    cost: Option<Decimal>,
}

#[derive(Debug, Deserialize, Default)]
struct PromptTokensDetails {
    #[serde(default)]
    cached_tokens: u64,
}

#[async_trait]
impl TextLlmProvider for OpenRouterClient {
    fn provider_id(&self) -> &'static str {
        "openrouter"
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
        add_effort(&mut body, model);

        let resp = self
            .http
            .post(&url)
            .bearer_auth(self.api_key.expose_secret())
            .header("HTTP-Referer", "https://motivebox.app")
            .header("X-Title", "Motivebox Studio")
            .timeout(ANSWER_PATIENCE)
            .json(&body)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string()))?;

        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string()))?;
        if !status.is_success() {
            return Err(map_provider_http_error("openrouter", status, &text));
        }

        let parsed: ChatCompletionResponse = serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("openrouter", format!("invalid JSON: {err}"))
        })?;
        let content = parsed
            .choices
            .first()
            .and_then(|c| c.message.content.as_deref())
            .ok_or_else(|| {
                MotiveboxError::provider_permanent("openrouter", "empty choices in LLM response")
            })?;

        let json_output = parse_llm_json("openrouter", content)?;

        let usage = parsed.usage.unwrap_or_default();
        let cached_tokens = usage
            .prompt_tokens_details
            .map(|d| d.cached_tokens)
            .unwrap_or(0);
        let reported_usd_cost = usage.cost.unwrap_or(Decimal::ZERO);

        Ok(StructuredLlmResponse {
            provider: "openrouter".to_string(),
            model: parsed.model.unwrap_or_else(|| model.model.clone()),
            json_output,
            input_tokens: usage.prompt_tokens,
            cached_tokens,
            output_tokens: usage.completion_tokens,
            reported_usd_cost,
        })
    }
}

#[derive(Debug, Deserialize)]
struct ImagesResponse {
    data: Vec<ImageData>,
    #[serde(default)]
    usage: Option<ChatUsage>,
}

#[derive(Debug, Deserialize)]
struct ImageData {
    b64_json: String,
}

#[async_trait]
impl ImageGenProvider for OpenRouterClient {
    fn provider_id(&self) -> &'static str {
        "openrouter"
    }

    async fn generate(&self, req: ImageGenRequest) -> Result<ImageGenResponse> {
        let mut body = json!({
            "model": req.model,
            "prompt": req.prompt,
            "size": "1024x1024",
            "quality": req.quality,
            "output_format": "png",
            "background": if req.transparent_bg { "transparent" } else { "opaque" },
        });
        if !req.reference_image_urls.is_empty() {
            body["input_references"] = req
                .reference_image_urls
                .iter()
                .map(|url| json!({ "type": "image_url", "image_url": { "url": url } }))
                .collect();
        }
        let resp = self
            .http
            .post(format!("{}/images", self.base_url))
            .bearer_auth(self.api_key.expose_secret())
            .header("HTTP-Referer", "https://motivebox.app")
            .header("X-Title", "Motivebox Studio")
            .json(&body)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string()))?;
        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter", err.to_string()))?;
        if !status.is_success() {
            return Err(map_provider_http_error("openrouter", status, &text));
        }
        let parsed: ImagesResponse = serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("openrouter", format!("invalid JSON: {err}"))
        })?;
        let image = parsed.data.first().ok_or_else(|| {
            MotiveboxError::provider_transient("openrouter", "the model returned no image")
        })?;
        let image_bytes = base64::engine::general_purpose::STANDARD
            .decode(&image.b64_json)
            .map_err(|err| {
                MotiveboxError::provider_permanent("openrouter", format!("invalid image: {err}"))
            })?;
        let usage = parsed.usage.unwrap_or_default();
        Ok(ImageGenResponse {
            provider: "openrouter".to_string(),
            model: req.model,
            image_bytes,
            mime_type: "image/png".to_string(),
            input_tokens: usage.prompt_tokens,
            output_tokens: usage.completion_tokens,
            usd_cost: usage.cost.unwrap_or(Decimal::ZERO),
        })
    }
}

/// Clips are a few megabytes; anything near this is not one.
const MAX_CLIP_BYTES: usize = 100 * 1024 * 1024;

#[derive(Debug, Deserialize)]
struct VideoJobResponse {
    id: String,
    #[serde(default)]
    status: String,
    /// A sentence, or an object with one.
    #[serde(default)]
    error: Option<serde_json::Value>,
    #[serde(default)]
    usage: Option<ChatUsage>,
}

impl OpenRouterClient {
    async fn video_call(&self, call: reqwest::RequestBuilder) -> Result<VideoJobResponse> {
        let lost =
            |err: reqwest::Error| MotiveboxError::provider_transient("openrouter", err.to_string());
        let resp = call
            .bearer_auth(self.api_key.expose_secret())
            .header("HTTP-Referer", "https://motivebox.app")
            .header("X-Title", "Motivebox Studio")
            .send()
            .await
            .map_err(lost)?;
        let status = resp.status();
        let text = resp.text().await.map_err(lost)?;
        if !status.is_success() {
            return Err(map_provider_http_error("openrouter", status, &text));
        }
        serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("openrouter", format!("invalid JSON: {err}"))
        })
    }
}

#[async_trait]
impl VideoGenProvider for OpenRouterClient {
    fn provider_id(&self) -> &'static str {
        "openrouter"
    }

    async fn order(&self, req: VideoGenRequest) -> Result<String> {
        let call = self
            .http
            .post(format!("{}/videos", self.base_url))
            .json(&json!({
                "model": req.model,
                "prompt": req.prompt,
                "duration": req.seconds,
                "resolution": req.resolution,
                "aspect_ratio": req.aspect_ratio,
                "generate_audio": false,
            }));
        Ok(self.video_call(call).await?.id)
    }

    async fn state(&self, order_id: &str) -> Result<VideoGenState> {
        let call = self
            .http
            .get(format!("{}/videos/{order_id}", self.base_url));
        let job = self.video_call(call).await?;
        Ok(match job.status.as_str() {
            "completed" => VideoGenState::Done {
                usd_cost: job.usage.and_then(|u| u.cost).unwrap_or(Decimal::ZERO),
            },
            "failed" | "cancelled" | "canceled" | "expired" => {
                let reason = job.error.map(|error| match error {
                    serde_json::Value::String(text) => text,
                    other => other["message"].as_str().unwrap_or_default().to_string(),
                });
                VideoGenState::Failed(
                    reason
                        .filter(|text| !text.is_empty())
                        .unwrap_or_else(|| "no reason given".to_string()),
                )
            }
            _ => VideoGenState::Working,
        })
    }

    async fn collect(&self, order_id: &str) -> Result<Vec<u8>> {
        let lost =
            |err: reqwest::Error| MotiveboxError::provider_transient("openrouter", err.to_string());
        let mut resp = self
            .http
            .get(format!(
                "{}/videos/{order_id}/content?index=0",
                self.base_url
            ))
            .bearer_auth(self.api_key.expose_secret())
            .send()
            .await
            .map_err(lost)?;
        let status = resp.status();
        if !status.is_success() {
            let text = resp.text().await.unwrap_or_default();
            return Err(map_provider_http_error("openrouter", status, &text));
        }
        let mut clip = Vec::new();
        while let Some(chunk) = resp.chunk().await.map_err(lost)? {
            if clip.len() + chunk.len() > MAX_CLIP_BYTES {
                return Err(MotiveboxError::provider_permanent(
                    "openrouter",
                    "the clip is too large",
                ));
            }
            clip.extend_from_slice(&chunk);
        }
        if clip.get(4..8) != Some(b"ftyp") {
            return Err(MotiveboxError::provider_permanent(
                "openrouter",
                "the clip is not an MP4",
            ));
        }
        Ok(clip)
    }
}

/// Web search powered by OpenRouter's Exa web plugin (`plugins: [{ id: "web" }]`).
#[derive(Clone)]
pub struct OpenRouterExaSearchAdapter {
    client: OpenRouterClient,
}

impl OpenRouterExaSearchAdapter {
    pub fn new(client: OpenRouterClient) -> Self {
        Self { client }
    }
}

#[async_trait]
impl SearchProvider for OpenRouterExaSearchAdapter {
    fn provider_id(&self) -> &'static str {
        "openrouter_exa"
    }

    async fn search(&self, model: &ModelUse, req: SearchRequest) -> Result<SearchResponse> {
        let url = format!("{}/chat/completions", self.client.base_url);
        let mut body = json!({
            "model": model.model,
            "plugins": [{
                "id": "web",
                "max_results": req.max_results.clamp(1, 10)
            }],
            "messages": [
                {
                    "role": "system",
                    "content": "Return a concise, factual research summary with citations."
                },
                {
                    "role": "user",
                    "content": format!("Language: {}. Research topic: {}", req.language, req.query)
                }
            ]
        });
        add_effort(&mut body, model);

        let resp = self
            .client
            .http
            .post(&url)
            .bearer_auth(self.client.api_key.expose_secret())
            .header("HTTP-Referer", "https://motivebox.app")
            .header("X-Title", "Motivebox Studio")
            .timeout(ANSWER_PATIENCE)
            .json(&body)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter_exa", err.to_string()))?;

        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter_exa", err.to_string()))?;
        if !status.is_success() {
            return Err(map_provider_http_error("openrouter_exa", status, &text));
        }

        let parsed: ChatCompletionResponse = serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("openrouter_exa", format!("invalid JSON: {err}"))
        })?;

        let summary = parsed
            .choices
            .first()
            .and_then(|c| c.message.content.clone())
            .unwrap_or_default();

        let sources = parsed
            .choices
            .first()
            .map(|c| {
                c.message
                    .annotations
                    .iter()
                    .filter(|a| a.kind == "url_citation")
                    .filter_map(|a| a.url_citation.as_ref())
                    .map(|cit| CitedSource {
                        domain: extract_domain(&cit.url),
                        url: cit.url.clone(),
                        title: cit.title.clone().unwrap_or_else(|| cit.url.clone()),
                        snippet: cit.content.clone().unwrap_or_default(),
                        published_at: None,
                    })
                    .collect()
            })
            .unwrap_or_default();

        let usd_cost = parsed.usage.and_then(|u| u.cost).unwrap_or(Decimal::ZERO);

        Ok(SearchResponse {
            provider: "openrouter_exa".to_string(),
            model: parsed.model.unwrap_or_else(|| model.model.clone()),
            summary,
            sources,
            usd_cost,
        })
    }
}

/// OpenRouter TTS adapter (`POST /api/v1/audio/speech`), supporting ElevenLabs v4/v3/Turbo
/// and Gemini TTS models on one pay-as-you-go balance (launched Oct 2026).
#[async_trait]
impl VoiceTtsProvider for OpenRouterClient {
    fn provider_id(&self) -> &'static str {
        "openrouter_tts"
    }

    async fn synthesize(&self, req: TtsRequest) -> Result<TtsResponse> {
        let url = format!("{}/audio/speech", self.base_url);
        let prepared_text = apply_pronunciation_rules(&req.text, &req.pronunciation_rules);
        let mut body = json!({
            "model": req.voice.model_id,
            "voice": req.voice.voice_id,
            "input": prepared_text,
            "response_format": "mp3"
        });
        if let Some(speed) = req.speed {
            body["speed"] = json!(speed);
        }

        let resp = self
            .http
            .post(&url)
            .bearer_auth(self.api_key.expose_secret())
            .header("HTTP-Referer", "https://motivebox.app")
            .header("X-Title", "Motivebox Studio")
            .json(&body)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter_tts", err.to_string()))?;

        let status = resp.status();
        if !status.is_success() {
            let err_body = resp.text().await.unwrap_or_default();
            return Err(map_provider_http_error("openrouter_tts", status, &err_body));
        }

        let mime_type = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("audio/mpeg")
            .to_string();
        let audio_bytes = resp
            .bytes()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter_tts", err.to_string()))?
            .to_vec();

        let char_count = prepared_text.chars().count() as u64;
        let usd_cost = estimate_tts_usd(&req.voice.model_id, char_count);
        Ok(TtsResponse {
            provider: "openrouter_tts".to_string(),
            model: req.voice.model_id,
            audio_bytes,
            mime_type,
            duration_ms: None,
            // OpenRouter audio/speech returns raw audio; pair with OpenRouter Scribe STT for WordCues.
            word_timestamps: None,
            char_count,
            usd_cost,
        })
    }
}

#[derive(Debug, Deserialize)]
struct SttTranscriptionResponse {
    #[serde(default)]
    text: String,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    words: Vec<SttWord>,
    #[serde(default)]
    usage: Option<SttUsage>,
}

#[derive(Debug, Deserialize)]
struct SttUsage {
    #[serde(default)]
    cost: Option<Decimal>,
}

#[derive(Debug, Deserialize)]
struct SttWord {
    /// `word` or `audio_event` (e.g. laughter); absent for some providers.
    #[serde(default, rename = "type")]
    kind: Option<String>,
    word: String,
    start: f64,
    end: f64,
}

/// OpenRouter STT alignment adapter (`POST /api/v1/audio/transcriptions`, e.g., `elevenlabs/scribe-v2`).
#[async_trait]
impl SttAlignProvider for OpenRouterClient {
    fn provider_id(&self) -> &'static str {
        "openrouter_stt"
    }

    async fn transcribe_and_align(&self, req: SttAlignRequest) -> Result<SttAlignResponse> {
        let url = format!("{}/audio/transcriptions", self.base_url);
        let file_part = Part::bytes(req.audio_bytes)
            .file_name(format!("narration.{}", extension_of(&req.mime_type)))
            .mime_str(&req.mime_type)
            .map_err(|err| MotiveboxError::Validation(format!("invalid audio mime type: {err}")))?;

        let form = Form::new()
            .part("file", file_part)
            .text("model", req.model.clone())
            .text("language", req.language)
            .text("response_format", "verbose_json")
            .text("timestamp_granularities[]", "word");

        let resp = self
            .http
            .post(&url)
            .bearer_auth(self.api_key.expose_secret())
            .header("HTTP-Referer", "https://motivebox.app")
            .header("X-Title", "Motivebox Studio")
            .multipart(form)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter_stt", err.to_string()))?;

        let status = resp.status();
        let body = resp
            .text()
            .await
            .map_err(|err| MotiveboxError::provider_transient("openrouter_stt", err.to_string()))?;

        if !status.is_success() {
            return Err(map_provider_http_error("openrouter_stt", status, &body));
        }

        let parsed: SttTranscriptionResponse = serde_json::from_str(&body).map_err(|err| {
            MotiveboxError::provider_permanent("openrouter_stt", format!("invalid JSON: {err}"))
        })?;

        let usd_cost = parsed.usage.and_then(|u| u.cost).unwrap_or(Decimal::ZERO);
        let word_timestamps: Vec<WordCue> = parsed
            .words
            .into_iter()
            .filter(|w| w.kind.as_deref().is_none_or(|kind| kind == "word"))
            .map(|w| WordCue {
                word: w.word,
                start_ms: (w.start.max(0.0) * 1000.0).round() as u32,
                end_ms: (w.end.max(0.0) * 1000.0).round() as u32,
                emphasis: false,
                speaker: None,
            })
            .collect();

        let duration_ms = parsed
            .duration
            .map(|d| (d.max(0.0) * 1000.0).round() as u32)
            .or_else(|| word_timestamps.last().map(|w| w.end_ms))
            .unwrap_or(0);

        Ok(SttAlignResponse {
            provider: "openrouter_stt".to_string(),
            model: req.model,
            transcript: parsed.text,
            duration_ms,
            word_timestamps,
            usd_cost,
        })
    }
}

/// OpenRouter returns raw audio with no cost, so spend is computed from the list price per
/// character (https://openrouter.ai/elevenlabs/eleven-v4). The half-rate tiers are v4 Turbo,
/// v3 Conversational, Flash and Turbo.
fn estimate_tts_usd(model_id: &str, char_count: u64) -> Decimal {
    let half_rate = ["turbo", "flash", "conversational"]
        .iter()
        .any(|tier| model_id.contains(tier));
    let usd_per_million_chars = if half_rate { 40 } else { 80 };
    Decimal::from(char_count) * Decimal::new(usd_per_million_chars, 6)
}

fn extract_domain(raw_url: &str) -> String {
    url::Url::parse(raw_url)
        .ok()
        .and_then(|u| u.host_str().map(str::to_string))
        .unwrap_or_else(|| "unknown".to_string())
}

#[cfg(test)]
mod tests {
    use motivebox_core::domain::ProviderVoiceRef;
    use wiremock::matchers::{body_partial_json, header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    use std::str::FromStr;

    use super::*;
    use motivebox_core::providers::Effort;

    #[tokio::test]
    async fn openrouter_structured_llm_parses_tokens_and_cost() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/chat/completions"))
            .and(header("authorization", "Bearer or-test-key"))
            .and(body_partial_json(
                json!({ "reasoning": { "effort": "low" } }),
            ))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "model": "anthropic/claude-sonnet-5.5",
                "choices": [{
                    "message": {
                        "content": "{\"title\":\"DOMS Explained\",\"hooks\":[\"Hook A\"]}"
                    }
                }],
                "usage": {
                    "prompt_tokens": 1200,
                    "completion_tokens": 250,
                    "prompt_tokens_details": { "cached_tokens": 400 },
                    "cost": 0.0085
                }
            })))
            .mount(&server)
            .await;

        let client = OpenRouterClient::with_base_url(
            server.uri(),
            SecretString::from("or-test-key"),
            DeploymentMode::Local,
        )
        .expect("client");
        let model = ModelUse {
            model: "anthropic/claude-sonnet-5.5".to_string(),
            effort: Some(Effort::Low),
        };
        let res = client
            .complete_structured(
                &model,
                StructuredLlmRequest {
                    system_prompt: "You are a storyteller.".to_string(),
                    user_prompt: "Write a script.".to_string(),
                    json_schema_name: "ScriptDraft".to_string(),
                    json_schema: json!({"type": "object"}),
                    temperature: Some(0.5),
                    images: vec![],
                },
            )
            .await
            .expect("structured completion");

        assert_eq!(res.input_tokens, 1200);
        assert_eq!(res.cached_tokens, 400);
        assert_eq!(res.output_tokens, 250);
        assert_eq!(res.reported_usd_cost, Decimal::from_str("0.0085").unwrap());
        assert_eq!(res.json_output["title"], "DOMS Explained");
    }

    #[tokio::test]
    async fn openrouter_429_is_classified_as_retryable_for_fallback_routing() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/chat/completions"))
            .respond_with(ResponseTemplate::new(429).set_body_string("rate limit exceeded"))
            .mount(&server)
            .await;

        let client = OpenRouterClient::with_base_url(
            server.uri(),
            SecretString::from("or-test-key"),
            DeploymentMode::Local,
        )
        .expect("client");
        let model = ModelUse {
            model: "anthropic/claude-sonnet-5.5".to_string(),
            effort: None,
        };
        let err = client
            .complete_structured(
                &model,
                StructuredLlmRequest {
                    system_prompt: "sys".to_string(),
                    user_prompt: "user".to_string(),
                    json_schema_name: "Test".to_string(),
                    json_schema: json!({"type": "object"}),
                    temperature: None,
                    images: vec![],
                },
            )
            .await
            .unwrap_err();
        assert!(err.is_retryable());
    }

    #[tokio::test]
    async fn openrouter_tts_and_stt_alignment_chain_works() {
        let server = MockServer::start().await;

        Mock::given(method("POST"))
            .and(path("/audio/speech"))
            .respond_with(
                ResponseTemplate::new(200)
                    .insert_header("content-type", "audio/mpeg")
                    .set_body_bytes(b"FAKE_MP3_BYTES".to_vec()),
            )
            .mount(&server)
            .await;

        Mock::given(method("POST"))
            .and(path("/audio/transcriptions"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "usage": { "cost": 0.0037, "seconds": 1.45 },
                "text": "Kenapa otot pegal?",
                "duration": 1.45,
                "words": [
                    { "word": "Kenapa", "start": 0.10, "end": 0.45 },
                    { "word": "otot", "start": 0.50, "end": 0.85 },
                    { "word": "pegal?", "start": 0.90, "end": 1.40, "type": "word" },
                    { "word": "(laughter)", "start": 1.41, "end": 1.44, "type": "audio_event" }
                ]
            })))
            .mount(&server)
            .await;

        let client = OpenRouterClient::with_base_url(
            server.uri(),
            SecretString::from("or-test-key"),
            DeploymentMode::Local,
        )
        .expect("client");
        let tts = client
            .synthesize(TtsRequest {
                voice: ProviderVoiceRef {
                    provider: "openrouter_tts".to_string(),
                    model_id: "elevenlabs/eleven-v4".to_string(),
                    voice_id: "george".to_string(),
                },
                text: "Kenapa otot pegal?".to_string(),
                language: "id".to_string(),
                speed: None,
                lines: vec![],
                pronunciation_rules: vec![],
            })
            .await
            .expect("tts");

        assert_eq!(tts.audio_bytes, b"FAKE_MP3_BYTES");
        assert!(tts.word_timestamps.is_none());
        // 18 characters at $80 per million.
        assert_eq!(tts.usd_cost, Decimal::from_str("0.00144").unwrap());

        let aligned = client
            .transcribe_and_align(SttAlignRequest {
                model: "elevenlabs/scribe-v2".to_string(),
                audio_bytes: tts.audio_bytes,
                mime_type: tts.mime_type,
                language: "id".to_string(),
            })
            .await
            .expect("stt alignment");

        assert_eq!(aligned.duration_ms, 1450);
        assert_eq!(aligned.usd_cost, Decimal::from_str("0.0037").unwrap());
        assert_eq!(aligned.word_timestamps.len(), 3);
        assert_eq!(aligned.word_timestamps[0].word, "Kenapa");
        assert_eq!(aligned.word_timestamps[2].end_ms, 1400);
    }
}
