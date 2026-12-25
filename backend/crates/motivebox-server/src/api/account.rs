//! Sign-in, invitations, the workspace and its provider keys.

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{AppendHeaders, IntoResponse};
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::commerce::{Pass, PassPlan};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use super::{db_err, google, members};
use crate::affiliates;
use crate::auth::{
    Account, MAX_SESSIONS, OrgRole, SESSION_COOKIE, SESSION_DAYS, clear_throttle, hash_password,
    hash_token, new_token, set_cookie, throttle, verify_password,
};
use crate::payments::save_pass;
use crate::promotions;
use crate::providers::{
    KeyProvider, check_provider_key, credential_context, openrouter_key_from_code,
};
use crate::tenancy::current_org;
use crate::vault::{Sealed, Vault};
use crate::{ApiError, AppState};

pub(super) type CookieResponse<T> = (
    AppendHeaders<[(header::HeaderName, header::HeaderValue); 1]>,
    Json<T>,
);

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct SignedInUser {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    /// False for someone who only signs in with Google.
    pub has_password: bool,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct WorkspaceResponse {
    pub id: Uuid,
    pub name: String,
    /// `managed` runs on Motivebox's provider keys and `byok` on the workspace's own, both by
    /// invitation. `credits` pays per use.
    pub ai_access: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SessionResponse {
    /// `local` needs no sign-in and has no user.
    pub mode: String,
    pub user: Option<SignedInUser>,
    pub workspace: Option<WorkspaceResponse>,
    pub role: Option<String>,
    /// Every workspace this person belongs to.
    pub workspaces: Vec<WorkspaceResponse>,
    /// The ones where a gift waits that this person may open.
    pub gifts_in: Vec<Uuid>,
    /// Whether anyone may create an account here.
    pub open_signup: bool,
    /// Whether people can sign in with Google.
    pub google: bool,
    /// This address has an account. Its password joins it to the Google account just used.
    pub google_confirm: Option<String>,
}

/// Who is signed in. Answers without an error when nobody is, so the app can show its sign-in page.
#[utoipa::path(
    get,
    path = "/api/v1/auth/session",
    responses((status = 200, body = SessionResponse))
)]
pub(super) async fn get_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    account: Option<Extension<Account>>,
) -> Result<Json<SessionResponse>, ApiError> {
    if state.config().mode.is_local() {
        return Ok(Json(SessionResponse {
            mode: "local".to_string(),
            user: None,
            workspace: None,
            role: None,
            workspaces: vec![],
            gifts_in: vec![],
            open_signup: state.config().open_signup,
            google: false,
            google_confirm: None,
        }));
    }
    let Some(Extension(account)) = account else {
        return Ok(Json(SessionResponse {
            mode: "cloud".to_string(),
            user: None,
            workspace: None,
            role: None,
            workspaces: vec![],
            gifts_in: vec![],
            open_signup: state.config().open_signup,
            google: state.google.client().await?.is_some(),
            google_confirm: google::waiting_for_password(&state, &headers),
        }));
    };
    Ok(Json(
        session_of(&state, account.user_id, account.organization_id).await?,
    ))
}

