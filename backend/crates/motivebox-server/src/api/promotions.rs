//! Gifts, offers and codes, as the workspace sees them.

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::promotions::Reward;
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::account::require_role;
use super::db_err;
use crate::auth::{Account, OrgRole, throttle};
use crate::promotions::{self, Gift};
use crate::tenancy::{as_system, current_org};
use crate::{ApiError, AppState};

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(open_gift))
        .routes(routes!(enter_code))
        .routes(routes!(stop_offers))
}

/// Something Motivebox gave this workspace.
#[derive(Debug, Serialize, ToSchema)]
pub struct OfferResponse {
    pub id: Uuid,
    pub headline: String,
    pub message: String,
    pub reward: Reward,
    /// True for a gift that has to be opened. An offer counts by itself in the shop.
    pub is_gift: bool,
    /// The last moment to open or use it.
    pub ends_at: DateTime<Utc>,
}

impl From<Gift> for OfferResponse {
    fn from(gift: Gift) -> Self {
        Self {
            id: gift.id,
            headline: gift.headline,
            message: gift.message,
            is_gift: gift.reward.is_gift(),
            reward: gift.reward.0,
            ends_at: gift.ends_at,
        }
    }
}

/// Gifts to open and offers that count now, the ones that end first in front.
pub(super) async fn live_offers(
    conn: &mut PgConnection,
    org: Uuid,
) -> Result<Vec<OfferResponse>, ApiError> {
    let live = promotions::live(conn, org).await?;
    Ok(live.into_iter().map(Into::into).collect())
}

#[utoipa::path(
    post,
    path = "/api/v1/billing/gifts/{gift_id}/open",
    params(("gift_id" = Uuid, Path, description = "Gift")),
    responses(
        (status = 200, body = OfferResponse),
        (status = 403, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn open_gift(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(id): Path<Uuid>,
) -> Result<Json<OfferResponse>, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let mut tx = as_system(state.pool.begin()).await.map_err(db_err)?;
    let gift = promotions::open(&mut tx, current_org()?, id).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(Json(gift.into()))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct EnterCodeRequest {
    pub code: String,
}

/// Uses a promo code. What is a gift opens at once, an offer waits for the next purchase.
#[utoipa::path(
    post,
    path = "/api/v1/billing/codes",
    request_body = EnterCodeRequest,
    responses(
        (status = 200, body = OfferResponse),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn enter_code(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    headers: HeaderMap,
    Json(req): Json<EnterCodeRequest>,
) -> Result<Json<OfferResponse>, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let org = current_org()?;
    as_system(throttle(&state.pool, &headers, &format!("code:{org}"))).await?;
    let app = &state.config().public_base_url;
    let mut tx = as_system(state.pool.begin()).await.map_err(db_err)?;
    let gift = promotions::enter_code(&mut tx, app, org, &req.code).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(Json(gift.into()))
}

/// Ends emails with offers. Mail apps call this too, so it works without signing in.
#[utoipa::path(
    post,
    path = "/api/v1/unsubscribe/{key}",
    params(("key" = Uuid, Path, description = "From the link in the email")),
    responses((status = 204), (status = 404, body = ErrorBody))
)]
async fn stop_offers(
    State(state): State<AppState>,
    Path(key): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    if promotions::stop_offers(&state.pool, key).await? {
        return Ok(StatusCode::NO_CONTENT);
    }
    Err(MotiveboxError::NotFound("this link does not work any more".to_string()).into())
}
