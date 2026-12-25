//! Showing an episode to people without an account, and collecting what they say about it.
//!
//! Whoever has the link sees the scenes as they are saved now, never the script, the research or the
//! prompts, and can leave notes. The address holds the id of the link and a signature of it, so it can
//! be shown again at any time and only guessed by someone who has the server's secret.

use std::collections::BTreeMap;

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::scene_dsl::SceneDocumentV1;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::db_err;
use super::production::require_video;
use crate::auth::Account;
use crate::email::{self, Header, Message};
use crate::productions::latest_version;
use crate::security::HmacSigner;
use crate::tenancy::{as_system, as_tenant, current_org};
use crate::{ApiError, AppState};

const MAX_NOTES: i64 = 500;
/// What strangers can write about one episode in ten minutes, all together.
const MAX_RECENT_NOTES: i64 = 40;
const SIGNATURE_CHARS: usize = 32;

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_review))
        .routes(routes!(open_review_link, close_review_link))
        .routes(routes!(add_note))
        .routes(routes!(resolve_note, delete_note))
        .routes(routes!(watch))
        .routes(routes!(leave_note))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, sqlx::Type, ToSchema)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum NoteKind {
    Note,
    Approved,
}

impl NoteKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Note => "note",
            Self::Approved => "approved",
        }
    }
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ReviewNote {
    pub id: Uuid,
    pub author: String,
    /// Written by someone in the workspace.
    pub from_team: bool,
    /// `note` or `approved`.
    pub kind: String,
    pub body: String,
    pub at_ms: Option<i32>,
    /// The scenes changed after this was written.
    pub outdated: bool,
    pub resolved_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ReviewResponse {
    pub link: Option<ReviewLink>,
    pub notes: Vec<ReviewNote>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ReviewLink {
    pub url: String,
    pub created_at: DateTime<Utc>,
    pub last_opened_at: Option<DateTime<Utc>>,
}

/// What someone with the link sees.
#[derive(Debug, Serialize, ToSchema)]
pub struct SharedEpisode {
    pub title: String,
    pub workspace_name: String,
    pub scene_document: SceneDocumentV1,
    pub scene_revision: i32,
    pub asset_urls: BTreeMap<Uuid, String>,
    pub notes: Vec<ReviewNote>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct AddNoteRequest {
    pub body: String,
    pub at_ms: Option<i32>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ResolveNoteRequest {
    pub resolved: bool,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct LeaveNoteRequest {
    pub author: String,
    pub kind: NoteKind,
    /// May be empty for an approval.
    pub body: String,
    pub at_ms: Option<i32>,
    /// The version that was on screen.
    pub scene_revision: i32,
}

fn token_of(signer: &HmacSigner, id: Uuid) -> String {
    let signature = signer.sign_bytes(format!("review:{id}").as_bytes());
    format!("{}{}", id.simple(), &signature[..SIGNATURE_CHARS])
}

fn link_id_in(signer: &HmacSigner, token: &str) -> Option<Uuid> {
    let id = Uuid::parse_str(token.get(..32)?).ok()?;
    let expected = token_of(signer, id);
    // Compares signatures of both, which takes as long for a near miss as for a far one.
    signer
        .verify_bytes(token.as_bytes(), &signer.sign_bytes(expected.as_bytes()))
        .is_ok()
        .then_some(id)
}

fn check_body(body: &str, required: bool) -> Result<String, ApiError> {
    let body = body.trim();
    if required && body.is_empty() {
        return Err(MotiveboxError::Validation("write a note first".to_string()).into());
    }
    if body.chars().count() > 2000 {
        return Err(
            MotiveboxError::Validation("keep a note under 2,000 characters".to_string()).into(),
        );
    }
    Ok(body.to_string())
}

async fn notes_of(state: &AppState, video_id: Uuid) -> Result<Vec<ReviewNote>, ApiError> {
    let notes = sqlx::query_as(
        r#"
        SELECT n.id, n.author, n.user_id IS NOT NULL AS from_team, n.kind, n.body, n.at_ms,
               n.scene_revision < COALESCE((
                   SELECT scene_dsl_revision FROM video_versions
                   WHERE video_id = n.video_id ORDER BY version_num DESC LIMIT 1
               ), 0) AS outdated,
               n.resolved_at, n.created_at
        FROM review_notes n
        WHERE n.video_id = $1 AND n.organization_id = $2
        ORDER BY n.created_at
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(notes)
}

async fn review_of(state: &AppState, video_id: Uuid) -> Result<Json<ReviewResponse>, ApiError> {
    type Row = (Uuid, DateTime<Utc>, Option<DateTime<Utc>>);
    let row: Option<Row> = sqlx::query_as(
        "SELECT id, created_at, last_opened_at FROM review_links WHERE video_id = $1 AND organization_id = $2",
    )
    .bind(video_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    let link = row.map(|(id, created_at, last_opened_at)| ReviewLink {
        url: format!(
            "{}/review/{}",
            state.config().public_base_url,
            token_of(&state.media_signer, id)
        ),
        created_at,
        last_opened_at,
    });
    Ok(Json(ReviewResponse {
        link,
        notes: notes_of(state, video_id).await?,
    }))
}

/// The review link of an episode and its notes.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/review",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = ReviewResponse), (status = 404, body = ErrorBody))
)]
async fn get_review(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<ReviewResponse>, ApiError> {
    require_video(&state, video_id).await?;
    review_of(&state, video_id).await
}

/// Opens the link of an episode, or gives the one that is open.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/review/link",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses(
        (status = 200, body = ReviewResponse),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn open_review_link(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<ReviewResponse>, ApiError> {
    let org = current_org()?;
    require_video(&state, video_id).await?;
    let version = latest_version(&state.pool, org, video_id).await?;
    if version.is_none_or(|v| v.scene_dsl_json.is_none()) {
        return Err(MotiveboxError::Conflict(
            "plan the scenes first, there is nothing to watch yet".to_string(),
        )
        .into());
    }
    sqlx::query(
        r#"
        INSERT INTO review_links (id, organization_id, video_id, created_by) VALUES ($1, $2, $3, $4)
        ON CONFLICT (video_id) DO NOTHING
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(org)
    .bind(video_id)
    .bind(account.map(|Extension(a)| a.user_id))
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    review_of(&state, video_id).await
}

/// Closes the link. The notes stay, and opening it again makes a new address.
#[utoipa::path(
    delete,
    path = "/api/v1/videos/{video_id}/review/link",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = ReviewResponse), (status = 404, body = ErrorBody))
)]
async fn close_review_link(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<ReviewResponse>, ApiError> {
    require_video(&state, video_id).await?;
    sqlx::query("DELETE FROM review_links WHERE video_id = $1 AND organization_id = $2")
        .bind(video_id)
        .bind(current_org()?)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    review_of(&state, video_id).await
}

struct NewNote<'a> {
    video_id: Uuid,
    user_id: Option<Uuid>,
    author: &'a str,
    kind: NoteKind,
    body: &'a str,
    at_ms: Option<i32>,
    /// None for the version that is saved now.
    scene_revision: Option<i32>,
}

async fn store_note(conn: &mut sqlx::PgConnection, note: NewNote<'_>) -> Result<Uuid, ApiError> {
    let id = Uuid::now_v7();
    sqlx::query(
        r#"
        INSERT INTO review_notes
            (id, organization_id, video_id, user_id, author, kind, body, at_ms, scene_revision)
        SELECT $1, $2, $3, $4, $5, $6, $7, $8, LEAST(COALESCE($9, now.revision), now.revision)
        FROM (SELECT COALESCE((
            SELECT scene_dsl_revision FROM video_versions
            WHERE video_id = $3 ORDER BY version_num DESC LIMIT 1
        ), 0) AS revision) now
        "#,
    )
    .bind(id)
    .bind(current_org()?)
    .bind(note.video_id)
    .bind(note.user_id)
    .bind(note.author)
    .bind(note.kind.as_str())
    .bind(note.body)
    .bind(note.at_ms.map(|ms| ms.max(0)))
    .bind(note.scene_revision)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(id)
}

/// An answer from inside the workspace, which everyone with the link can read.
#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/review/notes",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = AddNoteRequest,
    responses(
        (status = 200, body = ReviewResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn add_note(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<AddNoteRequest>,
) -> Result<Json<ReviewResponse>, ApiError> {
    require_video(&state, video_id).await?;
    let body = check_body(&req.body, true)?;
    let user_id = account.map(|Extension(a)| a.user_id);
    let name: Option<String> = as_system(
        sqlx::query_scalar("SELECT name FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_optional(&state.pool),
    )
    .await
    .map_err(db_err)?;
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    store_note(
        &mut conn,
        NewNote {
            video_id,
            user_id,
            author: name.as_deref().unwrap_or("You"),
            kind: NoteKind::Note,
            body: &body,
            at_ms: req.at_ms,
            scene_revision: None,
        },
    )
    .await?;
    drop(conn);
    review_of(&state, video_id).await
}

/// Marks a note as done, or opens it again.
#[utoipa::path(
    put,
    path = "/api/v1/videos/{video_id}/review/notes/{note_id}",
    params(
        ("video_id" = Uuid, Path, description = "Video UUID"),
        ("note_id" = Uuid, Path, description = "Note UUID")
    ),
    request_body = ResolveNoteRequest,
    responses((status = 200, body = ReviewResponse), (status = 404, body = ErrorBody))
)]
async fn resolve_note(
    State(state): State<AppState>,
    Path((video_id, note_id)): Path<(Uuid, Uuid)>,
    Json(req): Json<ResolveNoteRequest>,
) -> Result<Json<ReviewResponse>, ApiError> {
    require_video(&state, video_id).await?;
    let changed = sqlx::query(
        r#"
        UPDATE review_notes SET resolved_at = CASE WHEN $4 THEN COALESCE(resolved_at, NOW()) END
        WHERE id = $1 AND video_id = $2 AND organization_id = $3
        "#,
    )
    .bind(note_id)
    .bind(video_id)
    .bind(current_org()?)
    .bind(req.resolved)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    if changed.rows_affected() == 0 {
        return Err(MotiveboxError::NotFound("this note is gone".to_string()).into());
    }
    review_of(&state, video_id).await
}

/// Deletes a note.
#[utoipa::path(
    delete,
    path = "/api/v1/videos/{video_id}/review/notes/{note_id}",
    params(
        ("video_id" = Uuid, Path, description = "Video UUID"),
        ("note_id" = Uuid, Path, description = "Note UUID")
    ),
    responses((status = 200, body = ReviewResponse), (status = 404, body = ErrorBody))
)]
async fn delete_note(
    State(state): State<AppState>,
    Path((video_id, note_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<ReviewResponse>, ApiError> {
    require_video(&state, video_id).await?;
    sqlx::query(
        "DELETE FROM review_notes WHERE id = $1 AND video_id = $2 AND organization_id = $3",
    )
    .bind(note_id)
    .bind(video_id)
    .bind(current_org()?)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    review_of(&state, video_id).await
}

#[derive(FromRow)]
struct SharedLink {
    id: Uuid,
    organization_id: Uuid,
    workspace_name: String,
    video_id: Uuid,
    title: String,
    created_by: Option<Uuid>,
}

/// The same answer for a link that was closed, never existed or belongs to a suspended workspace.
async fn find_link(state: &AppState, token: &str) -> Result<SharedLink, ApiError> {
    let closed = || {
        MotiveboxError::NotFound(
            "this link is closed, ask the person who sent it for a new one".to_string(),
        )
    };
    let id = link_id_in(&state.media_signer, token).ok_or_else(closed)?;
    let link = as_system(
        sqlx::query_as(
            r#"
            SELECT l.id, l.organization_id, o.name AS workspace_name, l.video_id, v.title, l.created_by
            FROM review_links l
            JOIN videos v ON v.id = l.video_id
            JOIN organizations o ON o.id = l.organization_id AND o.status = 'active'
            WHERE l.id = $1
            "#,
        )
        .bind(id)
        .fetch_optional(&state.pool),
    )
    .await
    .map_err(db_err)?;
    Ok(link.ok_or_else(closed)?)
}

/// The episode behind a link. Needs no account.
#[utoipa::path(
    get,
    path = "/api/v1/review/{token}",
    params(("token" = String, Path, description = "Last part of the review link")),
    responses((status = 200, body = SharedEpisode), (status = 404, body = ErrorBody))
)]
async fn watch(
    State(state): State<AppState>,
    Path(token): Path<String>,
) -> Result<Json<SharedEpisode>, ApiError> {
    let link = find_link(&state, &token).await?;
    let org = link.organization_id;
    as_tenant(org, async {
        let version = latest_version(&state.pool, org, link.video_id).await?;
        let (scenes, scene_revision) = version
            .and_then(|v| Some((v.scene_dsl_json?, v.scene_dsl_revision)))
            .ok_or_else(|| MotiveboxError::NotFound("this episode has no scenes".to_string()))?;
        let mut scene_document: SceneDocumentV1 =
            serde_json::from_value(scenes).map_err(|err| {
                MotiveboxError::Internal(format!("stored scene document is unreadable: {err}"))
            })?;
        for scene in &mut scene_document.scenes {
            scene.visual_prompt.clear();
        }
        let asset_urls = scene_document
            .referenced_assets()
            .into_iter()
            .map(|(_, id)| (id, state.storage.signed_media_path(org, id)))
            .collect();
        sqlx::query("UPDATE review_links SET last_opened_at = NOW() WHERE id = $1")
            .bind(link.id)
            .execute(&state.pool)
            .await
            .map_err(db_err)?;
        Ok(Json(SharedEpisode {
            title: link.title,
            workspace_name: link.workspace_name,
            scene_document,
            scene_revision,
            asset_urls,
            notes: notes_of(&state, link.video_id).await?,
        }))
    })
    .await
}

/// A note or an approval. Needs no account.
#[utoipa::path(
    post,
    path = "/api/v1/review/{token}/notes",
    params(("token" = String, Path, description = "Last part of the review link")),
    request_body = LeaveNoteRequest,
    responses(
        (status = 201, body = [ReviewNote]),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 429, body = ErrorBody)
    )
)]
async fn leave_note(
    State(state): State<AppState>,
    Path(token): Path<String>,
    Json(req): Json<LeaveNoteRequest>,
) -> Result<(StatusCode, Json<Vec<ReviewNote>>), ApiError> {
    let link = find_link(&state, &token).await?;
    let author = req.author.trim();
    if author.is_empty() || author.chars().count() > 60 {
        return Err(MotiveboxError::Validation("write your name first".to_string()).into());
    }
    let body = check_body(&req.body, req.kind == NoteKind::Note)?;
    as_tenant(link.organization_id, async {
        let (total, recent): (i64, i64) = sqlx::query_as(
            r#"
            SELECT COUNT(*), COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '10 minutes')
            FROM review_notes WHERE video_id = $1
            "#,
        )
        .bind(link.video_id)
        .fetch_one(&state.pool)
        .await
        .map_err(db_err)?;
        if total >= MAX_NOTES || recent >= MAX_RECENT_NOTES {
            return Err(ApiError::from(MotiveboxError::TooManyRequests(
                "there are many notes already, try again in ten minutes".to_string(),
            )));
        }
        let mut conn = state.pool.acquire().await.map_err(db_err)?;
        store_note(
            &mut conn,
            NewNote {
                video_id: link.video_id,
                user_id: None,
                author,
                kind: req.kind,
                body: &body,
                at_ms: req.at_ms,
                scene_revision: Some(req.scene_revision),
            },
        )
        .await
    })
    .await?;
    tell_owner(&state, &link, author, req.kind, &body).await?;
    let notes = as_tenant(link.organization_id, notes_of(&state, link.video_id)).await?;
    Ok((StatusCode::CREATED, Json(notes)))
}

