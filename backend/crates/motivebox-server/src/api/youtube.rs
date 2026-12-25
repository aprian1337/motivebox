//! A project's YouTube channel, and sending an export to it.

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::Redirect;
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::domain::{BillingMode, JobStage};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use secrecy::ExposeSecret;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use tracing::warn;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use super::db_err;
use crate::auth::{Account, OrgRole, hash_token, new_token};
use crate::billing::{Charge, Quote};
use crate::jobs::{EnqueueJobRequest, JobRecord};
use crate::tenancy::{current_org, local_org};
use crate::vault::{Sealed, Vault};
use crate::worker::YoutubeUploadPayload;
use crate::youtube::{YouTube, YoutubeDetails, token_context, watch_url};
use crate::{ApiError, AppState};

#[derive(Debug, Serialize, ToSchema)]
pub struct YoutubeStatus {
    /// False until the server has a Google OAuth client.
    pub available: bool,
    pub channel: Option<YoutubeChannel>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct YoutubeChannel {
    pub channel_id: String,
    pub title: String,
    pub thumbnail_url: Option<String>,
    /// Google withdrew the permission.
    pub needs_reconnect: bool,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct YoutubeUpload {
    #[serde(skip)]
    pub youtube_id: String,
    /// None once the channel is no longer connected.
    pub channel_title: Option<String>,
    pub title: String,
    pub privacy: String,
    pub publish_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    #[sqlx(skip)]
    pub watch_url: String,
    /// Where the creator changes the details on YouTube.
    #[sqlx(skip)]
    pub edit_url: String,
}

pub(super) async fn latest_upload(
    state: &AppState,
    video_id: Uuid,
) -> Result<Option<YoutubeUpload>, ApiError> {
    let row: Option<YoutubeUpload> = sqlx::query_as(
        r#"
        SELECT u.youtube_id, c.title AS channel_title, u.title, u.privacy, u.publish_at, u.created_at
        FROM youtube_uploads u
        JOIN videos v ON v.id = u.video_id
        LEFT JOIN youtube_channels c
            ON c.project_id = v.project_id AND c.channel_id = u.channel_id
        WHERE u.video_id = $1 AND u.organization_id = $2
        ORDER BY u.created_at DESC LIMIT 1
        "#,
    )
    .bind(video_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(row.map(|mut upload| {
        upload.watch_url = watch_url(&upload.youtube_id);
        upload.edit_url = format!(
            "https://studio.youtube.com/video/{}/edit",
            upload.youtube_id
        );
        upload
    }))
}

async fn set_up(state: &AppState) -> Result<(YouTube, &Vault), ApiError> {
    match (state.google.youtube().await?, &state.vault) {
        (Some(youtube), Some(vault)) => Ok((youtube, vault)),
        _ => {
            Err(MotiveboxError::Validation("uploads to YouTube are not set up".to_string()).into())
        }
    }
}

/// The channel speaks for the whole project, so an editor may use it but not change it.
fn may_connect(state: &AppState, account: Option<&Account>) -> Result<(), ApiError> {
    match account {
        Some(account) => Ok(account.require(OrgRole::Admin)?),
        None if local_org(state.config().mode).is_some() => Ok(()),
        None => Err(MotiveboxError::Unauthorized("sign in first".to_string()).into()),
    }
}

async fn require_project(state: &AppState, project_id: Uuid) -> Result<(), ApiError> {
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM projects WHERE id = $1 AND organization_id = $2)",
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    match found {
        true => Ok(()),
        false => Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into()),
    }
}

/// The YouTube channel of a project.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/youtube",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = YoutubeStatus), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_channel(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<YoutubeStatus>, ApiError> {
    require_project(&state, project_id).await?;
    let channel = sqlx::query_as(
        r#"
        SELECT channel_id, title, thumbnail_url, needs_reconnect
        FROM youtube_channels WHERE project_id = $1 AND organization_id = $2
        "#,
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(YoutubeStatus {
        available: state.google.client().await?.is_some(),
        channel,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ConnectYoutubeRequest {
    /// The episode to come back to. Without one the Connections page opens.
    pub video_id: Option<Uuid>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ConnectYoutubeResponse {
    /// Google's page where the creator picks the channel.
    pub url: String,
}

/// The Google address where a person connects their channel. They have to be signed in to Studio.
#[utoipa::path(
    post,
    path = "/api/v1/projects/{project_id}/youtube/connect",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body = ConnectYoutubeRequest,
    responses(
        (status = 200, body = ConnectYoutubeResponse),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn connect_channel(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(project_id): Path<Uuid>,
    Json(req): Json<ConnectYoutubeRequest>,
) -> Result<Json<ConnectYoutubeResponse>, ApiError> {
    require_project(&state, project_id).await?;
    may_connect(&state, account.as_deref())?;
    let (youtube, _) = set_up(&state).await?;
    let (token, state_hash) = new_token();
    let (verifier, _) = new_token();
    let org = current_org()?;
    sqlx::query(
        "DELETE FROM youtube_connect_requests WHERE organization_id = $1 AND created_at < NOW() - INTERVAL '1 hour'",
    )
    .bind(org)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO youtube_connect_requests (
            state_hash, organization_id, project_id, video_id, user_id, code_verifier
        )
        SELECT $1, $2, $3, (SELECT id FROM videos WHERE id = $4 AND project_id = $3), $5, $6
        "#,
    )
    .bind(state_hash)
    .bind(org)
    .bind(project_id)
    .bind(req.video_id)
    .bind(account.as_ref().map(|a| a.user_id))
    .bind(&verifier)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(ConnectYoutubeResponse {
        url: youtube.consent_page(&token, &verifier)?,
    }))
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct GoogleAnswer {
    pub state: String,
    pub code: Option<String>,
    pub error: Option<String>,
}

/// Google sends the creator back here. The session must be of the person who left.
#[utoipa::path(
    get,
    path = "/api/v1/youtube/callback",
    params(GoogleAnswer),
    responses((status = 303, description = "Back to Studio"), (status = 400, body = ErrorBody))
)]
pub(super) async fn finish_connecting(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Query(answer): Query<GoogleAnswer>,
) -> Result<Redirect, ApiError> {
    let (youtube, vault) = set_up(&state).await?;
    let org = current_org()?;
    let user_id = account.as_ref().map(|a| a.user_id);
    let request: Option<(Uuid, Option<Uuid>, String)> = sqlx::query_as(
        r#"
        DELETE FROM youtube_connect_requests
        WHERE state_hash = $1 AND organization_id = $2 AND user_id IS NOT DISTINCT FROM $3
          AND created_at > NOW() - INTERVAL '1 hour'
        RETURNING project_id, video_id, code_verifier
        "#,
    )
    .bind(hash_token(&answer.state))
    .bind(org)
    .bind(user_id)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    let Some((project_id, video_id, verifier)) = request else {
        return Err(MotiveboxError::Validation(
            "this link to YouTube has expired, start again in Studio".to_string(),
        )
        .into());
    };
    let back = |result: &str| {
        let place = match video_id {
            Some(video) => format!("video={video}&"),
            None => "page=connections&".to_string(),
        };
        Redirect::to(&format!(
            "{}/studio?{place}youtube={result}",
            state.config().public_base_url
        ))
    };
    let Some(code) = answer.code.filter(|_| answer.error.is_none()) else {
        return Ok(back("declined"));
    };

    let connected = async {
        may_connect(&state, account.as_deref())?;
        let (access, refresh) = youtube.exchange(&code, &verifier).await?;
        let channel = youtube.channel(&access).await?;
        let sealed = vault.seal(
            refresh.expose_secret().as_bytes(),
            &token_context(project_id),
        )?;
        sqlx::query(
            r#"
            INSERT INTO youtube_channels (
                project_id, organization_id, channel_id, title, thumbnail_url, nonce, ciphertext,
                connected_by
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (project_id) DO UPDATE
            SET channel_id = EXCLUDED.channel_id, title = EXCLUDED.title,
                thumbnail_url = EXCLUDED.thumbnail_url, nonce = EXCLUDED.nonce,
                ciphertext = EXCLUDED.ciphertext, connected_by = EXCLUDED.connected_by,
                needs_reconnect = FALSE, created_at = NOW(), checked_at = NOW(), tried_at = NOW()
            "#,
        )
        .bind(project_id)
        .bind(org)
        .bind(&channel.id)
        .bind(&channel.title)
        .bind(&channel.thumbnail_url)
        .bind(&sealed.nonce)
        .bind(&sealed.ciphertext)
        .bind(user_id)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
        Ok::<_, ApiError>(())
    }
    .await;
    Ok(match connected {
        Ok(()) => back("connected"),
        Err(ApiError(MotiveboxError::Validation(reason))) => {
            warn!(project_id = %project_id, %reason, "no channel to connect");
            back("no_channel")
        }
        Err(ApiError(err)) => {
            warn!(project_id = %project_id, error = %err, "could not connect YouTube");
            back("failed")
        }
    })
}

/// Disconnects the YouTube channel of a project.
#[utoipa::path(
    delete,
    path = "/api/v1/projects/{project_id}/youtube",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn disconnect_channel(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(project_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    require_project(&state, project_id).await?;
    may_connect(&state, account.as_deref())?;
    let (youtube, vault) = set_up(&state).await?;
    let removed: Option<(Vec<u8>, Vec<u8>)> = sqlx::query_as(
        "DELETE FROM youtube_channels WHERE project_id = $1 AND organization_id = $2 RETURNING nonce, ciphertext",
    )
    .bind(project_id)
    .bind(current_org()?)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    if let Some((nonce, ciphertext)) = removed {
        let token = vault.open(&Sealed { nonce, ciphertext }, &token_context(project_id))?;
        let token = String::from_utf8_lossy(&token);
        if let Err(err) = youtube.revoke(&token).await {
            warn!(project_id = %project_id, error = %err, "Google was not told");
        }
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UploadToYoutubeRequest {
    /// The export to send.
    pub asset_id: Uuid,
    /// Whether the thumbnail of the episode goes along. A Short gets its picture on YouTube.
    #[serde(default)]
    pub thumbnail: bool,
    #[serde(flatten)]
    pub details: YoutubeDetails,
}

/// Uploads an export to the connected YouTube channel.
#[utoipa::path(
    post,
    path = "/api/v1/videos/{video_id}/youtube",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    request_body = UploadToYoutubeRequest,
    responses(
        (status = 202, body = JobRecord),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn upload_video(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
    Json(req): Json<UploadToYoutubeRequest>,
) -> Result<(StatusCode, Json<JobRecord>), ApiError> {
    let org = current_org()?;
    let found: Option<(bool, bool, Option<Uuid>, bool)> = sqlx::query_as(
        r#"
        SELECT
            EXISTS (SELECT 1 FROM render_artifacts r WHERE r.video_id = v.id AND r.asset_id = $3),
            EXISTS (SELECT 1 FROM youtube_channels c
                    WHERE c.project_id = v.project_id AND NOT c.needs_reconnect),
            CASE WHEN v.aspect_ratio = '16:9' THEN v.thumbnail_asset_id END,
            EXISTS (SELECT 1 FROM jobs j WHERE j.video_id = v.id AND j.stage = 'youtube_upload'
                    AND j.status IN ('queued', 'running'))
        FROM videos v WHERE v.id = $1 AND v.organization_id = $2
        "#,
    )
    .bind(video_id)
    .bind(org)
    .bind(req.asset_id)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    let refused = match found {
        None => MotiveboxError::NotFound(format!("video {video_id} not found")),
        Some((false, ..)) => MotiveboxError::Validation("export the episode first".to_string()),
        Some((_, false, ..)) => {
            MotiveboxError::Validation("connect a YouTube channel first".to_string())
        }
        Some((.., true)) => {
            MotiveboxError::Conflict("this episode is already on its way to YouTube".to_string())
        }
        Some((true, true, thumbnail, false)) => {
            req.details.check()?;
            let payload = YoutubeUploadPayload {
                asset_id: req.asset_id,
                details: req.details,
                thumbnail_asset_id: thumbnail.filter(|_| req.thumbnail),
            };
            let job = state
                .jobs
                .enqueue(EnqueueJobRequest {
                    organization_id: org,
                    video_id: Some(video_id),
                    stage: JobStage::YoutubeUpload,
                    priority: 0,
                    idempotency_key: format!("{video_id}:youtube:{}", Uuid::now_v7()),
                    quote: Quote {
                        billing_mode: match state.config().mode.is_local() {
                            true => BillingMode::Local,
                            false => BillingMode::Managed,
                        },
                        charge: Charge::Free,
                        no_provider: false,
                    },
                    payload_json: json!(payload),
                    max_attempts: 5,
                })
                .await?;
            return Ok((StatusCode::ACCEPTED, Json(job)));
        }
    };
    Err(refused.into())
}
