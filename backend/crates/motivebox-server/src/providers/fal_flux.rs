use std::str::FromStr;
use std::time::Duration;

use async_trait::async_trait;
use motivebox_core::domain::AspectRatio;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{ImageGenProvider, ImageGenRequest, ImageGenResponse};
use reqwest::Client;
use rust_decimal::Decimal;
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde_json::json;

use crate::config::DeploymentMode;
use crate::providers::map_provider_http_error;
use crate::security::{build_http_client, validate_external_base_url};

const DEFAULT_FAL_QUEUE_BASE_URL: &str = "https://queue.fal.run";
const BIREFNET_MODEL_PATH: &str = "fal-ai/birefnet/v2";
const ESTIMATED_IMAGE_GEN_USD: &str = "0.025";
const ESTIMATED_BG_REMOVE_USD: &str = "0.002";

#[derive(Clone)]
pub struct FalFluxAdapter {
    http: Client,
    mode: DeploymentMode,
    base_url: String,
    api_key: SecretString,
    poll_interval: Duration,
    max_polls: u32,
}

impl FalFluxAdapter {
    pub fn new(api_key: SecretString, mode: DeploymentMode) -> Result<Self> {
        Self::with_base_url(DEFAULT_FAL_QUEUE_BASE_URL, api_key, mode)
    }

    pub fn with_base_url(
        base_url: impl Into<String>,
        api_key: SecretString,
        mode: DeploymentMode,
    ) -> Result<Self> {
        Ok(Self {
            http: build_http_client(mode, Duration::from_secs(90))?,
            mode,
            base_url: base_url.into().trim_end_matches('/').to_string(),
            api_key,
            poll_interval: Duration::from_secs(2),
            max_polls: 60,
        })
    }

    #[cfg(test)]
    fn with_fast_polling(mut self) -> Self {
        self.poll_interval = Duration::from_millis(10);
        self.max_polls = 20;
        self
    }

    /// Submits a job to `queue.fal.run` (or accepts a direct synchronous payload) and polls until COMPLETED.
    async fn invoke_fal_json(
        &self,
        model_path: &str,
        body: serde_json::Value,
    ) -> Result<serde_json::Value> {
        let submit_url = format!("{}/{}", self.base_url, model_path.trim_start_matches('/'));
        let resp = self
            .http
            .post(&submit_url)
            .header(
                "Authorization",
                format!("Key {}", self.api_key.expose_secret()),
            )
            .json(&body)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("fal_flux", err.to_string()))?;

        let status = resp.status();
        let text = resp
            .text()
            .await
            .map_err(|err| MotiveboxError::provider_transient("fal_flux", err.to_string()))?;
        if !status.is_success() {
            return Err(map_provider_http_error("fal_flux", status, &text));
        }

        let initial: serde_json::Value = serde_json::from_str(&text).map_err(|err| {
            MotiveboxError::provider_permanent("fal_flux", format!("invalid fal JSON: {err}"))
        })?;

        // If fal returned a queue ticket (`status_url` + `response_url`), poll until COMPLETED.
        let (Some(status_url), Some(response_url)) = (
            initial.get("status_url").and_then(|v| v.as_str()),
            initial.get("response_url").and_then(|v| v.as_str()),
        ) else {
            return Ok(initial);
        };

        validate_external_base_url(status_url, self.mode)?;
        validate_external_base_url(response_url, self.mode)?;

        for _ in 0..self.max_polls {
            let poll_resp = self
                .http
                .get(status_url)
                .header(
                    "Authorization",
                    format!("Key {}", self.api_key.expose_secret()),
                )
                .send()
                .await
                .map_err(|err| MotiveboxError::provider_transient("fal_flux", err.to_string()))?;
            let poll_status = poll_resp.status();
            let poll_text = poll_resp
                .text()
                .await
                .map_err(|err| MotiveboxError::provider_transient("fal_flux", err.to_string()))?;
            if !poll_status.is_success() {
                return Err(map_provider_http_error("fal_flux", poll_status, &poll_text));
            }

            let state: FalQueueStatus = serde_json::from_str(&poll_text).map_err(|err| {
                MotiveboxError::provider_permanent(
                    "fal_flux",
                    format!("invalid fal status JSON: {err}"),
                )
            })?;

            match state.status.as_str() {
                "COMPLETED" => {
                    let final_resp = self
                        .http
                        .get(response_url)
                        .header(
                            "Authorization",
                            format!("Key {}", self.api_key.expose_secret()),
                        )
                        .send()
                        .await
                        .map_err(|err| {
                            MotiveboxError::provider_transient("fal_flux", err.to_string())
                        })?;
                    let f_status = final_resp.status();
                    let f_text = final_resp.text().await.map_err(|err| {
                        MotiveboxError::provider_transient("fal_flux", err.to_string())
                    })?;
                    if !f_status.is_success() {
                        return Err(map_provider_http_error("fal_flux", f_status, &f_text));
                    }
                    return serde_json::from_str(&f_text).map_err(|err| {
                        MotiveboxError::provider_permanent(
                            "fal_flux",
                            format!("invalid fal result JSON: {err}"),
                        )
                    });
                }
                "IN_QUEUE" | "IN_PROGRESS" => {
                    tokio::time::sleep(self.poll_interval).await;
                }
                other => {
                    return Err(MotiveboxError::provider_transient(
                        "fal_flux",
                        format!("fal queue job ended in unexpected status '{other}'"),
                    ));
                }
            }
        }

