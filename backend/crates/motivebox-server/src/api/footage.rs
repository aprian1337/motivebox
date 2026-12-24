//! Searching free stock libraries for a scene. Choosing a clip is the `scene_footage` stage.

use std::collections::BTreeMap;

use axum::Json;
use axum::extract::{Path, Query, State};
use motivebox_core::domain::AspectRatio;
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::footage::{FootageClip, FootageCredit, FootageSource, rank};
use motivebox_core::scene_dsl::SceneDocumentV1;
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use sqlx::types::Json as Stored;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use super::db_err;
use crate::productions::load_context;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MAX_PAGE: u32 = 10;

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct FootageQuery {
    /// What the clip shows. English finds the most.
    pub q: String,
    /// The length to cover. Clips that would have to repeat come later.
    pub scene_ms: Option<u32>,
    /// From 1 to 10.
    pub page: Option<u32>,
    /// Photos instead of clips.
    pub photos: Option<bool>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct FootageResults {
    /// The libraries that were asked.
    pub sources: Vec<FootageSource>,
    pub clips: Vec<FootageClip>,
}

/// Finds camera footage in the shape of the episode.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/footage",
    params(("video_id" = Uuid, Path, description = "Video UUID"), FootageQuery),
    responses(
        (status = 200, body = FootageResults),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 502, body = ErrorBody)
    )
)]
pub(super) async fn search_footage(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Query(query): Query<FootageQuery>,
) -> Result<Json<FootageResults>, ApiError> {
    let video = load_context(&state.pool, current_org()?, video_id).await?;
    let library = state.footage.as_ref().ok_or_else(|| {
        MotiveboxError::Validation("camera footage is not set up on this server".to_string())
    })?;
    let words = query.q.trim();
    if words.is_empty() {
        return Err(MotiveboxError::Validation("say what to look for".to_string()).into());
    }
    let wide = video.aspect_ratio == AspectRatio::Horizontal16x9.as_str();
    let page = query.page.unwrap_or(1).clamp(1, MAX_PAGE);
    let found = library
        .search(words, query.photos.unwrap_or(false), wide, page)
        .await?;
    Ok(Json(FootageResults {
        sources: library.sources(),
        clips: rank(found, wide, query.scene_ms.unwrap_or(0)),
    }))
}

/// Where the filmed clips of a document came from, by asset.
pub(super) async fn credits_of(
    pool: &PgPool,
    org: Uuid,
    doc: &SceneDocumentV1,
) -> Result<BTreeMap<Uuid, FootageCredit>, ApiError> {
    let clips: Vec<Uuid> = doc
        .scenes
        .iter()
        .flat_map(|s| s.shots())
        .filter(|c| c.filmed)
        .map(|c| c.asset_id)
        .collect();
    if clips.is_empty() {
        return Ok(BTreeMap::new());
    }
    let rows: Vec<(Uuid, Stored<FootageCredit>)> = sqlx::query_as(
        r#"
        SELECT id, metadata_json->'footage' FROM assets
        WHERE organization_id = $1 AND id = ANY($2) AND metadata_json ? 'footage'
        "#,
    )
    .bind(org)
    .bind(clips)
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    Ok(rows
        .into_iter()
        .map(|(id, credit)| (id, credit.0))
        .collect())
}
