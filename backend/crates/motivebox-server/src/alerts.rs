//! Tells operators about problems without them having to look: in Telegram, and by email. The
//! overview of the console shows the same list.

use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use motivebox_core::error::{MotiveboxError, Result};
use reqwest::Client;
use rust_decimal::Decimal;
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgPool;
use utoipa::ToSchema;

use crate::backups;
use crate::config::{AppConfig, DeploymentMode};
use crate::email::{self, Header, Message};
use crate::security::build_http_client;
use crate::storage::MediaStorage;
use crate::vault::{Sealed, Vault};

/// Ties the sealed token to its row.
pub const TOKEN_CONTEXT: &str = "platform/telegram-bot";
const HOUR: Duration = Duration::from_secs(60 * 60);
/// So many failed answers in an hour are more than bad luck.
const SERVER_ERRORS: usize = 5;
const FAILED_EXPORTS: i64 = 3;
/// Spending is unusual from this much on, and only when it is several times that of a usual day.
const UNUSUAL_USD: i64 = 5;
const UNUSUAL_TIMES: i64 = 3;
/// A problem is over once nobody has seen it for this long, so one that comes and goes is told once.
const OVER_AFTER_MINUTES: i32 = 15;
const REMIND_AFTER_HOURS: i32 = 24;

/// Something that needs an operator.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct Problem {
    /// Names the problem, however its numbers change.
    #[serde(skip)]
    pub id: &'static str,
    pub message: String,
    /// The page of the console that shows more.
    pub page: Option<&'static str>,
    /// Worth a message, not only a line in the overview.
    #[serde(skip)]
    pub urgent: bool,
}

/// What the list is made from. Counts are of the last 24 hours.
#[derive(Debug, Clone, Default, sqlx::FromRow)]
pub struct Signs {
    pub oldest_queued_seconds: Option<i64>,
    pub renders: i64,
    pub failed_renders: i64,
    pub failed_jobs: i64,
    pub payments_to_review: i64,
    pub payouts_to_send: i64,
    pub failed_emails: i64,
    pub refused_texts: i64,
    pub usd_today: Decimal,
    /// The average of the 14 days before.
    pub usd_usual: Decimal,
    #[sqlx(skip)]
    pub server_errors: usize,
    #[sqlx(skip)]
    pub no_backup: bool,
    #[sqlx(skip)]
    pub no_storage: bool,
    #[sqlx(skip)]
    pub no_ai_key: bool,
}

fn many(count: i64, one: &str, more: &str) -> String {
    format!("{count} {}", if count == 1 { one } else { more })
}

/// The problems in these signs, the most pressing first.
pub fn problems(signs: &Signs) -> Vec<Problem> {
    let mut list = vec![];
    let mut add = |id, urgent, page, message| {
        list.push(Problem {
            id,
            message,
            page,
            urgent,
        });
    };
    let waiting = signs.oldest_queued_seconds.unwrap_or(0) / 60;
    if waiting >= 5 {
        add(
            "queue",
            true,
            Some("/jobs/queued"),
            format!(
                "A job has been waiting for {waiting} minutes. Check that a worker is running."
            ),
        );
    }
    if signs.server_errors >= SERVER_ERRORS {
        add(
            "server",
            true,
            None,
            format!(
                "The server failed to answer {} requests in the last hour. Its log says why.",
                signs.server_errors
            ),
        );
    }
    if signs.no_storage {
        add(
            "storage",
            true,
            None,
            "The storage for videos and pictures does not answer.".to_string(),
        );
    }
    if signs.no_backup {
        add(
            "backup",
            true,
            None,
            "The database has no copy outside this server from the last two days. The server says why in backups/last-run.log.".to_string(),
        );
    }
    if signs.usd_today >= Decimal::from(UNUSUAL_USD)
        && signs.usd_today >= signs.usd_usual * Decimal::from(UNUSUAL_TIMES)
    {
        add(
            "spend",
            true,
            Some("/workspaces"),
            format!(
                "AI cost ${:.2} today. A usual day costs ${:.2}.",
                signs.usd_today, signs.usd_usual
            ),
        );
    }
    if signs.failed_renders > 0 {
        add(
            "exports",
            signs.failed_renders >= FAILED_EXPORTS,
            Some("/jobs/failed"),
            format!(
                "{} of {} failed in the last 24 hours.",
                signs.failed_renders,
                many(signs.renders, "export", "exports")
            ),
        );
    } else if signs.failed_jobs > 0 {
        add(
            "jobs",
            false,
            Some("/jobs/failed"),
            format!(
                "{} failed in the last 24 hours.",
                many(signs.failed_jobs, "job", "jobs")
            ),
        );
    }
    if signs.payments_to_review > 0 {
        add(
            "payments",
            true,
            Some("/payments/review"),
            format!(
                "{} not match what was asked.",
                many(signs.payments_to_review, "payment does", "payments do")
            ),
        );
    }
    if signs.payouts_to_send > 0 {
        add(
            "payouts",
            true,
            Some("/payouts"),
            format!(
                "{} for their money.",
                many(signs.payouts_to_send, "affiliate waits", "affiliates wait")
            ),
        );
    }
    if signs.failed_emails > 0 {
        add(
            "emails",
            true,
            Some("/services"),
            format!(
                "{} could not be sent in the last 24 hours.",
                many(signs.failed_emails, "email", "emails")
            ),
        );
    }
    if signs.refused_texts > 0 {
        add(
            "refused",
            false,
            Some("/refused"),
            format!(
                "The content check refused {}. See whether it was right.",
                many(signs.refused_texts, "text", "texts")
            ),
        );
    }
    if signs.no_ai_key {
        add(
            "ai-key",
            false,
            Some("/services"),
            "This server has no OpenRouter key, so workspaces on our accounts cannot work."
                .to_string(),
        );
    }
    list
}

