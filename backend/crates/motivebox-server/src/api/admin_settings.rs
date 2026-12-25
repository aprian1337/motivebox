//! The settings of the services in the operations console. Secrets go in and never come out again.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use super::admin::audit;
use super::db_err;
use crate::auth::Operator;
use crate::providers::ModelChoice;
use crate::settings::{Live, Service, Values};
use crate::{ApiError, AppState};

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(list_settings))
        .routes(routes!(save_settings, reset_settings))
        .routes(routes!(list_model_choices))
        .routes(routes!(send_test_email))
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SettingField {
    pub name: String,
    /// Of what is not a secret.
    pub value: Option<String>,
    /// The last signs of a secret, to recognize it by.
    pub ending: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ServiceSettings {
    pub service: Service,
    /// Whether it is in use.
    pub on: bool,
    pub fields: Vec<SettingField>,
    /// Who saved it here. None when it comes from the server's own settings.
    pub updated_by: Option<String>,
    pub updated_at: Option<DateTime<Utc>>,
    /// The server cannot open what was saved, because its VAULT_KEY changed. Save it again.
    pub unreadable: bool,
    /// Where the service has to send its news.
    pub webhook_url: Option<String>,
}

fn describe(live: &Live, service: Service) -> ServiceSettings {
    let values = service.read(&live.config);
    let fields = service
        .fields()
        .iter()
        .map(|field| {
            let value = values.get(field.name).cloned();
            let (value, ending) = if field.secret {
                (None, value.map(|secret| ending_of(&secret)))
            } else {
                (value, None)
            };
            SettingField {
                name: field.name.to_string(),
                value,
                ending,
            }
        })
        .collect();
    let saved = live.saved.get(&service);
    let webhook_url = matches!(service, Service::Midtrans | Service::Dodo).then(|| {
        format!(
            "{}/api/v1/webhooks/{}",
            live.config.public_base_url,
            service.as_str()
        )
    });
    ServiceSettings {
        service,
        on: service.is_on(&live.config),
        fields,
        updated_by: saved.map(|saved| saved.by.clone()),
        updated_at: saved.map(|saved| saved.at),
        unreadable: saved.is_some_and(|saved| saved.unreadable),
        webhook_url,
    }
}

/// Nothing of a short secret: four signs would be too much of it.
fn ending_of(secret: &str) -> String {
    let signs: Vec<char> = secret.chars().collect();
    match signs.len() {
        0..16 => String::new(),
        n => signs[n - 4..].iter().collect(),
    }
}

/// What the console can set, and what is in use now.
#[utoipa::path(
    get,
    path = "/api/v1/admin/settings",
    responses((status = 200, body = Vec<ServiceSettings>), (status = 403, body = ErrorBody))
)]
async fn list_settings(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<Vec<ServiceSettings>>, ApiError> {
    operator.require(&[])?;
    let live = state.settings.now();
    Ok(Json(
        Service::ALL
            .into_iter()
            .map(|service| describe(&live, service))
            .collect(),
    ))
}

#[derive(Deserialize, ToSchema)]
pub struct SaveSettingsRequest {
    /// By the name of the field. What is left out stays as it is, and an empty text removes it.
    pub values: Values,
}

/// Checks the values with the service itself and stores them encrypted. They work from then on.
#[utoipa::path(
    put,
    path = "/api/v1/admin/settings/{service}",
    params(("service" = Service, Path, description = "Which service")),
    request_body = SaveSettingsRequest,
    responses(
        (status = 200, body = ServiceSettings),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
async fn save_settings(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(service): Path<Service>,
    Json(req): Json<SaveSettingsRequest>,
) -> Result<Json<ServiceSettings>, ApiError> {
    operator.require(&[])?;
    let before = service.read(&state.config());
    let Some(values) = state.settings.prepare(service, req.values).await? else {
        return forget(&state, &operator, service).await;
    };
    let sealed = state.settings.seal(service, &values)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO service_settings (service, nonce, ciphertext, updated_by)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (service) DO UPDATE
        SET nonce = EXCLUDED.nonce, ciphertext = EXCLUDED.ciphertext,
            updated_by = EXCLUDED.updated_by, updated_at = CLOCK_TIMESTAMP()
        "#,
    )
    .bind(service.as_str())
    .bind(sealed.nonce)
    .bind(sealed.ciphertext)
    .bind(&operator.email)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let mut after = match service {
        // Only choices are stored. The rest follows the server.
        Service::Models => service.read(state.settings.boot()),
        _ => Values::new(),
    };
    after.extend(values);
    let detail = changes(service, &before, &after);
    let target = Some(service.as_str().to_string());
    audit(&mut tx, &operator, "settings.save", None, target, detail).await?;
    tx.commit().await.map_err(db_err)?;
    state.settings.refresh().await?;
    Ok(Json(describe(&state.settings.now(), service)))
}

/// What changed, for the audit log. Of a secret only that it did.
fn changes(service: Service, before: &Values, after: &Values) -> Value {
    let mut detail = serde_json::Map::new();
    for field in service.fields() {
        let new = after.get(field.name);
        if before.get(field.name) != new {
            let said = match new {
                None => json!("removed"),
                Some(_) if field.secret => json!("replaced"),
                Some(value) => json!(value),
            };
            detail.insert(field.name.to_string(), said);
        }
    }
    Value::Object(detail)
}

/// Forgets what was saved here. The server's own settings count again, if it has any.
#[utoipa::path(
    delete,
    path = "/api/v1/admin/settings/{service}",
    params(("service" = Service, Path, description = "Which service")),
    responses(
        (status = 200, body = ServiceSettings),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
async fn reset_settings(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(service): Path<Service>,
) -> Result<Json<ServiceSettings>, ApiError> {
    operator.require(&[])?;
    forget(&state, &operator, service).await
}

async fn forget(
    state: &AppState,
    operator: &Operator,
    service: Service,
) -> Result<Json<ServiceSettings>, ApiError> {
    state.settings.may_reset(service)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let gone = sqlx::query("DELETE FROM service_settings WHERE service = $1")
        .bind(service.as_str())
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    if gone.rows_affected() == 1 {
        let target = Some(service.as_str().to_string());
        audit(
            &mut tx,
            operator,
            "settings.remove",
            None,
            target,
            json!({}),
        )
        .await?;
    }
    tx.commit().await.map_err(db_err)?;
    state.settings.refresh().await?;
    Ok(Json(describe(&state.settings.now(), service)))
}

/// The models at OpenRouter that can do Motivebox's work, with today's prices.
#[utoipa::path(
    get,
    path = "/api/v1/admin/model-choices",
    responses((status = 200, body = Vec<ModelChoice>), (status = 403, body = ErrorBody))
)]
async fn list_model_choices(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<Vec<ModelChoice>>, ApiError> {
    operator.require(&[])?;
    Ok(Json(state.settings.models().await?))
}

/// Sends an email to the operator who asks, to see that it arrives.
#[utoipa::path(
    post,
    path = "/api/v1/admin/test-email",
    responses((status = 204), (status = 400, body = ErrorBody), (status = 403, body = ErrorBody))
)]
async fn send_test_email(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<StatusCode, ApiError> {
    operator.require(&[])?;
    let live = state.settings.now();
    let mailer = live
        .mailer
        .as_ref()
        .ok_or_else(|| MotiveboxError::Validation("Resend is not set up".to_string()))?;
    mailer
        .send_test(&operator.email, &live.config.public_base_url)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_short_secret_shows_nothing() {
        assert_eq!(ending_of("sk-short-secret"), "");
        assert_eq!(ending_of("sk-or-v1-0123456789abcd"), "abcd");
    }

    #[test]
    fn the_audit_log_never_holds_a_secret() {
        let values = |key: &str, live: &str| {
            Values::from([
                ("server_key".to_string(), key.to_string()),
                ("live".to_string(), live.to_string()),
            ])
        };
        let detail = changes(
            Service::Midtrans,
            &values("old-key", "false"),
            &values("new-key", "true"),
        );
        assert_eq!(detail, json!({ "server_key": "replaced", "live": "true" }));
    }
}
