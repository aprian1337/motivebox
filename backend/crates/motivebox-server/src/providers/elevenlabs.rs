use std::str::FromStr;
use std::time::Duration;

use async_trait::async_trait;
use base64::Engine;
use motivebox_core::alignment::chars_to_word_cues;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{TtsRequest, TtsResponse, VoiceTtsProvider};
use reqwest::{Client, StatusCode};
use rust_decimal::Decimal;
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde_json::json;

use crate::config::DeploymentMode;
use crate::providers::{apply_pronunciation_rules, map_provider_http_error};
use crate::security::{build_http_client, validate_safe_path_segment};

const DEFAULT_ELEVENLABS_BASE_URL: &str = "https://api.elevenlabs.io";
/// Conservative direct ElevenLabs API marginal cost estimate ($0.18 per 1,000 chars).
const ESTIMATED_USD_PER_CHAR: &str = "0.00018";

#[derive(Clone)]
pub struct ElevenLabsDirectAdapter {
    http: Client,
    base_url: String,
    api_key: SecretString,
}

impl ElevenLabsDirectAdapter {
    pub fn new(api_key: SecretString, mode: DeploymentMode) -> Result<Self> {
        Self::with_base_url(DEFAULT_ELEVENLABS_BASE_URL, api_key, mode)
    }

    pub fn with_base_url(
        base_url: impl Into<String>,
        api_key: SecretString,
        mode: DeploymentMode,
    ) -> Result<Self> {
        Ok(Self {
            http: build_http_client(mode, Duration::from_secs(90))?,
            base_url: base_url.into().trim_end_matches('/').to_string(),
            api_key,
        })
    }

    pub async fn key_is_valid(&self) -> Result<bool> {
        let response = self
            .http
            .get(format!("{}/v1/user", self.base_url))
            .header("xi-api-key", self.api_key.expose_secret())
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("elevenlabs", err.to_string()))?;
        let status = response.status();
        if status.is_success() {
            return Ok(true);
        }
        let body = response.text().await.unwrap_or_default();
        if status == StatusCode::UNAUTHORIZED {
            // A key limited to speech may not read its account, but it is a real key.
            return Ok(body.contains("missing_permissions"));
        }
        Err(map_provider_http_error("elevenlabs", status, &body))
    }
}

#[derive(Debug, Deserialize)]
struct ElevenLabsTimestampsResponse {
    audio_base64: String,
    alignment: ElevenLabsAlignment,
}

#[derive(Debug, Deserialize)]
struct ElevenLabsAlignment {
    characters: Vec<String>,
    character_start_times_seconds: Vec<f64>,
    character_end_times_seconds: Vec<f64>,
}

#[async_trait]
impl VoiceTtsProvider for ElevenLabsDirectAdapter {
    fn provider_id(&self) -> &'static str {
        "elevenlabs_direct"
    }

    async fn synthesize(&self, req: TtsRequest) -> Result<TtsResponse> {
        validate_safe_path_segment("voice_id", &req.voice.voice_id)?;
        let prepared_text = apply_pronunciation_rules(&req.text, &req.pronunciation_rules);

        let url = format!(
            "{}/v1/text-to-speech/{}/with-timestamps",
            self.base_url, req.voice.voice_id
        );
        let mut body = json!({
            "text": prepared_text,
            "model_id": req.voice.model_id,
            "output_format": "mp3_44100_128"
        });
        if !req.language.trim().is_empty() {
            body["language_code"] = json!(req.language);
        }
        if let Some(speed) = req.speed {
            body["voice_settings"] = json!({ "speed": speed });
        }

        let resp = self
            .http
            .post(&url)
            .header("xi-api-key", self.api_key.expose_secret())
            .json(&body)
            .send()
            .await
            .map_err(|err| {
                MotiveboxError::provider_transient("elevenlabs_direct", err.to_string())
            })?;

        let status = resp.status();
        let text = resp.text().await.map_err(|err| {
            MotiveboxError::provider_transient("elevenlabs_direct", err.to_string())
        })?;
        if !status.is_success() {
            return Err(map_provider_http_error("elevenlabs_direct", status, &text));
        }

        let parsed: ElevenLabsTimestampsResponse = serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("elevenlabs_direct", format!("invalid JSON: {err}"))
        })?;

        let audio_bytes = base64::engine::general_purpose::STANDARD
            .decode(&parsed.audio_base64)
            .map_err(|err| {
                MotiveboxError::provider_permanent(
                    "elevenlabs_direct",
                    format!("invalid base64 audio payload: {err}"),
                )
            })?;

        let cues = chars_to_word_cues(
            &parsed.alignment.characters,
            &parsed.alignment.character_start_times_seconds,
            &parsed.alignment.character_end_times_seconds,
        )?;
        let duration_ms = cues.last().map(|w| w.end_ms);
        let char_count = prepared_text.chars().count() as u64;
        let usd_cost = Decimal::from(char_count)
            * Decimal::from_str(ESTIMATED_USD_PER_CHAR).unwrap_or(Decimal::ZERO);

        Ok(TtsResponse {
            provider: "elevenlabs_direct".to_string(),
            model: req.voice.model_id,
            audio_bytes,
            mime_type: "audio/mpeg".to_string(),
            duration_ms,
            word_timestamps: Some(cues),
            char_count,
            usd_cost,
        })
    }
}

