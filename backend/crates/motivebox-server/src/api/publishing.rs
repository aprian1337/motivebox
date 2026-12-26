//! Everything an episode needs before it goes out: the check, its words and picture, proof of where
//! its material came from, and Shorts made from it.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use motivebox_core::domain::{AspectRatio, JobStage};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::publishing::{PublishKit, ThumbnailDesign};
use motivebox_core::readiness::Readiness;
use motivebox_core::scene_dsl::SceneDocumentV1;
use motivebox_core::shorts::{self, Moment};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use sqlx::types::Json as Stored;
use utoipa::ToSchema;
use uuid::Uuid;

use super::billing::{Resource, check_limit};
use super::{VideoResponse, db_err};
use crate::billing::Plan;
use crate::jobs::{EnqueueJobRequest, JobRecord};
use crate::productions::{latest_version, load_context};
use crate::publishing::{AssetOrigin, origins_of, readiness_of};
use crate::tenancy::current_org;
use crate::worker::ShortOrder;
use crate::{ApiError, AppState};

const MAX_TITLE_CHARS: usize = 160;
const MAX_ACCEPTED: i32 = 200;

#[derive(Debug, Serialize, ToSchema)]
pub struct ThumbnailResponse {
    pub design: ThumbnailDesign,
    pub url: String,
    pub download_url: String,
    pub made_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct MadeShort {
    pub id: Uuid,
    pub title: String,
    pub current_stage: String,
    pub published_url: Option<String>,
    /// How making it goes: a job status such as `running`, `succeeded` or `failed`.
    pub status: String,
}

/// The longer episode a Short is a part of.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct FullEpisode {
    pub id: Uuid,
    pub title: String,
    pub published_url: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PublishingResponse {
    pub readiness: Readiness,
    /// Absent until it is written, by AI or by the creator.
    pub kit: Option<PublishKit>,
    pub thumbnail: Option<ThumbnailResponse>,
    /// Where everything in the scenes came from.
    pub origins: Vec<AssetOrigin>,
    /// Whether the episode is long enough to make Shorts from.
    pub can_make_shorts: bool,
    /// What the last search for moments found, as far as those scenes still exist.
    pub moments: Vec<Moment>,
    pub shorts: Vec<MadeShort>,
    pub short_of: Option<FullEpisode>,
}

/// The check before publishing, with titles, description, tags and thumbnail.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/publishing",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = PublishingResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_publishing(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<PublishingResponse>, ApiError> {
    let org = current_org()?;
    let readiness = readiness_of(&state.pool, org, video_id).await?;
    let doc: Option<SceneDocumentV1> = latest_version(&state.pool, org, video_id)
        .await?
        .and_then(|v| v.scene_dsl_json)
        .and_then(|doc| serde_json::from_value(doc).ok());

