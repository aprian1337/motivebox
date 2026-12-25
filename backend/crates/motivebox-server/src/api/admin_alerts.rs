//! The operator's side of the messages about problems, and of texts that the content check refused.

use axum::extract::{Path, Query, State};
use axum::http::{StatusCode, header};
use axum::response::IntoResponse;
use axum::{Extension, Json};
use chrono::{DateTime, Utc};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;
use uuid::Uuid;

use super::admin::{PAGE_SIZE, audit, offset};
use super::db_err;
use crate::alerts::{TOKEN_CONTEXT, Telegram};
use crate::auth::{Operator, new_token};
use crate::{ApiError, AppState};

pub(super) fn router() -> OpenApiRouter<AppState> {
    OpenApiRouter::new()
        .routes(routes!(get_telegram, save_telegram, delete_telegram))
        .routes(routes!(test_telegram))
        .routes(routes!(list_refused_texts))
        .routes(routes!(decide_refused_text))
        .routes(routes!(export_audit_logs))
}

#[derive(Debug, Serialize, ToSchema)]
pub struct TelegramResponse {
    /// The name of the bot, once there is one.
    pub username: Option<String>,
    /// Opens the bot. Pressing Start there connects the chat.
    pub start_url: Option<String>,
    /// Who gets the messages.
    pub chat_name: Option<String>,
    /// Operators get the same messages by email.
    pub by_email: bool,
}

async fn load_bot(state: &AppState) -> Result<Option<Telegram>, ApiError> {
    Ok(Telegram::load(&state.pool, &state.config(), state.vault.as_ref()).await?)
}

async fn telegram(state: &AppState) -> Result<Json<TelegramResponse>, ApiError> {
    let bot = load_bot(state).await?;
    let by_email = state.config().resend_api_key.is_some();
    let Some(mut bot) = bot else {
        return Ok(Json(TelegramResponse {
            username: None,
            start_url: None,
            chat_name: None,
            by_email,
        }));
    };
    if bot.chat_id.is_none()
        && let Some((id, name)) = bot.find_chat().await?
    {
        let connected = sqlx::query(
            "UPDATE telegram_bot SET chat_id = $1, chat_name = $2 WHERE code = $3 AND chat_id IS NULL",
        )
        .bind(id)
        .bind(&name)
        .bind(&bot.code)
        .execute(&state.pool)
        .await
        .map_err(db_err)?;
        if connected.rows_affected() == 1 {
            bot.say(id, "Connected. Motivebox writes here when it needs you.")
                .await?;
        }
        bot.chat_name = Some(name);
    }
    Ok(Json(TelegramResponse {
        start_url: Some(format!("https://t.me/{}?start={}", bot.username, bot.code)),
        username: Some(bot.username),
        chat_name: bot.chat_name,
        by_email,
    }))
}

