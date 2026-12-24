//! Live progress of jobs, from the worker that moves a job to every server with a Studio open on it.
//!
//! PostgreSQL carries it by default. With many servers and jobs its notifications start to queue behind
//! one lock, so `VALKEY_URL` moves them to Valkey. Every server listens to both, and PostgreSQL takes
//! over whenever Valkey does not answer.

use std::time::Duration;

use futures_util::StreamExt;
use redis::aio::{ConnectionManager, ConnectionManagerConfig};
use secrecy::{ExposeSecret, SecretString};
use sqlx::PgPool;
use sqlx::postgres::PgListener;
use tokio::sync::{broadcast, watch};
use tracing::{info, warn};

use crate::jobs::JobProgressEvent;
use crate::tenancy;

const CHANNEL: &str = "job_progress";
const RETRY: Duration = Duration::from_secs(2);

#[derive(Clone)]
struct Valkey {
    client: redis::Client,
    out: ConnectionManager,
}

#[derive(Clone)]
pub struct Progress {
    pool: PgPool,
    valkey: Option<Valkey>,
}

impl Progress {
    /// Only a malformed address is an error. A Valkey that is down can come back later.
    pub fn new(pool: PgPool, valkey_url: Option<&SecretString>) -> anyhow::Result<Self> {
        let valkey = valkey_url
            .map(|url| {
                let client = redis::Client::open(url.expose_secret())?;
                let settings = ConnectionManagerConfig::new()
                    .set_number_of_retries(1)
                    .set_connection_timeout(Some(Duration::from_secs(1)))
                    .set_response_timeout(Some(Duration::from_secs(1)));
                let out = client.get_connection_manager_lazy(settings)?;
                Ok::<_, redis::RedisError>(Valkey { client, out })
            })
            .transpose()?;
        Ok(Self { pool, valkey })
    }

    pub async fn publish(&self, event: &JobProgressEvent) {
        let Ok(payload) = serde_json::to_string(event) else {
            return;
        };
        if let Some(valkey) = &self.valkey {
            let sent: redis::RedisResult<()> = redis::cmd("PUBLISH")
                .arg(CHANNEL)
                .arg(&payload)
                .query_async(&mut valkey.out.clone())
                .await;
            match sent {
                Ok(()) => return,
                Err(err) => warn!(error = %err, "Valkey did not take the progress of a job"),
            }
        }
        if let Err(err) = sqlx::query("SELECT pg_notify($1, $2)")
            .bind(CHANNEL)
            .bind(payload)
            .execute(&self.pool)
            .await
        {
            warn!(job_id = %event.job_id, error = %err, "failed to announce the progress of a job");
        }
    }

    /// Hands everything that is announced to `tx`, over one connection for all open Studios.
    pub async fn relay(
        self,
        tx: broadcast::Sender<JobProgressEvent>,
        mut shutdown: watch::Receiver<bool>,
    ) {
        let listen = async {
            tokio::join!(tenancy::as_system(from_postgres(&self.pool, &tx)), async {
                if let Some(valkey) = &self.valkey {
                    from_valkey(&valkey.client, &tx).await;
                }
            })
        };
        tokio::select! {
            _ = listen => {}
            _ = shutdown.wait_for(|stop| *stop) => {}
        }
    }
}

fn hand_on(tx: &broadcast::Sender<JobProgressEvent>, payload: &str) {
    if let Ok(event) = serde_json::from_str(payload) {
        // Fails only when no Studio is open.
        let _ = tx.send(event);
    }
}

async fn from_postgres(pool: &PgPool, tx: &broadcast::Sender<JobProgressEvent>) {
    loop {
        let heard: sqlx::Result<()> = async {
            let mut listener = PgListener::connect_with(pool).await?;
            listener.listen(CHANNEL).await?;
            loop {
                hand_on(tx, listener.recv().await?.payload());
            }
        }
        .await;
        if let Err(err) = heard {
            warn!(error = %err, "lost the PostgreSQL progress channel, connecting again");
        }
        tokio::time::sleep(RETRY).await;
    }
}

async fn from_valkey(client: &redis::Client, tx: &broadcast::Sender<JobProgressEvent>) {
    loop {
        let heard: redis::RedisResult<()> = async {
            let mut channel = client.get_async_pubsub().await?;
            channel.subscribe(CHANNEL).await?;
            info!("listening for progress on Valkey");
            let mut messages = channel.into_on_message();
            while let Some(message) = messages.next().await {
                hand_on(tx, &message.get_payload::<String>()?);
            }
            Ok(())
        }
        .await;
        warn!(error = ?heard.err(), "lost the Valkey progress channel, connecting again");
        tokio::time::sleep(RETRY).await;
    }
}
