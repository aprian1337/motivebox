//! Studio endpoints for working on one episode: read everything the pipeline produced, and save
//! the creator's edits back.

use std::collections::BTreeMap;
use std::collections::HashMap;

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use motivebox_core::director::Direction;
use motivebox_core::domain::{AssetKind, WordCue};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::footage::{FootageCredit, FootageSource};
use motivebox_core::levels::{Level, Work};
use motivebox_core::scene_dsl::{SceneDocumentV1, StyleTokens};
use motivebox_core::scene_planner::CHARACTER_EXPRESSIONS;
use motivebox_core::story::{Cast, has_speakers};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection, PgPool};
use utoipa::ToSchema;
use uuid::Uuid;

use super::billing::sample_of;
use super::billing::{Resource, check_limit};
use super::footage::credits_of;
use super::identity::CharacterResponse;
use super::youtube::YoutubeUpload;
use super::{VideoResponse, db_err};
use crate::billing::Plan;
use crate::bundled_assets::RAKA_SPRITES;
use crate::learning;
use crate::productions::{
    asset_duration_ms, cast_of, channel_cast, delete_videos, ensure_latest_version, latest_version,
    narration_matches, remove_files, save_document, sprite_map, validate_document,
};
use crate::providers::built_in::BUILT_IN_VOICE;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MAX_SPRITE_BYTES: usize = 8 * 1024 * 1024;
const MAX_SCRIPT_CHARS: usize = 20_000;

