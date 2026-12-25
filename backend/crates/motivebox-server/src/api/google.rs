//! "Continue with Google" in Studio, and its OAuth client in the operations console.
//!
//! The trip to Google and back is kept in a sealed cookie, so the answer only counts in the
//! browser that asked. An account that exists already is never joined by its email address alone:
//! whoever made it may not own that address, so the person proves both sides once.

use axum::extract::{Query, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, StatusCode, header};
use axum::response::{AppendHeaders, IntoResponse, Redirect, Response};
use axum::{Extension, Json};
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgConnection;
use tracing::warn;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::account::{
    AccountLink, NewAccount, SessionResponse, create_account, home_of, open_session, session_of,
    use_link, wrong_credentials,
};
use super::admin::audit;
use super::youtube::GoogleAnswer;
use super::{db_err, members};
use crate::affiliates;
use crate::auth::{
    Operator, clear_throttle, cookie, new_token, set_cookie, throttle, verify_password,
};
use crate::google::{CLIENT_SECRET_CONTEXT, Google, Identity, sign_in_redirect};
use crate::vault::{Sealed, Vault};
use crate::youtube::redirect_url as youtube_redirect;
use crate::{ApiError, AppState};

const GOOGLE_COOKIE: &str = "__Host-motivebox_google";
const COOKIE_CONTEXT: &str = "cookie/google-sign-in";
const TRIP_MINUTES: i64 = 10;

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(start_google))
        .routes(routes!(finish_google))
        .routes(routes!(confirm_google))
        .routes(routes!(
            get_google_client,
            save_google_client,
            delete_google_client
        ))
}

/// What the sealed cookie carries.
#[derive(Serialize, Deserialize)]
struct Trip {
    until: i64,
    step: TripStep,
}

#[derive(Serialize, Deserialize)]
enum TripStep {
    /// On Google's page.
    Away {
        state: String,
        verifier: String,
        nonce: String,
        /// The one-time link the person came with.
        link: Option<String>,
        affiliate_code: Option<String>,
    },
    /// Back, with an address that has an account. Its password joins the two.
    Confirm { google_id: String, email: String },
}

fn pack(vault: &Vault, step: TripStep) -> Result<HeaderValue, ApiError> {
    let until = Utc::now().timestamp() + TRIP_MINUTES * 60;
    let plain = serde_json::to_vec(&Trip { until, step })
        .map_err(|err| MotiveboxError::Internal(format!("sign-in cookie: {err}")))?;
    let Sealed { nonce, ciphertext } = vault.seal(&plain, COOKIE_CONTEXT)?;
    let value = format!(
        "{}.{}",
        URL_SAFE_NO_PAD.encode(nonce),
        URL_SAFE_NO_PAD.encode(ciphertext)
    );
    Ok(set_cookie(GOOGLE_COOKIE, &value, TRIP_MINUTES * 60)?)
}

fn unpack(state: &AppState, headers: &HeaderMap) -> Option<TripStep> {
    let value = cookie(headers, GOOGLE_COOKIE)?;
    let (nonce, ciphertext) = value.split_once('.')?;
    let sealed = Sealed {
        nonce: URL_SAFE_NO_PAD.decode(nonce).ok()?,
        ciphertext: URL_SAFE_NO_PAD.decode(ciphertext).ok()?,
    };
    let plain = state.vault.as_ref()?.open(&sealed, COOKIE_CONTEXT).ok()?;
    let trip: Trip = serde_json::from_slice(&plain).ok()?;
    (trip.until > Utc::now().timestamp()).then_some(trip.step)
}

/// The address whose password joins it to the Google account that was just used.
pub(super) fn waiting_for_password(state: &AppState, headers: &HeaderMap) -> Option<String> {
    match unpack(state, headers)? {
        TripStep::Confirm { email, .. } => Some(email),
        TripStep::Away { .. } => None,
    }
}

async fn set_up(state: &AppState) -> Result<(Google, &Vault), ApiError> {
    match (state.google.client().await?, &state.vault) {
        (Some(google), Some(vault)) if !state.config().mode.is_local() => Ok((google, vault)),
        _ => Err(
            MotiveboxError::Validation("signing in with Google is not set up".to_string()).into(),
        ),
    }
}

