//! The shop: plans, credits and their payments.

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::{Extension, Json};
use chrono::{DateTime, Duration, Utc};
use motivebox_core::commerce::{
    FREE_CREDITS_PER_MONTH, Limits, PassPlan, PassTerm, TOP_UP_MAX_IDR, TOP_UP_MAX_USD_CENTS,
    TOP_UP_MIN_IDR, TOP_UP_MIN_USD_CENTS, TOP_UP_STEPS_IDR, TOP_UP_STEPS_USD, TopUpStep,
    top_up_credits_idr,
};
use motivebox_core::credits::{film_total_credits, typical_episode_credits};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::promotions::{Reward, ShopItem};
use qrcode::QrCode;
use qrcode::render::svg;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use utoipa::ToSchema;
use uuid::Uuid;

use super::account::require_role;
use super::db_err;
use crate::auth::{Account, OrgRole};
use crate::payments::{self, Midtrans, Order, PaymentMethod, Purchase, closed};
use crate::promotions::{self, Gift, best_deal};
use crate::tenancy::{as_system, current_org};
use crate::{ApiError, AppState};

/// How credits are sold: for any amount, and cheaper from some amounts upwards.
#[derive(Debug, Serialize, ToSchema)]
pub struct TopUpOffer {
    pub min_idr: i64,
    pub max_idr: i64,
    pub min_usd_cents: i64,
    pub max_usd_cents: i64,
    /// Rupiah for a credit.
    pub steps_idr: Vec<TopUpStep>,
    /// Credits for a dollar.
    pub steps_usd: Vec<TopUpStep>,
    /// Taken off the amount.
    pub discount_percent: i64,
    /// Promo credits on top, and they end earlier.
    pub bonus_percent: i64,
    pub offer: Option<AppliedOffer>,
}

/// Working without a plan.
#[derive(Debug, Serialize, ToSchema)]
pub struct FreePlan {
    pub credits_per_month: i64,
    pub limits: Limits,
}

/// An offer that is in the prices already.
#[derive(Debug, Serialize, ToSchema)]
pub struct AppliedOffer {
    pub headline: String,
    pub ends_at: DateTime<Utc>,
    /// How long the promo credits are good for after the payment.
    pub promo_days: Option<i64>,
}

