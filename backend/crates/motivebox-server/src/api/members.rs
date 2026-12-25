//! Creating an account without an invitation, and the people of a workspace.

use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::commerce::{TRIAL_CREDITS, TRIAL_DAYS};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use super::account::{
    CookieResponse, SessionResponse, dead_link, normalize_email, require_role, start_session,
};
use super::db_err;
use crate::affiliates;
use crate::auth::{Account, OrgRole, hash_token, new_token, throttle, verify_password};
use crate::billing::{Hold, LedgerEntry, Plan, post};
use crate::email::{self, Header, Message};
use crate::tenancy::{as_system, current_org};
use crate::{ApiError, AppState};

const SIGNUP_HOURS: i32 = 24;
const RESET_HOURS: i32 = 2;
const MEMBER_HOURS: i32 = 7 * 24;

#[derive(Deserialize, ToSchema)]
pub struct EmailRequest {
    pub email: String,
}

#[derive(Deserialize, ToSchema)]
pub struct SignUpRequest {
    pub email: String,
    /// The code in the link that led here, if an affiliate shared it.
    #[serde(default)]
    pub affiliate_code: Option<String>,
}

/// Sends a link that confirms the address and creates the account. The answer is the same for an
/// address that has an account already; its owner gets a link to sign in.
#[utoipa::path(
    post,
    path = "/api/v1/auth/signup",
    request_body = SignUpRequest,
    responses(
        (status = 202),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 429, body = ErrorBody)
    )
)]
pub(super) async fn sign_up(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<SignUpRequest>,
) -> Result<StatusCode, ApiError> {
    if !state.config().open_signup {
        return Err(MotiveboxError::Forbidden(
            "new accounts are by invitation for now".to_string(),
        )
        .into());
    }
    let email = normalize_email(&req.email)?;
    throttle(&state.pool, &headers, &format!("mail:{email}")).await?;
    let app = &state.config().public_base_url;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let taken: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users WHERE email = $1)")
        .bind(&email)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
    let message = if taken {
        Message {
            organization_id: None,
            kind: "signup_existing",
            site: app,
            header: Header::Plain,
            to: &email,
            subject: "You already have a Motivebox account".to_string(),
            paragraphs: vec![
                "Someone, probably you, tried to sign up with this address. Sign in with your password, or choose a new one on the sign-in page.".to_string(),
            ],
            details: vec![],
            button: Some(("Sign in", format!("{app}/studio"))),
            dedupe_key: format!("signup:{}", Uuid::now_v7()),
        }
    } else {
        let link = NewLink {
            kind: "signup",
            email: &email,
            user_id: None,
            organization_id: None,
            role: None,
            created_by: &email,
            hours: SIGNUP_HOURS,
        };
        let token = issue(&mut tx, link).await?;
        if let Some(code) = affiliates::clean(req.affiliate_code) {
            sqlx::query("UPDATE account_links SET affiliate_code = $2 WHERE token_hash = $1")
                .bind(hash_token(&token))
                .bind(code)
                .execute(&mut *tx)
                .await
                .map_err(db_err)?;
        }
        Message {
            organization_id: None,
            kind: "signup",
            site: app,
            header: Header::Welcome,
            to: &email,
            subject: "Confirm your email".to_string(),
            paragraphs: vec![format!(
                "Open this link to choose a password and start with {TRIAL_CREDITS} free credits. It works once, for {SIGNUP_HOURS} hours. If this was not you, ignore this email."
            )],
            details: vec![],
            button: Some(("Create my account", format!("{app}/welcome/{token}"))),
            dedupe_key: format!("signup:{}", Uuid::now_v7()),
        }
    };
    email::queue(&mut tx, message).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::ACCEPTED)
}

/// Sends a link to choose a new password, if the address has an account.
#[utoipa::path(
    post,
    path = "/api/v1/auth/forgot-password",
    request_body = EmailRequest,
    responses((status = 202), (status = 400, body = ErrorBody), (status = 429, body = ErrorBody))
)]
pub(super) async fn forgot_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<EmailRequest>,
) -> Result<StatusCode, ApiError> {
    let email = normalize_email(&req.email)?;
    throttle(&state.pool, &headers, &format!("mail:{email}")).await?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let user_id: Option<Uuid> = sqlx::query_scalar("SELECT id FROM users WHERE email = $1")
        .bind(&email)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;
    if let Some(user_id) = user_id {
        let link = NewLink {
            kind: "password_reset",
            email: &email,
            user_id: Some(user_id),
            organization_id: None,
            role: None,
            created_by: &email,
            hours: RESET_HOURS,
        };
        let token = issue(&mut tx, link).await?;
        let app = &state.config().public_base_url;
        let message = Message {
            organization_id: None,
            kind: "password_reset",
            site: app,
            header: Header::Plain,
            to: &email,
            subject: "Choose a new password".to_string(),
            paragraphs: vec![format!(
                "This link works once, for {RESET_HOURS} hours. Your other devices are signed out when you use it. If you did not ask for it, ignore this email."
            )],
            details: vec![],
            button: Some(("Choose a new password", format!("{app}/welcome/{token}"))),
            dedupe_key: format!("reset:{}", Uuid::now_v7()),
        };
        email::queue(&mut tx, message).await?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::ACCEPTED)
}

