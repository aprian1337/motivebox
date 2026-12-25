//! The operations console. It signs in separately from customers, always with an authenticator
//! code, and writes every change to the audit log.

use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{AppendHeaders, IntoResponse};
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::commerce::{FREE_CREDITS_PER_MONTH, PassPlan};
use motivebox_core::domain::LOCAL_ORGANIZATION_ID;
use motivebox_core::error::{ErrorBody, MotiveboxError};
use qrcode::QrCode;
use qrcode::render::svg;
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use totp_rs::{Algorithm, TOTP};
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::account::{dead_link, normalize_email, required};
use super::db_err;
use super::members::EmailRequest;
use crate::alerts::{self, Problem};
use crate::auth::{
    ADMIN_COOKIE, ADMIN_SESSION_HOURS, AdminSession, Operator, clear_throttle, hash_password,
    hash_token, new_token, random_bytes, set_cookie, throttle, verify_password,
};
use crate::email::{self, Header, Message};
use crate::vault::{Sealed, Vault};
use crate::{ApiError, AppState};

pub(super) const PAGE_SIZE: i64 = 50;
const INVITE_DAYS: i32 = 14;
const MAX_INVITE_PLAN_DAYS: i32 = 366;
const RESET_DAYS: i32 = 2;
const FORGOT_HOURS: i32 = 2;
const NONCE_LEN: usize = 12;

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(admin_session))
        .routes(routes!(admin_login))
        .routes(routes!(admin_forgot_password))
        .routes(routes!(admin_setup))
        .routes(routes!(admin_enroll))
        .routes(routes!(admin_verify))
        .routes(routes!(admin_logout))
        .routes(routes!(overview))
        .routes(routes!(list_organizations))
        .routes(routes!(get_organization, update_organization))
        .routes(routes!(create_password_reset))
        .routes(routes!(list_invites, create_invite))
        .routes(routes!(revoke_invite))
        .routes(routes!(list_jobs))
        .routes(routes!(change_job))
        .routes(routes!(list_audit_logs))
        .routes(routes!(list_operators, create_operator))
        .routes(routes!(update_operator))
}

// ---------------------------------------------------------------------------------------------
// Sign-in

#[derive(Debug, Serialize, ToSchema)]
pub struct AdminSessionResponse {
    /// `signed_out`, `enroll` (no authenticator yet), `code` (needs a code) or `ready`.
    pub step: String,
    pub email: Option<String>,
    pub role: Option<String>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/auth/session",
    responses((status = 200, body = AdminSessionResponse))
)]
async fn admin_session(
    State(state): State<AppState>,
    session: Option<Extension<AdminSession>>,
) -> Result<Json<AdminSessionResponse>, ApiError> {
    let Some(Extension(session)) = session else {
        return Ok(Json(AdminSessionResponse {
            step: "signed_out".to_string(),
            email: None,
            role: None,
        }));
    };
    let step = if session.mfa_passed {
        "ready"
    } else {
        next_step(&state, session.operator.id).await?
    };
    Ok(Json(AdminSessionResponse {
        step: step.to_string(),
        email: Some(session.operator.email),
        role: Some(session.operator.role),
    }))
}

async fn next_step(state: &AppState, admin_id: Uuid) -> Result<&'static str, ApiError> {
    let enrolled: bool = sqlx::query_scalar(
        "SELECT totp_confirmed_at IS NOT NULL FROM platform_admins WHERE id = $1",
    )
    .bind(admin_id)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(if enrolled { "code" } else { "enroll" })
}

/// Starts a session that can do nothing until an authenticator code is given.
async fn start_admin_session(
    state: &AppState,
    admin_id: Uuid,
    email: String,
    role: String,
) -> Result<impl IntoResponse + use<>, ApiError> {
    let (token, token_hash) = new_token();
    sqlx::query(
        r#"
        INSERT INTO admin_sessions (token_hash, admin_id, expires_at)
        VALUES ($1, $2, NOW() + make_interval(hours => $3))
        "#,
    )
    .bind(token_hash)
    .bind(admin_id)
    .bind(ADMIN_SESSION_HOURS as i32)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    let step = next_step(state, admin_id).await?;
    let cookie = set_cookie(ADMIN_COOKIE, &token, ADMIN_SESSION_HOURS * 3600)?;
    Ok((
        AppendHeaders([(header::SET_COOKIE, cookie)]),
        Json(AdminSessionResponse {
            step: step.to_string(),
            email: Some(email),
            role: Some(role),
        }),
    ))
}

#[derive(Deserialize, ToSchema)]
pub struct AdminLoginRequest {
    pub email: String,
    pub password: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/auth/login",
    request_body = AdminLoginRequest,
    responses(
        (status = 200, body = AdminSessionResponse),
        (status = 401, body = ErrorBody),
        (status = 429, body = ErrorBody)
    )
)]
async fn admin_login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<AdminLoginRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let email = normalize_email(&req.email)?;
    let subject = format!("admin:{email}");
    throttle(&state.pool, &headers, &subject).await?;
    let row: Option<(Uuid, String, Option<String>)> = sqlx::query_as(
        "SELECT id, role, password_hash FROM platform_admins WHERE email = $1 AND disabled_at IS NULL",
    )
    .bind(&email)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?;
    let stored = row.as_ref().and_then(|r| r.2.clone());
    if !verify_password(&req.password, stored).await? {
        return Err(wrong_credentials());
    }
    let (id, role, _) = row.ok_or_else(wrong_credentials)?;
    clear_throttle(&state.pool, &headers, &subject).await?;
    start_admin_session(&state, id, email, role).await
}

fn wrong_credentials() -> ApiError {
    MotiveboxError::Unauthorized("the email or password is not right".to_string()).into()
}

