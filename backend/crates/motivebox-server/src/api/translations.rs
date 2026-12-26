//! The same episode in another language: a video of its own that keeps the scenes of the original.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use motivebox_core::domain::{JobStage, Language};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use super::{EnqueueStageRequest, VideoResponse, db_err, start_stage};
use crate::jobs::JobRecord;
use crate::productions::{latest_version, load_context};
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

#[derive(Debug, Deserialize, ToSchema)]
pub struct TranslateVideoRequest {
    pub language: Language,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct TranslateVideoResponse {
    pub video: VideoResponse,
    pub job: JobRecord,
}

/// Creates the episode and starts translating its words. The narration is recorded afterwards, once
/// the creator has read the translation.
#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/translations",
    params(("video_id" = Uuid, Path, description = "The original episode")),
    request_body = TranslateVideoRequest,
    responses(
        (status = 202, body = TranslateVideoResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn translate_video(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<TranslateVideoRequest>,
) -> Result<(StatusCode, Json<TranslateVideoResponse>), ApiError> {
    let org = current_org()?;
    let source = load_context(&state.pool, org, video_id).await?;
    let refuse = |why: &str| MotiveboxError::Validation(why.to_string());
    if source.translated_from.is_some() {
        return Err(refuse("translate the original episode").into());
    }
    if source.language == req.language.as_str() {
        return Err(refuse("the episode is already in this language").into());
    }
    if latest_version(&state.pool, org, video_id)
        .await?
        .is_none_or(|version| version.scene_dsl_json.is_none())
    {
        return Err(refuse("plan the scenes before translating").into());
    }

    let mut tx = state.pool.begin().await.map_err(db_err)?;
    // From now on the original keeps its language, whatever the project changes to.
    sqlx::query("UPDATE videos SET language = $2 WHERE id = $1")
        .bind(video_id)
        .bind(&source.language)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let video: VideoResponse = sqlx::query_as(
        r#"
        INSERT INTO videos (
            id, organization_id, project_id, identity_version_id, title, topic_brief, aspect_ratio,
            target_duration_sec, language, translated_from, ai_levels, cast_json, look_json
        )
        SELECT $1, organization_id, project_id, identity_version_id, title, topic_brief,
               aspect_ratio, target_duration_sec, $3, id, ai_levels, cast_json, look_json
        FROM videos WHERE id = $2
        ON CONFLICT (translated_from, language) DO NOTHING
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(video_id)
    .bind(req.language.as_str())
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(|| {
        MotiveboxError::Conflict("this episode already exists in that language".to_string())
    })?;
    tx.commit().await.map_err(db_err)?;

    let started = start_stage(
        &state,
        video.id,
        JobStage::Translate,
        EnqueueStageRequest::default(),
    )
    .await;
    match started {
        Ok(job) => Ok((
            StatusCode::ACCEPTED,
            Json(TranslateVideoResponse { video, job }),
        )),
        Err(err) => {
            // Without the job there would be an empty episode in the way of the next try.
            sqlx::query("DELETE FROM videos WHERE id = $1")
                .bind(video.id)
                .execute(&state.pool)
                .await
                .map_err(db_err)?;
            Err(err)
        }
    }
}
