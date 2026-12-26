mod account;
mod admin;
mod admin_alerts;
mod admin_money;
mod admin_promotions;
mod admin_settings;
mod affiliates;
mod billing;
mod developers;
mod drawings;
mod footage;
mod google;
mod ideas;
mod identity;
mod learning;
mod logos;
mod looks;
mod media;
mod members;
mod orders;
mod production;
mod promotions;
mod prompt_videos;
mod publishing;
mod recordings;
mod reviews;
pub mod runs;
mod translations;
mod youtube;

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
    BillableOperation, CreditLineItem, VideoCreditEstimate, VideoEstimateInput, VoiceQualityTier,
    estimate_video_credits,
};
use motivebox_core::director::Direction;
use motivebox_core::domain::{
    AspectRatio, AssetKind, BillingMode, CapabilityKind, JobStage, Language, WordCue,
};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::levels::{Level, Work};
use motivebox_core::scene_dsl::{
    AudioSpec, CameraMotion, CanvasSpec, CaptionPosition, CaptionStyle, CaptionTrack,
    CharacterLayer, CharacterPosition, MotionElement, MotionElementKind, MotionEnterKind,
    MotionLoopKind, SceneDocumentV1, SceneOverlay, SceneSpec, SceneTemplate, StyleTokens,
    TransitionKind, VisualStylePreset,
};
use motivebox_core::story::Cast;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use tokio_stream::StreamExt;
use tokio_stream::wrappers::BroadcastStream;
use tracing::{error, warn};
use utoipa::{OpenApi, ToSchema};
use utoipa_axum::router::{OpenApiRouter, UtoipaMethodRouterExt};
use utoipa_axum::routes;
use uuid::Uuid;

use crate::billing::{Plan, spend};
use crate::co_editor_service;
use crate::jobs::{EnqueueJobRequest, JobProgressEvent, JobRecord, RenderCompletionParams};
use crate::productions::load_context;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};
use identity::{
    CharacterResponse, CreateCharacterRequest, CreateIdentityVersionRequest, CreateProjectRequest,
    IdentityVersionResponse, ProjectResponse,
};