struct NewLink<'a> {
    kind: &'a str,
    email: &'a str,
    user_id: Option<Uuid>,
    organization_id: Option<Uuid>,
    role: Option<&'a str>,
    created_by: &'a str,
    hours: i32,
}

/// Makes a one-time link. It replaces an open one for the same purpose.
async fn issue(tx: &mut PgConnection, link: NewLink<'_>) -> Result<String, ApiError> {
    sqlx::query(
        r#"
        DELETE FROM account_links
        WHERE kind = $1 AND email = $2 AND organization_id IS NOT DISTINCT FROM $3 AND used_at IS NULL
        "#,
    )
    .bind(link.kind)
    .bind(link.email)
    .bind(link.organization_id)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let (token, token_hash) = new_token();
    sqlx::query(
        r#"
        INSERT INTO account_links (
            token_hash, id, kind, email, user_id, organization_id, role, created_by, ai_access, expires_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'credits', NOW() + make_interval(hours => $9))
        "#,
    )
    .bind(token_hash)
    .bind(Uuid::now_v7())
    .bind(link.kind)
    .bind(link.email)
    .bind(link.user_id)
    .bind(link.organization_id)
    .bind(link.role)
    .bind(link.created_by)
    .bind(link.hours)
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(token)
}

/// The free credits of a new account, once for each mailbox. False if it had them before.
pub(super) async fn grant_trial(
    tx: &mut PgConnection,
    org: Uuid,
    email: &str,
) -> Result<bool, ApiError> {
    let claimed = sqlx::query(
        "INSERT INTO trial_claims (mailbox_hash, organization_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    )
    .bind(hash_token(&mailbox(email)))
    .bind(org)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    if claimed.rows_affected() == 0 {
        return Ok(false);
    }
    let entry = LedgerEntry {
        kind: "trial",
        balance_change: TRIAL_CREDITS,
        reserved_change: 0,
        source: Hold {
            organization_id: org,
            item: "trial",
            job_id: None,
            video_id: None,
        },
        note: None,
        actor: None,
        idempotency_key: "trial".to_string(),
    };
    post(tx, entry).await?;
    sqlx::query(
        "UPDATE credit_wallets SET expires_at = NOW() + make_interval(days => $2) WHERE organization_id = $1",
    )
    .bind(org)
    .bind(TRIAL_DAYS)
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(true)
}

/// The mailbox behind an address: `d.wi+x@gmail.com` and `dwi@gmail.com` are the same one.
fn mailbox(email: &str) -> String {
    let (name, domain) = email.split_once('@').unwrap_or((email, ""));
    let name = name.split('+').next().unwrap_or(name);
    if matches!(domain, "gmail.com" | "googlemail.com") {
        return format!("{}@gmail.com", name.replace('.', ""));
    }
    format!("{name}@{domain}")
}

/// Someone with an account accepts a workspace invitation with the password they have. None if
/// the link is for something else.
pub(super) async fn join_with_account(
    state: &AppState,
    token: &str,
    password: &str,
) -> Result<Option<(Uuid, Uuid)>, ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let found: Option<(Uuid, String, Uuid, Option<String>)> = sqlx::query_as(
        r#"
        SELECT l.organization_id, l.role, u.id, u.password_hash
        FROM account_links l JOIN users u ON u.email = l.email
        WHERE l.token_hash = $1 AND l.kind = 'member' AND l.used_at IS NULL AND l.expires_at > NOW()
        FOR UPDATE OF l
        "#,
    )
    .bind(hash_token(token))
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let Some((org, role, user_id, stored)) = found else {
        return Ok(None);
    };
    if !verify_password(password, stored).await? {
        return Err(MotiveboxError::Unauthorized(
            "this is not the password of your account".to_string(),
        )
        .into());
    }
    let used = sqlx::query("UPDATE account_links SET used_at = NOW() WHERE token_hash = $1")
        .bind(hash_token(token))
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    if used.rows_affected() == 0 {
        return Err(dead_link());
    }
    check_seat(state, &mut tx, org).await?;
    add(&mut tx, org, user_id, &role).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(Some((user_id, org)))
}

