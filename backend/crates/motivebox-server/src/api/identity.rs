//! Projects, their identity versions and their cast.

use std::collections::{BTreeMap, HashMap};

use axum::Json;
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, Utc};
use motivebox_core::credits::BillableOperation;
use motivebox_core::domain::{AspectRatio, CapabilityKind, JobStage, Language, ProviderVoiceRef};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::learning::EPISODE_DEFAULTS;
use motivebox_core::providers::{SpokenLine, TtsRequest};
use motivebox_core::scene_dsl::StyleTokens;
use motivebox_core::scene_planner::EpisodeDefaults;
use motivebox_core::story::Voice;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use super::billing::{Resource, character_quote, check_limit};
use super::{db_err, production};
use crate::billing::{Plan, spend, voice_tier};
use crate::jobs::{EnqueueJobRequest, JobRecord};
use crate::productions::{default_style_tokens, delete_videos, remove_files, sprite_map};
use crate::providers::built_in::{BUILT_IN_VOICE, MODEL};
use crate::storage::MediaStorage;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MAX_PREVIEW_CHARS: usize = 200;
const MAX_ABOUT_CHARS: usize = 400;

fn checked_about(about: Option<&str>) -> Result<Option<&str>, MotiveboxError> {
    let about = about.map(str::trim);
    if about.is_some_and(|text| text.chars().count() > MAX_ABOUT_CHARS) {
        return Err(MotiveboxError::Validation(format!(
            "describe the channel in under {MAX_ABOUT_CHARS} characters"
        )));
    }
    Ok(about)
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateProjectRequest {
    pub name: String,
    /// What the channel is about, in the creator's words.
    pub about: Option<String>,
    pub language: Option<Language>,
    pub default_aspect_ratio: Option<AspectRatio>,
    /// The look of the first identity version. Omitted, it is the default one.
    pub style: Option<StyleTokens>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ProjectResponse {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub name: String,
    /// What the channel is about, in the creator's words. Empty until they say.
    pub about: String,
    pub language: String,
    pub default_aspect_ratio: String,
    /// Set for a project that can be opened but not changed.
    pub archived_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Makes a project with a ready identity and the bundled host.
#[utoipa::path(
    post,
    path = "/api/v1/projects",
    request_body = CreateProjectRequest,
    responses((status = 201, body = ProjectResponse), (status = 400, body = ErrorBody))
)]
pub(super) async fn create_project(
    State(state): State<AppState>,
    Json(req): Json<CreateProjectRequest>,
) -> Result<(StatusCode, Json<ProjectResponse>), ApiError> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(MotiveboxError::Validation("project name cannot be empty".to_string()).into());
    }
    let about = checked_about(req.about.as_deref())?.unwrap_or("");
    let plan = Plan::load(&state.config(), &state.pool, current_org()?).await?;
    check_limit(&state, &plan, Resource::Project).await?;
    let language = req.language.unwrap_or(Language::Id).as_str();
    let aspect = req
        .default_aspect_ratio
        .unwrap_or(AspectRatio::Vertical9x16)
        .as_str();

    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let project = sqlx::query_as::<_, ProjectResponse>(
        r#"
        INSERT INTO projects (id, organization_id, name, language, default_aspect_ratio, about)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(name)
    .bind(language)
    .bind(aspect)
    .bind(about)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    let style = req.style.unwrap_or_else(default_style_tokens);
    production::seed_project(&mut tx, project.id, language, style).await?;
    tx.commit().await.map_err(db_err)?;

    Ok((StatusCode::CREATED, Json(project)))
}

/// Every project in the workspace.
#[utoipa::path(
    get,
    path = "/api/v1/projects",
    responses((status = 200, body = [ProjectResponse]))
)]
pub(super) async fn list_projects(
    State(state): State<AppState>,
) -> Result<Json<Vec<ProjectResponse>>, ApiError> {
    let rows = sqlx::query_as::<_, ProjectResponse>(
        "SELECT * FROM projects WHERE organization_id = $1 ORDER BY created_at DESC",
    )
    .bind(current_org()?)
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

/// Saves a new identity version. New episodes can use it, older ones keep theirs.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/identity",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = CreateIdentityVersionRequest,
    responses((status = 201, body = IdentityVersionResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn create_identity_version(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<CreateIdentityVersionRequest>,
) -> Result<(StatusCode, Json<IdentityVersionResponse>), ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    lock_project(&mut tx, project_id).await?;
    let created = insert_identity_version(&mut tx, project_id, &req).await?;
    tx.commit().await.map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(created)))
}

