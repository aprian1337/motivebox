//! A creator's own clips and photos. They belong to the project, so every episode can use them.

use axum::Json;
use axum::body::{Body, Bytes};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use futures_util::StreamExt;
use motivebox_core::domain::{AssetKind, JobStage};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use super::billing::{Resource, check_limit};
use super::db_err;
use crate::billing::Plan;
use crate::jobs::{EnqueueJobRequest, JobRecord};
use crate::productions::{load_context, remove_files};
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

/// Cloudflare, which stands before the hosted version, takes 100 MB in one request.
const MAX_CLIP_BYTES: usize = 95 * 1024 * 1024;
const MAX_PHOTO_BYTES: usize = 20 * 1024 * 1024;
/// A small file can unfold into a picture that fills the memory of the renderer.
const MAX_PHOTO_PIXELS: usize = 40_000_000;
const MAX_NAME_CHARS: usize = 120;
const MAX_LISTED: i64 = 300;
/// A photo has no length. The document needs a number.
const PHOTO_MS: i32 = 5_000;

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct AddMediaQuery {
    /// The file name, to find it again.
    pub name: String,
    /// Puts a clip behind this scene once it is ready. Without it, the clip waits in the media list.
    pub scene_id: Option<String>,
    /// Which shot of the scene it becomes, from 0.
    pub shot: Option<u8>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct OwnMedia {
    pub id: Uuid,
    pub name: String,
    /// A photo, not a clip.
    pub still: bool,
    pub duration_ms: i32,
    pub bytes: i64,
    pub created_at: DateTime<Utc>,
    /// Short-lived address to show it.
    #[sqlx(default)]
    pub url: String,
}

/// A photo can be used at once. A clip is made playable first.
#[derive(Debug, Serialize, ToSchema)]
pub struct AddedMedia {
    pub media: Option<OwnMedia>,
    pub job: Option<JobRecord>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct FileType {
    mime: &'static str,
    extension: &'static str,
    still: bool,
}

/// The type comes from the bytes. SVG is refused: served back, it could run scripts.
fn sniff(head: &[u8]) -> Option<FileType> {
    let (mime, extension, still) = match head {
        [0x89, b'P', b'N', b'G', ..] => ("image/png", "png", true),
        [0xFF, 0xD8, 0xFF, ..] => ("image/jpeg", "jpg", true),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => ("image/webp", "webp", true),
        // Photos of phones use the same container as their clips.
        [_, _, _, _, b'f', b't', b'y', b'p', brand @ ..]
            if ["heic", "heix", "hevc", "mif1", "msf1", "avif"]
                .iter()
                .any(|b| brand.starts_with(b.as_bytes())) =>
        {
            return None;
        }
        [_, _, _, _, b'f', b't', b'y', b'p', ..] => ("video/mp4", "mp4", false),
        [0x1A, 0x45, 0xDF, 0xA3, ..] => ("video/webm", "webm", false),
        _ => return None,
    };
    Some(FileType {
        mime,
        extension,
        still,
    })
}

/// Adds a clip or a photo to the media of the episode's project.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/media",
    params(("video_id" = Uuid, Path, description = "Video UUID"), AddMediaQuery),
    request_body(content = Vec<u8>, content_type = "application/octet-stream", description = "MP4, MOV or WebM up to 95 MB, of which the first minute is kept, or a JPEG, PNG or WebP up to 20 MB"),
    responses(
        (status = 201, body = AddedMedia),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn add_media(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Query(query): Query<AddMediaQuery>,
    body: Body,
) -> Result<(StatusCode, Json<AddedMedia>), ApiError> {
    let org = current_org()?;
    let video = load_context(&state.pool, org, video_id).await?;
    let plan = Plan::load(&state.config, &state.pool, org).await?;
    check_limit(&state, &plan, Resource::File).await?;

    // Enough to see what it is, before anything is stored.
    let mut chunks = body.into_data_stream();
    let mut head: Vec<u8> = Vec::new();
    while head.len() < 16 {
        match chunks.next().await {
            Some(Ok(chunk)) => head.extend_from_slice(&chunk),
            Some(Err(_)) | None => break,
        }
    }
    let kind = sniff(&head).ok_or_else(|| {
        MotiveboxError::Validation(
            "upload an MP4, MOV or WebM clip, or a JPEG, PNG or WebP photo".to_string(),
        )
    })?;
    let name: String = query.name.trim().chars().take(MAX_NAME_CHARS).collect();
    let mut data = futures_util::stream::iter([Ok(Bytes::from(head))]).chain(chunks);

    let asset_id = Uuid::now_v7();
    let folder = if kind.still { "photos" } else { "uploads" };
    let key = format!("{org}/{folder}/{asset_id}.{}", kind.extension);
    let stored = if kind.still {
        let mut bytes = Vec::new();
        while let Some(chunk) = data.next().await {
            let chunk = chunk.map_err(|err| {
                MotiveboxError::Validation(format!("the upload stopped halfway: {err}"))
            })?;
            if bytes.len() + chunk.len() > MAX_PHOTO_BYTES {
                return Err(MotiveboxError::Validation(
                    "the photo is larger than 20 MB".to_string(),
                )
                .into());
            }
            bytes.extend_from_slice(&chunk);
        }
        let size = imagesize::blob_size(&bytes)
            .map_err(|_| MotiveboxError::Validation("this photo cannot be read".to_string()))?;
        if size.width.saturating_mul(size.height) > MAX_PHOTO_PIXELS {
            return Err(MotiveboxError::Validation(
                "the photo is larger than 40 megapixels".to_string(),
            )
            .into());
        }
        state.storage.put_bytes(&key, bytes).await?
    } else {
        state.storage.put_stream(&key, data, MAX_CLIP_BYTES).await?
    };

    let own = if kind.still {
        json!({ "name": name, "duration_ms": PHOTO_MS })
    } else {
        json!({ "name": name })
    };
    let asset_kind = if kind.still {
        AssetKind::Background
    } else {
        AssetKind::SceneClip
    };
    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .bind(video.project_id)
    .bind(asset_kind.as_str())
    .bind(&stored.storage_key)
    .bind(kind.mime)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "own": own }))
    .execute(&state.pool)
    .await
    .map_err(db_err)?;

    let added = if kind.still {
        AddedMedia {
            media: find_media(&state, org, video.project_id, Some(asset_id))
                .await?
                .pop(),
            job: None,
        }
    } else {
        let job = state
            .jobs
            .enqueue(EnqueueJobRequest {
                organization_id: org,
                video_id: Some(video_id),
                stage: JobStage::OwnClip,
                priority: plan.priority(),
                idempotency_key: format!("own_clip:{asset_id}"),
                quote: plan.free(),
                payload_json: json!({
                    "asset_id": asset_id,
                    "scene_id": query.scene_id,
                    "shot": query.shot.unwrap_or(0),
                }),
                max_attempts: 3,
            })
            .await?;
        AddedMedia {
            media: None,
            job: Some(job),
        }
    };
    Ok((StatusCode::CREATED, Json(added)))
}

