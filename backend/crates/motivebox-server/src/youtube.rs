//! YouTube on behalf of a creator: permission through Google sign-in, and resumable uploads.

use std::time::Duration;

use axum::body::Bytes;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Utc};
use motivebox_core::error::{MotiveboxError, Result};
use reqwest::{Client, Response, StatusCode, header};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use url::Url;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::config::AppConfig;
use crate::providers::truncate_utf8;
use crate::security::build_http_client;

const NAME: &str = "youtube";
const SCOPES: &str = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";
/// Google wants multiples of 256 KiB. One piece at a time is all that is held in memory.
pub const PIECE_BYTES: u64 = 8 * 1024 * 1024;
const MAX_TITLE_CHARS: usize = 100;
const MAX_DESCRIPTION_BYTES: usize = 5_000;
const MAX_TAGS_CHARS: usize = 500;

#[derive(Clone)]
pub struct YouTube {
    http: Client,
    client_id: String,
    client_secret: SecretString,
    redirect_url: String,
    consent_url: String,
    token_url: String,
    revoke_url: String,
    api_url: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum YoutubePrivacy {
    Private,
    Unlisted,
    Public,
}

impl YoutubePrivacy {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Private => "private",
            Self::Unlisted => "unlisted",
            Self::Public => "public",
        }
    }
}

/// What the video page on YouTube says.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct YoutubeDetails {
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub privacy: YoutubePrivacy,
    /// Makes a private video public at this time.
    pub publish_at: Option<DateTime<Utc>>,
    pub made_for_kids: bool,
    /// The creator's own statement that the video shows realistic altered or generated scenes.
    pub synthetic_media: bool,
}

impl YoutubeDetails {
    pub fn check(&self) -> Result<()> {
        let problem = if self.title.trim().is_empty() {
            "give the video a title"
        } else if self.title.chars().count() > MAX_TITLE_CHARS {
            "YouTube titles have at most 100 characters"
        } else if self.description.len() > MAX_DESCRIPTION_BYTES {
            "the description is too long for YouTube"
        } else if [&self.title, &self.description]
            .iter()
            .any(|text| text.contains(['<', '>']))
        {
            "YouTube does not allow < and > in titles and descriptions"
        } else if self
            .tags
            .iter()
            .map(|t| t.chars().count() + 3)
            .sum::<usize>()
            > MAX_TAGS_CHARS
        {
            "there are too many tags for YouTube"
        } else if self.publish_at.is_some() && self.privacy != YoutubePrivacy::Private {
            "only a private video can be scheduled"
        } else if self.publish_at.is_some_and(|at| at <= Utc::now()) {
            "choose a time in the future"
        } else {
            return Ok(());
        };
        Err(MotiveboxError::Validation(problem.to_string()))
    }

    fn body(&self) -> Value {
        let mut status = json!({
            "privacyStatus": self.privacy.as_str(),
            "selfDeclaredMadeForKids": self.made_for_kids,
            "containsSyntheticMedia": self.synthetic_media,
        });
        if let Some(at) = self.publish_at {
            status["publishAt"] = json!(at.to_rfc3339());
        }
        json!({
            "snippet": {
                "title": self.title.trim(),
                "description": self.description.trim(),
                "tags": self.tags,
                // Education.
                "categoryId": "27",
            },
            "status": status,
        })
    }
}

