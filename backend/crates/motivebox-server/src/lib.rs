pub mod api;
pub mod audio;
pub mod auth;
pub mod billing;
pub mod bundled_assets;
pub mod co_editor_service;
pub mod config;
pub mod dodo;
pub mod email;
pub mod footage;
pub mod ideas;
pub mod jobs;
pub mod learning;
pub mod lifecycle;
pub mod payments;
pub mod productions;
pub mod progress;
pub mod providers;
pub mod publishing;
pub mod security;
pub mod storage;
pub mod tenancy;
pub mod vault;
pub mod webhooks;
pub mod worker;
pub mod youtube;

use std::sync::Arc;
use std::time::Duration;

use axum::extract::Request;
use axum::http::{Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use axum::{Json, Router};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use sqlx::PgPool;
use tokio::sync::{broadcast, watch};
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::trace::TraceLayer;

use crate::config::AppConfig;
use crate::footage::Footage;
use crate::jobs::{JobProgressEvent, JobQueue};
use crate::payments::Gateways;
use crate::providers::ProviderAccess;
use crate::security::HmacSigner;
use crate::storage::MediaStorage;
use crate::vault::Vault;
use crate::youtube::YouTube;

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub pool: PgPool,
    pub jobs: JobQueue,
    pub storage: MediaStorage,
    pub providers: ProviderAccess,
    /// Present in cloud mode.
    pub vault: Option<Vault>,
    pub gateways: Gateways,
    /// Present when uploads to YouTube are set up.
    pub youtube: Option<YouTube>,
    /// Present when a stock library has a key.
    pub footage: Option<Footage>,
    pub media_signer: HmacSigner,
    pub renderer_signer: HmacSigner,
    pub job_events_tx: broadcast::Sender<JobProgressEvent>,
    /// Turns true when this server is about to stop.
    pub shutdown: watch::Receiver<bool>,
}

/// Builds the full Axum router with standard middleware.
pub fn build_router(state: AppState) -> Router {
    let (public_router, _openapi) = api::api_router()
        .with_state(state.clone())
        .split_for_parts();
    let internal = api::internal_router().with_state(state.clone());
    public_router
        .merge(internal)
        .layer(axum::middleware::from_fn_with_state(state, auth::gate))
        .layer(TraceLayer::new_for_http())
        // No CORS layer on purpose: Studio and Admin reach this server through their own origins,
        // and the local API is unauthenticated, so other websites must not spend API credits.
        .layer(RequestBodyLimitLayer::new(1024 * 1024 * 1024)) // a rendered MP4 of ten minutes
        .layer(axum::middleware::from_fn(limit_time))
}

/// A clip from a phone can take minutes to arrive. Everything else is quick or runs as a job.
async fn limit_time(request: Request, next: Next) -> Response {
    let upload = request.method() == Method::PUT && request.uri().path().ends_with("/media");
    let limit = Duration::from_secs(if upload { 15 * 60 } else { 60 });
    match tokio::time::timeout(limit, next.run(request)).await {
        Ok(response) => response,
        Err(_) => StatusCode::REQUEST_TIMEOUT.into_response(),
    }
}

/// Returns the live OpenAPI 3.1 document generated directly from Axum handlers and Rust DTOs.
pub fn openapi_spec() -> utoipa::openapi::OpenApi {
    let (_router, openapi) = api::api_router().split_for_parts();
    openapi
}

/// The part of the API that keys can use, as other programs see it.
pub fn developer_spec() -> serde_json::Value {
    let mut spec = serde_json::json!(openapi_spec());
    spec["info"]["title"] = "Motivebox API".into();
    spec["info"]["description"] =
        "Make episodes from your own programs. Create a key in Studio under Workspace.".into();
    if let Some(paths) = spec["paths"].as_object_mut() {
        paths.retain(|path, routes| {
            if let Some(routes) = routes.as_object_mut() {
                routes.retain(|method, _| {
                    method
                        .to_uppercase()
                        .parse()
                        .is_ok_and(|method| auth::is_developer_route(&method, path))
                });
            }
            routes.as_object().is_some_and(|routes| !routes.is_empty())
        });
    }
    spec["components"]["securitySchemes"] =
        serde_json::json!({ "key": { "type": "http", "scheme": "bearer" } });
    spec["security"] = serde_json::json!([{ "key": [] }]);
    spec
}

pub struct ApiError(pub MotiveboxError);

impl From<MotiveboxError> for ApiError {
    fn from(err: MotiveboxError) -> Self {
        Self(err)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code) = match &self.0 {
            MotiveboxError::Validation(_) => (StatusCode::BAD_REQUEST, "validation_error"),
            MotiveboxError::NotFound(_) => (StatusCode::NOT_FOUND, "not_found"),
            MotiveboxError::Conflict(_) => (StatusCode::CONFLICT, "conflict"),
            MotiveboxError::Unauthorized(_) => (StatusCode::UNAUTHORIZED, "unauthorized"),
            MotiveboxError::Forbidden(_) => (StatusCode::FORBIDDEN, "forbidden"),
            MotiveboxError::PaymentRequired(_) => {
                (StatusCode::PAYMENT_REQUIRED, "payment_required")
            }
            MotiveboxError::PlanLimit(_) => (StatusCode::PAYMENT_REQUIRED, "plan_limit"),
            MotiveboxError::TooManyRequests(_) => {
                (StatusCode::TOO_MANY_REQUESTS, "too_many_requests")
            }
            MotiveboxError::Provider { .. } => (StatusCode::BAD_GATEWAY, "provider_error"),
            MotiveboxError::Storage(_) => (StatusCode::INTERNAL_SERVER_ERROR, "storage_error"),
            MotiveboxError::Internal(_) => (StatusCode::INTERNAL_SERVER_ERROR, "internal_error"),
        };
        let body = ErrorBody {
            code: code.to_string(),
            message: self.0.public_message(),
        };
        (status, Json(body)).into_response()
    }
}