/// The same setup link as `POST /admin/operators`, for the command line.
pub async fn operator_link(
    conn: &mut sqlx::PgConnection,
    config: &crate::config::AppConfig,
    email: String,
    name: String,
    role: String,
) -> Result<admin::IssuedLink, ApiError> {
    let request = admin::CreateOperatorRequest { email, name, role };
    admin::issue_operator_link(conn, &config.admin_base_url, "command line", &request).await
}

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Motivebox Studio API",
        version = "0.1.0",
        description = "Phase 0 Rust + Axum control plane for Motivebox Studio."
    ),
    components(schemas(
        HealthResponse,
        crate::providers::KeyProvider,
        admin::JobAction,
        AspectRatio,
        JobStage,
        Language,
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
        .routes(routes!(account::get_session))
        .routes(routes!(account::login))
        .routes(routes!(account::logout))
        .routes(routes!(account::get_link, account::accept_link))
        .routes(routes!(members::sign_up))
        .routes(routes!(members::forgot_password))
        .routes(routes!(members::switch_workspace))
        .routes(routes!(members::list_members, members::invite_member))
        .routes(routes!(members::update_member, members::remove_member))
        .routes(routes!(members::revoke_member_invite))
        .routes(routes!(account::change_password))
        .routes(routes!(account::update_workspace))
        .routes(routes!(account::list_provider_keys))
        .routes(routes!(account::connect_openrouter))
        .routes(routes!(account::test_provider_key))
        .routes(routes!(
            account::save_provider_key,
            account::delete_provider_key
        ))
        .merge(admin::router())
        .merge(admin_alerts::router())
        .merge(admin_money::router())
        .merge(admin_promotions::router())
        .merge(admin_settings::router())
        .merge(google::router())
        .merge(promotions::router())
        .merge(reviews::router())
        .routes(routes!(identity::create_project, identity::list_projects))
        .routes(routes!(identity::update_project, identity::delete_project))
        .routes(routes!(identity::archive_project))
        .routes(routes!(
            identity::create_identity_version,
            identity::list_identity_versions
        ))
        .routes(routes!(identity::get_latest_identity_version))
        .routes(routes!(ideas::list_ideas, ideas::find_ideas))
        .routes(routes!(ideas::answer_idea))
        .routes(routes!(ideas::make_episode))
        .routes(routes!(drawings::list_drawings))
        .routes(routes!(footage::search_footage))
        .routes(routes!(learning::list_suggestions))
        .routes(routes!(learning::answer_suggestions))
        .routes(routes!(identity::preview_voice))
        .routes(routes!(
            identity::create_character,
            identity::list_characters
        ))
        .routes(routes!(
            identity::update_character,
            identity::delete_character
        ))
        .routes(routes!(identity::draw_character))
        .routes(routes!(identity::keep_drawings))
        .routes(routes!(prompt_videos::make_prompt_video))
        .routes(routes!(prompt_videos::get_prompt_video_prices))
        .routes(routes!(create_video))
        .routes(routes!(
            get_video,
            production::update_video,
            production::delete_video
        ))
        .routes(routes!(production::set_publication))
        .routes(routes!(production::set_video_identity))
        .routes(routes!(get_reliability))
        .routes(routes!(production::list_videos))
        .routes(routes!(production::get_production))
        .routes(routes!(production::save_script))
        .routes(routes!(production::save_cast))
        .routes(routes!(production::save_scene_document))
        .routes(routes!(production::upload_sprite).layer(DefaultBodyLimit::max(9 * 1024 * 1024)))
        .routes(routes!(youtube::get_channel, youtube::disconnect_channel))
        .routes(routes!(youtube::connect_channel))
        .routes(routes!(youtube::finish_connecting))
        .routes(routes!(youtube::upload_video))
        .routes(routes!(estimate_video_cost))
        .routes(routes!(enqueue_video_stage))
        .routes(routes!(translations::translate_video))
        .routes(routes!(
            publishing::get_publishing,
            publishing::save_publish_words
        ))
        .routes(routes!(publishing::judge_finding))
        .routes(routes!(publishing::make_short))
        .routes(routes!(runs::start_run))
        .routes(routes!(runs::get_run, runs::cancel_run))
        .routes(routes!(
            developers::list_api_keys,
            developers::create_api_key
        ))
        .routes(routes!(developers::delete_api_key))
        .routes(routes!(
            developers::list_webhooks,
            developers::create_webhook
        ))
        .routes(routes!(developers::delete_webhook))
        .routes(routes!(developers::test_webhook))
        .routes(
            routes!(recordings::upload_narration)
                .layer(DefaultBodyLimit::max(recordings::MAX_BYTES + 1024)),
        )
        .routes(routes!(media::add_media).layer(DefaultBodyLimit::disable()))
        .routes(routes!(media::list_media))
        .routes(routes!(looks::list_looks, looks::save_look))
        .routes(routes!(looks::delete_look))
        .routes(routes!(logos::list_logos))
        .routes(routes!(logos::add_logo).layer(DefaultBodyLimit::max(logos::MAX_LOGO_BYTES)))
        .routes(routes!(media::delete_media))
        .routes(routes!(propose_co_editor_edit))
        .routes(routes!(get_job))
        .routes(routes!(cancel_job))
        .routes(routes!(stream_job_events))
        .routes(routes!(get_cost_summary))
        .routes(routes!(billing::get_billing))
        .routes(routes!(billing::list_credit_history))
        .routes(routes!(billing::get_video_prices))
        .routes(routes!(orders::get_shop))
        .routes(routes!(affiliates::get_affiliate))
        .routes(routes!(affiliates::request_payout))
        .routes(routes!(orders::list_orders, orders::create_order))
        .routes(routes!(orders::get_order))
        .routes(routes!(orders::get_order_qr))
}

async fn get_developer_spec() -> Json<&'static serde_json::Value> {
    static SPEC: std::sync::LazyLock<serde_json::Value> =
        std::sync::LazyLock::new(crate::developer_spec::developer_spec);
    Json(&SPEC)
}

