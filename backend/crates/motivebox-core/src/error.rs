use serde::{Deserialize, Serialize};
use thiserror::Error;
use utoipa::ToSchema;

#[derive(Debug, Error)]
pub enum MotiveboxError {
    #[error("validation failed: {0}")]
    Validation(String),

    #[error("resource not found: {0}")]
    NotFound(String),

    #[error("conflict: {0}")]
    Conflict(String),

    #[error("unauthorized: {0}")]
    Unauthorized(String),

    #[error("not allowed: {0}")]
    Forbidden(String),

    /// The workspace has to buy credits or a pass first.
    #[error("payment needed: {0}")]
    PaymentRequired(String),

    /// The plan has no room for it. Credits do not help, a bigger pass does.
    #[error("over the plan's limit: {0}")]
    PlanLimit(String),

    #[error("too many requests: {0}")]
    TooManyRequests(String),

    #[error("provider '{provider}' failed ({retryable}): {message}")]
    Provider {
        provider: String,
        message: String,
        retryable: bool,
    },

    #[error("storage error: {0}")]
    Storage(String),

    #[error("internal error: {0}")]
    Internal(String),
}

impl MotiveboxError {
    pub fn provider_transient(provider: impl Into<String>, message: impl Into<String>) -> Self {
        Self::Provider {
            provider: provider.into(),
            message: message.into(),
            retryable: true,
        }
    }

    pub fn provider_permanent(provider: impl Into<String>, message: impl Into<String>) -> Self {
        Self::Provider {
            provider: provider.into(),
            message: message.into(),
            retryable: false,
        }
    }

    /// The message for the person, without the error's kind in front.
    pub fn public_message(&self) -> String {
        let text = match self {
            Self::Validation(m)
            | Self::NotFound(m)
            | Self::Conflict(m)
            | Self::Unauthorized(m)
            | Self::Forbidden(m)
            | Self::PaymentRequired(m)
            | Self::PlanLimit(m)
            | Self::TooManyRequests(m) => m.clone(),
            other => other.to_string(),
        };
        let mut letters = text.chars();
        match letters.next() {
            Some(first) => first.to_uppercase().chain(letters).collect(),
            None => text,
        }
    }

    pub fn is_retryable(&self) -> bool {
        matches!(
            self,
            Self::Provider {
                retryable: true,
                ..
            }
        )
    }
}

pub type Result<T> = std::result::Result<T, MotiveboxError>;

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ErrorBody {
    pub code: String,
    pub message: String,
}
