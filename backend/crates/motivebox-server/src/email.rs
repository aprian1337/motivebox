//! Transactional email. A message is stored in the transaction of the event it reports and sent
//! by the worker afterwards, so neither a crash nor a slow mail service loses or repeats one.

use std::time::Duration;

use motivebox_core::error::{MotiveboxError, Result};
use reqwest::{Client, StatusCode};
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde_json::json;
use sqlx::{FromRow, PgConnection, PgPool};
use tracing::{error, warn};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::security::build_http_client;

const RESEND_URL: &str = "https://api.resend.com";
const BATCH: i64 = 20;
const MAX_ATTEMPTS: i32 = 6;

pub struct Message<'a> {
    pub organization_id: Option<Uuid>,
    pub kind: &'static str,
    pub to: &'a str,
    pub subject: String,
    pub paragraphs: Vec<String>,
    /// Label and address of the one button.
    pub button: Option<(&'static str, String)>,
    /// A second message with the same key is not sent.
    pub dedupe_key: String,
}

/// Stores a message. Returns false if it was stored before.
pub async fn queue(conn: &mut PgConnection, message: Message<'_>) -> Result<bool> {
    let html = html(&message);
    let text = text(&message);
    let stored = sqlx::query(
        r#"
        INSERT INTO email_outbox (id, organization_id, kind, to_email, subject, html, body_text, dedupe_key)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (dedupe_key) DO NOTHING
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(message.organization_id)
    .bind(message.kind)
    .bind(message.to)
    .bind(&message.subject)
    .bind(html)
    .bind(text)
    .bind(&message.dedupe_key)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(stored.rows_affected() > 0)
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn html(message: &Message<'_>) -> String {
    let paragraphs: String = message
        .paragraphs
        .iter()
        .map(|p| format!("<p style=\"margin:0 0 16px\">{}</p>", escape(p)))
        .collect();
    let button = message
        .button
        .as_ref()
        .map(|(label, url)| {
            format!(
                "<p style=\"margin:24px 0\"><a href=\"{url}\" style=\"background:#1a1a1a;color:#ffffff;\
                 display:inline-block;padding:12px 20px;border-radius:8px;text-decoration:none;\
                 font-weight:600\">{}</a></p>",
                escape(label),
                url = escape(url)
            )
        })
        .unwrap_or_default();
    format!(
        "<!doctype html><html lang=\"en\"><body style=\"margin:0;background:#ffffff;color:#1a1a1a;\
         font:16px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif\">\
         <div style=\"max-width:520px;margin:0 auto;padding:32px 24px\">\
         <p style=\"margin:0 0 32px;font-weight:700;font-size:18px\">motivebox</p>\
         <h1 style=\"margin:0 0 16px;font-size:22px;line-height:1.3\">{}</h1>{paragraphs}{button}\
         </div></body></html>",
        escape(&message.subject)
    )
}

fn text(message: &Message<'_>) -> String {
    let mut lines = message.paragraphs.clone();
    if let Some((label, url)) = &message.button {
        lines.push(format!("{label}: {url}"));
    }
    lines.push("motivebox".to_string());
    lines.join("\n\n")
}

/// Sends through Resend.
#[derive(Clone)]
pub struct Mailer {
    http: Client,
    base_url: String,
    api_key: SecretString,
    from: String,
}

#[derive(FromRow)]
struct Queued {
    id: Uuid,
    to_email: String,
    subject: String,
    html: String,
    body_text: String,
    attempts: i32,
}

impl Mailer {
    /// None without an API key: messages then wait in the outbox.
    pub fn from_config(config: &AppConfig) -> Result<Option<Self>> {
        let Some(api_key) = config.resend_api_key.clone() else {
            return Ok(None);
        };
        Ok(Some(Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(20))?,
            base_url: config
                .resend_base_url
                .clone()
                .unwrap_or_else(|| RESEND_URL.to_string()),
            api_key,
            from: config.email_from.clone(),
        }))
    }

    /// Whether Resend knows the key, and may send from the address.
    pub async fn check(&self) -> Result<()> {
        #[derive(Deserialize)]
        struct Domains {
            data: Vec<Domain>,
        }
        #[derive(Deserialize)]
        struct Domain {
            name: String,
            status: String,
        }
        #[derive(Default, Deserialize)]
        struct Refusal {
            #[serde(default)]
            name: String,
        }
        let refused = |why: String| Err(MotiveboxError::Validation(why));
        let failed =
            |err: reqwest::Error| MotiveboxError::provider_transient("resend", err.to_string());
        let resp = self
            .http
            .get(format!("{}/domains", self.base_url.trim_end_matches('/')))
            .bearer_auth(self.api_key.expose_secret())
            .send()
            .await
            .map_err(failed)?;
        let status = resp.status();
        if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
            return Err(crate::providers::map_provider_http_error(
                "resend", status, "",
            ));
        }
        if !status.is_success() {
            let why: Refusal = resp.json().await.unwrap_or_default();
            // A key that may only send is the better one to have. It cannot tell its domains.
            if status == StatusCode::UNAUTHORIZED && why.name == "restricted_api_key" {
                return Ok(());
            }
            return refused("Resend does not accept this API key".to_string());
        }
        let domains: Domains = resp.json().await.map_err(failed)?;
        let domain = self
            .from
            .rsplit('@')
            .next()
            .unwrap_or_default()
            .trim_end_matches('>')
            .to_ascii_lowercase();
        let ready = domains
            .data
            .iter()
            .any(|known| known.status == "verified" && known.name == domain);
        if !ready {
            return refused(format!(
                "{domain} is not verified at Resend yet, add it there under Domains"
            ));
        }
        Ok(())
    }

    /// A message to see that email arrives, sent now and not through the outbox.
    pub async fn send_test(&self, to: &str) -> Result<()> {
        let text = "Email from Motivebox arrives.".to_string();
        self.send(&Queued {
            id: Uuid::new_v4(),
            to_email: to.to_string(),
            subject: "A test from Motivebox".to_string(),
            html: format!("<p>{text}</p>"),
            body_text: text,
            attempts: 0,
        })
        .await
    }

    /// Sends what is due. Each message is locked while it is sent, so two workers never send one
    /// twice, and Resend drops a repeat that carries the same key.
    pub async fn send_due(&self, pool: &PgPool) -> Result<()> {
        for _ in 0..BATCH {
            let mut tx = pool.begin().await.map_err(db_err)?;
            let next: Option<Queued> = sqlx::query_as(
                r#"
                SELECT id, to_email, subject, html, body_text, attempts FROM email_outbox
                WHERE status = 'queued' AND run_after <= NOW()
                ORDER BY run_after
                FOR UPDATE SKIP LOCKED
                LIMIT 1
                "#,
            )
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
            let Some(message) = next else {
                return Ok(());
            };
            let (status, problem) = match self.send(&message).await {
                Ok(()) => ("sent", None),
                Err(err) => {
                    let give_up = !err.is_retryable() || message.attempts + 1 >= MAX_ATTEMPTS;
                    warn!(message_id = %message.id, give_up, error = %err, "email was not sent");
                    (
                        if give_up { "failed" } else { "queued" },
                        Some(err.to_string()),
                    )
                }
            };
            sqlx::query(
                r#"
                UPDATE email_outbox
                SET status = $2, last_error = $3, attempts = attempts + 1,
                    -- One-time links do not stay readable in the database.
                    html = CASE WHEN $2 = 'queued' THEN html ELSE '' END,
                    body_text = CASE WHEN $2 = 'queued' THEN body_text ELSE '' END,
                    sent_at = CASE WHEN $2 = 'sent' THEN NOW() END,
                    run_after = NOW() + make_interval(secs => 60 * POWER(3, attempts))
                WHERE id = $1
                "#,
            )
            .bind(message.id)
            .bind(status)
            .bind(problem)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
            tx.commit().await.map_err(db_err)?;
        }
        Ok(())
    }

    async fn send(&self, message: &Queued) -> Result<()> {
        let failed =
            |err: reqwest::Error| MotiveboxError::provider_transient("resend", err.to_string());
        let resp = self
            .http
            .post(format!("{}/emails", self.base_url.trim_end_matches('/')))
            .bearer_auth(self.api_key.expose_secret())
            .header("idempotency-key", message.id.to_string())
            .json(&json!({
                "from": self.from,
                "to": [message.to_email],
                "subject": message.subject,
                "html": message.html,
                "text": message.body_text,
            }))
            .send()
            .await
            .map_err(failed)?;
        let status = resp.status();
        if status.is_success() {
            return Ok(());
        }
        let body = resp.text().await.unwrap_or_default();
        Err(crate::providers::map_provider_http_error(
            "resend", status, &body,
        ))
    }
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "email query failed");
    MotiveboxError::Internal("internal database error".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_from_customers_cannot_add_markup() {
        let message = Message {
            organization_id: None,
            kind: "member",
            to: "a@example.com",
            subject: "Join <b>Studio</b>".to_string(),
            paragraphs: vec!["\"A\" & <script>".to_string()],
            button: Some(("Join", "https://app.example/welcome/x".to_string())),
            dedupe_key: "x".to_string(),
        };
        let html = html(&message);
        assert!(html.contains("Join &lt;b&gt;Studio&lt;/b&gt;"));
        assert!(html.contains("&quot;A&quot; &amp; &lt;script&gt;"));
        assert!(text(&message).ends_with("Join: https://app.example/welcome/x\n\nmotivebox"));
    }
}