/// Emails an operator a link to choose a new password. The answer is the same for any address.
///
/// Only the password is replaced: signing in still takes a code. Without an authenticator the
/// mailbox alone would open the console, so such an account needs a setup link instead.
#[utoipa::path(
    post,
    path = "/api/v1/admin/auth/forgot-password",
    request_body = EmailRequest,
    responses((status = 202), (status = 400, body = ErrorBody), (status = 429, body = ErrorBody))
)]
async fn admin_forgot_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<EmailRequest>,
) -> Result<StatusCode, ApiError> {
    let email = normalize_email(&req.email)?;
    throttle(&state.pool, &headers, &format!("admin-mail:{email}")).await?;
    let config = state.config();
    if config.resend_api_key.is_none() {
        return Err(MotiveboxError::Validation(
            "email is not set up on this server yet, make a link there with scripts/operator-link.sh"
                .to_string(),
        )
        .into());
    }
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let admin_id: Option<Uuid> = sqlx::query_scalar(
        r#"
        SELECT id FROM platform_admins
        WHERE email = $1 AND disabled_at IS NULL AND totp_confirmed_at IS NOT NULL
        "#,
    )
    .bind(&email)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    if let Some(admin_id) = admin_id {
        drop_reset_links(&mut tx, admin_id).await?;
        let link_id = Uuid::now_v7();
        let (token, token_hash) = new_token();
        sqlx::query(
            r#"
            INSERT INTO account_links (token_hash, id, kind, email, admin_id, created_by, expires_at)
            VALUES ($1, $2, 'admin_reset', $3, $4, $3, NOW() + make_interval(hours => $5))
            "#,
        )
        .bind(token_hash)
        .bind(link_id)
        .bind(&email)
        .bind(admin_id)
        .bind(FORGOT_HOURS)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        let message = Message {
            organization_id: None,
            kind: "admin_reset",
            site: &config.public_base_url,
            header: Header::Plain,
            to: &email,
            subject: "Choose a new password for the console".to_string(),
            paragraphs: vec![format!(
                "This link works once, for {FORGOT_HOURS} hours. You still need the code from your authenticator app to sign in. If you did not ask for it, ignore this email."
            )],
            details: vec![],
            button: Some((
                "Choose a new password",
                format!("{}/reset/{token}", config.admin_base_url),
            )),
            dedupe_key: format!("admin-reset:{link_id}"),
        };
        email::queue(&mut tx, message).await?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::ACCEPTED)
}

