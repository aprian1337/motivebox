//! Sign-in for cloud mode: passwords, session cookies, authenticator codes, and the gate every
//! request passes before it reaches a handler.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use argon2::Argon2;
use argon2::password_hash::rand_core::{OsRng, RngCore};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use axum::extract::{Request, State};
use axum::http::{HeaderMap, HeaderValue, Method, header};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use motivebox_core::error::{MotiveboxError, Result};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use tracing::error;
use uuid::Uuid;

use crate::tenancy::{as_system, as_tenant, local_org};
use crate::{ApiError, AppState};

pub const SESSION_COOKIE: &str = "__Host-motivebox_session";
pub const ADMIN_COOKIE: &str = "__Host-motivebox_admin";
pub const SESSION_DAYS: i64 = 30;
/// On how many devices one person is signed in at a time.
pub const MAX_SESSIONS: i64 = 5;
pub const ADMIN_SESSION_HOURS: i64 = 24;
const ADMIN_IDLE_HOURS: i32 = 8;
/// So that leaked keys can be found by searching for them.
pub const API_KEY_PREFIX: &str = "mbx_";
const KEY_REQUESTS_PER_MINUTE: u32 = 120;
const MIN_PASSWORD_CHARS: usize = 10;
const MAX_PASSWORD_CHARS: usize = 200;

/// The signed-in person, available to handlers as an `Extension`. Local mode has nobody signed in.
#[derive(Debug, Clone)]
pub struct Account {
    pub user_id: Uuid,
    pub organization_id: Uuid,
    pub role: OrgRole,
    pub token_hash: Vec<u8>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum OrgRole {
    Viewer,
    Editor,
    Admin,
    Owner,
}

impl OrgRole {
    pub fn parse(raw: &str) -> Option<Self> {
        Some(match raw {
            "viewer" => Self::Viewer,
            "editor" => Self::Editor,
            "admin" => Self::Admin,
            "owner" => Self::Owner,
            _ => return None,
        })
    }
}

impl Account {
    /// Provider keys, billing and members are for the people who run the workspace.
    pub fn require(&self, role: OrgRole) -> Result<()> {
        if self.role >= role {
            return Ok(());
        }
        Err(MotiveboxError::Forbidden(
            "ask an owner or admin of this workspace".to_string(),
        ))
    }
}

/// A signed-in Motivebox operator who has passed the authenticator check.
#[derive(Debug, Clone)]
pub struct Operator {
    pub id: Uuid,
    pub email: String,
    pub role: String,
}

impl Operator {
    pub fn require(&self, roles: &[&str]) -> Result<()> {
        if self.role == "super_admin" || roles.contains(&self.role.as_str()) {
            return Ok(());
        }
        Err(MotiveboxError::Forbidden(format!(
            "the {} role cannot do this",
            self.role
        )))
    }
}

/// An admin session, possibly still waiting for its authenticator code.
#[derive(Debug, Clone)]
pub struct AdminSession {
    pub operator: Operator,
    pub token_hash: Vec<u8>,
    pub mfa_passed: bool,
}

pub fn check_password_rules(password: &str) -> Result<()> {
    let length = password.chars().count();
    if !(MIN_PASSWORD_CHARS..=MAX_PASSWORD_CHARS).contains(&length) {
        return Err(MotiveboxError::Validation(format!(
            "use a password of at least {MIN_PASSWORD_CHARS} characters"
        )));
    }
    Ok(())
}

pub async fn hash_password(password: &str) -> Result<String> {
    check_password_rules(password)?;
    let password = password.to_string();
    run_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
            .map(|hash| hash.to_string())
            .map_err(|err| MotiveboxError::Internal(format!("password hashing failed: {err}")))
    })
    .await
}

/// Takes the same time whether or not the account exists, so the answer reveals nothing.
pub async fn verify_password(password: &str, stored: Option<String>) -> Result<bool> {
    static NOBODY: LazyLock<String> = LazyLock::new(|| {
        Argon2::default()
            .hash_password(b"no such account", &SaltString::generate(&mut OsRng))
            .map(|hash| hash.to_string())
            .unwrap_or_default()
    });
    if password.chars().count() > MAX_PASSWORD_CHARS {
        return Ok(false);
    }
    let password = password.to_string();
    run_blocking(move || {
        let known = stored.is_some();
        let hash = stored.unwrap_or_else(|| NOBODY.clone());
        let matches = PasswordHash::new(&hash).is_ok_and(|parsed| {
            Argon2::default()
                .verify_password(password.as_bytes(), &parsed)
                .is_ok()
        });
        Ok(known && matches)
    })
    .await
}