async fn find_media(
    state: &AppState,
    org: Uuid,
    project_id: Uuid,
    only: Option<Uuid>,
) -> Result<Vec<OwnMedia>, ApiError> {
    let mut found: Vec<OwnMedia> = sqlx::query_as(
        r#"
        SELECT id, metadata_json->'own'->>'name' AS name, kind = 'background' AS still,
               (metadata_json->'own'->>'duration_ms')::INT AS duration_ms, bytes, created_at
        FROM assets
        WHERE organization_id = $1 AND project_id = $2 AND ($3::UUID IS NULL OR id = $3)
          AND metadata_json->'own'->>'duration_ms' IS NOT NULL
        ORDER BY id DESC LIMIT $4
        "#,
    )
    .bind(org)
    .bind(project_id)
    .bind(only)
    .bind(MAX_LISTED)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    for media in &mut found {
        media.url = state.storage.signed_media_path(org, media.id);
    }
    Ok(found)
}

/// The clips and photos that were uploaded for a project, newest first.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/media",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = [OwnMedia]))
)]
pub(super) async fn list_media(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<OwnMedia>>, ApiError> {
    Ok(Json(
        find_media(&state, current_org()?, project_id, None).await?,
    ))
}

/// Removes an uploaded clip or photo that no episode shows.
#[utoipa::path(
    delete,
    path = "/api/v1/projects/{project_id}/media/{asset_id}",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("asset_id" = Uuid, Path, description = "Asset UUID")
    ),
    responses(
        (status = 204),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn delete_media(
    State(state): State<AppState>,
    Path((project_id, asset_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let org = current_org()?;
    if find_media(&state, org, project_id, Some(asset_id))
        .await?
        .is_empty()
    {
        return Err(MotiveboxError::NotFound(format!("media {asset_id} not found")).into());
    }
    let removed: Option<String> = sqlx::query_scalar(
        r#"
        DELETE FROM assets WHERE id = $1 AND organization_id = $2 AND NOT EXISTS (
            SELECT 1 FROM video_versions v
            WHERE v.organization_id = $2 AND STRPOS(v.scene_dsl_json::TEXT, $1::TEXT) > 0
        )
        RETURNING storage_key
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    let key = removed.ok_or_else(|| {
        MotiveboxError::Conflict("an episode uses this, take it out of the scene first".to_string())
    })?;
    remove_files(&state.storage, vec![key]).await;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_type_comes_from_the_bytes() {
        let mime = |head: &[u8]| sniff(head).map(|t| t.mime);
        assert_eq!(mime(b"\0\0\0\x14ftypqt  \0\0\0\0"), Some("video/mp4"));
        assert_eq!(mime(b"\0\0\0\x18ftypheic\0\0\0\0"), None);
        assert_eq!(mime(b"\xFF\xD8\xFF\xE1 a phone photo"), Some("image/jpeg"));
        assert_eq!(mime(b"RIFF\x01\x02\x03\x04WEBPVP8 "), Some("image/webp"));
        assert_eq!(mime(b"RIFF\x01\x02\x03\x04WAVEfmt "), None);
        assert_eq!(mime(b"<svg onload=alert(1)>"), None);
        assert_eq!(mime(b"#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd"), None);
        assert_eq!(mime(b""), None);
    }
}