pub fn internal_router() -> axum::Router<AppState> {
    axum::Router::new()
        .route(
            "/api/v1/openapi.json",
            axum::routing::get(get_developer_spec),
        )
        .route(
            "/api/v1/webhooks/midtrans",
            axum::routing::post(orders::midtrans_webhook),
        )
        .route(
            "/api/v1/webhooks/dodo",
            axum::routing::post(orders::dodo_webhook),
        )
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
    /// Who speaks in a project that chose no voice.
    pub default_voice_provider: String,
}

#[utoipa::path(
    get,
    path = "/health",
    responses((status = 200, body = HealthResponse))
)]
async fn health(State(state): State<AppState>) -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok".to_string(),
        mode: if state.config().mode.is_local() {
            "local".to_string()
        } else {
            "cloud".to_string()
        },
        configured_providers: state.providers.managed().configured_provider_ids(),
        default_voice_provider: state.config().providers.routing.voice.provider.clone(),
    })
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
    /// Absent while it follows the project.
    pub language: Option<String>,
    /// The episode this one says in another language.
    pub translated_from: Option<Uuid>,
    /// The longer episode this Short was made from.
    pub short_of: Option<Uuid>,
    /// In which way the episode is told. Absent when Motivebox chooses.
    #[schema(value_type = Option<Direction>)]
    pub direction: Option<String>,
    /// The level of each kind of work that was chosen for this episode. The rest is as usual.
    #[schema(value_type = HashMap<Work, Level>)]
    pub ai_levels: serde_json::Value,
    /// Who speaks in a story, and how they sound. Absent when one narrator says it all.
    #[schema(value_type = Option<Cast>)]
    #[sqlx(rename = "cast_json")]
    pub cast: Option<serde_json::Value>,
    /// The look of this episode alone. Absent when it is the one of the project.
    #[schema(value_type = Option<StyleTokens>)]
    #[sqlx(rename = "look_json")]
    pub look: Option<serde_json::Value>,
    pub current_stage: String,
    pub published_at: Option<DateTime<Utc>>,
    pub published_url: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Adds an episode to a project. Nothing is made yet.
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
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    let video = insert_video(&mut conn, &req).await?;
    Ok((StatusCode::CREATED, Json(video)))
}

async fn insert_video(
    conn: &mut PgConnection,
    req: &CreateVideoRequest,
) -> Result<VideoResponse, ApiError> {
    if req.title.trim().is_empty() || req.topic_brief.trim().is_empty() {
        return Err(
            MotiveboxError::Validation("title and topic_brief are required".to_string()).into(),
        );
    }

    // Verify identity_version belongs to the requested project and caller organization.
    let valid_identity: Option<(bool,)> = sqlx::query_as(
        r#"
        SELECT p.archived_at IS NOT NULL
        FROM project_identity_versions i JOIN projects p ON p.id = i.project_id
        WHERE i.id = $1 AND i.project_id = $2 AND i.organization_id = $3
        "#,
    )
    .bind(req.identity_version_id)
    .bind(req.project_id)
    .bind(current_org()?)
    .fetch_optional(&mut *conn)
    .await
    .map_err(db_err)?;
    match valid_identity {
        None => {
            return Err(MotiveboxError::NotFound(format!(
                "identity version {} not found for project {}",
                req.identity_version_id, req.project_id
            ))
            .into());
        }
        Some((true,)) => {
            return Err(MotiveboxError::PaymentRequired(
                "this project is archived, make it active to add episodes".to_string(),
            )
            .into());
        }
        Some((false,)) => {}
    }

    let duration = req.target_duration_sec.unwrap_or(60).clamp(10, 600);
    let aspect = req
        .aspect_ratio
        .unwrap_or(AspectRatio::Vertical9x16)
        .as_str();

    sqlx::query_as::<_, VideoResponse>(
        r#"
        INSERT INTO videos (
            id, organization_id, project_id, identity_version_id,
            title, topic_brief, aspect_ratio, target_duration_sec, ai_levels
        )
        -- The next episode starts with the levels of the last one.
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE((
            SELECT ai_levels FROM videos WHERE organization_id = $2 AND project_id = $3
            ORDER BY created_at DESC, id DESC LIMIT 1
        ), '{}'))
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(req.project_id)
    .bind(req.identity_version_id)
    .bind(req.title.trim())
    .bind(req.topic_brief.trim())
    .bind(aspect)
    .bind(duration)
    .fetch_one(conn)
    .await
    .map_err(db_err)
}

