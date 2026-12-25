//! The link of an affiliate, what it earned, and the transfers operators make.
//! Ad blockers may stop addresses and element ids with "affiliate" in them, so those say earnings.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::commerce::{
    AFFILIATE_HOLD_DAYS, AFFILIATE_IDR_PER_CREDIT, AFFILIATE_MIN_BANK_IDR, AFFILIATE_MONTHS,
    AFFILIATE_PERCENT,
};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use super::account::{require_role, required};
use super::admin::{audit, required_reason};
use super::db_err;
use crate::affiliates::{self, BankAccount};
use crate::auth::{Account, Operator, OrgRole};
use crate::billing::Plan;
use crate::email::{self, Header, Message};
use crate::payments::{billing_emails, rupiah};
use crate::tenancy::{as_system, current_org};
use crate::{ApiError, AppState};

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Commission {
    pub amount_idr: i64,
    pub created_at: DateTime<Utc>,
    pub available_at: DateTime<Utc>,
    /// The payment was refunded.
    pub reversed: bool,
    pub paid_out: bool,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AffiliatePayout {
    pub id: Uuid,
    /// `credits` or `bank`.
    pub kind: String,
    pub amount_idr: i64,
    pub credits: i64,
    pub bank: Option<String>,
    /// `requested`, `paid` or `refused`.
    pub status: String,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AffiliateResponse {
    pub link: String,
    pub percent: i64,
    /// How long each customer earns something, from the day they signed up.
    pub months: u32,
    pub hold_days: i64,
    pub min_bank_idr: i64,
    /// What a credit costs when earnings are taken as credits.
    pub idr_per_credit: i64,
    pub signed_up: i64,
    pub paying: i64,
    /// Earned, but the payment can still be taken back.
    pub waiting_idr: i64,
    pub available_idr: i64,
    pub paid_out_idr: i64,
    /// The newest 50.
    pub commissions: Vec<Commission>,
    pub payouts: Vec<AffiliatePayout>,
}

#[derive(FromRow)]
struct Totals {
    signed_up: i64,
    paying: i64,
    waiting_idr: i64,
    available_idr: i64,
    paid_out_idr: i64,
}

async fn overview(state: &AppState, org: Uuid) -> Result<AffiliateResponse, ApiError> {
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    let code = affiliates::code_of(&mut conn, org).await?;
    let totals: Totals = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*) FROM referrals WHERE affiliate_id = $1) AS signed_up,
            (SELECT COUNT(DISTINCT o.organization_id)
                FROM referrals r JOIN payment_orders o ON o.organization_id = r.organization_id
                WHERE r.affiliate_id = $1 AND o.status = 'paid') AS paying,
            COALESCE(SUM(amount_idr) FILTER (WHERE payout_id IS NULL AND available_at > NOW()), 0)::BIGINT
                AS waiting_idr,
            COALESCE(SUM(amount_idr) FILTER (WHERE payout_id IS NULL AND available_at <= NOW()), 0)::BIGINT
                AS available_idr,
            COALESCE(SUM(amount_idr) FILTER (WHERE payout_id IS NOT NULL), 0)::BIGINT AS paid_out_idr
        FROM affiliate_commissions WHERE organization_id = $1 AND reversed_at IS NULL
        "#,
    )
    .bind(org)
    .fetch_one(&mut *conn)
    .await
    .map_err(db_err)?;
    let commissions = sqlx::query_as(
        r#"
        SELECT amount_idr, created_at, available_at, reversed_at IS NOT NULL AS reversed,
               payout_id IS NOT NULL AS paid_out
        FROM affiliate_commissions WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 50
        "#,
    )
    .bind(org)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    let payouts = sqlx::query_as(
        r#"
        SELECT id, kind, amount_idr, credits, bank, status, note, created_at
        FROM affiliate_payouts WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 50
        "#,
    )
    .bind(org)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    Ok(AffiliateResponse {
        link: format!("{}/?ref={code}", state.config().public_base_url),
        percent: AFFILIATE_PERCENT,
        months: AFFILIATE_MONTHS,
        hold_days: AFFILIATE_HOLD_DAYS,
        min_bank_idr: AFFILIATE_MIN_BANK_IDR,
        idr_per_credit: AFFILIATE_IDR_PER_CREDIT,
        signed_up: totals.signed_up,
        paying: totals.paying,
        waiting_idr: totals.waiting_idr,
        available_idr: totals.available_idr,
        paid_out_idr: totals.paid_out_idr,
        commissions,
        payouts,
    })
}

/// Only a workspace that buys credits has a wallet to be paid into.
async fn check_member(
    state: &AppState,
    account: Option<&Extension<Account>>,
) -> Result<Uuid, ApiError> {
    require_role(account, OrgRole::Admin)?;
    let org = current_org()?;
    if !Plan::load(&state.config(), &state.pool, org)
        .await?
        .pays_with_credits()
    {
        return Err(MotiveboxError::Forbidden(
            "this workspace does not pay with credits".to_string(),
        )
        .into());
    }
    Ok(org)
}