        Err(MotiveboxError::provider_transient(
            "fal_flux",
            "fal queue job timed out waiting for COMPLETED status",
        ))
    }
}

#[derive(Debug, Deserialize)]
struct FalQueueStatus {
    status: String,
}

#[derive(Debug, Deserialize)]
struct FalImageResponse {
    #[serde(default)]
    images: Vec<FalImageItem>,
    #[serde(default)]
    image: Option<FalImageItem>,
}

#[derive(Debug, Deserialize)]
struct FalImageItem {
    url: String,
    #[serde(default)]
    width: Option<u32>,
    #[serde(default)]
    height: Option<u32>,
    #[serde(default)]
    content_type: Option<String>,
}

#[async_trait]
impl ImageGenProvider for FalFluxAdapter {
    fn provider_id(&self) -> &'static str {
        "fal_flux"
    }

    async fn generate(&self, req: ImageGenRequest) -> Result<ImageGenResponse> {
        let (default_w, default_h) = req.aspect_ratio.dimensions();
        let image_size = match req.aspect_ratio {
            AspectRatio::Vertical9x16 => "portrait_16_9",
            AspectRatio::Horizontal16x9 => "landscape_16_9",
        };

        let mut prompt = req.prompt.clone();
        if let Some(neg) = &req.negative_constraints
            && !neg.trim().is_empty()
        {
            prompt.push_str("\nAvoid: ");
            prompt.push_str(neg.trim());
        }

        let mut body = json!({
            "prompt": prompt,
            "image_size": image_size,
            "output_format": if req.transparent_bg { "png" } else { "jpeg" }
        });
        if !req.reference_image_urls.is_empty() {
            body["image_urls"] = json!(req.reference_image_urls);
        }

        let gen_val = self.invoke_fal_json(&req.model, body).await?;
        let parsed: FalImageResponse = serde_json::from_value(gen_val).map_err(|err| {
            MotiveboxError::provider_permanent(
                "fal_flux",
                format!("invalid fal image payload: {err}"),
            )
        })?;
        let mut selected = parsed
            .images
            .into_iter()
            .next()
            .or(parsed.image)
            .ok_or_else(|| {
                MotiveboxError::provider_permanent("fal_flux", "fal response returned zero images")
            })?;

        let mut usd_cost = Decimal::from_str(ESTIMATED_IMAGE_GEN_USD).unwrap_or(Decimal::ZERO);

        // Invoke BiRefNet v2 background removal when a transparent character sprite is requested.
        if req.transparent_bg {
            let bg_val = self
                .invoke_fal_json(
                    BIREFNET_MODEL_PATH,
                    json!({
                        "image_url": selected.url,
                        "output_format": "png"
                    }),
                )
                .await?;
            let bg_parsed: FalImageResponse = serde_json::from_value(bg_val).map_err(|err| {
                MotiveboxError::provider_permanent(
                    "fal_flux",
                    format!("invalid birefnet response payload: {err}"),
                )
            })?;
            selected = bg_parsed
                .image
                .or_else(|| bg_parsed.images.into_iter().next())
                .ok_or_else(|| {
                    MotiveboxError::provider_permanent(
                        "fal_flux",
                        "birefnet response returned no transparent image",
                    )
                })?;
            usd_cost += Decimal::from_str(ESTIMATED_BG_REMOVE_USD).unwrap_or(Decimal::ZERO);
        }

        validate_external_base_url(&selected.url, self.mode)?;

        let img_resp = self
            .http
            .get(&selected.url)
            .send()
            .await
            .map_err(|err| MotiveboxError::provider_transient("fal_flux", err.to_string()))?;
        if !img_resp.status().is_success() {
            return Err(MotiveboxError::provider_transient(
                "fal_flux",
                format!(
                    "failed to download generated image: HTTP {}",
                    img_resp.status()
                ),
            ));
        }

        let mime_type = selected
            .content_type
            .or_else(|| {
                img_resp
                    .headers()
                    .get(reqwest::header::CONTENT_TYPE)
                    .and_then(|v| v.to_str().ok())
                    .map(str::to_string)
            })
            .unwrap_or_else(|| {
                if req.transparent_bg {
                    "image/png".to_string()
                } else {
                    "image/jpeg".to_string()
                }
            });

        let image_bytes = img_resp
            .bytes()
            .await
            .map_err(|err| MotiveboxError::provider_transient("fal_flux", err.to_string()))?
            .to_vec();

        Ok(ImageGenResponse {
            provider: "fal_flux".to_string(),
            model: req.model,
            image_bytes,
            mime_type,
            width: selected.width.unwrap_or(default_w),
            height: selected.height.unwrap_or(default_h),
            usd_cost,
        })
    }
}