/// One episode.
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
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;

    Ok(Json(row))
}

/// Works out credits from numbers alone. For the price of this episode use `prices`.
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
            .bind(current_org()?)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if exists.is_none() {
        return Err(MotiveboxError::NotFound(format!("video {video_id} not found")).into());
    }

    Ok(Json(estimate_video_credits(&input)))
}

#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct EnqueueStageRequest {
    pub idempotency_key: Option<String>,
    pub payload_json: Option<serde_json::Value>,
    pub priority: Option<i16>,
}

/// Starts one step on its own. A run does all the missing ones.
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
    let job = start_stage(&state, video_id, stage, req).await?;
    Ok((StatusCode::ACCEPTED, Json(job)))
}

async fn start_stage(
    state: &AppState,
    video_id: Uuid,
    stage: JobStage,
    req: EnqueueStageRequest,
) -> Result<JobRecord, ApiError> {
    let key = req
        .idempotency_key
        .unwrap_or_else(|| format!("{}:{}:{}", video_id, stage.as_str(), Uuid::now_v7()));
    let org = current_org()?;
    let plan = Plan::load(&state.config(), &state.pool, org).await?;
    let mut payload_json = req.payload_json.unwrap_or_else(|| json!({}));
    let quote = billing::stage_quote(state, &plan, video_id, stage, &mut payload_json).await?;
    Ok(state
        .jobs
        .enqueue(EnqueueJobRequest {
            organization_id: org,
            video_id: Some(video_id),
            stage,
            // Shared workers: only a pass moves someone up the queue.
            priority: match state.config().mode.is_local() {
                true => req.priority.unwrap_or(0),
                false => plan.priority(),
            },
            idempotency_key: key,
            quote,
            payload_json,
            max_attempts: 3,
        })
        .await?)
}

/// Asks AI for an edit of the scenes. The answer is a proposal, nothing is saved.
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
    let locks: serde_json::Value = sqlx::query_scalar(
        r#"
        SELECT i.locks_json FROM videos v
        JOIN project_identity_versions i ON i.id = v.identity_version_id
        WHERE v.id = $1 AND v.organization_id = $2
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;
    let look_locked =
        serde_json::from_value::<IdentityLocks>(locks).is_ok_and(|saved| saved.enforce_palette);

    let org = current_org()?;
    let config = state.config();
    let routing = &config.providers.routing;
    let level = load_context(&state.pool, org, video_id)
        .await?
        .level(routing, Work::Edits);
    let route = routing.levels.get(level);
    let quote = Plan::load(&config, &state.pool, org).await?.quote_work(
        routing,
        Work::Edits,
        Some(level),
        BillableOperation::AiCoEditorPatch,
    );
    quote.check_provider()?;
    let providers = state.providers.registry(org, quote.billing_mode).await?;
    let primary = providers.text_llm(&route.provider)?;
    let backup_provider = providers.text_llm(&route.backup_provider).ok();
    let backup_model = route.backup();
    let fallback = backup_provider.as_deref().zip(backup_model.as_ref());

    let spent = spend(&state.pool, org, "ai_edit", Some(video_id), quote.charge).await?;
    let (mut response, llm_meta) = co_editor_service::propose_edit_with_retry(
        (primary.as_ref(), &route.main()),
        fallback,
        &req,
    )
    .await?;
    spent.keep();

    let look = &req.current_document.style_tokens;
    if look_locked && response.proposed_document.style_tokens != *look {
        response.proposed_document.style_tokens = look.clone();
        response
            .applied_patches
            .retain(|patch| !patch.path.starts_with("/style_tokens"));
        response.identity_warnings = vec![
            "The look is locked in Identity, so colors and fonts stayed the same.".to_string(),
        ];
    }

    let billing_mode = providers.billing();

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
    .bind(current_org()?)
    .bind(video_id)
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

/// How one job is doing.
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
    let job = state.jobs.get_scoped(current_org()?, job_id).await?;
    Ok(Json(job))
}

