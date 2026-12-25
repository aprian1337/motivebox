//! The operator's side of credits, passes and payments, and what Motivebox earns on them.

use axum::extract::{Path, Query, State};
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::commerce::{
    CREDIT_VALIDITY_MONTHS, IDR_PER_USD, Pass, PassPlan, PassState, PassTerm, TOP_UP_MIN_IDR,
    TOP_UP_STEPS_IDR, top_up_credits_idr,
};
use motivebox_core::domain::LOCAL_ORGANIZATION_ID;
use motivebox_core::error::{ErrorBody, MotiveboxError};
use rust_decimal::Decimal;
use rust_decimal::prelude::ToPrimitive;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection, PgPool};
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::admin::{PAGE_SIZE, audit, offset, required_reason};
use super::db_err;
use crate::affiliates;
use crate::auth::Operator;
use crate::billing::{Hold, LedgerEntry, load_pass, post};
use crate::payments::{refresh, save_pass};
use crate::promotions;
use crate::settings::Service;
use crate::{ApiError, AppState};

/// Published prices. Midtrans: 0.7% for QRIS, Rp 4,000 for a virtual account. Dodo Payments: 4% and
/// $0.40, and 1.5% more because the cards are from abroad.
const FEE_SQL: &str = "CASE method WHEN 'qris' THEN ROUND(amount_idr * 0.007) WHEN 'card' THEN ROUND(amount_idr * 0.055) + 7400 ELSE 4000 END";
/// One manual change at most. A bigger one is a sign of a typing mistake.
const MAX_ADJUSTMENT: i64 = 10_000;

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_organization_billing))
        .routes(routes!(adjust_credits))
        .routes(routes!(set_pass))
        .routes(routes!(list_payments))
        .routes(routes!(check_payment))
        .routes(routes!(resolve_payment))
        .routes(routes!(super::affiliates::list_payouts))
        .routes(routes!(super::affiliates::settle_payout))
        .routes(routes!(money))
        .routes(routes!(services))
}