/// Ends the emailed links of an operator that were not used yet.
async fn drop_reset_links(conn: &mut PgConnection, admin_id: Uuid) -> Result<(), ApiError> {
    sqlx::query(
        "DELETE FROM account_links WHERE kind = 'admin_reset' AND admin_id = $1 AND used_at IS NULL",
    )
    .bind(admin_id)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

#[derive(Deserialize, ToSchema)]
pub struct AdminSetupRequest {
    pub token: String,
    pub password: String,
}

/// Chooses a password from a one-time link. A setup link also starts over with the authenticator,
/// an emailed reset link does not.
#[utoipa::path(
    post,
    path = "/api/v1/admin/auth/setup",
    request_body = AdminSetupRequest,
    responses(
        (status = 200, body = AdminSessionResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn admin_setup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<AdminSetupRequest>,
) -> Result<impl IntoResponse, ApiError> {
    throttle(&state.pool, &headers, "admin-setup").await?;
    let hash = hash_password(&req.password).await?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let (admin_id, starts_over): (Uuid, bool) = sqlx::query_as(
        r#"
        UPDATE account_links SET used_at = NOW()
        WHERE token_hash = $1 AND kind IN ('admin_setup', 'admin_reset')
          AND used_at IS NULL AND expires_at > NOW()
        RETURNING admin_id, kind = 'admin_setup'
        "#,
    )
    .bind(hash_token(&req.token))
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(dead_link)?;
    let (email, role): (String, String) = sqlx::query_as(
        r#"
        UPDATE platform_admins
        SET password_hash = $1,
            totp_secret = CASE WHEN $3 THEN NULL ELSE totp_secret END,
            totp_confirmed_at = CASE WHEN $3 THEN NULL ELSE totp_confirmed_at END
        WHERE id = $2 AND disabled_at IS NULL AND ($3 OR totp_confirmed_at IS NOT NULL)
        RETURNING email, role
        "#,
    )
    .bind(hash)
    .bind(admin_id)
    .bind(starts_over)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(dead_link)?;
    sqlx::query("DELETE FROM admin_sessions WHERE admin_id = $1")
        .bind(admin_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    drop_reset_links(&mut tx, admin_id).await?;
    let operator = Operator {
        id: admin_id,
        email,
        role,
    };
    let action = if starts_over {
        "admin.setup"
    } else {
        "admin.password_reset"
    };
    audit(&mut tx, &operator, action, None, None, json!({})).await?;
    tx.commit().await.map_err(db_err)?;
    start_admin_session(&state, admin_id, operator.email, operator.role).await
}

fn waiting_session(session: Option<Extension<AdminSession>>) -> Result<AdminSession, ApiError> {
    session.map(|Extension(s)| s).ok_or_else(|| {
        MotiveboxError::Unauthorized("sign in with your password first".to_string()).into()
    })
}

fn admin_vault(state: &AppState) -> Result<&Vault, ApiError> {
    state
        .vault
        .as_ref()
        .ok_or_else(|| MotiveboxError::Internal("VAULT_KEY is not configured".to_string()).into())
}

fn authenticator(secret: Vec<u8>, email: &str) -> Result<TOTP, ApiError> {
    TOTP::new(
        Algorithm::SHA1,
        6,
        1,
        30,
        secret,
        Some("Motivebox Admin".to_string()),
        email.to_string(),
    )
    .map_err(|err| MotiveboxError::Internal(format!("authenticator setup failed: {err}")).into())
}

#[derive(Debug, Serialize, ToSchema)]
pub struct EnrollResponse {
    /// For typing into the authenticator app by hand.
    pub secret: String,
    /// The same as a QR code, as an SVG image.
    pub qr_svg: String,
}

/// Creates the authenticator secret. It counts only once a code from it is accepted.
#[utoipa::path(
    post,
    path = "/api/v1/admin/auth/enroll",
    responses((status = 200, body = EnrollResponse), (status = 409, body = ErrorBody))
)]
async fn admin_enroll(
    State(state): State<AppState>,
    session: Option<Extension<AdminSession>>,
) -> Result<Json<EnrollResponse>, ApiError> {
    let session = waiting_session(session)?;
    let admin_id = session.operator.id;
    let vault = admin_vault(&state)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let (stored, confirmed): (Option<Vec<u8>>, bool) = sqlx::query_as(
        "SELECT totp_secret, totp_confirmed_at IS NOT NULL FROM platform_admins WHERE id = $1 FOR UPDATE",
    )
    .bind(admin_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    if confirmed {
        return Err(MotiveboxError::Conflict(
            "an authenticator is already set up for this account".to_string(),
        )
        .into());
    }
    let secret = match stored {
        // Opening the page twice shows the same code, so whichever was scanned works.
        Some(stored) => open_totp_secret(vault, admin_id, &stored)?,
        None => {
            let secret = random_bytes::<20>().to_vec();
            let sealed = vault.seal(&secret, &totp_context(admin_id))?;
            sqlx::query("UPDATE platform_admins SET totp_secret = $1 WHERE id = $2")
                .bind([sealed.nonce, sealed.ciphertext].concat())
                .bind(admin_id)
                .execute(&mut *tx)
                .await
                .map_err(db_err)?;
            secret
        }
    };
    tx.commit().await.map_err(db_err)?;
    let totp = authenticator(secret, &session.operator.email)?;
    let qr_svg = QrCode::new(totp.get_url())
        .map_err(|err| MotiveboxError::Internal(format!("QR code failed: {err}")))?
        .render::<svg::Color<'_>>()
        .min_dimensions(200, 200)
        .build();
    Ok(Json(EnrollResponse {
        secret: totp.get_secret_base32(),
        qr_svg,
    }))
}

fn open_totp_secret(vault: &Vault, admin_id: Uuid, stored: &[u8]) -> Result<Vec<u8>, ApiError> {
    let (nonce, ciphertext) = stored.split_at(stored.len().min(NONCE_LEN));
    let sealed = Sealed {
        nonce: nonce.to_vec(),
        ciphertext: ciphertext.to_vec(),
    };
    Ok(vault.open(&sealed, &totp_context(admin_id))?)
}

fn totp_context(admin_id: Uuid) -> String {
    format!("{admin_id}/totp")
}

#[derive(Deserialize, ToSchema)]
pub struct VerifyCodeRequest {
    pub code: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/auth/verify",
    request_body = VerifyCodeRequest,
    responses(
        (status = 200, body = AdminSessionResponse),
        (status = 401, body = ErrorBody),
        (status = 429, body = ErrorBody)
    )
)]
async fn admin_verify(
    State(state): State<AppState>,
    headers: HeaderMap,
    session: Option<Extension<AdminSession>>,
    Json(req): Json<VerifyCodeRequest>,
) -> Result<Json<AdminSessionResponse>, ApiError> {
    let session = waiting_session(session)?;
    let operator = session.operator;
    let subject = format!("admin-code:{}", operator.id);
    throttle(&state.pool, &headers, &subject).await?;

    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let (stored, last_step): (Option<Vec<u8>>, i64) = sqlx::query_as(
        "SELECT totp_secret, totp_last_step FROM platform_admins WHERE id = $1 FOR UPDATE",
    )
    .bind(operator.id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    let stored = stored
        .ok_or_else(|| MotiveboxError::Validation("set up an authenticator first".to_string()))?;
    let secret = open_totp_secret(admin_vault(&state)?, operator.id, &stored)?;
    let totp = authenticator(secret, &operator.email)?;
    let code: String = req.code.chars().filter(char::is_ascii_digit).collect();
    let Some(step) = accepted_step(&totp, &code, Utc::now().timestamp(), last_step) else {
        return Err(MotiveboxError::Unauthorized(
            "this code is not right, wait for the next one".to_string(),
        )
        .into());
    };
    sqlx::query(
        r#"
        UPDATE platform_admins
        SET totp_last_step = $1, totp_confirmed_at = COALESCE(totp_confirmed_at, NOW())
        WHERE id = $2
        "#,
    )
    .bind(step)
    .bind(operator.id)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    sqlx::query("UPDATE admin_sessions SET mfa_passed = TRUE WHERE token_hash = $1")
        .bind(session.token_hash)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    audit(&mut tx, &operator, "admin.sign_in", None, None, json!({})).await?;
    tx.commit().await.map_err(db_err)?;
    clear_throttle(&state.pool, &headers, &subject).await?;
    Ok(Json(AdminSessionResponse {
        step: "ready".to_string(),
        email: Some(operator.email),
        role: Some(operator.role),
    }))
}

/// The time step a code belongs to, if it is current (or one step off) and was not used before.
fn accepted_step(totp: &TOTP, code: &str, now: i64, last_step: i64) -> Option<i64> {
    let current = now / 30;
    (current - 1..=current + 1)
        .filter(|step| *step > last_step)
        .find(|step| code.len() == 6 && totp.generate((step * 30) as u64) == code)
}

#[utoipa::path(post, path = "/api/v1/admin/auth/logout", responses((status = 204)))]
async fn admin_logout(
    State(state): State<AppState>,
    session: Option<Extension<AdminSession>>,
) -> Result<impl IntoResponse, ApiError> {
    if let Some(Extension(session)) = session {
        sqlx::query("DELETE FROM admin_sessions WHERE token_hash = $1")
            .bind(session.token_hash)
            .execute(&state.pool)
            .await
            .map_err(db_err)?;
    }
    let cookie = set_cookie(ADMIN_COOKIE, "", 0)?;
    Ok((
        StatusCode::NO_CONTENT,
        AppendHeaders([(header::SET_COOKIE, cookie)]),
    ))
}

/// Why an operator did something. It ends up in the audit log.
pub(super) fn required_reason(reason: &str) -> Result<String, ApiError> {
    let reason = reason.trim();
    if reason.is_empty() || reason.chars().count() > 500 {
        return Err(
            MotiveboxError::Validation("say why, in up to 500 characters".to_string()).into(),
        );
    }
    Ok(reason.to_string())
}

/// Records a change in the same transaction that makes it.
pub(super) async fn audit(
    conn: &mut PgConnection,
    operator: &Operator,
    action: &str,
    organization_id: Option<Uuid>,
    target: Option<String>,
    detail: Value,
) -> Result<(), ApiError> {
    sqlx::query(
        r#"
        INSERT INTO audit_logs (id, actor, action, organization_id, target, detail_json)
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(&operator.email)
    .bind(action)
    .bind(organization_id)
    .bind(target)
    .bind(detail)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Overview

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct DailyActivity {
    pub day: DateTime<Utc>,
    pub episodes: i64,
    pub exports: i64,
    pub failed_jobs: i64,
    pub usd_cost: Decimal,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct OverviewTotals {
    pub organizations: i64,
    pub suspended_organizations: i64,
    /// Workspaces that made or changed an episode in the last 7 days.
    pub active_organizations: i64,
    /// Of the workspaces active the week before, how many came back this week.
    pub returning_organizations: i64,
    pub previously_active_organizations: i64,
    pub published_videos: i64,
    pub queued_jobs: i64,
    pub running_jobs: i64,
    pub oldest_queued_seconds: Option<i64>,
    /// Renders in the last 24 hours.
    pub renders: i64,
    pub failed_renders: i64,
    pub failed_jobs: i64,
    pub usd_cost_today: Decimal,
    pub managed_usd_cost_month: Decimal,
    pub revenue_idr_month: i64,
    /// Payments and emails that wait for a person.
    pub payments_to_review: i64,
    pub payouts_to_send: i64,
    pub failed_emails: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct OverviewResponse {
    pub totals: OverviewTotals,
    /// The last 14 days in Jakarta time, oldest first.
    pub days: Vec<DailyActivity>,
    /// What needs an operator now.
    pub problems: Vec<Problem>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/overview",
    responses((status = 200, body = OverviewResponse))
)]
async fn overview(State(state): State<AppState>) -> Result<Json<OverviewResponse>, ApiError> {
    let totals = sqlx::query_as(
        r#"
        WITH this_week AS (
            SELECT DISTINCT organization_id FROM jobs
            WHERE created_at > NOW() - INTERVAL '7 days' AND organization_id <> $1
        ), last_week AS (
            SELECT DISTINCT organization_id FROM jobs
            WHERE created_at BETWEEN NOW() - INTERVAL '14 days' AND NOW() - INTERVAL '7 days'
              AND organization_id <> $1
        ), day_jobs AS (
            SELECT stage, status FROM jobs WHERE updated_at > NOW() - INTERVAL '24 hours'
        )
        SELECT
            (SELECT COUNT(*) FROM organizations WHERE id <> $1) AS organizations,
            (SELECT COUNT(*) FROM organizations WHERE status = 'suspended') AS suspended_organizations,
            (SELECT COUNT(*) FROM this_week) AS active_organizations,
            (SELECT COUNT(*) FROM last_week JOIN this_week USING (organization_id)) AS returning_organizations,
            (SELECT COUNT(*) FROM last_week) AS previously_active_organizations,
            (SELECT COUNT(*) FROM videos WHERE published_at IS NOT NULL) AS published_videos,
            (SELECT COUNT(*) FROM jobs WHERE status = 'queued') AS queued_jobs,
            (SELECT COUNT(*) FROM jobs WHERE status = 'running') AS running_jobs,
            (SELECT EXTRACT(EPOCH FROM NOW() - MIN(run_after))::BIGINT FROM jobs
                WHERE status = 'queued' AND run_after <= NOW()) AS oldest_queued_seconds,
            (SELECT COUNT(*) FROM day_jobs
                WHERE stage = 'render' AND status IN ('succeeded', 'failed', 'dead_letter')) AS renders,
            (SELECT COUNT(*) FROM day_jobs
                WHERE stage = 'render' AND status IN ('failed', 'dead_letter')) AS failed_renders,
            (SELECT COUNT(*) FROM day_jobs WHERE status IN ('failed', 'dead_letter')) AS failed_jobs,
            (SELECT COALESCE(SUM(actual_usd_cost), 0) FROM usage_cost_events
                WHERE created_at >= DATE_TRUNC('day', NOW(), 'Asia/Jakarta')) AS usd_cost_today,
            (SELECT COALESCE(SUM(actual_usd_cost), 0) FROM usage_cost_events
                WHERE billing_mode = 'managed'
                  AND created_at >= DATE_TRUNC('month', NOW(), 'Asia/Jakarta')) AS managed_usd_cost_month,
            (SELECT COALESCE(SUM(amount_idr), 0)::BIGINT FROM payment_orders
                WHERE status = 'paid'
                  AND paid_at >= DATE_TRUNC('month', NOW(), 'Asia/Jakarta')) AS revenue_idr_month,
            (SELECT COUNT(*) FROM payment_orders WHERE review_note IS NOT NULL) AS payments_to_review,
            (SELECT COUNT(*) FROM affiliate_payouts WHERE status = 'requested') AS payouts_to_send,
            (SELECT COUNT(*) FROM email_outbox
                WHERE status = 'failed' AND created_at > NOW() - INTERVAL '24 hours') AS failed_emails
        "#,
    )
    // The local workspace only holds the bundled files here.
    .bind(LOCAL_ORGANIZATION_ID)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let days = sqlx::query_as(
        r#"
        SELECT
            day,
            (SELECT COUNT(*) FROM videos WHERE created_at >= day AND created_at < day + INTERVAL '1 day') AS episodes,
            (SELECT COUNT(*) FROM render_artifacts WHERE created_at >= day AND created_at < day + INTERVAL '1 day') AS exports,
            (SELECT COUNT(*) FROM jobs WHERE status IN ('failed', 'dead_letter')
                AND updated_at >= day AND updated_at < day + INTERVAL '1 day') AS failed_jobs,
            (SELECT COALESCE(SUM(actual_usd_cost), 0) FROM usage_cost_events
                WHERE created_at >= day AND created_at < day + INTERVAL '1 day') AS usd_cost
        FROM GENERATE_SERIES(
            DATE_TRUNC('day', NOW(), 'Asia/Jakarta') - INTERVAL '13 days',
            DATE_TRUNC('day', NOW(), 'Asia/Jakarta'),
            INTERVAL '1 day'
        ) AS day
        ORDER BY day
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let signs = alerts::signs(&state.pool, &state.config(), &state.storage).await?;
    let problems = alerts::problems(&signs);
    Ok(Json(OverviewResponse {
        totals,
        days,
        problems,
    }))
}

// ---------------------------------------------------------------------------------------------
// Workspaces

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct OrganizationQuery {
    /// Matches the workspace name or a member's email.
    pub search: Option<String>,
    pub page: Option<i64>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct OrganizationRow {
    pub id: Uuid,
    pub name: String,
    pub status: String,
    pub suspended_reason: Option<String>,
    pub ai_access: String,
    pub owner_email: Option<String>,
    pub videos: i64,
    pub published_videos: i64,
    pub usd_cost: Decimal,
    pub storage_bytes: i64,
    pub last_active_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

const ORGANIZATION_ROWS: &str = r#"
    SELECT o.id, o.name, o.status, o.suspended_reason, o.ai_access, o.created_at,
        (SELECT u.email FROM organization_members m JOIN users u ON u.id = m.user_id
            WHERE m.organization_id = o.id ORDER BY (m.role = 'owner') DESC, m.created_at LIMIT 1) AS owner_email,
        (SELECT COUNT(*) FROM videos v WHERE v.organization_id = o.id) AS videos,
        (SELECT COUNT(*) FROM videos v WHERE v.organization_id = o.id AND v.published_at IS NOT NULL) AS published_videos,
        (SELECT COALESCE(SUM(actual_usd_cost), 0) FROM usage_cost_events c WHERE c.organization_id = o.id) AS usd_cost,
        (SELECT COALESCE(SUM(bytes), 0)::BIGINT FROM assets a WHERE a.organization_id = o.id) AS storage_bytes,
        (SELECT MAX(last_seen_at) FROM sessions s WHERE s.organization_id = o.id) AS last_active_at
    FROM organizations o
"#;

#[utoipa::path(
    get,
    path = "/api/v1/admin/organizations",
    params(OrganizationQuery),
    responses((status = 200, body = [OrganizationRow]))
)]
async fn list_organizations(
    State(state): State<AppState>,
    Query(query): Query<OrganizationQuery>,
) -> Result<Json<Vec<OrganizationRow>>, ApiError> {
    let sql = format!(
        r#"{ORGANIZATION_ROWS}
        WHERE o.id <> $4 AND ($1 = '' OR STRPOS(LOWER(o.name), $1) > 0 OR EXISTS (
            SELECT 1 FROM organization_members m JOIN users u ON u.id = m.user_id
            WHERE m.organization_id = o.id AND STRPOS(u.email, $1) > 0
        ))
        ORDER BY o.created_at DESC LIMIT $2 OFFSET $3"#
    );
    let rows = sqlx::query_as(&sql)
        .bind(query.search.unwrap_or_default().trim().to_lowercase())
        .bind(PAGE_SIZE)
        .bind(offset(query.page))
        .bind(LOCAL_ORGANIZATION_ID)
        .fetch_all(&state.pool)
        .await
        .map_err(db_err)?;
    Ok(Json(rows))
}

pub(super) fn offset(page: Option<i64>) -> i64 {
    page.unwrap_or(0).clamp(0, 10_000) * PAGE_SIZE
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct MemberRow {
    pub user_id: Uuid,
    pub email: String,
    pub name: String,
    pub role: String,
    pub last_login_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct OrganizationDetail {
    pub organization: OrganizationRow,
    pub members: Vec<MemberRow>,
    pub recent_jobs: Vec<AdminJobRow>,
    pub audit: Vec<AuditRow>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/organizations/{organization_id}",
    params(("organization_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, body = OrganizationDetail), (status = 404, body = ErrorBody))
)]
async fn get_organization(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<OrganizationDetail>, ApiError> {
    let organization = sqlx::query_as(&format!("{ORGANIZATION_ROWS} WHERE o.id = $1"))
        .bind(id)
        .fetch_optional(&state.pool)
        .await
        .map_err(db_err)?
        .ok_or_else(|| MotiveboxError::NotFound("workspace not found".to_string()))?;
    let members = sqlx::query_as(
        r#"
        SELECT u.id AS user_id, u.email, u.name, m.role, u.last_login_at
        FROM organization_members m JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1 ORDER BY m.created_at
        "#,
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let recent_jobs = sqlx::query_as(&format!(
        "{JOB_ROWS} WHERE j.organization_id = $1 ORDER BY j.created_at DESC LIMIT 20"
    ))
    .bind(id)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let audit = sqlx::query_as(
        r#"
        SELECT id, actor, action, organization_id, target, detail_json, created_at
        FROM audit_logs WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 20
        "#,
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(OrganizationDetail {
        organization,
        members,
        recent_jobs,
        audit,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(tag = "change", rename_all = "snake_case")]
pub enum OrganizationChange {
    /// Signs everyone out and stops the workspace's jobs. Nothing is deleted.
    Suspend {
        reason: String,
    },
    Reactivate,
    /// `managed`, `byok` or `credits`.
    SetAiAccess {
        ai_access: String,
    },
}

#[utoipa::path(
    patch,
    path = "/api/v1/admin/organizations/{organization_id}",
    params(("organization_id" = Uuid, Path, description = "Workspace")),
    request_body = OrganizationChange,
    responses(
        (status = 200, body = OrganizationDetail),
        (status = 403, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn update_organization(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(change): Json<OrganizationChange>,
) -> Result<Json<OrganizationDetail>, ApiError> {
    operator.require(&["ops"])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let (action, detail, status, reason, ai_access) = match change {
        OrganizationChange::Suspend { reason } => {
            let reason = reason.trim().to_string();
            if reason.is_empty() {
                return Err(
                    MotiveboxError::Validation("say why it is suspended".to_string()).into(),
                );
            }
            let detail = json!({ "reason": reason });
            (
                "organization.suspend",
                detail,
                Some("suspended"),
                Some(reason),
                None,
            )
        }
        OrganizationChange::Reactivate => (
            "organization.reactivate",
            json!({}),
            Some("active"),
            None,
            None,
        ),
        OrganizationChange::SetAiAccess { ai_access } => {
            if !matches!(ai_access.as_str(), "managed" | "byok" | "credits") {
                return Err(MotiveboxError::Validation("unknown AI access".to_string()).into());
            }
            let detail = json!({ "ai_access": ai_access });
            (
                "organization.set_ai_access",
                detail,
                None,
                None,
                Some(ai_access),
            )
        }
    };
    let updated = sqlx::query(
        r#"
        UPDATE organizations
        SET status = COALESCE($2, status),
            suspended_reason = CASE WHEN $2 IS NULL THEN suspended_reason ELSE $3 END,
            ai_access = COALESCE($4, ai_access),
            updated_at = NOW()
        WHERE id = $1
        "#,
    )
    .bind(id)
    .bind(status)
    .bind(reason)
    .bind(ai_access)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    if updated.rows_affected() == 0 {
        return Err(MotiveboxError::NotFound("workspace not found".to_string()).into());
    }
    if status == Some("suspended") {
        sqlx::query("DELETE FROM sessions WHERE organization_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        sqlx::query(
            "UPDATE jobs SET cancel_requested = TRUE, updated_at = NOW() WHERE organization_id = $1 AND status = 'running'",
        )
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    audit(&mut tx, &operator, action, Some(id), None, detail).await?;
    tx.commit().await.map_err(db_err)?;
    get_organization(State(state), Path(id)).await
}

/// A one-time link. It is shown once; only its hash is stored.
#[derive(Debug, Serialize, ToSchema)]
pub struct IssuedLink {
    pub url: String,
    pub expires_at: DateTime<Utc>,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/users/{user_id}/password-reset",
    params(("user_id" = Uuid, Path, description = "User")),
    responses((status = 201, body = IssuedLink), (status = 404, body = ErrorBody))
)]
async fn create_password_reset(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(user_id): Path<Uuid>,
) -> Result<(StatusCode, Json<IssuedLink>), ApiError> {
    operator.require(&["ops", "support"])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let (email, organization_id): (String, Option<Uuid>) = sqlx::query_as(
        r#"
        SELECT email, (SELECT organization_id FROM organization_members WHERE user_id = u.id LIMIT 1)
        FROM users u WHERE id = $1
        "#,
    )
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound("user not found".to_string()))?;
    let (token, token_hash) = new_token();
    let expires_at: DateTime<Utc> = sqlx::query_scalar(
        r#"
        INSERT INTO account_links (token_hash, id, kind, email, user_id, created_by, expires_at)
        VALUES ($1, $2, 'password_reset', $3, $4, $5, NOW() + make_interval(days => $6))
        RETURNING expires_at
        "#,
    )
    .bind(token_hash)
    .bind(Uuid::now_v7())
    .bind(&email)
    .bind(user_id)
    .bind(&operator.email)
    .bind(RESET_DAYS)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    audit(
        &mut tx,
        &operator,
        "user.password_reset_link",
        organization_id,
        Some(email),
        json!({}),
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok((
        StatusCode::CREATED,
        Json(IssuedLink {
            url: format!("{}/welcome/{token}", state.config().public_base_url),
            expires_at,
        }),
    ))
}

// ---------------------------------------------------------------------------------------------
// Invitations

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct InviteRow {
    pub id: Uuid,
    pub email: String,
    pub note: Option<String>,
    pub ai_access: String,
    /// The plan that the workspace starts with, and for how many days.
    pub plan: Option<String>,
    pub plan_days: Option<i32>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub used_at: Option<DateTime<Utc>>,
    /// `queued`, `sent` or `failed`. None if the operator passed on the link.
    pub email_status: Option<String>,
    pub email_error: Option<String>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/invites",
    responses((status = 200, body = [InviteRow]))
)]
async fn list_invites(State(state): State<AppState>) -> Result<Json<Vec<InviteRow>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT l.id, l.email, l.note, l.ai_access, l.plan, l.plan_days, l.created_by, l.created_at, l.expires_at, l.used_at,
               m.status AS email_status, m.last_error AS email_error
        FROM account_links l
        LEFT JOIN email_outbox m ON m.dedupe_key = 'invite:' || l.id::TEXT
        WHERE l.kind = 'invite'
        ORDER BY (l.used_at IS NULL) DESC, l.created_at DESC LIMIT 200
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Clone, Copy, Deserialize, ToSchema)]
pub struct InvitePlan {
    pub plan: PassPlan,
    pub days: i32,
}

impl InvitePlan {
    fn problem(self, ai_access: &str) -> Option<String> {
        if ai_access != "credits" {
            Some("a plan is for workspaces that use credits".to_string())
        } else if !(1..=MAX_INVITE_PLAN_DAYS).contains(&self.days) {
            Some(format!(
                "give the plan for 1 to {MAX_INVITE_PLAN_DAYS} days"
            ))
        } else {
            None
        }
    }
}

/// What the invitation email says about paying.
fn invite_brings(ai_access: &str, plan: Option<InvitePlan>) -> Option<String> {
    match plan {
        Some(InvitePlan { plan, days }) => {
            let first = format!("It comes with the {} for {days} days", plan.name());
            Some(match plan.credits_per_month() {
                0 => format!("{first}. Connect your own AI accounts to make videos."),
                credits => format!("{first}, with {credits} credits a month."),
            })
        }
        None if ai_access == "credits" => Some(format!(
            "It is free, with {FREE_CREDITS_PER_MONTH} credits every month."
        )),
        None if ai_access == "byok" => {
            Some("Connect your own AI accounts to make videos.".to_string())
        }
        None => None,
    }
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateInviteRequest {
    pub email: String,
    pub note: Option<String>,
    /// `managed`, `byok` or `credits`.
    pub ai_access: String,
    /// A plan for them to start with, when they use credits. Without one they start with the free
    /// credits of every month.
    pub plan: Option<InvitePlan>,
    /// Also emails the link to them. Refused while email is not set up.
    #[serde(default)]
    pub send_email: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/invites",
    request_body = CreateInviteRequest,
    responses(
        (status = 201, body = IssuedLink),
        (status = 400, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn create_invite(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Json(req): Json<CreateInviteRequest>,
) -> Result<(StatusCode, Json<IssuedLink>), ApiError> {
    operator.require(&["ops", "support"])?;
    let email = normalize_email(&req.email)?;
    if !matches!(req.ai_access.as_str(), "managed" | "byok" | "credits") {
        return Err(MotiveboxError::Validation("unknown AI access".to_string()).into());
    }
    if let Some(problem) = req.plan.and_then(|plan| plan.problem(&req.ai_access)) {
        return Err(MotiveboxError::Validation(problem).into());
    }
    let config = state.config();
    // Without a key it would wait in the outbox while the operator thinks it is on its way.
    if req.send_email && config.resend_api_key.is_none() {
        return Err(MotiveboxError::Validation(
            "email is not set up yet, so pass on the link yourself or set up Resend under Services"
                .to_string(),
        )
        .into());
    }
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let taken: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users WHERE email = $1)")
        .bind(&email)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
    if taken {
        return Err(MotiveboxError::Conflict(format!("{email} already has an account")).into());
    }
    // A new invitation replaces the open one.
    let replaced: Vec<Uuid> = sqlx::query_scalar(
        "DELETE FROM account_links WHERE kind = 'invite' AND email = $1 AND used_at IS NULL RETURNING id",
    )
    .bind(&email)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_err)?;
    for old in replaced {
        drop_unsent_invite(&mut tx, old).await?;
    }
    let invite_id = Uuid::now_v7();
    let (token, token_hash) = new_token();
    let expires_at: DateTime<Utc> = sqlx::query_scalar(
        r#"
        INSERT INTO account_links (token_hash, id, kind, email, note, ai_access, created_by, expires_at, plan, plan_days)
        VALUES ($1, $2, 'invite', $3, $4, $5, $6, NOW() + make_interval(days => $7), $8, $9)
        RETURNING expires_at
        "#,
    )
    .bind(token_hash)
    .bind(invite_id)
    .bind(&email)
    .bind(req.note.as_deref().map(str::trim).filter(|n| !n.is_empty()))
    .bind(&req.ai_access)
    .bind(&operator.email)
    .bind(INVITE_DAYS)
    .bind(req.plan.map(|given| given.plan.as_str()))
    .bind(req.plan.map(|given| given.days))
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    let url = format!("{}/welcome/{token}", config.public_base_url);
    if req.send_email {
        let message = Message {
            organization_id: None,
            kind: "invite",
            site: &config.public_base_url,
            header: Header::Welcome,
            to: &email,
            subject: "You are invited to Motivebox Studio".to_string(),
            paragraphs: [
                "Bring an idea, and make it into a finished video with script, voice and motion."
                    .to_string(),
            ]
            .into_iter()
            .chain(invite_brings(&req.ai_access, req.plan))
            .chain([format!(
                "The link creates your own studio. It works once, for {INVITE_DAYS} days."
            )])
            .collect(),
            details: vec![],
            button: Some(("Create your studio", url.clone())),
            dedupe_key: format!("invite:{invite_id}"),
        };
        email::queue(&mut tx, message).await?;
    }
    let detail = json!({
        "ai_access": req.ai_access,
        "plan": req.plan.map(|given| given.plan),
        "plan_days": req.plan.map(|given| given.days),
        "emailed": req.send_email,
    });
    audit(
        &mut tx,
        &operator,
        "invite.create",
        None,
        Some(email),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(IssuedLink { url, expires_at })))
}

/// Takes back the email of an invitation whose link no longer works, if it is still waiting.
async fn drop_unsent_invite(conn: &mut PgConnection, invite_id: Uuid) -> Result<(), ApiError> {
    sqlx::query("DELETE FROM email_outbox WHERE dedupe_key = $1 AND status = 'queued'")
        .bind(format!("invite:{invite_id}"))
        .execute(conn)
        .await
        .map_err(db_err)?;
    Ok(())
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/invites/{invite_id}",
    params(("invite_id" = Uuid, Path, description = "Invitation")),
    responses((status = 204), (status = 404, body = ErrorBody))
)]
async fn revoke_invite(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    operator.require(&["ops", "support"])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let email: String = sqlx::query_scalar(
        "DELETE FROM account_links WHERE id = $1 AND kind = 'invite' AND used_at IS NULL RETURNING email",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound("no open invitation".to_string()))?;
    drop_unsent_invite(&mut tx, id).await?;
    audit(
        &mut tx,
        &operator,
        "invite.revoke",
        None,
        Some(email),
        json!({}),
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------------------------------------------------------------------------------------------
// Jobs

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct JobQuery {
    /// `failed` (also dead letters), `running`, `queued`, or empty for all.
    pub status: Option<String>,
    pub page: Option<i64>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AdminJobRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub organization_name: String,
    pub video_id: Option<Uuid>,
    pub video_title: Option<String>,
    pub stage: String,
    pub status: String,
    pub progress_pct: i16,
    pub attempt: i32,
    pub max_attempts: i32,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

const JOB_ROWS: &str = r#"
    SELECT j.id, j.organization_id, o.name AS organization_name, j.video_id, v.title AS video_title,
        j.stage, j.status, j.progress_pct, j.attempt, j.max_attempts, j.last_error,
        j.created_at, j.updated_at
    FROM jobs j
    JOIN organizations o ON o.id = j.organization_id
    LEFT JOIN videos v ON v.id = j.video_id
"#;

#[utoipa::path(
    get,
    path = "/api/v1/admin/jobs",
    params(JobQuery),
    responses((status = 200, body = [AdminJobRow]))
)]
async fn list_jobs(
    State(state): State<AppState>,
    Query(query): Query<JobQuery>,
) -> Result<Json<Vec<AdminJobRow>>, ApiError> {
    let sql = format!(
        r#"{JOB_ROWS}
        WHERE $1 = '' OR j.status = $1 OR ($1 = 'failed' AND j.status = 'dead_letter')
        ORDER BY j.updated_at DESC LIMIT $2 OFFSET $3"#
    );
    let rows = sqlx::query_as(&sql)
        .bind(query.status.unwrap_or_default())
        .bind(PAGE_SIZE)
        .bind(offset(query.page))
        .fetch_all(&state.pool)
        .await
        .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Clone, Copy, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum JobAction {
    /// Queues a failed job again. Results it already paid for are reused.
    Retry,
    Cancel,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/jobs/{job_id}/{action}",
    params(
        ("job_id" = Uuid, Path, description = "Job"),
        ("action" = JobAction, Path, description = "What to do")
    ),
    responses(
        (status = 200, body = AdminJobRow),
        (status = 403, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
async fn change_job(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path((id, action)): Path<(Uuid, JobAction)>,
) -> Result<Json<AdminJobRow>, ApiError> {
    operator.require(&["ops"])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let (name, sql) = match action {
        JobAction::Retry => (
            "job.retry",
            r#"
            UPDATE jobs SET status = 'queued', run_after = NOW(), cancel_requested = FALSE,
                max_attempts = GREATEST(max_attempts, attempt + 1), last_error = NULL,
                progress_pct = 0, updated_at = NOW()
            WHERE id = $1 AND status IN ('failed', 'dead_letter')
            RETURNING organization_id
            "#,
        ),
        JobAction::Cancel => (
            "job.cancel",
            r#"
            UPDATE jobs SET cancel_requested = TRUE,
                status = CASE WHEN status = 'queued' THEN 'canceled' ELSE status END,
                updated_at = NOW()
            WHERE id = $1 AND status IN ('queued', 'running')
            RETURNING organization_id
            "#,
        ),
    };
    let organization_id: Uuid = sqlx::query_scalar(sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?
        .ok_or_else(|| {
            MotiveboxError::Conflict("this job has moved on, reload the list".to_string())
        })?;
    let target = Some(id.to_string());
    audit(
        &mut tx,
        &operator,
        name,
        Some(organization_id),
        target,
        json!({}),
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    let row = sqlx::query_as(&format!("{JOB_ROWS} WHERE j.id = $1"))
        .bind(id)
        .fetch_one(&state.pool)
        .await
        .map_err(db_err)?;
    Ok(Json(row))
}

// ---------------------------------------------------------------------------------------------
// Audit log and operators

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct AuditRow {
    pub id: Uuid,
    pub actor: String,
    pub action: String,
    pub organization_id: Option<Uuid>,
    pub target: Option<String>,
    pub detail_json: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PageQuery {
    pub page: Option<i64>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/audit-logs",
    params(PageQuery),
    responses((status = 200, body = [AuditRow]))
)]
async fn list_audit_logs(
    State(state): State<AppState>,
    Query(query): Query<PageQuery>,
) -> Result<Json<Vec<AuditRow>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT id, actor, action, organization_id, target, detail_json, created_at
        FROM audit_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2
        "#,
    )
    .bind(PAGE_SIZE)
    .bind(offset(query.page))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct OperatorRow {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    pub role: String,
    pub mfa_ready: bool,
    pub disabled_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/operators",
    responses((status = 200, body = [OperatorRow]), (status = 403, body = ErrorBody))
)]
async fn list_operators(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<Vec<OperatorRow>>, ApiError> {
    operator.require(&[])?;
    let rows = sqlx::query_as(
        r#"
        SELECT id, email, name, role, totp_confirmed_at IS NOT NULL AS mfa_ready, disabled_at, created_at
        FROM platform_admins ORDER BY created_at
        "#,
    )
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateOperatorRequest {
    pub email: String,
    pub name: String,
    /// `super_admin`, `ops`, `finance` or `support`.
    pub role: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/operators",
    request_body = CreateOperatorRequest,
    responses(
        (status = 201, body = IssuedLink),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
async fn create_operator(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Json(req): Json<CreateOperatorRequest>,
) -> Result<(StatusCode, Json<IssuedLink>), ApiError> {
    operator.require(&[])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let link = issue_operator_link(
        &mut tx,
        &state.config().admin_base_url,
        &operator.email,
        &req,
    )
    .await?;
    let detail = json!({ "role": req.role });
    audit(
        &mut tx,
        &operator,
        "operator.invite",
        None,
        Some(req.email),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(link)))
}

/// Creates an operator, or lets an existing one start over with a new password and authenticator.
pub async fn issue_operator_link(
    conn: &mut PgConnection,
    admin_base_url: &str,
    created_by: &str,
    req: &CreateOperatorRequest,
) -> Result<IssuedLink, ApiError> {
    let email = normalize_email(&req.email)?;
    let name = required(Some(&req.name), "enter a name")?;
    if !matches!(
        req.role.as_str(),
        "super_admin" | "ops" | "finance" | "support"
    ) {
        return Err(MotiveboxError::Validation("unknown role".to_string()).into());
    }
    let admin_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO platform_admins (id, email, name, role) VALUES ($1, $2, $3, $4)
        ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, disabled_at = NULL
        RETURNING id
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(&email)
    .bind(name)
    .bind(&req.role)
    .fetch_one(&mut *conn)
    .await
    .map_err(db_err)?;
    let (token, token_hash) = new_token();
    let expires_at = sqlx::query_scalar(
        r#"
        INSERT INTO account_links (token_hash, id, kind, email, admin_id, created_by, expires_at)
        VALUES ($1, $2, 'admin_setup', $3, $4, $5, NOW() + make_interval(days => $6))
        RETURNING expires_at
        "#,
    )
    .bind(token_hash)
    .bind(Uuid::now_v7())
    .bind(&email)
    .bind(admin_id)
    .bind(created_by)
    .bind(RESET_DAYS)
    .fetch_one(conn)
    .await
    .map_err(db_err)?;
    Ok(IssuedLink {
        url: format!("{admin_base_url}/setup/{token}"),
        expires_at,
    })
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateOperatorRequest {
    pub role: Option<String>,
    pub disabled: Option<bool>,
}

#[utoipa::path(
    patch,
    path = "/api/v1/admin/operators/{operator_id}",
    params(("operator_id" = Uuid, Path, description = "Operator")),
    request_body = UpdateOperatorRequest,
    responses(
        (status = 204),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
async fn update_operator(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<UpdateOperatorRequest>,
) -> Result<StatusCode, ApiError> {
    operator.require(&[])?;
    // The last super admin can then never lock themselves out.
    if id == operator.id {
        return Err(
            MotiveboxError::Validation("you cannot change your own access".to_string()).into(),
        );
    }
    let known = ["super_admin", "ops", "finance", "support"];
    if req
        .role
        .as_deref()
        .is_some_and(|role| !known.contains(&role))
    {
        return Err(MotiveboxError::Validation("unknown role".to_string()).into());
    }
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let email: String = sqlx::query_scalar(
        r#"
        UPDATE platform_admins
        SET role = COALESCE($2, role),
            disabled_at = CASE WHEN $3 THEN NOW() WHEN NOT $3 THEN NULL ELSE disabled_at END
        WHERE id = $1 RETURNING email
        "#,
    )
    .bind(id)
    .bind(&req.role)
    .bind(req.disabled)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound("operator not found".to_string()))?;
    sqlx::query("DELETE FROM admin_sessions WHERE admin_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let detail = json!({ "role": req.role, "disabled": req.disabled });
    audit(
        &mut tx,
        &operator,
        "operator.update",
        None,
        Some(email),
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_code_works_once_and_only_around_its_time() {
        let totp = match authenticator(vec![7; 20], "ops@example.com") {
            Ok(totp) => totp,
            Err(_) => panic!("authenticator"),
        };
        let now = 1_800_000_000;
        let code = totp.generate(now as u64);
        let step = accepted_step(&totp, &code, now, 0).expect("current code");
        assert_eq!(accepted_step(&totp, &code, now, step), None);
        assert_eq!(accepted_step(&totp, &code, now + 30, 0), Some(step));
        assert_eq!(accepted_step(&totp, &code, now + 90, 0), None);
        assert_eq!(accepted_step(&totp, "", now, 0), None);
    }
}
