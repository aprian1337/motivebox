//! The logos of a project. Its identity says which one new episodes carry and where.

use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use motivebox_core::domain::AssetKind;
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::Serialize;
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use super::billing::{Resource, check_limit};
use super::db_err;
use super::media::sniff;
use crate::billing::Plan;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

pub(super) const MAX_LOGO_BYTES: usize = 4 * 1024 * 1024;
const MAX_LOGO_PIXELS: usize = 16_000_000;

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ProjectLogo {
    pub id: Uuid,
    pub width: i32,
    pub height: i32,
    pub created_at: DateTime<Utc>,
    /// Short-lived address to show it.
    #[sqlx(default)]
    pub url: String,
}

/// Every logo that was uploaded for a project, newest first. Episodes may still show an older one.
#[utoipa::path(
    get,
    path = "/api/v1/projects/{project_id}/logos",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    responses((status = 200, body = [ProjectLogo]))
)]
pub(super) async fn list_logos(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<ProjectLogo>>, ApiError> {
    let org = current_org()?;
    let mut logos: Vec<ProjectLogo> = sqlx::query_as(
        r#"
        SELECT id, (metadata_json->'logo'->>'width')::INT AS width,
               (metadata_json->'logo'->>'height')::INT AS height, created_at
        FROM assets
        WHERE organization_id = $1 AND project_id = $2 AND metadata_json ? 'logo'
        ORDER BY id DESC LIMIT 50
        "#,
    )
    .bind(org)
    .bind(project_id)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    for logo in &mut logos {
        logo.url = state.storage.signed_media_path(org, logo.id);
    }
    Ok(Json(logos))
}

/// Adds a logo to a project. The identity puts it on episodes.
#[utoipa::path(
    put,
    path = "/api/v1/projects/{project_id}/logos",
    params(("project_id" = Uuid, Path, description = "Project UUID")),
    request_body(content = Vec<u8>, content_type = "application/octet-stream", description = "PNG, WebP or JPEG up to 4 MB"),
    responses(
        (status = 201, body = ProjectLogo),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn add_logo(
    State(state): State<AppState>,
    Path(project_id): Path<Uuid>,
    bytes: Bytes,
) -> Result<(StatusCode, Json<ProjectLogo>), ApiError> {
    let org = current_org()?;
    let invalid = |why: &str| MotiveboxError::Validation(why.to_string());
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM projects WHERE id = $1 AND organization_id = $2)",
    )
    .bind(project_id)
    .bind(org)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    if !known {
        return Err(MotiveboxError::NotFound(format!("project {project_id} not found")).into());
    }
    let plan = Plan::load(&state.config(), &state.pool, org).await?;
    if !plan.has_own_logo() {
        return Err(
            MotiveboxError::PlanLimit("your own logo comes with a paid plan".into()).into(),
        );
    }
    check_limit(&state, &plan, Resource::File).await?;
    let kind = sniff(&bytes)
        .filter(|kind| kind.still)
        .ok_or_else(|| invalid("upload the logo as PNG, WebP or JPEG"))?;
    let size = imagesize::blob_size(&bytes).map_err(|_| invalid("this logo cannot be read"))?;
    if size.width.saturating_mul(size.height) > MAX_LOGO_PIXELS {
        return Err(invalid("the logo is larger than 16 megapixels").into());
    }

    let id = Uuid::now_v7();
    let key = format!("{org}/logos/{id}.{}", kind.extension);
    let stored = state.storage.put_bytes(&key, bytes.to_vec()).await?;
    let mut logo: ProjectLogo = sqlx::query_as(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id, (metadata_json->'logo'->>'width')::INT AS width,
                  (metadata_json->'logo'->>'height')::INT AS height, created_at
        "#,
    )
    .bind(id)
    .bind(org)
    .bind(project_id)
    .bind(AssetKind::Illustration.as_str())
    .bind(&stored.storage_key)
    .bind(kind.mime)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "logo": { "width": size.width, "height": size.height } }))
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    logo.url = state.storage.signed_media_path(org, id);
    Ok((StatusCode::CREATED, Json(logo)))
}
