use std::sync::Arc;
use std::time::Duration;

use anyhow::Context;
use clap::{Parser, Subcommand, ValueEnum};
use motivebox_server::api::runs::follow_runs;
use motivebox_server::config::{AppConfig, DeploymentMode};
use motivebox_server::email::Mailer;
use motivebox_server::footage::Footage;
use motivebox_server::google::GoogleAccess;
use motivebox_server::jobs::JobQueue;
use motivebox_server::lifecycle::Lifecycle;
use motivebox_server::payments::Gateways;
use motivebox_server::progress::Progress;
use motivebox_server::providers::ProviderAccess;
use motivebox_server::security::{HmacSigner, build_http_client};
use motivebox_server::storage::MediaStorage;
use motivebox_server::vault::Vault;
use motivebox_server::webhooks::Webhooks;
use motivebox_server::worker::{WorkerContext, run_worker_loop};
use motivebox_server::{AppState, backups, build_router, tenancy};
use secrecy::ExposeSecret;
use sqlx::{Connection, PgConnection, PgPool};
use tokio::sync::{broadcast, watch};
use tracing::info;
use tracing_subscriber::EnvFilter;
use tracing_subscriber::fmt::writer::BoxMakeWriter;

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
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Debug, Subcommand)]
enum Command {
    /// Print a one-time link that lets an operator set up their Admin account. Creates the first
    /// super admin, and replaces a lost password or authenticator.
    AdminLink {
        #[arg(long)]
        email: String,
        #[arg(long)]
        name: String,
        #[arg(long, default_value = "super_admin")]
        role: String,
    },
    /// Store what comes in as the copy of the database of one day of the month.
    BackupPut {
        #[arg(long, value_parser = clap::value_parser!(u32).range(1..=31))]
        day: u32,
    },
    /// Print the copy of the database of one day of the month.
    BackupGet {
        #[arg(long, value_parser = clap::value_parser!(u32).range(1..=31))]
        day: u32,
    },
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    // Pin rustls to ring crypto provider to match sqlx tls-rustls-ring and avoid crypto provider panics.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let _ = dotenvy::dotenv();

    let cli = Cli::parse();
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        // A command answers on standard output, so what is said about it goes elsewhere.
        .with_writer(if cli.command.is_some() {
            BoxMakeWriter::new(std::io::stderr)
        } else {
            BoxMakeWriter::new(std::io::stdout)
        })
        .init();

    let config = Arc::new(AppConfig::from_env().context("failed to load configuration")?);
    config
        .ensure_boot_safety()
        .context("boot safety check failed")?;

    // These need no database: it may be the thing that is broken.
    match cli.command {
        Some(Command::BackupPut { day }) => {
            let bytes = backups::put(&storage_of(&config)?, day, tokio::io::stdin()).await?;
            eprintln!("Stored {bytes} bytes.");
            return Ok(());
        }
        Some(Command::BackupGet { day }) => {
            backups::get(&storage_of(&config)?, day, tokio::io::stdout()).await?;
            return Ok(());
        }
        _ => {}
    }

    // Migrations run on a connection of their own: the pool's connections switch to a role that
    // the migrations create.
    let mut owner = PgConnection::connect(config.database_url.expose_secret())
        .await
        .context("failed to connect to PostgreSQL")?;
    sqlx::migrate!("../../migrations")
        .run(&mut owner)
        .await
        .context("failed to apply database migrations")?;

    if let Some(Command::AdminLink { email, name, role }) = cli.command {
        let link = motivebox_server::api::operator_link(&mut owner, &config, email, name, role)
            .await
            .map_err(|err| anyhow::anyhow!(err.0))?;
        println!("{}\nWorks once, until {}.", link.url, link.expires_at);
        return Ok(());
    }
    owner.close().await?;

    let pool = tenancy::connect(
        config.database_url.expose_secret(),
        10 + config.worker_concurrency as u32,
    )
    .await
    .context("failed to connect to PostgreSQL")?;

    // Everything below serves all workspaces. Requests and jobs narrow it to one.
    tenancy::as_system(serve(cli.mode, config, pool)).await
}

fn storage_of(config: &AppConfig) -> anyhow::Result<MediaStorage> {
    Ok(MediaStorage::from_config(
        config,
        HmacSigner::new(config.media_signing_secret.clone()),
    )?)
}

