pub mod api;
pub mod auth;
pub mod billing;
pub mod bundled_assets;
pub mod co_editor_service;
pub mod config;
pub mod email;
pub mod jobs;
pub mod learning;
pub mod lifecycle;
pub mod payments;
pub mod productions;
pub mod providers;
pub mod security;
pub mod storage;
pub mod tenancy;
pub mod vault;
pub mod worker;
pub mod youtube;

use std::sync::Arc;
use std::time::Duration;

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::{Json, Router};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use sqlx::PgPool;
use sqlx::postgres::PgListener;
use tokio::sync::{broadcast, watch};
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::timeout::TimeoutLayer;
use tower_http::trace::TraceLayer;
use tracing::warn;

use crate::config::AppConfig;
use crate::jobs::{JobProgressEvent, JobQueue};
use crate::payments::Midtrans;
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
    /// Present when payments are set up.
    pub midtrans: Option<Midtrans>,
    /// Present when uploads to YouTube are set up.
    pub youtube: Option<YouTube>,
    pub media_signer: HmacSigner,
    pub renderer_signer: HmacSigner,
    pub job_events_tx: broadcast::Sender<JobProgressEvent>,
}

/// Spawns a single shared PostgreSQL `LISTEN job_progress` background relay into a broadcast channel
/// so multiple SSE clients do not consume dedicated Postgres connections.
pub fn spawn_job_event_relay(
    pool: PgPool,
    tx: broadcast::Sender<JobProgressEvent>,
    mut shutdown: watch::Receiver<bool>,
) -> tokio::task::JoinHandle<()> {
    tokio::spawn(tenancy::as_system(async move {
        loop {
            if *shutdown.borrow() {
                break;
            }
            let mut listener = match PgListener::connect_with(&pool).await {
                Ok(l) => l,
                Err(err) => {
                    warn!(error = %err, "PG listener connect failed; retrying in 2s");
                    tokio::select! {
                        _ = tokio::time::sleep(Duration::from_secs(2)) => continue,
                        _ = shutdown.changed() => break,
                    }
                }
            };
            if let Err(err) = listener.listen("job_progress").await {
                warn!(error = %err, "PG LISTEN job_progress failed; retrying in 2s");
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(2)) => continue,
                    _ = shutdown.changed() => break,
                }
            }

            loop {
                tokio::select! {
                    notif = listener.recv() => {
                        match notif {
                            Ok(n) => {
                                if let Ok(ev) = serde_json::from_str::<JobProgressEvent>(n.payload()) {
                                    let _ = tx.send(ev);
                                }
                            }
                            Err(err) => {
                                warn!(error = %err, "PG listener interrupted; reconnecting");
                                break;
                            }
                        }
                    }
                    _ = shutdown.changed() => {
                        if *shutdown.borrow() {
                            return;
                        }
                    }
                }
            }
        }
    }))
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
        .layer(RequestBodyLimitLayer::new(256 * 1024 * 1024)) // allow up to 256MB rendered MP4 upload
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(60),
        ))
}

/// Returns the live OpenAPI 3.1 document generated directly from Axum handlers and Rust DTOs.
pub fn openapi_spec() -> utoipa::openapi::OpenApi {
    let (_router, openapi) = api::api_router().split_for_parts();
    openapi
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
