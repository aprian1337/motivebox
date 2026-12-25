//! Development-only local CLI AI providers.
//!
//! IMPORTANT COMPLIANCE BOUNDARY:
//! This crate is ONLY compiled when the `dev-cli-providers` Cargo feature is explicitly enabled
//! for local personal development (`MOTIVEBOX_MODE=local`). It is NEVER compiled into default
//! or cloud/production release binaries.
//!
//! `ClaudeCodeCliAdapter` spawns the user's unmodified local `claude` CLI binary via
//! `claude -p --output-format json`. It NEVER reads, extracts, caches, or proxies OAuth tokens.

use std::time::Duration;

use async_trait::async_trait;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    ModelUse, StructuredLlmRequest, StructuredLlmResponse, TextLlmProvider,
};
use rust_decimal::Decimal;
use serde::Deserialize;
use tokio::process::Command;

#[derive(Debug, Clone)]
pub struct ClaudeCodeCliAdapter {
    binary: String,
    timeout: Duration,
}

impl Default for ClaudeCodeCliAdapter {
    fn default() -> Self {
        Self::new("claude")
    }
}

impl ClaudeCodeCliAdapter {
    pub fn new(binary: impl Into<String>) -> Self {
        Self {
            binary: binary.into(),
            timeout: Duration::from_secs(180),
        }
    }

    pub fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }
}

#[derive(Debug, Deserialize)]
struct ClaudeCliEnvelope {
    #[serde(default)]
    is_error: bool,
    #[serde(default)]
    result: Option<serde_json::Value>,
    #[serde(default)]
    structured_output: Option<serde_json::Value>,
    #[serde(default)]
    usage: Option<ClaudeCliUsage>,
}

#[derive(Debug, Deserialize, Default)]
struct ClaudeCliUsage {
    #[serde(default)]
    input_tokens: u64,
    #[serde(default)]
    cache_read_input_tokens: u64,
    #[serde(default)]
    output_tokens: u64,
}

/// Parses stdout from `claude -p --output-format json [--json-schema ...]`.
pub fn parse_claude_cli_stdout(stdout: &str, model: &str) -> Result<StructuredLlmResponse> {
    let envelope: ClaudeCliEnvelope = serde_json::from_str(stdout).map_err(|err| {
        MotiveboxError::provider_permanent(
            "claude_code_cli",
            format!("invalid JSON envelope from claude CLI: {err}"),
        )
    })?;

    if envelope.is_error {
        let msg = envelope
            .result
            .map(|v| v.to_string())
            .unwrap_or_else(|| "claude CLI reported is_error=true".to_string());
        return Err(MotiveboxError::provider_transient("claude_code_cli", msg));
    }

    let json_output = if let Some(structured) = envelope.structured_output {
        structured
    } else if let Some(result_val) = envelope.result {
        match result_val {
            serde_json::Value::String(s) => parse_json_payload_str(&s)?,
            other => other,
        }
    } else {
        return Err(MotiveboxError::provider_permanent(
            "claude_code_cli",
            "claude CLI response contained neither structured_output nor result",
        ));
    };

    let usage = envelope.usage.unwrap_or_default();
    Ok(StructuredLlmResponse {
        provider: "claude_code_cli".to_string(),
        model: model.to_string(),
        json_output,
        input_tokens: usage.input_tokens,
        cached_tokens: usage.cache_read_input_tokens,
        output_tokens: usage.output_tokens,
        // Personal Claude Pro CLI carries no marginal per-call API USD charge.
        reported_usd_cost: Decimal::ZERO,
    })
}

fn parse_json_payload_str(raw: &str) -> Result<serde_json::Value> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .and_then(|s| s.strip_suffix("```"))
        .map(str::trim)
        .unwrap_or(trimmed);

    serde_json::from_str(stripped).map_err(|err| {
        MotiveboxError::provider_permanent(
            "claude_code_cli",
            format!("claude CLI result string is not valid JSON: {err}"),
        )
    })
}