/// The bot that tells operators about problems. Notices when somebody pressed Start in it.
#[utoipa::path(
    get,
    path = "/api/v1/admin/telegram",
    responses((status = 200, body = TelegramResponse), (status = 403, body = ErrorBody))
)]
async fn get_telegram(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<Json<TelegramResponse>, ApiError> {
    operator.require(&[])?;
    telegram(&state).await
}

#[derive(Deserialize, ToSchema)]
pub struct SaveTelegramRequest {
    /// What BotFather shows after making a bot.
    pub token: String,
}

/// Checks the bot with Telegram and stores its token encrypted.
#[utoipa::path(
    put,
    path = "/api/v1/admin/telegram",
    request_body = SaveTelegramRequest,
    responses(
        (status = 200, body = TelegramResponse),
        (status = 400, body = ErrorBody),
        (status = 403, body = ErrorBody)
    )
)]
async fn save_telegram(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Json(req): Json<SaveTelegramRequest>,
) -> Result<Json<TelegramResponse>, ApiError> {
    operator.require(&[])?;
    let token = req.token.trim();
    let refuse = |why: &str| ApiError(MotiveboxError::Validation(why.to_string()));
    let looks_right = token.split_once(':').is_some_and(|(id, secret)| {
        id.len() >= 6
            && id.bytes().all(|b| b.is_ascii_digit())
            && (20..=100).contains(&secret.len())
            && secret
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    });
    if !looks_right {
        return Err(refuse(
            "a token looks like 123456789:ABC..., copy it from BotFather",
        ));
    }
    let vault = state
        .vault
        .as_ref()
        .ok_or_else(|| refuse("the server has no VAULT_KEY"))?;
    let bot = Telegram::check(&state.config(), SecretString::from(token.to_string())).await?;
    let sealed = vault.seal(token.as_bytes(), TOKEN_CONTEXT)?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO telegram_bot (username, nonce, ciphertext, code, updated_by)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (only_one) DO UPDATE
        SET username = EXCLUDED.username, nonce = EXCLUDED.nonce, ciphertext = EXCLUDED.ciphertext,
            code = EXCLUDED.code, chat_id = NULL, chat_name = NULL,
            updated_by = EXCLUDED.updated_by, updated_at = NOW()
        "#,
    )
    .bind(&bot.username)
    .bind(sealed.nonce)
    .bind(sealed.ciphertext)
    .bind(new_token().0)
    .bind(&operator.email)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let target = Some(bot.username);
    audit(&mut tx, &operator, "telegram.save", None, target, json!({})).await?;
    tx.commit().await.map_err(db_err)?;
    telegram(&state).await
}