#[cfg(test)]
mod tests {
    use wiremock::matchers::{header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    use super::*;

    #[tokio::test]
    async fn polls_async_fal_queue_runs_birefnet_for_transparent_sprite_and_tracks_cost() {
        let server = MockServer::start().await;
        let gen_status_url = format!("{}/requests/gen-1/status", server.uri());
        let gen_response_url = format!("{}/requests/gen-1", server.uri());
        let raw_img_url = format!("{}/cdn/raw.png", server.uri());
        let transparent_img_url = format!("{}/cdn/sprite-alpha.png", server.uri());

        // 1. Submit FLUX job -> async queue ticket
        Mock::given(method("POST"))
            .and(path("/fal-ai/flux-2/edit"))
            .and(header("authorization", "Key fal-secret"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "request_id": "gen-1",
                "status_url": gen_status_url,
                "response_url": gen_response_url
            })))
            .mount(&server)
            .await;

        // 2. Poll -> IN_QUEUE first, then COMPLETED
        Mock::given(method("GET"))
            .and(path("/requests/gen-1/status"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"status": "IN_QUEUE"})))
            .up_to_n_times(1)
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path("/requests/gen-1/status"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"status": "COMPLETED"})))
            .mount(&server)
            .await;

        // 3. Fetch generated image result
        Mock::given(method("GET"))
            .and(path("/requests/gen-1"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "images": [{
                    "url": raw_img_url,
                    "width": 1080,
                    "height": 1920,
                    "content_type": "image/png"
                }]
            })))
            .mount(&server)
            .await;

        // 4. BiRefNet background removal -> transparent sprite URL
        Mock::given(method("POST"))
            .and(path("/fal-ai/birefnet/v2"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "image": {
                    "url": transparent_img_url,
                    "width": 1080,
                    "height": 1920,
                    "content_type": "image/png"
                }
            })))
            .mount(&server)
            .await;

        // 5. Download transparent sprite bytes
        Mock::given(method("GET"))
            .and(path("/cdn/sprite-alpha.png"))
            .respond_with(
                ResponseTemplate::new(200)
                    .insert_header("content-type", "image/png")
                    .set_body_bytes(b"ALPHA_PNG_DATA".to_vec()),
            )
            .mount(&server)
            .await;

        let adapter = FalFluxAdapter::with_base_url(
            server.uri(),
            SecretString::from("fal-secret"),
            DeploymentMode::Local,
        )
        .expect("adapter")
        .with_fast_polling();

        let res = adapter
            .generate(ImageGenRequest {
                model: "fal-ai/flux-2/edit".to_string(),
                prompt: "Editorial flat character sprite".to_string(),
                negative_constraints: Some("photorealistic".to_string()),
                aspect_ratio: AspectRatio::Vertical9x16,
                reference_image_urls: vec!["https://example.com/turnaround.png".to_string()],
                transparent_bg: true,
            })
            .await
            .expect("fal image gen + birefnet");

        assert_eq!(res.image_bytes, b"ALPHA_PNG_DATA");
        assert_eq!(res.width, 1080);
        assert_eq!(res.height, 1920);
        assert_eq!(res.mime_type, "image/png");
        assert_eq!(res.usd_cost, Decimal::from_str("0.027").unwrap());
    }
}