pub async fn signs(pool: &PgPool, config: &AppConfig, storage: &MediaStorage) -> Result<Signs> {
    let counted: Signs = sqlx::query_as(
        r#"
        WITH day_jobs AS (
            SELECT stage, status FROM jobs WHERE updated_at > NOW() - INTERVAL '24 hours'
        )
        SELECT
            (SELECT EXTRACT(EPOCH FROM NOW() - MIN(run_after))::BIGINT FROM jobs
                WHERE status = 'queued' AND run_after <= NOW()) AS oldest_queued_seconds,
            (SELECT COUNT(*) FROM day_jobs
                WHERE stage = 'render' AND status IN ('succeeded', 'failed', 'dead_letter')) AS renders,
            (SELECT COUNT(*) FROM day_jobs
                WHERE stage = 'render' AND status IN ('failed', 'dead_letter')) AS failed_renders,
            (SELECT COUNT(*) FROM day_jobs WHERE status IN ('failed', 'dead_letter')) AS failed_jobs,
            (SELECT COUNT(*) FROM payment_orders WHERE review_note IS NOT NULL) AS payments_to_review,
            (SELECT COUNT(*) FROM affiliate_payouts WHERE status = 'requested') AS payouts_to_send,
            (SELECT COUNT(*) FROM email_outbox
                WHERE status = 'failed' AND created_at > NOW() - INTERVAL '24 hours') AS failed_emails,
            (SELECT COUNT(*) FROM refused_texts WHERE decision IS NULL) AS refused_texts,
            (SELECT COALESCE(SUM(actual_usd_cost), 0) FROM usage_cost_events
                WHERE billing_mode = 'managed'
                  AND created_at >= DATE_TRUNC('day', NOW(), 'Asia/Jakarta')) AS usd_today,
            (SELECT COALESCE(SUM(actual_usd_cost), 0) / 14 FROM usage_cost_events
                WHERE billing_mode = 'managed'
                  AND created_at >= DATE_TRUNC('day', NOW(), 'Asia/Jakarta') - INTERVAL '14 days'
                  AND created_at < DATE_TRUNC('day', NOW(), 'Asia/Jakarta')) AS usd_usual
        "#,
    )
    .fetch_one(pool)
    .await
    .map_err(db_err)?;
    let newest_backup = match config.mode {
        DeploymentMode::Local => None,
        DeploymentMode::Cloud => Some(storage.newest(backups::PREFIX).await),
    };
    if let Some(Err(err)) = &newest_backup {
        tracing::warn!(error = %err, "could not look for copies of the database");
    }
    let two_days_ago = Utc::now() - chrono::Duration::days(2);
    Ok(Signs {
        no_storage: matches!(newest_backup, Some(Err(_))),
        no_backup: matches!(newest_backup, Some(Ok(at)) if at.is_none_or(|at| at < two_days_ago)),
        server_errors: recent_server_errors(),
        no_ai_key: config.openrouter_api_key.is_none(),
        ..counted
    })
}

/// When this process last failed to answer, for an hour.
static FAILED_ANSWERS: Mutex<VecDeque<Instant>> = Mutex::new(VecDeque::new());

pub fn note_server_error() {
    let mut times = FAILED_ANSWERS.lock().unwrap_or_else(|err| err.into_inner());
    if times.len() >= 1000 {
        times.pop_front();
    }
    times.push_back(Instant::now());
}

fn recent_server_errors() -> usize {
    let mut times = FAILED_ANSWERS.lock().unwrap_or_else(|err| err.into_inner());
    times.retain(|at| at.elapsed() < HOUR);
    times.len()
}

