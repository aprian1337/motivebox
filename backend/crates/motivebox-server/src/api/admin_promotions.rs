//! The operator's side of gifts and promotions: planning one, seeing what it costs before it goes
//! out, and what it brought.

use std::collections::HashSet;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use chrono::{DateTime, Duration, Utc};
use motivebox_core::commerce::{CreditPack, PassPlan, PassTerm};
use motivebox_core::credits::{BillableOperation, estimate_operation_credits};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::promotions::{Audience, CREDIT_COST_IDR, Reward, ShopItem, Tier, presets};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::types::Json as SqlJson;
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::admin::{PAGE_SIZE, audit, offset};
use super::admin_money::{margin_percent, measured_credit_cost};
use super::db_err;
use crate::auth::{Operator, mailbox};
use crate::promotions::{self, candidates, clean_code, describe, recently_given};
use crate::tenancy::as_system;
use crate::{ApiError, AppState};

const MAX_HEADLINE: usize = 80;
const MAX_MESSAGE: usize = 400;
/// People shown as an example of an audience.
const SAMPLE: usize = 8;

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(list_promotions, create_promotion))
        .routes(routes!(preview_promotion))
        .routes(routes!(list_segments))
        .routes(routes!(get_promotion, update_promotion, delete_promotion))
        .routes(routes!(list_promotion_people))
        .routes(routes!(change_promotion))
}

// ---------------------------------------------------------------------------------------------
// Planning

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Delivery {
    /// Once, to everybody who fits at the start.
    Once,
    /// Also to whoever fits later.
    Ongoing,
    /// To people who fit and enter a code.
    Code,
}

impl Delivery {
    fn as_str(self) -> &'static str {
        match self {
            Self::Once => "once",
            Self::Ongoing => "ongoing",
            Self::Code => "code",
        }
    }
}

#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct PromotionPlan {
    /// For operators only.
    pub name: String,
    /// What customers read first.
    pub headline: String,
    pub message: String,
    pub reward: Reward,
    pub audience: Audience,
    pub delivery: Delivery,
    pub code: Option<String>,
    /// Now, when absent.
    pub starts_at: Option<DateTime<Utc>>,
    /// Nothing can be opened or used after this.
    pub ends_at: Option<DateTime<Utc>>,
    /// Days each customer has to open or use it.
    pub open_days: i32,
    pub max_people: Option<i64>,
    /// Leaves out people who got something in this many days.
    pub quiet_days: i32,
    /// Share of the audience that gets nothing, to compare with.
    pub holdout_percent: i32,
    /// Also by email.
    pub notify: bool,
}

