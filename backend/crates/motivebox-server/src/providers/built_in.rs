use std::time::Duration;

use async_trait::async_trait;
use base64::Engine;
use motivebox_core::domain::WordCue;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{TtsRequest, TtsResponse, VoiceTtsProvider};
use reqwest::{Client, StatusCode};
use rust_decimal::Decimal;
use secrecy::SecretString;
use serde::Deserialize;
use serde_json::json;

use crate::providers::apply_pronunciation_rules;
use crate::security::HmacSigner;

/// The voice on our own renderer. It needs no key and costs nothing.
pub const BUILT_IN_VOICE: &str = "motivebox_voice";
pub const MODEL: &str = "supertonic-3";
pub const DEFAULT_VOICE: &str = "m1";
/// The renderer has turns to wait for before it speaks.
const PATIENCE: Duration = Duration::from_secs(10 * 60);
const BUSY_WAIT: Duration = Duration::from_secs(5);
const BUSY_TRIES: u32 = 60;

#[derive(Clone)]
pub struct BuiltInVoice {
    http: Client,
    base_url: String,
    signer: HmacSigner,
}

#[derive(Deserialize)]
struct Speech {
    audio_base64: String,
    duration_ms: u32,
    words: Vec<WordCue>,
}

impl BuiltInVoice {
    pub fn new(base_url: &str, secret: SecretString) -> Result<Self> {
        Ok(Self {
            http: Client::builder()
                .connect_timeout(Duration::from_secs(10))
                .timeout(PATIENCE)
                .build()
                .map_err(|err| MotiveboxError::Internal(format!("no HTTP client: {err}")))?,
            base_url: base_url.trim_end_matches('/').to_string(),
            signer: HmacSigner::new(secret),
        })
    }
}

#[async_trait]
impl VoiceTtsProvider for BuiltInVoice {
    fn provider_id(&self) -> &'static str {
        BUILT_IN_VOICE
    }

    async fn synthesize(&self, req: TtsRequest) -> Result<TtsResponse> {
        let lost = |err: reqwest::Error| {
            MotiveboxError::provider_transient(BUILT_IN_VOICE, err.without_url().to_string())
        };
        let text = apply_pronunciation_rules(&req.text, &req.pronunciation_rules);
        let lines: Vec<_> = req
            .lines
            .iter()
            .map(|line| {
                json!({
                    "text": apply_pronunciation_rules(&line.text, &req.pronunciation_rules),
                    "voice": line.voice_id,
                    "pitch": line.pitch,
                    "speed": line.speed,
                    "pause_ms": line.pause_ms,
                })
            })
            .collect();
        let body = json!({
            "lines": lines,
            "text": text,
            "language": req.language,
            "voice": req.voice.voice_id,
            "speed": req.speed,
        })
        .to_string()
        .into_bytes();
        let mut tries = 0;
        let resp = loop {
            let resp = self
                .http
                .post(format!("{}/speak", self.base_url))
                .header("content-type", "application/json")
                .header(
                    "x-motivebox-signature",
                    self.signer.sign_webhook_header(&body),
                )
                .body(body.clone())
                .send()
                .await
                .map_err(lost)?;
            tries += 1;
            if resp.status() != StatusCode::TOO_MANY_REQUESTS || tries == BUSY_TRIES {
                break resp;
            }
            tokio::time::sleep(BUSY_WAIT).await;
        };
        match resp.status() {
            status if status.is_success() => {}
            StatusCode::UNPROCESSABLE_ENTITY => {
                return Err(MotiveboxError::Validation(
                    "there is nothing in this text that can be said".to_string(),
                ));
            }
            status => {
                return Err(MotiveboxError::provider_transient(
                    BUILT_IN_VOICE,
                    format!("speaking answered HTTP {status}"),
                ));
            }
        }
        let speech: Speech = resp.json().await.map_err(lost)?;
        let audio_bytes = base64::engine::general_purpose::STANDARD
            .decode(&speech.audio_base64)
            .map_err(|err| {
                MotiveboxError::provider_transient(BUILT_IN_VOICE, format!("no sound: {err}"))
            })?;
        Ok(TtsResponse {
            provider: BUILT_IN_VOICE.to_string(),
            model: MODEL.to_string(),
            audio_bytes,
            mime_type: "audio/mpeg".to_string(),
            duration_ms: Some(speech.duration_ms),
            word_timestamps: Some(as_written(&req.text, speech.words)),
            char_count: text.chars().count() as u64,
            usd_cost: Decimal::ZERO,
        })
    }
}

