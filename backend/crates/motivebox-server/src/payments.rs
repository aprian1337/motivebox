//! Buying credits and plans: in rupiah through Midtrans (QRIS and virtual accounts), in dollars by
//! card through [`Dodo`].
//!
//! An order is only ever settled by [`apply`], which may be called any number of times with the
//! same news: from the webhook, from the customer's page while it waits, and from the
//! reconciliation that catches a webhook that never came.

use std::time::Duration;

use base64::Engine;
use chrono::{DateTime, FixedOffset, Months, Utc};
use motivebox_core::commerce::{
    CREDIT_VALIDITY_MONTHS, IDR_PER_USD, Pass, PassPlan, PassTerm, TOP_UP_MAX_IDR,
    TOP_UP_MAX_USD_CENTS, TOP_UP_MIN_IDR, TOP_UP_MIN_USD_CENTS, top_up_credits_idr,
    top_up_credits_usd,
};
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::promotions::ShopItem;
use reqwest::{Client, StatusCode};
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha512};
use sqlx::{FromRow, PgConnection, PgPool};
use tracing::{error, info, warn};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::affiliates;
use crate::billing::{Hold, LedgerEntry, credits_text, load_pass, post};
use crate::config::AppConfig;
use crate::dodo::{self, Dodo};
use crate::email::{self, Header, Message};
use crate::promotions;
use crate::security::{build_http_client, constant_time_eq};
use crate::tenancy::as_system;

const SANDBOX_URL: &str = "https://api.sandbox.midtrans.com";
const PRODUCTION_URL: &str = "https://api.midtrans.com";
const GATEWAY: &str = "midtrans";
const QRIS_MINUTES: i64 = 15;
const TRANSFER_MINUTES: i64 = 24 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PaymentMethod {
    Qris,
    Bca,
    Bni,
    Bri,
    Permata,
    /// In dollars, on the page of the merchant of record.
    Card,
}

impl PaymentMethod {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Qris => "qris",
            Self::Bca => "bca",
            Self::Bni => "bni",
            Self::Bri => "bri",
            Self::Permata => "permata",
            Self::Card => "card",
        }
    }

    fn valid_minutes(self) -> i64 {
        match self {
            Self::Qris => QRIS_MINUTES,
            Self::Card => dodo::CHECKOUT_MINUTES,
            _ => TRANSFER_MINUTES,
        }
    }
}

#[derive(Debug, Clone, Copy, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Purchase {
    /// Credits for any amount: cents when it is paid by card, rupiah otherwise.
    TopUp {
        amount: i64,
    },
    Pass {
        plan: PassPlan,
        term: PassTerm,
    },
}

/// A purchase at the prices of the shop, before any offer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Listed {
    idr: i64,
    usd_cents: i64,
    credits: i64,
}

impl Purchase {
    pub fn item(self) -> ShopItem {
        match self {
            Self::TopUp { .. } => ShopItem::TopUp,
            Self::Pass { plan, .. } => plan.into(),
        }
    }

    fn listed(self, method: PaymentMethod) -> Result<Listed> {
        let amount = match self {
            Self::Pass { plan, term } => {
                return Ok(Listed {
                    idr: plan.price_idr(term),
                    usd_cents: plan.price_usd_cents(term),
                    credits: 0,
                });
            }
            Self::TopUp { amount } => amount,
        };
        let within = |min: i64, max: i64, text: fn(i64) -> String| {
            if (min..=max).contains(&amount) {
                return Ok(());
            }
            Err(MotiveboxError::Validation(format!(
                "choose an amount from {} to {}",
                text(min),
                text(max)
            )))
        };
        if method == PaymentMethod::Card {
            within(TOP_UP_MIN_USD_CENTS, TOP_UP_MAX_USD_CENTS, dollars)?;
            return Ok(Listed {
                idr: amount * IDR_PER_USD / 100,
                usd_cents: amount,
                credits: top_up_credits_usd(amount),
            });
        }
        within(TOP_UP_MIN_IDR, TOP_UP_MAX_IDR, rupiah)?;
        Ok(Listed {
            idr: amount,
            usd_cents: amount * 100 / IDR_PER_USD,
            credits: top_up_credits_idr(amount),
        })
    }

