//! Motivebox's OAuth client at Google: who someone is, and permission to use their YouTube channel.

use std::sync::Arc;
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::Utc;
use motivebox_core::error::{MotiveboxError, Result};
use reqwest::{Client, StatusCode};
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use url::Url;

use crate::auth::db_error;
use crate::config::AppConfig;
use crate::security::build_http_client;
use crate::tenancy::as_system;
use crate::vault::{Sealed, Vault};
use crate::youtube::YouTube;

const NAME: &str = "google";
/// Google asks for no review of an app that only wants these.
const SIGN_IN_SCOPES: &str = "openid email profile";
/// Ties the sealed client secret to its row.
pub const CLIENT_SECRET_CONTEXT: &str = "platform/google-client";

/// Finds the client when it is needed, so one entered in the console works at once and everywhere.
#[derive(Clone)]
pub struct GoogleAccess {
    config: Arc<AppConfig>,
    pool: PgPool,
    vault: Option<Vault>,
}

impl GoogleAccess {
    pub fn new(config: Arc<AppConfig>, pool: PgPool, vault: Option<Vault>) -> Self {
        Self {
            config,
            pool,
            vault,
        }
    }

    /// The client from the console, or else the one in the server's settings.
    pub async fn client(&self) -> Result<Option<Google>> {
        let Some(vault) = &self.vault else {
            return Ok(None);
        };
        let saved: Option<(String, Vec<u8>, Vec<u8>)> = as_system(
            sqlx::query_as("SELECT client_id, nonce, ciphertext FROM google_client")
                .fetch_optional(&self.pool),
        )
        .await
        .map_err(db_error)?;
        let (id, secret) = match saved {
            Some((id, nonce, ciphertext)) => {
                let secret = vault.open(&Sealed { nonce, ciphertext }, CLIENT_SECRET_CONTEXT)?;
                let secret = String::from_utf8(secret).map_err(|_| {
                    MotiveboxError::Internal("stored Google secret is damaged".to_string())
                })?;
                (id, SecretString::from(secret))
            }
            None => match (
                self.config.google_client_id.clone(),
                self.config.google_client_secret.clone(),
            ) {
                (Some(id), Some(secret)) => (id, secret),
                _ => return Ok(None),
            },
        };
        Google::new(&self.config, id, secret).map(Some)
    }

    pub async fn youtube(&self) -> Result<Option<YouTube>> {
        self.client()
            .await?
            .map(|google| YouTube::new(&self.config, google))
            .transpose()
    }
}

#[derive(Clone)]
pub struct Google {
    http: Client,
    client_id: String,
    client_secret: SecretString,
    consent_url: String,
    token_url: String,
    revoke_url: String,
    sign_in_redirect: String,
}

#[derive(Deserialize)]
pub struct Tokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    id_token: Option<String>,
}

/// Who Google says is there.
#[derive(Debug, PartialEq, Eq)]
pub struct Identity {
    pub google_id: String,
    pub email: String,
    pub name: Option<String>,
}

/// The address at Google, or at the stand-in for it.
pub fn google_url(config: &AppConfig, real: &str, path: &str) -> String {
    match &config.google_base_url {
        Some(stand_in) => format!("{}{path}", stand_in.trim_end_matches('/')),
        None => format!("{real}{path}"),
    }
}

pub fn sign_in_redirect(config: &AppConfig) -> String {
    format!("{}/api/v1/auth/google/callback", config.public_base_url)
}