pub(super) async fn session_of(
    state: &AppState,
    user_id: Uuid,
    organization_id: Uuid,
) -> Result<SessionResponse, ApiError> {
    let user = sqlx::query_as("SELECT id, email, name, password_hash IS NOT NULL AS has_password FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_one(&state.pool)
        .await
        .map_err(db_err)?;
    let workspace = sqlx::query_as("SELECT id, name, ai_access FROM organizations WHERE id = $1")
        .bind(organization_id)
        .fetch_one(&state.pool)
        .await
        .map_err(db_err)?;
    let role: String = sqlx::query_scalar(
        "SELECT role FROM organization_members WHERE organization_id = $1 AND user_id = $2",
    )
    .bind(organization_id)
    .bind(user_id)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let workspaces = sqlx::query_as(
        r#"
        SELECT o.id, o.name, o.ai_access
        FROM organization_members m JOIN organizations o ON o.id = m.organization_id
        WHERE m.user_id = $1 AND o.status = 'active' ORDER BY m.created_at
        "#,
    )
    .bind(user_id)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let gifts_in = promotions::gifts_of(&state.pool, user_id).await?;
    Ok(SessionResponse {
        mode: "cloud".to_string(),
        user: Some(user),
        workspace: Some(workspace),
        role: Some(role),
        workspaces,
        gifts_in,
        open_signup: state.config().open_signup,
        google: state.google.client().await?.is_some(),
        google_confirm: None,
    })
}

/// Signs someone in. The cookie is the only copy of the token.
pub(super) async fn open_session(
    state: &AppState,
    user_id: Uuid,
    organization_id: Uuid,
) -> Result<header::HeaderValue, ApiError> {
    let (token, token_hash) = new_token();
    sqlx::query(
        r#"
        INSERT INTO sessions (token_hash, user_id, organization_id, expires_at)
        VALUES ($1, $2, $3, NOW() + make_interval(days => $4))
        "#,
    )
    .bind(token_hash)
    .bind(user_id)
    .bind(organization_id)
    .bind(SESSION_DAYS as i32)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    // An account belongs to one person. Whoever shares it signs the others out.
    sqlx::query(
        r#"
        DELETE FROM sessions WHERE token_hash IN (
            SELECT token_hash FROM sessions WHERE user_id = $1 AND expires_at > NOW()
            ORDER BY GREATEST(created_at, last_seen_at) DESC OFFSET $2
        )
        "#,
    )
    .bind(user_id)
    .bind(MAX_SESSIONS)
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    sqlx::query("UPDATE users SET last_login_at = NOW(), last_seen_at = NOW() WHERE id = $1")
        .bind(user_id)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    Ok(set_cookie(SESSION_COOKIE, &token, SESSION_DAYS * 86_400)?)
}

pub(super) async fn start_session(
    state: &AppState,
    user_id: Uuid,
    organization_id: Uuid,
) -> Result<CookieResponse<SessionResponse>, ApiError> {
    let cookie = open_session(state, user_id, organization_id).await?;
    Ok((
        AppendHeaders([(header::SET_COOKIE, cookie)]),
        Json(session_of(state, user_id, organization_id).await?),
    ))
}

#[derive(Deserialize, ToSchema)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/login",
    request_body = LoginRequest,
    responses(
        (status = 200, body = SessionResponse),
        (status = 401, body = ErrorBody),
        (status = 429, body = ErrorBody)
    )
)]
pub(super) async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<CookieResponse<SessionResponse>, ApiError> {
    let email = normalize_email(&req.email)?;
    throttle(&state.pool, &headers, &email).await?;
    let user: Option<(Uuid, Option<String>)> =
        sqlx::query_as("SELECT id, password_hash FROM users WHERE email = $1")
            .bind(&email)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    let (user_id, stored) = user.unzip();
    if !verify_password(&req.password, stored.flatten()).await? {
        return Err(wrong_credentials());
    }
    let user_id = user_id.ok_or_else(wrong_credentials)?;
    let organization_id = home_of(&state, user_id).await?;
    clear_throttle(&state.pool, &headers, &email).await?;
    start_session(&state, user_id, organization_id).await
}

/// The workspace someone lands in after signing in.
pub(super) async fn home_of(state: &AppState, user_id: Uuid) -> Result<Uuid, ApiError> {
    sqlx::query_scalar(
        r#"
        SELECT m.organization_id FROM organization_members m
        JOIN organizations o ON o.id = m.organization_id
        WHERE m.user_id = $1
        ORDER BY (o.status = 'active') DESC, m.created_at
        LIMIT 1
        "#,
    )
    .bind(user_id)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| {
        MotiveboxError::Forbidden("this account has no workspace any more".to_string()).into()
    })
}

pub(super) fn wrong_credentials() -> ApiError {
    MotiveboxError::Unauthorized("the email or password is not right".to_string()).into()
}

pub(super) fn normalize_email(raw: &str) -> Result<String, ApiError> {
    let email = raw.trim().to_lowercase();
    let looks_right = email.len() <= 254
        && !email.contains(char::is_whitespace)
        && email
            .split_once('@')
            .is_some_and(|(name, domain)| !name.is_empty() && domain.contains('.'));
    if !looks_right {
        return Err(MotiveboxError::Validation("enter a valid email address".to_string()).into());
    }
    Ok(email)
}