async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|err| MotiveboxError::Internal(format!("worker thread failed: {err}")))?
}

pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    OsRng.fill_bytes(&mut bytes);
    bytes
}

/// A random token for a cookie or a link, and the hash the database keeps.
pub fn new_token() -> (String, Vec<u8>) {
    let token = URL_SAFE_NO_PAD.encode(random_bytes::<32>());
    let hash = hash_token(&token);
    (token, hash)
}

pub fn hash_token(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// The mailbox behind an address: `d.wi+x@gmail.com` and `dwi@gmail.com` are the same one.
pub fn mailbox(email: &str) -> String {
    let (name, domain) = email.split_once('@').unwrap_or((email, ""));
    let name = name.split('+').next().unwrap_or(name);
    if matches!(domain, "gmail.com" | "googlemail.com") {
        return format!("{}@gmail.com", name.replace('.', ""));
    }
    format!("{name}@{domain}")
}

pub fn set_cookie(name: &str, token: &str, max_age_seconds: i64) -> Result<HeaderValue> {
    HeaderValue::from_str(&format!(
        "{name}={token}; Path=/; Max-Age={max_age_seconds}; HttpOnly; Secure; SameSite=Lax"
    ))
    .map_err(|_| MotiveboxError::Internal("invalid cookie".to_string()))
}

pub fn cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(key, _)| *key == name)
        .map(|(_, value)| value.to_string())
}

/// The address our own proxy saw. Earlier entries come from the client and can be made up.
fn client_address(headers: &HeaderMap) -> String {
    headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.rsplit(',').next())
        .map(|value| value.trim().chars().take(64).collect())
        .unwrap_or_else(|| "direct".to_string())
}

/// Counts one attempt and refuses once an account or an address made too many in 15 minutes.
pub async fn throttle(pool: &PgPool, headers: &HeaderMap, account: &str) -> Result<()> {
    let address = client_address(headers);
    let account: String = account.chars().take(254).collect();
    let limits = [
        (format!("pair:{account}|{address}"), 10_i64),
        (format!("address:{address}"), 60),
        (format!("account:{account}"), 100),
    ];
    for (subject, limit) in limits {
        let recent: i64 = sqlx::query_scalar(
            "WITH added AS (INSERT INTO auth_attempts (subject) VALUES ($1))
             SELECT COUNT(*) FROM auth_attempts
             WHERE subject = $1 AND created_at > NOW() - INTERVAL '15 minutes'",
        )
        .bind(&subject)
        .fetch_one(pool)
        .await
        .map_err(db_error)?;
        if recent >= limit {
            return Err(MotiveboxError::TooManyRequests(
                "too many attempts, wait 15 minutes and try again".to_string(),
            ));
        }
    }
    Ok(())
}

pub async fn clear_throttle(pool: &PgPool, headers: &HeaderMap, account: &str) -> Result<()> {
    sqlx::query(
        "DELETE FROM auth_attempts WHERE subject = $1 OR created_at < NOW() - INTERVAL '1 day'",
    )
    .bind(format!("pair:{account}|{}", client_address(headers)))
    .execute(pool)
    .await
    .map_err(db_error)?;
    Ok(())
}

pub fn db_error(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "account database operation failed");
    MotiveboxError::Internal("internal database error".to_string())
}