// ---------------------------------------------------------------------------------------------
// One workspace

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AdminWallet {
    /// Bought credits.
    pub balance: i64,
    pub promo: i64,
    /// Of both kinds.
    pub reserved: i64,
    pub expires_at: Option<DateTime<Utc>>,
    pub first_paid_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AdminLedgerEntry {
    pub id: i64,
    pub kind: String,
    pub item: String,
    pub credits: i64,
    pub balance_after: i64,
    pub note: Option<String>,
    pub actor: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AdminPass {
    pub plan: PassPlan,
    pub state: PassState,
    pub started_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AdminPayment {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub organization_name: String,
    pub kind: String,
    pub item: String,
    pub term: Option<String>,
    pub amount_idr: i64,
    pub amount_usd_cents: Option<i64>,
    pub credits: i64,
    pub method: String,
    pub status: String,
    /// Why an operator has to look at it.
    pub review_note: Option<String>,
    pub refund_note: Option<String>,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

const PAYMENT_ROWS: &str = r#"
    SELECT p.id, p.organization_id, o.name AS organization_name, p.kind, p.item, p.term,
           p.amount_idr, p.amount_usd_cents, p.credits, p.method, p.status, p.review_note, p.refund_note, p.paid_at,
           p.created_at
    FROM payment_orders p JOIN organizations o ON o.id = p.organization_id
"#;

#[derive(Debug, Serialize, ToSchema)]
pub struct OrganizationBilling {
    pub wallet: AdminWallet,
    pub pass: Option<AdminPass>,
    /// The latest 50, newest first.
    pub entries: Vec<AdminLedgerEntry>,
    pub payments: Vec<AdminPayment>,
    /// The latest 20 gifts and offers.
    pub gifts: Vec<WorkspaceGift>,
}

/// What a promotion gave to one workspace.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct WorkspaceGift {
    pub promotion_id: Uuid,
    pub name: String,
    pub status: String,
    pub given_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
    pub opened_at: Option<DateTime<Utc>>,
    pub used_at: Option<DateTime<Utc>>,
    /// Promo credits it brought, and what is left of them.
    pub credits: i64,
    pub credits_left: i64,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/organizations/{organization_id}/billing",
    params(("organization_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, body = OrganizationBilling))
)]
async fn get_organization_billing(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<OrganizationBilling>, ApiError> {
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    let wallet = sqlx::query_as(
        "SELECT balance, promo, reserved, expires_at, first_paid_at FROM credit_wallets WHERE organization_id = $1",
    )
    .bind(id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(db_err)?
    .unwrap_or(AdminWallet {
        balance: 0,
        promo: 0,
        reserved: 0,
        expires_at: None,
        first_paid_at: None,
    });
    let pass = load_pass(&mut conn, id).await?.map(|pass| AdminPass {
        plan: pass.plan,
        state: pass.state(Utc::now()),
        started_at: pass.started_at,
        ends_at: pass.ends_at,
    });
    let entries = sqlx::query_as(
        r#"
        SELECT id, kind, item, balance_change + promo_change AS credits,
               balance_after + promo_after AS balance_after, note, actor, created_at
        FROM credit_ledger_entries
        WHERE organization_id = $1 AND kind <> 'capture'
        ORDER BY id DESC LIMIT 50
        "#,
    )
    .bind(id)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    let payments = sqlx::query_as(&format!(
        "{PAYMENT_ROWS} WHERE p.organization_id = $1 ORDER BY p.created_at DESC LIMIT 20"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    let gifts = sqlx::query_as(
        r#"
        SELECT g.promotion_id, p.name, g.status, g.given_at, g.ends_at, g.opened_at, g.used_at,
               COALESCE(c.credits, 0) AS credits, COALESCE(c.credits_left, 0) AS credits_left
        FROM promotion_gifts g JOIN promotions p ON p.id = g.promotion_id
        CROSS JOIN LATERAL (
            SELECT SUM(credits)::BIGINT AS credits, SUM(remaining)::BIGINT AS credits_left
            FROM promo_grants WHERE gift_id = g.id
        ) AS c
        WHERE g.organization_id = $1 ORDER BY g.given_at DESC LIMIT 20
        "#,
    )
    .bind(id)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    Ok(Json(OrganizationBilling {
        wallet,
        pass,
        entries,
        payments,
        gifts,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct AdjustCreditsRequest {
    /// Chosen by the page, so that pressing twice adjusts once.
    pub request_id: Uuid,
    /// Negative takes credits away.
    pub credits: i64,
    pub reason: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/organizations/{organization_id}/credits",
    params(("organization_id" = Uuid, Path, description = "Workspace")),
    request_body = AdjustCreditsRequest,
    responses(
        (status = 200, body = OrganizationBilling),
        (status = 400, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn adjust_credits(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<AdjustCreditsRequest>,
) -> Result<Json<OrganizationBilling>, ApiError> {
    operator.require(&["finance"])?;
    let reason = required_reason(&req.reason)?;
    if req.credits == 0 || req.credits.abs() > MAX_ADJUSTMENT {
        return Err(MotiveboxError::Validation(format!(
            "adjust by 1 to {MAX_ADJUSTMENT} credits at a time"
        ))
        .into());
    }
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let changed = adjust(
        &mut tx,
        &operator,
        id,
        req.credits,
        &reason,
        format!("admin:{}", req.request_id),
    )
    .await?;
    if changed {
        let detail = json!({ "credits": req.credits, "reason": reason });
        audit(&mut tx, &operator, "credits.adjust", Some(id), None, detail).await?;
    }
    tx.commit().await.map_err(db_err)?;
    get_organization_billing(State(state), Path(id)).await
}

async fn adjust(
    tx: &mut PgConnection,
    operator: &Operator,
    org: Uuid,
    credits: i64,
    note: &str,
    idempotency_key: String,
) -> Result<bool, ApiError> {
    let balance: Option<i64> = sqlx::query_scalar(
        "SELECT balance FROM credit_wallets WHERE organization_id = $1 FOR UPDATE",
    )
    .bind(org)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    if balance.unwrap_or(0) + credits < 0 {
        return Err(MotiveboxError::Conflict(format!(
            "the wallet holds only {} credits",
            balance.unwrap_or(0)
        ))
        .into());
    }
    if credits > 0 {
        // Credits that are given count for as long as bought ones, also in a wallet that ran out.
        sqlx::query(
            r#"
            INSERT INTO credit_wallets (organization_id, expires_at)
            VALUES ($1, NOW() + make_interval(months => $2))
            ON CONFLICT (organization_id) DO UPDATE SET expires_at = EXCLUDED.expires_at
            WHERE credit_wallets.expires_at IS NULL OR credit_wallets.expires_at <= NOW()
            "#,
        )
        .bind(org)
        .bind(CREDIT_VALIDITY_MONTHS)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    let entry = LedgerEntry {
        kind: "adjustment",
        balance_change: credits,
        promo_change: 0,
        reserved_change: 0,
        source: Hold {
            organization_id: org,
            item: "adjustment",
            job_id: None,
            video_id: None,
        },
        note: Some(note),
        actor: Some(&operator.email),
        idempotency_key,
    };
    Ok(post(tx, entry).await?)
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SetPassRequest {
    pub plan: PassPlan,
    pub ends_at: DateTime<Utc>,
    pub reason: String,
}

/// Gives a pass, moves its end, or ends it now.
#[utoipa::path(
    put,
    path = "/api/v1/admin/organizations/{organization_id}/pass",
    params(("organization_id" = Uuid, Path, description = "Workspace")),
    request_body = SetPassRequest,
    responses((status = 200, body = OrganizationBilling), (status = 400, body = ErrorBody))
)]
async fn set_pass(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<SetPassRequest>,
) -> Result<Json<OrganizationBilling>, ApiError> {
    operator.require(&["finance"])?;
    let reason = required_reason(&req.reason)?;
    let now = Utc::now();
    if req.ends_at > now + chrono::Duration::days(3 * 366) {
        return Err(
            MotiveboxError::Validation("a plan runs for three years at most".to_string()).into(),
        );
    }
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let current = load_pass(&mut tx, id).await?;
    let started_at = current
        .filter(|pass| pass.state(now) == PassState::Active)
        .map_or(now, |pass| pass.started_at)
        .min(req.ends_at);
    let pass = Pass {
        plan: req.plan,
        started_at,
        ends_at: req.ends_at,
    };
    save_pass(&mut tx, id, pass).await?;
    let taken_back = if pass.state(now) == PassState::Active {
        0
    } else {
        promotions::take_back_plan(&mut tx, id, &operator.email).await?
    };
    let detail = json!({
        "plan": req.plan, "ends_at": req.ends_at, "reason": reason,
        "credits_taken_back": taken_back,
        "before": current.map(|pass| json!({ "plan": pass.plan, "ends_at": pass.ends_at })),
    });
    audit(&mut tx, &operator, "pass.set", Some(id), None, detail).await?;
    tx.commit().await.map_err(db_err)?;
    get_organization_billing(State(state), Path(id)).await
}

// ---------------------------------------------------------------------------------------------
// Payments

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PaymentQuery {
    /// A status, `review` for what needs an operator, or nothing for all of them.
    pub status: Option<String>,
    pub page: Option<i64>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/payments",
    params(PaymentQuery),
    responses((status = 200, body = [AdminPayment]))
)]
async fn list_payments(
    State(state): State<AppState>,
    Query(query): Query<PaymentQuery>,
) -> Result<Json<Vec<AdminPayment>>, ApiError> {
    let rows = sqlx::query_as(&format!(
        r#"{PAYMENT_ROWS}
        WHERE $1 = '' OR p.status = $1 OR ($1 = 'review' AND p.review_note IS NOT NULL)
        ORDER BY p.created_at DESC LIMIT $2 OFFSET $3"#
    ))
    .bind(query.status.unwrap_or_default())
    .bind(PAGE_SIZE)
    .bind(offset(query.page))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

async fn payment(conn: &mut PgConnection, id: Uuid) -> Result<AdminPayment, ApiError> {
    sqlx::query_as(&format!("{PAYMENT_ROWS} WHERE p.id = $1"))
        .bind(id)
        .fetch_optional(conn)
        .await
        .map_err(db_err)?
        .ok_or_else(|| MotiveboxError::NotFound("payment not found".to_string()).into())
}

/// Asks the payment service now, for a customer who says that they have paid.
#[utoipa::path(
    post,
    path = "/api/v1/admin/payments/{payment_id}/check",
    params(("payment_id" = Uuid, Path, description = "Payment")),
    responses((status = 200, body = AdminPayment), (status = 404, body = ErrorBody))
)]
async fn check_payment(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
) -> Result<Json<AdminPayment>, ApiError> {
    operator.require(&["ops", "finance", "support"])?;
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    payment(&mut conn, id).await?;
    refresh(
        &state.pool,
        &state.gateways(),
        &state.config().public_base_url,
        id,
    )
    .await?;
    Ok(Json(payment(&mut conn, id).await?))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ResolvePaymentRequest {
    /// What was found and done.
    pub note: String,
    /// The money went back through the dashboard of the payment service. Credits of a pack are taken back as
    /// far as they are still there; a pass is changed separately.
    pub refunded: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/payments/{payment_id}/resolve",
    params(("payment_id" = Uuid, Path, description = "Payment")),
    request_body = ResolvePaymentRequest,
    responses(
        (status = 200, body = AdminPayment),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn resolve_payment(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<ResolvePaymentRequest>,
) -> Result<Json<AdminPayment>, ApiError> {
    operator.require(&["finance"])?;
    let note = required_reason(&req.note)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query("SELECT 1 FROM payment_orders WHERE id = $1 FOR UPDATE")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let order = payment(&mut tx, id).await?;
    let org = order.organization_id;
    let mut taken_back = 0;
    if req.refunded {
        if order.status != "paid" {
            return Err(
                MotiveboxError::Conflict("only a paid order can be refunded".to_string()).into(),
            );
        }
        let balance: Option<i64> = sqlx::query_scalar(
            "SELECT balance FROM credit_wallets WHERE organization_id = $1 FOR UPDATE",
        )
        .bind(org)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;
        taken_back = order.credits.min(balance.unwrap_or(0));
        if taken_back > 0 {
            let key = format!("order:{id}:refund");
            adjust(&mut tx, &operator, org, -taken_back, &note, key).await?;
        }
        promotions::take_back_order(&mut tx, org, id, &operator.email).await?;
        affiliates::take_back(&mut tx, id).await?;
    }
    sqlx::query(
        r#"
        UPDATE payment_orders
        SET review_note = NULL, refund_note = $2,
            status = CASE WHEN $3 THEN 'refunded' ELSE status END
        WHERE id = $1
        "#,
    )
    .bind(id)
    .bind(&note)
    .bind(req.refunded)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let detail =
        json!({ "note": note, "refunded": req.refunded, "credits_taken_back": taken_back });
    let target = Some(id.to_string());
    audit(
        &mut tx,
        &operator,
        "payment.resolve",
        Some(org),
        target,
        detail,
    )
    .await?;
    let order = payment(&mut tx, id).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(Json(order))
}

// ---------------------------------------------------------------------------------------------
// Money

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct MoneyMonth {
    /// First day of the month in Jakarta.
    pub month: DateTime<Utc>,
    pub payments: i64,
    pub revenue_idr: i64,
    /// Estimated from the price lists of the payment services.
    pub fees_idr: i64,
    /// Shares of affiliates.
    pub affiliates_idr: i64,
    /// What providers billed Motivebox, free and invited workspaces included.
    pub ai_cost_usd: Decimal,
    #[sqlx(skip)]
    pub ai_cost_idr: i64,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct MoneyTier {
    /// `own_key`, `editor`, `pro`, `studio`, `credits` (paid, no plan), `free` or `invited`.
    pub tier: String,
    pub workspaces: i64,
    pub revenue_idr: i64,
    pub fees_idr: i64,
    pub ai_cost_usd: Decimal,
    #[sqlx(skip)]
    pub ai_cost_idr: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct MoneyPrice {
    pub name: String,
    pub price_idr: i64,
    pub credits: i64,
    /// Payments in the last 30 days.
    pub sold: i64,
    /// Share of the price left after the fee and the AI, if every credit is used at today's cost.
    pub margin_percent: Option<f64>,
}

/// What passes bring in every month, as if a year were paid in twelve parts.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct MoneyPasses {
    pub monthly_idr: i64,
    /// Passes that run and were paid for.
    pub paid: i64,
    /// First paid pass in the last 30 days.
    pub started: i64,
    /// Ran out in the last 30 days and were not renewed.
    pub ended: i64,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct CostlyWorkspace {
    pub organization_id: Uuid,
    pub name: String,
    pub revenue_idr: i64,
    pub ai_cost_usd: Decimal,
    #[sqlx(skip)]
    pub ai_cost_idr: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct MoneyResponse {
    pub passes: MoneyPasses,
    /// Paying workspaces whose AI cost more than they ever paid, the largest loss first.
    pub costly: Vec<CostlyWorkspace>,
    /// The last 6 months, oldest first.
    pub months: Vec<MoneyMonth>,
    /// The last 30 days.
    pub tiers: Vec<MoneyTier>,
    /// Each amount from which credits get cheaper. `sold` counts the amounts up to the next one.
    pub top_ups: Vec<MoneyPrice>,
    /// A month of each plan.
    pub plans: Vec<MoneyPrice>,
    /// What one used credit cost in the last 30 days. Nothing before enough was used.
    pub credit_cost_idr: Option<f64>,
    /// Credits that were paid for and not used yet.
    pub outstanding_credits: i64,
    pub paying_workspaces: i64,
    /// AI cost of an episode that was exported in the last 30 days.
    pub usd_per_episode: Option<Decimal>,
    pub idr_per_usd: i64,
}

fn to_idr(usd: Decimal) -> i64 {
    (usd * Decimal::from(IDR_PER_USD))
        .round()
        .to_i64()
        .unwrap_or(0)
}

/// Below this many credits an average says nothing.
const MIN_CREDITS_FOR_COST: i64 = 100;

/// What one used credit cost in the last 30 days, in rupiah. Compares a job's price with that job's
/// own bill, so invited workspaces do not count.
pub(super) async fn measured_credit_cost(pool: &PgPool) -> Result<Option<f64>, ApiError> {
    let (credits, usd): (i64, Decimal) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COALESCE(SUM(credits), 0)::BIGINT FROM jobs
                WHERE charge_state = 'captured' AND updated_at > NOW() - INTERVAL '30 days'),
            (SELECT COALESCE(SUM(c.actual_usd_cost), 0) FROM usage_cost_events c
                JOIN jobs j ON j.id = c.job_id
                WHERE j.credits > 0 AND j.updated_at > NOW() - INTERVAL '30 days')
        "#,
    )
    .fetch_one(pool)
    .await
    .map_err(db_err)?;
    Ok((credits >= MIN_CREDITS_FOR_COST).then(|| to_idr(usd) as f64 / credits as f64))
}

/// The share of a price that is left after the QRIS fee and what the purchase costs.
pub(super) fn margin_percent(price_idr: i64, cost_idr: f64) -> f64 {
    let price = price_idr as f64;
    (price * (1.0 - 0.007) - cost_idr) / price * 100.0
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/money",
    responses((status = 200, body = MoneyResponse), (status = 403, body = ErrorBody))
)]
async fn money(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<MoneyResponse>, ApiError> {
    operator.require(&["finance", "ops"])?;
    let mut months: Vec<MoneyMonth> = sqlx::query_as(&format!(
        r#"
        SELECT month, p.payments, p.revenue_idr, p.fees_idr, a.affiliates_idr, c.ai_cost_usd
        FROM GENERATE_SERIES(
            DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Jakarta') - INTERVAL '5 months',
            DATE_TRUNC('month', NOW() AT TIME ZONE 'Asia/Jakarta'),
            INTERVAL '1 month'
        ) AS local_month
        CROSS JOIN LATERAL (
            SELECT local_month AT TIME ZONE 'Asia/Jakarta' AS month,
                   (local_month + INTERVAL '1 month') AT TIME ZONE 'Asia/Jakarta' AS month_end
        ) AS bounds
        CROSS JOIN LATERAL (
            SELECT COUNT(*) AS payments, COALESCE(SUM(amount_idr), 0)::BIGINT AS revenue_idr,
                   COALESCE(SUM({FEE_SQL}), 0)::BIGINT AS fees_idr
            FROM payment_orders
            WHERE status = 'paid' AND paid_at >= month AND paid_at < month_end
        ) AS p
        CROSS JOIN LATERAL (
            SELECT COALESCE(SUM(amount_idr), 0)::BIGINT AS affiliates_idr FROM affiliate_commissions
            WHERE reversed_at IS NULL AND created_at >= month AND created_at < month_end
        ) AS a
        CROSS JOIN LATERAL (
            SELECT COALESCE(SUM(actual_usd_cost), 0) AS ai_cost_usd FROM usage_cost_events
            WHERE billing_mode = 'managed' AND created_at >= month AND created_at < month_end
        ) AS c
        ORDER BY month
        "#
    ))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    for row in &mut months {
        row.ai_cost_idr = to_idr(row.ai_cost_usd);
    }

    let mut tiers: Vec<MoneyTier> = sqlx::query_as(&format!(
        r#"
        WITH tiers AS (
            SELECT o.id, CASE
                WHEN o.ai_access <> 'credits' THEN 'invited'
                WHEN s.ends_at > NOW() THEN s.plan
                WHEN w.first_paid_at IS NOT NULL THEN 'credits'
                ELSE 'free'
            END AS tier
            FROM organizations o
            LEFT JOIN studio_passes s ON s.organization_id = o.id
            LEFT JOIN credit_wallets w ON w.organization_id = o.id
            WHERE o.id <> $1
        ), income AS (
            SELECT organization_id, SUM(amount_idr) AS revenue, SUM({FEE_SQL}) AS fees
            FROM payment_orders WHERE status = 'paid' AND paid_at > NOW() - INTERVAL '30 days'
            GROUP BY 1
        ), cost AS (
            SELECT organization_id, SUM(actual_usd_cost) AS usd FROM usage_cost_events
            WHERE billing_mode = 'managed' AND created_at > NOW() - INTERVAL '30 days'
            GROUP BY 1
        )
        SELECT tier, COUNT(*) AS workspaces, COALESCE(SUM(revenue), 0)::BIGINT AS revenue_idr,
               COALESCE(SUM(fees), 0)::BIGINT AS fees_idr, COALESCE(SUM(usd), 0) AS ai_cost_usd
        FROM tiers LEFT JOIN income ON income.organization_id = tiers.id
                   LEFT JOIN cost ON cost.organization_id = tiers.id
        GROUP BY tier
        ORDER BY ARRAY_POSITION(ARRAY['studio', 'pro', 'editor', 'own_key', 'credits', 'free', 'invited'], tier)
        "#
    ))
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    for row in &mut tiers {
        row.ai_cost_idr = to_idr(row.ai_cost_usd);
    }

    let passes: MoneyPasses = sqlx::query_as(
        r#"
        WITH paid AS (
            SELECT DISTINCT ON (organization_id) organization_id,
                   amount_idr / CASE term WHEN 'year' THEN 12 ELSE 1 END AS monthly
            FROM payment_orders WHERE kind = 'pass' AND status = 'paid'
            ORDER BY organization_id, paid_at DESC
        ), first_paid AS (
            SELECT organization_id, MIN(paid_at) AS at
            FROM payment_orders WHERE kind = 'pass' AND status = 'paid' GROUP BY 1
        )
        SELECT
            COALESCE(SUM(monthly) FILTER (WHERE s.ends_at > NOW()), 0)::BIGINT AS monthly_idr,
            COUNT(*) FILTER (WHERE s.ends_at > NOW()) AS paid,
            COUNT(*) FILTER (WHERE f.at > NOW() - INTERVAL '30 days') AS started,
            COUNT(*) FILTER (WHERE s.ends_at BETWEEN NOW() - INTERVAL '30 days' AND NOW()) AS ended
        FROM paid
        JOIN first_paid f USING (organization_id)
        JOIN studio_passes s USING (organization_id)
        "#,
    )
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;

    let mut costly: Vec<CostlyWorkspace> = sqlx::query_as(
        r#"
        SELECT o.id AS organization_id, o.name, p.revenue_idr, c.ai_cost_usd
        FROM (
            SELECT organization_id, SUM(amount_idr)::BIGINT AS revenue_idr
            FROM payment_orders WHERE status = 'paid' GROUP BY 1
        ) AS p
        JOIN (
            SELECT organization_id, SUM(actual_usd_cost) AS ai_cost_usd
            FROM usage_cost_events WHERE billing_mode = 'managed' GROUP BY 1
        ) AS c USING (organization_id)
        JOIN organizations o ON o.id = p.organization_id
        WHERE c.ai_cost_usd * $1 > p.revenue_idr
        ORDER BY c.ai_cost_usd * $1 - p.revenue_idr DESC LIMIT 10
        "#,
    )
    .bind(Decimal::from(IDR_PER_USD))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    for row in &mut costly {
        row.ai_cost_idr = to_idr(row.ai_cost_usd);
    }

    #[derive(FromRow)]
    struct Used {
        outstanding: i64,
        paying: i64,
        usd_per_episode: Option<Decimal>,
    }
    let used: Used = sqlx::query_as(
        r#"
        SELECT
            (SELECT COALESCE(SUM(balance + reserved), 0)::BIGINT FROM credit_wallets
                WHERE first_paid_at IS NOT NULL) AS outstanding,
            (SELECT COUNT(DISTINCT organization_id) FROM payment_orders
                WHERE status = 'paid' AND paid_at > NOW() - INTERVAL '30 days') AS paying,
            (SELECT AVG(usd) FROM (
                SELECT SUM(c.actual_usd_cost) AS usd FROM usage_cost_events c
                WHERE c.video_id IN (SELECT video_id FROM render_artifacts
                                     WHERE created_at > NOW() - INTERVAL '30 days')
                GROUP BY c.video_id) AS episodes) AS usd_per_episode
        "#,
    )
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let credit_cost_idr = measured_credit_cost(&state.pool).await?;

    let sold: Vec<(String, String, i64)> = sqlx::query_as(
        r#"
        SELECT kind, item, amount_idr FROM payment_orders
        WHERE status = 'paid' AND paid_at > NOW() - INTERVAL '30 days'
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let margin = |price_idr, credits: i64| {
        credit_cost_idr.map(|cost| margin_percent(price_idr, credits as f64 * cost))
    };
    let from: Vec<i64> = TOP_UP_STEPS_IDR
        .iter()
        .map(|step| step.from.max(TOP_UP_MIN_IDR))
        .collect();
    let top_ups = from
        .iter()
        .enumerate()
        .map(|(i, &price_idr)| {
            let next = from.get(i + 1).copied().unwrap_or(i64::MAX);
            // A discount can bring an amount below the smallest one.
            let from = if i == 0 { 0 } else { price_idr };
            let credits = top_up_credits_idr(price_idr);
            MoneyPrice {
                name: "Credit top-up".to_string(),
                price_idr,
                credits,
                sold: sold
                    .iter()
                    .filter(|(kind, _, amount)| kind == "pack" && (from..next).contains(amount))
                    .count() as i64,
                margin_percent: margin(price_idr, credits),
            }
        })
        .collect();
    let plans = PassPlan::ALL
        .into_iter()
        .map(|plan| {
            let price_idr = plan.price_idr(PassTerm::Month);
            let credits = plan.credits_per_month();
            MoneyPrice {
                name: plan.name().to_string(),
                price_idr,
                credits,
                sold: sold
                    .iter()
                    .filter(|(kind, item, _)| kind == "pass" && item == plan.as_str())
                    .count() as i64,
                margin_percent: margin(price_idr, credits),
            }
        })
        .collect();
    Ok(Json(MoneyResponse {
        passes,
        costly,
        months,
        tiers,
        top_ups,
        plans,
        credit_cost_idr,
        outstanding_credits: used.outstanding,
        paying_workspaces: used.paying,
        usd_per_episode: used.usd_per_episode.map(|usd| usd.round_dp(4)),
        idr_per_usd: IDR_PER_USD,
    }))
}

// ---------------------------------------------------------------------------------------------
// Services Motivebox depends on

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ModelCost {
    pub capability: String,
    pub provider: String,
    pub model: String,
    pub calls: i64,
    pub usd_cost: Decimal,
    pub usd_per_call: Decimal,
    pub last_used_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct StageHealth {
    pub stage: String,
    pub finished: i64,
    pub failed: i64,
    pub median_seconds: Option<f64>,
    pub last_error: Option<String>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct FailedEmail {
    pub id: Uuid,
    pub kind: String,
    pub to_email: String,
    pub subject: String,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ServicesResponse {
    pub providers: Vec<String>,
    pub payments: bool,
    /// Payments run against Midtrans' sandbox.
    pub payments_sandbox: bool,
    pub dollars: bool,
    /// Dollar payments run in Dodo's test mode.
    pub dollars_sandbox: bool,
    pub email: bool,
    /// Stock libraries beside the open archives.
    pub stock_footage: bool,
    /// Sign-in and uploads to YouTube.
    pub google: bool,
    /// A bot writes to an operator.
    pub telegram: bool,
    pub open_signup: bool,
    /// What the models cost over the last 30 days, all workspaces.
    pub models: Vec<ModelCost>,
    /// The last 24 hours.
    pub stages: Vec<StageHealth>,
    pub emails_waiting: i64,
    pub failed_emails: Vec<FailedEmail>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/services",
    responses((status = 200, body = ServicesResponse))
)]
async fn services(State(state): State<AppState>) -> Result<Json<ServicesResponse>, ApiError> {
    let models = sqlx::query_as(
        r#"
        SELECT capability, provider, model, COUNT(*) AS calls, SUM(actual_usd_cost) AS usd_cost,
               ROUND(AVG(actual_usd_cost), 6) AS usd_per_call, MAX(created_at) AS last_used_at
        FROM usage_cost_events WHERE created_at > NOW() - INTERVAL '30 days'
        GROUP BY 1, 2, 3 ORDER BY usd_cost DESC LIMIT 50
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let stages = sqlx::query_as(
        r#"
        SELECT stage, COUNT(*) AS finished,
               COUNT(*) FILTER (WHERE status <> 'succeeded') AS failed,
               PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM updated_at - created_at)::FLOAT8)
                   FILTER (WHERE status = 'succeeded') AS median_seconds,
               (ARRAY_AGG(last_error ORDER BY updated_at DESC)
                   FILTER (WHERE status <> 'succeeded'))[1] AS last_error
        FROM jobs
        WHERE status IN ('succeeded', 'failed', 'dead_letter') AND updated_at > NOW() - INTERVAL '24 hours'
        GROUP BY stage ORDER BY failed DESC, finished DESC
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let emails_waiting =
        sqlx::query_scalar("SELECT COUNT(*) FROM email_outbox WHERE status = 'queued'")
            .fetch_one(&state.pool)
            .await
            .map_err(db_err)?;
    let failed_emails = sqlx::query_as(
        r#"
        SELECT id, kind, to_email, subject, last_error, created_at FROM email_outbox
        WHERE status = 'failed' AND created_at > NOW() - INTERVAL '30 days'
        ORDER BY created_at DESC LIMIT 20
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let telegram: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM telegram_bot WHERE chat_id IS NOT NULL)")
            .fetch_one(&state.pool)
            .await
            .map_err(db_err)?;
    let live = state.settings.now();
    let config = &live.config;
    Ok(Json(ServicesResponse {
        providers: live.managed.configured_provider_ids(),
        payments: live.gateways.midtrans.is_some(),
        dollars: live.gateways.dodo.is_some(),
        dollars_sandbox: live.gateways.dodo.is_some() && !config.dodo_live,
        payments_sandbox: live.gateways.midtrans.is_some() && !config.midtrans_production,
        email: config.resend_api_key.is_some(),
        stock_footage: Service::Footage.is_on(config),
        google: state.google.client().await?.is_some(),
        telegram,
        open_signup: config.open_signup,
        models,
        stages,
        emails_waiting,
        failed_emails,
    }))
}