impl PromotionPlan {
    fn check(mut self) -> Result<Self, ApiError> {
        let refuse = |why: String| Err(MotiveboxError::Validation(why).into());
        self.name = self.name.trim().to_string();
        self.headline = self.headline.trim().to_string();
        self.message = self.message.trim().to_string();
        let too_long = |text: &str, max: usize| text.chars().count() > max;
        if self.headline.is_empty() || too_long(&self.headline, MAX_HEADLINE) {
            return refuse(format!(
                "write a headline of up to {MAX_HEADLINE} characters"
            ));
        }
        if self.headline.contains(['\n', '\r']) {
            return refuse("write the headline on one line".to_string());
        }
        if self.name.is_empty() {
            self.name.clone_from(&self.headline);
        }
        if too_long(&self.name, MAX_HEADLINE) {
            return refuse(format!("keep the name under {MAX_HEADLINE} characters"));
        }
        if too_long(&self.message, MAX_MESSAGE) {
            return refuse(format!("keep the message under {MAX_MESSAGE} characters"));
        }
        if let Some(problem) = self.reward.problem() {
            return refuse(problem);
        }
        if let Some(problem) = self.audience.problem() {
            return refuse(problem.to_string());
        }
        self.code = match self.delivery {
            Delivery::Code => {
                let code = clean_code(self.code.as_deref().unwrap_or_default());
                let fits = (4..=24).contains(&code.len())
                    && code.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
                if !fits {
                    return refuse("a code has 4 to 24 letters, numbers or dashes".to_string());
                }
                self.quiet_days = 0;
                self.holdout_percent = 0;
                self.notify = false;
                Some(code)
            }
            _ => None,
        };
        if matches!(self.audience, Audience::Chosen { .. }) {
            self.holdout_percent = 0;
        }
        if !(1..=365).contains(&self.open_days) {
            return refuse("people get 1 to 365 days to open or use it".to_string());
        }
        if !(0..=365).contains(&self.quiet_days) || !(0..=50).contains(&self.holdout_percent) {
            return refuse(
                "leave out up to 365 days of earlier gifts, and compare with up to 50%".to_string(),
            );
        }
        if self.max_people.is_some_and(|max| max < 1) {
            return refuse("a promotion reaches at least one workspace".to_string());
        }
        let now = Utc::now();
        if self
            .ends_at
            .is_some_and(|end| end <= self.starts_at.map_or(now, |start| start.max(now)))
        {
            return refuse("choose an end after the start".to_string());
        }
        Ok(self)
    }
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct PreviewRequest {
    pub audience: Audience,
    /// Without one, only the people are counted.
    pub reward: Option<Reward>,
    pub quiet_days: i32,
    pub max_people: Option<i64>,
    pub holdout_percent: i32,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AudiencePerson {
    pub organization_id: Uuid,
    pub name: String,
    pub email: String,
    pub tier: Tier,
    pub days_since_seen: i64,
    pub paid_idr: i64,
}

/// A purchase with the offer applied.
#[derive(Debug, Serialize, ToSchema)]
pub struct OfferMargin {
    pub item: ShopItem,
    pub name: String,
    pub list_idr: i64,
    pub price_idr: i64,
    pub credits: i64,
    pub promo_credits: i64,
    /// Share of the price that is left if every credit is used, without the offer and with it.
    pub list_margin_percent: f64,
    pub margin_percent: f64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PromotionPreview {
    /// Workspaces that fit.
    pub matching: i64,
    /// Of those, left out because they got something lately.
    pub had_recently: i64,
    /// Of those, in the comparison group.
    pub held_out: i64,
    /// Get it now.
    pub people: i64,
    /// Of those, the ones an email may go to.
    pub by_email: i64,
    /// Whether the server can send email at all.
    pub email_ready: bool,
    pub sample: Vec<AudiencePerson>,
    /// The reward in the words of the email.
    pub words: Option<String>,
    pub credit_cost_idr: f64,
    /// False while too little was used to measure, so that the cost is the planned one.
    pub is_cost_measured: bool,
    /// What one gift costs if all of it is used. Unknown for offers, which depend on the purchase.
    pub cost_each_idr: Option<i64>,
    /// The same for everybody it can reach.
    pub cost_idr: Option<i64>,
    /// What one gift costs in the shop.
    pub worth_each_idr: Option<i64>,
    /// For offers.
    pub margins: Vec<OfferMargin>,
}

/// The most the AI in a gift can cost. A pass has no credits, only edits.
fn cost_each(reward: &Reward, credit_cost: f64) -> Option<f64> {
    let credits = match reward {
        Reward::Credits { credits, .. } => *credits,
        Reward::PassDays { plan, days } => {
            let each = estimate_operation_credits(BillableOperation::AiCoEditorPatch);
            plan.ai_edits_per_month() * each * days / 30
        }
        _ => return None,
    };
    Some(credits as f64 * credit_cost)
}

fn margins(reward: &Reward, credit_cost: f64) -> Vec<OfferMargin> {
    let edit = estimate_operation_credits(BillableOperation::AiCoEditorPatch);
    let packs = CreditPack::ALL.into_iter().map(|pack| {
        let name = pack.name().to_string();
        let prices = (pack.price_idr(), pack.price_usd_cents());
        (pack.into(), name, prices, pack.credits(), pack.credits())
    });
    let passes = PassPlan::ALL.into_iter().map(|plan| {
        let month = PassTerm::Month;
        let prices = (plan.price_idr(month), plan.price_usd_cents(month));
        let used = plan.ai_edits_per_month() * edit;
        (plan.into(), plan.name().to_string(), prices, 0, used)
    });
    packs
        .chain(passes)
        .filter_map(|(item, name, (list_idr, list_cents), credits, used)| {
            let deal = reward.deal(item, list_idr, list_cents, credits)?;
            let margin = |price, credits: i64| margin_percent(price, credits as f64 * credit_cost);
            Some(OfferMargin {
                item,
                name,
                list_idr,
                price_idr: deal.price_idr,
                credits,
                promo_credits: deal.promo_credits,
                list_margin_percent: margin(list_idr, used),
                margin_percent: margin(deal.price_idr, used + deal.promo_credits),
            })
        })
        .collect()
}

/// Who a promotion would reach now, and what it can cost.
#[utoipa::path(
    post,
    path = "/api/v1/admin/promotions/preview",
    request_body = PreviewRequest,
    responses((status = 200, body = PromotionPreview), (status = 400, body = ErrorBody))
)]
async fn preview_promotion(
    State(state): State<AppState>,
    Json(req): Json<PreviewRequest>,
) -> Result<Json<PromotionPreview>, ApiError> {
    if let Some(problem) = req.reward.as_ref().and_then(Reward::problem) {
        return Err(MotiveboxError::Validation(problem).into());
    }
    if let Some(problem) = req.audience.problem() {
        return Err(MotiveboxError::Validation(problem.to_string()).into());
    }
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    let recent = recently_given(&mut conn, req.quiet_days.clamp(0, 365)).await?;
    let mut fits = candidates(&mut conn, None).await?;
    drop(conn);
    fits.retain(|person| req.audience.has(&person.facts));
    let matching = fits.len() as i64;
    fits.retain(|person| !recent.contains(&person.facts.workspace));
    let had_recently = matching - fits.len() as i64;
    let mut mailboxes = HashSet::new();
    fits.retain(|person| mailboxes.insert(mailbox(&person.email)));

    // Who is held out depends on the promotion, so here it is a share.
    let left = fits.len() as i64;
    let held_out = left * i64::from(req.holdout_percent.clamp(0, 50)) / 100;
    let people = (left - held_out).min(req.max_people.unwrap_or(i64::MAX));
    let by_email = fits
        .iter()
        .take(people as usize)
        .filter(|person| person.by_email)
        .count() as i64;
    let measured = measured_credit_cost(&state.pool).await?;
    let credit_cost_idr = measured.unwrap_or(CREDIT_COST_IDR);
    let each = req
        .reward
        .as_ref()
        .and_then(|reward| cost_each(reward, credit_cost_idr));
    Ok(Json(PromotionPreview {
        matching,
        had_recently,
        held_out,
        people,
        by_email,
        email_ready: state.config().resend_api_key.is_some(),
        sample: fits
            .into_iter()
            .take(SAMPLE)
            .map(|person| AudiencePerson {
                organization_id: person.facts.workspace,
                name: person.name,
                email: person.email,
                tier: person.facts.tier,
                days_since_seen: person.facts.days_since_seen,
                paid_idr: person.facts.paid_idr,
            })
            .collect(),
        words: req.reward.as_ref().map(describe),
        credit_cost_idr,
        is_cost_measured: measured.is_some(),
        cost_each_idr: each.map(|cost| cost.round() as i64),
        cost_idr: each.map(|cost| (cost * people as f64).round() as i64),
        worth_each_idr: req.reward.as_ref().and_then(Reward::worth_idr),
        margins: req
            .reward
            .as_ref()
            .map(|reward| margins(reward, credit_cost_idr))
            .unwrap_or_default(),
    }))
}

/// An audience that is ready to use.
#[derive(Debug, Serialize, ToSchema)]
pub struct SegmentPreset {
    pub id: String,
    pub name: String,
    pub audience: Audience,
    /// Workspaces that fit now.
    pub matching: i64,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/promotions/segments",
    responses((status = 200, body = [SegmentPreset]))
)]
async fn list_segments(
    State(state): State<AppState>,
) -> Result<Json<Vec<SegmentPreset>>, ApiError> {
    let mut conn = state.pool.acquire().await.map_err(db_err)?;
    let people = candidates(&mut conn, None).await?;
    let segments = presets()
        .into_iter()
        .map(|preset| SegmentPreset {
            id: preset.id.to_string(),
            name: preset.name.to_string(),
            matching: people
                .iter()
                .filter(|person| preset.audience.has(&person.facts))
                .count() as i64,
            audience: preset.audience,
        })
        .collect();
    Ok(Json(segments))
}