#[utoipa::path(post, path = "/api/v1/auth/logout", responses((status = 204)))]
pub(super) async fn logout(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
) -> Result<impl IntoResponse, ApiError> {
    if let Some(Extension(account)) = account {
        sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
            .bind(account.token_hash)
            .execute(&state.pool)
            .await
            .map_err(db_err)?;
    }
    let cookie = set_cookie(SESSION_COOKIE, "", 0)?;
    Ok((
        StatusCode::NO_CONTENT,
        AppendHeaders([(header::SET_COOKIE, cookie)]),
    ))
}

#[derive(FromRow)]
pub(super) struct AccountLink {
    pub kind: String,
    pub email: String,
    user_id: Option<Uuid>,
    ai_access: String,
    pub organization_id: Option<Uuid>,
    pub role: Option<String>,
    affiliate_code: Option<String>,
    /// The plan an invitation comes with.
    plan: Option<String>,
    plan_days: Option<i32>,
}

impl AccountLink {
    fn given_plan(&self) -> Option<(PassPlan, i64)> {
        let plan = self.plan.as_deref().and_then(PassPlan::parse)?;
        Some((plan, self.plan_days?.into()))
    }

    /// For an address that is confirmed without a link.
    pub fn sign_up(email: &str, affiliate_code: Option<String>) -> Self {
        Self {
            kind: "signup".to_string(),
            email: email.to_string(),
            user_id: None,
            ai_access: "credits".to_string(),
            organization_id: None,
            role: None,
            affiliate_code,
            plan: None,
            plan_days: None,
        }
    }
}

