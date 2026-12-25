//! The versions of a scene that was drawn from scratch. Drawing one is the `custom_scene` stage.

use axum::Json;
use axum::extract::{Path, State};
use chrono::{DateTime, Utc};
use motivebox_core::custom_scene::CustomScene;
use motivebox_core::error::ErrorBody;
use serde::Serialize;
use sqlx::types::Json as Stored;
use utoipa::ToSchema;
use uuid::Uuid;

use super::db_err;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MOST_DRAWINGS: i64 = 24;

#[derive(Debug, Serialize, ToSchema)]
pub struct SceneDrawing {
    /// The job that made it.
    pub id: Uuid,
    pub made_at: DateTime<Utc>,
    pub custom: CustomScene,
}

/// What AI has drawn for one scene, the newest first.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/scenes/{scene_id}/drawings",
    params(
        ("video_id" = Uuid, Path, description = "Video UUID"),
        ("scene_id" = String, Path, description = "Scene of the video")
    ),
    responses((status = 200, body = [SceneDrawing]), (status = 500, body = ErrorBody))
)]
pub(super) async fn list_drawings(
    State(state): State<AppState>,
    Path((video_id, scene_id)): Path<(Uuid, String)>,
) -> Result<Json<Vec<SceneDrawing>>, ApiError> {
    let rows: Vec<(Uuid, DateTime<Utc>, Stored<CustomScene>)> = sqlx::query_as(
        r#"
        SELECT id, updated_at, result_json->'custom' FROM jobs
        WHERE organization_id = $1 AND video_id = $2 AND stage = 'custom_scene'
          AND status = 'succeeded' AND payload_json->>'scene_id' = $3
        ORDER BY created_at DESC LIMIT $4
        "#,
    )
    .bind(current_org()?)
    .bind(video_id)
    .bind(scene_id)
    .bind(MOST_DRAWINGS)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(
        rows.into_iter()
            .map(|(id, made_at, custom)| SceneDrawing {
                id,
                made_at,
                custom: custom.0,
            })
            .collect(),
    ))
}
