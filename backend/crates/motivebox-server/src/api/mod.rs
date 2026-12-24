mod production;

use std::collections::BTreeMap;
use std::convert::Infallible;
use std::time::Duration;

use axum::Json;
use axum::body::{Body, Bytes};
use axum::extract::{DefaultBodyLimit, Path, Query, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::Response;
use axum::response::sse::{Event, KeepAlive, Sse};
use chrono::{DateTime, Utc};
use futures_util::stream::Stream;
use motivebox_core::co_editor::{
    CoEditorProposeRequest, CoEditorProposeResponse, DeferredMediaAction, DeferredMediaKind,
    IdentityLocks, JsonPatchOp, JsonPatchOperationKind,
};
use motivebox_core::credits::{
    CreditLineItem, VideoCreditEstimate, VideoEstimateInput, VoiceQualityTier,
    estimate_video_credits,
};
use motivebox_core::domain::{
    AspectRatio, AssetKind, BillingMode, CapabilityKind, JobStage, LOCAL_ORGANIZATION_ID, WordCue,
};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::scene_dsl::{
    AudioSpec, CameraMotion, CanvasSpec, CaptionPosition, CaptionStyle, CaptionTrack,
    CharacterLayer, CharacterPosition, MotionElement, MotionElementKind, MotionEnterKind,
    MotionLoopKind, SceneDocumentV1, SceneOverlay, SceneSpec, SceneTemplate, StyleTokens,
    TransitionKind, VisualStylePreset,
};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use tokio_stream::StreamExt;
use tokio_stream::wrappers::BroadcastStream;
use tracing::{error, warn};
use utoipa::{OpenApi, ToSchema};
use utoipa_axum::router::{OpenApiRouter, UtoipaMethodRouterExt};
use utoipa_axum::routes;
use uuid::Uuid;

use crate::co_editor_service;
use crate::jobs::{EnqueueJobRequest, JobProgressEvent, JobRecord, RenderCompletionParams};
use crate::productions::default_style_tokens;
use crate::productions::sprite_map;
use crate::storage::MediaStorage;
use crate::{ApiError, AppState};

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Motivebox Studio API",
        version = "0.1.0",
        description = "Phase 0 Rust + Axum control plane for Motivebox Studio."
    ),
    components(schemas(
        HealthResponse,
        AspectRatio,
        JobStage,
        CreateProjectRequest,
        ProjectResponse,
        CreateIdentityVersionRequest,
        IdentityVersionResponse,
        CreateCharacterRequest,
        CharacterResponse,
        CreateVideoRequest,
        VideoResponse,
        EnqueueStageRequest,
        CostSummaryResponse,
        ProviderCostRow,
        JobRecord,
        JobProgressEvent,
        VideoEstimateInput,
        VideoCreditEstimate,
        CreditLineItem,
        VoiceQualityTier,
        CoEditorProposeRequest,
        CoEditorProposeResponse,
        JsonPatchOp,
        JsonPatchOperationKind,
        DeferredMediaAction,
        DeferredMediaKind,
        IdentityLocks,
        SceneDocumentV1,
        CanvasSpec,
        VisualStylePreset,
        StyleTokens,
        AudioSpec,
        CaptionStyle,
        CaptionPosition,
        CaptionTrack,
        WordCue,
        SceneTemplate,
        MotionElementKind,
        MotionEnterKind,
        MotionLoopKind,
        MotionElement,
        CharacterPosition,
        CharacterLayer,
        SceneOverlay,
        CameraMotion,
        TransitionKind,
        SceneSpec,
        ErrorBody,
        production::ProductionResponse,
        production::SaveSceneDocumentRequest
    ))
)]
pub struct ApiDoc;

