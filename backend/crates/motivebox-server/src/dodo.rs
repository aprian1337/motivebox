//! Payments in dollars through Dodo Payments. Dodo is the merchant of record: it sells to the
//! customer, adds and pays the sales tax, and sends the tax invoice.

use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use chrono::Utc;
use hmac::{Hmac, Mac};
use motivebox_core::error::{MotiveboxError, Result};
use reqwest::{Client, StatusCode};
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::Sha256;
use uuid::Uuid;

use crate::config::AppConfig;
use crate::payments::{News, Outcome, Received};
use crate::security::{build_http_client, constant_time_eq};

const TEST_URL: &str = "https://test.dodopayments.com";
const LIVE_URL: &str = "https://live.dodopayments.com";
pub const GATEWAY: &str = "dodo";
/// How long a checkout page stays open.
pub const CHECKOUT_MINUTES: i64 = 24 * 60;
/// A notification older than this may be a copy that somebody recorded.
const MAX_NEWS_AGE_SECONDS: i64 = 5 * 60;

#[derive(Clone)]
pub struct Dodo {
    http: Client,
    base_url: String,
    api_key: SecretString,
    /// The signing key, decoded.
    webhook_key: SecretString,
    /// A one-time product whose price is set by each checkout.
    product_id: String,
}

/// Dodo's checkout page for one order.
#[derive(Debug, Deserialize)]
pub struct Checkout {
    pub session_id: String,
    pub checkout_url: Option<String>,
}

#[derive(Debug, Deserialize)]
struct CheckoutState {
    #[serde(default)]
    payment_id: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Payment {
    payment_id: String,
    #[serde(default)]
    status: Option<String>,
    total_amount: i64,
    #[serde(default)]
    tax: Option<i64>,
    currency: String,
    #[serde(default)]
    metadata: Value,
    #[serde(default)]
    refund_status: Option<String>,
    #[serde(default)]
    disputes: Vec<Value>,
}

impl Payment {
    fn order_id(&self) -> Option<Uuid> {
        Uuid::parse_str(self.metadata.get("order_id")?.as_str()?).ok()
    }