// ---------------------------------------------------------------------------------------------
// Promotions and what they brought

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct PromotionResponse {
    pub id: Uuid,
    pub name: String,
    pub headline: String,
    pub message: String,
    #[schema(value_type = Reward)]
    pub reward: SqlJson<Reward>,
    #[schema(value_type = Audience)]
    pub audience: SqlJson<Audience>,
    /// `once`, `ongoing` or `code`.
    pub delivery: String,
    pub code: Option<String>,
    pub starts_at: DateTime<Utc>,
    pub ends_at: Option<DateTime<Utc>>,
    pub open_days: i32,
    pub max_people: Option<i64>,
    pub quiet_days: i32,
    pub holdout_percent: i32,
    pub notify: bool,
    /// `draft`, `scheduled`, `running`, `paused` or `ended`.
    pub state: String,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub launched_at: Option<DateTime<Utc>>,
    /// Workspaces that got it.
    pub given: i64,
    pub opened: i64,
    /// Workspaces that bought something with it.
    pub used: i64,
    /// Workspaces that got nothing, to compare with.
    pub control: i64,
    /// Promo credits that were handed out, used, still open, and lost to time.
    pub credits: i64,
    pub credits_used: i64,
    pub credits_left: i64,
    pub credits_expired: i64,
    /// Payments made with the offer.
    pub orders: i64,
    pub revenue_idr: i64,
    pub discount_idr: i64,
    /// Workspaces that paid within 30 days after they got it, and the same for the ones without.
    pub bought: i64,
    pub control_bought: i64,
    /// What the used promo credits cost.
    #[sqlx(skip)]
    pub cost_idr: i64,
}

