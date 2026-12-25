//! A creator's own voice as the narration of an episode.

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use motivebox_core::domain::{AssetKind, JobStage};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::Deserialize;
use serde_json::json;
use utoipa::IntoParams;
use uuid::Uuid;

use super::billing::{Resource, check_limit};
use super::{EnqueueStageRequest, db_err, start_stage};
use crate::audio;
use crate::billing::Plan;
use crate::jobs::JobRecord;
use crate::productions::load_context;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

/// What transcription providers take in one request.
pub(super) const MAX_BYTES: usize = 25 * 1024 * 1024;
const MAX_MS: u32 = 10 * 60 * 1000;

#[derive(Debug, Deserialize, IntoParams)]
pub(super) struct UploadNarrationQuery {
    /// Only this scene is said by the recording. It replaces what was said there.
    scene_id: Option<String>,
}

/// Stores a recording and starts writing down its words. It becomes the narration once that is
/// done, or the part of it that belongs to one scene.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/narration",
    params(("video_id" = Uuid, Path, description = "Video UUID"), UploadNarrationQuery),
    request_body(content = Vec<u8>, content_type = "application/octet-stream", description = "MP3, M4A or WAV, up to 25 MB and 10 minutes"),
    responses(
        (status = 202, body = JobRecord),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn upload_narration(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Query(query): Query<UploadNarrationQuery>,
    body: Bytes,
) -> Result<(StatusCode, Json<JobRecord>), ApiError> {
    let org = current_org()?;
    let video = load_context(&state.pool, org, video_id).await?;
    let refuse = |why: &str| MotiveboxError::Validation(why.to_string());
    if body.len() > MAX_BYTES {
        return Err(refuse("the recording is larger than 25 MB, save it as MP3 or M4A").into());
    }
    let bytes = body.to_vec();
    let file = tokio::task::spawn_blocking(move || audio::inspect(bytes))
        .await
        .map_err(|err| MotiveboxError::Internal(format!("reading a recording: {err}")))?
        .ok_or_else(|| refuse("upload an MP3, M4A or WAV recording"))?;
    if file.duration_ms > MAX_MS {
        return Err(refuse("the recording is longer than 10 minutes").into());
    }
    let plan = Plan::load(&state.config(), &state.pool, org).await?;
    check_limit(&state, &plan, Resource::File).await?;

    let asset_id = Uuid::now_v7();
    let key = format!("{org}/narration/{asset_id}.{}", file.extension);
    let stored = state.storage.put_bytes(&key, body.to_vec()).await?;
    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .bind(video.project_id)
    .bind(AssetKind::Narration.as_str())
    .bind(&stored.storage_key)
    .bind(file.mime_type)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "provider": "upload", "video_id": video_id, "duration_ms": file.duration_ms }))
    .execute(&state.pool)
    .await
    .map_err(db_err)?;

    let stage = match query.scene_id {
        Some(_) => JobStage::SceneVoice,
        None => JobStage::Transcribe,
    };
    let request = EnqueueStageRequest {
        payload_json: Some(json!({ "asset_id": asset_id, "scene_id": query.scene_id })),
        ..Default::default()
    };
    match start_stage(&state, video_id, stage, request).await {
        Ok(job) => Ok((StatusCode::ACCEPTED, Json(job))),
        Err(err) => {
            sqlx::query("DELETE FROM assets WHERE id = $1")
                .bind(asset_id)
                .execute(&state.pool)
                .await
                .map_err(db_err)?;
            state.storage.delete(&stored.storage_key).await?;
            Err(err)
        }
    }
}