impl From<&Gift> for AppliedOffer {
    fn from(gift: &Gift) -> Self {
        Self {
            headline: gift.headline.clone(),
            ends_at: gift.ends_at,
            promo_days: match &*gift.reward {
                Reward::PackBonus { valid_days, .. } => Some(*valid_days),
                _ => None,
            },
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PassOffer {
    pub plan: PassPlan,
    pub name: String,
    pub month_idr: i64,
    pub year_idr: i64,
    pub month_usd_cents: i64,
    pub year_usd_cents: i64,
    pub credits_per_month: i64,
    /// Minutes of export a month that take no credits.
    pub render_minutes: i64,
    pub limits: Limits,
    /// The prices without an offer.
    pub month_list_idr: i64,
    pub year_list_idr: i64,
    pub month_list_usd_cents: i64,
    pub year_list_usd_cents: i64,
    /// The offer that counts for this pass.
    pub offer: Option<AppliedOffer>,
}

/// Lengths a person can compare plans by.
const EPISODE_MINUTES: [u32; 4] = [1, 3, 5, 10];

#[derive(Debug, Serialize, ToSchema)]
pub struct EpisodeSize {
    pub minutes: u32,
    /// What an episode of camera footage usually takes, from topic to export.
    pub footage_credits: i64,
    /// The same with every scene edited by AI.
    pub film_credits: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ShopResponse {
    /// Whether rupiah can be paid, by QRIS and bank transfer.
    pub idr_open: bool,
    /// Whether dollars can be paid, by card.
    pub usd_open: bool,
    pub top_up: TopUpOffer,
    pub free: FreePlan,
    pub passes: Vec<PassOffer>,
    pub episode_sizes: Vec<EpisodeSize>,
}

#[utoipa::path(
    get,
    path = "/api/v1/billing/shop",
    responses((status = 200, body = ShopResponse))
)]
pub(super) async fn get_shop(
    State(state): State<AppState>,
) -> Result<Json<ShopResponse>, ApiError> {
    // Offers are in tables that tenants cannot read.
    let mut conn = as_system(state.pool.acquire()).await.map_err(db_err)?;
    let org = current_org()?;
    let offers = promotions::live(&mut conn, org).await?;
    // Offers are a share of the price, so one amount tells which of them is the best for all.
    let sample = 100_000;
    let on_credits = best_deal(
        &offers,
        ShopItem::TopUp,
        sample,
        sample,
        top_up_credits_idr(sample),
    )
    .map(|(gift, _)| gift);
    Ok(Json(ShopResponse {
        idr_open: state.gateways().midtrans.is_some(),
        usd_open: state.gateways().dodo.is_some(),
        top_up: TopUpOffer {
            min_idr: TOP_UP_MIN_IDR,
            max_idr: TOP_UP_MAX_IDR,
            min_usd_cents: TOP_UP_MIN_USD_CENTS,
            max_usd_cents: TOP_UP_MAX_USD_CENTS,
            steps_idr: TOP_UP_STEPS_IDR.to_vec(),
            steps_usd: TOP_UP_STEPS_USD.to_vec(),
            discount_percent: match on_credits.map(|gift| &*gift.reward) {
                Some(Reward::Discount { percent, .. }) => *percent,
                _ => 0,
            },
            bonus_percent: match on_credits.map(|gift| &*gift.reward) {
                Some(Reward::PackBonus { percent, .. }) => *percent,
                _ => 0,
            },
            offer: on_credits.map(Into::into),
        },
        free: FreePlan {
            credits_per_month: FREE_CREDITS_PER_MONTH,
            limits: Limits::PAYG,
        },
        passes: PassPlan::ALL
            .into_iter()
            .map(|plan| {
                let list = |term| (plan.price_idr(term), plan.price_usd_cents(term));
                let (month_list_idr, month_list_usd_cents) = list(PassTerm::Month);
                let (year_list_idr, year_list_usd_cents) = list(PassTerm::Year);
                let best = |idr, cents| best_deal(&offers, plan.into(), idr, cents, 0);
                let month = best(month_list_idr, month_list_usd_cents);
                let year = best(year_list_idr, year_list_usd_cents);
                PassOffer {
                    plan,
                    name: plan.name().to_string(),
                    month_idr: month.map_or(month_list_idr, |(_, deal)| deal.price_idr),
                    year_idr: year.map_or(year_list_idr, |(_, deal)| deal.price_idr),
                    month_usd_cents: month
                        .map_or(month_list_usd_cents, |(_, deal)| deal.price_usd_cents),
                    year_usd_cents: year
                        .map_or(year_list_usd_cents, |(_, deal)| deal.price_usd_cents),
                    credits_per_month: plan.credits_per_month(),
                    render_minutes: plan.render_seconds_per_month() / 60,
                    limits: plan.limits(),
                    month_list_idr,
                    year_list_idr,
                    month_list_usd_cents,
                    year_list_usd_cents,
                    offer: month.map(|(gift, _)| gift.into()),
                }
            })
            .collect(),
        episode_sizes: EPISODE_MINUTES
            .into_iter()
            .map(|minutes| EpisodeSize {
                minutes,
                footage_credits: typical_episode_credits(minutes),
                film_credits: film_total_credits(minutes),
            })
            .collect(),
    }))
}

#[derive(Debug, Serialize, ToSchema)]
pub struct OrderResponse {
    pub id: Uuid,
    pub name: String,
    pub kind: String,
    pub amount_idr: i64,
    /// Set when it was sold in dollars.
    pub amount_usd_cents: Option<i64>,
    pub credits: i64,
    /// On top of `credits`, and they end earlier.
    pub promo_credits: i64,
    /// The price without the offer that was used.
    pub list_idr: Option<i64>,
    pub method: String,
    /// `pending`, `paid`, `expired`, `failed` or `refunded`.
    pub status: String,
    /// Address of the QR code image, for QRIS.
    pub qr_url: Option<String>,
    /// Virtual account number, for a bank transfer.
    pub va_number: Option<String>,
    /// The page that takes the card, for a payment in dollars. It opens once.
    pub checkout_url: Option<String>,
    pub expires_at: DateTime<Utc>,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

impl From<Order> for OrderResponse {
    fn from(order: Order) -> Self {
        Self {
            name: order.name(),
            qr_url: (order.method == "qris")
                .then(|| format!("/api/v1/billing/orders/{}/qr", order.id)),
            id: order.id,
            kind: order.kind,
            amount_idr: order.amount_idr,
            amount_usd_cents: order.amount_usd_cents,
            credits: order.credits,
            promo_credits: order.promo_credits,
            list_idr: order.list_idr,
            method: order.method,
            status: order.status,
            va_number: order.va_number,
            checkout_url: order.checkout_url,
            expires_at: order.expires_at,
            paid_at: order.paid_at,
            created_at: order.created_at,
        }
    }
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateOrderRequest {
    pub purchase: Purchase,
    pub method: PaymentMethod,
}

fn midtrans(state: &AppState) -> Result<Midtrans, ApiError> {
    Ok(state.gateways().midtrans.ok_or_else(closed)?)
}

#[utoipa::path(
    post,
    path = "/api/v1/billing/orders",
    request_body = CreateOrderRequest,
    responses(
        (status = 201, body = OrderResponse),
        (status = 403, body = ErrorBody),
        (status = 502, body = ErrorBody)
    )
)]
pub(super) async fn create_order(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<CreateOrderRequest>,
) -> Result<(StatusCode, Json<OrderResponse>), ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let org = current_org()?;
    let access: String = sqlx::query_scalar("SELECT ai_access FROM organizations WHERE id = $1")
        .bind(org)
        .fetch_one(&state.pool)
        .await
        .map_err(db_err)?;
    if access != "credits" {
        return Err(MotiveboxError::Forbidden(
            "this workspace pays nothing, so there is nothing to buy".to_string(),
        )
        .into());
    }
    let order = payments::create_order(
        &state.pool,
        &state.gateways(),
        &state.config().public_base_url,
        org,
        account.map(|Extension(account)| account.user_id),
        req.purchase,
        req.method,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(order.into())))
}