const PROMOTION_ROWS: &str = r#"
    SELECT p.*, CASE WHEN p.status = 'running' AND p.starts_at > NOW() THEN 'scheduled'
                     ELSE p.status END AS state,
           g.given, g.opened, g.used, g.control, g.bought, g.control_bought,
           c.credits, c.credits_used, c.credits_left, c.credits_expired,
           o.orders, o.revenue_idr, o.discount_idr
    FROM promotions p
    CROSS JOIN LATERAL (
        SELECT COUNT(*) FILTER (WHERE status <> 'control') AS given,
               COUNT(opened_at) AS opened, COUNT(used_at) AS used,
               COUNT(*) FILTER (WHERE status = 'control') AS control,
               COUNT(*) FILTER (WHERE status <> 'control' AND paid) AS bought,
               COUNT(*) FILTER (WHERE status = 'control' AND paid) AS control_bought
        FROM promotion_gifts s CROSS JOIN LATERAL (
            SELECT EXISTS (
                SELECT 1 FROM payment_orders b
                WHERE b.organization_id = s.organization_id AND b.status = 'paid'
                  AND b.paid_at BETWEEN s.given_at AND s.given_at + INTERVAL '30 days'
            ) AS paid
        ) AS later
        WHERE s.promotion_id = p.id
    ) AS g
    CROSS JOIN LATERAL (
        SELECT COALESCE(SUM(credits), 0)::BIGINT AS credits,
               COALESCE(SUM(credits - remaining - expired), 0)::BIGINT AS credits_used,
               COALESCE(SUM(remaining), 0)::BIGINT AS credits_left,
               COALESCE(SUM(expired), 0)::BIGINT AS credits_expired
        FROM promo_grants WHERE gift_id IN (SELECT id FROM promotion_gifts WHERE promotion_id = p.id)
    ) AS c
    CROSS JOIN LATERAL (
        SELECT COUNT(*) AS orders, COALESCE(SUM(amount_idr), 0)::BIGINT AS revenue_idr,
               COALESCE(SUM(list_idr - amount_idr), 0)::BIGINT AS discount_idr
        FROM payment_orders
        WHERE status = 'paid' AND gift_id IN (SELECT id FROM promotion_gifts WHERE promotion_id = p.id)
    ) AS o