#[derive(Deserialize, ToSchema)]
pub struct StartGoogleRequest {
    /// The token of an invitation to accept.
    pub link: Option<String>,
    /// The code in the link that led here, if an affiliate shared it.
    #[serde(default)]
    pub affiliate_code: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct StartGoogleResponse {
    /// Google's page.
    pub url: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/google",
    request_body = StartGoogleRequest,
    responses((status = 200, body = StartGoogleResponse), (status = 400, body = ErrorBody))
)]
async fn start_google(
    State(state): State<AppState>,
    Json(req): Json<StartGoogleRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let (google, vault) = set_up(&state).await?;
    let ((token, _), (verifier, _), (nonce, _)) = (new_token(), new_token(), new_token());
    let email: Option<String> = match &req.link {
        Some(link) => sqlx::query_scalar("SELECT email FROM account_links WHERE token_hash = $1")
            .bind(crate::auth::hash_token(link))
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?,
        None => None,
    };
    let url = google.sign_in_page(&token, &verifier, &nonce, email.as_deref())?;
    let away = TripStep::Away {
        state: token,
        verifier,
        nonce,
        link: req.link,
        affiliate_code: affiliates::clean(req.affiliate_code),
    };
    Ok((
        AppendHeaders([(header::SET_COOKIE, pack(vault, away)?)]),
        Json(StartGoogleResponse { url }),
    ))
}

/// Where someone who comes back from Google lands.
enum Landing {
    SignedIn {
        user_id: Uuid,
        organization_id: Uuid,
    },
    /// The address has an account that this Google account was not used with before.
    AskPassword { google_id: String, email: String },
    /// Back to the page they left, which explains the code.
    Problem(&'static str),
}

/// Google sends the person back here.
#[utoipa::path(
    get,
    path = "/api/v1/auth/google/callback",
    params(GoogleAnswer),
    responses((status = 303, description = "To Studio, signed in or with a reason"))
)]
async fn finish_google(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(answer): Query<GoogleAnswer>,
) -> Result<Response, ApiError> {
    let app = &state.config().public_base_url;
    let mut cookies = vec![(header::SET_COOKIE, set_cookie(GOOGLE_COOKIE, "", 0)?)];
    let sign_in = |code: &str| format!("{app}/studio?google={code}");
    let to = |cookies: Vec<(HeaderName, HeaderValue)>, url: String| {
        (AppendHeaders(cookies), Redirect::to(&url)).into_response()
    };
    let Some(TripStep::Away {
        state: expected,
        verifier,
        nonce,
        link,
        affiliate_code,
    }) = unpack(&state, &headers)
    else {
        return Ok(to(cookies, sign_in("expired")));
    };
    if answer.state != expected {
        return Ok(to(cookies, sign_in("expired")));
    }
    let back = |code: &str| match &link {
        Some(link) => format!("{app}/welcome/{link}?google={code}"),
        None => sign_in(code),
    };
    let Some(code) = answer.code.filter(|_| answer.error.is_none()) else {
        return Ok(to(cookies, back("declined")));
    };
    let (google, vault) = set_up(&state).await?;
    let landing = match google.identity(&code, &verifier, &nonce).await {
        Ok(who) => welcome(&state, &who, link.as_deref(), affiliate_code).await,
        Err(err) => Err(err.into()),
    };
    let landing = landing.unwrap_or_else(|ApiError(err)| {
        warn!(error = %err, "could not sign in with Google");
        Landing::Problem(match err {
            MotiveboxError::PlanLimit(_) => "full",
            _ => "failed",
        })
    });
    Ok(match landing {
        Landing::SignedIn {
            user_id,
            organization_id,
        } => {
            let session = open_session(&state, user_id, organization_id).await?;
            cookies.push((header::SET_COOKIE, session));
            to(cookies, format!("{app}/studio"))
        }
        Landing::AskPassword { google_id, email } => {
            let confirm = pack(vault, TripStep::Confirm { google_id, email })?;
            to(vec![(header::SET_COOKIE, confirm)], sign_in("confirm"))
        }
        Landing::Problem(code) => to(cookies, back(code)),
    })
}