#[cfg(test)]
mod tests {
    use motivebox_core::domain::ProviderVoiceRef;
    use wiremock::matchers::{header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    use super::*;

    #[tokio::test]
    async fn decodes_audio_converts_timestamps_and_estimates_cost() {
        let server = MockServer::start().await;
        let audio_b64 = base64::engine::general_purpose::STANDARD.encode(b"DIRECT_MP3");

        Mock::given(method("POST"))
            .and(path("/v1/text-to-speech/voice_id_1/with-timestamps"))
            .and(header("xi-api-key", "el-key"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "audio_base64": audio_b64,
                "alignment": {
                    "characters": ["H", "a", "l", "o", " ", "I", "D"],
                    "character_start_times_seconds": [0.0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.35],
                    "character_end_times_seconds":   [0.05, 0.10, 0.15, 0.20, 0.25, 0.35, 0.45]
                }
            })))
            .mount(&server)
            .await;

        let adapter = ElevenLabsDirectAdapter::with_base_url(
            server.uri(),
            SecretString::from("el-key"),
            DeploymentMode::Local,
        )
        .expect("adapter");
        let res = adapter
            .synthesize(TtsRequest {
                voice: ProviderVoiceRef {
                    provider: "elevenlabs_direct".to_string(),
                    model_id: "eleven_v4".to_string(),
                    voice_id: "voice_id_1".to_string(),
                },
                text: "Halo ID".to_string(),
                language: "id".to_string(),
                speed: Some(1.05),
                lines: vec![],
                pronunciation_rules: vec![],
            })
            .await
            .expect("direct tts");

        assert_eq!(res.audio_bytes, b"DIRECT_MP3");
        assert_eq!(res.duration_ms, Some(450));
        assert!(res.usd_cost > Decimal::ZERO);
        let cues = res.word_timestamps.expect("word cues present");
        assert_eq!(cues.len(), 2);
        assert_eq!(cues[0].word, "Halo");
        assert_eq!(cues[1].word, "ID");
        assert_eq!(cues[1].end_ms, 450);
    }

    #[tokio::test]
    async fn rejects_path_traversal_voice_id() {
        let adapter = ElevenLabsDirectAdapter::with_base_url(
            "http://127.0.0.1:9999",
            SecretString::from("el-key"),
            DeploymentMode::Local,
        )
        .expect("adapter");
        let err = adapter
            .synthesize(TtsRequest {
                voice: ProviderVoiceRef {
                    provider: "elevenlabs_direct".to_string(),
                    model_id: "eleven_v4".to_string(),
                    voice_id: "../../admin".to_string(),
                },
                text: "Halo".to_string(),
                language: "id".to_string(),
                speed: None,
                lines: vec![],
                pronunciation_rules: vec![],
            })
            .await
            .unwrap_err();
        assert!(matches!(err, MotiveboxError::Validation(_)));
    }
}
