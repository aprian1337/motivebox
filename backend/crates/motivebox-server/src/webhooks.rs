//! Tells other programs when a job or a run is over. The database writes down each piece of news with
//! the change itself; here it is signed the way standardwebhooks.com describes, sent, and sent again
//! while nobody answers.

use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use chrono::{DateTime, Utc};
use hmac::{Hmac, Mac};
use motivebox_core::error::{MotiveboxError, Result};
use reqwest::Client;
use serde_json::{Value, json};
use sha2::Sha256;
use sqlx::{FromRow, PgPool};
use tokio::task::JoinSet;
use uuid::Uuid;

use crate::config::AppConfig;
use crate::security::build_http_client;
use crate::storage::MediaStorage;
use crate::vault::{Sealed, Vault};

/// Minutes to wait after each attempt that failed. The news is given up after the last one.
const RETRY_MINUTES: [i32; 6] = [1, 5, 30, 120, 360, 1440];
const BATCH: i64 = 20;
const TIMEOUT: Duration = Duration::from_secs(10);
pub const KEPT_DAYS: i32 = 30;

pub fn secret_context(endpoint_id: Uuid) -> String {
    format!("webhook/{endpoint_id}")
}

/// `secret` is what the customer sees: `whsec_` and the key in base64.
fn sign(secret: &str, id: Uuid, timestamp: i64, body: &[u8]) -> Result<String> {
    let key = secret
        .strip_prefix("whsec_")
        .and_then(|encoded| BASE64.decode(encoded).ok())
        .ok_or_else(|| MotiveboxError::Internal("a webhook secret is damaged".to_string()))?;
    let mut mac = Hmac::<Sha256>::new_from_slice(&key).expect("HMAC takes any key length");
    mac.update(format!("{id}.{timestamp}.").as_bytes());
    mac.update(body);
    Ok(format!("v1,{}", BASE64.encode(mac.finalize().into_bytes())))
}

#[derive(FromRow)]
struct Due {
    id: Uuid,
    organization_id: Uuid,
    endpoint_id: Uuid,
    event: String,
    data_json: Value,
    attempts: i32,
    created_at: DateTime<Utc>,
    url: String,
    secret_nonce: Vec<u8>,
    secret_ciphertext: Vec<u8>,
}

#[derive(Clone)]
pub struct Webhooks {
    pool: PgPool,
    storage: MediaStorage,
    vault: Vault,
    http: Client,
    public_base_url: String,
}

impl Webhooks {
    /// `None` without a vault, which only local mode lacks.
    pub fn new(
        config: &AppConfig,
        pool: PgPool,
        storage: MediaStorage,
        vault: Option<Vault>,
    ) -> Result<Option<Self>> {
        let Some(vault) = vault else {
            return Ok(None);
        };
        Ok(Some(Self {
            pool,
            storage,
            vault,
            http: build_http_client(config.provider_network(), TIMEOUT)?,
            public_base_url: config.public_base_url.clone(),
        }))
    }

    pub async fn send_due(&self) -> Result<()> {
        // Pushed into the future first, so that no other server sends the same news meanwhile.
        let due: Vec<Due> = sqlx::query_as(
            r#"
            WITH picked AS (
                SELECT id FROM webhook_deliveries
                WHERE status = 'waiting' AND next_attempt_at <= NOW()
                ORDER BY next_attempt_at LIMIT $1
                FOR UPDATE SKIP LOCKED
            )
            UPDATE webhook_deliveries d
            SET attempts = attempts + 1, next_attempt_at = NOW() + INTERVAL '2 minutes'
            FROM picked, webhook_endpoints e
            WHERE d.id = picked.id AND e.id = d.endpoint_id
            RETURNING d.id, d.organization_id, d.endpoint_id, d.event, d.data_json, d.attempts,
                      d.created_at, e.url, e.secret_nonce, e.secret_ciphertext
            "#,
        )
        .bind(BATCH)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        let mut sending = JoinSet::new();
        for news in due {
            let this = self.clone();
            sending.spawn(crate::tenancy::as_system(async move {
                if let Err(err) = this.send(news).await {
                    tracing::error!(error = %err, "a webhook could not be sent");
                }
            }));
        }
        while sending.join_next().await.is_some() {}
        Ok(())
    }