/// Takes a link, so that nobody else can. It is free again if the transaction does not commit.
pub(super) async fn use_link(tx: &mut PgConnection, token: &str) -> Result<AccountLink, ApiError> {
    sqlx::query_as(
        r#"
        UPDATE account_links SET used_at = NOW()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() AND kind <> 'admin_setup'
        RETURNING kind, email, user_id, ai_access, organization_id, role, affiliate_code, plan,
               plan_days
        "#,
    )
    .bind(hash_token(token))
    .fetch_optional(tx)
    .await
    .map_err(db_err)?
    .ok_or_else(dead_link)
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AccountLinkResponse {
    /// `invite`, `signup`, `member` or `password_reset`.
    pub kind: String,
    pub email: String,
    /// The workspace a `member` link leads to.
    pub workspace_name: Option<String>,
    /// The person signs in with the password they have, instead of choosing one.
    pub has_account: bool,
    /// Whether they can use their Google account instead of a password.
    pub google: bool,
    /// The plan that an invitation comes with, and for how many days.
    pub plan: Option<PassPlan>,
    pub plan_days: Option<i64>,
}

/// What a one-time link is for, so its page can greet the right person.
#[utoipa::path(
    get,
    path = "/api/v1/auth/links/{token}",
    params(("token" = String, Path, description = "Token from the link")),
    responses((status = 200, body = AccountLinkResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_link(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(token): Path<String>,
) -> Result<Json<AccountLinkResponse>, ApiError> {
    throttle(&state.pool, &headers, "link").await?;
    let link: AccountLink = sqlx::query_as(
        r#"
        SELECT kind, email, user_id, ai_access, organization_id, role, affiliate_code, plan,
               plan_days FROM account_links
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() AND kind <> 'admin_setup'
        "#,
    )
    .bind(hash_token(&token))
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(dead_link)?;
    let (workspace_name, has_account) = sqlx::query_as(
        r#"
        SELECT (SELECT name FROM organizations WHERE id = $1),
               EXISTS (SELECT 1 FROM users WHERE email = $2)
        "#,
    )
    .bind(link.organization_id)
    .bind(&link.email)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(AccountLinkResponse {
        has_account: has_account && link.kind == "member",
        google: link.kind != "password_reset" && state.google.client().await?.is_some(),
        plan: link.given_plan().map(|(plan, _)| plan),
        plan_days: link.given_plan().map(|(_, days)| days),
        kind: link.kind,
        email: link.email,
        workspace_name,
    }))
}

pub(super) fn dead_link() -> ApiError {
    MotiveboxError::NotFound("this link was already used or has expired".to_string()).into()
}

#[derive(Deserialize, ToSchema)]
pub struct AcceptLinkRequest {
    pub password: String,
    /// Required for a new account.
    pub name: Option<String>,
    pub workspace_name: Option<String>,
}

/// Accepts an invitation, which creates the account and its workspace, or sets a new password.
#[utoipa::path(
    post,
    path = "/api/v1/auth/links/{token}",
    params(("token" = String, Path, description = "Token from the link")),
    request_body = AcceptLinkRequest,
    responses(
        (status = 200, body = SessionResponse),
        (status = 400, body = ErrorBody),
        (status = 404, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn accept_link(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(token): Path<String>,
    Json(req): Json<AcceptLinkRequest>,
) -> Result<CookieResponse<SessionResponse>, ApiError> {
    throttle(&state.pool, &headers, "link").await?;
    if let Some(session) = members::join_with_account(&state, &token, &req.password).await? {
        let (user_id, organization_id) = session;
        return start_session(&state, user_id, organization_id).await;
    }
    let password_hash = hash_password(&req.password).await?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let link = use_link(&mut tx, &token).await?;

    if link.kind == "password_reset" {
        let user_id = link.user_id.ok_or_else(dead_link)?;
        sqlx::query("UPDATE users SET password_hash = $1 WHERE id = $2")
            .bind(password_hash)
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        // Whoever knew the old password is signed out.
        sqlx::query("DELETE FROM sessions WHERE user_id = $1")
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        let organization_id: Uuid = sqlx::query_scalar(
            "SELECT organization_id FROM organization_members WHERE user_id = $1 ORDER BY created_at LIMIT 1",
        )
        .bind(user_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
        tx.commit().await.map_err(db_err)?;
        return start_session(&state, user_id, organization_id).await;
    }

    let new = NewAccount {
        name: required(req.name.as_deref(), "enter your name")?,
        workspace_name: match link.organization_id {
            Some(_) => "",
            None => required(req.workspace_name.as_deref(), "name your workspace")?,
        },
        password_hash: Some(password_hash),
    };
    let (user_id, organization_id) = create_account(&state, &mut tx, &link, new).await?;
    tx.commit().await.map_err(db_err)?;
    start_session(&state, user_id, organization_id).await
}

pub(super) struct NewAccount<'a> {
    pub name: &'a str,
    /// Not used when the link leads to an existing workspace.
    pub workspace_name: &'a str,
    pub password_hash: Option<String>,
}

/// Makes the account a link is for, with a workspace of its own or in the one it was invited to.
pub(super) async fn create_account(
    state: &AppState,
    tx: &mut PgConnection,
    link: &AccountLink,
    new: NewAccount<'_>,
) -> Result<(Uuid, Uuid), ApiError> {
    let user_id = Uuid::now_v7();
    let (organization_id, role) = match (link.organization_id, link.role.as_deref()) {
        (Some(id), Some(role)) => (id, role),
        _ => {
            let id = Uuid::now_v7();
            sqlx::query("INSERT INTO organizations (id, name, ai_access) VALUES ($1, $2, $3)")
                .bind(id)
                .bind(new.workspace_name)
                .bind(&link.ai_access)
                .execute(&mut *tx)
                .await
                .map_err(db_err)?;
            (id, "owner")
        }
    };
    sqlx::query("INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)")
        .bind(user_id)
        .bind(&link.email)
        .bind(new.name)
        .bind(new.password_hash)
        .execute(&mut *tx)
        .await
        .map_err(|err| match err {
            sqlx::Error::Database(db) if db.is_unique_violation() => MotiveboxError::Conflict(
                "this email already has an account, sign in instead".to_string(),
            )
            .into(),
            err => db_err(err),
        })?;
    if link.organization_id.is_some() {
        members::check_seat(state, tx, organization_id).await?;
    }
    members::add(tx, organization_id, user_id, role).await?;
    if link.organization_id.is_none() {
        if let Some((plan, days)) = link.given_plan() {
            let pass = Pass::gifted(None, plan, days, Utc::now());
            save_pass(tx, organization_id, pass).await?;
        }
        let new_here = members::claim_free_credits(tx, organization_id, &link.email).await?;
        // A second account of one mailbox brings nobody new.
        if let Some(code) = link.affiliate_code.as_deref().filter(|_| new_here) {
            affiliates::refer(tx, organization_id, code).await?;
        }
    }
    Ok((user_id, organization_id))
}

pub(super) fn required<'a>(value: Option<&'a str>, message: &str) -> Result<&'a str, ApiError> {
    value
        .map(str::trim)
        .filter(|v| !v.is_empty() && v.chars().count() <= 80)
        .ok_or_else(|| MotiveboxError::Validation(message.to_string()).into())
}

#[derive(Deserialize, ToSchema)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

/// Sets a new password and signs out every other device.
#[utoipa::path(
    post,
    path = "/api/v1/auth/password",
    request_body = ChangePasswordRequest,
    responses((status = 204), (status = 401, body = ErrorBody))
)]
pub(super) async fn change_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    account: Option<Extension<Account>>,
    Json(req): Json<ChangePasswordRequest>,
) -> Result<StatusCode, ApiError> {
    let Extension(account) =
        account.ok_or_else(|| MotiveboxError::Unauthorized("sign in first".to_string()))?;
    throttle(&state.pool, &headers, &account.user_id.to_string()).await?;
    let stored: Option<Option<String>> =
        sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1")
            .bind(account.user_id)
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    if !verify_password(&req.current_password, stored.flatten()).await? {
        return Err(
            MotiveboxError::Validation("the current password is not right".to_string()).into(),
        );
    }
    let hash = hash_password(&req.new_password).await?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query("UPDATE users SET password_hash = $1 WHERE id = $2")
        .bind(hash)
        .bind(account.user_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    sqlx::query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2")
        .bind(account.user_id)
        .bind(account.token_hash)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

pub(super) fn require_role(
    account: Option<&Extension<Account>>,
    role: OrgRole,
) -> Result<(), ApiError> {
    if let Some(Extension(account)) = account {
        account.require(role)?;
    }
    Ok(())
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateWorkspaceRequest {
    pub name: String,
}

#[utoipa::path(
    patch,
    path = "/api/v1/workspace",
    request_body = UpdateWorkspaceRequest,
    responses((status = 200, body = WorkspaceResponse), (status = 403, body = ErrorBody))
)]
pub(super) async fn update_workspace(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<UpdateWorkspaceRequest>,
) -> Result<Json<WorkspaceResponse>, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let row = sqlx::query_as(
        r#"
        UPDATE organizations SET name = $1, updated_at = NOW()
        WHERE id = $2
        RETURNING id, name, ai_access
        "#,
    )
    .bind(required(Some(&req.name), "name your workspace")?)
    .bind(current_org()?)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(row))
}