"#;

#[utoipa::path(
    get,
    path = "/api/v1/admin/promotions",
    responses((status = 200, body = [PromotionResponse]))
)]
async fn list_promotions(
    State(state): State<AppState>,
) -> Result<Json<Vec<PromotionResponse>>, ApiError> {
    let mut rows: Vec<PromotionResponse> = sqlx::query_as(&format!(
        "{PROMOTION_ROWS} ORDER BY p.status = 'ended', p.created_at DESC LIMIT 100"
    ))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let cost = measured_credit_cost(&state.pool)
        .await?
        .unwrap_or(CREDIT_COST_IDR);
    for row in &mut rows {
        row.cost_idr = (row.credits_used as f64 * cost).round() as i64;
    }
    Ok(Json(rows))
}

async fn load(state: &AppState, id: Uuid) -> Result<Json<PromotionResponse>, ApiError> {
    let row: Option<PromotionResponse> =
        sqlx::query_as(&format!("{PROMOTION_ROWS} WHERE p.id = $1"))
            .bind(id)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    let mut row = row.ok_or_else(not_found)?;
    let cost = measured_credit_cost(&state.pool).await?;
    row.cost_idr = (row.credits_used as f64 * cost.unwrap_or(CREDIT_COST_IDR)).round() as i64;
    Ok(Json(row))
}

fn not_found() -> MotiveboxError {
    MotiveboxError::NotFound("promotion not found".to_string())
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/promotions/{promotion_id}",
    params(("promotion_id" = Uuid, Path, description = "Promotion")),
    responses((status = 200, body = PromotionResponse), (status = 404, body = ErrorBody))
)]
async fn get_promotion(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<PromotionResponse>, ApiError> {
    load(&state, id).await
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct PromotionPerson {
    pub organization_id: Uuid,
    pub organization_name: String,
    /// `waiting`, `opened`, `used`, `expired` or `control`.
    pub status: String,
    pub given_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
    pub opened_at: Option<DateTime<Utc>>,
    pub used_at: Option<DateTime<Utc>>,
    pub credits: i64,
    pub credits_used: i64,
    /// Paid by this workspace within 30 days after it got it.
    pub paid_after_idr: i64,
}

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PeopleQuery {
    pub page: Option<i64>,
}

/// Who got it, the latest first.
#[utoipa::path(
    get,
    path = "/api/v1/admin/promotions/{promotion_id}/people",
    params(("promotion_id" = Uuid, Path, description = "Promotion"), PeopleQuery),
    responses((status = 200, body = [PromotionPerson]))
)]
async fn list_promotion_people(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Query(query): Query<PeopleQuery>,
) -> Result<Json<Vec<PromotionPerson>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT g.organization_id, o.name AS organization_name, g.status, g.given_at, g.ends_at,
               g.opened_at, g.used_at, COALESCE(c.credits, 0) AS credits,
               COALESCE(c.used, 0) AS credits_used, COALESCE(p.paid, 0) AS paid_after_idr
        FROM promotion_gifts g JOIN organizations o ON o.id = g.organization_id
        CROSS JOIN LATERAL (
            SELECT SUM(credits)::BIGINT AS credits,
                   SUM(credits - remaining - expired)::BIGINT AS used
            FROM promo_grants WHERE gift_id = g.id
        ) AS c
        CROSS JOIN LATERAL (
            SELECT SUM(amount_idr)::BIGINT AS paid FROM payment_orders
            WHERE organization_id = g.organization_id AND status = 'paid'
              AND paid_at BETWEEN g.given_at AND g.given_at + INTERVAL '30 days'
        ) AS p
        WHERE g.promotion_id = $1
        ORDER BY g.given_at DESC, g.id LIMIT $2 OFFSET $3
        "#,
    )
    .bind(id)
    .bind(PAGE_SIZE)
    .bind(offset(query.page))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

