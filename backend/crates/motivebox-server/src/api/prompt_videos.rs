//! A video from a prompt: one request says what it is about and how it should look, and AI does the rest.

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use motivebox_core::domain::{AspectRatio, JobStage};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::levels::Level;
use motivebox_core::scene_dsl::StyleTokens;
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use super::billing::{WholeVideoPrices, new_video_prices};
use super::runs::{RunResponse, RunUntil, insert_run, video_levels};
use super::{CreateVideoRequest, VideoResponse, db_err, insert_video};
use crate::billing::check_credits;
use crate::productions::title_from_prompt;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MAX_PROMPT_CHARS: usize = 4_000;

/// The steps from a prompt to a video that can be watched.
pub(super) const FROM_A_PROMPT: [JobStage; 5] = [
    JobStage::Research,
    JobStage::Script,
    JobStage::Voice,
    JobStage::ScenePlan,
    JobStage::Film,
];

fn length(seconds: Option<i32>) -> i32 {
    seconds.unwrap_or(60).clamp(10, 600)
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct PromptVideoQuery {
    /// How long the video should be. A minute when left out.
    pub target_duration_sec: Option<i32>,
}

/// What a video from a prompt takes, with each model that can make it.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/prompt-videos/prices",
    params(("project_id" = Uuid, Path, description = "Project UUID"), PromptVideoQuery),
    responses((status = 200, body = WholeVideoPrices), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_prompt_video_prices(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Query(query): Query<PromptVideoQuery>,
) -> Result<Json<WholeVideoPrices>, ApiError> {
    let seconds = length(query.target_duration_sec).unsigned_abs();
    Ok(Json(new_video_prices(&state, project_id, seconds).await?))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct PromptVideoRequest {
    /// What the video is about, in the words of whoever wants it.
    pub prompt: String,
    /// How long it should be. A minute when left out.
    pub target_duration_sec: Option<i32>,
    pub aspect_ratio: Option<AspectRatio>,
    /// Which model writes and makes it. As in the last episode when left out.
    pub level: Option<Level>,
    /// The look of this video alone. The one of the project when left out.
    pub look: Option<StyleTokens>,
    /// Stops at one finished scene, to agree on the look before the others are made.
    #[serde(default)]
    pub look_first: bool,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PromptVideoResponse {
    pub video: VideoResponse,
    pub run: RunResponse,
}

/// Makes a video from a prompt: sources, script, narration, scenes and pictures, without a stop.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/prompt-videos",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = PromptVideoRequest,
    responses(
        (status = 202, body = PromptVideoResponse),
        (status = 400, body = ErrorBody),
        (status = 402, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn make_prompt_video(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<PromptVideoRequest>,
) -> Result<(StatusCode, Json<PromptVideoResponse>), ApiError> {
    let org = current_org()?;
    let prompt = req.prompt.trim();
    if prompt.is_empty() || prompt.chars().count() > MAX_PROMPT_CHARS {
        return Err(MotiveboxError::Validation(format!(
            "say what the video is about, in at most {MAX_PROMPT_CHARS} characters"
        ))
        .into());
    }
    if let Some(look) = &req.look {
        look.check()
            .map_err(|err| MotiveboxError::Validation(err.to_string()))?;
    }
    let until = match req.look_first {
        true => RunUntil::Look,
        false => RunUntil::Video,
    };

    // Better to say so now than to stop halfway.
    let seconds = length(req.target_duration_sec);
    let prices = new_video_prices(&state, project_id, seconds.unsigned_abs()).await?;
    let level = req.level.unwrap_or(prices.level);
    let option = prices.options.iter().find(|option| option.level == level);
    check_credits(
        &state.pool,
        org,
        option.map_or(0, |option| option.price.credits),
    )
    .await?;

    let identity: Uuid = sqlx::query_scalar(
        r#"
        SELECT id FROM project_identity_versions WHERE project_id = $1 AND organization_id = $2
        ORDER BY version_num DESC LIMIT 1
        "#,
    )
    .bind(project_id)
    .bind(org)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let video = insert_video(
        &mut tx,
        &CreateVideoRequest {
            project_id,
            identity_version_id: identity,
            title: title_from_prompt(prompt),
            topic_brief: prompt.to_string(),
            aspect_ratio: req.aspect_ratio,
            target_duration_sec: Some(seconds),
        },
    )
    .await?;
    let video: VideoResponse = sqlx::query_as(
        r#"
        UPDATE videos SET ai_levels = jsonb_strip_nulls(ai_levels || $2), look_json = $3
        WHERE id = $1 RETURNING *
        "#,
    )
    .bind(video.id)
    .bind(video_levels(&state, level))
    .bind(req.look.map(|look| json!(look)))
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    let stages: Vec<&str> = FROM_A_PROMPT.iter().map(JobStage::as_str).collect();
    let run = insert_run(&mut tx, video.id, &stages, until)
        .await?
        .ok_or_else(|| MotiveboxError::Internal("a new episode has a run already".to_string()))?;
    tx.commit().await.map_err(db_err)?;
    Ok((
        StatusCode::ACCEPTED,
        Json(PromptVideoResponse { video, run }),
    ))
}