/// A stored key. The key itself never leaves the server again.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ProviderKeyResponse {
    pub provider: String,
    pub last_four: String,
    pub status: String,
    pub updated_at: DateTime<Utc>,
}

#[utoipa::path(
    get,
    path = "/api/v1/provider-keys",
    responses((status = 200, body = [ProviderKeyResponse]))
)]
pub(super) async fn list_provider_keys(
    State(state): State<AppState>,
) -> Result<Json<Vec<ProviderKeyResponse>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT provider, last_four, status, updated_at FROM org_provider_credentials
        WHERE organization_id = $1 ORDER BY provider DESC
        "#,
    )
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Deserialize, ToSchema)]
pub struct SaveProviderKeyRequest {
    pub api_key: String,
}

/// Checks a key with its provider, then stores it encrypted.
#[utoipa::path(
    put,
    path = "/api/v1/provider-keys/{provider}",
    params(("provider" = KeyProvider, Path, description = "Provider the key belongs to")),
    request_body = SaveProviderKeyRequest,
    responses(
        (status = 200, body = ProviderKeyResponse),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
pub(super) async fn save_provider_key(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(provider): Path<KeyProvider>,
    Json(req): Json<SaveProviderKeyRequest>,
) -> Result<Json<ProviderKeyResponse>, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let vault = key_vault(&state)?;
    let key = req.api_key.trim();
    let plausible = (16..=300).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_graphic());
    if !plausible {
        return Err(
            MotiveboxError::Validation("this does not look like an API key".to_string()).into(),
        );
    }
    store_provider_key(&state, vault, provider, key).await
}

