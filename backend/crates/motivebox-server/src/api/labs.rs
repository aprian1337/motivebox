//! Motivebox Labs: tools that work but may still change. A workspace turns each one on for itself.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::{Extension, Json};
use motivebox_core::error::ErrorBody;
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;

use super::account::require_role;
use super::db_err;
use crate::auth::{Account, OrgRole};
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Experiment {
    /// A button that makes a whole episode from its brief.
    HandsOff,
}

/// The experiments this workspace has turned on.
#[utoipa::path(get, path = "/api/v1/labs", responses((status = 200, body = [Experiment])))]
pub(super) async fn list_experiments(
    State(state): State<AppState>,
) -> Result<Json<Vec<Experiment>>, ApiError> {
    let names: Vec<String> =
        sqlx::query_scalar("SELECT experiment FROM lab_experiments WHERE organization_id = $1")
            .bind(current_org()?)
            .fetch_all(&state.pool)
            .await
            .map_err(db_err)?;
    // An experiment that was retired is simply gone.
    Ok(Json(
        names
            .into_iter()
            .filter_map(|name| serde_json::from_value(json!(name)).ok())
            .collect(),
    ))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct SetExperimentRequest {
    pub on: bool,
}

#[utoipa::path(
    put,
    path = "/api/v1/labs/{experiment}",
    params(("experiment" = Experiment, Path, description = "Which experiment")),
    request_body = SetExperimentRequest,
    responses((status = 204), (status = 403, body = ErrorBody))
)]
pub(super) async fn set_experiment(
    State(state): State<AppState>,
    account: Option<Extension<Account>>,
    Path(experiment): Path<Experiment>,
    Json(req): Json<SetExperimentRequest>,
) -> Result<StatusCode, ApiError> {
    require_role(account.as_ref(), OrgRole::Admin)?;
    let query = if req.on {
        "INSERT INTO lab_experiments (organization_id, experiment) VALUES ($1, $2) ON CONFLICT DO NOTHING"
    } else {
        "DELETE FROM lab_experiments WHERE organization_id = $1 AND experiment = $2"
    };
    sqlx::query(query)
        .bind(current_org()?)
        .bind(json!(experiment).as_str())
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}
