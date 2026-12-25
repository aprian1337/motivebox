//! Topic ideas of a project: look for them, keep or dismiss them, and make an episode from one.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use motivebox_core::credits::BillableOperation;
use motivebox_core::domain::{AspectRatio, JobStage, VideoStage};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::levels::{Level, Work};
use motivebox_core::topic_ideas::TopicIdea;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use sqlx::types::Json as Jsonb;
use utoipa::ToSchema;
use uuid::Uuid;

use super::{CreateVideoRequest, VideoResponse, db_err, insert_video};
use crate::billing::Plan;
use crate::ideas::Look;
use crate::jobs::{EnqueueJobRequest, JobRecord};
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const IDEAS_SHOWN: i64 = 90;
const MAX_WISH_CHARS: usize = 300;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type, ToSchema)]
#[serde(rename_all = "snake_case")]
#[sqlx(type_name = "TEXT", rename_all = "snake_case")]
pub enum IdeaStatus {
    Open,
    Kept,
    Dismissed,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct IdeaResponse {
    pub id: Uuid,
    /// Ideas of one search share it.
    pub job_id: Option<Uuid>,
    pub status: IdeaStatus,
    /// The episode made from it.
    pub video_id: Option<Uuid>,
    #[sqlx(rename = "idea_json")]
    #[schema(value_type = TopicIdea)]
    pub idea: Jsonb<TopicIdea>,
    pub created_at: DateTime<Utc>,
}

/// The newest search for ideas.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct IdeaSearch {
    pub id: Uuid,
    pub status: String,
    pub progress_pct: i16,
    pub last_error: Option<String>,
    pub wish: Option<String>,
    /// What it looks up. Empty until that is decided.
    #[schema(value_type = Vec<Look>)]
    pub looks: Jsonb<Vec<Look>>,
    /// Searches that are done.
    pub looked: i64,
    pub sources: i64,
    /// How clever the model was.
    #[schema(value_type = Option<Level>)]
    pub level: Option<String>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct IdeaBoard {
    /// Newest search first, and the best of each search first.
    pub ideas: Vec<IdeaResponse>,
    pub search: Option<IdeaSearch>,
}

/// The topics that were found for a project, and how the newest search is doing.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/ideas",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = IdeaBoard))
)]
pub(super) async fn list_ideas(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<IdeaBoard>, ApiError> {
    let org = current_org()?;
    let known: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM projects WHERE id = $1 AND organization_id = $2")
            .bind(project_id)
            .bind(org)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if known.is_none() {
        return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
    }
    let ideas = sqlx::query_as(
        r#"
        SELECT id, job_id, status, video_id, idea_json, created_at FROM topic_ideas
        WHERE project_id = $1 AND organization_id = $2
        ORDER BY created_at DESC, potential DESC, id
        LIMIT $3
        "#,
    )
    .bind(project_id)
    .bind(org)
    .bind(IDEAS_SHOWN)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let search = sqlx::query_as(
        r#"
        SELECT id, status, progress_pct, last_error, payload_json->>'wish' AS wish, payload_json->>'level' AS level,
               COALESCE(checkpoint_json->'looks', '[]') AS looks,
               (SELECT COUNT(*) FROM jsonb_object_keys(checkpoint_json) k WHERE k LIKE 'look\_%') AS looked,
               (SELECT COALESCE(SUM(jsonb_array_length(value->'sources')), 0)::BIGINT
                FROM jsonb_each(checkpoint_json) WHERE key LIKE 'look\_%') AS sources,
               updated_at
        FROM jobs
        WHERE organization_id = $2 AND stage = 'topic_ideas' AND payload_json->>'project_id' = $1::TEXT
        ORDER BY created_at DESC LIMIT 1
        "#,
    )
    .bind(project_id)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(IdeaBoard { ideas, search }))
}

#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct FindIdeasRequest {
    /// A topic, a mood or a question to start from. Without it the project decides.
    pub wish: Option<String>,
    /// How clever the model is that looks for them. The usual one when it is left out.
    pub level: Option<Level>,
}