pub(super) async fn add(
    tx: &mut PgConnection,
    org: Uuid,
    user_id: Uuid,
    role: &str,
) -> Result<(), ApiError> {
    sqlx::query(
        "INSERT INTO organization_members (organization_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    )
    .bind(org)
    .bind(user_id)
    .bind(role)
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// Refuses when every seat of the plan is taken.
pub(super) async fn check_seat(
    state: &AppState,
    tx: &mut PgConnection,
    org: Uuid,
) -> Result<(), ApiError> {
    let Some(limits) = Plan::load(&state.config(), &state.pool, org)
        .await?
        .limits()
    else {
        return Ok(());
    };
    // Two people who accept at once take turns.
    sqlx::query("SELECT 1 FROM organizations WHERE id = $1 FOR UPDATE")
        .bind(org)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let taken: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM organization_members WHERE organization_id = $1")
            .bind(org)
            .fetch_one(tx)
            .await
            .map_err(db_err)?;
    if taken >= limits.seats {
        return Err(MotiveboxError::PlanLimit(match limits.seats {
            1 => "working with others needs a Studio Pass".to_string(),
            seats => format!("all {seats} seats of this workspace are taken"),
        })
        .into());
    }
    Ok(())
}

#[derive(Deserialize, ToSchema)]
pub struct SwitchWorkspaceRequest {
    pub workspace_id: Uuid,
}

/// Continues in another workspace of the same person.
#[utoipa::path(
    post,
    path = "/api/v1/auth/workspace",
    request_body = SwitchWorkspaceRequest,
    responses((status = 200, body = SessionResponse), (status = 404, body = ErrorBody))
)]
pub(super) async fn switch_workspace(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<SwitchWorkspaceRequest>,
) -> Result<CookieResponse<SessionResponse>, ApiError> {
    let Extension(account) =
        account.ok_or_else(|| MotiveboxError::Unauthorized("sign in first".to_string()))?;
    let member: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS (
            SELECT 1 FROM organization_members m JOIN organizations o ON o.id = m.organization_id
            WHERE m.user_id = $1 AND o.id = $2 AND o.status = 'active'
        )
        "#,
    )
    .bind(account.user_id)
    .bind(req.workspace_id)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    if !member {
        return Err(MotiveboxError::NotFound("workspace not found".to_string()).into());
    }
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
        .bind(account.token_hash)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    start_session(&state, account.user_id, req.workspace_id).await
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct WorkspaceMember {
    pub user_id: Uuid,
    pub email: String,
    pub name: String,
    pub role: String,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct MemberInvite {
    pub id: Uuid,
    pub email: String,
    pub role: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct MembersResponse {
    pub members: Vec<WorkspaceMember>,
    pub invites: Vec<MemberInvite>,
}

#[utoipa::path(
    get,
    path = "/api/v1/members",
    responses((status = 200, body = MembersResponse))
)]
pub(super) async fn list_members(
    State(state): State<AppState>,
) -> Result<Json<MembersResponse>, ApiError> {
    let org = current_org()?;
    as_system(async {
        let members = sqlx::query_as(
            r#"
            SELECT u.id AS user_id, u.email, u.name, m.role
            FROM organization_members m JOIN users u ON u.id = m.user_id
            WHERE m.organization_id = $1 ORDER BY m.created_at
            "#,
        )
        .bind(org)
        .fetch_all(&state.pool)
        .await
        .map_err(db_err)?;
        let invites = sqlx::query_as(
            r#"
            SELECT id, email, role, expires_at FROM account_links
            WHERE organization_id = $1 AND kind = 'member' AND used_at IS NULL AND expires_at > NOW()
            ORDER BY created_at
            "#,
        )
        .bind(org)
        .fetch_all(&state.pool)
        .await
        .map_err(db_err)?;
        Ok(Json(MembersResponse { members, invites }))
    })
    .await
}

fn known_role(role: &str) -> Result<&str, ApiError> {
    if matches!(role, "admin" | "editor" | "viewer") {
        Ok(role)
    } else {
        Err(MotiveboxError::Validation("a member is an admin, editor or viewer".to_string()).into())
    }
}

#[derive(Deserialize, ToSchema)]
pub struct InviteMemberRequest {
    pub email: String,
    /// `admin`, `editor` or `viewer`.
    pub role: String,
}