// ---------------------------------------------------------------------------------------------
// Telling

/// Compares the problems of now with those that were told, and tells what is new or over.
pub async fn watch(
    pool: &PgPool,
    config: &AppConfig,
    storage: &MediaStorage,
    vault: Option<&Vault>,
    by_email: bool,
) -> Result<()> {
    let now = problems(&signs(pool, config, storage).await?);
    for problem in now.iter().filter(|problem| problem.urgent) {
        sqlx::query(
            r#"
            INSERT INTO operator_alerts (problem, message) VALUES ($1, $2)
            ON CONFLICT (problem) DO UPDATE SET message = EXCLUDED.message, seen_at = NOW()
            "#,
        )
        .bind(problem.id)
        .bind(&problem.message)
        .execute(pool)
        .await
        .map_err(db_err)?;
    }

    let bot = Telegram::load(pool, config, vault).await?;
    let chat = bot.as_ref().and_then(|bot| Some((bot, bot.chat_id?)));
    let console = config.admin_base_url.as_str();

    let new: Vec<(String, String, DateTime<Utc>)> = sqlx::query_as(
        r#"
        SELECT problem, message, began_at FROM operator_alerts
        WHERE seen_at > NOW() - INTERVAL '2 minutes'
          -- Seen more than once, because a single round may only have been unlucky.
          AND began_at < NOW() - INTERVAL '50 seconds'
          AND (told_at IS NULL OR told_at < NOW() - make_interval(hours => $1))
        ORDER BY began_at
        "#,
    )
    .bind(REMIND_AFTER_HOURS)
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    for (problem, message, began_at) in new {
        if let Some((bot, chat)) = chat {
            bot.say(chat, &format!("⚠️ {message}\n{console}")).await?;
        }
        if by_email {
            email_operators(pool, config, &problem, &message, began_at).await?;
        }
        if chat.is_some() || by_email {
            sqlx::query("UPDATE operator_alerts SET told_at = NOW() WHERE problem = $1")
                .bind(&problem)
                .execute(pool)
                .await
                .map_err(db_err)?;
        }
    }

    let over: Vec<(String, String, bool)> = sqlx::query_as(
        r#"
        SELECT problem, message, told_at IS NOT NULL FROM operator_alerts
        WHERE seen_at < NOW() - make_interval(mins => $1)
        "#,
    )
    .bind(OVER_AFTER_MINUTES)
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    for (problem, message, told) in over {
        if let Some((bot, chat)) = chat.filter(|_| told) {
            bot.say(chat, &format!("✅ Over: {message}")).await?;
        }
        sqlx::query("DELETE FROM operator_alerts WHERE problem = $1")
            .bind(&problem)
            .execute(pool)
            .await
            .map_err(db_err)?;
    }
    Ok(())
}

