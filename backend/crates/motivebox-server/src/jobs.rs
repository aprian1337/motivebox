use chrono::{DateTime, Utc};
use motivebox_core::domain::{BillingMode, CapabilityKind, JobStage, JobStatus, VideoStage};
use motivebox_core::error::{MotiveboxError, Result};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection, PgPool};
use tracing::warn;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::billing::{Hold, Quote, hold};
use crate::tenancy::as_system;

const MAX_JOBS_PER_HOUR: i64 = 120;
pub const DEFAULT_LEASE_SECONDS: i64 = 90;
pub const RENDER_CALLBACK_LEASE_SECONDS: i64 = 360;
/// Progress a render job reports once the renderer has accepted it.
pub const RENDER_DISPATCHED_PCT: i16 = 15;
pub const HEARTBEAT_INTERVAL_SECONDS: u64 = 30;
pub const REAPER_INTERVAL_SECONDS: u64 = 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LeaseStatus {
    Active,
    CancelRequested,
    LostLease,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct JobRecord {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub video_id: Option<Uuid>,
    pub stage: String,
    pub status: String,
    pub priority: i16,
    pub idempotency_key: String,
    pub payload_json: serde_json::Value,
    pub result_json: Option<serde_json::Value>,
    pub progress_pct: i16,
    pub attempt: i32,
    pub max_attempts: i32,
    pub run_after: DateTime<Utc>,
    pub lease_until: Option<DateTime<Utc>>,
    pub cancel_requested: bool,
    pub last_error: Option<String>,
    /// `managed` runs on Motivebox's provider keys, `byok` on the workspace's own.
    pub billing_mode: String,
    /// What the job costs its workspace, returned in full if it fails.
    pub credits: i64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct JobProgressEvent {
    pub job_id: Uuid,
    pub organization_id: Uuid,
    pub video_id: Option<Uuid>,
    pub stage: String,
    pub status: String,
    pub progress_pct: i16,
    pub message: Option<String>,
}

#[derive(Debug, Clone)]
pub struct EnqueueJobRequest {
    pub organization_id: Uuid,
    pub video_id: Option<Uuid>,
    pub stage: JobStage,
    pub priority: i16,
    pub idempotency_key: String,
    pub payload_json: serde_json::Value,
    pub max_attempts: i32,
    pub quote: Quote,
}

#[derive(Debug, Clone)]
pub struct RenderCompletionParams {
    pub job_id: Uuid,
    pub video_id: Uuid,
    pub video_version_id: Option<Uuid>,
    pub output_asset_id: Uuid,
    pub resolution: String,
    pub duration_ms: i32,
    pub render_duration_ms: i32,
    pub bytes: i64,
    pub billing_mode: BillingMode,
    pub success: bool,
    pub error_message: Option<String>,
}

/// PostgreSQL-backed durable job queue using `FOR UPDATE SKIP LOCKED`,
/// attempt-fenced leases, crash recovery reaping, and `PG NOTIFY` progress streaming.
#[derive(Clone)]
pub struct JobQueue {
    pool: PgPool,
}

impl JobQueue {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub fn pool(&self) -> &PgPool {
        &self.pool
    }

    /// Enqueues a job idempotently within an organization and holds what it costs. The price is
    /// taken in the same transaction, so there is never a job without its hold or the reverse.
    pub async fn enqueue(&self, req: EnqueueJobRequest) -> Result<JobRecord> {
        let id = Uuid::now_v7();
        let stage = req.stage.as_str();
        // Only the server's own role may move credits, so every query here names the organization.
        let mut tx = as_system(self.pool.begin()).await.map_err(db_err)?;
        let inserted = sqlx::query_as::<_, JobRecord>(
            r#"
            INSERT INTO jobs (
                id, organization_id, video_id, stage, status, priority,
                idempotency_key, payload_json, max_attempts, billing_mode
            )
            VALUES ($1, $2, $3, $4, 'queued', $5, $6, $7, $8, $9)
            ON CONFLICT (organization_id, idempotency_key) DO NOTHING
            RETURNING *
            "#,
        )
        .bind(id)
        .bind(req.organization_id)
        .bind(req.video_id)
        .bind(stage)
        .bind(req.priority)
        .bind(&req.idempotency_key)
        .bind(&req.payload_json)
        .bind(req.max_attempts.max(1))
        .bind(req.quote.billing_mode.as_str())
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;

        let job = match inserted {
            Some(job) => {
                if req.quote.billing_mode != BillingMode::Local {
                    check_hourly_limit(&mut tx, req.organization_id).await?;
                }
                let source = Hold {
                    organization_id: req.organization_id,
                    item: stage,
                    job_id: Some(id),
                    video_id: req.video_id,
                };
                let held = hold(&mut tx, source, req.quote.charge).await?;
                if held.is_free() {
                    job
                } else {
                    sqlx::query_as::<_, JobRecord>(
                        r#"
                        UPDATE jobs
                        SET credits = $2, pass_seconds = $3, pass_month = $4, charge_state = 'held'
                        WHERE id = $1
                        RETURNING *
                        "#,
                    )
                    .bind(id)
                    .bind(held.credits)
                    .bind(held.pass_seconds)
                    .bind(held.pass_month)
                    .fetch_one(&mut *tx)
                    .await
                    .map_err(db_err)?
                }
            }
            None => sqlx::query_as::<_, JobRecord>(
                "SELECT * FROM jobs WHERE organization_id = $1 AND idempotency_key = $2",
            )
            .bind(req.organization_id)
            .bind(&req.idempotency_key)
            .fetch_one(&mut *tx)
            .await
            .map_err(db_err)?,
        };
        tx.commit().await.map_err(db_err)?;

        self.notify_progress(&job, Some("queued")).await;
        Ok(job)
    }

    /// Atomically claims the highest-priority ready job using `FOR UPDATE SKIP LOCKED`.
    /// An organization with `max_running_per_org` jobs under way waits, so one busy workspace
    /// cannot hold up the rest. Exports have their own limit, which a pass raises.
    pub async fn claim_next(
        &self,
        lease_seconds: i64,
        max_running_per_org: i64,
    ) -> Result<Option<JobRecord>> {
        let lease_secs = lease_seconds.max(10) as f64;
        let job = sqlx::query_as::<_, JobRecord>(
            r#"
            WITH next_job AS (
                SELECT q.id
                FROM jobs q
                WHERE q.status = 'queued'
                  AND q.run_after <= NOW()
                  AND q.cancel_requested = FALSE
                  AND EXISTS (
                      SELECT 1 FROM organizations o
                      WHERE o.id = q.organization_id AND o.status = 'active'
                  )
                  AND (
                      SELECT COUNT(*) FROM jobs r
                      WHERE r.organization_id = q.organization_id AND r.status = 'running'
                        AND (r.stage = 'render') = (q.stage = 'render')
                  ) < CASE WHEN q.stage = 'render' THEN (
                      SELECT CASE
                          WHEN o.ai_access <> 'credits' THEN $2
                          WHEN p.plan = 'studio' THEN 3
                          WHEN p.plan = 'pro' THEN 2
                          ELSE 1
                      END
                      FROM organizations o
                      LEFT JOIN studio_passes p ON p.organization_id = o.id AND p.ends_at > NOW()
                      WHERE o.id = q.organization_id
                  ) ELSE $2 END
                ORDER BY q.priority DESC, q.created_at ASC
                FOR UPDATE SKIP LOCKED
                LIMIT 1
            )
            UPDATE jobs j
            SET status = 'running',
                attempt = j.attempt + 1,
                lease_until = NOW() + make_interval(secs => $1),
                updated_at = NOW()
            FROM next_job
            WHERE j.id = next_job.id
            RETURNING j.*
            "#,
        )
        .bind(lease_secs)
        .bind(max_running_per_org)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;

        if let Some(ref claimed) = job {
            self.notify_progress(claimed, Some("running")).await;
        }
        Ok(job)
    }

    /// Extends the lease of a running job fenced by `attempt`.
    /// Distinguishes `CancelRequested` from `LostLease` so a stalled worker never clobbers a newer attempt.
    pub async fn extend_lease(
        &self,
        job_id: Uuid,
        attempt: i32,
        lease_seconds: i64,
    ) -> Result<LeaseStatus> {
        let lease_secs = lease_seconds.max(10) as f64;
        let row: Option<(bool,)> = sqlx::query_as(
            r#"
            UPDATE jobs
            SET lease_until = NOW() + make_interval(secs => $3),
                updated_at = NOW()
            WHERE id = $1 AND status = 'running' AND attempt = $2
            RETURNING cancel_requested
            "#,
        )
        .bind(job_id)
        .bind(attempt)
        .bind(lease_secs)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;

        Ok(match row {
            Some((false,)) => LeaseStatus::Active,
            Some((true,)) => LeaseStatus::CancelRequested,
            None => LeaseStatus::LostLease,
        })
    }

    /// Updates progress (and optionally extends lease, e.g., when awaiting an async render callback).
    pub async fn mark_progress(
        &self,
        job_id: Uuid,
        attempt: i32,
        progress_pct: i16,
        message: Option<&str>,
        extend_lease_seconds: Option<i64>,
    ) -> Result<bool> {
        let pct = progress_pct.clamp(0, 100);
        let updated = if let Some(lease_secs) = extend_lease_seconds {
            sqlx::query_as::<_, JobRecord>(
                r#"
                UPDATE jobs
                SET progress_pct = $3,
                    lease_until = NOW() + make_interval(secs => $4),
                    updated_at = NOW()
                WHERE id = $1 AND status = 'running' AND attempt = $2
                RETURNING *
                "#,
            )
            .bind(job_id)
            .bind(attempt)
            .bind(pct)
            .bind(lease_secs.max(10) as f64)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?
        } else {
            sqlx::query_as::<_, JobRecord>(
                r#"
                UPDATE jobs
                SET progress_pct = $3,
                    updated_at = NOW()
                WHERE id = $1 AND status = 'running' AND attempt = $2
                RETURNING *
                "#,
            )
            .bind(job_id)
            .bind(attempt)
            .bind(pct)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?
        };

        if let Some(job) = updated {
            self.notify_progress(&job, message).await;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    pub async fn mark_succeeded(
        &self,
        job_id: Uuid,
        attempt: i32,
        result_json: serde_json::Value,
    ) -> Result<bool> {
        let updated = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET status = 'succeeded',
                progress_pct = 100,
                result_json = $3,
                lease_until = NULL,
                last_error = NULL,
                updated_at = NOW()
            WHERE id = $1 AND status = 'running' AND attempt = $2
            RETURNING *
            "#,
        )
        .bind(job_id)
        .bind(attempt)
        .bind(result_json)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;

        if let Some(job) = updated {
            self.notify_progress(&job, Some("succeeded")).await;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    /// Atomically transitions a running job attempt to `queued` (exponential backoff), `dead_letter`, or `failed`.
    pub async fn mark_failed_or_retry(
        &self,
        job_id: Uuid,
        attempt: i32,
        error_message: &str,
        retryable: bool,
    ) -> Result<Option<JobStatus>> {
        let updated = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET status = CASE
                    WHEN $4 AND attempt < max_attempts THEN 'queued'
                    WHEN $4 THEN 'dead_letter'
                    ELSE 'failed'
                END,
                last_error = $3,
                lease_until = NULL,
                run_after = CASE
                    WHEN $4 AND attempt < max_attempts THEN
                        NOW() + make_interval(secs => LEAST(POWER(2, GREATEST(attempt, 1)) * 5, 300))
                    ELSE NOW()
                END,
                updated_at = NOW()
            WHERE id = $1 AND status = 'running' AND attempt = $2
            RETURNING *
            "#,
        )
        .bind(job_id)
        .bind(attempt)
        .bind(error_message)
        .bind(retryable)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;

        if let Some(job) = updated {
            self.notify_progress(&job, Some(error_message)).await;
            let status: JobStatus =
                serde_json::from_value(json!(job.status)).unwrap_or(JobStatus::Failed);
            Ok(Some(status))
        } else {
            Ok(None)
        }
    }

    /// Puts a claimed job back in the queue without spending an attempt, for when the downstream
    /// worker is merely busy.
    pub async fn defer(&self, job_id: Uuid, attempt: i32, delay_seconds: i64) -> Result<bool> {
        let updated = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET status = CASE WHEN cancel_requested THEN 'canceled' ELSE 'queued' END,
                attempt = GREATEST(attempt - 1, 0),
                progress_pct = 0,
                lease_until = NULL,
                run_after = NOW() + make_interval(secs => $3),
                updated_at = NOW()
            WHERE id = $1 AND status = 'running' AND attempt = $2
            RETURNING *
            "#,
        )
        .bind(job_id)
        .bind(attempt)
        .bind(delay_seconds.max(1) as f64)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        if let Some(job) = &updated {
            self.notify_progress(job, Some("waiting_for_renderer"))
                .await;
        }
        Ok(updated.is_some())
    }

    /// Records renderer progress and renews its lease, so long renders are not dispatched twice.
    /// Returns false once the job is canceled or finished, which tells the renderer to stop.
    pub async fn record_render_progress(&self, job_id: Uuid, render_pct: i16) -> Result<bool> {
        let span = 99 - RENDER_DISPATCHED_PCT;
        let pct = RENDER_DISPATCHED_PCT + render_pct.clamp(0, 100) * span / 100;
        let updated = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET progress_pct = GREATEST(progress_pct, $2),
                lease_until = NOW() + make_interval(secs => $3),
                updated_at = NOW()
            WHERE id = $1 AND status = 'running' AND stage = 'render' AND cancel_requested = FALSE
            RETURNING *
            "#,
        )
        .bind(job_id)
        .bind(pct)
        .bind(RENDER_CALLBACK_LEASE_SECONDS as f64)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        if let Some(job) = &updated {
            self.notify_progress(job, Some("rendering")).await;
        }
        Ok(updated.is_some())
    }

    /// Returns a provider result saved by an earlier attempt of this job.
    pub async fn load_checkpoint<T: serde::de::DeserializeOwned>(
        &self,
        job_id: Uuid,
        step: &str,
    ) -> Result<Option<T>> {
        let saved: Option<serde_json::Value> =
            sqlx::query_scalar("SELECT checkpoint_json -> $2 FROM jobs WHERE id = $1")
                .bind(job_id)
                .bind(step)
                .fetch_optional(&self.pool)
                .await
                .map_err(db_err)?
                .flatten();
        Ok(saved.and_then(|value| serde_json::from_value(value).ok()))
    }

    /// Saves a paid provider result so a retry after a crash reuses it instead of paying again.
    pub async fn save_checkpoint<T: Serialize>(
        &self,
        job_id: Uuid,
        step: &str,
        value: &T,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE jobs SET checkpoint_json = checkpoint_json || jsonb_build_object($2::text, $3::jsonb) WHERE id = $1",
        )
        .bind(job_id)
        .bind(step)
        .bind(json!(value))
        .execute(&self.pool)
        .await
        .map_err(db_err)?;
        Ok(())
    }

    pub async fn request_cancel(&self, organization_id: Uuid, job_id: Uuid) -> Result<JobRecord> {
        let updated = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET cancel_requested = TRUE,
                status = CASE
                    WHEN status = 'queued' THEN 'canceled'
                    -- A dispatched render has no worker heartbeat left to notice the request.
                    WHEN status = 'running' AND stage = 'render' AND progress_pct >= $3 THEN 'canceled'
                    ELSE status
                END,
                updated_at = NOW()
            WHERE id = $1 AND organization_id = $2 AND status IN ('queued', 'running')
              -- An ordered clip is paid for, whether anybody waits for it or not.
              AND NOT (stage = 'scene_clip' AND checkpoint_json ? 'order')
            RETURNING *
            "#,
        )
        .bind(job_id)
        .bind(organization_id)
        .bind(RENDER_DISPATCHED_PCT)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;
        let Some(updated) = updated else {
            // Already finished, or past the point where stopping helps: report where it is.
            return self.get_scoped(organization_id, job_id).await;
        };

        self.notify_progress(&updated, Some("cancel_requested"))
            .await;
        Ok(updated)
    }

    pub async fn mark_canceled(&self, job_id: Uuid, attempt: i32) -> Result<bool> {
        let updated = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET status = 'canceled',
                lease_until = NULL,
                updated_at = NOW()
            WHERE id = $1 AND status = 'running' AND attempt = $2
            RETURNING *
            "#,
        )
        .bind(job_id)
        .bind(attempt)
        .fetch_optional(&self.pool)
        .await
        .map_err(db_err)?;

        if let Some(job) = updated {
            self.notify_progress(&job, Some("canceled")).await;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    /// Transactionally and idempotently processes a renderer callback for a running render job.
    /// Replayed webhooks against an already-completed job are safely ignored.
    pub async fn complete_render_callback(&self, params: RenderCompletionParams) -> Result<bool> {
        let mut tx = self.pool.begin().await.map_err(db_err)?;

        let job = sqlx::query_as::<_, JobRecord>(
            "SELECT * FROM jobs WHERE id = $1 AND status = 'running' FOR UPDATE",
        )
        .bind(params.job_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;

        let Some(job) = job else {
            tx.commit().await.map_err(db_err)?;
            return Ok(false);
        };

        let updated = if !params.success {
            let msg = params
                .error_message
                .as_deref()
                .unwrap_or("render worker reported failure");
            sqlx::query_as::<_, JobRecord>(
                r#"
                UPDATE jobs
                SET status = CASE WHEN attempt < max_attempts THEN 'queued' ELSE 'dead_letter' END,
                    last_error = $2,
                    lease_until = NULL,
                    run_after = NOW() + make_interval(secs => 10),
                    updated_at = NOW()
                WHERE id = $1
                RETURNING *
                "#,
            )
            .bind(job.id)
            .bind(msg)
            .fetch_one(&mut *tx)
            .await
            .map_err(db_err)?
        } else {
            if let Some(video_version_id) = params.video_version_id {
                sqlx::query(
                    r#"
                    INSERT INTO render_artifacts (
                        id, organization_id, video_id, video_version_id,
                        asset_id, resolution, duration_ms, render_duration_ms
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    "#,
                )
                .bind(Uuid::now_v7())
                .bind(job.organization_id)
                .bind(params.video_id)
                .bind(video_version_id)
                .bind(params.output_asset_id)
                .bind(&params.resolution)
                .bind(params.duration_ms.max(1))
                .bind(params.render_duration_ms.max(0))
                .execute(&mut *tx)
                .await
                .map_err(db_err)?;
            }

            sqlx::query(
                "UPDATE videos SET current_stage = $1, updated_at = NOW() WHERE id = $2 AND organization_id = $3",
            )
            .bind(VideoStage::Exported.as_str())
            .bind(params.video_id)
            .bind(job.organization_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;

            sqlx::query(
                r#"
                INSERT INTO usage_cost_events (
                    id, organization_id, video_id, job_id, capability,
                    provider, model, billing_mode, input_units, output_units, actual_usd_cost
                )
                VALUES ($1, $2, $3, $4, $5, 'remotion_local', $6, $7, $8, $9, $10)
                "#,
            )
            .bind(Uuid::now_v7())
            .bind(job.organization_id)
            .bind(Some(params.video_id))
            .bind(Some(job.id))
            .bind(CapabilityKind::Render.as_str())
            .bind(&params.resolution)
            .bind(params.billing_mode.as_str())
            .bind(i64::from(params.duration_ms.max(0)))
            .bind(params.bytes.max(0))
            .bind(Decimal::ZERO)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;

            sqlx::query_as::<_, JobRecord>(
                r#"
                UPDATE jobs
                SET status = 'succeeded',
                    progress_pct = 100,
                    result_json = $2,
                    lease_until = NULL,
                    last_error = NULL,
                    updated_at = NOW()
                WHERE id = $1
                RETURNING *
                "#,
            )
            .bind(job.id)
            .bind(json!({
                "output_asset_id": params.output_asset_id,
                "resolution": params.resolution,
                "duration_ms": params.duration_ms,
                "render_duration_ms": params.render_duration_ms,
                "bytes": params.bytes
            }))
            .fetch_one(&mut *tx)
            .await
            .map_err(db_err)?
        };

        tx.commit().await.map_err(db_err)?;
        self.notify_progress(&updated, Some(&updated.status)).await;
        Ok(true)
    }

    /// Re-queues running jobs whose lease expired (worker crash recovery) or marks them `dead_letter` if exhausted.
    pub async fn reap_expired_leases(&self) -> Result<u64> {
        let reaped = sqlx::query_as::<_, JobRecord>(
            r#"
            UPDATE jobs
            SET status = CASE
                    WHEN cancel_requested THEN 'canceled'
                    WHEN attempt < max_attempts THEN 'queued'
                    ELSE 'dead_letter'
                END,
                lease_until = NULL,
                last_error = COALESCE(last_error, 'worker lease expired before completion'),
                updated_at = NOW()
            WHERE status = 'running'
              AND lease_until IS NOT NULL
              AND lease_until < NOW()
            RETURNING *
            "#,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(db_err)?;

        for job in &reaped {
            self.notify_progress(job, Some("lease_expired")).await;
        }
        Ok(reaped.len() as u64)
    }

    pub async fn get_scoped(&self, organization_id: Uuid, job_id: Uuid) -> Result<JobRecord> {
        sqlx::query_as::<_, JobRecord>("SELECT * FROM jobs WHERE id = $1 AND organization_id = $2")
            .bind(job_id)
            .bind(organization_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(db_err)?
            .ok_or_else(|| MotiveboxError::NotFound(format!("job {job_id} not found")))
    }

    async fn notify_progress(&self, job: &JobRecord, message: Option<&str>) {
        let event = JobProgressEvent {
            job_id: job.id,
            organization_id: job.organization_id,
            video_id: job.video_id,
            stage: job.stage.clone(),
            status: job.status.clone(),
            progress_pct: job.progress_pct,
            // NOTIFY payloads are capped at 8000 bytes; the full error stays in last_error.
            message: message.map(|m| m.chars().take(500).collect()),
        };
        if let Ok(payload) = serde_json::to_string(&event)
            && let Err(err) = sqlx::query("SELECT pg_notify('job_progress', $1)")
                .bind(payload)
                .execute(&self.pool)
                .await
        {
            warn!(job_id = %job.id, error = %err, "failed to emit pg_notify job_progress");
        }
    }
}

/// Stops a runaway script or a stolen session before it costs much.
async fn check_hourly_limit(tx: &mut PgConnection, organization_id: Uuid) -> Result<()> {
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM jobs WHERE organization_id = $1 AND created_at > NOW() - INTERVAL '1 hour'",
    )
    .bind(organization_id)
    .fetch_one(tx)
    .await
    .map_err(db_err)?;
    if recent > MAX_JOBS_PER_HOUR {
        return Err(MotiveboxError::TooManyRequests(format!(
            "a workspace can start {MAX_JOBS_PER_HOUR} jobs an hour, try again later"
        )));
    }
    Ok(())
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    tracing::error!(error = %err, "job queue database operation failed");
    MotiveboxError::Internal("database operation failed".to_string())
}
