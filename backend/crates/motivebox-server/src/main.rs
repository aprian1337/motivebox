use std::sync::Arc;
use std::time::Duration;

use anyhow::Context;
use clap::{Parser, ValueEnum};
use motivebox_server::config::AppConfig;
use motivebox_server::jobs::JobQueue;
use motivebox_server::providers::ProviderRegistry;
use motivebox_server::security::{HmacSigner, build_http_client};
use motivebox_server::storage::MediaStorage;
use motivebox_server::worker::{WorkerContext, run_worker_loop};
use motivebox_server::{AppState, build_router, spawn_job_event_relay};
use secrecy::ExposeSecret;
use sqlx::postgres::PgPoolOptions;
use tokio::sync::{broadcast, watch};
use tracing::info;
use tracing_subscriber::EnvFilter;

#[derive(Debug, Clone, Copy, ValueEnum)]
enum RunMode {
    All,
    Api,
    Worker,
}

#[derive(Debug, Parser)]
#[command(
    name = "motivebox-server",
    about = "Motivebox Studio control plane and durable worker"
)]
struct Cli {
    /// Execution mode: `all` (local default), `api` (HTTP only), or `worker` (job processor only).
    #[arg(long, value_enum, default_value_t = RunMode::All, env = "MOTIVEBOX_RUN_MODE")]
    mode: RunMode,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Pin rustls to ring crypto provider to match sqlx tls-rustls-ring and avoid crypto provider panics.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let _ = dotenvy::dotenv();

    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let cli = Cli::parse();
    let config = Arc::new(AppConfig::from_env().context("failed to load configuration")?);
    config
        .ensure_phase0_boot_safety()
        .context("boot safety check failed")?;

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(config.database_url.expose_secret())
        .await
        .context("failed to connect to PostgreSQL")?;

    sqlx::migrate!("../../migrations")
        .run(&pool)
        .await
        .context("failed to apply database migrations")?;

    let media_signer = HmacSigner::new(config.media_signing_secret.clone());
    let renderer_signer = HmacSigner::new(config.renderer_hmac_secret.clone());
    let storage = MediaStorage::from_config(&config, media_signer.clone())
        .context("failed to initialize media storage")?;
    motivebox_server::bundled_assets::register(&pool, &storage, &config.bundled_assets_dir)
        .await
        .context("failed to register bundled assets")?;
    let providers = ProviderRegistry::from_config(&config)
        .context("failed to initialize AI provider registry")?;
    let jobs = JobQueue::new(pool.clone());
    let http = build_http_client(config.mode, Duration::from_secs(60))
        .context("failed to initialize outbound HTTP client")?;

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    tokio::spawn(async move {
        let _ = tokio::signal::ctrl_c().await;
        info!("shutdown signal received");
        let _ = shutdown_tx.send(true);
    });

    let worker_handle = match cli.mode {
        RunMode::All | RunMode::Worker => {
            let ctx = WorkerContext {
                config: config.clone(),
                pool: pool.clone(),
                jobs: jobs.clone(),
                storage: storage.clone(),
                providers: providers.clone(),
                renderer_signer: renderer_signer.clone(),
                http,
            };
            let rx = shutdown_rx.clone();
            Some(tokio::spawn(async move {
                run_worker_loop(ctx, rx).await;
            }))
        }
        RunMode::Api => None,
    };

    let mut relay_handle = None;
    if matches!(cli.mode, RunMode::All | RunMode::Api) {
        let (job_events_tx, _) = broadcast::channel(256);
        relay_handle = Some(spawn_job_event_relay(
            pool.clone(),
            job_events_tx.clone(),
            shutdown_rx.clone(),
        ));

        let state = AppState {
            config: config.clone(),
            pool: pool.clone(),
            jobs,
            storage,
            providers,
            media_signer,
            renderer_signer,
            job_events_tx,
        };
        let app = build_router(state);
        let listener = tokio::net::TcpListener::bind(&config.bind_addr)
            .await
            .with_context(|| format!("failed to bind {}", config.bind_addr))?;

        info!(
            bind_addr = %config.bind_addr,
            mode = ?config.mode,
            run_mode = ?cli.mode,
            "motivebox-server listening"
        );

        let mut api_shutdown = shutdown_rx.clone();
        axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                let _ = api_shutdown.changed().await;
            })
            .await
            .context("HTTP server failed")?;
    }

    if let Some(handle) = worker_handle {
        let _ = handle.await;
    }
    if let Some(handle) = relay_handle {
        let _ = handle.await;
    }

    Ok(())
}