impl Google {
    pub fn new(config: &AppConfig, client_id: String, client_secret: SecretString) -> Result<Self> {
        Ok(Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(20))?,
            client_id,
            client_secret,
            consent_url: google_url(config, "https://accounts.google.com", "/o/oauth2/v2/auth"),
            token_url: google_url(config, "https://oauth2.googleapis.com", "/token"),
            revoke_url: google_url(config, "https://oauth2.googleapis.com", "/revoke"),
            sign_in_redirect: sign_in_redirect(config),
        })
    }

    /// Google's page where the person agrees to `scopes`.
    pub fn consent_page(
        &self,
        scopes: &str,
        redirect_url: &str,
        state: &str,
        code_verifier: &str,
        more: &[(&str, &str)],
    ) -> Result<String> {
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(code_verifier.as_bytes()));
        let fixed = [
            ("client_id", self.client_id.as_str()),
            ("redirect_uri", redirect_url),
            ("response_type", "code"),
            ("scope", scopes),
            ("state", state),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
        ];
        Url::parse_with_params(&self.consent_url, fixed.iter().chain(more))
            .map(String::from)
            .map_err(|err| MotiveboxError::Internal(format!("consent page address: {err}")))
    }

    /// `email` picks the account when we know which one it has to be.
    pub fn sign_in_page(
        &self,
        state: &str,
        code_verifier: &str,
        nonce: &str,
        email: Option<&str>,
    ) -> Result<String> {
        let account = match email {
            Some(email) => ("login_hint", email),
            None => ("prompt", "select_account"),
        };
        let more = [("nonce", nonce), account];
        let redirect = &self.sign_in_redirect;
        self.consent_page(SIGN_IN_SCOPES, redirect, state, code_verifier, &more)
    }

    /// Turns the code from the sign-in page into the person.
    pub async fn identity(&self, code: &str, code_verifier: &str, nonce: &str) -> Result<Identity> {
        let tokens = self
            .exchange(code, code_verifier, &self.sign_in_redirect)
            .await?;
        let token = tokens.id_token.ok_or_else(|| {
            MotiveboxError::provider_permanent(NAME, "Google did not say who signed in")
        })?;
        read_identity(&token, &self.client_id, nonce, Utc::now().timestamp())
    }

    pub async fn exchange(
        &self,
        code: &str,
        code_verifier: &str,
        redirect_url: &str,
    ) -> Result<Tokens> {
        self.token(&[
            ("grant_type", "authorization_code"),
            ("code", code),
            ("code_verifier", code_verifier),
            ("redirect_uri", redirect_url),
        ])
        .await
    }

    /// `Unauthorized` means that Google no longer accepts the code or refresh token.
    pub async fn token(&self, form: &[(&str, &str)]) -> Result<Tokens> {
        match self.ask_token(form).await? {
            Ok(tokens) => Ok(tokens),
            Err(reason) if reason == "invalid_grant" => Err(MotiveboxError::Unauthorized(
                "YouTube no longer accepts this connection, connect the channel again".to_string(),
            )),
            Err(reason) => Err(MotiveboxError::provider_permanent(
                NAME,
                format!("sign-in failed: {reason}"),
            )),
        }
    }

    /// Whether Google knows this client and its secret. A made-up code tells, because Google looks
    /// at the client first.
    pub async fn check(&self) -> Result<()> {
        let form = [
            ("grant_type", "authorization_code"),
            ("code", "motivebox-check"),
            ("redirect_uri", self.sign_in_redirect.as_str()),
        ];
        match self.ask_token(&form).await? {
            Err(reason)
                if matches!(
                    reason.as_str(),
                    "invalid_client" | "unauthorized_client" | "deleted_client"
                ) =>
            {
                Err(MotiveboxError::Validation(
                    "Google does not accept this client ID and secret together".to_string(),
                ))
            }
            _ => Ok(()),
        }
    }

    /// The tokens, or Google's code for why there are none.
    async fn ask_token(
        &self,
        form: &[(&str, &str)],
    ) -> Result<std::result::Result<Tokens, String>> {
        let client = [
            ("client_id", self.client_id.as_str()),
            ("client_secret", self.client_secret.expose_secret()),
        ];
        let resp = self
            .http
            .post(&self.token_url)
            .form(&form.iter().chain(&client).collect::<Vec<_>>())
            .send()
            .await
            .map_err(unreachable)?;
        let status = resp.status();
        if status.is_success() {
            return resp.json().await.map(Ok).map_err(unreachable);
        }
        if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
            return Err(MotiveboxError::provider_transient(
                NAME,
                format!("Google answered {status}"),
            ));
        }
        let body: Value = resp.json().await.unwrap_or_default();
        Ok(Err(body["error"].as_str().unwrap_or("unknown").to_string()))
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
}

fn unreachable(err: reqwest::Error) -> MotiveboxError {
    MotiveboxError::provider_transient(NAME, err.without_url().to_string())
}

/// Reads an ID token that came straight from Google over TLS, which is why its signature needs no
/// check (OpenID Connect Core 3.1.3.7). Never use this for a token that a browser sent.
fn read_identity(token: &str, client_id: &str, nonce: &str, now: i64) -> Result<Identity> {
    let refuse = |why: &str| MotiveboxError::provider_permanent(NAME, format!("ID token: {why}"));
    let claims: Value = token
        .split('.')
        .nth(1)
        .and_then(|part| URL_SAFE_NO_PAD.decode(part).ok())
        .and_then(|json| serde_json::from_slice(&json).ok())
        .ok_or_else(|| refuse("unreadable"))?;
    let text = |name: &str| claims[name].as_str().filter(|value| !value.is_empty());
    if !matches!(
        text("iss"),
        Some("https://accounts.google.com" | "accounts.google.com")
    ) {
        return Err(refuse("from somebody else"));
    }
    if text("aud") != Some(client_id) || text("nonce") != Some(nonce) {
        return Err(refuse("made for another sign-in"));
    }
    if claims["exp"].as_i64().is_none_or(|exp| exp <= now) {
        return Err(refuse("expired"));
    }
    // Google writes this as a boolean or as text.
    let verified = claims["email_verified"] == true || claims["email_verified"] == "true";
    let (Some(google_id), Some(email), true) = (text("sub"), text("email"), verified) else {
        return Err(MotiveboxError::Validation(
            "this Google account has no confirmed email address".to_string(),
        ));
    };
    Ok(Identity {
        google_id: google_id.to_string(),
        email: email.trim().to_lowercase(),
        name: text("name").map(|name| name.trim().chars().take(60).collect()),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn read(change: impl Fn(&mut Value)) -> Result<Identity> {
        let mut claims = json!({
            "iss": "https://accounts.google.com", "aud": "us", "nonce": "n", "exp": 200,
            "sub": "42", "email": "Rani@Example.com", "email_verified": true, "name": "Rani",
        });
        change(&mut claims);
        let token = format!("e30.{}.sig", URL_SAFE_NO_PAD.encode(claims.to_string()));
        read_identity(&token, "us", "n", 100)
    }

    #[test]
    fn an_id_token_counts_only_for_this_sign_in() {
        let rani = Identity {
            google_id: "42".to_string(),
            email: "rani@example.com".to_string(),
            name: Some("Rani".to_string()),
        };
        assert_eq!(read(|_| ()).unwrap(), rani);
        assert_eq!(read(|c| c["email_verified"] = json!("true")).unwrap(), rani);
        for (claim, value) in [
            ("iss", json!("https://evil.example")),
            ("aud", json!("another app")),
            ("nonce", json!("another trip")),
            ("exp", json!(100)),
            ("sub", json!("")),
            ("email_verified", json!(false)),
            ("email_verified", json!("false")),
        ] {
            assert!(read(|c| c[claim] = value.clone()).is_err(), "{claim}");
        }
        assert!(read_identity("nonsense", "us", "n", 100).is_err());
    }
}