async fn welcome(
    state: &AppState,
    who: &Identity,
    link: Option<&str>,
    affiliate_code: Option<String>,
) -> Result<Landing, ApiError> {
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let known: Option<Uuid> =
        sqlx::query_scalar("SELECT user_id FROM google_accounts WHERE google_id = $1")
            .bind(&who.google_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
    let taken: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users WHERE email = $1)")
        .bind(&who.email)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;

    if let Some(token) = link {
        let link = match use_link(&mut tx, token).await {
            Ok(link) if link.kind != "password_reset" => link,
            Ok(_) => return Ok(Landing::Problem("failed")),
            Err(ApiError(MotiveboxError::NotFound(_))) => return Ok(Landing::Problem("expired")),
            Err(err) => return Err(err),
        };
        if link.email != who.email {
            return Ok(Landing::Problem("other_account"));
        }
        return Ok(match (known, link.organization_id, &link.role) {
            (Some(user_id), Some(org), Some(role)) => {
                members::check_seat(state, &mut tx, org).await?;
                members::add(&mut tx, org, user_id, role).await?;
                tx.commit().await.map_err(db_err)?;
                Landing::SignedIn {
                    user_id,
                    organization_id: org,
                }
            }
            // Left unused: they have a workspace, or join with the password they know.
            (Some(user_id), ..) => signed_in(state, user_id).await?,
            (None, ..) if taken => Landing::Problem("use_password"),
            (None, ..) => found(state, tx, who, &link).await?,
        });
    }

    Ok(match known {
        Some(user_id) => signed_in(state, user_id).await?,
        None if taken => Landing::AskPassword {
            google_id: who.google_id.clone(),
            email: who.email.clone(),
        },
        None if state.config().open_signup => {
            let link = AccountLink::sign_up(&who.email, affiliate_code);
            found(state, tx, who, &link).await?
        }
        None => Landing::Problem("no_account"),
    })
}

async fn signed_in(state: &AppState, user_id: Uuid) -> Result<Landing, ApiError> {
    Ok(Landing::SignedIn {
        user_id,
        organization_id: home_of(state, user_id).await?,
    })
}

/// A new account without a password. Google has confirmed its address.
async fn found(
    state: &AppState,
    mut tx: sqlx::Transaction<'_, sqlx::Postgres>,
    who: &Identity,
    link: &AccountLink,
) -> Result<Landing, ApiError> {
    let name = who
        .name
        .as_deref()
        .filter(|name| !name.is_empty())
        .or_else(|| who.email.split('@').next())
        .unwrap_or("Creator");
    let new = NewAccount {
        name,
        workspace_name: &format!("{name}'s studio"),
        password_hash: None,
    };
    let (user_id, organization_id) = create_account(state, &mut tx, link, new).await?;
    remember(&mut tx, &who.google_id, user_id, &who.email).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(Landing::SignedIn {
        user_id,
        organization_id,
    })
}

async fn remember(
    tx: &mut PgConnection,
    google_id: &str,
    user_id: Uuid,
    email: &str,
) -> Result<(), ApiError> {
    sqlx::query(
        r#"
        INSERT INTO google_accounts (google_id, user_id, email) VALUES ($1, $2, $3)
        ON CONFLICT (user_id) DO UPDATE SET google_id = EXCLUDED.google_id, email = EXCLUDED.email
        "#,
    )
    .bind(google_id)
    .bind(user_id)
    .bind(email)
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(())
}

#[derive(Deserialize, ToSchema)]
pub struct ConfirmGoogleRequest {
    /// Of the account that uses the same address.
    pub password: String,
}

/// Joins the Google account to the account with the same address, once, with its password.
#[utoipa::path(
    post,
    path = "/api/v1/auth/google/confirm",
    request_body = ConfirmGoogleRequest,
    responses(
        (status = 200, body = SessionResponse),
        (status = 400, body = ErrorBody),
        (status = 401, body = ErrorBody),
        (status = 429, body = ErrorBody)
    )
)]
async fn confirm_google(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<ConfirmGoogleRequest>,
) -> Result<impl IntoResponse, ApiError> {
    let Some(TripStep::Confirm { google_id, email }) = unpack(&state, &headers) else {
        return Err(MotiveboxError::Validation(
            "this took too long, continue with Google again".to_string(),
        )
        .into());
    };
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
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    remember(&mut tx, &google_id, user_id, &email).await?;
    tx.commit().await.map_err(db_err)?;
    clear_throttle(&state.pool, &headers, &email).await?;
    let session = open_session(&state, user_id, organization_id).await?;
    Ok((
        AppendHeaders([
            (header::SET_COOKIE, session),
            (header::SET_COOKIE, set_cookie(GOOGLE_COOKIE, "", 0)?),
        ]),
        Json(session_of(&state, user_id, organization_id).await?),
    ))
}