    type KitRow = (
        Option<Stored<PublishKit>>,
        Option<Stored<ThumbnailDesign>>,
        Option<Uuid>,
        Option<DateTime<Utc>>,
        Option<Uuid>,
    );
    let (kit, design, picture, made_at, short_of): KitRow = sqlx::query_as(
        r#"
        SELECT v.publish_kit_json, v.thumbnail_json, a.id, a.created_at, v.short_of
        FROM videos v LEFT JOIN assets a ON a.id = v.thumbnail_asset_id
        WHERE v.id = $1 AND v.organization_id = $2
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let thumbnail = match (design, picture, made_at) {
        (Some(design), Some(asset_id), Some(made_at)) => {
            let url = state.storage.signed_media_path(org, asset_id);
            Some(ThumbnailResponse {
                design: design.0,
                download_url: format!("{url}&download=1"),
                url,
                made_at,
            })
        }
        _ => None,
    };

    let can_make_shorts = short_of.is_none()
        && doc.as_ref().is_some_and(|doc| {
            let length: u32 = doc.scenes.iter().map(|s| s.duration_ms).sum();
            length >= shorts::MIN_SOURCE_MS
        });
    let moments: Option<Stored<Vec<Moment>>> = sqlx::query_scalar(
        r#"
        SELECT result_json->'moments' FROM jobs
        WHERE video_id = $1 AND organization_id = $2 AND stage = 'short_moments'
          AND status = 'succeeded'
        ORDER BY created_at DESC LIMIT 1
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    let mut moments = moments.map(|m| m.0).unwrap_or_default();
    // Scenes may have moved since the search.
    moments.retain_mut(|m| {
        let part = doc
            .as_ref()
            .and_then(|doc| shorts::part(doc, &m.first_scene_id, &m.last_scene_id));
        let (Some(first), Some(last)) = (part.and_then(<[_]>::first), part.and_then(<[_]>::last))
        else {
            return false;
        };
        (m.start_ms, m.end_ms) = (first.start_ms, last.start_ms + last.duration_ms);
        true
    });

    let made = sqlx::query_as(
        r#"
        SELECT v.id, v.title, v.current_stage, v.published_url,
               COALESCE(j.status::TEXT, 'succeeded') AS status
        FROM videos v
        LEFT JOIN LATERAL (
            SELECT status FROM jobs WHERE video_id = v.id AND stage = 'short'
            ORDER BY created_at DESC LIMIT 1
        ) j ON TRUE
        WHERE v.short_of = $1 AND v.organization_id = $2 ORDER BY v.created_at
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let short_of = sqlx::query_as(
        "SELECT id, title, published_url FROM videos WHERE id = $1 AND organization_id = $2",
    )
    .bind(short_of)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;

    Ok(Json(PublishingResponse {
        readiness,
        kit: kit.map(|kit| kit.0),
        thumbnail,
        origins: match &doc {
            Some(doc) => origins_of(&state.pool, org, doc).await?,
            None => vec![],
        },
        can_make_shorts,
        moments,
        shorts: made,
        short_of,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SavePublishWordsRequest {
    pub intro: String,
    pub tags: Vec<String>,
}

/// Keeps what the creator wrote. The suggestions stay.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/publishing",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = SavePublishWordsRequest,
    responses((status = 200, body = PublishKit), (status = 404, body = ErrorBody))
)]
pub(super) async fn save_publish_words(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<SavePublishWordsRequest>,
) -> Result<Json<PublishKit>, ApiError> {
    let words = PublishKit {
        intro: req.intro,
        tags: req.tags,
        ..PublishKit::default()
    }
    .tidied();
    let kit: Option<Stored<PublishKit>> = sqlx::query_scalar(
        r#"
        UPDATE videos
        SET publish_kit_json = COALESCE(publish_kit_json, $3)
                || jsonb_build_object('intro', $4::TEXT, 'tags', $5::JSONB),
            updated_at = NOW()
        WHERE id = $1 AND organization_id = $2
        RETURNING publish_kit_json
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .bind(json!(PublishKit::default()))
    .bind(&words.intro)
    .bind(json!(words.tags))
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    match kit {
        Some(kit) => Ok(Json(kit.0)),
        None => Err(MotiveboxError::NotFound(format!("video {video_id} not found")).into()),
    }
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct JudgeFindingRequest {
    /// The key of the finding.
    pub key: String,
    /// The creator looked at it and says it is fine.
    pub accepted: bool,
}

/// Accepts a finding of the check before publishing, or takes that back.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/findings",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = JudgeFindingRequest,
    responses((status = 200, body = Readiness), (status = 404, body = ErrorBody))
)]
pub(super) async fn judge_finding(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<JudgeFindingRequest>,
) -> Result<Json<Readiness>, ApiError> {
    let org = current_org()?;
    let known = readiness_of(&state.pool, org, video_id)
        .await?
        .findings
        .iter()
        .any(|f| f.key == req.key);
    if !known {
        return Err(MotiveboxError::NotFound("this finding is gone".to_string()).into());
    }
    sqlx::query(
        r#"
        UPDATE videos
        SET accepted_findings = CASE
            WHEN $4 AND CARDINALITY(accepted_findings) < $5
                THEN ARRAY_APPEND(ARRAY_REMOVE(accepted_findings, $3), $3)
            ELSE ARRAY_REMOVE(accepted_findings, $3)
        END
        WHERE id = $1 AND organization_id = $2
        "#,
    )
    .bind(video_id)
    .bind(org)
    .bind(&req.key)
    .bind(req.accepted)
    .bind(MAX_ACCEPTED)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(readiness_of(&state.pool, org, video_id).await?))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct MakeShortRequest {
    pub first_scene_id: String,
    pub last_scene_id: String,
    pub title: String,
    /// The line on the screen in the first seconds.
    pub hook: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct MakeShortResponse {
    pub video: VideoResponse,
    pub job: JobRecord,
}

/// Makes an upright episode from some scenes of this one, with their part of the narration.
#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/shorts",
    params(("video_id" = Uuid, Path, description = "The longer episode")),
    request_body = MakeShortRequest,
    responses(
        (status = 202, body = MakeShortResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn make_short(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<MakeShortRequest>,
) -> Result<(StatusCode, Json<MakeShortResponse>), ApiError> {
    let org = current_org()?;
    let refuse = |why: &str| ApiError::from(MotiveboxError::Validation(why.to_string()));
    let source = load_context(&state.pool, org, video_id).await?;
    if source.short_of.is_some() {
        return Err(refuse("make Shorts from the full episode"));
    }
    let title = req.title.trim();
    if title.is_empty() || title.chars().count() > MAX_TITLE_CHARS {
        return Err(refuse("give the Short a title of at most 160 characters"));
    }
    if req.hook.chars().count() > shorts::MAX_HOOK_CHARS {
        return Err(refuse("keep the opening line under 70 characters"));
    }
    let version = latest_version(&state.pool, org, video_id).await?;
    let voice = version.as_ref().and_then(|v| v.voice_asset_id);
    let doc: Option<SceneDocumentV1> = version
        .and_then(|v| v.scene_dsl_json)
        .and_then(|doc| serde_json::from_value(doc).ok());
    let doc = doc.ok_or_else(|| refuse("plan the scenes first"))?;
    if voice != Some(doc.audio.narration_asset_id) {
        return Err(refuse("plan the scenes again, the narration has changed"));
    }
    let part = shorts::part(&doc, &req.first_scene_id, &req.last_scene_id)
        .ok_or_else(|| refuse("choose scenes that take 12 to 90 seconds together"))?;
    let seconds = part
        .iter()
        .map(|s| s.duration_ms)
        .sum::<u32>()
        .div_ceil(1000);

    let plan = Plan::load(&state.config(), &state.pool, org).await?;
    check_limit(&state, &plan, Resource::File).await?;
    let video: VideoResponse = sqlx::query_as(
        r#"
        INSERT INTO videos (
            id, organization_id, project_id, identity_version_id, title, topic_brief, aspect_ratio,
            target_duration_sec, language, direction, short_of, ai_levels, cast_json, look_json
        )
        SELECT $1, organization_id, project_id, identity_version_id, $3, topic_brief, $4, $5, $6,
               direction, id, ai_levels, cast_json, look_json
        FROM videos WHERE id = $2
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(video_id)
    .bind(title)
    .bind(AspectRatio::Vertical9x16.as_str())
    .bind(seconds as i32)
    .bind(&source.language)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let queued = state
        .jobs
        .enqueue(EnqueueJobRequest {
            organization_id: org,
            video_id: Some(video.id),
            stage: JobStage::Short,
            priority: 0,
            idempotency_key: format!("{}:short", video.id),
            quote: plan.free(),
            payload_json: json!(ShortOrder {
                source_id: video_id,
                first_scene_id: req.first_scene_id,
                last_scene_id: req.last_scene_id,
                hook: req.hook.trim().to_string(),
            }),
            max_attempts: 5,
        })
        .await;
    match queued {
        Ok(job) => Ok((StatusCode::ACCEPTED, Json(MakeShortResponse { video, job }))),
        Err(err) => {
            sqlx::query("DELETE FROM videos WHERE id = $1")
                .bind(video.id)
                .execute(&state.pool)
                .await
                .map_err(db_err)?;
            Err(err.into())
        }
    }
}