async fn save(tx: &mut PgConnection, id: Uuid, plan: &PromotionPlan) -> Result<(), ApiError> {
    let saved = sqlx::query(
        r#"
        UPDATE promotions SET name = $2, headline = $3, message = $4, reward = $5, audience = $6,
               delivery = $7, code = $8, starts_at = COALESCE($9, NOW()), ends_at = $10,
               open_days = $11, max_people = $12, quiet_days = $13, holdout_percent = $14,
               notify = $15
        WHERE id = $1 AND status = 'draft'
        "#,
    )
    .bind(id)
    .bind(&plan.name)
    .bind(&plan.headline)
    .bind(&plan.message)
    .bind(SqlJson(&plan.reward))
    .bind(SqlJson(&plan.audience))
    .bind(plan.delivery.as_str())
    .bind(&plan.code)
    .bind(plan.starts_at)
    .bind(plan.ends_at)
    .bind(plan.open_days)
    .bind(plan.max_people)
    .bind(plan.quiet_days)
    .bind(plan.holdout_percent)
    .bind(plan.notify)
    .execute(tx)
    .await
    .map_err(|err| match err {
        sqlx::Error::Database(db) if db.is_unique_violation() => MotiveboxError::Conflict(
            "another promotion has this code, choose a different one".to_string(),
        )
        .into(),
        err => db_err(err),
    })?;
    if saved.rows_affected() == 0 {
        return Err(MotiveboxError::Conflict(
            "only a draft can be changed, duplicate this one instead".to_string(),
        )
        .into());
    }
    Ok(())
}