/// Ctrl+C in a terminal, or SIGTERM from Docker before a new version takes over.
async fn stop_requested() {
    #[cfg(unix)]
    if let Ok(mut term) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
    {
        tokio::select! {
            _ = term.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
        return;
    }
    let _ = tokio::signal::ctrl_c().await;
}

async fn serve(mode: RunMode, config: Arc<AppConfig>, pool: PgPool) -> anyhow::Result<()> {
    let media_signer = HmacSigner::new(config.media_signing_secret.clone());
    let renderer_signer = HmacSigner::new(config.renderer_hmac_secret.clone());
    let storage = MediaStorage::from_config(&config, media_signer.clone())
        .context("failed to initialize media storage")?;
    motivebox_server::bundled_assets::register(&pool, &storage, &config.bundled_assets_dir)
        .await
        .context("failed to register bundled assets")?;
    let vault = config
        .vault_key
        .as_ref()
        .map(Vault::new)
        .transpose()
        .context("failed to open the key vault")?;
    let providers = ProviderAccess::new(config.clone(), pool.clone(), vault.clone())
        .context("failed to initialize AI provider registry")?;
    let google = GoogleAccess::new(config.clone(), pool.clone(), vault.clone());
    let footage = Footage::from_config(&config).context("failed to initialize camera footage")?;
    let gateways = Gateways::from_config(&config).context("failed to initialize payments")?;
    let mailer = Mailer::from_config(&config).context("failed to initialize email")?;
    let progress = Progress::new(pool.clone(), config.valkey_url.as_ref())
        .context("VALKEY_URL is not an address of a Valkey server")?;
    let webhooks = Webhooks::new(&config, pool.clone(), storage.clone(), vault.clone())
        .context("failed to initialize webhooks")?;
    let jobs = JobQueue::new(pool.clone(), progress.clone());
    // The renderer sits on our own private network, which the cloud rules for outside hosts block.
    let http = build_http_client(DeploymentMode::Local, Duration::from_secs(60))
        .context("failed to initialize the renderer client")?;

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    tokio::spawn(async move {
        stop_requested().await;
        info!("shutdown signal received");
        let _ = shutdown_tx.send(true);
    });

    let worker_handle = match mode {
        RunMode::All | RunMode::Worker => {
            let ctx = WorkerContext {
                config: config.clone(),
                pool: pool.clone(),
                jobs: jobs.clone(),
                storage: storage.clone(),
                providers: providers.clone(),
                renderer_signer: renderer_signer.clone(),
                http,
                vault: vault.clone(),
                google: google.clone(),
                footage: footage.clone(),
            };
            let lifecycle = Lifecycle {
                config: config.clone(),
                pool: pool.clone(),
                storage: storage.clone(),
                gateways: gateways.clone(),
                mailer,
                webhooks,
                vault: vault.clone(),
            };
            let rx = shutdown_rx.clone();
            let lifecycle_rx = shutdown_rx.clone();
            Some(tokio::spawn(async move {
                tokio::join!(run_worker_loop(ctx, rx), lifecycle.run(lifecycle_rx));
            }))
        }
        RunMode::Api => None,
    };

    let mut relay_handle = None;
    let mut runs_handle = None;
    if matches!(mode, RunMode::All | RunMode::Api) {
        let (job_events_tx, _) = broadcast::channel(256);
        relay_handle = Some(tokio::spawn(
            progress.relay(job_events_tx.clone(), shutdown_rx.clone()),
        ));

        let state = AppState {
            config: config.clone(),
            pool: pool.clone(),
            jobs,
            storage,
            providers,
            vault,
            gateways,
            google,
            footage,
            media_signer,
            renderer_signer,
            job_events_tx,
            shutdown: shutdown_rx.clone(),
        };
        runs_handle = Some(tokio::spawn(follow_runs(state.clone())));
        let app = build_router(state);
        let listener = tokio::net::TcpListener::bind(&config.bind_addr)
            .await
            .with_context(|| format!("failed to bind {}", config.bind_addr))?;

        info!(
            bind_addr = %config.bind_addr,
            mode = ?config.mode,
            run_mode = ?mode,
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
    if let Some(handle) = runs_handle {
        let _ = handle.await;
    }
    if let Some(handle) = relay_handle {
        let _ = handle.await;
    }

    Ok(())
}