#[derive(Serialize, ToSchema)]
pub struct MemberInviteLink {
    /// Shown once, for when the email does not arrive.
    pub url: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/members",
    request_body = InviteMemberRequest,
    responses(
        (status = 201, body = MemberInviteLink),
        (status = 402, body = ErrorBody),
        (status = 403, body = ErrorBody),
        (status = 409, body = ErrorBody)
    )
)]
pub(super) async fn invite_member(
    State(state): State<AppState>,
    headers: HeaderMap,
    account: Option<Extension<Account>>,
    Json(req): Json<InviteMemberRequest>,
) -> Result<(StatusCode, Json<MemberInviteLink>), ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let Some(Extension(account)) = account else {
        return Err(MotiveboxError::Validation(
            "a workspace on this computer has no members".to_string(),
        )
        .into());
    };
    let org = current_org()?;
    let email = normalize_email(&req.email)?;
    let role = known_role(&req.role)?;
    as_system(async {
        throttle(&state.pool, &headers, &format!("mail:{email}")).await?;
        let mut tx = state.pool.begin().await.map_err(db_err)?;
        check_seat(&state, &mut tx, org).await?;
        let (inviter, workspace, member): (String, String, bool) = sqlx::query_as(
            r#"
            SELECT u.name, o.name, EXISTS (
                SELECT 1 FROM organization_members m JOIN users mu ON mu.id = m.user_id
                WHERE m.organization_id = o.id AND mu.email = $3
            )
            FROM users u, organizations o WHERE u.id = $1 AND o.id = $2
            "#,
        )
        .bind(account.user_id)
        .bind(org)
        .bind(&email)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
        if member {
            return Err(
                MotiveboxError::Conflict(format!("{email} is in this workspace already")).into(),
            );
        }
        let link = NewLink {
            kind: "member",
            email: &email,
            user_id: None,
            organization_id: Some(org),
            role: Some(role),
            created_by: &account.user_id.to_string(),
            hours: MEMBER_HOURS,
        };
        let token = issue(&mut tx, link).await?;
        let url = format!("{}/welcome/{token}", state.config().public_base_url);
        let message = Message {
            organization_id: Some(org),
            kind: "member",
            site: &state.config().public_base_url,
            header: Header::Welcome,
            to: &email,
            subject: format!("{inviter} invited you to {workspace}"),
            paragraphs: vec![
                format!("You can make videos together in the workspace {workspace} on Motivebox."),
                "The link works once, for 7 days.".to_string(),
            ],
            details: vec![],
            button: Some(("Join the workspace", url.clone())),
            dedupe_key: format!("member:{}", Uuid::now_v7()),
        };
        email::queue(&mut tx, message).await?;
        tx.commit().await.map_err(db_err)?;
        Ok((StatusCode::CREATED, Json(MemberInviteLink { url })))
    })
    .await
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateMemberRequest {
    pub role: String,
}

#[utoipa::path(
    patch,
    path = "/api/v1/members/{user_id}",
    params(("user_id" = Uuid, Path, description = "Member")),
    request_body = UpdateMemberRequest,
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn update_member(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(user_id): Path<Uuid>,
    Json(req): Json<UpdateMemberRequest>,
) -> Result<StatusCode, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let role = known_role(&req.role)?;
    let changed = as_system(
        sqlx::query(
            r#"
            UPDATE organization_members SET role = $3
            WHERE organization_id = $1 AND user_id = $2 AND role <> 'owner'
            "#,
        )
        .bind(current_org()?)
        .bind(user_id)
        .bind(role)
        .execute(&state.pool),
    )
    .await
    .map_err(db_err)?;
    found(
        changed.rows_affected(),
        "member not found, or they own this workspace",
    )
}

/// Removes someone, and signs them out of this workspace.
#[utoipa::path(
    delete,
    path = "/api/v1/members/{user_id}",
    params(("user_id" = Uuid, Path, description = "Member")),
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn remove_member(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(user_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let org = current_org()?;
    // Sessions join the members table, so they end with the membership.
    let removed = as_system(
        sqlx::query(
            "DELETE FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND role <> 'owner'",
        )
        .bind(org)
        .bind(user_id)
        .execute(&state.pool),
    )
    .await
    .map_err(db_err)?;
    found(
        removed.rows_affected(),
        "member not found, or they own this workspace",
    )
}

#[utoipa::path(
    delete,
    path = "/api/v1/members/invites/{invite_id}",
    params(("invite_id" = Uuid, Path, description = "Invitation")),
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn revoke_member_invite(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(invite_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let org = current_org()?;
    let removed = as_system(
        sqlx::query(
            "DELETE FROM account_links WHERE id = $1 AND organization_id = $2 AND kind = 'member' AND used_at IS NULL",
        )
        .bind(invite_id)
        .bind(org)
        .execute(&state.pool),
    )
    .await
    .map_err(db_err)?;
    found(removed.rows_affected(), "no open invitation")
}

fn found(rows: u64, otherwise: &str) -> Result<StatusCode, ApiError> {
    if rows == 0 {
        return Err(MotiveboxError::NotFound(otherwise.to_string()).into());
    }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::mailbox;

    #[test]
    fn one_mailbox_gets_one_trial() {
        assert_eq!(
            mailbox("d.wi+trial2@gmail.com"),
            mailbox("dwi@googlemail.com")
        );
        assert_eq!(mailbox("a+b@example.com"), "a@example.com");
        assert_ne!(mailbox("a.b@example.com"), mailbox("ab@example.com"));
    }
}
