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

/// The picture at the top. `scripts/dev/render-brand.mjs` draws them, and Studio serves them.
#[derive(Clone, Copy)]
pub enum Header {
    /// Only the logo: money, passwords, notices.
    Plain,
    Welcome,
    Notes,
    Approved,
}

impl Header {
    /// File, height at a width of 560, and the color that shows until it has loaded.
    fn picture(self) -> (&'static str, u32, &'static str) {
        match self {
            Self::Plain => ("plain", 94, "#fcc24c"),
            Self::Welcome => ("welcome", 232, "#fcc24c"),
            Self::Notes => ("notes", 232, "#b593ff"),
            Self::Approved => ("approved", 232, "#4cc38a"),
        }
    }
}

pub struct Message<'a> {
    pub organization_id: Option<Uuid>,
    pub kind: &'static str,
    /// Address of Studio, where the pictures are.
    pub site: &'a str,
    pub header: Header,
    pub to: &'a str,
    pub subject: String,
    pub paragraphs: Vec<String>,
    /// Facts under the text, such as the number of an order.
    pub details: Vec<(&'static str, String)>,
    /// Label and address of the one button.
    pub button: Option<(&'static str, String)>,
    /// A second message with the same key is not sent.
    pub dedupe_key: String,
}

/// Stores a message. Returns false if it was stored before.
pub async fn queue(conn: &mut PgConnection, message: Message<'_>) -> Result<bool> {
    store(conn, message, None).await
}

/// Stores an offer. Unlike news about an account, people can stop these, so it carries a link for
/// them and one for their mail app.
pub async fn queue_offer(
    conn: &mut PgConnection,
    message: Message<'_>,
    unsubscribe_key: Uuid,
) -> Result<bool> {
    let site = message.site;
    let stop = Unsubscribe {
        page: format!("{site}/unsubscribe/{unsubscribe_key}"),
        one_click: format!("{site}/api/v1/unsubscribe/{unsubscribe_key}"),
    };
    store(conn, message, Some(stop)).await
}

struct Unsubscribe {
    page: String,
    one_click: String,
}

async fn store(
    conn: &mut PgConnection,
    message: Message<'_>,
    stop: Option<Unsubscribe>,
) -> Result<bool> {
    let mut html = html(&message);
    let mut text = text(&message);
    if let Some(stop) = &stop {
        let page = escape(&stop.page);
        html = html.replace(
            FOOT_END,
            &format!("<br><a href=\"{page}\" style=\"color:#6e6c74\">Stop emails with offers</a>{FOOT_END}"),
        );
        text = format!("{text}\n\nStop emails with offers: {}", stop.page);
    }
    let stored = sqlx::query(
        r#"
        INSERT INTO email_outbox (
            id, organization_id, kind, to_email, subject, html, body_text, dedupe_key, unsubscribe_url
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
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
    .bind(stop.map(|stop| stop.one_click))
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

/// Why this person gets the message, for the foot of it.
fn reason(kind: &str) -> &'static str {
    match kind {
        "signup" | "signup_existing" | "password_reset" => {
            "You get this because someone entered this address on Motivebox."
        }
        "admin_reset" => {
            "You get this because someone entered this address on the Motivebox operations console."
        }
        "invite" => "You get this because the people behind Motivebox invited this address.",
        "member" => "You get this because someone invited this address to their workspace.",
        "review" => "You get this because you shared this episode for review.",
        "operator_alert" => "You get this because you look after this Motivebox server.",
        _ => "You get this because you own a workspace on Motivebox.",
    }
}

/// Whether the button holds a link that works once, which people may have to copy.
fn has_one_time_link(kind: &str) -> bool {
    matches!(
        kind,
        "signup" | "password_reset" | "admin_reset" | "invite" | "member"
    )
}

// Mail apps know tables and inline styles. The style block only adds dark mode and phones, and the
// message reads well where it is ignored.
const STYLE: &str = "\
    @media (max-width:600px){.page{padding:16px 12px 32px!important}.body{padding:28px 24px 32px!important}\
    .title{font-size:25px!important}.foot{padding:20px 24px 0!important}}\
    @media (prefers-color-scheme:dark){.page{background:#131216!important}.card{background:#1c1b20!important}\
    .title,.fact{color:#f6f5f8!important}.text{color:#bebbc6!important}.small,.small a{color:#9a97a3!important}\
    .line{border-color:#322f38!important}.button{background:#f6f5f8!important}.button a{color:#19171c!important}}";
const FONT: &str = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const FOOT_END: &str = "</td></tr></table></td></tr></table></body></html>";

fn html(message: &Message<'_>) -> String {
    let title = escape(&message.subject);
    let site = escape(message.site);
    let (picture, height, color) = message.header.picture();
    // The line that the inbox shows after the subject.
    let preview = message
        .paragraphs
        .first()
        .map(|p| {
            format!(
                "<div style=\"display:none;max-height:0;overflow:hidden\">{}</div>",
                escape(p)
            )
        })
        .unwrap_or_default();
    let paragraphs: String = message
        .paragraphs
        .iter()
        .map(|p| {
            format!(
                "<p class=\"text\" style=\"margin:0 0 14px;font-size:16px;line-height:1.55;color:#55535a;\
                 overflow-wrap:anywhere\">{}</p>",
                escape(p)
            )
        })
        .collect();
    let mut details: String = message
        .details
        .iter()
        .map(|(label, value)| {
            format!(
                "<tr><td class=\"small line\" valign=\"top\" style=\"padding:12px 16px 12px 0;\
                 border-top:1px solid #e5e4e7;font-size:14px;line-height:1.5;color:#6e6c74\">{}</td>\
                 <td class=\"fact line\" align=\"right\" style=\"padding:12px 0;border-top:1px solid #e5e4e7;\
                 font-size:14px;line-height:1.5;font-weight:600;color:#19171c;word-break:break-word\">{}</td></tr>",
                escape(label),
                escape(value)
            )
        })
        .collect();
    if !details.is_empty() {
        details = format!(
            "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" \
             style=\"margin:24px 0 0;{FONT}\">{details}</table>"
        );
    }
    let button = message
        .button
        .as_ref()
        .map(|(label, url)| {
            let url = escape(url);
            let copy = if has_one_time_link(message.kind) {
                format!(
                    "<p class=\"small\" style=\"margin:24px 0 0;font-size:13px;line-height:1.5;color:#6e6c74\">\
                     If the button does not work, open this address:<br>\
                     <a href=\"{url}\" style=\"color:#6e6c74;word-break:break-all\">{url}</a></p>"
                )
            } else {
                String::new()
            };
            format!(
                "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:28px 0 0\"><tr>\
                 <td class=\"button\" bgcolor=\"#19171c\" style=\"border-radius:999px;background:#19171c\">\
                 <a href=\"{url}\" style=\"display:inline-block;padding:14px 26px;{FONT};font-size:16px;\
                 line-height:20px;font-weight:600;color:#ffffff;text-decoration:none\">{}</a></td></tr></table>{copy}",
                escape(label)
            )
        })
        .unwrap_or_default();
    format!(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">\
         <meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\
         <meta name=\"color-scheme\" content=\"light dark\">\
         <meta name=\"supported-color-schemes\" content=\"light dark\">\
         <title>{title}</title><style>:root{{color-scheme:light dark}}{STYLE}</style></head>\
         <body style=\"margin:0;padding:0\">{preview}\
         <table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\"><tr>\
         <td class=\"page\" align=\"center\" bgcolor=\"#f2f1f3\" style=\"padding:40px 16px 48px;background:#f2f1f3;{FONT}\">\
         <table role=\"presentation\" width=\"560\" cellpadding=\"0\" cellspacing=\"0\" style=\"width:100%;max-width:560px\">\
         <tr><td bgcolor=\"{color}\" style=\"border-radius:24px 24px 0 0;background:{color};overflow:hidden\">\
         <img src=\"{site}/email/{picture}.png\" width=\"560\" height=\"{height}\" alt=\"motivebox\" \
         style=\"display:block;width:100%;height:auto;border:0;border-radius:24px 24px 0 0;{FONT};\
         font-size:24px;font-weight:800;color:#19171c\"></td></tr>\
         <tr><td class=\"card body\" bgcolor=\"#ffffff\" style=\"padding:36px 40px 40px;border-radius:0 0 24px 24px;background:#ffffff\">\
         <h1 class=\"title\" style=\"margin:0 0 14px;font-size:30px;line-height:1.15;letter-spacing:-0.03em;\
         font-weight:800;color:#19171c;overflow-wrap:anywhere\">{title}</h1>\
         {paragraphs}{details}{button}</td></tr>\
         <tr><td class=\"small foot\" style=\"padding:24px 40px 0;font-size:13px;line-height:1.55;color:#6e6c74\">\
         {}<br><a href=\"{site}\" style=\"color:#6e6c74;font-weight:600;text-decoration:none\">motivebox</a> \
         Make ideas move.{FOOT_END}",
        reason(message.kind)
    )
}

fn text(message: &Message<'_>) -> String {
    let mut parts = message.paragraphs.clone();
    if !message.details.is_empty() {
        let details: Vec<String> = message
            .details
            .iter()
            .map(|(label, value)| format!("{label}: {value}"))
            .collect();
        parts.push(details.join("\n"));
    }
    if let Some((label, url)) = &message.button {
        parts.push(format!("{label}: {url}"));
    }
    parts.push(reason(message.kind).to_string());
    parts.push("motivebox".to_string());
    parts.join("\n\n")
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
    unsubscribe_url: Option<String>,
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
    pub async fn send_test(&self, to: &str, site: &str) -> Result<()> {
        let message = Message {
            organization_id: None,
            kind: "operator_alert",
            site,
            header: Header::Plain,
            to,
            subject: "A test from Motivebox".to_string(),
            paragraphs: vec!["Email from Motivebox arrives.".to_string()],
            details: vec![],
            button: None,
            dedupe_key: String::new(),
        };
        self.send(&Queued {
            id: Uuid::new_v4(),
            to_email: to.to_string(),
            html: html(&message),
            body_text: text(&message),
            subject: message.subject,
            unsubscribe_url: None,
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
                SELECT id, to_email, subject, html, body_text, unsubscribe_url, attempts
                FROM email_outbox
                WHERE status = 'queued' AND run_after <= NOW()
                -- Nobody waits for a password link behind a thousand offers.
                ORDER BY unsubscribe_url IS NOT NULL, run_after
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
        let mut body = json!({
            "from": self.from,
            "to": [message.to_email],
            "subject": message.subject,
            "html": message.html,
            "text": message.body_text,
        });
        if let Some(url) = &message.unsubscribe_url {
            body["headers"] = json!({
                "List-Unsubscribe": format!("<{url}>"),
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            });
        }
        let resp = self
            .http
            .post(format!("{}/emails", self.base_url.trim_end_matches('/')))
            .bearer_auth(self.api_key.expose_secret())
            .header("idempotency-key", message.id.to_string())
            .json(&body)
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

    fn message(kind: &'static str) -> Message<'static> {
        Message {
            organization_id: None,
            kind,
            site: "https://app.example",
            header: Header::Welcome,
            to: "a@example.com",
            subject: "Join <b>Studio</b>".to_string(),
            paragraphs: vec!["\"A\" & <script>".to_string()],
            details: vec![("Order", "<i>7</i>".to_string())],
            button: Some(("Join", "https://app.example/welcome/x".to_string())),
            dedupe_key: "x".to_string(),
        }
    }

    #[test]
    fn names_from_customers_cannot_add_markup() {
        let html = html(&message("member"));
        assert!(html.contains("Join &lt;b&gt;Studio&lt;/b&gt;"));
        assert!(html.contains("&quot;A&quot; &amp; &lt;script&gt;"));
        assert!(html.contains("&lt;i&gt;7&lt;/i&gt;"));
        assert!(!html.contains("<b>") && !html.contains("<script>") && !html.contains("<i>"));
    }

    #[test]
    fn the_plain_text_says_the_same() {
        assert_eq!(
            text(&message("member")),
            "\"A\" & <script>\n\nOrder: <i>7</i>\n\nJoin: https://app.example/welcome/x\n\n\
             You get this because someone invited this address to their workspace.\n\nmotivebox"
        );
    }

    #[test]
    fn only_a_link_that_works_once_is_written_out() {
        let written = |kind| html(&message(kind)).contains("open this address");
        assert!(
            [
                "signup",
                "password_reset",
                "admin_reset",
                "invite",
                "member"
            ]
            .into_iter()
            .all(written)
        );
        assert!(!written("receipt") && !written("operator_alert"));
    }

    #[test]
    fn every_header_is_a_picture_that_studio_serves() {
        let folder = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../../apps/studio/public/email"
        );
        for header in [
            Header::Plain,
            Header::Welcome,
            Header::Notes,
            Header::Approved,
        ] {
            let (name, height, _) = header.picture();
            let png = std::fs::read(format!("{folder}/{name}.png")).unwrap();
            // Width and height of a PNG, drawn at twice the size in the email.
            assert_eq!(png[16..20], 1120_u32.to_be_bytes());
            assert_eq!(png[20..24], (height * 2).to_be_bytes());
        }
    }
}