/// Verifies tenant ownership and makes others wait, so version numbers never collide.
pub(super) async fn lock_project(
    conn: &mut PgConnection,
    project_id: Uuid,
) -> Result<(), ApiError> {
    let found: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM projects WHERE id = $1 AND organization_id = $2 FOR UPDATE",
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_optional(conn)
    .await
    .map_err(db_err)?;
    found
        .map(|_| ())
        .ok_or_else(|| MotiveboxError::NotFound(format!("project {project_id} not found")).into())
}

/// Adds the next version of a project that is locked.
pub(super) async fn insert_identity_version(
    conn: &mut PgConnection,
    project_id: Uuid,
    req: &CreateIdentityVersionRequest,
) -> Result<IdentityVersionResponse, ApiError> {
    // Episodes copy these into their scenes, so a broken one must never be stored.
    serde_json::from_value::<StyleTokens>(req.style_bible_json.clone())
        .map_err(|err| MotiveboxError::Validation(format!("the look is incomplete: {err}")))?
        .check()
        .map_err(|err| MotiveboxError::Validation(err.to_string()))?;
    if let Some(defaults) = req.storytelling_bible_json.get(EPISODE_DEFAULTS) {
        let defaults: EpisodeDefaults = serde_json::from_value(defaults.clone())
            .map_err(|err| MotiveboxError::Validation(format!("captions or music: {err}")))?;
        defaults
            .check()
            .map_err(|err| MotiveboxError::Validation(err.to_string()))?;
        if let Some(Some(track)) = defaults.bgm_asset_id {
            let known: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM assets WHERE id = $1 AND kind = 'bgm' AND (organization_id = $2 OR bundled))",
            )
            .bind(track)
            .bind(current_org()?)
            .fetch_one(&mut *conn)
            .await
            .map_err(db_err)?;
            if !known {
                return Err(MotiveboxError::Validation("this music does not exist".into()).into());
            }
        }
        if let Some(logo) = defaults.logo {
            let known: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM assets WHERE id = $1 AND organization_id = $2 AND metadata_json ? 'logo')",
            )
            .bind(logo.asset_id)
            .bind(current_org()?)
            .fetch_one(&mut *conn)
            .await
            .map_err(db_err)?;
            if !known {
                return Err(MotiveboxError::Validation("this logo does not exist".into()).into());
            }
        }
    }

    sqlx::query_as(
        r#"
        INSERT INTO project_identity_versions (
            id, organization_id, project_id, version_num,
            style_bible_json, voice_bible_json, storytelling_bible_json,
            content_rules_json, locks_json
        )
        SELECT $1, $2, $3, COALESCE(MAX(version_num), 0) + 1, $4, $5, $6, $7, $8
        FROM project_identity_versions WHERE project_id = $3 AND organization_id = $2
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(project_id)
    .bind(&req.style_bible_json)
    .bind(&req.voice_bible_json)
    .bind(&req.storytelling_bible_json)
    .bind(req.content_rules_json.clone().unwrap_or_else(|| json!({})))
    .bind(req.locks_json.clone().unwrap_or_else(|| json!({})))
    .fetch_one(conn)
    .await
    .map_err(db_err)
}