#[derive(Debug, Serialize, ToSchema)]
pub struct ProductionResponse {
    pub video: VideoResponse,
    pub research: Option<serde_json::Value>,
    pub hook_options: Vec<String>,
    pub script_text: Option<String>,
    /// The cast of the newest story of the project, which the next one goes on with.
    pub channel_cast: Option<Cast>,
    /// In which direction AI wrote the script. Absent when somebody else wrote it.
    pub script_direction: Option<Direction>,
    pub narration: Option<NarrationResponse>,
    pub scene_document: Option<SceneDocumentV1>,
    /// Send this back when saving, so an edit never overwrites a newer one.
    pub scene_revision: i32,
    /// Short-lived playable URL for every asset the scenes and the project cast reference.
    pub asset_urls: BTreeMap<Uuid, String>,
    /// Stock libraries this server can search. Empty when camera footage is not set up.
    pub footage_sources: Vec<FootageSource>,
    /// Where the filmed clips in the scenes came from, by asset.
    pub footage_credits: BTreeMap<Uuid, FootageCredit>,
    /// Whether AI was asked to make the whole video, so that it is steered with words.
    pub by_prompt: bool,
    /// The scene that shows the look, while the others wait for a yes.
    pub sample_scene_id: Option<String>,
    /// The newest job of each stage.
    pub jobs: Vec<StageJobResponse>,
    pub exports: Vec<ExportResponse>,
    /// The newest upload to YouTube.
    pub youtube: Option<YoutubeUpload>,
    pub total_usd_cost: Decimal,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct NarrationResponse {
    pub asset_id: Uuid,
    pub url: String,
    pub duration_ms: u32,
    pub words: Vec<WordCue>,
    /// False once the script was edited after this narration was recorded.
    pub matches_script: bool,
    /// Spoken by the built-in voice, whose license asks to say that the speech is generated.
    pub built_in_voice: bool,
}

async fn has_built_in_voice(pool: &PgPool, org: Uuid, asset_id: Uuid) -> Result<bool, ApiError> {
    sqlx::query_scalar(
        r#"
        SELECT EXISTS (
            SELECT 1 FROM assets
            WHERE id = $1 AND organization_id = $2 AND metadata_json->>'provider' = $3
        )
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .bind(BUILT_IN_VOICE)
    .fetch_one(pool)
    .await
    .map_err(db_err)
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct StageJobResponse {
    pub id: Uuid,
    pub stage: String,
    pub status: String,
    pub progress_pct: i16,
    pub last_error: Option<String>,
    /// Set for jobs that work on a single scene.
    pub scene_id: Option<String>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ExportResponse {
    pub asset_id: Uuid,
    pub url: String,
    pub download_url: String,
    pub resolution: String,
    pub duration_ms: i32,
    pub render_duration_ms: i32,
    pub bytes: i64,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateVideoRequest {
    pub title: Option<String>,
    pub topic_brief: Option<String>,
    pub target_duration_sec: Option<i32>,
    /// How to direct the scenes the next time they are planned. Null lets the planner choose.
    #[serde(default, deserialize_with = "present")]
    #[schema(value_type = Option<Direction>)]
    pub direction: Option<Option<Direction>>,
    /// How clever the model for a kind of work is from now on. What is left out stays, and the usual
    /// level counts as no choice.
    pub ai_levels: Option<HashMap<Work, Level>>,
    /// The look of this episode alone, for the scenes that are planned from now on.
    pub look: Option<StyleTokens>,
}

/// Tells a null apart from a field that was left out.
fn present<'de, D: serde::Deserializer<'de>>(
    value: D,
) -> Result<Option<Option<Direction>>, D::Error> {
    Option::deserialize(value).map(Some)
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SaveScriptRequest {
    pub script_text: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SaveSceneDocumentRequest {
    pub base_revision: i32,
    pub scene_document: SceneDocumentV1,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SaveSceneDocumentResponse {
    pub scene_revision: i32,
}

/// An episode in a list, with enough of its document to draw a cover.
#[derive(Debug, Serialize, ToSchema, FromRow)]
pub struct EpisodeSummary {
    #[serde(flatten)]
    #[sqlx(flatten)]
    pub video: VideoResponse,
    /// The scene document cut down to its first scene, without captions.
    #[schema(value_type = Option<SceneDocumentV1>)]
    #[sqlx(default)]
    pub cover_document: Option<serde_json::Value>,
    /// Its scenes are planned, and nothing in them is made yet.
    pub is_draft: bool,
}

/// The episodes of a project.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/videos",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = [EpisodeSummary]))
)]
pub(super) async fn list_videos(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<EpisodeSummary>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT v.*, (
            SELECT jsonb_set(
                jsonb_set(d.doc, '{scenes}', jsonb_build_array(d.doc->'scenes'->0)),
                '{captions,words}', '[]'
            )
            FROM (
                SELECT scene_dsl_json AS doc
                FROM video_versions
                WHERE video_id = v.id AND organization_id = v.organization_id
                ORDER BY version_num DESC
                LIMIT 1
            ) d
            WHERE jsonb_typeof(d.doc->'scenes'->0) = 'object'
        ) AS cover_document, COALESCE((
            SELECT bool_or(s->>'shown_as' IS NOT NULL AND s->>'character_layer' IS NULL)
                AND bool_and(
                    s->>'custom' IS NULL AND s->>'background_clip' IS NULL
                    AND s->>'background_asset_id' IS NULL
                    AND COALESCE(jsonb_array_length(s->'motion_elements'), 0) = 0
                )
            FROM (
                SELECT scene_dsl_json->'scenes' AS scenes
                FROM video_versions
                WHERE video_id = v.id AND organization_id = v.organization_id
                ORDER BY version_num DESC
                LIMIT 1
            ) d, jsonb_array_elements(d.scenes) s
            WHERE jsonb_typeof(d.scenes) = 'array'
        ), false) AS is_draft
        FROM videos v
        WHERE v.project_id = $1 AND v.organization_id = $2
        ORDER BY v.updated_at DESC
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

/// Changes the title, the brief, the length or the direction of an episode.
#[utoipa::path(
    patch,
    path = "/api/v1/videos/{video_id}",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = UpdateVideoRequest,
    responses(
        (status = 200, body = VideoResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn update_video(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<UpdateVideoRequest>,
) -> Result<Json<VideoResponse>, ApiError> {
    let blank = |v: &Option<String>| v.as_deref().is_some_and(|s| s.trim().is_empty());
    if blank(&req.title) || blank(&req.topic_brief) {
        return Err(
            MotiveboxError::Validation("title and topic cannot be empty".to_string()).into(),
        );
    }
    if let Some(look) = &req.look {
        look.check()
            .map_err(|err| MotiveboxError::Validation(err.to_string()))?;
    }
    let config = state.config();
    let levels: HashMap<Work, Option<Level>> = req
        .ai_levels
        .unwrap_or_default()
        .into_iter()
        .map(|(work, level)| {
            let usual = config.providers.routing.usual_level(work);
            (work, Some(level).filter(|level| *level != usual))
        })
        .collect();
    let row = sqlx::query_as(
        r#"
        UPDATE videos
        SET title = COALESCE($3, title),
            topic_brief = COALESCE($4, topic_brief),
            target_duration_sec = COALESCE($5, target_duration_sec),
            direction = CASE WHEN $6 THEN $7 ELSE direction END,
            ai_levels = jsonb_strip_nulls(ai_levels || $8),
            look_json = COALESCE($9, look_json),
            updated_at = NOW()
        WHERE id = $1 AND organization_id = $2
        RETURNING *
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .bind(req.title.as_deref().map(str::trim))
    .bind(req.topic_brief.as_deref().map(str::trim))
    .bind(req.target_duration_sec.map(|s| s.clamp(10, 600)))
    .bind(req.direction.is_some())
    .bind(req.direction.flatten().map(Direction::as_str))
    .bind(json!(levels))
    .bind(req.look.map(|look| json!(look)))
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;
    Ok(Json(row))
}

/// Deletes an episode with its narration and exports. Costs already paid stay on record.
#[utoipa::path(
    delete,
    path = "/api/v1/videos/{video_id}",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses(
        (status = 204),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn delete_video(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    require_video(&state, video_id).await?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let files = delete_videos(&mut tx, current_org()?, &[video_id]).await?;
    tx.commit().await.map_err(db_err)?;
    remove_files(&state.storage, files).await;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SetPublicationRequest {
    pub published: bool,
    /// Where the episode can be watched.
    pub url: Option<String>,
}

/// Records that an episode went live, or takes that back.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/publication",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = SetPublicationRequest,
    responses(
        (status = 200, body = VideoResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn set_publication(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<SetPublicationRequest>,
) -> Result<Json<VideoResponse>, ApiError> {
    let url = req.url.as_deref().map(str::trim).filter(|u| !u.is_empty());
    let is_web = |u: &str| url::Url::parse(u).is_ok_and(|u| matches!(u.scheme(), "https" | "http"));
    if url.is_some_and(|u| !is_web(u)) {
        return Err(MotiveboxError::Validation(
            "paste the full link, starting with https://".to_string(),
        )
        .into());
    }
    let row = sqlx::query_as(
        r#"
        UPDATE videos
        SET published_at = CASE WHEN $3 THEN COALESCE(published_at, NOW()) END,
            published_url = CASE WHEN $3 THEN $4 END,
            updated_at = NOW()
        WHERE id = $1 AND organization_id = $2
        RETURNING *
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .bind(req.published)
    .bind(url)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;
    Ok(Json(row))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SetVideoIdentityRequest {
    pub identity_version_id: Uuid,
}

/// Moves an episode to another identity version of its project and gives its scenes that look.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/identity",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = SetVideoIdentityRequest,
    responses((status = 200, body = VideoResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn set_video_identity(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<SetVideoIdentityRequest>,
) -> Result<Json<VideoResponse>, ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let row: VideoResponse = sqlx::query_as(
        r#"
        UPDATE videos v
        SET identity_version_id = i.id, updated_at = NOW()
        FROM project_identity_versions i
        WHERE v.id = $1 AND v.organization_id = $2 AND i.id = $3 AND i.project_id = v.project_id
        RETURNING v.*
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .bind(req.identity_version_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(|| {
        MotiveboxError::NotFound("this project has no such identity version".to_string())
    })?;
    sqlx::query(
        r#"
        UPDATE video_versions
        SET scene_dsl_json = scene_dsl_json || jsonb_build_object(
                'identity_version_id', i.id::TEXT, 'style_tokens', i.style_bible_json
            ,
                'logo', i.storytelling_bible_json->'episode_defaults'->'logo',
                'footage_look', i.storytelling_bible_json->'episode_defaults'->'footage_look',
                'progress_bar', COALESCE(
                    i.storytelling_bible_json->'episode_defaults'->'progress_bar', 'false'
                )
            ),
            scene_dsl_revision = scene_dsl_revision + 1
        FROM project_identity_versions i
        WHERE video_id = $1 AND video_versions.organization_id = $2 AND i.id = $3
          AND scene_dsl_json IS NOT NULL
          AND video_versions.version_num = (SELECT MAX(version_num) FROM video_versions WHERE video_id = $1)
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .bind(req.identity_version_id)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    tx.commit().await.map_err(db_err)?;
    Ok(Json(row))
}

/// Everything that was made for an episode: sources, script, narration, scenes and exports.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/production",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = ProductionResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_production(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<ProductionResponse>, ApiError> {
    let org = current_org()?;
    let video: VideoResponse =
        sqlx::query_as("SELECT * FROM videos WHERE id = $1 AND organization_id = $2")
            .bind(video_id)
            .bind(org)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?
            .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;
    let version = latest_version(&state.pool, org, video_id).await?;

    let jobs: Vec<StageJobResponse> = sqlx::query_as(
        r#"
        SELECT id, stage, status, progress_pct, last_error, scene_id, updated_at
        FROM (
            SELECT DISTINCT ON (stage, payload_json->>'scene_id')
                id, stage, status, progress_pct, last_error,
                payload_json->>'scene_id' AS scene_id, updated_at, created_at
            FROM jobs
            WHERE video_id = $1 AND organization_id = $2
            ORDER BY stage, payload_json->>'scene_id', created_at DESC
        ) newest
        ORDER BY created_at DESC
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;

    type ExportRow = (Uuid, String, i32, i32, i64, DateTime<Utc>);
    let exports: Vec<ExportRow> = sqlx::query_as(
        r#"
        SELECT r.asset_id, r.resolution, r.duration_ms, r.render_duration_ms, a.bytes, r.created_at
        FROM render_artifacts r JOIN assets a ON a.id = r.asset_id
        WHERE r.video_id = $1 AND r.organization_id = $2
        ORDER BY r.created_at DESC
        LIMIT 20
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let exports = exports
        .into_iter()
        .map(
            |(asset_id, resolution, duration_ms, render_duration_ms, bytes, created_at)| {
                let url = state.storage.signed_media_path(org, asset_id);
                ExportResponse {
                    asset_id,
                    download_url: format!("{url}&download=1"),
                    url,
                    resolution,
                    duration_ms,
                    render_duration_ms,
                    bytes,
                    created_at,
                }
            },
        )
        .collect();

    let total_usd_cost: Decimal = sqlx::query_scalar(
        "SELECT COALESCE(SUM(actual_usd_cost), 0) FROM usage_cost_events WHERE video_id = $1 AND organization_id = $2",
    )
    .bind(video_id)
    .bind(org)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;

    let channel_cast = channel_cast(&state.pool, org, video.project_id).await?;
    let by_prompt = sqlx::query_scalar(
        r#"
        SELECT EXISTS (
            SELECT 1 FROM production_runs
            WHERE video_id = $1 AND organization_id = $2 AND until IN ('look', 'video')
        )
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let mut response = ProductionResponse {
        by_prompt,
        sample_scene_id: None,
        channel_cast,
        video,
        research: None,
        hook_options: vec![],
        script_text: None,
        script_direction: None,
        narration: None,
        scene_document: None,
        scene_revision: 0,
        asset_urls: BTreeMap::new(),
        footage_sources: state.footage().sources(),
        footage_credits: BTreeMap::new(),
        jobs,
        exports,
        youtube: super::youtube::latest_upload(&state, video_id).await?,
        total_usd_cost,
    };
    let mut asset_ids: Vec<Uuid> = Vec::new();

    let cast = cast_of(response.video.cast.as_ref());
    if let Some(version) = version {
        response.research = version.research_json;
        response.hook_options =
            serde_json::from_value(version.hook_options_json).unwrap_or_default();
        let script = version.script_text.unwrap_or_default();
        response.scene_revision = version.scene_dsl_revision;
        if let Some(asset_id) = version.voice_asset_id {
            response.narration = Some(NarrationResponse {
                asset_id,
                url: state.storage.signed_media_path(org, asset_id),
                duration_ms: asset_duration_ms(&state.pool, org, asset_id)
                    .await?
                    .unwrap_or(0),
                matches_script: narration_matches(
                    &state.pool,
                    org,
                    asset_id,
                    &script,
                    cast.as_ref(),
                )
                .await?,
                built_in_voice: has_built_in_voice(&state.pool, org, asset_id).await?,
                words: version
                    .word_timestamps_json
                    .and_then(|v| serde_json::from_value(v).ok())
                    .unwrap_or_default(),
            });
            asset_ids.push(asset_id);
        }
        response.script_direction = version.direction.as_deref().and_then(Direction::parse);
        response.script_text = (!script.trim().is_empty()).then_some(script);
        if let Some(doc) = version.scene_dsl_json {
            let doc: SceneDocumentV1 = serde_json::from_value(doc).map_err(|err| {
                MotiveboxError::Internal(format!("stored scene document is unreadable: {err}"))
            })?;
            asset_ids.extend(doc.referenced_assets().into_iter().map(|(_, id)| id));
            response.sample_scene_id = sample_of(&state, org, video_id, &doc).await?;
            response.footage_credits = credits_of(&state.pool, org, &doc).await?;
            response.scene_document = Some(doc);
        }
    }

    // Every expression of the cast, so switching one in the inspector previews immediately.
    let cast: Vec<serde_json::Value> = sqlx::query_scalar(
        "SELECT approved_sprite_ids_json FROM characters WHERE project_id = $1 AND organization_id = $2",
    )
    .bind(response.video.project_id)
    .bind(org)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    for sprites in &cast {
        asset_ids.extend(sprite_map(sprites).into_values());
    }
    response.asset_urls = asset_ids
        .into_iter()
        .map(|id| (id, state.storage.signed_media_path(org, id)))
        .collect();

    Ok(Json(response))
}

/// Replaces the script. The narration has to be recorded again afterwards.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/script",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = SaveScriptRequest,
    responses(
        (status = 204),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn save_script(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<SaveScriptRequest>,
) -> Result<StatusCode, ApiError> {
    if req.script_text.chars().count() > MAX_SCRIPT_CHARS {
        return Err(MotiveboxError::Validation(format!(
            "script is longer than {MAX_SCRIPT_CHARS} characters"
        ))
        .into());
    }
    require_video(&state, video_id).await?;
    let version_id = ensure_latest_version(&state.pool, current_org()?, video_id).await?;
    let before = latest_version(&state.pool, current_org()?, video_id)
        .await?
        .and_then(|v| v.script_text)
        .filter(|text| !text.trim().is_empty());
    if let Some(before) = before.filter(|text| *text != req.script_text) {
        learning::record(
            &state.pool,
            current_org()?,
            video_id,
            "script",
            &json!(before),
            &json!(req.script_text),
        )
        .await?;
    }
    cast_new_speakers(&state.pool, current_org()?, video_id, &req.script_text).await?;
    sqlx::query("UPDATE video_versions SET script_text = $2 WHERE id = $1")
        .bind(version_id)
        .bind(&req.script_text)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

/// Gives everybody who speaks in the script and has no voice yet one of their own.
async fn cast_new_speakers(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    script: &str,
) -> Result<(), ApiError> {
    if !has_speakers(script) {
        return Ok(());
    }
    let stored: Option<serde_json::Value> =
        sqlx::query_scalar("SELECT cast_json FROM videos WHERE id = $1 AND organization_id = $2")
            .bind(video_id)
            .bind(org)
            .fetch_one(pool)
            .await
            .map_err(db_err)?;
    let known = cast_of(stored.as_ref());
    let cast = known.clone().unwrap_or_default().with_speakers_of(script);
    if known.as_ref() != Some(&cast) {
        store_cast(pool, org, video_id, &cast).await?;
    }
    Ok(())
}

async fn store_cast(pool: &PgPool, org: Uuid, video_id: Uuid, cast: &Cast) -> Result<(), ApiError> {
    sqlx::query(
        "UPDATE videos SET cast_json = $3, updated_at = NOW() WHERE id = $1 AND organization_id = $2",
    )
    .bind(video_id)
    .bind(org)
    .bind(json!(cast))
    .execute(pool)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// Changes who speaks in a story and how they sound. In the script, a line such as
/// `@Kiki: Who is there?` is spoken by Kiki, a line that starts with `> ` is something that happens
/// without words, and all others belong to the narrator. Another voice needs another recording.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/cast",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = Cast,
    responses(
        (status = 200, body = Cast),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn save_cast(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(cast): Json<Cast>,
) -> Result<Json<Cast>, ApiError> {
    cast.check().map_err(MotiveboxError::Validation)?;
    require_video(&state, video_id).await?;
    let cast = cast.mended();
    store_cast(&state.pool, current_org()?, video_id, &cast).await?;
    Ok(Json(cast))
}

/// Saves edited scenes. Refused when somebody saved a newer edition first.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/scene-document",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = SaveSceneDocumentRequest,
    responses(
        (status = 200, body = SaveSceneDocumentResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn save_scene_document(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<SaveSceneDocumentRequest>,
) -> Result<Json<SaveSceneDocumentResponse>, ApiError> {
    if req.scene_document.video_id != video_id {
        return Err(MotiveboxError::Validation(
            "scene document belongs to another video".to_string(),
        )
        .into());
    }
    require_video(&state, video_id).await?;
    // Scene lengths may drift from the narration while editing; export checks that strictly.
    validate_document(&state.pool, current_org()?, &req.scene_document, None).await?;
    let version_id = ensure_latest_version(&state.pool, current_org()?, video_id).await?;
    let before: Option<SceneDocumentV1> = latest_version(&state.pool, current_org()?, video_id)
        .await?
        .and_then(|v| v.scene_dsl_json)
        .and_then(|doc| serde_json::from_value(doc).ok());
    let scene_revision = save_document(
        &state.pool,
        version_id,
        req.base_revision,
        &req.scene_document,
    )
    .await?;
    if let Some(before) = before {
        learning::record_scene_edits(
            &state.pool,
            current_org()?,
            video_id,
            &before,
            &req.scene_document,
        )
        .await?;
    }
    Ok(Json(SaveSceneDocumentResponse { scene_revision }))
}

/// Uploads your own drawing for one expression.
#[utoipa::path(
    put,
    path = "/api/v1/projects/{project_id}/characters/{character_id}/sprites/{expression}",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("character_id" = Uuid, Path, description = "Character UUID"),
        ("expression" = String, Path, description = "neutral, curious, explaining or surprised")
    ),
    request_body(content = Vec<u8>, content_type = "application/octet-stream", description = "PNG or WebP image"),
    responses(
        (status = 200, body = CharacterResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn upload_sprite(
    State(state): State<AppState>,
    Path((project_id, character_id, expression)): Path<(Uuid, Uuid, String)>,
    body: Bytes,
) -> Result<Json<CharacterResponse>, ApiError> {
    if !CHARACTER_EXPRESSIONS.contains(&expression.as_str()) {
        return Err(MotiveboxError::Validation(format!(
            "unknown expression '{expression}'; use one of {}",
            CHARACTER_EXPRESSIONS.join(", ")
        ))
        .into());
    }
    if body.len() > MAX_SPRITE_BYTES {
        return Err(MotiveboxError::Validation("image is larger than 8 MB".to_string()).into());
    }
    // The type comes from the bytes. SVG uploads are refused: served back, they could run scripts.
    let (mime_type, extension) = sniff_image(&body)
        .ok_or_else(|| MotiveboxError::Validation("upload a PNG or WebP image".to_string()))?;

    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM characters WHERE id = $1 AND project_id = $2 AND organization_id = $3)",
    )
    .bind(character_id)
    .bind(project_id)
    .bind(current_org()?)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    if !exists {
        return Err(MotiveboxError::NotFound(format!("character {character_id} not found")).into());
    }
    let plan = Plan::load(&state.config(), &state.pool, current_org()?).await?;
    check_limit(&state, &plan, Resource::File).await?;

    let asset_id = Uuid::now_v7();
    let org = current_org()?;
    let key = format!("{org}/sprites/{asset_id}.{extension}");
    let stored = state.storage.put_bytes(&key, body.to_vec()).await?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        "#,
    )
    .bind(asset_id)
    .bind(current_org()?)
    .bind(project_id)
    .bind(AssetKind::Sprite.as_str())
    .bind(&stored.storage_key)
    .bind(mime_type)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "expression": expression }))
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let character: CharacterResponse = sqlx::query_as(
        r#"
        UPDATE characters
        SET approved_sprite_ids_json =
                CASE WHEN jsonb_typeof(approved_sprite_ids_json) = 'object'
                     THEN approved_sprite_ids_json ELSE '{}'::jsonb END
                || jsonb_build_object($2::text, $3::text),
            version_num = version_num + 1,
            updated_at = NOW()
        WHERE id = $1
        RETURNING *
        "#,
    )
    .bind(character_id)
    .bind(&expression)
    .bind(asset_id.to_string())
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    tx.commit().await.map_err(db_err)?;
    Ok(Json(character.with_sprite_urls(&state.storage)))
}

fn sniff_image(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(("image/png", "png"))
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some(("image/webp", "webp"))
    } else {
        None
    }
}

pub(super) async fn require_video(state: &AppState, video_id: Uuid) -> Result<(), ApiError> {
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM videos WHERE id = $1 AND organization_id = $2)",
    )
    .bind(video_id)
    .bind(current_org()?)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    if exists {
        Ok(())
    } else {
        Err(MotiveboxError::NotFound(format!("video {video_id} not found")).into())
    }
}

/// A new project starts ready to use: identity v1 and the bundled host, both editable later.
pub(super) async fn seed_project(
    conn: &mut PgConnection,
    project_id: Uuid,
    language: &str,
    style: StyleTokens,
) -> Result<(), ApiError> {
    let tone = "Conversational, like explaining to a friend. Hook in the first 2.5 seconds. \
                No clickbait. Every number needs a source.";
    sqlx::query(
        r#"
        INSERT INTO project_identity_versions (
            id, organization_id, project_id, version_num,
            style_bible_json, voice_bible_json, storytelling_bible_json
        )
        VALUES ($1, $2, $3, 1, $4, $5, $6)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(project_id)
    .bind(json!(style))
    .bind(json!({ "pronunciation_rules": [] }))
    .bind(json!({ "language": language, "tone_rules": tone }))
    .execute(&mut *conn)
    .await
    .map_err(db_err)?;

    let sprite_ids: Vec<Uuid> = RAKA_SPRITES.iter().map(|(_, id)| *id).collect();
    let registered: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM assets WHERE id = ANY($1)")
        .bind(&sprite_ids)
        .fetch_one(&mut *conn)
        .await
        .map_err(db_err)?;
    if registered as usize != sprite_ids.len() {
        return Ok(());
    }
    let sprites: BTreeMap<&str, Uuid> = RAKA_SPRITES.into_iter().collect();
    sqlx::query(
        r#"
        INSERT INTO characters (id, organization_id, project_id, name, role, traits_json, approved_sprite_ids_json)
        VALUES ($1, $2, $3, 'Raka', 'host', $4, $5)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(project_id)
    .bind(json!({ "description": "Mid-20s host. Blue overshirt over a charcoal tee, round dark glasses, flat 2D linework." }))
    .bind(json!(sprites))
    .execute(&mut *conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::sniff_image;

    #[test]
    fn sprite_type_comes_from_bytes_and_svg_is_refused() {
        assert_eq!(
            sniff_image(b"\x89PNG\r\n\x1a\nrest").map(|t| t.0),
            Some("image/png")
        );
        assert_eq!(
            sniff_image(b"RIFF\0\0\0\0WEBPVP8 ").map(|t| t.0),
            Some("image/webp")
        );
        assert_eq!(sniff_image(b"<svg onload='x()'/>"), None);
        assert_eq!(sniff_image(b"RIFF"), None);
    }
}