async fn email_operators(
    pool: &PgPool,
    config: &AppConfig,
    problem: &str,
    message: &str,
    began_at: DateTime<Utc>,
) -> Result<()> {
    let operators: Vec<String> = sqlx::query_scalar(
        "SELECT email FROM platform_admins WHERE role IN ('super_admin', 'ops') AND disabled_at IS NULL",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let mut conn = pool.acquire().await.map_err(db_err)?;
    let day = Utc::now().date_naive();
    for to in &operators {
        email::queue(
            &mut conn,
            Message {
                organization_id: None,
                kind: "operator_alert",
                site: &config.public_base_url,
                header: Header::Plain,
                to,
                subject: "Motivebox needs you".to_string(),
                paragraphs: vec![message.to_string()],
                details: vec![],
                button: Some(("Open the console", config.admin_base_url.clone())),
                dedupe_key: format!("alert:{problem}:{}:{day}:{to}", began_at.timestamp()),
            },
        )
        .await?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Telegram

/// The operators' bot.
pub struct Telegram {
    http: Client,
    base_url: String,
    token: SecretString,
    pub username: String,
    pub code: String,
    pub chat_id: Option<i64>,
    pub chat_name: Option<String>,
}

#[derive(Deserialize)]
struct Answer {
    ok: bool,
    description: Option<String>,
    #[serde(default)]
    result: Value,
}

impl Telegram {
    /// Asks Telegram whose token this is.
    pub async fn check(config: &AppConfig, token: SecretString) -> Result<Self> {
        let mut bot = Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(15))?,
            base_url: config
                .telegram_base_url
                .clone()
                .unwrap_or_else(|| "https://api.telegram.org".to_string()),
            token,
            username: String::new(),
            code: String::new(),
            chat_id: None,
            chat_name: None,
        };
        let me = bot.call("getMe", json!({})).await?;
        bot.username = me["username"]
            .as_str()
            .ok_or_else(|| MotiveboxError::Validation("this is not a bot".to_string()))?
            .to_string();
        Ok(bot)
    }

    pub async fn load(
        pool: &PgPool,
        config: &AppConfig,
        vault: Option<&Vault>,
    ) -> Result<Option<Self>> {
        let Some(vault) = vault else {
            return Ok(None);
        };
        #[derive(sqlx::FromRow)]
        struct Row {
            username: String,
            nonce: Vec<u8>,
            ciphertext: Vec<u8>,
            code: String,
            chat_id: Option<i64>,
            chat_name: Option<String>,
        }
        let Some(row) = sqlx::query_as::<_, Row>(
            "SELECT username, nonce, ciphertext, code, chat_id, chat_name FROM telegram_bot",
        )
        .fetch_optional(pool)
        .await
        .map_err(db_err)?
        else {
            return Ok(None);
        };
        let sealed = Sealed {
            nonce: row.nonce,
            ciphertext: row.ciphertext,
        };
        let token = String::from_utf8(vault.open(&sealed, TOKEN_CONTEXT)?)
            .map_err(|_| MotiveboxError::Internal("stored bot token is damaged".to_string()))?;
        Ok(Some(Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(15))?,
            base_url: config
                .telegram_base_url
                .clone()
                .unwrap_or_else(|| "https://api.telegram.org".to_string()),
            token: SecretString::from(token),
            username: row.username,
            code: row.code,
            chat_id: row.chat_id,
            chat_name: row.chat_name,
        }))
    }

    /// The chat in which somebody pressed Start on our link, with the name to show for it.
    pub async fn find_chat(&self) -> Result<Option<(i64, String)>> {
        let wanted = format!("/start {}", self.code);
        let updates = self
            .call("getUpdates", json!({ "allowed_updates": ["message"] }))
            .await?;
        let found = updates
            .as_array()
            .into_iter()
            .flatten()
            .map(|update| &update["message"])
            .find(|message| message["text"].as_str() == Some(&wanted))
            .and_then(|message| {
                let chat = &message["chat"];
                let name = chat["first_name"].as_str().or(chat["title"].as_str());
                Some((chat["id"].as_i64()?, name.unwrap_or("Telegram").to_string()))
            });
        Ok(found)
    }

    pub async fn say(&self, chat: i64, text: &str) -> Result<()> {
        self.call("sendMessage", json!({ "chat_id": chat, "text": text }))
            .await
            .map(drop)
    }

    async fn call(&self, method: &str, body: Value) -> Result<Value> {
        // The address holds the token, so it must not end up in an error.
        let failed = |err: reqwest::Error| {
            MotiveboxError::provider_transient("telegram", err.without_url().to_string())
        };
        let answer: Answer = self
            .http
            .post(format!(
                "{}/bot{}/{method}",
                self.base_url,
                self.token.expose_secret()
            ))
            .json(&body)
            .send()
            .await
            .map_err(failed)?
            .json()
            .await
            .map_err(failed)?;
        if answer.ok {
            return Ok(answer.result);
        }
        Err(MotiveboxError::Validation(format!(
            "Telegram refused: {}",
            answer.description.unwrap_or_default()
        )))
    }
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    MotiveboxError::Internal(format!("alerts: {err}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(signs: &Signs, urgent: bool) -> Vec<&'static str> {
        problems(signs)
            .iter()
            .filter(|problem| problem.urgent == urgent)
            .map(|problem| problem.id)
            .collect()
    }

    #[test]
    fn silence_means_nothing_is_wrong() {
        assert!(problems(&Signs::default()).is_empty());
        let usual = Signs {
            oldest_queued_seconds: Some(240),
            renders: 40,
            server_errors: SERVER_ERRORS - 1,
            usd_today: Decimal::from(14),
            usd_usual: Decimal::from(5),
            ..Signs::default()
        };
        assert!(problems(&usual).is_empty());
    }

    #[test]
    fn a_single_failure_is_shown_and_a_pattern_is_told() {
        let one = Signs {
            renders: 9,
            failed_renders: 1,
            failed_jobs: 1,
            ..Signs::default()
        };
        assert_eq!(ids(&one, false), ["exports"]);
        assert!(ids(&one, true).is_empty());
        let several = Signs {
            failed_renders: 3,
            usd_today: Decimal::from(16),
            usd_usual: Decimal::from(5),
            no_backup: true,
            ..one
        };
        assert_eq!(ids(&several, true), ["backup", "spend", "exports"]);
        assert_eq!(
            problems(&several)[2].message,
            "3 of 9 exports failed in the last 24 hours."
        );
    }
}