/// Every approval by email, and notes at most once in six hours for an episode.
async fn tell_owner(
    state: &AppState,
    link: &SharedLink,
    author: &str,
    kind: NoteKind,
    body: &str,
) -> Result<(), ApiError> {
    as_system(async {
        let to: Option<String> = sqlx::query_scalar(
            r#"
            SELECT u.email FROM users u JOIN organization_members m ON m.user_id = u.id
            WHERE u.id = $1 AND m.organization_id = $2
            "#,
        )
        .bind(link.created_by)
        .bind(link.organization_id)
        .fetch_optional(&state.pool)
        .await
        .map_err(db_err)?;
        let Some(to) = to else { return Ok(()) };
        let title = &link.title;
        let (subject, dedupe_key) = match kind {
            NoteKind::Note => (
                format!("New notes on \"{title}\""),
                format!("review:{}:{}", link.id, Utc::now().timestamp() / (6 * 3600)),
            ),
            NoteKind::Approved => (
                format!("{author} approved \"{title}\""),
                format!("review:{}", Uuid::now_v7()),
            ),
        };
        let mut paragraphs = vec![];
        if !body.is_empty() {
            paragraphs.push(format!("{author} wrote: {body}"));
        }
        if kind == NoteKind::Note {
            paragraphs
                .push("More notes may follow. You find all of them in the editor.".to_string());
        }
        let mut conn = state.pool.acquire().await.map_err(db_err)?;
        email::queue(
            &mut conn,
            Message {
                organization_id: Some(link.organization_id),
                kind: "review",
                site: &state.config().public_base_url,
                header: match kind {
                    NoteKind::Note => Header::Notes,
                    NoteKind::Approved => Header::Approved,
                },
                to: &to,
                subject,
                paragraphs,
                details: vec![],
                button: Some((
                    "Open the episode",
                    format!(
                        "{}/studio?video={}",
                        state.config().public_base_url,
                        link.video_id
                    ),
                )),
                dedupe_key,
            },
        )
        .await?;
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use secrecy::SecretString;

    use super::*;

    #[test]
    fn only_the_server_can_make_a_link() {
        let signer = HmacSigner::new(SecretString::from("a secret of the server"));
        let id = Uuid::now_v7();
        let token = token_of(&signer, id);
        assert_eq!(link_id_in(&signer, &token), Some(id));

        let other = HmacSigner::new(SecretString::from("another secret"));
        assert_eq!(link_id_in(&other, &token), None);
        assert_eq!(link_id_in(&signer, &token[..40]), None);
        assert_eq!(link_id_in(&signer, &format!("{token}0")), None);
        assert_eq!(link_id_in(&signer, "é".repeat(40).as_str()), None);
        let next = Uuid::now_v7();
        let swapped = format!("{}{}", next.simple(), &token[32..]);
        assert_eq!(link_id_in(&signer, &swapped), None);
    }
}
