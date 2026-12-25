//! Creative Learning inbox: suggestions for a Project Identity, and the creator's answers.

use std::collections::{HashMap, HashSet};

use axum::extract::{Path, State};
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::learning::{self, Edit, IdentityNow, IdentitySuggestion, SuggestionKind};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::types::Json as Jsonb;
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use super::db_err;
use super::identity::{
    CreateIdentityVersionRequest, IdentityVersionResponse, insert_identity_version, lock_project,
};
use crate::auth::Account;
use crate::tenancy::{as_system, current_org};
use crate::{ApiError, AppState};

const ANSWERS_SHOWN: i64 = 20;

#[derive(Debug, Serialize, ToSchema)]
pub struct SuggestionInbox {
    pub open: Vec<IdentitySuggestion>,
    pub answered: Vec<AnsweredSuggestion>,
    /// Recent episodes with edits. Fewer than `episodes_needed` cannot show a habit yet.
    pub episodes_seen: i64,
    pub episodes_needed: i64,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AnsweredSuggestion {
    pub id: Uuid,
    pub accepted: bool,
    #[sqlx(rename = "suggestion_json")]
    #[schema(value_type = IdentitySuggestion)]
    pub suggestion: Jsonb<IdentitySuggestion>,
    /// The identity version that took it over.
    pub version_num: Option<i32>,
    #[serde(skip)]
    pub answered_by: Option<Uuid>,
    #[sqlx(skip)]
    pub answered_by_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// What Motivebox learned from the creator's edits.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/suggestions",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = SuggestionInbox), (status = 404, body = ErrorBody))
)]
pub(super) async fn list_suggestions(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<SuggestionInbox>, ApiError> {
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    let identity = latest_identity(&mut conn, project_id).await?;
    let edits = recent_edits(&mut conn, project_id).await?;
    let open = open_suggestions(&mut conn, project_id, &identity, &edits).await?;
    let mut answered: Vec<AnsweredSuggestion> = sqlx::query_as(
        r#"
        SELECT a.id, a.accepted, a.suggestion_json, i.version_num, a.answered_by, a.created_at
        FROM identity_suggestion_answers a
        LEFT JOIN project_identity_versions i ON i.id = a.identity_version_id
        WHERE a.project_id = $1 AND a.organization_id = $2
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT $3
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .bind(ANSWERS_SHOWN)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    drop(conn);
    let people: Vec<Uuid> = answered.iter().filter_map(|a| a.answered_by).collect();
    if !people.is_empty() {
        // Names of accounts are outside of what a workspace may read itself.
        let names: HashMap<Uuid, String> = as_system(
            sqlx::query_as("SELECT id, name FROM users WHERE id = ANY($1)")
                .bind(&people)
                .fetch_all(&state.pool),
        )
        .await
        .map_err(db_err)?
        .into_iter()
        .collect();
        for answer in &mut answered {
            answer.answered_by_name = answer.answered_by.and_then(|id| names.get(&id).cloned());
        }
    }
    let episodes: HashSet<_> = edits.iter().map(|e| e.video_id).collect();
    Ok(Json(SuggestionInbox {
        open,
        answered,
        episodes_seen: episodes.len() as i64,
        episodes_needed: learning::MIN_EPISODES as i64,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct AnswerSuggestionsRequest {
    #[serde(default)]
    pub accept: Vec<AcceptedSuggestion>,
    /// Keys of suggestions that do not fit this project.
    #[serde(default)]
    pub dismiss: Vec<String>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct AcceptedSuggestion {
    pub key: String,
    /// The creator's own wording of a rule or a last line.
    pub text: Option<String>,
}

/// Everything accepted together becomes one new identity version. Episodes made before keep theirs.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/suggestions/answers",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = AnswerSuggestionsRequest,
    responses(
        (status = 200, body = IdentityVersionResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn answer_suggestions(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<AnswerSuggestionsRequest>,
) -> Result<Json<IdentityVersionResponse>, ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    lock_project(&mut tx, project_id).await?;
    let mut identity = latest_identity(&mut tx, project_id).await?;
    let edits = recent_edits(&mut tx, project_id).await?;
    let mut open: HashMap<String, IdentitySuggestion> =
        open_suggestions(&mut tx, project_id, &identity, &edits)
            .await?
            .into_iter()
            .map(|s| (s.key.clone(), s))
            .collect();
    let mut take = |key: &str| {
        open.remove(key).ok_or_else(|| {
            MotiveboxError::Conflict(
                "this suggestion is no longer open, look at the list again".to_string(),
            )
        })
    };

    let mut now = identity_now(&identity);
    let mut answers = Vec::new();
    for accepted in &req.accept {
        let mut suggestion = take(&accepted.key)?;
        learning::apply(&mut now, &suggestion, accepted.text.as_deref())
            .map_err(|err| MotiveboxError::Validation(err.to_string()))?;
        let worded = matches!(
            suggestion.kind,
            SuggestionKind::ScriptRule | SuggestionKind::SceneRule | SuggestionKind::SignOff
        );
        if let Some(text) = accepted.text.as_deref().map(str::trim)
            && worded
            && !text.is_empty()
        {
            suggestion.proposed = json!(text);
        }
        answers.push((true, suggestion));
    }
    for key in &req.dismiss {
        answers.push((false, take(key)?));
    }

    if !req.accept.is_empty() {
        let next = CreateIdentityVersionRequest {
            style_bible_json: now.style,
            voice_bible_json: identity.voice_bible_json,
            storytelling_bible_json: now.storytelling,
            content_rules_json: Some(now.rules),
            locks_json: Some(identity.locks_json),
        };
        identity = insert_identity_version(&mut tx, project_id, &next).await?;
    }
    for (accepted, suggestion) in answers {
        sqlx::query(
            r#"
            INSERT INTO identity_suggestion_answers (
                id, organization_id, project_id, suggestion_key, accepted, suggestion_json,
                identity_version_id, answered_by
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            "#,
        )
        .bind(Uuid::now_v7())
        .bind(current_org()?)
        .bind(project_id)
        .bind(&suggestion.key)
        .bind(accepted)
        .bind(json!(suggestion))
        .bind(accepted.then_some(identity.id))
        .bind(account.as_ref().map(|a| a.user_id))
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(Json(identity))
}

fn identity_now(identity: &IdentityVersionResponse) -> IdentityNow {
    IdentityNow {
        style: identity.style_bible_json.clone(),
        storytelling: identity.storytelling_bible_json.clone(),
        rules: identity.content_rules_json.clone(),
    }
}

async fn latest_identity(
    conn: &mut PgConnection,
    project_id: Uuid,
) -> Result<IdentityVersionResponse, ApiError> {
    sqlx::query_as(
        r#"
        SELECT * FROM project_identity_versions
        WHERE project_id = $1 AND organization_id = $2
        ORDER BY version_num DESC LIMIT 1
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_optional(conn)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("project {project_id} not found")).into())
}

type EditRow = (Uuid, String, DateTime<Utc>, String, Value, Value);

async fn recent_edits(conn: &mut PgConnection, project_id: Uuid) -> Result<Vec<Edit>, ApiError> {
    let rows: Vec<EditRow> = sqlx::query_as(
        r#"
        WITH recent AS (
            SELECT v.id, v.title, v.created_at FROM videos v
            WHERE v.project_id = $1 AND v.organization_id = $2
              AND EXISTS (SELECT 1 FROM creative_learning_events e WHERE e.video_id = v.id)
            ORDER BY v.created_at DESC
            LIMIT $3
        )
        SELECT r.id, r.title, r.created_at, e.field, e.before_json, e.after_json
        FROM recent r JOIN creative_learning_events e ON e.video_id = r.id
        ORDER BY e.field
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .bind(learning::EPISODES_COMPARED as i64)
    .fetch_all(conn)
    .await
    .map_err(db_err)?;
    Ok(rows
        .into_iter()
        .map(
            |(video_id, video_title, video_created_at, field, before, after)| Edit {
                video_id,
                video_title,
                video_created_at,
                field,
                before,
                after,
            },
        )
        .collect())
}

async fn open_suggestions(
    conn: &mut PgConnection,
    project_id: Uuid,
    identity: &IdentityVersionResponse,
    edits: &[Edit],
) -> Result<Vec<IdentitySuggestion>, ApiError> {
    let answered: Vec<(String, DateTime<Utc>)> = sqlx::query_as(
        r#"
        SELECT suggestion_key, MAX(created_at) FROM identity_suggestion_answers
        WHERE project_id = $1 AND organization_id = $2
        GROUP BY suggestion_key
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_all(conn)
    .await
    .map_err(db_err)?;
    let mut open = learning::suggest(
        edits,
        &identity_now(identity),
        &answered.into_iter().collect(),
    );
    let look_locked = identity.locks_json.get("enforce_palette") == Some(&json!(true));
    open.retain(|s| !(look_locked && s.kind == SuggestionKind::Look));
    Ok(open)
}