/// The subtitles show a word the way the script spells it, not the way it was spelled for the voice.
fn as_written(text: &str, mut cues: Vec<WordCue>) -> Vec<WordCue> {
    let words: Vec<&str> = text.split_whitespace().collect();
    if words.len() == cues.len() {
        for (cue, word) in cues.iter_mut().zip(words) {
            cue.word = word.to_string();
        }
    }
    cues
}

#[cfg(test)]
mod tests {
    use motivebox_core::domain::ProviderVoiceRef;
    use motivebox_core::providers::SpokenLine;
    use wiremock::matchers::{body_partial_json, header_exists, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    use super::*;

    fn line(text: &str) -> TtsRequest {
        TtsRequest {
            voice: ProviderVoiceRef {
                provider: BUILT_IN_VOICE.to_string(),
                model_id: String::new(),
                voice_id: "m1".to_string(),
            },
            text: text.to_string(),
            language: "id".to_string(),
            speed: None,
            lines: vec![],
            pronunciation_rules: vec![("QRIS".to_string(), "kris".to_string())],
        }
    }

    fn voice(server: &MockServer) -> BuiltInVoice {
        let secret = SecretString::from("a-secret-between-server-and-renderer");
        BuiltInVoice::new(&server.uri(), secret).expect("voice")
    }

    #[tokio::test]
    async fn speaks_for_free_and_keeps_the_spelling_of_the_script() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/speak"))
            .and(header_exists("x-motivebox-signature"))
            .and(body_partial_json(
                json!({ "text": "Bayar pakai kris.", "voice": "m1", "language": "id" }),
            ))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "audio_base64": base64::engine::general_purpose::STANDARD.encode(b"MP3"),
                "duration_ms": 1500,
                "words": [
                    { "word": "Bayar", "start_ms": 0, "end_ms": 400 },
                    { "word": "pakai", "start_ms": 400, "end_ms": 800 },
                    { "word": "kris.", "start_ms": 800, "end_ms": 1400 }
                ]
            })))
            .mount(&server)
            .await;
        let said = voice(&server)
            .synthesize(line("Bayar pakai QRIS."))
            .await
            .expect("speech");
        assert_eq!(said.audio_bytes, b"MP3");
        assert_eq!(said.usd_cost, Decimal::ZERO);
        let words = said.word_timestamps.expect("times");
        assert_eq!(words[2].word, "QRIS.");
        assert_eq!(words[2].end_ms, 1400);
    }

    #[tokio::test]
    async fn everybody_in_a_story_gets_their_own_voice() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(body_partial_json(json!({ "lines": [
                { "text": "Bayar pakai kris.", "voice": "f2", "pitch": 3, "pause_ms": 0 },
                { "text": "Oke.", "voice": "m2", "pitch": -2, "pause_ms": 1500 }
            ] })))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "audio_base64": "", "duration_ms": 1500, "words": []
            })))
            .expect(1)
            .mount(&server)
            .await;
        let said = |text: &str, voice: &str, pitch, pause_ms| SpokenLine {
            text: text.to_string(),
            voice_id: voice.to_string(),
            pitch,
            speed: 1.0,
            pause_ms,
        };
        let story = TtsRequest {
            lines: vec![
                said("Bayar pakai QRIS.", "f2", 3, 0),
                said("Oke.", "m2", -2, 1500),
            ],
            ..line("Bayar pakai QRIS. Oke.")
        };
        voice(&server).synthesize(story).await.expect("speech");
    }

    #[tokio::test]
    async fn a_text_without_words_is_the_writers_mistake() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(422))
            .mount(&server)
            .await;
        let refused = voice(&server).synthesize(line("...")).await;
        assert!(matches!(refused, Err(MotiveboxError::Validation(_))));
    }
}