/// Stores a key that its provider accepts, encrypted, in place of an earlier one.
async fn store_provider_key(
    state: &AppState,
    vault: &Vault,
    provider: KeyProvider,
    key: &str,
) -> Result<Json<ProviderKeyResponse>, ApiError> {
    check_provider_key(
        &state.config(),
        provider,
        SecretString::from(key.to_string()),
    )
    .await?;
    let org = current_org()?;
    let sealed = vault.seal(key.as_bytes(), &credential_context(org, provider))?;
    let row = sqlx::query_as(
        r#"
        INSERT INTO org_provider_credentials (organization_id, provider, nonce, ciphertext, last_four)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (organization_id, provider) DO UPDATE
        SET nonce = EXCLUDED.nonce, ciphertext = EXCLUDED.ciphertext,
            last_four = EXCLUDED.last_four, status = 'active', updated_at = NOW()
        RETURNING provider, last_four, status, updated_at
        "#,
    )
    .bind(org)
    .bind(provider.as_str())
    .bind(sealed.nonce)
    .bind(sealed.ciphertext)
    .bind(&key[key.len() - 4..])
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(row))
}

#[derive(Deserialize, ToSchema)]
pub struct ConnectOpenrouterRequest {
    /// What OpenRouter's page added to the address it came back to.
    pub code: String,
    /// The secret whose SHA-256 went to that page.
    pub code_verifier: String,
}

/// Finishes "Connect with OpenRouter" (OAuth with PKCE), which saves the person from copying a key.
#[utoipa::path(
    post,
    path = "/api/v1/provider-keys/openrouter/connect",
    request_body = ConnectOpenrouterRequest,
    responses(
        (status = 200, body = ProviderKeyResponse),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
pub(super) async fn connect_openrouter(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<ConnectOpenrouterRequest>,
) -> Result<Json<ProviderKeyResponse>, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let vault = key_vault(&state)?;
    let key = openrouter_key_from_code(&state.config(), &req.code, &req.code_verifier).await?;
    store_provider_key(&state, vault, KeyProvider::Openrouter, key.expose_secret()).await
}

#[derive(Serialize, ToSchema)]
pub struct ProviderKeyTest {
    /// The limit its owner gave this key, in dollars. None without a limit.
    pub limit_usd: Option<f64>,
    pub left_usd: Option<f64>,
}

/// Asks the provider whether the stored key still works, which costs nothing.
#[utoipa::path(
    post,
    path = "/api/v1/provider-keys/{provider}/test",
    params(("provider" = KeyProvider, Path, description = "Provider the key belongs to")),
    responses(
        (status = 200, body = ProviderKeyTest),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 404, body = ErrorBody)
    )
)]
pub(super) async fn test_provider_key(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(provider): Path<KeyProvider>,
) -> Result<Json<ProviderKeyTest>, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let vault = key_vault(&state)?;
    let org = current_org()?;
    let (nonce, ciphertext): (Vec<u8>, Vec<u8>) = sqlx::query_as(
        "SELECT nonce, ciphertext FROM org_provider_credentials WHERE organization_id = $1 AND provider = $2",
    )
    .bind(org)
    .bind(provider.as_str())
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound("nothing is connected".to_string()))?;
    let key = vault.open(
        &Sealed { nonce, ciphertext },
        &credential_context(org, provider),
    )?;
    let key = String::from_utf8(key)
        .map_err(|_| MotiveboxError::Internal("stored provider key is damaged".to_string()))?;
    let budget = check_provider_key(&state.config(), provider, SecretString::from(key)).await?;
    Ok(Json(ProviderKeyTest {
        limit_usd: budget.limit,
        left_usd: budget.limit_remaining,
    }))
}

fn key_vault(state: &AppState) -> Result<&Vault, ApiError> {
    Ok(state.vault.as_ref().ok_or_else(|| {
        MotiveboxError::Validation("in local mode, keys belong in the .env file".to_string())
    })?)
}

#[utoipa::path(
    delete,
    path = "/api/v1/provider-keys/{provider}",
    params(("provider" = KeyProvider, Path, description = "Provider the key belongs to")),
    responses((status = 204), (status = 403, body = ErrorBody))
)]
pub(super) async fn delete_provider_key(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(provider): Path<KeyProvider>,
) -> Result<StatusCode, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    sqlx::query(
        "DELETE FROM org_provider_credentials WHERE organization_id = $1 AND provider = $2",
    )
    .bind(current_org()?)
    .bind(provider.as_str())
    .execute(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}