pub fn api_router() -> OpenApiRouter<AppState> {
    OpenApiRouter::with_openapi(ApiDoc::openapi())
        .routes(routes!(health))
        .routes(routes!(create_project, list_projects))
        .routes(routes!(create_identity_version))
        .routes(routes!(get_latest_identity_version))
        .routes(routes!(create_character, list_characters))
        .routes(routes!(create_video))
        .routes(routes!(get_video, production::update_video))
        .routes(routes!(production::list_videos))
        .routes(routes!(production::get_production))
        .routes(routes!(production::save_script))
        .routes(routes!(production::save_scene_document))
        .routes(routes!(production::upload_sprite).layer(DefaultBodyLimit::max(9 * 1024 * 1024)))
        .routes(routes!(estimate_video_cost))
        .routes(routes!(enqueue_video_stage))
        .routes(routes!(propose_co_editor_edit))
        .routes(routes!(get_job))
        .routes(routes!(cancel_job))
        .routes(routes!(stream_job_events))
        .routes(routes!(get_cost_summary))
}

pub fn internal_router() -> axum::Router<AppState> {
    axum::Router::new()
        .route(
            "/internal/media/{asset_id}",
            // Axum caps bodies at 2 MB unless told otherwise, which rejected finished exports.
            axum::routing::get(get_signed_media)
                .put(put_signed_media)
                .layer(DefaultBodyLimit::disable()),
        )
        .route(
            "/internal/callbacks/render",
            axum::routing::post(render_callback),
        )
        .route(
            "/internal/callbacks/render/progress",
            axum::routing::post(render_progress),
        )
}

#[derive(Debug, Serialize, ToSchema)]
pub struct HealthResponse {
    pub status: String,
    pub mode: String,
    pub configured_providers: Vec<String>,
}

#[utoipa::path(
    get,
    path = "/health",
    responses((status = 200, body = HealthResponse))
)]
async fn health(State(state): State<AppState>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok".to_string(),
        mode: if state.config.mode.is_local() {
            "local".to_string()
        } else {
            "cloud".to_string()
        },
        configured_providers: state.providers.configured_provider_ids(),
    })
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateProjectRequest {
    pub name: String,
    pub language: Option<String>,
    pub default_aspect_ratio: Option<AspectRatio>,
    /// The look of the first identity version. Omitted, it is the default one.
    pub style: Option<StyleTokens>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ProjectResponse {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub name: String,
    pub language: String,
    pub default_aspect_ratio: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[utoipa::path(
    post,
    path = "/api/v1/projects",
    request_body = CreateProjectRequest,
    responses((status = 201, body = ProjectResponse), (status = 400, body = ErrorBody))
)]
async fn create_project(
    State(state): State<AppState>,
    Json(req): Json<CreateProjectRequest>,
) -> Result<(StatusCode, Json<ProjectResponse>), ApiError> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(MotiveboxError::Validation("project name cannot be empty".to_string()).into());
    }
    let language = req.language.unwrap_or_else(|| "id".to_string());
    let aspect = req
        .default_aspect_ratio
        .unwrap_or(AspectRatio::Vertical9x16)
        .as_str();

    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let project = sqlx::query_as::<_, ProjectResponse>(
        r#"
        INSERT INTO projects (id, organization_id, name, language, default_aspect_ratio)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(LOCAL_ORGANIZATION_ID)
    .bind(name)
    .bind(&language)
    .bind(aspect)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    let style = req.style.unwrap_or_else(default_style_tokens);
    production::seed_project(&mut tx, project.id, &language, style).await?;
    tx.commit().await.map_err(db_err)?;

    Ok((StatusCode::CREATED, Json(project)))
}

#[utoipa::path(
    get,
    path = "/api/v1/projects",
    responses((status = 200, body = [ProjectResponse]))
)]
async fn list_projects(
    State(state): State<AppState>,
) -> Result<Json<Vec<ProjectResponse>>, ApiError> {
    let rows = sqlx::query_as::<_, ProjectResponse>(
        "SELECT * FROM projects WHERE organization_id = $1 ORDER BY created_at DESC",
    )
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;

    Ok(Json(rows))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateIdentityVersionRequest {
    pub style_bible_json: serde_json::Value,
    pub voice_bible_json: serde_json::Value,
    pub storytelling_bible_json: serde_json::Value,
    pub content_rules_json: Option<serde_json::Value>,
    pub locks_json: Option<serde_json::Value>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct IdentityVersionResponse {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub project_id: Uuid,
    pub version_num: i32,
    pub style_bible_json: serde_json::Value,
    pub voice_bible_json: serde_json::Value,
    pub storytelling_bible_json: serde_json::Value,
    pub content_rules_json: serde_json::Value,
    pub locks_json: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/identity",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = CreateIdentityVersionRequest,
    responses((status = 201, body = IdentityVersionResponse), (status = 404, body = ErrorBody))
)]
async fn create_identity_version(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<CreateIdentityVersionRequest>,
) -> Result<(StatusCode, Json<IdentityVersionResponse>), ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;

    // Lock the parent project row to verify tenant ownership and serialize version_num allocation.
    let project_exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM projects WHERE id = $1 AND organization_id = $2 FOR UPDATE")
            .bind(project_id)
            .bind(LOCAL_ORGANIZATION_ID)
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
    if project_exists.is_none() {
        return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
    }

    let next_ver: (i32,) = sqlx::query_as(
        "SELECT COALESCE(MAX(version_num), 0) + 1 FROM project_identity_versions WHERE project_id = $1 AND organization_id = $2",
    )
    .bind(project_id)
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;

    let created = sqlx::query_as::<_, IdentityVersionResponse>(
        r#"
        INSERT INTO project_identity_versions (
            id, organization_id, project_id, version_num,
            style_bible_json, voice_bible_json, storytelling_bible_json,
            content_rules_json, locks_json
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(LOCAL_ORGANIZATION_ID)
    .bind(project_id)
    .bind(next_ver.0)
    .bind(&req.style_bible_json)
    .bind(&req.voice_bible_json)
    .bind(&req.storytelling_bible_json)
    .bind(req.content_rules_json.unwrap_or_else(|| json!({})))
    .bind(req.locks_json.unwrap_or_else(|| json!({})))
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;

    tx.commit().await.map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(created)))
}