/// The newest identity version, which new episodes should use.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/identity/latest",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = IdentityVersionResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_latest_identity_version(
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
    .bind(current_org()?)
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
    #[serde(skip)]
    pub draft_sprite_ids_json: serde_json::Value,
    /// Generated drawings that wait to be kept or discarded.
    #[sqlx(skip)]
    pub draft_sprite_urls: BTreeMap<String, String>,
    /// The newest drawing job, while it runs or after it failed.
    #[sqlx(skip)]
    pub drawing: Option<DrawingJob>,
    pub version_num: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Adds a character to the cast.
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
pub(super) async fn create_character(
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
            .bind(current_org()?)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if project_exists.is_none() {
        return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
    }

    let plan = Plan::load(&state.config(), &state.pool, current_org()?).await?;
    check_limit(&state, &plan, Resource::Character).await?;
    if let Some(asset_id) = req.turnaround_asset_id {
        let asset_exists: Option<(Uuid,)> = sqlx::query_as(
            "SELECT id FROM assets WHERE id = $1 AND (organization_id = $2 OR bundled)",
        )
        .bind(asset_id)
        .bind(current_org()?)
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
    .bind(current_org()?)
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
    pub(super) fn with_sprite_urls(mut self, storage: &MediaStorage) -> Self {
        let urls = |ids: &serde_json::Value| {
            sprite_map(ids)
                .into_iter()
                .map(|(name, id)| (name, storage.signed_media_path(self.organization_id, id)))
                .collect()
        };
        self.sprite_urls = urls(&self.approved_sprite_ids_json);
        self.draft_sprite_urls = urls(&self.draft_sprite_ids_json);
        self
    }
}

/// The cast of a project.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/characters",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = [CharacterResponse]))
)]
pub(super) async fn list_characters(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<CharacterResponse>>, ApiError> {
    let rows = sqlx::query_as::<_, CharacterResponse>(
        "SELECT * FROM characters WHERE project_id = $1 AND organization_id = $2 ORDER BY (role = 'host') DESC, created_at ASC",
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;

    let jobs: Vec<(Uuid, String, i16, Option<String>, Uuid)> = sqlx::query_as(
        r#"
        SELECT DISTINCT ON (payload_json->>'character_id')
            id, status, progress_pct, last_error, (payload_json->>'character_id')::UUID
        FROM jobs
        WHERE organization_id = $1 AND stage = 'character_sheet'
          AND payload_json->>'character_id' = ANY($2)
        ORDER BY payload_json->>'character_id', created_at DESC
        "#,
    )
    .bind(current_org()?)
    .bind(rows.iter().map(|c| c.id.to_string()).collect::<Vec<_>>())
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let mut jobs: HashMap<Uuid, DrawingJob> = jobs
        .into_iter()
        .filter(|(_, status, ..)| status != "succeeded" && status != "canceled")
        .map(|(id, status, progress_pct, last_error, character)| {
            let job = DrawingJob {
                id,
                status,
                progress_pct,
                last_error,
            };
            (character, job)
        })
        .collect();

    let rows = rows
        .into_iter()
        .map(|row| {
            let mut row = row.with_sprite_urls(&state.storage);
            row.drawing = jobs.remove(&row.id);
            row
        })
        .collect();
    Ok(Json(rows))
}

#[derive(Debug, Serialize, ToSchema)]
pub struct DrawingJob {
    pub id: Uuid,
    pub status: String,
    pub progress_pct: i16,
    pub last_error: Option<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateProjectRequest {
    pub name: Option<String>,
    pub about: Option<String>,
    pub language: Option<Language>,
    pub default_aspect_ratio: Option<AspectRatio>,
}

/// Changes the name, the description, the language or the shape of new episodes.
#[utoipa::path(
    patch,
    path = "/api/v1/projects/{project_id}",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = UpdateProjectRequest,
    responses(
        (status = 200, body = ProjectResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn update_project(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<UpdateProjectRequest>,
) -> Result<Json<ProjectResponse>, ApiError> {
    if req.name.as_deref().is_some_and(|n| n.trim().is_empty()) {
        return Err(MotiveboxError::Validation("project name cannot be empty".to_string()).into());
    }
    let about = checked_about(req.about.as_deref())?;
    let row = sqlx::query_as(
        r#"
        UPDATE projects
        SET name = COALESCE($3, name),
            language = COALESCE($4, language),
            default_aspect_ratio = COALESCE($5, default_aspect_ratio),
            about = COALESCE($6, about),
            updated_at = NOW()
        WHERE id = $1 AND organization_id = $2
        RETURNING *
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .bind(req.name.as_deref().map(str::trim))
    .bind(req.language.map(|l| l.as_str()))
    .bind(req.default_aspect_ratio.map(|a| a.as_str()))
    .bind(about)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("project {project_id} not found")))?;
    Ok(Json(row))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ArchiveProjectRequest {
    pub archived: bool,
}

/// Puts a project away or brings it back, which needs room among the active projects.
#[utoipa::path(
    put,
    path = "/api/v1/projects/{project_id}/archive",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = ArchiveProjectRequest,
    responses(
        (status = 200, body = ProjectResponse),
        (status = 402, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn archive_project(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<ArchiveProjectRequest>,
) -> Result<Json<ProjectResponse>, ApiError> {
    let org = current_org()?;
    let archived: bool = sqlx::query_scalar(
        "SELECT archived_at IS NOT NULL FROM projects WHERE id = $1 AND organization_id = $2",
    )
    .bind(project_id)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("project {project_id} not found")))?;
    if archived && !req.archived {
        let plan = Plan::load(&state.config(), &state.pool, org).await?;
        check_limit(&state, &plan, Resource::Project).await?;
    }
    let row = sqlx::query_as(
        r#"
        UPDATE projects SET archived_at = CASE WHEN $3 THEN COALESCE(archived_at, NOW()) END
        WHERE id = $1 AND organization_id = $2
        RETURNING *
        "#,
    )
    .bind(project_id)
    .bind(org)
    .bind(req.archived)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(row))
}

/// Deletes a project with its identity, cast, episodes and files. Costs already paid stay on record.
#[utoipa::path(
    delete,
    path = "/api/v1/projects/{project_id}",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses(
        (status = 204),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn delete_project(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let org = current_org()?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let found: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM projects WHERE id = $1 AND organization_id = $2 FOR UPDATE",
    )
    .bind(project_id)
    .bind(org)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    if found.is_none() {
        return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
    }
    let videos: Vec<Uuid> =
        sqlx::query_scalar("SELECT id FROM videos WHERE project_id = $1 AND organization_id = $2")
            .bind(project_id)
            .bind(org)
            .fetch_all(&mut *tx)
            .await
            .map_err(db_err)?;
    let mut files = delete_videos(&mut tx, org, &videos).await?;
    let cast: Vec<String> = sqlx::query_scalar(
        "DELETE FROM assets WHERE project_id = $1 AND organization_id = $2 RETURNING storage_key",
    )
    .bind(project_id)
    .bind(org)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_err)?;
    files.extend(cast);
    sqlx::query("DELETE FROM projects WHERE id = $1 AND organization_id = $2")
        .bind(project_id)
        .bind(org)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    tx.commit().await.map_err(db_err)?;
    remove_files(&state.storage, files).await;
    Ok(StatusCode::NO_CONTENT)
}

/// Every identity version of a project.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/identity",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = [IdentityVersionResponse]))
)]
pub(super) async fn list_identity_versions(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<IdentityVersionResponse>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT * FROM project_identity_versions
        WHERE project_id = $1 AND organization_id = $2
        ORDER BY version_num DESC
        LIMIT 100
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct PreviewVoiceRequest {
    /// At most 200 characters.
    pub text: String,
    /// Empty fields use the server's default voice.
    pub provider: Option<String>,
    pub model_id: Option<String>,
    pub voice_id: Option<String>,
    /// A character of a story, spoken by the built-in voices. It wins over the fields above.
    pub character: Option<Voice>,
    #[serde(default)]
    pub pronunciation_rules: Vec<(String, String)>,
}

/// Speaks one short line, so a voice can be judged before an episode is recorded with it.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/voice-preview",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = PreviewVoiceRequest,
    responses(
        (status = 200, body = Vec<u8>, content_type = "audio/mpeg"),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 502, body = ErrorBody)
    )
)]
pub(super) async fn preview_voice(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<PreviewVoiceRequest>,
) -> Result<Response, ApiError> {
    let text = req.text.trim();
    if text.is_empty() || text.chars().count() > MAX_PREVIEW_CHARS {
        return Err(MotiveboxError::Validation(format!(
            "write between 1 and {MAX_PREVIEW_CHARS} characters to listen to"
        ))
        .into());
    }
    let language: String =
        sqlx::query_scalar("SELECT language FROM projects WHERE id = $1 AND organization_id = $2")
            .bind(project_id)
            .bind(current_org()?)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?
            .ok_or_else(|| MotiveboxError::NotFound(format!("project {project_id} not found")))?;

    let routing = &state.config().providers.routing.voice;
    let voice_ref = match &req.character {
        Some(sound) => ProviderVoiceRef {
            provider: BUILT_IN_VOICE.to_string(),
            model_id: MODEL.to_string(),
            voice_id: sound.voice.clone(),
        },
        None => routing.voice(
            req.provider.as_deref(),
            req.model_id.as_deref(),
            req.voice_id.as_deref(),
        ),
    };
    let lines = match req.character {
        Some(sound) => vec![SpokenLine {
            text: text.to_string(),
            voice_id: sound.voice,
            pitch: sound.pitch,
            speed: f32::from(sound.pace) / 100.0,
            pause_ms: 0,
        }],
        None => vec![],
    };
    let org = current_org()?;
    let quote = Plan::load(&state.config(), &state.pool, org)
        .await?
        .quote_voice(
            &voice_ref.provider,
            BillableOperation::VoicePreview {
                tier: voice_tier(&voice_ref.model_id),
            },
        );
    quote.check_provider()?;
    let providers = state.providers.registry(org, quote.billing_mode).await?;
    let voice = providers.voice_tts(&voice_ref.provider)?;
    let spent = spend(&state.pool, org, "voice_preview", None, quote.charge).await?;
    let spoken = voice
        .synthesize(TtsRequest {
            voice: voice_ref,
            text: text.to_string(),
            language,
            speed: None,
            lines,
            pronunciation_rules: req.pronunciation_rules,
        })
        .await?;
    spent.keep();
    sqlx::query(
        r#"
        INSERT INTO usage_cost_events (
            id, organization_id, capability, provider, model, billing_mode, input_units, actual_usd_cost
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(current_org()?)
    .bind(CapabilityKind::VoiceTts.as_str())
    .bind(&spoken.provider)
    .bind(&spoken.model)
    .bind(providers.billing().as_str())
    .bind(spoken.char_count as i64)
    .bind(spoken.usd_cost)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    Ok((
        [(header::CONTENT_TYPE, spoken.mime_type)],
        spoken.audio_bytes,
    )
        .into_response())
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateCharacterRequest {
    pub name: Option<String>,
    /// `host` or `supporting`. A project has one host, so this demotes the previous one.
    pub role: Option<String>,
    pub traits_json: Option<serde_json::Value>,
}

/// Changes a character's name, role or traits.
#[utoipa::path(
    patch,
    path = "/api/v1/projects/{project_id}/characters/{character_id}",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("character_id" = Uuid, Path, description = "Character UUID")
    ),
    request_body = UpdateCharacterRequest,
    responses(
        (status = 200, body = CharacterResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn update_character(
    State(state): State<AppState>,
    Path((project_id, character_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<UpdateCharacterRequest>,
) -> Result<Json<CharacterResponse>, ApiError> {
    if req.name.as_deref().is_some_and(|n| n.trim().is_empty()) {
        return Err(
            MotiveboxError::Validation("character name cannot be empty".to_string()).into(),
        );
    }
    if !matches!(req.role.as_deref(), None | Some("host" | "supporting")) {
        return Err(
            MotiveboxError::Validation("role is either host or supporting".to_string()).into(),
        );
    }
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let row: CharacterResponse = sqlx::query_as(
        r#"
        UPDATE characters
        SET name = COALESCE($4, name),
            role = COALESCE($5, role),
            traits_json = COALESCE($6, traits_json),
            version_num = version_num + 1,
            updated_at = NOW()
        WHERE id = $1 AND project_id = $2 AND organization_id = $3
        RETURNING *
        "#,
    )
    .bind(character_id)
    .bind(project_id)
    .bind(current_org()?)
    .bind(req.name.as_deref().map(str::trim))
    .bind(&req.role)
    .bind(&req.traits_json)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("character {character_id} not found")))?;
    if req.role.as_deref() == Some("host") {
        sqlx::query(
            "UPDATE characters SET role = 'supporting' WHERE project_id = $1 AND organization_id = $2 AND id <> $3 AND role = 'host'",
        )
        .bind(project_id)
        .bind(current_org()?)
        .bind(character_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(Json(row.with_sprite_urls(&state.storage)))
}

/// Removes a character from the cast. Its drawings stay, because finished episodes still show them.
#[utoipa::path(
    delete,
    path = "/api/v1/projects/{project_id}/characters/{character_id}",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("character_id" = Uuid, Path, description = "Character UUID")
    ),
    responses((status = 204), (status = 404, body = ErrorBody))
)]
pub(super) async fn delete_character(
    State(state): State<AppState>,
    Path((project_id, character_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let deleted = sqlx::query(
        "DELETE FROM characters WHERE id = $1 AND project_id = $2 AND organization_id = $3",
    )
    .bind(character_id)
    .bind(project_id)
    .bind(current_org()?)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    if deleted.rows_affected() == 0 {
        return Err(MotiveboxError::NotFound(format!("character {character_id} not found")).into());
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Draws the character once per expression. The drawings wait as drafts until they are kept.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/characters/{character_id}/drawings",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("character_id" = Uuid, Path, description = "Character UUID")
    ),
    responses(
        (status = 202, body = JobRecord),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn draw_character(
    State(state): State<AppState>,
    Path((project_id, character_id)): Path<(Uuid, Uuid)>,
) -> Result<(StatusCode, Json<JobRecord>), ApiError> {
    let busy: Option<bool> = sqlx::query_scalar(
        r#"
        SELECT EXISTS (
            SELECT 1 FROM jobs
            WHERE organization_id = c.organization_id AND stage = 'character_sheet'
              AND status IN ('queued', 'running') AND payload_json->>'character_id' = c.id::TEXT
        )
        FROM characters c
        WHERE c.id = $1 AND c.project_id = $2 AND c.organization_id = $3
        "#,
    )
    .bind(character_id)
    .bind(project_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    match busy {
        None => {
            return Err(
                MotiveboxError::NotFound(format!("character {character_id} not found")).into(),
            );
        }
        Some(true) => {
            return Err(MotiveboxError::Conflict(
                "this character is being drawn already".to_string(),
            )
            .into());
        }
        Some(false) => {}
    }
    let org = current_org()?;
    let plan = Plan::load(&state.config(), &state.pool, org).await?;
    check_limit(&state, &plan, Resource::File).await?;
    let job = state
        .jobs
        .enqueue(EnqueueJobRequest {
            organization_id: org,
            video_id: None,
            stage: JobStage::CharacterSheet,
            priority: plan.priority(),
            quote: character_quote(&state, &plan),
            idempotency_key: format!("character:{character_id}:{}", Uuid::now_v7()),
            payload_json: json!({ "character_id": character_id }),
            max_attempts: 3,
        })
        .await?;
    Ok((StatusCode::ACCEPTED, Json(job)))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct KeepDrawingsRequest {
    /// Expressions to keep. The other drafts are discarded.
    pub keep: Vec<String>,
}

/// Keeps the chosen drafts as the drawings of the character.
#[utoipa::path(
    put,
    path = "/api/v1/projects/{project_id}/characters/{character_id}/drawings",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("character_id" = Uuid, Path, description = "Character UUID")
    ),
    request_body = KeepDrawingsRequest,
    responses((status = 200, body = CharacterResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn keep_drawings(
    State(state): State<AppState>,
    Path((project_id, character_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<KeepDrawingsRequest>,
) -> Result<Json<CharacterResponse>, ApiError> {
    let row: CharacterResponse = sqlx::query_as(
        r#"
        UPDATE characters
        SET approved_sprite_ids_json =
                CASE WHEN jsonb_typeof(approved_sprite_ids_json) = 'object'
                     THEN approved_sprite_ids_json ELSE '{}'::jsonb END
                || COALESCE((
                    SELECT jsonb_object_agg(key, value)
                    FROM jsonb_each(draft_sprite_ids_json)
                    WHERE key = ANY($4)
                ), '{}'::jsonb),
            draft_sprite_ids_json = '{}'::jsonb,
            version_num = version_num + 1,
            updated_at = NOW()
        WHERE id = $1 AND project_id = $2 AND organization_id = $3
        RETURNING *
        "#,
    )
    .bind(character_id)
    .bind(project_id)
    .bind(current_org()?)
    .bind(&req.keep)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("character {character_id} not found")))?;
    Ok(Json(row.with_sprite_urls(&state.storage)))
}
