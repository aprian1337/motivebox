//! What happens because time passes: reminders, expiry, the end of a pass, retention, and payments
//! whose notification never came. Every step may run again without doing anything twice.

use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, Duration as Days, Utc};
use motivebox_core::commerce::{
    GRACE_DAYS, Limits, OWN_KEYS_PAUSE_DAY, Pass, PassPlan, PassState, RETENTION_DAYS,
    RETENTION_WARNING_DAY,
};
use motivebox_core::error::{MotiveboxError, Result};
use sqlx::PgPool;
use tokio::sync::watch;
use tracing::{error, info};
use uuid::Uuid;

use crate::alerts;
use crate::billing::{Hold, LedgerEntry, credits_text, load_pass, post};
use crate::config::AppConfig;
use crate::email::{self, Header, Mailer, Message};
use crate::payments::{self, Gateways, billing_emails, day};
use crate::productions::remove_files;
use crate::storage::MediaStorage;
use crate::tenancy::as_system;
use crate::vault::Vault;
use crate::webhooks::{self, Webhooks};

/// Between two rounds of email and webhooks.
const EMAIL_INTERVAL: Duration = Duration::from_secs(5);
/// Rounds of email between two rounds of everything else.
const HOUSEKEEPING_EVERY: u32 = 12;
/// Only one server does the housekeeping at a time.
const HOUSEKEEPING_LOCK: i64 = 0x6d62_6f78;

pub struct Lifecycle {
    pub config: Arc<AppConfig>,
    pub pool: PgPool,
    pub storage: MediaStorage,
    pub gateways: Gateways,
    pub mailer: Option<Mailer>,
    pub webhooks: Option<Webhooks>,
    pub vault: Option<Vault>,
}

impl Lifecycle {
    pub async fn run(self, mut shutdown: watch::Receiver<bool>) {
        if self.config.mode.is_local() {
            return;
        }
        let mut tick = tokio::time::interval(EMAIL_INTERVAL);
        let mut round = 0_u32;
        while !*shutdown.borrow() {
            tokio::select! {
                _ = tick.tick() => {}
                _ = shutdown.changed() => continue,
            }
            if round.is_multiple_of(HOUSEKEEPING_EVERY) {
                report("housekeeping", as_system(self.housekeeping()).await);
            }
            if let Some(mailer) = &self.mailer {
                report("email", as_system(mailer.send_due(&self.pool)).await);
            }
            if let Some(webhooks) = &self.webhooks {
                report("webhooks", as_system(webhooks.send_due()).await);
            }
            round = round.wrapping_add(1);
        }
    }

    async fn housekeeping(&self) -> Result<()> {
        let mut lock = self.pool.begin().await.map_err(db_err)?;
        let mine: bool = sqlx::query_scalar("SELECT pg_try_advisory_xact_lock($1)")
            .bind(HOUSEKEEPING_LOCK)
            .fetch_one(&mut *lock)
            .await
            .map_err(db_err)?;
        if !mine {
            return Ok(());
        }
        // One step that fails must not hold up the others.
        report("credit expiry", self.expire_credits().await);
        report("credit reminders", self.remind_about_credits().await);
        report("passes", self.follow_passes().await);
        report("retention", self.keep_retention().await);
        report("lost uploads", self.forget_lost_uploads().await);
        report("old refused texts", self.forget_refused_texts().await);
        report("old webhooks", webhooks::forget_old(&self.pool).await);
        let app = &self.config.public_base_url;
        report(
            "payments",
            payments::reconcile(&self.pool, &self.gateways, app).await,
        );
        let watched = alerts::watch(
            &self.pool,
            &self.config,
            &self.storage,
            self.vault.as_ref(),
            self.mailer.is_some(),
        );
        report("alerts", watched.await);
        lock.commit().await.map_err(db_err)
    }

    /// What somebody wrote is kept only while an operator may still need it.
    async fn forget_refused_texts(&self) -> Result<()> {
        sqlx::query("DELETE FROM refused_texts WHERE created_at < NOW() - INTERVAL '90 days'")
            .execute(&self.pool)
            .await
            .map_err(db_err)?;
        Ok(())
    }