#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/identity/latest",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = IdentityVersionResponse), (status = 404, body = ErrorBody))
)]
async fn get_latest_identity_version(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<IdentityVersionResponse>, ApiError> {
    let row = sqlx::query_as::<_, IdentityVersionResponse>(
        r#"
        SELECT * FROM project_identity_versions
        WHERE project_id = $1 AND organization_id = $2
        ORDER BY version_num DESC
        LIMIT 1
        "#,
    )
    .bind(project_id)
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| {
        MotiveboxError::NotFound(format!("identity for project {project_id} not found"))
    })?;

    Ok(Json(row))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateCharacterRequest {
    pub name: String,
    pub role: Option<String>,
    pub traits_json: serde_json::Value,
    pub turnaround_asset_id: Option<Uuid>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct CharacterResponse {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub project_id: Uuid,
    pub name: String,
    pub role: String,
    pub traits_json: serde_json::Value,
    pub turnaround_asset_id: Option<Uuid>,
    pub approved_sprite_ids_json: serde_json::Value,
    /// Short-lived image URL for each expression that has a sprite.
    #[sqlx(skip)]
    pub sprite_urls: BTreeMap<String, String>,
    pub version_num: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/characters",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = CreateCharacterRequest,
    responses(
        (status = 201, body = CharacterResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn create_character(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<CreateCharacterRequest>,
) -> Result<(StatusCode, Json<CharacterResponse>), ApiError> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(
            MotiveboxError::Validation("character name cannot be empty".to_string()).into(),
        );
    }

    let project_exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM projects WHERE id = $1 AND organization_id = $2")
            .bind(project_id)
            .bind(LOCAL_ORGANIZATION_ID)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if project_exists.is_none() {
        return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
    }

    if let Some(asset_id) = req.turnaround_asset_id {
        let asset_exists: Option<(Uuid,)> =
            sqlx::query_as("SELECT id FROM assets WHERE id = $1 AND organization_id = $2")
                .bind(asset_id)
                .bind(LOCAL_ORGANIZATION_ID)
                .fetch_optional(&state.pool)
                .await
                .map_err(db_err)?;
        if asset_exists.is_none() {
            return Err(MotiveboxError::NotFound(format!("asset {asset_id} not found")).into());
        }
    }

    let row = sqlx::query_as::<_, CharacterResponse>(
        r#"
        INSERT INTO characters (
            id, organization_id, project_id, name, role, traits_json, turnaround_asset_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(LOCAL_ORGANIZATION_ID)
    .bind(project_id)
    .bind(name)
    .bind(req.role.unwrap_or_else(|| "main".to_string()))
    .bind(&req.traits_json)
    .bind(req.turnaround_asset_id)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;

    Ok((
        StatusCode::CREATED,
        Json(row.with_sprite_urls(&state.storage)),
    ))
}

impl CharacterResponse {
    fn with_sprite_urls(mut self, storage: &MediaStorage) -> Self {
        self.sprite_urls = sprite_map(&self.approved_sprite_ids_json)
            .into_iter()
            .map(|(name, id)| (name, storage.signed_media_path(self.organization_id, id)))
            .collect();
        self
    }
}

#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/characters",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = [CharacterResponse]))
)]
async fn list_characters(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<CharacterResponse>>, ApiError> {
    let rows = sqlx::query_as::<_, CharacterResponse>(
        "SELECT * FROM characters WHERE project_id = $1 AND organization_id = $2 ORDER BY created_at ASC",
    )
    .bind(project_id)
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;

    let rows = rows
        .into_iter()
        .map(|row| row.with_sprite_urls(&state.storage))
        .collect();
    Ok(Json(rows))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateVideoRequest {
    pub project_id: Uuid,
    pub identity_version_id: Uuid,
    pub title: String,
    pub topic_brief: String,
    pub aspect_ratio: Option<AspectRatio>,
    pub target_duration_sec: Option<i32>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct VideoResponse {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub project_id: Uuid,
    pub identity_version_id: Uuid,
    pub title: String,
    pub topic_brief: String,
    pub aspect_ratio: String,
    pub target_duration_sec: i32,
    pub current_stage: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[utoipa::path(
    post,
    path = "/api/v1/videos",
    request_body = CreateVideoRequest,
    responses(
        (status = 201, body = VideoResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn create_video(
    State(state): State<AppState>,
    Json(req): Json<CreateVideoRequest>,
) -> Result<(StatusCode, Json<VideoResponse>), ApiError> {
    if req.title.trim().is_empty() || req.topic_brief.trim().is_empty() {
        return Err(
            MotiveboxError::Validation("title and topic_brief are required".to_string()).into(),
        );
    }

    // Verify identity_version belongs to the requested project and caller organization.
    let valid_identity: Option<(Uuid,)> = sqlx::query_as(
        "SELECT id FROM project_identity_versions WHERE id = $1 AND project_id = $2 AND organization_id = $3",
    )
    .bind(req.identity_version_id)
    .bind(req.project_id)
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    if valid_identity.is_none() {
        return Err(MotiveboxError::NotFound(format!(
            "identity version {} not found for project {}",
            req.identity_version_id, req.project_id
        ))
        .into());
    }

    let duration = req.target_duration_sec.unwrap_or(60).clamp(10, 600);
    let aspect = req
        .aspect_ratio
        .unwrap_or(AspectRatio::Vertical9x16)
        .as_str();

    let row = sqlx::query_as::<_, VideoResponse>(
        r#"
        INSERT INTO videos (
            id, organization_id, project_id, identity_version_id,
            title, topic_brief, aspect_ratio, target_duration_sec
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(LOCAL_ORGANIZATION_ID)
    .bind(req.project_id)
    .bind(req.identity_version_id)
    .bind(req.title.trim())
    .bind(req.topic_brief.trim())
    .bind(aspect)
    .bind(duration)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;

    Ok((StatusCode::CREATED, Json(row)))
}

#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = VideoResponse), (status = 404, body = ErrorBody))
)]
async fn get_video(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<VideoResponse>, ApiError> {
    let row = sqlx::query_as::<_, VideoResponse>(
        "SELECT * FROM videos WHERE id = $1 AND organization_id = $2",
    )
    .bind(video_id)
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;

    Ok(Json(row))
}

#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/estimate",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = VideoEstimateInput,
    responses((status = 200, body = VideoCreditEstimate), (status = 404, body = ErrorBody))
)]
async fn estimate_video_cost(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(input): Json<VideoEstimateInput>,
) -> Result<Json<VideoCreditEstimate>, ApiError> {
    let exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM videos WHERE id = $1 AND organization_id = $2")
            .bind(video_id)
            .bind(LOCAL_ORGANIZATION_ID)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if exists.is_none() {
        return Err(MotiveboxError::NotFound(format!("video {video_id} not found")).into());
    }

    Ok(Json(estimate_video_credits(&input)))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct EnqueueStageRequest {
    pub idempotency_key: Option<String>,
    pub payload_json: Option<serde_json::Value>,
    pub priority: Option<i16>,
}

#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/stages/{stage}",
    params(
        ("video_id" = Uuid, Path, description = "Video UUID"),
        ("stage" = JobStage, Path, description = "Pipeline stage to enqueue")
    ),
    request_body = EnqueueStageRequest,
    responses(
        (status = 202, body = JobRecord),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn enqueue_video_stage(
    State(state): State<AppState>,
    Path((video_id, stage)): Path<(Uuid, JobStage)>,
    Json(req): Json<EnqueueStageRequest>,
) -> Result<(StatusCode, Json<JobRecord>), ApiError> {
    let exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM videos WHERE id = $1 AND organization_id = $2")
            .bind(video_id)
            .bind(LOCAL_ORGANIZATION_ID)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if exists.is_none() {
        return Err(MotiveboxError::NotFound(format!("video {video_id} not found")).into());
    }

    let key = req
        .idempotency_key
        .unwrap_or_else(|| format!("{}:{}:{}", video_id, stage.as_str(), Uuid::now_v7()));
    let job = state
        .jobs
        .enqueue(EnqueueJobRequest {
            organization_id: LOCAL_ORGANIZATION_ID,
            video_id: Some(video_id),
            stage,
            priority: req.priority.unwrap_or(0),
            idempotency_key: key,
            payload_json: req.payload_json.unwrap_or_else(|| json!({})),
            max_attempts: 3,
        })
        .await?;

    Ok((StatusCode::ACCEPTED, Json(job)))
}

#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/co-editor/propose",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = CoEditorProposeRequest,
    responses(
        (status = 200, body = CoEditorProposeResponse),
        (status = 400, body = ErrorBody),
        (status = 502, body = ErrorBody)
    )
)]
async fn propose_co_editor_edit(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<CoEditorProposeRequest>,
) -> Result<Json<CoEditorProposeResponse>, ApiError> {
    let route = &state.config.providers.routing.co_editor;
    let primary = state.providers.text_llm(&route.provider)?;
    let fallback_provider = route
        .fallback_provider
        .as_deref()
        .and_then(|id| state.providers.text_llm(id).ok());
    let fallback = match (&fallback_provider, route.fallback_model.as_deref()) {
        (Some(p), Some(m)) => Some((p.as_ref(), m)),
        _ => None,
    };

    let (response, llm_meta) =
        co_editor_service::propose_edit_with_retry(primary.as_ref(), &route.model, fallback, &req)
            .await?;

    // Record real API usage cost in usage_cost_events (best-effort; video_id attached if persisted).
    let persisted_video_id: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM videos WHERE id = $1 AND organization_id = $2")
            .bind(video_id)
            .bind(LOCAL_ORGANIZATION_ID)
            .fetch_optional(&state.pool)
            .await
            .ok()
            .flatten();

    let billing_mode = if state.config.mode.is_local() {
        BillingMode::Local
    } else {
        BillingMode::Managed
    };

    if let Err(err) = sqlx::query(
        r#"
        INSERT INTO usage_cost_events (
            id, organization_id, video_id, capability, provider, model, billing_mode,
            input_units, output_units, actual_usd_cost
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(LOCAL_ORGANIZATION_ID)
    .bind(persisted_video_id)
    .bind(CapabilityKind::CoEditorPatch.as_str())
    .bind(&llm_meta.provider)
    .bind(&llm_meta.model)
    .bind(billing_mode.as_str())
    .bind(llm_meta.input_tokens as i64)
    .bind(llm_meta.output_tokens as i64)
    .bind(llm_meta.reported_usd_cost)
    .execute(&state.pool)
    .await
    {
        warn!(error = %err, "failed to record co-editor usage_cost_event");
    }

    Ok(Json(response))
}

#[utoipa::path(
    get,
    path = "/api/v1/jobs/{job_id}",
    params(("job_id" = Uuid, Path, description = "Job UUID")),
    responses((status = 200, body = JobRecord), (status = 404, body = ErrorBody))
)]
async fn get_job(
    State(state): State<AppState>,
    Path(job_id): Path<Uuid>,
) -> Result<Json<JobRecord>, ApiError> {
    let job = state.jobs.get_scoped(LOCAL_ORGANIZATION_ID, job_id).await?;
    Ok(Json(job))
}

#[utoipa::path(
    post,
    path = "/api/v1/jobs/{job_id}/cancel",
    params(("job_id" = Uuid, Path, description = "Job UUID")),
    responses((status = 200, body = JobRecord), (status = 404, body = ErrorBody))
)]
async fn cancel_job(
    State(state): State<AppState>,
    Path(job_id): Path<Uuid>,
) -> Result<Json<JobRecord>, ApiError> {
    let job = state
        .jobs
        .request_cancel(LOCAL_ORGANIZATION_ID, job_id)
        .await?;
    Ok(Json(job))
}

#[utoipa::path(
    get,
    path = "/api/v1/events/jobs",
    responses((status = 200, description = "Server-Sent Events stream of tenant-scoped job progress"))
)]
async fn stream_job_events(
    State(state): State<AppState>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let org_id = LOCAL_ORGANIZATION_ID;
    let rx = state.job_events_tx.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(move |msg| match msg {
        Ok(event) if event.organization_id == org_id => serde_json::to_string(&event)
            .ok()
            .map(|data| Ok(Event::default().event("job_progress").data(data))),
        _ => None,
    });

    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ProviderCostRow {
    pub capability: String,
    pub provider: String,
    pub model: String,
    pub billing_mode: String,
    pub event_count: i64,
    pub total_usd_cost: Decimal,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct CostSummaryResponse {
    pub total_usd_cost: Decimal,
    pub breakdown: Vec<ProviderCostRow>,
}

#[utoipa::path(
    get,
    path = "/api/v1/costs",
    responses((status = 200, body = CostSummaryResponse))
)]
async fn get_cost_summary(
    State(state): State<AppState>,
) -> Result<Json<CostSummaryResponse>, ApiError> {
    let breakdown = sqlx::query_as::<_, ProviderCostRow>(
        r#"
        SELECT
            capability,
            provider,
            model,
            billing_mode,
            COUNT(*)::BIGINT AS event_count,
            COALESCE(SUM(actual_usd_cost), 0) AS total_usd_cost
        FROM usage_cost_events
        WHERE organization_id = $1
        GROUP BY capability, provider, model, billing_mode
        ORDER BY total_usd_cost DESC
        "#,
    )
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;

    let total_usd_cost: Decimal = breakdown.iter().map(|r| r.total_usd_cost).sum();
    Ok(Json(CostSummaryResponse {
        total_usd_cost,
        breakdown,
    }))
}

#[derive(Debug, Deserialize)]
struct SignedMediaQuery {
    org: Uuid,
    exp: i64,
    sig: String,
    /// Set to save the file instead of playing it.
    download: Option<u8>,
}

async fn get_signed_media(
    State(state): State<AppState>,
    Path(asset_id): Path<Uuid>,
    Query(q): Query<SignedMediaQuery>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    state
        .media_signer
        .verify_media_token("GET", q.org, asset_id, q.exp, &q.sig)?;

    let (storage_key, mime_type, bytes): (String, String, i64) = sqlx::query_as(
        "SELECT storage_key, mime_type, bytes FROM assets WHERE id = $1 AND organization_id = $2",
    )
    .bind(asset_id)
    .bind(q.org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("asset {asset_id} not found")))?;

    let total = u64::try_from(bytes).unwrap_or(0);
    let range = headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| parse_byte_range(v, total));

    let mut response = Response::builder()
        .header(header::CONTENT_TYPE, &mime_type)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CACHE_CONTROL, "private, max-age=3600")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(
            header::CONTENT_SECURITY_POLICY,
            "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        );
    if q.download.is_some() {
        let extension = storage_key.rsplit('.').next().unwrap_or("bin");
        response = response.header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"motivebox-{asset_id}.{extension}\""),
        );
    }
    let (response, stream) = match range {
        Some(range) => (
            response
                .status(StatusCode::PARTIAL_CONTENT)
                .header(header::CONTENT_LENGTH, range.end - range.start)
                .header(
                    header::CONTENT_RANGE,
                    format!("bytes {}-{}/{total}", range.start, range.end - 1),
                ),
            state.storage.get_range_stream(&storage_key, range).await?,
        ),
        None => (
            response.header(header::CONTENT_LENGTH, total),
            state.storage.get_stream(&storage_key).await?,
        ),
    };
    response
        .body(Body::from_stream(stream))
        .map_err(|err| MotiveboxError::Internal(format!("media response: {err}")).into())
}

/// Parses a single `bytes=` range. Anything else is ignored, which HTTP allows: the client then
/// gets the whole file.
fn parse_byte_range(value: &str, total: u64) -> Option<std::ops::Range<u64>> {
    let (first, last) = value.strip_prefix("bytes=")?.split_once('-')?;
    let range = if first.is_empty() {
        total.saturating_sub(last.parse().ok()?)..total
    } else {
        let end = match last {
            "" => total,
            last => last.parse::<u64>().ok()?.saturating_add(1).min(total),
        };
        first.parse().ok()?..end
    };
    (range.start < range.end).then_some(range)
}

async fn put_signed_media(
    State(state): State<AppState>,
    Path(asset_id): Path<Uuid>,
    Query(q): Query<SignedMediaQuery>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    state
        .media_signer
        .verify_media_token("PUT", q.org, asset_id, q.exp, &q.sig)?;

    let mime_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("video/mp4")
        .to_string();
    let storage_key = format!("{}/exports/{}.mp4", q.org, asset_id);
    let stored = state.storage.put_bytes(&storage_key, body.to_vec()).await?;

    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, kind, storage_key, mime_type, sha256, bytes)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(asset_id)
    .bind(q.org)
    .bind(AssetKind::Export.as_str())
    .bind(&stored.storage_key)
    .bind(&mime_type)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;

    Ok(StatusCode::CREATED)
}

#[derive(Debug, Deserialize)]
pub struct RenderCallbackRequest {
    pub job_id: Uuid,
    pub video_id: Uuid,
    pub video_version_id: Option<Uuid>,
    pub output_asset_id: Uuid,
    /// `"succeeded"` or `"failed"` per PHASE_0_SPEC.md Section 5.
    pub status: String,
    #[serde(default = "default_resolution")]
    pub resolution: String,
    pub duration_ms: i32,
    pub render_duration_ms: i32,
    #[serde(default)]
    pub bytes: i64,
    pub error_message: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RenderProgressRequest {
    job_id: Uuid,
    progress_pct: i16,
}

/// Renderer heartbeat. `active: false` tells the renderer to stop: the job was canceled or
/// handed to another attempt.
async fn render_progress(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<serde_json::Value>, ApiError> {
    verify_renderer_signature(&state, &headers, &body)?;
    let req: RenderProgressRequest = serde_json::from_slice(&body)
        .map_err(|err| MotiveboxError::Validation(format!("invalid progress JSON: {err}")))?;
    let active = state
        .jobs
        .record_render_progress(req.job_id, req.progress_pct)
        .await?;
    Ok(Json(json!({ "active": active })))
}

fn verify_renderer_signature(
    state: &AppState,
    headers: &HeaderMap,
    body: &[u8],
) -> Result<(), ApiError> {
    let sig = headers
        .get("x-motivebox-signature")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| MotiveboxError::Unauthorized("missing x-motivebox-signature".to_string()))?;
    state.renderer_signer.verify_webhook_header(body, sig)?;
    Ok(())
}

fn default_resolution() -> String {
    "1080p_mp4".to_string()
}

async fn render_callback(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    verify_renderer_signature(&state, &headers, &body)?;

    let req: RenderCallbackRequest = serde_json::from_slice(&body)
        .map_err(|err| MotiveboxError::Validation(format!("invalid callback JSON: {err}")))?;

    let success = match req.status.as_str() {
        "succeeded" => true,
        "failed" => false,
        other => {
            return Err(MotiveboxError::Validation(format!(
                "invalid render callback status '{other}' (expected 'succeeded' or 'failed')"
            ))
            .into());
        }
    };

    state
        .jobs
        .complete_render_callback(RenderCompletionParams {
            job_id: req.job_id,
            video_id: req.video_id,
            video_version_id: req.video_version_id,
            output_asset_id: req.output_asset_id,
            resolution: req.resolution,
            duration_ms: req.duration_ms,
            render_duration_ms: req.render_duration_ms,
            bytes: req.bytes,
            success,
            error_message: req.error_message,
        })
        .await?;

    Ok(StatusCode::OK)
}

fn db_err(err: sqlx::Error) -> ApiError {
    if let sqlx::Error::Database(db) = &err {
        match db.code().as_deref() {
            Some("23503") => {
                return MotiveboxError::NotFound("referenced resource not found".to_string())
                    .into();
            }
            Some("23505") => {
                return MotiveboxError::Conflict("resource already exists".to_string()).into();
            }
            _ => {}
        }
    }
    error!(error = %err, "database query failed");
    MotiveboxError::Internal("internal database error".to_string()).into()
}

#[cfg(test)]
mod tests {
    use super::parse_byte_range;

    #[test]
    fn byte_ranges_are_clamped_and_bad_ones_ignored() {
        assert_eq!(parse_byte_range("bytes=0-", 100), Some(0..100));
        assert_eq!(parse_byte_range("bytes=10-19", 100), Some(10..20));
        assert_eq!(parse_byte_range("bytes=90-500", 100), Some(90..100));
        assert_eq!(parse_byte_range("bytes=-5", 100), Some(95..100));
        assert_eq!(parse_byte_range("bytes=100-", 100), None);
        assert_eq!(parse_byte_range("bytes=0-1,5-6", 100), None);
        assert_eq!(parse_byte_range("items=0-1", 100), None);
    }
}