/// Puts every request in the scope of whoever made it.
///
/// Anything not listed here needs a workspace session, so a new route is private by default.
pub async fn gate(State(state): State<AppState>, mut request: Request, next: Next) -> Response {
    let path = request.uri().path();
    // Signed URLs, renderer callbacks and payment notifications carry their own proof.
    if path.starts_with("/internal/")
        || path.starts_with("/api/v1/webhooks/")
        // Mail apps end an email subscription by themselves, with the key from the message.
        || path.starts_with("/api/v1/unsubscribe/")
        || matches!(path, "/health" | "/api/v1/openapi.json")
    {
        return as_system(next.run(request)).await;
    }
    if let Some(org) = local_org(state.config().mode) {
        if path.starts_with("/api/v1/admin/") {
            return ApiError(MotiveboxError::NotFound(
                "the operations console runs in cloud mode only".to_string(),
            ))
            .into_response();
        }
        return as_tenant(org, next.run(request)).await;
    }
    // A browser never adds a key by itself, so requests with one may come from anywhere.
    if let Some(key) = api_key(request.headers()) {
        let checked = match key_may_use(request.method(), path) {
            Ok(()) => as_system(find_key_account(&state.pool, &key)).await,
            Err(err) => Err(err),
        };
        return match checked {
            Ok(account) => as_member(&state, account, request, next).await,
            Err(err) => ApiError(err).into_response(),
        };
    }
    if let Err(err) = check_origin(&state, &request) {
        return ApiError(err).into_response();
    }
    // The link itself is the proof.
    if path.starts_with("/api/v1/review/") {
        return as_system(next.run(request)).await;
    }
    if path.starts_with("/api/v1/auth/") {
        let account = as_system(find_account(&state.pool, request.headers())).await;
        return match account {
            Ok(account) => {
                if let Some(account) = account {
                    request.extensions_mut().insert(account);
                }
                as_system(next.run(request)).await
            }
            Err(err) => ApiError(err).into_response(),
        };
    }
    if path.starts_with("/api/v1/admin/") {
        let signing_in = path.starts_with("/api/v1/admin/auth/");
        let session = as_system(find_admin_session(&state.pool, request.headers())).await;
        return match session {
            Ok(session) => {
                let passed = session.as_ref().is_some_and(|s| s.mfa_passed);
                if !signing_in && !passed {
                    return ApiError(MotiveboxError::Unauthorized(
                        "sign in to the operations console".to_string(),
                    ))
                    .into_response();
                }
                if let Some(session) = session {
                    request.extensions_mut().insert(session.operator.clone());
                    request.extensions_mut().insert(session);
                }
                as_system(next.run(request)).await
            }
            Err(err) => ApiError(err).into_response(),
        };
    }

    match as_system(find_account(&state.pool, request.headers())).await {
        Ok(Some(account)) => as_member(&state, account, request, next).await,
        Ok(None) => {
            ApiError(MotiveboxError::Unauthorized("sign in first".to_string())).into_response()
        }
        Err(err) => ApiError(err).into_response(),
    }
}

async fn as_member(
    state: &AppState,
    account: Account,
    mut request: Request,
    next: Next,
) -> Response {
    let writes = !request.method().is_safe();
    if writes && account.role == OrgRole::Viewer {
        return ApiError(MotiveboxError::Forbidden(
            "you can view this workspace but not change it".to_string(),
        ))
        .into_response();
    }
    let org = account.organization_id;
    let (method, path) = (request.method().clone(), request.uri().path().to_string());
    if writes && let Err(err) = check_not_archived(&state.pool, &method, &path).await {
        return ApiError(err).into_response();
    }
    request.extensions_mut().insert(account);
    as_tenant(org, next.run(request)).await
}

fn api_key(headers: &HeaderMap) -> Option<String> {
    let value = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let key = value.strip_prefix("Bearer ")?.trim();
    key.starts_with(API_KEY_PREFIX).then(|| key.to_string())
}

/// Whether other programs may use a route. Money, people, passwords and keys stay with people.
pub fn is_developer_route(method: &Method, path: &str) -> bool {
    let Some(route) = path.strip_prefix("/api/v1/") else {
        return false;
    };
    match route.split('/').next() {
        Some("projects" | "videos" | "jobs" | "events" | "costs") => true,
        Some("billing") => *method == Method::GET && route == "billing",
        _ => false,
    }
}

fn key_may_use(method: &Method, path: &str) -> Result<()> {
    if is_developer_route(method, path) {
        return Ok(());
    }
    Err(MotiveboxError::Forbidden(
        "an API key cannot do this, sign in to Studio".to_string(),
    ))
}