// ---------------------------------------------------------------------------------------------
// The OAuth client, in the operations console

#[derive(Debug, Serialize, ToSchema)]
pub struct GoogleClientResponse {
    /// None until one is entered here or in the server's settings.
    pub client_id: Option<String>,
    /// It comes from the server's settings, not from the console.
    pub from_server: bool,
    pub updated_by: Option<String>,
    pub updated_at: Option<DateTime<Utc>>,
    /// What the client at Google must allow, letter for letter.
    pub sign_in_redirect: String,
    pub youtube_redirect: String,
}

async fn google_client(state: &AppState) -> Result<Json<GoogleClientResponse>, ApiError> {
    let saved: Option<(String, String, DateTime<Utc>)> =
        sqlx::query_as("SELECT client_id, updated_by, updated_at FROM google_client")
            .fetch_optional(&state.pool)
            .await
            .map_err(db_err)?;
    let from_server = saved.is_none() && state.google.client().await?.is_some();
    let (client_id, updated_by, updated_at) = match saved {
        Some((id, by, at)) => (Some(id), Some(by), Some(at)),
        None => (
            state
                .config()
                .google_client_id
                .clone()
                .filter(|_| from_server),
            None,
            None,
        ),
    };
    Ok(Json(GoogleClientResponse {
        client_id,
        from_server,
        updated_by,
        updated_at,
        sign_in_redirect: sign_in_redirect(&state.config()),
        youtube_redirect: youtube_redirect(&state.config()),
    }))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/google",
    responses((status = 200, body = GoogleClientResponse), (status = 403, body = ErrorBody))
)]
async fn get_google_client(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<GoogleClientResponse>, ApiError> {
    operator.require(&[])?;
    google_client(&state).await
}

#[derive(Deserialize, ToSchema)]
pub struct SaveGoogleClientRequest {
    pub client_id: String,
    pub client_secret: String,
}

/// Checks the client with Google and stores its secret encrypted. It works from then on.
#[utoipa::path(
    put,
    path = "/api/v1/admin/google",
    request_body = SaveGoogleClientRequest,
    responses(
        (status = 200, body = GoogleClientResponse),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
async fn save_google_client(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Json(req): Json<SaveGoogleClientRequest>,
) -> Result<Json<GoogleClientResponse>, ApiError> {
    operator.require(&[])?;
    let (id, secret) = (req.client_id.trim(), req.client_secret.trim());
    let refuse = |why: &str| ApiError(MotiveboxError::Validation(why.to_string()));
    if !id.ends_with(".apps.googleusercontent.com") || !id.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(refuse(
            "a client ID ends with .apps.googleusercontent.com, copy it from Google",
        ));
    }
    if !(10..=200).contains(&secret.len()) || !secret.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(refuse("this does not look like a client secret"));
    }
    let vault = state
        .vault
        .as_ref()
        .ok_or_else(|| refuse("the server has no VAULT_KEY"))?;
    Google::new(
        &state.config(),
        id.to_string(),
        SecretString::from(secret.to_string()),
    )?
    .check()
    .await?;
    let sealed = vault.seal(secret.as_bytes(), CLIENT_SECRET_CONTEXT)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO google_client (client_id, nonce, ciphertext, updated_by)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (only_one) DO UPDATE
        SET client_id = EXCLUDED.client_id, nonce = EXCLUDED.nonce,
            ciphertext = EXCLUDED.ciphertext, updated_by = EXCLUDED.updated_by, updated_at = NOW()
        "#,
    )
    .bind(id)
    .bind(sealed.nonce)
    .bind(sealed.ciphertext)
    .bind(&operator.email)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let target = Some(id.to_string());
    audit(&mut tx, &operator, "google.save", None, target, json!({})).await?;
    tx.commit().await.map_err(db_err)?;
    google_client(&state).await
}

/// Forgets the client. Whoever only signs in with Google then needs a password link.
#[utoipa::path(
    delete,
    path = "/api/v1/admin/google",
    responses((status = 204), (status = 403, body = ErrorBody))
)]
async fn delete_google_client(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<StatusCode, ApiError> {
    operator.require(&[])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let removed: Option<String> =
        sqlx::query_scalar("DELETE FROM google_client RETURNING client_id")
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
    if removed.is_some() {
        audit(
            &mut tx,
            &operator,
            "google.remove",
            None,
            removed,
            json!({}),
        )
        .await?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}