/// Looks around the web for topics that fit the project.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/ideas",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = FindIdeasRequest,
    responses(
        (status = 202, body = JobRecord),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn find_ideas(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<FindIdeasRequest>,
) -> Result<(StatusCode, Json<JobRecord>), ApiError> {
    let wish = req.wish.as_deref().map(str::trim).filter(|w| !w.is_empty());
    if wish.is_some_and(|w| w.chars().count() > MAX_WISH_CHARS) {
        return Err(MotiveboxError::Validation(format!(
            "keep it under {MAX_WISH_CHARS} characters"
        ))
        .into());
    }
    let org = current_org()?;
    let project: Option<(bool, bool)> = sqlx::query_as(
        r#"
        SELECT p.archived_at IS NOT NULL, EXISTS (
            SELECT 1 FROM jobs
            WHERE organization_id = p.organization_id AND stage = 'topic_ideas'
              AND status IN ('queued', 'running') AND payload_json->>'project_id' = p.id::TEXT
        )
        FROM projects p WHERE p.id = $1 AND p.organization_id = $2
        "#,
    )
    .bind(project_id)
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    match project {
        None => {
            return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
        }
        Some((true, _)) => {
            return Err(MotiveboxError::PaymentRequired(
                "this project is archived, make it active to find topics".to_string(),
            )
            .into());
        }
        Some((_, true)) => {
            return Err(MotiveboxError::Conflict("already looking for topics".to_string()).into());
        }
        Some((false, false)) => {}
    }
    let config = state.config();
    let routing = &config.providers.routing;
    let plan = Plan::load(&config, &state.pool, org).await?;
    let level = plan.level(
        req.level
            .unwrap_or_else(|| routing.usual_level(Work::Ideas)),
    );
    let job = state
        .jobs
        .enqueue(EnqueueJobRequest {
            organization_id: org,
            video_id: None,
            stage: JobStage::TopicIdeas,
            priority: plan.priority(),
            quote: plan.quote_work(
                routing,
                Work::Ideas,
                Some(level),
                BillableOperation::TopicIdeas,
            ),
            idempotency_key: format!("ideas:{project_id}:{}", Uuid::now_v7()),
            payload_json: json!({ "project_id": project_id, "wish": wish, "level": level }),
            max_attempts: 3,
        })
        .await?;
    Ok((StatusCode::ACCEPTED, Json(job)))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct AnswerIdeaRequest {
    pub status: IdeaStatus,
}

/// Keeps or dismisses an idea, or opens it again. The next search takes the answers into account.
#[utoipa::path(
    put,
    path = "/api/v1/projects/{project_id}/ideas/{idea_id}",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("idea_id" = Uuid, Path, description = "Idea UUID")
    ),
    request_body = AnswerIdeaRequest,
    responses((status = 200, body = IdeaResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn answer_idea(
    State(state): State<AppState>,
    Path((project_id, idea_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<AnswerIdeaRequest>,
) -> Result<Json<IdeaResponse>, ApiError> {
    let idea = sqlx::query_as(
        r#"
        UPDATE topic_ideas SET status = $4, updated_at = NOW()
        WHERE id = $1 AND project_id = $2 AND organization_id = $3
        RETURNING id, job_id, status, video_id, idea_json, created_at
        "#,
    )
    .bind(idea_id)
    .bind(project_id)
    .bind(current_org()?)
    .bind(req.status)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("idea {idea_id} not found")))?;
    Ok(Json(idea))
}

/// Makes an episode that starts with the idea's brief and the sources it came from.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/ideas/{idea_id}/episode",
    params(
        ("project_id" = Uuid, Path, description = "Project UUID"),
        ("idea_id" = Uuid, Path, description = "Idea UUID")
    ),
    responses(
        (status = 201, body = VideoResponse),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn make_episode(
    State(state): State<AppState>,
    Path((project_id, idea_id)): Path<(Uuid, Uuid)>,
) -> Result<(StatusCode, Json<VideoResponse>), ApiError> {
    type Row = (Jsonb<TopicIdea>, Option<Uuid>, String, Uuid);
    let org = current_org()?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let row: Option<Row> = sqlx::query_as(
        r#"
        SELECT t.idea_json, t.video_id, p.default_aspect_ratio,
               (SELECT id FROM project_identity_versions
                WHERE project_id = p.id ORDER BY version_num DESC LIMIT 1)
        FROM topic_ideas t JOIN projects p ON p.id = t.project_id
        WHERE t.id = $1 AND t.project_id = $2 AND t.organization_id = $3
        FOR UPDATE OF t
        "#,
    )
    .bind(idea_id)
    .bind(project_id)
    .bind(org)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let (Jsonb(idea), made, aspect, identity_version_id) =
        row.ok_or_else(|| MotiveboxError::NotFound(format!("idea {idea_id} not found")))?;
    if made.is_some() {
        return Err(MotiveboxError::Conflict(
            "this idea already has an episode, open that one".to_string(),
        )
        .into());
    }
    let request = CreateVideoRequest {
        project_id,
        identity_version_id,
        title: idea.title.clone(),
        topic_brief: idea.brief(),
        aspect_ratio: serde_json::from_value::<AspectRatio>(json!(aspect)).ok(),
        target_duration_sec: Some(idea.length_sec),
    };
    let mut video = insert_video(&mut tx, &request).await?;
    // Without a single source the episode still needs its own research.
    if !idea.sources.is_empty() {
        sqlx::query(
            r#"
            INSERT INTO video_versions (id, organization_id, video_id, version_num, research_json, hook_options_json)
            VALUES ($1, $2, $3, 1, $4, '[]')
            "#,
        )
        .bind(Uuid::now_v7())
        .bind(org)
        .bind(video.id)
        .bind(json!({
            "provider": "topic_ideas",
            "summary": idea.notes(),
            "sources": idea.sources
        }))
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        video = sqlx::query_as(
            "UPDATE videos SET current_stage = $3 WHERE id = $1 AND organization_id = $2 RETURNING *",
        )
        .bind(video.id)
        .bind(org)
        .bind(VideoStage::ResearchReady.as_str())
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    sqlx::query(
        "UPDATE topic_ideas SET video_id = $3, status = 'kept', updated_at = NOW() WHERE id = $1 AND organization_id = $2",
    )
    .bind(idea_id)
    .bind(org)
    .bind(video.id)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    tx.commit().await.map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(video)))
}