/// The person behind a key, never with more than the rights of an editor.
async fn find_key_account(pool: &PgPool, key: &str) -> Result<Account> {
    let token_hash = hash_token(key);
    let row: Option<(Uuid, Uuid, Uuid, String, String, bool)> = sqlx::query_as(
        r#"
        SELECT k.id, k.created_by, k.organization_id, m.role, o.status,
               k.last_used_at IS NULL OR k.last_used_at < NOW() - INTERVAL '5 minutes'
        FROM api_keys k
        JOIN organization_members m
          ON m.organization_id = k.organization_id AND m.user_id = k.created_by
        JOIN organizations o ON o.id = k.organization_id
        WHERE k.key_hash = $1
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    let Some((key_id, user_id, organization_id, role, status, stale)) = row else {
        return Err(MotiveboxError::Unauthorized(
            "this API key does not work, it may have been deleted".to_string(),
        ));
    };
    if status != "active" {
        return Err(suspended());
    }
    count_key_request(key_id)?;
    if stale {
        sqlx::query("UPDATE api_keys SET last_used_at = NOW() WHERE id = $1")
            .bind(key_id)
            .execute(pool)
            .await
            .map_err(db_error)?;
    }
    let role = OrgRole::parse(&role)
        .ok_or_else(|| MotiveboxError::Internal(format!("unknown role '{role}'")))?;
    Ok(Account {
        user_id,
        organization_id,
        role: role.min(OrgRole::Editor),
        token_hash,
    })
}

/// Each server counts for itself: this only stops a program that runs wild.
fn count_key_request(key_id: Uuid) -> Result<()> {
    static MINUTES: LazyLock<Mutex<HashMap<Uuid, (Instant, u32)>>> = LazyLock::new(Mutex::default);
    let now = Instant::now();
    let over = |since: Instant| now.duration_since(since) >= Duration::from_secs(60);
    let mut minutes = MINUTES.lock().unwrap_or_else(PoisonError::into_inner);
    if minutes.len() > 1000 {
        minutes.retain(|_, (since, _)| !over(*since));
    }
    let (since, count) = minutes.entry(key_id).or_insert((now, 0));
    if over(*since) {
        (*since, *count) = (now, 0);
    }
    *count += 1;
    if *count > KEY_REQUESTS_PER_MINUTE {
        return Err(MotiveboxError::TooManyRequests(format!(
            "a key can make {KEY_REQUESTS_PER_MINUTE} requests a minute, slow down"
        )));
    }
    Ok(())
}

fn suspended() -> MotiveboxError {
    MotiveboxError::Forbidden("this workspace is suspended, contact Motivebox support".to_string())
}

/// An archived project can be opened, downloaded, deleted and brought back, but not changed.
async fn check_not_archived(pool: &PgPool, method: &Method, path: &str) -> Result<()> {
    let mut parts = path.trim_start_matches("/api/v1/").splitn(3, '/');
    let (kind, id, rest) = (parts.next(), parts.next(), parts.next());
    let Some(id) = id.and_then(|id| Uuid::parse_str(id).ok()) else {
        return Ok(());
    };
    if *method == Method::DELETE && rest.is_none()
        || matches!(rest, Some("archive" | "publication"))
    {
        return Ok(());
    }
    let query = match kind {
        Some("projects") => "SELECT archived_at IS NOT NULL FROM projects WHERE id = $1",
        Some("videos") => {
            "SELECT p.archived_at IS NOT NULL FROM videos v JOIN projects p ON p.id = v.project_id WHERE v.id = $1"
        }
        _ => return Ok(()),
    };
    let archived: Option<bool> = as_system(sqlx::query_scalar(query).bind(id).fetch_optional(pool))
        .await
        .map_err(db_error)?;
    if archived == Some(true) {
        return Err(MotiveboxError::PlanLimit(
            "this project is archived, make it your active project or get a Studio Pass to change it"
                .to_string(),
        ));
    }
    Ok(())
}

/// Cookies are sent along by the browser, so a change must come from our own pages.
fn check_origin(state: &AppState, request: &Request) -> Result<()> {
    if matches!(
        *request.method(),
        Method::GET | Method::HEAD | Method::OPTIONS
    ) {
        return Ok(());
    }
    let origin = request
        .headers()
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok());
    let config = state.config();
    let expected = if request.uri().path().starts_with("/api/v1/admin/") {
        config.admin_base_url.as_str()
    } else {
        config.public_base_url.as_str()
    };
    if origin == Some(expected) {
        return Ok(());
    }
    Err(MotiveboxError::Forbidden(
        "this request did not come from Motivebox".to_string(),
    ))
}