    async fn expire_credits(&self) -> Result<()> {
        let due: Vec<Uuid> = sqlx::query_scalar(
            "SELECT organization_id FROM credit_wallets WHERE balance > 0 AND expires_at <= NOW()",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        for org in due {
            let mut tx = self.pool.begin().await.map_err(db_err)?;
            // Someone may have paid since the list was made.
            let balance: Option<i64> = sqlx::query_scalar(
                "SELECT balance FROM credit_wallets WHERE organization_id = $1 AND balance > 0 AND expires_at <= NOW() FOR UPDATE",
            )
            .bind(org)
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
            if let Some(balance) = balance {
                let entry = LedgerEntry {
                    kind: "expiry",
                    balance_change: -balance,
                    reserved_change: 0,
                    source: Hold {
                        organization_id: org,
                        item: "expiry",
                        job_id: None,
                        video_id: None,
                    },
                    note: None,
                    actor: None,
                    idempotency_key: format!("expiry:{}", Uuid::now_v7()),
                };
                post(&mut tx, entry).await?;
                info!(organization_id = %org, balance, "credits expired");
            }
            tx.commit().await.map_err(db_err)?;
        }
        Ok(())
    }

    async fn remind_about_credits(&self) -> Result<()> {
        let due: Vec<(Uuid, i64, DateTime<Utc>)> = sqlx::query_as(
            r#"
            SELECT organization_id, balance, expires_at FROM credit_wallets
            WHERE balance > 0 AND first_paid_at IS NOT NULL
              AND expires_at BETWEEN NOW() AND NOW() + INTERVAL '14 days'
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        for (org, balance, expires_at) in due {
            self.tell(
                org,
                Notice {
                    kind: "credits_expiring",
                    key: format!("credits_expiring:{org}:{}", expires_at.timestamp()),
                    subject: format!(
                        "Your {} expire on {}",
                        credits_text(balance),
                        day(expires_at)
                    ),
                    paragraphs: vec![
                        "Any purchase keeps the whole balance for another 12 months.".to_string(),
                    ],
                    button: "Open billing",
                },
            )
            .await?;
        }
        Ok(())
    }

    /// Reminders before the end, the steps of the grace period, and the move to pay per use.
    async fn follow_passes(&self) -> Result<()> {
        let orgs: Vec<Uuid> = sqlx::query_scalar(
            r#"
            SELECT p.organization_id FROM studio_passes p
            JOIN organizations o ON o.id = p.organization_id
            WHERE o.ai_access = 'credits' AND p.ends_at < NOW() + INTERVAL '5 days'
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        let now = Utc::now();
        for org in orgs {
            let mut conn = self.pool.acquire().await.map_err(db_err)?;
            let Some(pass) = load_pass(&mut conn, org).await? else {
                continue;
            };
            drop(conn);
            if pass.state(now) == PassState::Ended {
                self.archive_surplus_projects(org, Limits::PAYG).await?;
            }
            if let Some(notice) = pass_notice(org, &pass, now) {
                self.tell(org, notice).await?;
            }
        }
        // Someone who moved to a smaller pass keeps its number of projects.
        let smaller: Vec<Uuid> = sqlx::query_scalar(
            r#"
            SELECT p.organization_id FROM studio_passes p
            JOIN organizations o ON o.id = p.organization_id
            WHERE o.ai_access = 'credits' AND p.ends_at > NOW() AND p.plan <> 'studio'
              AND (SELECT COUNT(*) FROM projects
                   WHERE organization_id = o.id AND archived_at IS NULL) > 3
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        for org in smaller {
            let mut conn = self.pool.acquire().await.map_err(db_err)?;
            if let Some(pass) = load_pass(&mut conn, org).await? {
                drop(conn);
                self.archive_surplus_projects(org, PassPlan::limits(pass.plan))
                    .await?;
            }
        }
        Ok(())
    }

    /// Keeps the projects that were worked on last. The person can choose others in Studio.
    async fn archive_surplus_projects(&self, org: Uuid, limits: Limits) -> Result<()> {
        let Some(keep) = limits.projects else {
            return Ok(());
        };
        let archived = sqlx::query(
            r#"
            UPDATE projects SET archived_at = NOW()
            WHERE id IN (
                SELECT p.id FROM projects p
                WHERE p.organization_id = $1 AND p.archived_at IS NULL
                ORDER BY GREATEST(p.updated_at, (
                    SELECT MAX(v.updated_at) FROM videos v WHERE v.project_id = p.id
                )) DESC, p.id DESC
                OFFSET $2
            )
            "#,
        )
        .bind(org)
        .bind(keep)
        .execute(&self.pool)
        .await
        .map_err(db_err)?;
        if archived.rows_affected() > 0 {
            info!(organization_id = %org, projects = archived.rows_affected(), "archived projects above the limit");
        }
        Ok(())
    }

    /// Files of workspaces that have not paid for 90 days, above what pay per use includes.
    async fn keep_retention(&self) -> Result<()> {
        let due: Vec<(Uuid, DateTime<Utc>, i64)> = sqlx::query_as(
            r#"
            SELECT * FROM (
                SELECT o.id,
                    GREATEST(o.created_at,
                        (SELECT MAX(paid_at) FROM payment_orders WHERE organization_id = o.id),
                        (SELECT ends_at FROM studio_passes WHERE organization_id = o.id)
                    ) AS paid_until,
                    (SELECT COALESCE(SUM(bytes), 0)::BIGINT FROM assets
                        WHERE organization_id = o.id AND NOT bundled) AS stored
                FROM organizations o WHERE o.ai_access = 'credits'
            ) w
            WHERE stored > $1 AND paid_until < NOW() - make_interval(days => $2)
            "#,
        )
        .bind(Limits::PAYG.storage_bytes)
        .bind(RETENTION_WARNING_DAY as i32)
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        for (org, paid_until, stored) in due {
            let ends = paid_until + Days::days(RETENTION_DAYS);
            let warned = format!("retention:{org}:{}", paid_until.timestamp());
            if ends > Utc::now() {
                self.tell(
                    org,
                    Notice {
                        kind: "retention",
                        key: warned,
                        subject: format!("Old files are removed on {}", day(ends)),
                        paragraphs: vec![
                            "Your workspace stores more than the 2 GB that pay per use includes. On that day we remove earlier exports and files that no episode uses, until it fits.".to_string(),
                            "Projects, scripts, scenes and the newest export of every episode stay. Buy any credit pack to keep everything for another 90 days.".to_string(),
                        ],
                        button: "Open Studio",
                    },
                )
                .await?;
                continue;
            }
            // Never without a warning that is at least two weeks old.
            let told: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM email_outbox WHERE dedupe_key LIKE $1 || '%' AND created_at < NOW() - INTERVAL '14 days')",
            )
            .bind(&warned)
            .fetch_one(&self.pool)
            .await
            .map_err(db_err)?;
            if told {
                self.prune(org, stored - Limits::PAYG.storage_bytes).await?;
            } else {
                self.tell(
                    org,
                    Notice {
                        kind: "retention",
                        key: warned,
                        subject: "Old files are removed in two weeks".to_string(),
                        paragraphs: vec![
                            "Your workspace stores more than the 2 GB that pay per use includes. In two weeks we remove earlier exports and files that no episode uses, until it fits.".to_string(),
                        ],
                        button: "Open Studio",
                    },
                )
                .await?;
            }
        }
        Ok(())
    }

    /// Clips whose conversion failed or never ran. Nobody can see or use them.
    async fn forget_lost_uploads(&self) -> Result<()> {
        let files: Vec<String> = sqlx::query_scalar(
            r#"
            DELETE FROM assets WHERE kind = 'scene_clip' AND metadata_json ? 'own'
              AND metadata_json->'own'->>'duration_ms' IS NULL
              AND created_at < NOW() - INTERVAL '1 day'
            RETURNING storage_key
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;
        remove_files(&self.storage, files).await;
        Ok(())
    }

    async fn prune(&self, org: Uuid, too_much: i64) -> Result<()> {
        let mut tx = self.pool.begin().await.map_err(db_err)?;
        let candidates: Vec<(Uuid, i64)> = sqlx::query_as(
            r#"
            SELECT a.id, a.bytes FROM assets a
            WHERE a.organization_id = $1 AND NOT a.bundled
              AND NOT EXISTS (SELECT 1 FROM video_versions v WHERE v.organization_id = $1
                  AND (v.voice_asset_id = a.id OR STRPOS(v.scene_dsl_json::TEXT, a.id::TEXT) > 0))
              AND NOT EXISTS (SELECT 1 FROM characters c WHERE c.organization_id = $1
                  AND (c.turnaround_asset_id = a.id
                    OR STRPOS(c.approved_sprite_ids_json::TEXT, a.id::TEXT) > 0
                    OR STRPOS(c.draft_sprite_ids_json::TEXT, a.id::TEXT) > 0))
              AND a.id NOT IN (
                  SELECT DISTINCT ON (video_id) asset_id FROM render_artifacts
                  WHERE organization_id = $1 ORDER BY video_id, created_at DESC
              )
            ORDER BY a.created_at
            "#,
        )
        .bind(org)
        .fetch_all(&mut *tx)
        .await
        .map_err(db_err)?;
        let mut left = too_much;
        let mut remove = Vec::new();
        for (id, bytes) in candidates {
            if left <= 0 {
                break;
            }
            left -= bytes;
            remove.push(id);
        }
        sqlx::query(
            "DELETE FROM render_artifacts WHERE organization_id = $1 AND asset_id = ANY($2)",
        )
        .bind(org)
        .bind(&remove)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        let files: Vec<String> = sqlx::query_scalar(
            "DELETE FROM assets WHERE organization_id = $1 AND id = ANY($2) RETURNING storage_key",
        )
        .bind(org)
        .bind(&remove)
        .fetch_all(&mut *tx)
        .await
        .map_err(db_err)?;
        tx.commit().await.map_err(db_err)?;
        if !files.is_empty() {
            info!(organization_id = %org, files = files.len(), "removed unused files after the retention period");
        }
        remove_files(&self.storage, files).await;
        Ok(())
    }

    async fn tell(&self, org: Uuid, notice: Notice) -> Result<()> {
        let mut conn = self.pool.acquire().await.map_err(db_err)?;
        for to in billing_emails(&mut conn, org).await? {
            let page = match notice.button {
                "Open Studio" => "studio",
                _ => "billing",
            };
            let message = Message {
                organization_id: Some(org),
                kind: notice.kind,
                site: &self.config.public_base_url,
                header: Header::Plain,
                to: &to,
                subject: notice.subject.clone(),
                paragraphs: notice.paragraphs.clone(),
                details: vec![],
                button: Some((
                    notice.button,
                    format!("{}/{page}", self.config.public_base_url),
                )),
                dedupe_key: format!("{}:{to}", notice.key),
            };
            email::queue(&mut conn, message).await?;
        }
        Ok(())
    }
}

struct Notice {
    kind: &'static str,
    key: String,
    subject: String,
    paragraphs: Vec<String>,
    button: &'static str,
}

/// The message that is due now. Only the latest step counts, so a server that was off for a week
/// does not send a week of reminders.
fn pass_notice(org: Uuid, pass: &Pass, now: DateTime<Utc>) -> Option<Notice> {
    let name = pass.plan.name();
    let ends = day(pass.ends_at);
    let over = pass.ends_at + Days::days(GRACE_DAYS);
    let since = now - pass.ends_at;
    let (step, subject, paragraphs) = if since >= Days::days(GRACE_DAYS + 7) {
        return None;
    } else if now >= over {
        (
            "ended",
            format!("Your {name} is over, your work is not"),
            vec![
                "Your workspace now pays per use with credits. Nothing was deleted.".to_string(),
                "One project stays open for editing, and you can choose which one. The others are read-only: you can still open them and download their videos. Your own provider keys are kept but not used.".to_string(),
            ],
        )
    } else if since >= Days::days(OWN_KEYS_PAUSE_DAY - 1) {
        (
            "keys_paused",
            "Your own provider keys are paused".to_string(),
            vec![
                format!(
                    "Your {name} ended on {ends}. AI steps now use credits instead of your keys."
                ),
                format!("Renew before {} to keep all your projects open.", day(over)),
            ],
        )
    } else if now >= pass.ends_at {
        (
            "last_day",
            format!("Your {name} has ended"),
            vec![format!(
                "Everything keeps working until {}. Renew before then and nothing changes.",
                day(over)
            )],
        )
    } else if -since <= Days::days(2) {
        (
            "two_days",
            format!("Your {name} ends on {ends}"),
            vec!["It does not renew by itself. Renew now and the new term starts when this one ends.".to_string()],
        )
    } else if -since <= Days::days(5) {
        (
            "five_days",
            format!("Your {name} ends on {ends}"),
            vec!["It does not renew by itself. Renew any time before that day and the new term starts when this one ends.".to_string()],
        )
    } else {
        return None;
    };
    Some(Notice {
        kind: "pass",
        key: format!("pass:{org}:{}:{step}", pass.ends_at.timestamp()),
        subject,
        paragraphs,
        button: "Open billing",
    })
}

fn report(what: &str, result: Result<()>) {
    if let Err(err) = result {
        error!(step = what, error = %err, "a scheduled step failed");
    }
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "scheduled query failed");
    MotiveboxError::Internal("internal database error".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_day_around_the_end_of_a_pass_has_its_own_message() {
        let ends_at = Utc::now();
        let pass = Pass {
            plan: PassPlan::Pro,
            started_at: ends_at - Days::days(30),
            ends_at,
        };
        let step = |days: i64| {
            pass_notice(Uuid::nil(), &pass, ends_at + Days::days(days)).map(|notice| {
                notice
                    .key
                    .rsplit(':')
                    .next()
                    .unwrap_or_default()
                    .to_string()
            })
        };
        let steps: Vec<_> = [-6, -5, -2, 0, 3, 7, 14].into_iter().map(step).collect();
        let expected = [
            None,
            Some("five_days"),
            Some("two_days"),
            Some("last_day"),
            Some("keys_paused"),
            Some("ended"),
            None,
        ]
        .map(|step| step.map(str::to_string));
        assert_eq!(steps, expected);
    }
}