    async fn send(&self, news: Due) -> Result<()> {
        let secret = self.vault.open(
            &Sealed {
                nonce: news.secret_nonce.clone(),
                ciphertext: news.secret_ciphertext.clone(),
            },
            &secret_context(news.endpoint_id),
        )?;
        let secret = String::from_utf8(secret)
            .map_err(|_| MotiveboxError::Internal("a webhook secret is damaged".to_string()))?;
        let mut data = news.data_json.clone();
        if news.event == "job.succeeded" && data["stage"] == "render" {
            data["export"] = self.newest_export(&news).await?;
        }
        let body = json!({ "type": news.event, "timestamp": news.created_at, "data": data });
        let body = body.to_string().into_bytes();
        let now = Utc::now().timestamp();
        let answer = self
            .http
            .post(&news.url)
            .header("content-type", "application/json")
            .header("user-agent", "Motivebox-Webhooks/1")
            .header("webhook-id", news.id.to_string())
            .header("webhook-timestamp", now.to_string())
            .header("webhook-signature", sign(&secret, news.id, now, &body)?)
            .body(body)
            .send()
            .await;
        let (delivered, answer) = match answer {
            Ok(resp) => (
                resp.status().is_success(),
                format!("HTTP {}", resp.status().as_u16()),
            ),
            Err(err) if err.is_timeout() => (false, "no answer in 10 seconds".to_string()),
            Err(_) => (false, "could not connect".to_string()),
        };
        let wait = usize::try_from(news.attempts - 1)
            .ok()
            .and_then(|i| RETRY_MINUTES.get(i));
        sqlx::query(
            r#"
            UPDATE webhook_deliveries
            SET status = $2, answer = $3, next_attempt_at = NOW() + make_interval(mins => $4)
            WHERE id = $1
            "#,
        )
        .bind(news.id)
        .bind(match (delivered, wait) {
            (true, _) => "delivered",
            (false, Some(_)) => "waiting",
            (false, None) => "failed",
        })
        .bind(answer)
        .bind(wait.copied().unwrap_or(0))
        .execute(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(())
    }

    async fn newest_export(&self, news: &Due) -> Result<Value> {
        let asset: Option<(Uuid, String)> = sqlx::query_as(
            "SELECT asset_id, resolution FROM render_artifacts WHERE organization_id = $1 AND video_id::TEXT = $2 ORDER BY created_at DESC LIMIT 1",
        )
        .bind(news.organization_id)
        .bind(news.data_json["video_id"].as_str())
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(asset.map_or(Value::Null, |(asset_id, resolution)| {
            let path = self
                .storage
                .signed_media_path(news.organization_id, asset_id);
            json!({
                "asset_id": asset_id,
                "resolution": resolution,
                "download_url": format!("{}{path}&download=1", self.public_base_url),
            })
        }))
    }
}

/// What the other side has forgotten too.
pub async fn forget_old(pool: &PgPool) -> Result<()> {
    sqlx::query(
        "DELETE FROM webhook_deliveries WHERE status <> 'waiting' AND created_at < NOW() - make_interval(days => $1)",
    )
    .bind(KEPT_DAYS)
    .execute(pool)
    .await
    .map_err(db_err)?;
    Ok(())
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    tracing::error!(error = %err, "webhook database operation failed");
    MotiveboxError::Internal("database operation failed".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_signature_covers_the_moment_and_the_body() {
        let secret = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
        let id = Uuid::nil();
        let first = sign(secret, id, 1_614_265_330, b"{\"test\": 2432232314}").unwrap();
        assert!(first.starts_with("v1,"));
        assert_eq!(
            first,
            sign(secret, id, 1_614_265_330, b"{\"test\": 2432232314}").unwrap()
        );
        assert_ne!(
            first,
            sign(secret, id, 1_614_265_331, b"{\"test\": 2432232314}").unwrap()
        );
        assert!(sign("no prefix", id, 0, b"").is_err());
    }
}