#[derive(Debug, Clone)]
pub struct Channel {
    pub id: String,
    pub title: String,
    pub thumbnail_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UploadedVideo {
    pub id: String,
    status: Option<UploadedStatus>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadedStatus {
    privacy_status: Option<String>,
}

impl UploadedVideo {
    /// YouTube may keep a video private although something else was asked for.
    pub fn privacy(&self, asked: YoutubePrivacy) -> YoutubePrivacy {
        match self
            .status
            .as_ref()
            .and_then(|s| s.privacy_status.as_deref())
        {
            Some("private") => YoutubePrivacy::Private,
            Some("unlisted") => YoutubePrivacy::Unlisted,
            Some("public") => YoutubePrivacy::Public,
            _ => asked,
        }
    }
}

pub enum UploadState {
    /// Google has everything before this byte.
    Continue(u64),
    Done(UploadedVideo),
    /// The session is too old. Start another one.
    Gone,
}

#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: Option<String>,
}

pub fn watch_url(youtube_id: &str) -> String {
    format!("https://youtu.be/{youtube_id}")
}

/// Ties a sealed refresh token to its project.
pub fn token_context(project_id: Uuid) -> String {
    format!("{project_id}/youtube")
}

impl YouTube {
    /// None until an OAuth client is set up.
    pub fn from_config(config: &AppConfig) -> Result<Option<Self>> {
        let (Some(client_id), Some(client_secret)) = (
            config.google_client_id.clone(),
            config.google_client_secret.clone(),
        ) else {
            return Ok(None);
        };
        let at = |real: &str, path: &str| match &config.google_base_url {
            Some(stand_in) => format!("{}{path}", stand_in.trim_end_matches('/')),
            None => format!("{real}{path}"),
        };
        Ok(Some(Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(300))?,
            client_id,
            client_secret,
            redirect_url: format!("{}/api/v1/youtube/callback", config.public_base_url),
            consent_url: at("https://accounts.google.com", "/o/oauth2/v2/auth"),
            token_url: at("https://oauth2.googleapis.com", "/token"),
            revoke_url: at("https://oauth2.googleapis.com", "/revoke"),
            api_url: at("https://www.googleapis.com", ""),
        }))
    }

    /// Google's page where the creator picks a channel and agrees.
    pub fn consent_page(&self, state: &str, code_verifier: &str) -> Result<String> {
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
        Url::parse_with_params(
            &self.consent_url,
            [
                ("client_id", self.client_id.as_str()),
                ("redirect_uri", &self.redirect_url),
                ("response_type", "code"),
                ("scope", SCOPES),
                ("access_type", "offline"),
                // Without this a second connection gets no refresh token.
                ("prompt", "consent"),
                ("state", state),
                ("code_challenge", &challenge),
                ("code_challenge_method", "S256"),
            ],
        )
        .map(String::from)
        .map_err(|err| MotiveboxError::Internal(format!("consent page address: {err}")))
    }

    /// Turns the code from Google's page into a lasting permission.
    pub async fn exchange(
        &self,
        code: &str,
        code_verifier: &str,
    ) -> Result<(String, SecretString)> {
        let tokens = self
            .token(&[
                ("grant_type", "authorization_code"),
                ("code", code),
                ("code_verifier", code_verifier),
                ("redirect_uri", &self.redirect_url),
            ])
            .await?;
        let refresh = tokens.refresh_token.ok_or_else(|| {
            MotiveboxError::provider_permanent(NAME, "Google gave no lasting permission")
        })?;
        Ok((tokens.access_token, SecretString::from(refresh)))
    }

    /// `Unauthorized` means that the creator has to connect again.
    pub async fn access_token(&self, refresh_token: &str) -> Result<String> {
        self.token(&[
            ("grant_type", "refresh_token"),
            ("refresh_token", refresh_token),
        ])
        .await
        .map(|tokens| tokens.access_token)
    }

    async fn token(&self, form: &[(&str, &str)]) -> Result<Tokens> {
        let resp = self
            .http
            .post(&self.token_url)
            .form(
                &form
                    .iter()
                    .copied()
                    .chain([
                        ("client_id", self.client_id.as_str()),
                        ("client_secret", self.client_secret.expose_secret()),
                    ])
                    .collect::<Vec<_>>(),
            )
            .send()
            .await
            .map_err(unreachable)?;
        if resp.status() == StatusCode::BAD_REQUEST {
            let body: Value = resp.json().await.unwrap_or_default();
            if body["error"] == "invalid_grant" {
                return Err(MotiveboxError::Unauthorized(
                    "YouTube no longer accepts this connection, connect the channel again"
                        .to_string(),
                ));
            }
            return Err(MotiveboxError::provider_permanent(
                NAME,
                format!("sign-in failed: {}", body["error"]),
            ));
        }
        read(resp).await
    }

    /// Best effort: the creator can also remove the permission in their Google account.
    pub async fn revoke(&self, refresh_token: &str) -> Result<()> {
        self.http
            .post(&self.revoke_url)
            .form(&[("token", refresh_token)])
            .send()
            .await
            .map_err(unreachable)?;
        Ok(())
    }

    pub async fn channel(&self, access_token: &str) -> Result<Channel> {
        let resp = self
            .http
            .get(format!("{}/youtube/v3/channels", self.api_url))
            .query(&[("part", "snippet"), ("mine", "true")])
            .bearer_auth(access_token)
            .send()
            .await
            .map_err(unreachable)?;
        let body: Value = read(resp).await?;
        let channel = &body["items"][0];
        let text = |value: &Value| value.as_str().map(str::to_string);
        match (text(&channel["id"]), text(&channel["snippet"]["title"])) {
            (Some(id), Some(title)) => Ok(Channel {
                id,
                title,
                thumbnail_url: text(&channel["snippet"]["thumbnails"]["default"]["url"]),
            }),
            _ => Err(MotiveboxError::Validation(
                "this Google account has no YouTube channel yet".to_string(),
            )),
        }
    }

    /// Opens an upload session and returns its address. The address alone allows the upload.
    pub async fn start_upload(
        &self,
        access_token: &str,
        details: &YoutubeDetails,
        bytes: u64,
    ) -> Result<String> {
        let resp = self
            .http
            .post(format!("{}/upload/youtube/v3/videos", self.api_url))
            .query(&[("uploadType", "resumable"), ("part", "snippet,status")])
            .bearer_auth(access_token)
            .header("x-upload-content-type", "video/mp4")
            .header("x-upload-content-length", bytes)
            .json(&details.body())
            .send()
            .await
            .map_err(unreachable)?;
        let resp = accepted(resp).await?;
        resp.headers()
            .get(header::LOCATION)
            .and_then(|v| v.to_str().ok())
            .filter(|session| session.starts_with(&self.api_url))
            .map(str::to_string)
            .ok_or_else(|| {
                MotiveboxError::provider_transient(NAME, "Google opened no upload session")
            })
    }

    pub async fn set_thumbnail(
        &self,
        access_token: &str,
        youtube_id: &str,
        jpeg: Vec<u8>,
    ) -> Result<()> {
        let resp = self
            .http
            .post(format!("{}/upload/youtube/v3/thumbnails/set", self.api_url))
            .query(&[("videoId", youtube_id), ("uploadType", "media")])
            .bearer_auth(access_token)
            .header(header::CONTENT_TYPE, "image/jpeg")
            .body(jpeg)
            .send()
            .await
            .map_err(unreachable)?;
        accepted(resp).await.map(|_| ())
    }

    /// Asks how much of the file has arrived.
    pub async fn upload_state(&self, session: &str, total: u64) -> Result<UploadState> {
        self.put(session, format!("bytes */{total}"), Bytes::new())
            .await
    }

    pub async fn send_piece(
        &self,
        session: &str,
        from: u64,
        piece: Bytes,
        total: u64,
    ) -> Result<UploadState> {
        let to = from + piece.len() as u64 - 1;
        self.put(session, format!("bytes {from}-{to}/{total}"), piece)
            .await
    }

    async fn put(&self, session: &str, range: String, body: Bytes) -> Result<UploadState> {
        let resp = self
            .http
            .put(session)
            .header(header::CONTENT_LENGTH, body.len())
            .header(header::CONTENT_RANGE, range)
            .body(body)
            .send()
            .await
            .map_err(unreachable)?;
        match resp.status().as_u16() {
            308 => {
                // `bytes=0-524287`, or no header when nothing has arrived.
                let next = resp
                    .headers()
                    .get(header::RANGE)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|v| v.rsplit('-').next())
                    .and_then(|v| v.parse::<u64>().ok())
                    .map_or(0, |last| last + 1);
                Ok(UploadState::Continue(next))
            }
            404 | 410 => Ok(UploadState::Gone),
            _ => read(resp).await.map(UploadState::Done),
        }
    }
}