#[utoipa::path(
    get,
    path = "/api/v1/billing/earnings",
    responses((status = 200, body = AffiliateResponse), (status = 403, body = ErrorBody))
)]
pub(super) async fn get_affiliate(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
) -> Result<Json<AffiliateResponse>, ApiError> {
    let org = check_member(&state, account.as_ref()).await?;
    as_system(overview(&state, org)).await.map(Json)
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PayoutRequest {
    Credits,
    Bank {
        /// A bank or an e-wallet.
        bank: String,
        account_number: String,
        account_name: String,
    },
}

/// Pays out everything that is available.
#[utoipa::path(
    post,
    path = "/api/v1/billing/earnings/payouts",
    request_body = PayoutRequest,
    responses(
        (status = 201, body = AffiliateResponse),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn request_payout(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<PayoutRequest>,
) -> Result<(StatusCode, Json<AffiliateResponse>), ApiError> {
    let org = check_member(&state, account.as_ref()).await?;
    let to = match req {
        PayoutRequest::Credits => None,
        PayoutRequest::Bank {
            bank,
            account_number,
            account_name,
        } => {
            let digits: String = account_number
                .chars()
                .filter(|c| !matches!(c, ' ' | '-' | '.'))
                .collect();
            if !(6..=20).contains(&digits.len()) || !digits.bytes().all(|b| b.is_ascii_digit()) {
                return Err(MotiveboxError::Validation(
                    "enter the account number in digits".to_string(),
                )
                .into());
            }
            Some(BankAccount {
                bank: required(Some(&bank), "name the bank or e-wallet")?.to_string(),
                account_number: digits,
                account_name: required(Some(&account_name), "enter the name on the account")?
                    .to_string(),
            })
        }
    };
    as_system(async {
        let mut tx = state.pool.begin().await.map_err(db_err)?;
        affiliates::pay_out(&mut tx, org, to).await?;
        tx.commit().await.map_err(db_err)?;
        Ok((StatusCode::CREATED, Json(overview(&state, org).await?)))
    })
    .await
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AdminPayout {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub organization_name: String,
    pub amount_idr: i64,
    pub bank: Option<String>,
    /// The last four digits once it is settled.
    pub account_number: Option<String>,
    pub account_name: Option<String>,
    pub status: String,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
    pub settled_at: Option<DateTime<Utc>>,
}

/// Bank transfers for affiliates, the open ones first.
#[utoipa::path(
    get,
    path = "/api/v1/admin/payouts",
    responses((status = 200, body = [AdminPayout]), (status = 403, body = ErrorBody))
)]
pub(super) async fn list_payouts(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<Vec<AdminPayout>>, ApiError> {
    operator.require(&["finance"])?;
    let rows = sqlx::query_as(
        r#"
        SELECT p.id, p.organization_id, o.name AS organization_name, p.amount_idr, p.bank,
               p.account_number, p.account_name, p.status, p.note, p.created_at, p.settled_at
        FROM affiliate_payouts p JOIN organizations o ON o.id = p.organization_id
        WHERE p.kind = 'bank'
        ORDER BY (p.status = 'requested') DESC, p.created_at DESC LIMIT 100
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SettlePayoutRequest {
    /// Whether the money was sent. Otherwise it goes back to what the affiliate can take.
    pub paid: bool,
    /// The reference of the transfer, or why it was refused. The affiliate reads it.
    pub note: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/payouts/{payout_id}/settle",
    params(("payout_id" = Uuid, Path, description = "Payout")),
    request_body = SettlePayoutRequest,
    responses((status = 204), (status = 403, body = ErrorBody), (status = 409, body = ErrorBody))
)]
pub(super) async fn settle_payout(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<SettlePayoutRequest>,
) -> Result<StatusCode, ApiError> {
    operator.require(&["finance"])?;
    let note = required_reason(&req.note)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let org = affiliates::settle(&mut tx, id, req.paid, &note).await?;
    let amount: i64 = sqlx::query_scalar("SELECT amount_idr FROM affiliate_payouts WHERE id = $1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
    let (subject, said) = if req.paid {
        ("Your affiliate earnings are on their way", "We sent")
    } else {
        ("Your payout did not go through", "We could not send")
    };
    for to in billing_emails(&mut tx, org).await? {
        let message = Message {
            organization_id: Some(org),
            kind: "affiliate_payout",
            site: &state.config().public_base_url,
            header: Header::Plain,
            to: &to,
            subject: subject.to_string(),
            paragraphs: vec![format!("{said} {} to your account.", rupiah(amount))],
            details: vec![("Amount", rupiah(amount)), ("Note", note.clone())],
            button: Some((
                "Open billing",
                format!("{}/billing", state.config().public_base_url),
            )),
            dedupe_key: format!("payout:{id}:{to}"),
        };
        email::queue(&mut tx, message).await?;
    }
    let detail = json!({ "note": note, "paid": req.paid, "amount_idr": amount });
    audit(
        &mut tx,
        &operator,
        "payout.settle",
        Some(org),
        Some(id.to_string()),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}
