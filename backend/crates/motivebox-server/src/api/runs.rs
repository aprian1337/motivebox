//! A whole episode in one go. A run starts the next missing step as soon as the last one is done, and
//! every step costs and fails exactly as it does when a person starts it.

use std::time::Duration;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use motivebox_core::domain::JobStage;
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use tracing::error;
use utoipa::ToSchema;
use uuid::Uuid;

use super::billing::run_credits;
use super::production::require_video;
use super::{EnqueueStageRequest, db_err, start_stage};
use crate::billing::check_credits;
use crate::productions::{latest_version, load_context, narration_matches};
use crate::tenancy::{as_system, as_tenant, current_org};
use crate::{ApiError, AppState};

const TICK: Duration = Duration::from_secs(1);

/// Where a run stops.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum RunUntil {
    /// With planned scenes, ready to edit.
    #[default]
    Scenes,
    /// With a finished MP4.
    Export,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct StartRunRequest {
    #[serde(default)]
    pub until: RunUntil,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct RunResponse {
    pub id: Uuid,
    pub video_id: Uuid,
    /// `running`, `succeeded`, `failed` or `canceled`.
    pub status: String,
    /// What is left to do, the current step first.
    pub stages: Vec<String>,
    pub job_id: Option<Uuid>,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// The steps an episode still needs, in order.
pub(super) async fn missing_stages(
    state: &AppState,
    video_id: Uuid,
    until: RunUntil,
) -> Result<Vec<JobStage>, ApiError> {
    let org = current_org()?;
    let video = load_context(&state.pool, org, video_id).await?;
    let version = latest_version(&state.pool, org, video_id).await?;
    let (research, script, voice, scenes) = match &version {
        Some(v) => (
            v.research_json.is_some(),
            v.script_text.as_deref().unwrap_or("").trim(),
            v.voice_asset_id,
            v.scene_dsl_json.is_some(),
        ),
        None => (false, "", None, false),
    };
    let recorded = match voice {
        Some(asset_id) => {
            narration_matches(&state.pool, org, asset_id, script, video.cast().as_ref()).await?
        }
        None => false,
    };
    let mut stages = Vec::new();
    if script.is_empty() {
        if video.translated_from.is_some() {
            stages.push(JobStage::Translate);
        } else {
            // A story is made up.
            if !research && !video.tells_a_story() {
                stages.push(JobStage::Research);
            }
            stages.push(JobStage::Script);
        }
    }
    if script.is_empty() || !recorded {
        stages.push(JobStage::Voice);
    }
    if !scenes && video.translated_from.is_none() {
        stages.push(JobStage::ScenePlan);
    }
    if until == RunUntil::Export {
        stages.push(JobStage::Render);
    }
    Ok(stages)
}

/// Makes everything an episode still needs, one step after the other.
#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/runs",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = StartRunRequest,
    responses(
        (status = 202, body = RunResponse),
        (status = 400, body = ErrorBody),
        (status = 402, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn start_run(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<StartRunRequest>,
) -> Result<(StatusCode, Json<RunResponse>), ApiError> {
    let missing = missing_stages(&state, video_id, req.until).await?;
    let stages: Vec<&str> = missing.iter().map(JobStage::as_str).collect();
    if stages.is_empty() {
        return Err(MotiveboxError::Validation("this episode is already made".to_string()).into());
    }
    // Better to say so now than to stop halfway.
    let credits = run_credits(&state, video_id, &missing).await?;
    check_credits(&state.pool, current_org()?, credits).await?;
    let run = sqlx::query_as(
        r#"
        INSERT INTO production_runs (id, organization_id, video_id, stages)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (video_id) WHERE status = 'running' DO NOTHING
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(video_id)
    .bind(&stages)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::Conflict("this episode is already being made".to_string()))?;
    Ok((StatusCode::ACCEPTED, Json(run)))
}

/// The newest run of an episode.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/runs/latest",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = Option<RunResponse>), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_run(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<Option<RunResponse>>, ApiError> {
    require_video(&state, video_id).await?;
    let run = sqlx::query_as(
        "SELECT * FROM production_runs WHERE video_id = $1 AND organization_id = $2 ORDER BY created_at DESC LIMIT 1",
    )
    .bind(video_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(run))
}

/// Stops after the current step, which is canceled as well.
#[utoipa::path(
    delete,
    path = "/api/v1/videos/{video_id}/runs/latest",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 204), (status = 404, body = ErrorBody))
)]
pub(super) async fn cancel_run(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let org = current_org()?;
    let job: Option<Uuid> = sqlx::query_scalar(
        r#"
        UPDATE production_runs SET status = 'canceled', updated_at = NOW()
        WHERE video_id = $1 AND organization_id = $2 AND status = 'running'
        RETURNING job_id
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound("nothing is being made here".to_string()))?;
    if let Some(job_id) = job {
        // It may have finished a moment ago, and then there is nothing to cancel.
        if let Err(err) = state.jobs.request_cancel(org, job_id).await {
            tracing::debug!(%job_id, error = %err, "the step of a canceled run was over");
        }
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Moves every run on until the server stops. Several servers can do this at the same time.
pub async fn follow_runs(state: AppState) {
    let mut shutdown = state.shutdown.clone();
    let mut tick = tokio::time::interval(TICK);
    while !*shutdown.borrow() {
        tokio::select! {
            _ = tick.tick() => {}
            _ = shutdown.changed() => continue,
        }
        let running: Result<Vec<(Uuid, Uuid)>, _> = as_system(
            sqlx::query_as(
                r#"
                SELECT r.id, r.organization_id FROM production_runs r
                LEFT JOIN jobs j ON j.id = r.job_id
                WHERE r.status = 'running' AND (j.id IS NULL OR j.status NOT IN ('queued', 'running'))
                ORDER BY r.updated_at LIMIT 50
                "#,
            )
            .fetch_all(&state.pool),
        )
        .await;
        match running {
            Ok(runs) => {
                for (id, org) in runs {
                    if let Err(ApiError(err)) = as_tenant(org, move_on(&state, id)).await {
                        error!(run_id = %id, error = %err, "a run could not move on");
                    }
                }
            }
            Err(err) => error!(error = %err, "runs could not be read"),
        }
    }
}

async fn move_on(state: &AppState, run_id: Uuid) -> Result<(), ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let run: Option<RunResponse> = sqlx::query_as(
        "SELECT * FROM production_runs WHERE id = $1 AND status = 'running' FOR UPDATE SKIP LOCKED",
    )
    .bind(run_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let Some(mut run) = run else {
        return Ok(());
    };
    let end = |status: &'static str, error: Option<String>| (status, error);
    let mut outcome = None;
    if let Some(job_id) = run.job_id {
        let (status, last_error): (String, Option<String>) =
            sqlx::query_as("SELECT status, last_error FROM jobs WHERE id = $1")
                .bind(job_id)
                .fetch_one(&mut *tx)
                .await
                .map_err(db_err)?;
        match status.as_str() {
            "queued" | "running" => return Ok(()),
            "succeeded" => {
                run.stages.remove(0);
                if run.stages.is_empty() {
                    outcome = Some(end("succeeded", None));
                }
            }
            "canceled" => outcome = Some(end("canceled", None)),
            _ => outcome = Some(end("failed", last_error)),
        }
    }
    let mut job_id = run.job_id;
    if outcome.is_none() {
        let stage: JobStage = serde_json::from_value(json!(run.stages[0]))
            .map_err(|_| MotiveboxError::Internal("a run has an unknown step".to_string()))?;
        let request = EnqueueStageRequest {
            // The same step of the same run is never started twice.
            idempotency_key: Some(format!("run:{run_id}:{}", stage.as_str())),
            ..Default::default()
        };
        match start_stage(state, run.video_id, stage, request).await {
            Ok(job) => job_id = Some(job.id),
            Err(ApiError(err)) => outcome = Some(end("failed", Some(err.public_message()))),
        }
    }
    let (status, message) = outcome.unwrap_or(end("running", None));
    sqlx::query(
        "UPDATE production_runs SET stages = $2, job_id = $3, status = $4, error = $5, updated_at = NOW() WHERE id = $1",
    )
    .bind(run_id)
    .bind(&run.stages)
    .bind(job_id)
    .bind(status)
    .bind(message)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    tx.commit().await.map_err(db_err)
}