    fn name(self) -> String {
        match self {
            Self::TopUp { .. } => "Credit top-up".to_string(),
            Self::Pass { plan, term } => format!(
                "{}, 1 {}",
                plan.name(),
                match term {
                    PassTerm::Month => "month",
                    PassTerm::Year => "year",
                }
            ),
        }
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct Order {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub kind: String,
    pub item: String,
    pub term: Option<String>,
    /// For a dollar order, its value in rupiah at the reference rate.
    pub amount_idr: i64,
    pub amount_usd_cents: Option<i64>,
    pub credits: i64,
    pub method: String,
    pub status: String,
    pub qr_image_url: Option<String>,
    pub qr_string: Option<String>,
    pub va_number: Option<String>,
    pub checkout_url: Option<String>,
    pub gateway_ref: Option<String>,
    pub review_note: Option<String>,
    /// The offer that was applied.
    pub gift_id: Option<Uuid>,
    /// The price before a discount.
    pub list_idr: Option<i64>,
    /// On top of `credits`, with an end of their own.
    pub promo_credits: i64,
    pub expires_at: DateTime<Utc>,
    pub checked_at: DateTime<Utc>,
    pub paid_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

impl Order {
    /// What was bought, from the stored columns.
    pub fn purchase(&self) -> Result<Purchase> {
        match (self.kind.as_str(), PassPlan::parse(&self.item)) {
            ("pack", _) => Ok(Purchase::TopUp {
                amount: self.amount_usd_cents.unwrap_or(self.amount_idr),
            }),
            ("pass", Some(plan)) => Ok(Purchase::Pass {
                plan,
                term: match self.term.as_deref() {
                    Some("year") => PassTerm::Year,
                    _ => PassTerm::Month,
                },
            }),
            _ => Err(MotiveboxError::Internal(format!(
                "order {} is for something unknown",
                self.id
            ))),
        }
    }

    /// The price as the customer saw it.
    pub fn amount(&self) -> String {
        match self.amount_usd_cents {
            Some(cents) => dollars(cents),
            None => rupiah(self.amount_idr),
        }
    }

    pub fn name(&self) -> String {
        self.purchase()
            .map_or_else(|_| self.item.clone(), Purchase::name)
    }
}

/// The payment services that are set up.
#[derive(Clone, Default)]
pub struct Gateways {
    pub midtrans: Option<Midtrans>,
    pub dodo: Option<Dodo>,
}

impl Gateways {
    pub fn from_config(config: &AppConfig) -> Result<Self> {
        Ok(Self {
            midtrans: Midtrans::from_config(config)?,
            dodo: Dodo::from_config(config)?,
        })
    }
}

/// What a payment service says about an order, in the terms of [`apply`].
#[derive(Debug, Clone)]
pub struct News {
    pub gateway: &'static str,
    /// Identifies one piece of news, however often it is delivered.
    pub event_key: String,
    pub outcome: Outcome,
    pub received: Received,
    /// The service's own word for it.
    pub said: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Received {
    Rupiah(i64),
    /// In cents. The tax is in the total, and may have been added on top of the price.
    Dollars {
        total: i64,
        tax: i64,
    },
    Unknown,
}

impl Received {
    fn covers(self, order: &Order) -> bool {
        match (self, order.amount_usd_cents) {
            (Self::Rupiah(amount), None) => amount == order.amount_idr,
            (Self::Dollars { total, tax }, Some(cents)) => total == cents || total - tax == cents,
            _ => false,
        }
    }
}

/// Talks to the Midtrans Core API.
#[derive(Clone)]
pub struct Midtrans {
    http: Client,
    base_url: String,
    server_key: SecretString,
}

/// What Midtrans says about a transaction, in an answer or a notification.
#[derive(Debug, Clone, Deserialize)]
pub struct Transaction {
    #[serde(default)]
    pub order_id: String,
    pub status_code: String,
    #[serde(default)]
    pub status_message: String,
    #[serde(default)]
    pub transaction_id: String,
    #[serde(default)]
    pub transaction_status: String,
    #[serde(default)]
    pub fraud_status: Option<String>,
    #[serde(default)]
    pub gross_amount: String,
    #[serde(default)]
    pub signature_key: Option<String>,
    #[serde(default)]
    qr_string: Option<String>,
    #[serde(default)]
    actions: Vec<Action>,
    #[serde(default)]
    va_numbers: Vec<VirtualAccount>,
    #[serde(default)]
    permata_va_number: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct Action {
    name: String,
    url: String,
}

#[derive(Debug, Clone, Deserialize)]
struct VirtualAccount {
    va_number: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Waiting,
    Paid,
    Expired,
    Failed,
    /// Money went back after it had arrived.
    Returned,
}

impl Transaction {
    pub fn outcome(&self) -> Outcome {
        let trusted = self.fraud_status.as_deref().is_none_or(|s| s == "accept");
        match self.transaction_status.to_ascii_lowercase().as_str() {
            "settlement" | "capture" if trusted => Outcome::Paid,
            "expire" => Outcome::Expired,
            "deny" | "cancel" | "failure" => Outcome::Failed,
            "refund" | "partial_refund" | "chargeback" | "partial_chargeback" => Outcome::Returned,
            _ => Outcome::Waiting,
        }
    }

    fn news(&self) -> News {
        News {
            gateway: GATEWAY,
            event_key: format!(
                "{}:{}:{}",
                self.transaction_id, self.transaction_status, self.status_code
            ),
            outcome: self.outcome(),
            received: whole_rupiah(&self.gross_amount).map_or(Received::Unknown, Received::Rupiah),
            said: self.transaction_status.clone(),
        }
    }

    fn qr_image(&self) -> Option<&str> {
        ["generate-qr-code-v2", "generate-qr-code"]
            .iter()
            .find_map(|name| self.actions.iter().find(|action| action.name == *name))
            .map(|action| action.url.as_str())
    }
}

impl Midtrans {
    /// None without a server key: nothing can be bought then.
    pub fn from_config(config: &AppConfig) -> Result<Option<Self>> {
        let Some(server_key) = config.midtrans_server_key.clone() else {
            return Ok(None);
        };
        let default_url = if config.midtrans_production {
            PRODUCTION_URL
        } else {
            SANDBOX_URL
        };
        Ok(Some(Self {
            http: build_http_client(config.provider_network(), Duration::from_secs(20))?,
            base_url: config
                .midtrans_base_url
                .as_deref()
                .unwrap_or(default_url)
                .trim_end_matches('/')
                .to_string(),
            server_key,
        }))
    }

    /// Whether Midtrans knows the key. It checks that before it looks for an order.
    pub async fn check(&self, live: bool) -> Result<()> {
        match self.status(Uuid::new_v4()).await {
            Ok(_) => Ok(()),
            Err(err) if err.is_retryable() => Err(err),
            Err(_) => Err(MotiveboxError::Validation(format!(
                "Midtrans does not accept this server key in {} mode",
                if live { "live" } else { "test" }
            ))),
        }
    }

    fn authorization(&self) -> String {
        let pair = format!("{}:", self.server_key.expose_secret());
        format!(
            "Basic {}",
            base64::engine::general_purpose::STANDARD.encode(pair)
        )
    }

    async fn call(&self, request: reqwest::RequestBuilder) -> Result<Transaction> {
        let failed = |message: String| MotiveboxError::provider_transient(GATEWAY, message);
        let resp = request
            .header("authorization", self.authorization())
            .header("accept", "application/json")
            .send()
            .await
            .map_err(|err| failed(err.without_url().to_string()))?;
        let status = resp.status();
        let body = resp
            .text()
            .await
            .map_err(|err| failed(err.without_url().to_string()))?;
        if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
            return Err(failed(format!("HTTP {status}")));
        }
        // Refusals come as HTTP 200 with their own status code in the body.
        serde_json::from_str(&body).map_err(|_| {
            MotiveboxError::provider_permanent(GATEWAY, format!("unreadable answer, HTTP {status}"))
        })
    }

    async fn charge(
        &self,
        order_id: Uuid,
        amount_idr: i64,
        name: &str,
        method: PaymentMethod,
    ) -> Result<Transaction> {
        let mut body = json!({
            "transaction_details": { "order_id": order_id, "gross_amount": amount_idr },
            "item_details": [{ "id": "motivebox", "price": amount_idr, "quantity": 1, "name": name }],
            "custom_expiry": {
                "order_time": Utc::now()
                    .with_timezone(&jakarta())
                    .format("%Y-%m-%d %H:%M:%S %z")
                    .to_string(),
                "expiry_duration": method.valid_minutes(),
                "unit": "minute"
            }
        });
        if method == PaymentMethod::Qris {
            body["payment_type"] = json!("qris");
            body["qris"] = json!({ "acquirer": "gopay" });
        } else {
            body["payment_type"] = json!("bank_transfer");
            body["bank_transfer"] = json!({ "bank": method.as_str() });
        }
        let transaction = self
            .call(
                self.http
                    .post(format!("{}/v2/charge", self.base_url))
                    .json(&body),
            )
            .await?;
        if transaction.status_code != "201" {
            return Err(MotiveboxError::provider_permanent(
                GATEWAY,
                format!(
                    "{}: {}",
                    transaction.status_code, transaction.status_message
                ),
            ));
        }
        Ok(transaction)
    }

    /// None if the customer never opened the payment, which Midtrans reports as unknown.
    pub async fn status(&self, order_id: Uuid) -> Result<Option<Transaction>> {
        let transaction = self
            .call(
                self.http
                    .get(format!("{}/v2/{order_id}/status", self.base_url)),
            )
            .await?;
        match transaction.status_code.as_str() {
            "404" => Ok(None),
            "401" => Err(MotiveboxError::provider_permanent(
                GATEWAY,
                "the server key was refused",
            )),
            _ => Ok(Some(transaction)),
        }
    }

    /// Whether a notification really comes from Midtrans.
    pub fn is_authentic(&self, news: &Transaction) -> bool {
        let mut hasher = Sha512::new();
        hasher.update(&news.order_id);
        hasher.update(&news.status_code);
        hasher.update(&news.gross_amount);
        hasher.update(self.server_key.expose_secret());
        let expected = hex::encode(hasher.finalize());
        news.signature_key
            .as_deref()
            .is_some_and(|given| constant_time_eq(given.as_bytes(), expected.as_bytes()))
    }

    /// The QR image, fetched by us so the customer's browser talks only to Motivebox.
    pub async fn qr_image(&self, url: &str) -> Result<Vec<u8>> {
        let failed = |err: reqwest::Error| {
            MotiveboxError::provider_transient(GATEWAY, err.without_url().to_string())
        };
        let resp = self
            .http
            .get(url)
            .send()
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(failed)?;
        Ok(resp.bytes().await.map_err(failed)?.to_vec())
    }
}

fn jakarta() -> FixedOffset {
    FixedOffset::east_opt(7 * 3600).expect("a valid offset")
}

/// Opens a payment. An order that waits already for the same thing is returned instead, except by
/// card, whose page opens only once.
pub async fn create_order(
    pool: &PgPool,
    gateways: &Gateways,
    app_url: &str,
    organization_id: Uuid,
    user_id: Option<Uuid>,
    purchase: Purchase,
    method: PaymentMethod,
) -> Result<Order> {
    let (kind, item, term) = match purchase {
        Purchase::TopUp { .. } => ("pack", "top_up", None),
        Purchase::Pass { plan, term } => ("pass", plan.as_str(), Some(term.as_str())),
    };
    let listed = purchase.listed(method)?;
    let mut conn = as_system(pool.acquire()).await.map_err(db_err)?;
    let open: Option<Order> = sqlx::query_as(
        r#"
        SELECT * FROM payment_orders
        WHERE organization_id = $1 AND kind = $2 AND item = $3 AND term IS NOT DISTINCT FROM $4
          AND method = $5 AND status = 'pending' AND method <> 'card' AND expires_at > NOW() + INTERVAL '3 minutes'
        ORDER BY created_at DESC LIMIT 1
        "#,
    )
    .bind(organization_id)
    .bind(kind)
    .bind(item)
    .bind(term)
    .bind(method.as_str())
    .fetch_optional(&mut *conn)
    .await
    .map_err(db_err)?;
    let offers = promotions::live(&mut conn, organization_id).await?;
    let (list_idr, list_cents, credits) = (listed.idr, listed.usd_cents, listed.credits);
    let best = promotions::best_deal(&offers, purchase.item(), list_idr, list_cents, credits);
    let (price_idr, price_cents, promo_credits) = match best {
        Some((_, deal)) => (deal.price_idr, deal.price_usd_cents, deal.promo_credits),
        None => (list_idr, list_cents, 0),
    };
    let gift_id = best.map(|(gift, _)| gift.id);
    let same = |order: &Order| {
        order.credits == credits && order.amount_idr == price_idr && order.gift_id == gift_id
    };
    if let Some(order) = open.filter(same) {
        return Ok(order);
    }
    if let Some((gift, _)) = best {
        promotions::check_waiting_orders(&mut conn, gift).await?;
    }
    let recent: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM payment_orders WHERE organization_id = $1 AND created_at > NOW() - INTERVAL '1 hour'",
    )
    .bind(organization_id)
    .fetch_one(&mut *conn)
    .await
    .map_err(db_err)?;
    if recent >= 20 {
        return Err(MotiveboxError::TooManyRequests(
            "too many payments were started, try again in an hour".to_string(),
        ));
    }
    drop(conn);

    let id = Uuid::now_v7();
    let opened = if method == PaymentMethod::Card {
        let dodo = gateways.dodo.as_ref().ok_or_else(closed)?;
        let email: Option<String> = as_system(
            sqlx::query_scalar("SELECT email FROM users WHERE id = $1")
                .bind(user_id)
                .fetch_optional(pool),
        )
        .await
        .map_err(db_err)?;
        let back = format!("{app_url}/billing?order={id}");
        let cents = price_cents;
        dodo.open_checkout(id, cents, email.as_deref(), &back)
            .await
            .map(|checkout| Opened {
                gateway: dodo::GATEWAY,
                reference: checkout.session_id,
                usd_cents: Some(cents),
                checkout_url: checkout.checkout_url,
                ..Default::default()
            })
    } else {
        let midtrans = gateways.midtrans.as_ref().ok_or_else(closed)?;
        midtrans
            .charge(id, price_idr, &purchase.name(), method)
            .await
            .map(|transaction| Opened {
                gateway: GATEWAY,
                qr_image_url: transaction.qr_image().map(str::to_string),
                va_number: transaction
                    .va_numbers
                    .first()
                    .map(|va| va.va_number.clone())
                    .or(transaction.permata_va_number),
                reference: transaction.transaction_id,
                qr_string: transaction.qr_string,
                ..Default::default()
            })
    }
    .map_err(|err| {
        error!(order_id = %id, error = %err, "could not open a payment");
        MotiveboxError::provider_transient(
            "payments",
            "the payment service did not answer, try again or pick another method",
        )
    })?;
    let in_rupiah = |cents: i64| cents * IDR_PER_USD / 100;
    let amount = opened.usd_cents.map_or(price_idr, in_rupiah);
    let list = opened.usd_cents.map_or(list_idr, |_| in_rupiah(list_cents));
    let mut conn = as_system(pool.acquire()).await.map_err(db_err)?;
    sqlx::query_as(
        r#"
        INSERT INTO payment_orders (
            id, organization_id, created_by, kind, item, term, amount_idr, credits, method,
            gateway, gateway_ref, qr_image_url, qr_string, va_number, amount_usd_cents, checkout_url,
            gift_id, list_idr, promo_credits, expires_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                $17, $18, $19, NOW() + make_interval(mins => $20))
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(organization_id)
    .bind(user_id)
    .bind(kind)
    .bind(item)
    .bind(term)
    .bind(amount)
    .bind(credits)
    .bind(method.as_str())
    .bind(opened.gateway)
    .bind(opened.reference)
    .bind(opened.qr_image_url)
    .bind(opened.qr_string)
    .bind(opened.va_number)
    .bind(opened.usd_cents)
    .bind(opened.checkout_url)
    .bind(gift_id)
    .bind(list)
    .bind(promo_credits)
    .bind(method.valid_minutes() as i32)
    .fetch_one(&mut *conn)
    .await
    .map_err(db_err)
}

/// How an order can be paid, from the payment service.
#[derive(Default)]
struct Opened {
    gateway: &'static str,
    reference: String,
    usd_cents: Option<i64>,
    qr_image_url: Option<String>,
    qr_string: Option<String>,
    va_number: Option<String>,
    checkout_url: Option<String>,
}

pub fn closed() -> MotiveboxError {
    MotiveboxError::Forbidden("this way to pay is not open yet".to_string())
}

/// A notification from Midtrans. Unknown orders are accepted, so that it stops sending them.
pub async fn receive(
    pool: &PgPool,
    midtrans: &Midtrans,
    app_url: &str,
    payload: Value,
) -> Result<()> {
    let news: Transaction = serde_json::from_value(payload.clone())
        .map_err(|_| MotiveboxError::Validation("not a Midtrans notification".to_string()))?;
    if !midtrans.is_authentic(&news) {
        return Err(MotiveboxError::Unauthorized(
            "the signature does not match".to_string(),
        ));
    }
    let Ok(order_id) = Uuid::parse_str(&news.order_id) else {
        // The dashboard's test notification.
        info!(order_id = %news.order_id, "notification for something Motivebox did not sell");
        return Ok(());
    };
    apply(pool, app_url, order_id, &news.news(), payload).await
}

/// Asks the payment service about an order that still waits.
pub async fn refresh(
    pool: &PgPool,
    gateways: &Gateways,
    app_url: &str,
    order_id: Uuid,
) -> Result<()> {
    let mut conn = pool.acquire().await.map_err(db_err)?;
    let order: Option<(String, Option<String>)> = sqlx::query_as(
        "UPDATE payment_orders SET checked_at = NOW() WHERE id = $1 RETURNING gateway, gateway_ref",
    )
    .bind(order_id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(db_err)?;
    let news = match order {
        Some((gateway, Some(session))) if gateway == dodo::GATEWAY => {
            let dodo = gateways.dodo.as_ref().ok_or_else(closed)?;
            dodo.status(&session).await?
        }
        _ => {
            let midtrans = gateways.midtrans.as_ref().ok_or_else(closed)?;
            midtrans.status(order_id).await?.map(|t| t.news())
        }
    };
    let waiting = news.as_ref().is_none_or(|n| n.outcome == Outcome::Waiting);
    if let Some(news) = news {
        let source = json!({ "source": "status", "said": news.said });
        apply(pool, app_url, order_id, &news, source).await?;
    }
    if waiting {
        expire_if_due(&mut conn, order_id).await?;
    }
    Ok(())
}

async fn expire_if_due(conn: &mut PgConnection, order_id: Uuid) -> Result<()> {
    sqlx::query(
        "UPDATE payment_orders SET status = 'expired' WHERE id = $1 AND status = 'pending' AND expires_at < NOW()",
    )
    .bind(order_id)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// Catches orders whose notification never came. The first check waits until a normal payment
/// would be over.
pub async fn reconcile(pool: &PgPool, gateways: &Gateways, app_url: &str) -> Result<()> {
    let due: Vec<Uuid> = sqlx::query_scalar(
        r#"
        SELECT id FROM payment_orders
        WHERE status = 'pending' AND created_at < NOW() - INTERVAL '15 minutes'
          AND checked_at < NOW() - INTERVAL '10 minutes'
        ORDER BY checked_at LIMIT 50
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    for order_id in due {
        if let Err(err) = refresh(pool, gateways, app_url, order_id).await {
            warn!(%order_id, error = %err, "could not check a payment");
        }
    }
    Ok(())
}

/// Brings an order up to date with what the payment service said. Late, repeated and out-of-order news is
/// harmless: a paid order stays paid, and an expired one can still turn out to be paid.
pub async fn apply(
    pool: &PgPool,
    app_url: &str,
    order_id: Uuid,
    news: &News,
    payload: Value,
) -> Result<()> {
    let mut tx = as_system(pool.begin()).await.map_err(db_err)?;
    let order: Option<Order> =
        sqlx::query_as("SELECT * FROM payment_orders WHERE id = $1 FOR UPDATE")
            .bind(order_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO webhook_events (gateway, event_key, order_id, payload_json)
        VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING
        "#,
    )
    .bind(news.gateway)
    .bind(&news.event_key)
    .bind(order_id)
    .bind(payload)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let Some(order) = order else {
        warn!(%order_id, "news about an unknown order");
        return tx.commit().await.map_err(db_err);
    };

    let paid = order.status == "paid" || order.status == "refunded";
    match news.outcome {
        Outcome::Paid if !paid => {
            if news.received.covers(&order) {
                settle(&mut tx, app_url, &order).await?;
            } else {
                flag(&mut tx, order.id, "Paid a different amount than asked").await?;
            }
        }
        Outcome::Expired if order.status == "pending" => {
            set_status(&mut tx, order.id, "expired").await?;
        }
        Outcome::Failed if order.status == "pending" => {
            set_status(&mut tx, order.id, "failed").await?;
        }
        // Midtrans warns that a bank can take a payment back shortly after it settled.
        Outcome::Failed | Outcome::Returned if order.status == "paid" => {
            let note = format!("The payment service now says: {}", news.said);
            flag(&mut tx, order.id, &note).await?;
        }
        _ => {}
    }
    tx.commit().await.map_err(db_err)
}

/// `"275000.00"` as 275000.
fn whole_rupiah(amount: &str) -> Option<i64> {
    let (whole, cents) = amount.split_once('.').unwrap_or((amount, "0"));
    if cents.bytes().any(|b| b != b'0') {
        return None;
    }
    whole.parse().ok()
}

async fn set_status(tx: &mut PgConnection, order_id: Uuid, status: &str) -> Result<()> {
    sqlx::query("UPDATE payment_orders SET status = $2 WHERE id = $1")
        .bind(order_id)
        .bind(status)
        .execute(tx)
        .await
        .map_err(db_err)?;
    Ok(())
}

async fn flag(tx: &mut PgConnection, order_id: Uuid, note: &str) -> Result<()> {
    warn!(%order_id, note, "a payment needs an operator");
    sqlx::query("UPDATE payment_orders SET review_note = $2 WHERE id = $1")
        .bind(order_id)
        .bind(note)
        .execute(tx)
        .await
        .map_err(db_err)?;
    Ok(())
}

/// Hands over what was paid for, in the transaction that marks the order as paid.
async fn settle(tx: &mut PgConnection, app_url: &str, order: &Order) -> Result<()> {
    let now = Utc::now();
    let org = order.organization_id;
    let current = load_pass(tx, org).await?;
    sqlx::query("UPDATE payment_orders SET status = 'paid', paid_at = NOW() WHERE id = $1")
        .bind(order.id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let (credits, pass) = match order.purchase()? {
        Purchase::TopUp { .. } => (order.credits, current),
        Purchase::Pass { plan, term } => (0, Some(Pass::renewed(current, plan, term, now))),
    };
    let entry = LedgerEntry {
        kind: "purchase",
        balance_change: credits,
        promo_change: 0,
        reserved_change: 0,
        source: Hold {
            organization_id: org,
            item: &order.item,
            job_id: None,
            video_id: None,
        },
        note: None,
        actor: None,
        idempotency_key: format!("order:{}", order.id),
    };
    if credits > 0 {
        post(tx, entry).await?;
    }
    if let (Purchase::Pass { .. }, Some(pass)) = (order.purchase()?, pass) {
        save_pass(tx, org, pass).await?;
    }
    let promo_until = promotions::settle_order(tx, order).await?;
    affiliates::earn(tx, org, order.id, order.amount_idr).await?;
    // Credits stay valid while a pass runs, and for a year after the last payment.
    let valid_from = pass.map_or(now, |pass| pass.ends_at.max(now));
    sqlx::query(
        r#"
        INSERT INTO credit_wallets (organization_id, expires_at, first_paid_at)
        VALUES ($1, $2, NOW())
        ON CONFLICT (organization_id) DO UPDATE
        SET expires_at = EXCLUDED.expires_at,
            first_paid_at = COALESCE(credit_wallets.first_paid_at, NOW()), updated_at = NOW()
        "#,
    )
    .bind(org)
    .bind(valid_from + Months::new(CREDIT_VALIDITY_MONTHS as u32))
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;

    let got = match (order.purchase()?, pass) {
        (Purchase::Pass { plan, .. }, Some(pass)) => {
            let brings = match plan.credits_per_month() {
                0 => String::new(),
                credits => format!(" It brings {} every month.", credits_text(credits)),
            };
            format!(
                "Your {} runs until {}.{brings}",
                plan.name(),
                day(pass.ends_at)
            )
        }
        _ => format!("{} are in your wallet.", credits_text(credits)),
    };
    let extra = promo_until.map(|until| {
        format!(
            "{} came on top. Use those until {}.",
            credits_text(order.promo_credits),
            day(until)
        )
    });
    for to in billing_emails(tx, org).await? {
        let message = Message {
            organization_id: Some(org),
            kind: "receipt",
            site: app_url,
            header: Header::Plain,
            to: &to,
            subject: format!("Receipt for {}", order.name()),
            paragraphs: [format!("Thank you. {got}")]
                .into_iter()
                .chain(extra.clone())
                .chain(order.amount_usd_cents.map(|_| {
                    "Dodo Payments sold it to you on our behalf and sends the tax invoice."
                        .to_string()
                }))
                .collect(),
            details: vec![
                ("Paid", order.amount()),
                ("Date", day(now)),
                ("Order", order.id.to_string()),
            ],
            button: Some(("Open billing", format!("{app_url}/billing"))),
            dedupe_key: format!("receipt:{}:{to}", order.id),
        };
        email::queue(tx, message).await?;
    }
    info!(order_id = %order.id, organization_id = %org, item = %order.item, "order paid");
    Ok(())
}

pub async fn save_pass(tx: &mut PgConnection, org: Uuid, pass: Pass) -> Result<()> {
    sqlx::query(
        r#"
        INSERT INTO studio_passes (organization_id, plan, started_at, ends_at)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (organization_id) DO UPDATE
        SET plan = EXCLUDED.plan, started_at = EXCLUDED.started_at, ends_at = EXCLUDED.ends_at,
            updated_at = NOW()
        "#,
    )
    .bind(org)
    .bind(pass.plan.as_str())
    .bind(pass.started_at)
    .bind(pass.ends_at)
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// The people who hear about money.
pub async fn billing_emails(conn: &mut PgConnection, org: Uuid) -> Result<Vec<String>> {
    sqlx::query_scalar(
        r#"
        SELECT u.email FROM organization_members m JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1 AND m.role = 'owner'
        "#,
    )
    .bind(org)
    .fetch_all(conn)
    .await
    .map_err(db_err)
}

pub fn rupiah(amount: i64) -> String {
    let digits = amount.to_string();
    let mut out = String::new();
    for (i, digit) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(digit);
    }
    format!("Rp {out}")
}

pub fn dollars(cents: i64) -> String {
    format!("${}.{:02}", cents / 100, cents % 100)
}

/// A date as people in Jakarta see it.
pub fn day(at: DateTime<Utc>) -> String {
    at.with_timezone(&jakarta()).format("%-d %B %Y").to_string()
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "payment query failed");
    MotiveboxError::Internal("internal database error".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn midtrans() -> Midtrans {
        Midtrans {
            http: Client::new(),
            base_url: SANDBOX_URL.to_string(),
            server_key: SecretString::from("SB-Mid-server-test".to_string()),
        }
    }

    fn news(status: &str, fraud: Option<&str>) -> Transaction {
        serde_json::from_value(json!({
            "order_id": "order-1",
            "status_code": "200",
            "gross_amount": "50000.00",
            "transaction_status": status,
            "fraud_status": fraud,
        }))
        .unwrap()
    }

    #[test]
    fn only_a_signature_made_with_the_server_key_counts() {
        let mut paid = news("settlement", Some("accept"));
        assert!(!midtrans().is_authentic(&paid));
        // printf 'order-120050000.00SB-Mid-server-test' | sha512sum
        paid.signature_key = Some(hex::encode(Sha512::digest(
            "order-120050000.00SB-Mid-server-test",
        )));
        assert!(midtrans().is_authentic(&paid));
        paid.gross_amount = "1.00".to_string();
        assert!(!midtrans().is_authentic(&paid));
    }

    #[test]
    fn a_payment_under_review_is_not_paid_yet() {
        assert_eq!(news("settlement", Some("accept")).outcome(), Outcome::Paid);
        assert_eq!(news("settlement", None).outcome(), Outcome::Paid);
        assert_eq!(
            news("capture", Some("challenge")).outcome(),
            Outcome::Waiting
        );
        assert_eq!(news("expire", None).outcome(), Outcome::Expired);
        assert_eq!(news("refund", None).outcome(), Outcome::Returned);
    }

    #[test]
    fn a_dollar_order_is_covered_with_tax_added_or_included() {
        let order = |usd: Option<i64>| Order {
            gift_id: None,
            list_idr: None,
            promo_credits: 0,
            id: Uuid::nil(),
            organization_id: Uuid::nil(),
            kind: "pack".to_string(),
            item: "top_up".to_string(),
            term: None,
            amount_idr: 166_500,
            amount_usd_cents: usd,
            credits: 520,
            method: "card".to_string(),
            status: "pending".to_string(),
            qr_image_url: None,
            qr_string: None,
            va_number: None,
            checkout_url: None,
            gateway_ref: None,
            review_note: None,
            expires_at: Utc::now(),
            checked_at: Utc::now(),
            paid_at: None,
            created_at: Utc::now(),
        };
        let got = |total, tax| Received::Dollars { total, tax };
        assert!(got(990, 90).covers(&order(Some(900))));
        assert!(got(900, 82).covers(&order(Some(900))));
        assert!(!got(890, 0).covers(&order(Some(900))));
        assert!(!Received::Rupiah(166_500).covers(&order(Some(900))));
        assert!(!got(900, 0).covers(&order(None)));
        assert_eq!(order(Some(905)).amount(), "$9.05");
    }

    #[test]
    fn a_top_up_is_any_amount_within_the_limits() {
        let of = |amount, method| Purchase::TopUp { amount }.listed(method);
        assert_eq!(of(137_500, PaymentMethod::Qris).unwrap().credits, 723);
        let card = of(300, PaymentMethod::Card).unwrap();
        assert_eq!((card.idr, card.usd_cents, card.credits), (55_500, 300, 252));
        for (amount, method) in [
            (19_999, PaymentMethod::Qris),
            (10_000_001, PaymentMethod::Bca),
            (299, PaymentMethod::Card),
            (-5, PaymentMethod::Card),
        ] {
            assert!(of(amount, method).is_err());
        }
    }

    #[test]
    fn amounts_read_and_print_as_rupiah() {
        assert_eq!(whole_rupiah("275000.00"), Some(275_000));
        assert_eq!(whole_rupiah("275000.50"), None);
        assert_eq!(rupiah(1_908_000), "Rp 1,908,000");
        assert_eq!(rupiah(99_000), "Rp 99,000");
    }
}