#[utoipa::path(
    delete,
    path = "/api/v1/admin/telegram",
    responses((status = 204), (status = 403, body = ErrorBody))
)]
async fn delete_telegram(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<StatusCode, ApiError> {
    operator.require(&[])?;
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let removed: Option<String> = sqlx::query_scalar("DELETE FROM telegram_bot RETURNING username")
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;
    if removed.is_some() {
        audit(
            &mut tx,
            &operator,
            "telegram.remove",
            None,
            removed,
            json!({}),
        )
        .await?;
    }
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

/// Sends a message to see that it arrives.
#[utoipa::path(
    post,
    path = "/api/v1/admin/telegram/test",
    responses((status = 204), (status = 400, body = ErrorBody), (status = 403, body = ErrorBody))
)]
async fn test_telegram(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
) -> Result<StatusCode, ApiError> {
    operator.require(&[])?;
    let bot = load_bot(&state).await?;
    let (bot, chat) = bot
        .and_then(|bot| bot.chat_id.map(|chat| (bot, chat)))
        .ok_or_else(|| MotiveboxError::Validation("connect a chat first".to_string()))?;
    bot.say(chat, "This is a test. Nothing is wrong.").await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------------------------------------------------------------------------------------------
// Refused texts

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct RefusedText {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub organization_name: String,
    pub stage: String,
    pub content: String,
    pub reason: String,
    pub tries: i32,
    /// `allowed` or `refused`, once an operator decided.
    pub decision: Option<String>,
    pub decided_by: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct RefusedQuery {
    /// Those that were decided, instead of those that wait.
    pub decided: Option<bool>,
    pub page: Option<i64>,
}

/// Texts that the content check refused, newest first.
#[utoipa::path(
    get,
    path = "/api/v1/admin/refused-texts",
    params(RefusedQuery),
    responses((status = 200, body = [RefusedText]))
)]
async fn list_refused_texts(
    State(state): State<AppState>,
    Query(query): Query<RefusedQuery>,
) -> Result<Json<Vec<RefusedText>>, ApiError> {
    let rows = sqlx::query_as(
        r#"
        SELECT r.id, r.organization_id, o.name AS organization_name, r.stage, r.content, r.reason,
               r.tries, r.decision, r.decided_by, r.created_at
        FROM refused_texts r JOIN organizations o ON o.id = r.organization_id
        WHERE (r.decision IS NOT NULL) = $1
        ORDER BY COALESCE(r.decided_at, r.created_at) DESC LIMIT $2 OFFSET $3
        "#,
    )
    .bind(query.decided.unwrap_or(false))
    .bind(PAGE_SIZE)
    .bind(offset(query.page))
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct DecideRefusedRequest {
    /// True lets this text through from now on, for every workspace.
    pub allow: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/refused-texts/{refused_id}",
    params(("refused_id" = Uuid, Path, description = "Refused text")),
    request_body = DecideRefusedRequest,
    responses((status = 204), (status = 403, body = ErrorBody), (status = 404, body = ErrorBody))
)]
async fn decide_refused_text(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Path(id): Path<Uuid>,
    Json(req): Json<DecideRefusedRequest>,
) -> Result<StatusCode, ApiError> {
    operator.require(&["ops", "support"])?;
    let decision = if req.allow { "allowed" } else { "refused" };
    let mut tx = state.pool.begin().await.map_err(db_err)?;
    let decided: Option<(Uuid, Vec<u8>)> = sqlx::query_as(
        r#"
        UPDATE refused_texts SET decision = $2, decided_by = $3, decided_at = NOW()
        WHERE id = $1 RETURNING organization_id, content_hash
        "#,
    )
    .bind(id)
    .bind(decision)
    .bind(&operator.email)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let (organization_id, hash) =
        decided.ok_or_else(|| MotiveboxError::NotFound("text not found".to_string()))?;
    sqlx::query("UPDATE moderation_checks SET allowed = $2 WHERE content_hash = $1")
        .bind(hash)
        .bind(req.allow)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let detail = json!({ "decision": decision });
    let target = Some(id.to_string());
    audit(
        &mut tx,
        &operator,
        "content.decide",
        Some(organization_id),
        target,
        detail,
    )
    .await?;
    tx.commit().await.map_err(db_err)?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------------------------------------------------------------------------------------------
// Audit log

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct AuditExportQuery {
    pub from: DateTime<Utc>,
    pub to: DateTime<Utc>,
}

type AuditLine = (
    DateTime<Utc>,
    String,
    String,
    Option<Uuid>,
    Option<String>,
    Option<Value>,
);

/// The audit log of a period as a table for a spreadsheet.
#[utoipa::path(
    get,
    path = "/api/v1/admin/audit-logs/export",
    params(AuditExportQuery),
    responses(
        (status = 200, body = String, content_type = "text/csv"),
        (status = 403, body = ErrorBody)
    )
)]
async fn export_audit_logs(
    State(state): State<AppState>,
    Extension(operator): Extension<Operator>,
    Query(query): Query<AuditExportQuery>,
) -> Result<impl IntoResponse, ApiError> {
    operator.require(&[])?;
    let rows: Vec<AuditLine> = sqlx::query_as(
        r#"
        SELECT created_at, actor, action, organization_id, target, detail_json
        FROM audit_logs WHERE created_at >= $1 AND created_at < $2 ORDER BY created_at
        "#,
    )
    .bind(query.from)
    .bind(query.to)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    let mut table = "when,who,what,workspace,target,details\n".to_string();
    for (at, actor, action, workspace, target, detail) in rows {
        let cells = [
            at.to_rfc3339(),
            actor,
            action,
            workspace.map(|id| id.to_string()).unwrap_or_default(),
            target.unwrap_or_default(),
            detail.map(|detail| detail.to_string()).unwrap_or_default(),
        ];
        table += &cells.map(|text| cell(&text)).join(",");
        table.push('\n');
    }
    Ok((
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"motivebox-audit-log.csv\"",
            ),
        ],
        table,
    ))
}

/// A cell that a spreadsheet shows as text. One that starts like a formula would be run.
fn cell(text: &str) -> String {
    let guard = if text.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        "'"
    } else {
        ""
    };
    format!("\"{guard}{}\"", text.replace('"', "\"\""))
}

#[cfg(test)]
mod tests {
    use super::cell;

    #[test]
    fn a_cell_stays_one_cell_and_is_never_a_formula() {
        assert_eq!(cell("a \"b\", c"), "\"a \"\"b\"\", c\"");
        assert_eq!(cell("=HYPERLINK(1)"), "\"'=HYPERLINK(1)\"");
    }
}
