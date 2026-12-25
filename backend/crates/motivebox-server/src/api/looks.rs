//! Looks that a workspace made for itself. Whoever makes an episode or a project can start from one.

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::scene_dsl::{StyleTokens, is_hex_color};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use sqlx::types::Json as Stored;
use utoipa::ToSchema;
use uuid::Uuid;

use super::db_err;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MAX_NAME_CHARS: usize = 40;
const MAX_LOOKS: i64 = 60;

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct OwnLook {
    pub id: Uuid,
    pub name: String,
    #[schema(value_type = StyleTokens)]
    #[sqlx(rename = "style_json")]
    pub style: Stored<StyleTokens>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SaveLookRequest {
    pub name: String,
    pub style: StyleTokens,
}

/// The looks of the workspace, newest first.
#[utoipa::path(get, path = "/api/v1/looks", responses((status = 200, body = [OwnLook])))]
pub(super) async fn list_looks(
    State(state): State<AppState>,
) -> Result<Json<Vec<OwnLook>>, ApiError> {
    let looks = sqlx::query_as(
        "SELECT id, name, style_json, created_at FROM own_looks
         WHERE organization_id = $1 ORDER BY created_at DESC",
    )
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(looks))
}

/// Keeps a look under a name.
#[utoipa::path(
    post,
    path = "/api/v1/looks",
    request_body = SaveLookRequest,
    responses((status = 201, body = OwnLook), (status = 400, body = ErrorBody))
)]
pub(super) async fn save_look(
    State(state): State<AppState>,
    Json(req): Json<SaveLookRequest>,
) -> Result<(StatusCode, Json<OwnLook>), ApiError> {
    let org = current_org()?;
    let invalid = |why: String| ApiError::from(MotiveboxError::Validation(why));
    let name = req.name.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
        return Err(invalid(format!(
            "give the look a name of at most {MAX_NAME_CHARS} characters"
        )));
    }
    req.style.check().map_err(|why| invalid(why.to_string()))?;
    let style = &req.style;
    let colors = [
        &style.surface_color,
        &style.brand_accent,
        &style.highlight_accent,
        &style.text_primary,
    ];
    if !colors.iter().all(|color| is_hex_color(color)) {
        return Err(invalid("write every color as #RRGGBB".to_string()));
    }
    let count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM own_looks WHERE organization_id = $1")
            .bind(org)
            .fetch_one(&state.pool)
            .await
            .map_err(db_err)?;
    if count >= MAX_LOOKS {
        return Err(invalid(format!(
            "a workspace keeps up to {MAX_LOOKS} looks of its own; delete one first"
        )));
    }
    let look = sqlx::query_as(
        "INSERT INTO own_looks (id, organization_id, name, style_json)
         VALUES ($1, $2, $3, $4) RETURNING id, name, style_json, created_at",
    )
    .bind(Uuid::now_v7())
    .bind(org)
    .bind(name)
    .bind(json!(req.style))
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(look)))
}

/// Forgets a look. Episodes that were made with it keep it.
#[utoipa::path(
    delete,
    path = "/api/v1/looks/{look_id}",
    params(("look_id" = Uuid, Path, description = "Look UUID")),
    responses((status = 204), (status = 404, body = ErrorBody))
)]
pub(super) async fn delete_look(
    State(state): State<AppState>,
    Path(look_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let gone = sqlx::query("DELETE FROM own_looks WHERE id = $1 AND organization_id = $2")
        .bind(look_id)
        .bind(current_org()?)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    if gone.rows_affected() == 0 {
        return Err(MotiveboxError::NotFound(format!("look {look_id} not found")).into());
    }
    Ok(StatusCode::NO_CONTENT)
}