    fn news(&self) -> News {
        let status = self.status.as_deref().unwrap_or("processing");
        let (outcome, said) = if let Some(refund) = &self.refund_status {
            (Outcome::Returned, format!("{refund} refund"))
        } else if !self.disputes.is_empty() {
            (Outcome::Returned, "disputed".to_string())
        } else if status == "succeeded" {
            (Outcome::Paid, status.to_string())
        } else {
            // A declined card can be tried again on the same page, until the page closes.
            (Outcome::Waiting, status.to_string())
        };
        News {
            gateway: GATEWAY,
            event_key: format!("{}:{said}", self.payment_id),
            outcome,
            received: if self.currency == "USD" {
                Received::Dollars {
                    total: self.total_amount,
                    tax: self.tax.unwrap_or(0),
                }
            } else {
                Received::Unknown
            },
            said,
        }
    }
}

impl Dodo {
    /// None without a key: nothing is sold in dollars then.
    pub fn from_config(config: &AppConfig) -> Result<Option<Self>> {
        let Some(api_key) = config.dodo_api_key.clone() else {
            return Ok(None);
        };
        let (Some(secret), Some(product_id)) = (
            config.dodo_webhook_secret.as_ref(),
            config.dodo_product_id.clone(),
        ) else {
            return Err(MotiveboxError::Validation(
                "DODO_API_KEY needs DODO_WEBHOOK_SECRET and DODO_PRODUCT_ID too".to_string(),
            ));
        };
        let default_url = if config.dodo_live { LIVE_URL } else { TEST_URL };
        Ok(Some(Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(20))?,
            base_url: config
                .dodo_base_url
                .as_deref()
                .unwrap_or(default_url)
                .trim_end_matches('/')
                .to_string(),
            api_key,
            webhook_key: secret.clone(),
            product_id,
        }))
    }

    /// None when Dodo does not know what was asked for.
    async fn call<T: serde::de::DeserializeOwned>(
        &self,
        request: reqwest::RequestBuilder,
    ) -> Result<Option<T>> {
        let failed = |message: String| MotiveboxError::provider_transient(GATEWAY, message);
        let resp = request
            .bearer_auth(self.api_key.expose_secret())
            .send()
            .await
            .map_err(|err| failed(err.without_url().to_string()))?;
        let status = resp.status();
        if status == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
            return Err(failed(format!("HTTP {status}")));
        }
        let body = resp
            .text()
            .await
            .map_err(|err| failed(err.without_url().to_string()))?;
        if !status.is_success() {
            return Err(MotiveboxError::provider_permanent(
                GATEWAY,
                format!(
                    "HTTP {status}: {}",
                    crate::providers::truncate_utf8(&body, 300)
                ),
            ));
        }
        serde_json::from_str(&body).map(Some).map_err(|_| {
            MotiveboxError::provider_permanent(GATEWAY, format!("unreadable answer, HTTP {status}"))
        })
    }

    /// Whether Dodo knows the key, and can sell credits for any amount with the product.
    pub async fn check(&self, live: bool) -> Result<()> {
        #[derive(Deserialize)]
        struct Product {
            price: Value,
        }
        let refused = |why: String| MotiveboxError::Validation(why);
        let mode = if live { "live" } else { "test" };
        if let Some(encoded) = self.webhook_key.expose_secret().strip_prefix("whsec_")
            && BASE64.decode(encoded).is_err()
        {
            return Err(refused(
                "the webhook secret is not complete, copy it again".to_string(),
            ));
        }
        let mut url = url::Url::parse(&self.base_url)
            .map_err(|err| MotiveboxError::Internal(format!("Dodo's address: {err}")))?;
        if let Ok(mut path) = url.path_segments_mut() {
            path.pop_if_empty().extend(["products", &self.product_id]);
        }
        let product: Option<Product> = match self.call(self.http.get(url)).await {
            Err(err) if !err.is_retryable() => {
                return Err(refused(format!(
                    "Dodo does not accept this API key in {mode} mode"
                )));
            }
            answer => answer?,
        };
        let price = product
            .ok_or_else(|| refused(format!("Dodo has no such product in {mode} mode")))?
            .price;
        if price["type"] != "one_time_price" || price["pay_what_you_want"] != true {
            return Err(refused(
                "the product needs a single payment with \"Pay what you want\" turned on"
                    .to_string(),
            ));
        }
        if price["currency"] != "USD" {
            return Err(refused("the product must be priced in USD".to_string()));
        }
        Ok(())
    }

    pub async fn open_checkout(
        &self,
        order_id: Uuid,
        usd_cents: i64,
        email: Option<&str>,
        return_url: &str,
    ) -> Result<Checkout> {
        let mut body = json!({
            "product_cart": [{ "product_id": self.product_id, "quantity": 1, "amount": usd_cents }],
            "metadata": { "order_id": order_id.to_string() },
            "return_url": return_url,
            "cancel_url": return_url,
            "feature_flags": { "allow_discount_code": false },
        });
        if let Some(email) = email {
            body["customer"] = json!({ "email": email });
        }
        self.call(
            self.http
                .post(format!("{}/checkouts", self.base_url))
                .json(&body),
        )
        .await?
        .ok_or_else(|| {
            MotiveboxError::provider_permanent(GATEWAY, "DODO_PRODUCT_ID is not a known product")
        })
    }

    async fn payment(&self, payment_id: &str) -> Result<Option<Payment>> {
        self.call(
            self.http
                .get(format!("{}/payments/{payment_id}", self.base_url)),
        )
        .await
    }

    /// None while the customer has not tried to pay.
    pub async fn status(&self, session_id: &str) -> Result<Option<News>> {
        let state: Option<CheckoutState> = self
            .call(
                self.http
                    .get(format!("{}/checkouts/{session_id}", self.base_url)),
            )
            .await?;
        match state.and_then(|state| state.payment_id) {
            Some(id) => Ok(self.payment(&id).await?.map(|payment| payment.news())),
            None => Ok(None),
        }
    }

    /// Reads a notification. Only the payment's id is taken from it; the rest is asked from Dodo,
    /// because refunds and disputes carry other fields. None when it is not about an order.
    pub async fn read(&self, payload: &Value) -> Result<Option<(Uuid, News)>> {
        let id = payload["data"]["payment_id"]
            .as_str()
            .filter(|id| id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_'));
        let Some(id) = id else {
            return Ok(None);
        };
        Ok(self
            .payment(id)
            .await?
            .and_then(|payment| Some((payment.order_id()?, payment.news()))))
    }

    /// Whether a notification really comes from Dodo, by the Standard Webhooks rules.
    pub fn is_authentic(&self, id: &str, timestamp: &str, signatures: &str, body: &[u8]) -> bool {
        let Ok(sent) = timestamp.parse::<i64>() else {
            return false;
        };
        if (Utc::now().timestamp() - sent).abs() > MAX_NEWS_AGE_SECONDS {
            return false;
        }
        let secret = self.webhook_key.expose_secret();
        let key = match secret.strip_prefix("whsec_") {
            Some(encoded) => match BASE64.decode(encoded) {
                Ok(key) => key,
                Err(_) => return false,
            },
            None => secret.as_bytes().to_vec(),
        };
        let mut mac = Hmac::<Sha256>::new_from_slice(&key).expect("HMAC takes any key length");
        mac.update(format!("{id}.{timestamp}.").as_bytes());
        mac.update(body);
        let expected = BASE64.encode(mac.finalize().into_bytes());
        signatures
            .split(' ')
            .filter_map(|signature| signature.strip_prefix("v1,"))
            .any(|given| constant_time_eq(given.as_bytes(), expected.as_bytes()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dodo(secret: &str) -> Dodo {
        Dodo {
            http: Client::new(),
            base_url: TEST_URL.to_string(),
            api_key: SecretString::from("dodo_test_key"),
            webhook_key: SecretString::from(secret.to_string()),
            product_id: "pdt_1".to_string(),
        }
    }

    #[test]
    fn a_notification_needs_a_fresh_signature_over_its_exact_body() {
        let dodo = dodo("whsec_dGhlIHNpZ25pbmcga2V5");
        let now = Utc::now().timestamp();
        let sign = |at: i64| {
            let mut mac = Hmac::<Sha256>::new_from_slice(b"the signing key").unwrap();
            mac.update(format!("msg_1.{at}.{{}}").as_bytes());
            format!("v1,old v1,{}", BASE64.encode(mac.finalize().into_bytes()))
        };
        assert!(dodo.is_authentic("msg_1", &now.to_string(), &sign(now), b"{}"));
        assert!(!dodo.is_authentic("msg_1", &now.to_string(), &sign(now), b"{ }"));
        assert!(!dodo.is_authentic("msg_2", &now.to_string(), &sign(now), b"{}"));
        let old = now - 600;
        assert!(!dodo.is_authentic("msg_1", &old.to_string(), &sign(old), b"{}"));
    }

    #[test]
    fn a_refund_wins_over_the_payment_it_returns() {
        let payment = |extra: Value| {
            let mut value = json!({ "payment_id": "pay_1", "status": "succeeded",
                "total_amount": 990, "tax": 90, "currency": "USD" });
            value
                .as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            serde_json::from_value::<Payment>(value)
                .unwrap()
                .news()
                .outcome
        };
        assert_eq!(payment(json!({})), Outcome::Paid);
        assert_eq!(payment(json!({ "status": "failed" })), Outcome::Waiting);
        assert_eq!(
            payment(json!({ "refund_status": "partial" })),
            Outcome::Returned
        );
        assert_eq!(payment(json!({ "disputes": [{}] })), Outcome::Returned);
    }
}