fn unreachable(err: reqwest::Error) -> MotiveboxError {
    MotiveboxError::provider_transient(NAME, err.without_url().to_string())
}

async fn read<T: serde::de::DeserializeOwned>(resp: Response) -> Result<T> {
    accepted(resp).await?.json().await.map_err(unreachable)
}

async fn accepted(resp: Response) -> Result<Response> {
    let status = resp.status();
    if status.is_success() {
        return Ok(resp);
    }
    let body = resp.text().await.unwrap_or_default();
    let reason = serde_json::from_str::<Value>(&body).ok().and_then(|v| {
        v["error"]["errors"][0]["reason"]
            .as_str()
            .map(str::to_string)
    });
    let known = match reason.as_deref() {
        Some("quotaExceeded" | "rateLimitExceeded" | "userRateLimitExceeded") => {
            Some("YouTube takes no more uploads from Motivebox today, try again tomorrow")
        }
        Some("uploadLimitExceeded") => {
            Some("this channel reached YouTube's upload limit, try again tomorrow")
        }
        Some("youtubeSignupRequired") => Some("this Google account has no YouTube channel yet"),
        Some("insufficientPermissions") => {
            Some("connect the channel again and allow uploads on Google's page")
        }
        _ => None,
    };
    if let Some(message) = known {
        return Err(MotiveboxError::Validation(message.to_string()));
    }
    Err(crate::providers::map_provider_http_error(
        NAME,
        status,
        truncate_utf8(&body, 300),
    ))
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;

    use super::*;

    fn details() -> YoutubeDetails {
        YoutubeDetails {
            title: "Why legs ache".to_string(),
            description: String::new(),
            tags: vec!["fitness".to_string()],
            privacy: YoutubePrivacy::Private,
            publish_at: None,
            made_for_kids: false,
            synthetic_media: false,
        }
    }

    #[test]
    fn details_follow_youtubes_rules() {
        assert!(details().check().is_ok());
        let refused = [
            YoutubeDetails {
                title: " ".to_string(),
                ..details()
            },
            YoutubeDetails {
                title: "a".repeat(101),
                ..details()
            },
            YoutubeDetails {
                description: "a <b>".to_string(),
                ..details()
            },
            YoutubeDetails {
                publish_at: Some(Utc::now() - TimeDelta::hours(1)),
                ..details()
            },
            YoutubeDetails {
                publish_at: Some(Utc::now() + TimeDelta::hours(1)),
                privacy: YoutubePrivacy::Public,
                ..details()
            },
        ];
        for case in refused {
            assert!(case.check().is_err(), "{case:?}");
        }
    }

    #[test]
    fn what_youtube_did_wins_over_what_was_asked() {
        let video: UploadedVideo =
            serde_json::from_value(json!({ "id": "x", "status": { "privacyStatus": "private" } }))
                .expect("video");
        assert_eq!(
            video.privacy(YoutubePrivacy::Public),
            YoutubePrivacy::Private
        );
    }
}