#[async_trait]
impl TextLlmProvider for ClaudeCodeCliAdapter {
    fn provider_id(&self) -> &'static str {
        "claude_code_cli"
    }

    async fn complete_structured(
        &self,
        model: &ModelUse,
        req: StructuredLlmRequest,
    ) -> Result<StructuredLlmResponse> {
        let schema_str = serde_json::to_string(&req.json_schema).map_err(|err| {
            MotiveboxError::Validation(format!("failed to serialize json_schema: {err}"))
        })?;

        let combined_prompt = format!(
            "System instructions:\n{}\n\nUser request:\n{}\n\nRespond strictly matching the required JSON schema '{}'.",
            req.system_prompt, req.user_prompt, req.json_schema_name
        );

        let mut cmd = Command::new(&self.binary);
        cmd.kill_on_drop(true);
        cmd.arg("-p")
            .arg(&combined_prompt)
            .arg("--output-format")
            .arg("json")
            .arg("--json-schema")
            .arg(&schema_str);

        if !model.model.is_empty() && model.model != "default" {
            cmd.arg("--model").arg(&model.model);
        }
        if let Some(effort) = model.effort {
            cmd.arg("--effort").arg(effort.as_str());
        }

        let output = tokio::time::timeout(self.timeout, cmd.output())
            .await
            .map_err(|_| {
                MotiveboxError::provider_transient(
                    "claude_code_cli",
                    format!("claude CLI timed out after {}s", self.timeout.as_secs()),
                )
            })?
            .map_err(|err| {
                MotiveboxError::provider_permanent(
                    "claude_code_cli",
                    format!("failed to spawn '{}': {err}", self.binary),
                )
            })?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(MotiveboxError::provider_transient(
                "claude_code_cli",
                format!(
                    "claude CLI exited with {}: {}",
                    output.status,
                    stderr.trim()
                ),
            ));
        }

        let stdout = String::from_utf8(output.stdout).map_err(|err| {
            MotiveboxError::provider_permanent(
                "claude_code_cli",
                format!("claude CLI stdout was not valid UTF-8: {err}"),
            )
        })?;

        parse_claude_cli_stdout(&stdout, &model.model)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_structured_output_from_claude_cli_envelope() {
        let raw = r#"{
            "type": "result",
            "subtype": "success",
            "is_error": false,
            "structured_output": {
                "hook": "Kenapa otot terasa pegal dua hari setelah latihan?",
                "scenes": 8
            },
            "usage": {
                "input_tokens": 1420,
                "cache_read_input_tokens": 600,
                "output_tokens": 310
            }
        }"#;

        let parsed = parse_claude_cli_stdout(raw, "sonnet").expect("valid claude envelope");
        assert_eq!(parsed.provider, "claude_code_cli");
        assert_eq!(parsed.model, "sonnet");
        assert_eq!(parsed.input_tokens, 1420);
        assert_eq!(parsed.cached_tokens, 600);
        assert_eq!(parsed.output_tokens, 310);
        assert_eq!(parsed.reported_usd_cost, Decimal::ZERO);
        assert_eq!(
            parsed.json_output["hook"],
            "Kenapa otot terasa pegal dua hari setelah latihan?"
        );
    }

    #[test]
    fn parses_fenced_json_inside_result_string() {
        let raw = r#"{
            "is_error": false,
            "result": "```json\n{\"title\": \"DOMS Explained\"}\n```"
        }"#;

        let parsed = parse_claude_cli_stdout(raw, "default").expect("valid fenced json");
        assert_eq!(parsed.json_output["title"], "DOMS Explained");
    }

    #[test]
    fn surfaces_cli_error_envelope_as_retryable_provider_error() {
        let raw = r#"{"is_error": true, "result": "rate limit reached"}"#;
        let err = parse_claude_cli_stdout(raw, "sonnet").unwrap_err();
        assert!(err.is_retryable());
        assert!(err.to_string().contains("rate limit reached"));
    }
}