#[utoipa::path(
    get,
    path = "/api/v1/billing/orders",
    responses((status = 200, body = [OrderResponse]))
)]
pub(super) async fn list_orders(
    State(state): State<AppState>,
) -> Result<Json<Vec<OrderResponse>>, ApiError> {
    let rows: Vec<Order> = sqlx::query_as(
        r#"
        SELECT * FROM payment_orders
        WHERE organization_id = $1 AND (status IN ('paid', 'refunded') OR expires_at > NOW())
        ORDER BY created_at DESC LIMIT 50
        "#,
    )
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows.into_iter().map(Into::into).collect()))
}

async fn load_order(state: &AppState, id: Uuid) -> Result<Order, ApiError> {
    sqlx::query_as("SELECT * FROM payment_orders WHERE id = $1 AND organization_id = $2")
        .bind(id)
        .bind(current_org()?)
        .fetch_optional(&state.pool)
        .await
        .map_err(db_err)?
        .ok_or_else(|| MotiveboxError::NotFound("payment not found".to_string()).into())
}

/// One payment. While a page waits for it, this also asks the payment service every few seconds,
/// so the customer does not depend on its notification.
#[utoipa::path(
    get,
    path = "/api/v1/billing/orders/{order_id}",
    params(("order_id" = Uuid, Path, description = "Payment")),
    responses((status = 200, body = OrderResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_order(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<OrderResponse>, ApiError> {
    let order = load_order(&state, id).await?;
    let stale = order.checked_at < Utc::now() - Duration::seconds(8);
    if order.status != "pending" || !stale {
        return Ok(Json(order.into()));
    }
    let checked = as_system(payments::refresh(
        &state.pool,
        &state.gateways(),
        &state.config().public_base_url,
        id,
    ))
    .await;
    if let Err(err) = checked {
        tracing::warn!(order_id = %id, error = %err, "could not check a payment");
    }
    Ok(Json(load_order(&state, id).await?.into()))
}

#[utoipa::path(
    get,
    path = "/api/v1/billing/orders/{order_id}/qr",
    params(("order_id" = Uuid, Path, description = "Payment")),
    responses(
        (status = 200, body = Vec<u8>, content_type = "image/png"),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn get_order_qr(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    let order = load_order(&state, id).await?;
    let (mime, image) = match (order.qr_string, order.qr_image_url) {
        (Some(text), _) => {
            let code = QrCode::new(text.as_bytes())
                .map_err(|err| MotiveboxError::Internal(format!("QR code: {err}")))?;
            let image = code.render::<svg::Color>().min_dimensions(320, 320).build();
            ("image/svg+xml", image.into_bytes())
        }
        (None, Some(url)) => ("image/png", midtrans(&state)?.qr_image(&url).await?),
        (None, None) => {
            return Err(MotiveboxError::NotFound("this payment has no QR code".to_string()).into());
        }
    };
    let headers = [
        (header::CONTENT_TYPE, mime),
        (header::CACHE_CONTROL, "private, max-age=900"),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (
            header::CONTENT_SECURITY_POLICY,
            "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        ),
    ];
    Ok((headers, image).into_response())
}

pub(super) async fn midtrans_webhook(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<StatusCode, ApiError> {
    let app = &state.config().public_base_url;
    payments::receive(&state.pool, &midtrans(&state)?, app, payload).await?;
    Ok(StatusCode::OK)
}

/// News from Dodo Payments. The signature covers the raw body, so it is checked before parsing.
pub(super) async fn dodo_webhook(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<StatusCode, ApiError> {
    let dodo = state.gateways().dodo.ok_or_else(closed)?;
    let text = |name: &str| {
        headers
            .get(name)
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
    };
    if !dodo.is_authentic(
        text("webhook-id"),
        text("webhook-timestamp"),
        text("webhook-signature"),
        &body,
    ) {
        return Err(
            MotiveboxError::Unauthorized("the signature does not match".to_string()).into(),
        );
    }
    let payload: Value = serde_json::from_slice(&body)
        .map_err(|_| MotiveboxError::Validation("not a notification".to_string()))?;
    if let Some((order_id, news)) = dodo.read(&payload).await? {
        let app = &state.config().public_base_url;
        payments::apply(&state.pool, app, order_id, &news, payload).await?;
    }
    Ok(StatusCode::OK)
}