async fn find_account(pool: &PgPool, headers: &HeaderMap) -> Result<Option<Account>> {
    let Some(token) = cookie(headers, SESSION_COOKIE) else {
        return Ok(None);
    };
    let token_hash = hash_token(&token);
    let row: Option<(Uuid, Uuid, String, String, bool)> = sqlx::query_as(
        r#"
        SELECT s.user_id, s.organization_id, m.role, o.status,
               s.last_seen_at < NOW() - INTERVAL '5 minutes'
        FROM sessions s
        JOIN organization_members m USING (organization_id, user_id)
        JOIN organizations o ON o.id = s.organization_id
        WHERE s.token_hash = $1 AND s.expires_at > NOW()
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    let Some((user_id, organization_id, role, status, stale)) = row else {
        return Ok(None);
    };
    if status != "active" {
        return Err(suspended());
    }
    if stale {
        sqlx::query(
            r#"
            WITH seen AS (UPDATE sessions SET last_seen_at = NOW() WHERE token_hash = $1
                          RETURNING user_id)
            UPDATE users SET last_seen_at = NOW() WHERE id IN (SELECT user_id FROM seen)
            "#,
        )
        .bind(&token_hash)
        .execute(pool)
        .await
        .map_err(db_error)?;
    }
    let role = OrgRole::parse(&role)
        .ok_or_else(|| MotiveboxError::Internal(format!("unknown role '{role}'")))?;
    Ok(Some(Account {
        user_id,
        organization_id,
        role,
        token_hash,
    }))
}

async fn find_admin_session(pool: &PgPool, headers: &HeaderMap) -> Result<Option<AdminSession>> {
    let Some(token) = cookie(headers, ADMIN_COOKIE) else {
        return Ok(None);
    };
    let token_hash = hash_token(&token);
    let row: Option<(Uuid, String, String, bool)> = sqlx::query_as(
        r#"
        UPDATE admin_sessions s
        SET last_seen_at = NOW()
        FROM platform_admins a
        WHERE s.token_hash = $1 AND a.id = s.admin_id AND a.disabled_at IS NULL
          AND s.expires_at > NOW() AND s.last_seen_at > NOW() - make_interval(hours => $2)
        RETURNING a.id, a.email, a.role, s.mfa_passed
        "#,
    )
    .bind(&token_hash)
    .bind(ADMIN_IDLE_HOURS)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    Ok(row.map(|(id, email, role, mfa_passed)| AdminSession {
        operator: Operator { id, email, role },
        token_hash,
        mfa_passed,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn passwords_verify_and_unknown_accounts_never_do() {
        let hash = hash_password("a long enough one").await.expect("hash");
        let check = |password: &'static str, stored| verify_password(password, stored);
        assert!(
            check("a long enough one", Some(hash.clone()))
                .await
                .unwrap()
        );
        assert!(!check("another password", Some(hash)).await.unwrap());
        assert!(!check("no such account", None).await.unwrap());
        assert!(hash_password("short").await.is_err());
    }

    #[test]
    fn cookies_are_read_by_exact_name() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            HeaderValue::from_static("x__Host-motivebox_session=no; __Host-motivebox_session=yes"),
        );
        assert_eq!(cookie(&headers, SESSION_COOKIE).as_deref(), Some("yes"));
        assert_eq!(cookie(&headers, ADMIN_COOKIE), None);
    }

    #[test]
    fn only_the_address_our_proxy_added_counts() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-forwarded-for",
            HeaderValue::from_static("6.6.6.6, 203.0.113.9"),
        );
        assert_eq!(client_address(&headers), "203.0.113.9");
    }

    #[test]
    fn roles_are_ordered_from_viewer_to_owner() {
        assert!(OrgRole::Owner > OrgRole::Admin && OrgRole::Admin > OrgRole::Editor);
        assert!(OrgRole::Editor > OrgRole::Viewer);
    }
}