/// Stops a job. Its credits come back.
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
    let job = state.jobs.request_cancel(current_org()?, job_id).await?;
    Ok(Json(job))
}

/// The progress of every job as it happens, as server-sent events.
#[utoipa::path(
    get,
    path = "/api/v1/events/jobs",
    responses((status = 200, description = "Server-Sent Events stream of tenant-scoped job progress"))
)]
async fn stream_job_events(
    State(state): State<AppState>,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, ApiError> {
    let org_id = current_org()?;
    let rx = state.job_events_tx.subscribe();
    let stream = BroadcastStream::new(rx).filter_map(move |msg| match msg {
        Ok(event) if event.organization_id == org_id => serde_json::to_string(&event)
            .ok()
            .map(|data| Ok(Event::default().event("job_progress").data(data))),
        _ => None,
    });
    // An open stream would hold up a server that wants to stop. Studio connects again, to another one.
    let mut shutdown = state.shutdown.clone();
    let stream = futures_util::StreamExt::take_until(stream, async move {
        let _ = shutdown.wait_for(|stop| *stop).await;
    });

    Ok(Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15))))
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

/// What the AI calls of the workspace cost, by provider and model.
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
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;

    let total_usd_cost: Decimal = breakdown.iter().map(|r| r.total_usd_cost).sum();
    Ok(Json(CostSummaryResponse {
        total_usd_cost,
        breakdown,
    }))
}

/// How dependable production was over the last 30 days. Canceled jobs are left out.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ReliabilityResponse {
    pub finished_jobs: i64,
    pub failed_jobs: i64,
    pub retried_jobs: i64,
    pub exports: i64,
    pub median_export_ms: Option<i64>,
    pub published_videos: i64,
}

#[utoipa::path(
    get,
    path = "/api/v1/reliability",
    responses((status = 200, body = ReliabilityResponse))
)]
async fn get_reliability(
    State(state): State<AppState>,
) -> Result<Json<ReliabilityResponse>, ApiError> {
    let row = sqlx::query_as(
        r#"
        SELECT
            COUNT(*) FILTER (WHERE status IN ('succeeded', 'failed', 'dead_letter')) AS finished_jobs,
            COUNT(*) FILTER (WHERE status IN ('failed', 'dead_letter')) AS failed_jobs,
            COUNT(*) FILTER (WHERE status = 'succeeded' AND attempt > 1) AS retried_jobs,
            COUNT(*) FILTER (WHERE status = 'succeeded' AND stage = 'render') AS exports,
            (PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY (result_json->>'render_duration_ms')::FLOAT8)
                FILTER (WHERE status = 'succeeded' AND stage = 'render'))::BIGINT AS median_export_ms,
            (SELECT COUNT(*) FROM videos
                WHERE organization_id = $1 AND published_at > NOW() - INTERVAL '30 days') AS published_videos
        FROM jobs
        WHERE organization_id = $1 AND created_at > NOW() - INTERVAL '30 days'
        "#,
    )
    .bind(current_org()?)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(row))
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
        "SELECT storage_key, mime_type, bytes FROM assets WHERE id = $1 AND (organization_id = $2 OR bundled)",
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
        // The signed address is the key and no cookie counts here, so the page that draws a video,
        // which has an address of its own, may read the packages and pictures of its scenes.
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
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
            billing_mode: match state.config().mode.is_local() {
                true => BillingMode::Local,
                false => BillingMode::Managed,
            },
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
