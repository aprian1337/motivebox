//! What a workspace needs to let its own programs work with Motivebox: keys to call the API, and
//! addresses that get the news.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use super::account::require_role;
use super::db_err;
use crate::auth::{API_KEY_PREFIX, Account, OrgRole, hash_token, new_token, random_bytes};
use crate::security::validate_external_base_url;
use crate::tenancy::current_org;
use crate::webhooks::secret_context;
use crate::{ApiError, AppState};

const MAX_KEYS: i64 = 20;
const MAX_ENDPOINTS: i64 = 5;
const SHOWN_KEY_CHARS: usize = 12;

fn signed_in(account: Option<Extension<Account>>) -> Result<Account, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    account.map(|Extension(account)| account).ok_or_else(|| {
        MotiveboxError::Validation("the API needs no key on your own computer".to_string()).into()
    })
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ApiKeyResponse {
    pub id: Uuid,
    pub name: String,
    /// How the key starts.
    pub prefix: String,
    pub created_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateApiKeyRequest {
    pub name: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct CreatedApiKey {
    #[serde(flatten)]
    pub key: ApiKeyResponse,
    /// The whole key. It is shown this once.
    pub secret: String,
}

#[utoipa::path(get, path = "/api/v1/api-keys", responses((status = 200, body = [ApiKeyResponse]), (status = 403, body = ErrorBody)))]
pub(super) async fn list_api_keys(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
) -> Result<Json<Vec<ApiKeyResponse>>, ApiError> {
    signed_in(account)?;
    let keys = sqlx::query_as(
        "SELECT * FROM api_keys WHERE organization_id = $1 ORDER BY created_at DESC",
    )
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(keys))
}

#[utoipa::path(
    post,
    path = "/api/v1/api-keys",
    request_body = CreateApiKeyRequest,
    responses((status = 201, body = CreatedApiKey), (status = 400, body = ErrorBody), (status = 403, body = ErrorBody))
)]
pub(super) async fn create_api_key(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<CreateApiKeyRequest>,
) -> Result<(StatusCode, Json<CreatedApiKey>), ApiError> {
    let account = signed_in(account)?;
    let name = req.name.trim();
    if name.is_empty() || name.chars().count() > 60 {
        return Err(MotiveboxError::Validation("name the key after what uses it".into()).into());
    }
    let org = current_org()?;
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM api_keys WHERE organization_id = $1")
        .bind(org)
        .fetch_one(&state.pool)
        .await
        .map_err(db_err)?;
    if count >= MAX_KEYS {
        return Err(MotiveboxError::Validation(format!(
            "a workspace has room for {MAX_KEYS} keys, delete one first"
        ))
        .into());
    }
    let secret = format!("{API_KEY_PREFIX}{}", new_token().0);
    let key = sqlx::query_as(
        r#"
        INSERT INTO api_keys (id, organization_id, name, prefix, key_hash, created_by)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(org)
    .bind(name)
    .bind(&secret[..SHOWN_KEY_CHARS])
    .bind(hash_token(&secret))
    .bind(account.user_id)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    Ok((StatusCode::CREATED, Json(CreatedApiKey { key, secret })))
}

/// The key stops working at once.
#[utoipa::path(
    delete,
    path = "/api/v1/api-keys/{key_id}",
    params(("key_id" = Uuid, Path, description = "API key UUID")),
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn delete_api_key(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(key_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    signed_in(account)?;
    let gone = sqlx::query("DELETE FROM api_keys WHERE id = $1 AND organization_id = $2")
        .bind(key_id)
        .bind(current_org()?)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    found(gone.rows_affected(), "key")
}

fn found(rows: u64, what: &str) -> Result<StatusCode, ApiError> {
    match rows {
        0 => Err(MotiveboxError::NotFound(format!("this {what} does not exist")).into()),
        _ => Ok(StatusCode::NO_CONTENT),
    }
}

/// One piece of news and whether it arrived.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct WebhookDelivery {
    pub id: Uuid,
    pub event: String,
    /// `waiting`, `delivered` or `failed`.
    pub status: String,
    pub attempts: i32,
    /// What the address answered last.
    pub answer: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct WebhookEndpoint {
    pub id: Uuid,
    pub url: String,
    pub created_at: DateTime<Utc>,
    /// The newest ten.
    pub deliveries: Vec<WebhookDelivery>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateWebhookRequest {
    pub url: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct CreatedWebhook {
    pub endpoint: WebhookEndpoint,
    /// Checks the signature of every request. It is shown this once.
    pub secret: String,
}

#[utoipa::path(get, path = "/api/v1/webhook-endpoints", responses((status = 200, body = [WebhookEndpoint]), (status = 403, body = ErrorBody)))]
pub(super) async fn list_webhooks(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
) -> Result<Json<Vec<WebhookEndpoint>>, ApiError> {
    signed_in(account)?;
    let rows: Vec<(Uuid, String, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, url, created_at FROM webhook_endpoints WHERE organization_id = $1 ORDER BY created_at",
    )
    .bind(current_org()?)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let mut endpoints = Vec::with_capacity(rows.len());
    for (id, url, created_at) in rows {
        let deliveries = sqlx::query_as(
            "SELECT * FROM webhook_deliveries WHERE endpoint_id = $1 AND organization_id = $2 ORDER BY created_at DESC LIMIT 10",
        )
        .bind(id)
        .bind(current_org()?)
        .fetch_all(&state.pool)
        .await
        .map_err(db_err)?;
        endpoints.push(WebhookEndpoint {
            id,
            url,
            created_at,
            deliveries,
        });
    }
    Ok(Json(endpoints))
}

#[utoipa::path(
    post,
    path = "/api/v1/webhook-endpoints",
    request_body = CreateWebhookRequest,
    responses((status = 201, body = CreatedWebhook), (status = 400, body = ErrorBody), (status = 403, body = ErrorBody))
)]
pub(super) async fn create_webhook(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Json(req): Json<CreateWebhookRequest>,
) -> Result<(StatusCode, Json<CreatedWebhook>), ApiError> {
    signed_in(account)?;
    let url = req.url.trim();
    if url.len() > 500
        || validate_external_base_url(url, state.config().provider_network()).is_err()
    {
        return Err(MotiveboxError::Validation(
            "use a public address that starts with https://".to_string(),
        )
        .into());
    }
    let org = current_org()?;
    let count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM webhook_endpoints WHERE organization_id = $1")
            .bind(org)
            .fetch_one(&state.pool)
            .await
            .map_err(db_err)?;
    if count >= MAX_ENDPOINTS {
        return Err(MotiveboxError::Validation(format!(
            "a workspace has room for {MAX_ENDPOINTS} addresses, delete one first"
        ))
        .into());
    }
    let vault = state
        .vault
        .as_ref()
        .ok_or_else(|| MotiveboxError::Internal("webhooks need a vault".to_string()))?;
    let id = Uuid::now_v7();
    let secret = format!("whsec_{}", BASE64.encode(random_bytes::<32>()));
    let sealed = vault.seal(secret.as_bytes(), &secret_context(id))?;
    let created_at = sqlx::query_scalar(
        r#"
        INSERT INTO webhook_endpoints (id, organization_id, url, secret_nonce, secret_ciphertext)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING created_at
        "#,
    )
    .bind(id)
    .bind(org)
    .bind(url)
    .bind(sealed.nonce)
    .bind(sealed.ciphertext)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    let endpoint = WebhookEndpoint {
        id,
        url: url.to_string(),
        created_at,
        deliveries: vec![],
    };
    Ok((
        StatusCode::CREATED,
        Json(CreatedWebhook { endpoint, secret }),
    ))
}

#[utoipa::path(
    delete,
    path = "/api/v1/webhook-endpoints/{endpoint_id}",
    params(("endpoint_id" = Uuid, Path, description = "Webhook endpoint UUID")),
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn delete_webhook(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(endpoint_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    signed_in(account)?;
    let gone = sqlx::query("DELETE FROM webhook_endpoints WHERE id = $1 AND organization_id = $2")
        .bind(endpoint_id)
        .bind(current_org()?)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    found(gone.rows_affected(), "address")
}

/// Sends a `test` event, to see whether the other side listens.
#[utoipa::path(
    post,
    path = "/api/v1/webhook-endpoints/{endpoint_id}/test",
    params(("endpoint_id" = Uuid, Path, description = "Webhook endpoint UUID")),
    responses((status = 202, body = WebhookDelivery), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
pub(super) async fn test_webhook(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(endpoint_id): Path<Uuid>,
) -> Result<(StatusCode, Json<WebhookDelivery>), ApiError> {
    signed_in(account)?;
    let delivery = sqlx::query_as(
        r#"
        INSERT INTO webhook_deliveries (organization_id, endpoint_id, event, data_json)
        SELECT organization_id, id, 'test', $3 FROM webhook_endpoints
        WHERE id = $1 AND organization_id = $2
        RETURNING *
        "#,
    )
    .bind(endpoint_id)
    .bind(current_org()?)
    .bind(json!({ "message": "Hello from Motivebox" }))
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::NotFound("this address does not exist".to_string()))?;
    Ok((StatusCode::ACCEPTED, Json(delivery)))
}
