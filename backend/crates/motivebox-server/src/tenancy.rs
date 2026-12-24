//! Which organization the running code acts for.
//!
//! The scope travels with the async task. Every connection taken from the pool is switched to it:
//! inside a tenant scope to the `motivebox_tenant` role, whose row-level security policies only
//! show that organization's rows. Code outside any scope gets that role with no organization, so
//! forgetting a scope yields no rows instead of everybody's.

use std::future::Future;

use motivebox_core::domain::LOCAL_ORGANIZATION_ID;
use motivebox_core::error::{MotiveboxError, Result};
use sqlx::PgPool;
use sqlx::postgres::{PgConnection, PgPoolOptions};
use uuid::Uuid;

use crate::config::DeploymentMode;

#[derive(Clone, Copy)]
enum Scope {
    Tenant(Uuid),
    /// Sign-in, the job queue and the operations console, which work across organizations.
    System,
}

tokio::task_local! {
    static SCOPE: Scope;
}

pub async fn as_tenant<F: Future>(organization_id: Uuid, work: F) -> F::Output {
    SCOPE.scope(Scope::Tenant(organization_id), work).await
}

pub async fn as_system<F: Future>(work: F) -> F::Output {
    SCOPE.scope(Scope::System, work).await
}

/// The organization this request or job belongs to.
pub fn current_org() -> Result<Uuid> {
    match SCOPE.try_with(|scope| *scope) {
        Ok(Scope::Tenant(id)) => Ok(id),
        _ => Err(MotiveboxError::Unauthorized(
            "sign in to a workspace first".to_string(),
        )),
    }
}

pub async fn connect(database_url: &str, max_connections: u32) -> sqlx::Result<PgPool> {
    PgPoolOptions::new()
        .max_connections(max_connections)
        // Switching the scope already proves that the connection works.
        .test_before_acquire(false)
        .after_connect(|conn, _| Box::pin(enter_scope(conn)))
        .before_acquire(|conn, _| {
            Box::pin(async move {
                enter_scope(conn).await?;
                Ok(true)
            })
        })
        .connect(database_url)
        .await
}

async fn enter_scope(conn: &mut PgConnection) -> sqlx::Result<()> {
    let (role, org) = match SCOPE.try_with(|scope| *scope) {
        Ok(Scope::System) => ("none", String::new()),
        Ok(Scope::Tenant(id)) => ("motivebox_tenant", id.to_string()),
        Err(_) => ("motivebox_tenant", String::new()),
    };
    sqlx::query(
        "SELECT set_config('role', $1, FALSE), set_config('app.current_org_id', $2, FALSE)",
    )
    .bind(role)
    .bind(org)
    .execute(conn)
    .await?;
    Ok(())
}

/// The workspace used without signing in, which exists only in local mode.
pub fn local_org(mode: DeploymentMode) -> Option<Uuid> {
    mode.is_local().then_some(LOCAL_ORGANIZATION_ID)
}
