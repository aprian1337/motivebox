use async_trait::async_trait;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::domain::{ProviderVoiceRef, WordCue};
use crate::error::Result;

/// How long a model thinks before it answers. Thoughts are paid like words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Effort {
    Low,
    Medium,
    High,
}

impl Effort {
    pub const ALL: [Self; 3] = [Self::Low, Self::Medium, Self::High];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|effort| effort.as_str() == raw)
    }
}

/// Which model answers, and how. Without an effort the model decides.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelUse {
    pub model: String,
    pub effort: Option<Effort>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StructuredLlmRequest {
    pub system_prompt: String,
    pub user_prompt: String,
    pub json_schema_name: String,
    pub json_schema: serde_json::Value,
    pub temperature: Option<f32>,
    /// Optional image URLs for multimodal/vision checks (e.g., Image Vision Check).
    #[serde(default)]
    pub images: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StructuredLlmResponse {
    pub provider: String,
    pub model: String,
    pub json_output: serde_json::Value,
    pub input_tokens: u64,
    pub cached_tokens: u64,
    pub output_tokens: u64,
    pub reported_usd_cost: Decimal,
}

#[async_trait]
pub trait TextLlmProvider: Send + Sync {
    fn provider_id(&self) -> &'static str;
    async fn complete_structured(
        &self,
        model: &ModelUse,
        req: StructuredLlmRequest,
    ) -> Result<StructuredLlmResponse>;
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CitedSource {
    pub url: String,
    pub title: String,
    pub domain: String,
    pub snippet: String,
    pub published_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchRequest {
    pub query: String,
    pub language: String,
    pub max_results: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResponse {
    pub provider: String,
    pub model: String,
    #[serde(default)]
    pub summary: String,
    pub sources: Vec<CitedSource>,
    pub usd_cost: Decimal,
}

#[async_trait]
pub trait SearchProvider: Send + Sync {
    fn provider_id(&self) -> &'static str;
    /// `model` sums up what was found.
    async fn search(&self, model: &ModelUse, req: SearchRequest) -> Result<SearchResponse>;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageGenRequest {
    pub model: String,
    pub prompt: String,
    /// `low`, `medium` or `high`. Providers that have no such setting ignore it.
    pub quality: String,
    /// Images to stay consistent with, as `https:` or `data:` URLs.
    pub reference_image_urls: Vec<String>,
    pub transparent_bg: bool,
}

#[derive(Debug, Clone)]
pub struct ImageGenResponse {
    pub provider: String,
    pub model: String,
    pub image_bytes: Vec<u8>,
    pub mime_type: String,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub usd_cost: Decimal,
}

#[async_trait]
pub trait ImageGenProvider: Send + Sync {
    fn provider_id(&self) -> &'static str;
    async fn generate(&self, req: ImageGenRequest) -> Result<ImageGenResponse>;
}

/// A line in a voice of its own, for a recording in which several people speak.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SpokenLine {
    /// Empty for silence alone.
    pub text: String,
    pub voice_id: String,
    /// Semitones up or down.
    pub pitch: i8,
    pub speed: f32,
    /// Silence before it.
    pub pause_ms: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TtsRequest {
    pub voice: ProviderVoiceRef,
    pub text: String,
    pub language: String,
    pub speed: Option<f32>,
    /// Said one after the other instead of `text`, which then holds all their words. Only the
    /// built-in voice can.
    #[serde(default)]
    pub lines: Vec<SpokenLine>,
    /// Optional `(term, phonetic_replacement)` rules from the Project Voice Bible.
    #[serde(default)]
    pub pronunciation_rules: Vec<(String, String)>,
}

#[derive(Debug, Clone)]
pub struct TtsResponse {
    pub provider: String,
    pub model: String,
    pub audio_bytes: Vec<u8>,
    pub mime_type: String,
    pub duration_ms: Option<u32>,
    /// Populated natively when using Direct ElevenLabs /with-timestamps; None when using OpenRouter raw audio.
    pub word_timestamps: Option<Vec<WordCue>>,
    pub char_count: u64,
    pub usd_cost: Decimal,
}

#[async_trait]
pub trait VoiceTtsProvider: Send + Sync {
    fn provider_id(&self) -> &'static str;
    async fn synthesize(&self, req: TtsRequest) -> Result<TtsResponse>;
}

#[derive(Debug, Clone)]
pub struct SttAlignRequest {
    pub model: String,
    pub audio_bytes: Vec<u8>,
    pub mime_type: String,
    pub language: String,
}

#[derive(Debug, Clone)]
pub struct SttAlignResponse {
    pub provider: String,
    pub model: String,
    pub transcript: String,
    pub duration_ms: u32,
    pub word_timestamps: Vec<WordCue>,
    pub usd_cost: Decimal,
}

#[async_trait]
pub trait SttAlignProvider: Send + Sync {
    fn provider_id(&self) -> &'static str;
    async fn transcribe_and_align(&self, req: SttAlignRequest) -> Result<SttAlignResponse>;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoGenRequest {
    pub model: String,
    pub prompt: String,
    pub seconds: u32,
    /// Such as `720p`.
    pub resolution: String,
    /// Such as `9:16`.
    pub aspect_ratio: String,
}

#[derive(Debug, Clone, PartialEq)]
pub enum VideoGenState {
    Working,
    Done { usd_cost: Decimal },
    Failed(String),
}

/// Video takes minutes, so it is ordered first and collected later.
#[async_trait]
pub trait VideoGenProvider: Send + Sync {
    fn provider_id(&self) -> &'static str;
    /// Returns the provider's own id of the order.
    async fn order(&self, req: VideoGenRequest) -> Result<String>;
    async fn state(&self, order_id: &str) -> Result<VideoGenState>;
    /// The finished MP4.
    async fn collect(&self, order_id: &str) -> Result<Vec<u8>>;
}