/// Stores a draft. Nobody gets anything before it is launched.
#[utoipa::path(
    post,
    path = "/api/v1/admin/promotions",
    request_body = PromotionPlan,
    responses(
        (status = 201, body = PromotionResponse),
        (status = 400, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn create_promotion(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Json(plan): Json<PromotionPlan>,
) -> Result<(StatusCode, Json<PromotionResponse>), ApiError> {
    operator.require(&["finance"])?;
    let plan = plan.check()?;
    let id = Uuid::now_v7();
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO promotions (id, name, headline, reward, audience, delivery, starts_at, open_days, created_by)
        VALUES ($1, '', '', '{}', '{}', 'once', NOW(), 1, $2)
        "#,
    )
    .bind(id)
    .bind(&operator.email)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    save(&mut tx, id, &plan).await?;
    let detail = json!({ "name": plan.name });
    audit(
        &mut tx,
        &operator,
        "promotion.create",
        None,
        Some(id.to_string()),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok((StatusCode::CREATED, load(&state, id).await?))
}

#[utoipa::path(
    put,
    path = "/api/v1/admin/promotions/{promotion_id}",
    params(("promotion_id" = Uuid, Path, description = "Promotion")),
    request_body = PromotionPlan,
    responses(
        (status = 200, body = PromotionResponse),
        (status = 400, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn update_promotion(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(plan): Json<PromotionPlan>,
) -> Result<Json<PromotionResponse>, ApiError> {
    operator.require(&["finance"])?;
    let plan = plan.check()?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    save(&mut tx, id, &plan).await?;
    let detail = json!({ "name": plan.name });
    audit(
        &mut tx,
        &operator,
        "promotion.update",
        None,
        Some(id.to_string()),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    load(&state, id).await
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/promotions/{promotion_id}",
    params(("promotion_id" = Uuid, Path, description = "Promotion")),
    responses((status = 204), (status = 409, body = ErrorBody))
)]
async fn delete_promotion(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    operator.require(&["finance"])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let name: Option<String> = sqlx::query_scalar(
        "DELETE FROM promotions WHERE id = $1 AND status = 'draft' RETURNING name",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let name = name.ok_or_else(|| {
        MotiveboxError::Conflict("only a draft can be deleted, end this one instead".to_string())
    })?;
    let detail = json!({ "name": name });
    audit(
        &mut tx,
        &operator,
        "promotion.delete",
        None,
        Some(id.to_string()),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PromotionStep {
    Launch,
    /// Hides what was not opened or used yet, and hands out nothing.
    Pause,
    Resume,
    /// For good.
    End,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct ChangePromotionRequest {
    pub step: PromotionStep,
    /// With `end`: also takes back the promo credits that were not used yet.
    #[serde(default)]
    pub take_back: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/promotions/{promotion_id}/change",
    params(("promotion_id" = Uuid, Path, description = "Promotion")),
    request_body = ChangePromotionRequest,
    responses(
        (status = 200, body = PromotionResponse),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn change_promotion(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<ChangePromotionRequest>,
) -> Result<Json<PromotionResponse>, ApiError> {
    operator.require(&["finance"])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let found: Option<(String, Option<DateTime<Utc>>)> =
        sqlx::query_as("SELECT status, ends_at FROM promotions WHERE id = $1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
    let (status, ends_at) = found.ok_or_else(not_found)?;
    let (action, next) = match (req.step, status.as_str()) {
        (PromotionStep::Launch, "draft") => ("promotion.launch", "running"),
        (PromotionStep::Pause, "running") => ("promotion.pause", "paused"),
        (PromotionStep::Resume, "paused") => ("promotion.resume", "running"),
        (PromotionStep::End, "running" | "paused") => ("promotion.end", "ended"),
        // A mistake may show only after everything was handed out.
        (PromotionStep::End, "ended") if req.take_back => ("promotion.end", "ended"),
        _ => {
            return Err(MotiveboxError::Conflict(format!(
                "this promotion is {status}, reload the page"
            ))
            .into());
        }
    };
    let soon = Utc::now() + Duration::minutes(1);
    if req.step == PromotionStep::Launch && ends_at.is_some_and(|end| end <= soon) {
        return Err(MotiveboxError::Validation("choose an end after the start".to_string()).into());
    }
    sqlx::query(
        r#"
        UPDATE promotions SET status = $2,
               starts_at = CASE WHEN $3 THEN GREATEST(starts_at, NOW()) ELSE starts_at END,
               launched_at = CASE WHEN $3 THEN NOW() ELSE launched_at END
        WHERE id = $1
        "#,
    )
    .bind(id)
    .bind(next)
    .bind(req.step == PromotionStep::Launch)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    if req.step == PromotionStep::End {
        sqlx::query(
            "UPDATE promotion_gifts SET status = 'expired' WHERE promotion_id = $1 AND status = 'waiting'",
        )
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    let detail = json!({ "take_back": req.take_back });
    audit(
        &mut tx,
        &operator,
        action,
        None,
        Some(id.to_string()),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    match req.step {
        PromotionStep::End if req.take_back => {
            promotions::take_back_promotion(&state.pool, id, &operator.email).await?;
        }
        // It would go out with the next housekeeping anyway, but nobody likes to wait for that.
        PromotionStep::Launch | PromotionStep::Resume => {
            let (pool, app) = (state.pool.clone(), state.config().public_base_url.clone());
            tokio::spawn(as_system(async move {
                if let Err(err) = promotions::run(&pool, &app).await {
                    tracing::warn!(error = %err, "could not hand out promotions right away");
                }
            }));
        }
        _ => {}
    }
    load(&state, id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_offer_shows_what_is_left_of_each_price() {
        let half = Reward::Discount {
            percent: 50,
            items: vec![ShopItem::CreatorPack],
            every_purchase: false,
        };
        let rows = margins(&half, CREDIT_COST_IDR);
        assert_eq!(rows.len(), 1);
        assert!(rows[0].margin_percent < rows[0].list_margin_percent);
        assert_eq!(rows[0].list_idr / 2, rows[0].price_idr);
        assert!(
            margins(
                &Reward::Credits {
                    credits: 10,
                    valid_days: 1
                },
                1.0
            )
            .is_empty()
        );
    }

    #[test]
    fn a_gifted_pass_costs_the_edits_in_it() {
        let gift = Reward::PassDays {
            plan: PassPlan::Editor,
            days: 30,
        };
        let edits = PassPlan::Editor.ai_edits_per_month();
        let each = estimate_operation_credits(BillableOperation::AiCoEditorPatch);
        assert_eq!(cost_each(&gift, 2.0), Some((edits * each * 2) as f64));
    }
}
