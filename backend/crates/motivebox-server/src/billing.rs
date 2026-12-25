//! What an operation costs a workspace, and the only code that moves its credits.
//!
//! A price is worked out first ([`quote`]). A job holds it when it is queued ([`hold`]) and the
//! database settles it in the same statement that finishes the job (see migration 0007). Calls
//! that answer at once are paid on the spot and refunded if they do not finish ([`spend`]).

use chrono::{DateTime, Duration, Utc};
use motivebox_core::commerce::{
    CLEANUP_DAYS, FREE_CREDITS_PER_MONTH, Limits, Pass, PassPlan, PassState, PlanMonth,
    TOP_UP_PERKS_DAYS, export_charge,
};
use motivebox_core::credits::{BillableOperation, VoiceQualityTier, estimate_operation_credits};
use motivebox_core::domain::BillingMode;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::levels::{Level, Work, scaled};
use serde::Serialize;
use sqlx::{FromRow, PgConnection, PgPool};
use tracing::error;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::config::{AppConfig, RoutingConfig};
use crate::providers::KeyProvider;
use crate::providers::built_in::BUILT_IN_VOICE;
use crate::tenancy::as_system;

/// How a workspace pays, as of now.
#[derive(Debug, Clone)]
pub struct Plan {
    access: Access,
    pass: Option<Pass>,
    own_keys: Vec<KeyProvider>,
    /// Providers this server has no key for.
    missing: Vec<KeyProvider>,
    /// No plan and no bought credits: the saver models, and exports are small and watermarked.
    free: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Access {
    /// Local mode, on the keys in `.env`.
    Local,
    /// Invited, Motivebox pays.
    Managed,
    /// Invited, on its own keys.
    Byok,
    Credits,
}

/// What an operation costs, before anything is taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Charge {
    Free,
    Credits(i64),
    /// Uses the minutes of a pass first.
    Export {
        duration_sec: i64,
    },
}

#[derive(Debug, Clone, Copy)]
pub struct Quote {
    pub billing_mode: BillingMode,
    pub charge: Charge,
    /// The step needs an AI provider this server has no key for, so it has a price but cannot run.
    pub no_provider: bool,
}

impl Quote {
    pub fn check_provider(&self) -> Result<()> {
        if self.no_provider {
            return Err(MotiveboxError::Validation(
                "the AI is not switched on yet on this server, try again later".to_string(),
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
pub struct Price {
    pub credits: i64,
    /// Export seconds taken from the pass.
    pub pass_seconds: i64,
}

impl Price {
    /// The price a person sees. A pass can still cover an export.
    pub fn of(charge: Charge, allowance: Option<&Allowance>) -> Self {
        let mut price = Self {
            credits: 0,
            pass_seconds: 0,
        };
        match charge {
            Charge::Free => {}
            Charge::Credits(credits) => price.credits = credits,
            Charge::Export { duration_sec } => {
                let split = export_charge(duration_sec, allowance.map(|a| a.render_seconds_left));
                price.credits = split.credits;
                price.pass_seconds = split.pass_seconds;
            }
        }
        price
    }
}

/// What is left this month in an active pass.
#[derive(Debug, Clone, Copy, Serialize, ToSchema)]
pub struct Allowance {
    pub month_start: DateTime<Utc>,
    pub render_seconds: i64,
    pub render_seconds_left: i64,
}

#[derive(FromRow)]
struct PassRow {
    plan: String,
    started_at: DateTime<Utc>,
    ends_at: DateTime<Utc>,
}

pub async fn load_pass(conn: &mut PgConnection, org: Uuid) -> Result<Option<Pass>> {
    let row: Option<PassRow> = sqlx::query_as(
        "SELECT plan, started_at, ends_at FROM studio_passes WHERE organization_id = $1",
    )
    .bind(org)
    .fetch_optional(conn)
    .await
    .map_err(db_err)?;
    row.map(|row| {
        Ok(Pass {
            plan: PassPlan::parse(&row.plan)
                .ok_or_else(|| MotiveboxError::Internal("unknown pass plan".to_string()))?,
            started_at: row.started_at,
            ends_at: row.ends_at,
        })
    })
    .transpose()
}

pub async fn allowance(pool: &PgPool, org: Uuid) -> Result<Option<Allowance>> {
    let mut conn = pool.acquire().await.map_err(db_err)?;
    allowance_in(&mut conn, org).await
}

async fn allowance_in(conn: &mut PgConnection, org: Uuid) -> Result<Option<Allowance>> {
    let now = Utc::now();
    let Some(pass) = load_pass(conn, org).await? else {
        return Ok(None);
    };
    if pass.state(now) != PassState::Active {
        return Ok(None);
    }
    let render_seconds = pass.plan.render_seconds_per_month();
    if render_seconds == 0 {
        return Ok(None);
    }
    let month_start = pass.usage_month(now).starts_at;
    let used: Option<i64> = sqlx::query_scalar(
        "SELECT render_seconds FROM pass_usage WHERE organization_id = $1 AND month_start = $2",
    )
    .bind(org)
    .bind(month_start)
    .fetch_optional(conn)
    .await
    .map_err(db_err)?;
    Ok(Some(Allowance {
        month_start,
        render_seconds,
        render_seconds_left: (render_seconds - used.unwrap_or(0)).max(0),
    }))
}

impl Plan {
    pub async fn load(config: &AppConfig, pool: &PgPool, org: Uuid) -> Result<Self> {
        if config.mode.is_local() {
            return Ok(Self {
                access: Access::Local,
                pass: None,
                own_keys: vec![],
                missing: vec![],
                free: false,
            });
        }
        let mut conn = pool.acquire().await.map_err(db_err)?;
        let (ai_access, free_credits, created_at): (String, bool, DateTime<Utc>) = sqlx::query_as(
            "SELECT ai_access, free_credits, created_at FROM organizations WHERE id = $1",
        )
        .bind(org)
        .fetch_one(&mut *conn)
        .await
        .map_err(db_err)?;
        let access = match ai_access.as_str() {
            "managed" => Access::Managed,
            "byok" => Access::Byok,
            _ => Access::Credits,
        };
        let own_keys: Vec<String> = sqlx::query_scalar(
            "SELECT provider FROM org_provider_credentials WHERE organization_id = $1",
        )
        .bind(org)
        .fetch_all(&mut *conn)
        .await
        .map_err(db_err)?;
        let holds_bought: bool = sqlx::query_scalar(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM credit_wallets WHERE organization_id = $1 AND balance > 0
                  AND first_paid_at IS NOT NULL AND expires_at > NOW()
            ) OR EXISTS (
                SELECT 1 FROM payment_orders WHERE organization_id = $1 AND kind = 'pack'
                  AND status = 'paid' AND paid_at > NOW() - make_interval(days => $2)
            )
            "#,
        )
        .bind(org)
        .bind(TOP_UP_PERKS_DAYS as i32)
        .fetch_one(&mut *conn)
        .await
        .map_err(db_err)?;
        let pass = load_pass(&mut conn, org).await?;
        if access == Access::Credits {
            let free_since = free_credits.then_some(created_at);
            if let Some(due) = MonthCredits::due(pass.as_ref(), free_since, Utc::now()) {
                due.hand_out(&mut conn, pool, org).await?;
            }
        }
        let has_plan = pass.is_some_and(|pass| pass.state(Utc::now()) != PassState::Ended);
        Ok(Self {
            access,
            pass,
            own_keys: own_keys
                .iter()
                .filter_map(|id| KeyProvider::parse(id))
                .collect(),
            missing: [
                (KeyProvider::Openrouter, &config.openrouter_api_key),
                (KeyProvider::Elevenlabs, &config.elevenlabs_api_key),
            ]
            .into_iter()
            .filter(|(_, key)| key.is_none())
            .map(|(provider, _)| provider)
            .collect(),
            free: access == Access::Credits && !holds_bought && !has_plan,
        })
    }

    pub fn pays_with_credits(&self) -> bool {
        self.access == Access::Credits
    }

    pub fn is_free(&self) -> bool {
        self.free
    }

    /// The level that work is done at when this one was chosen.
    pub fn level(&self, chosen: Level) -> Level {
        if self.free { Level::Saver } else { chosen }
    }

    pub fn pass(&self) -> Option<Pass> {
        self.pass
    }

    fn active_pass(&self) -> Option<PassPlan> {
        self.pass
            .filter(|pass| pass.state(Utc::now()) != PassState::Ended)
            .map(|pass| pass.plan)
    }

    /// Projects, characters, storage and seats. A pass keeps its limits through its grace period.
    pub fn limits(&self) -> Option<Limits> {
        match self.access {
            Access::Local => None,
            Access::Managed | Access::Byok => Some(Limits::INVITED),
            Access::Credits => Some(self.active_pass().map_or(Limits::PAYG, PassPlan::limits)),
        }
    }

    /// Whether the workspace may put its own logo on its episodes.
    pub fn has_own_logo(&self) -> bool {
        self.access != Access::Credits || self.active_pass().is_some()
    }

    /// For 30 days after a pass ended, storage above the smaller limit blocks nothing.
    pub fn in_cleanup_window(&self) -> bool {
        self.pass.is_some_and(|pass| {
            let now = Utc::now();
            now >= pass.ends_at && now < pass.ends_at + Duration::days(CLEANUP_DAYS)
        })
    }

    /// Pro and Studio passes go first in the queue.
    pub fn priority(&self) -> i16 {
        match self.active_pass() {
            Some(PassPlan::Pro | PassPlan::Studio) => 10,
            _ => 0,
        }
    }

    /// Whether this workspace's own key pays the provider.
    pub fn uses_own_key(&self, provider: KeyProvider) -> bool {
        match self.access {
            Access::Byok => true,
            Access::Local | Access::Managed => false,
            Access::Credits => {
                self.own_keys.contains(&provider)
                    && self
                        .pass
                        .is_some_and(|pass| pass.allows_own_keys(Utc::now()))
            }
        }
    }

    fn mode(&self, own: bool) -> BillingMode {
        match self.access {
            Access::Local => BillingMode::Local,
            _ if own => BillingMode::Byok,
            _ => BillingMode::Managed,
        }
    }

    /// The price of work by a text model of this level, or of the usual one for that work.
    pub fn quote_work(
        &self,
        routing: &RoutingConfig,
        work: Work,
        level: Option<Level>,
        operation: BillableOperation,
    ) -> Quote {
        let level = self.level(level.unwrap_or_else(|| routing.usual_level(work)));
        self.quote_work_at(routing, work, level, operation)
    }

    /// The price at exactly this level, also when the workspace cannot choose it yet.
    pub fn quote_work_at(
        &self,
        routing: &RoutingConfig,
        work: Work,
        level: Level,
        operation: BillableOperation,
    ) -> Quote {
        let usual = routing.levels.get(routing.usual_level(work));
        let model = routing.levels.get(level);
        let mut quote = self.quote(KeyProvider::of_adapter(&model.provider), operation);
        if let Charge::Credits(credits) = quote.charge {
            quote.charge = Charge::Credits(scaled(credits, model.weight, usual.weight));
        }
        quote
    }

    /// The price of a call to an AI provider.
    pub fn quote(&self, provider: KeyProvider, operation: BillableOperation) -> Quote {
        let own = self.uses_own_key(provider);
        let charge = match self.access {
            Access::Credits if !own => Charge::Credits(estimate_operation_credits(operation)),
            _ => Charge::Free,
        };
        Quote {
            billing_mode: self.mode(own),
            charge,
            no_provider: !own && self.missing.contains(&provider),
        }
    }

    /// The price of speech. The built-in voice runs on our own servers.
    pub fn quote_voice(&self, adapter: &str, operation: BillableOperation) -> Quote {
        if adapter == BUILT_IN_VOICE {
            // What is around it, such as the check of the text, stays with the workspace's own key.
            return Quote {
                billing_mode: self.mode(self.uses_own_key(KeyProvider::Openrouter)),
                ..self.free()
            };
        }
        self.quote(KeyProvider::of_adapter(adapter), operation)
    }

    /// Work of our own servers that costs nobody anything.
    pub fn free(&self) -> Quote {
        Quote {
            billing_mode: self.mode(false),
            charge: Charge::Free,
            no_provider: false,
        }
    }

    /// The price of rendering an episode on our servers.
    pub fn quote_export(&self, duration_ms: u32) -> Quote {
        Quote {
            billing_mode: self.mode(false),
            charge: match self.access {
                Access::Credits => Charge::Export {
                    duration_sec: i64::from(duration_ms.div_ceil(1000)),
                },
                _ => Charge::Free,
            },
            no_provider: false,
        }
    }
}

/// The cheap voices are the ones ElevenLabs calls flash or turbo.
pub fn voice_tier(model: &str) -> VoiceQualityTier {
    if model.contains("flash") || model.contains("turbo") {
        VoiceQualityTier::Fast
    } else {
        VoiceQualityTier::Studio
    }
}

/// What is being paid for.
#[derive(Debug, Clone, Copy)]
pub struct Hold<'a> {
    pub organization_id: Uuid,
    pub item: &'a str,
    pub job_id: Option<Uuid>,
    pub video_id: Option<Uuid>,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct Held {
    pub credits: i64,
    pub pass_seconds: i64,
    pub pass_month: Option<DateTime<Utc>>,
    /// The part of `credits` that came from promo credits.
    pub promo_credits: i64,
    /// Finds the promo credits that were used, to return them.
    use_key: Uuid,
}

impl Held {
    pub fn is_free(&self) -> bool {
        self.credits == 0 && self.pass_seconds == 0
    }
}

/// Takes the price from the pass and the wallet. A job's credits are reserved until it finishes;
/// without a job they are spent right away. Needs a connection in the system scope.
pub async fn hold(tx: &mut PgConnection, source: Hold<'_>, charge: Charge) -> Result<Held> {
    if charge == Charge::Free || charge == Charge::Credits(0) {
        return Ok(Held::default());
    }
    let org = source.organization_id;
    // The wallet row serializes everything that is paid for in this workspace.
    let wallet: Option<(i64, Option<DateTime<Utc>>)> = sqlx::query_as(
        "SELECT balance, expires_at FROM credit_wallets WHERE organization_id = $1 FOR UPDATE",
    )
    .bind(org)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let (balance, expires_at) = wallet.unwrap_or_default();
    let bought = match expires_at {
        Some(at) if at <= Utc::now() => 0,
        _ => balance,
    };
    let promo: Vec<PromoLot> = open_promo(tx, org).await?;
    let spendable = bought + promo.iter().map(|lot| lot.credits).sum::<i64>();
    let allowance = allowance_in(tx, org).await?;
    let price = Price::of(charge, allowance.as_ref());
    if price.credits > spendable {
        return Err(MotiveboxError::PaymentRequired(format!(
            "this needs {} and you have {spendable}",
            credits_text(price.credits)
        )));
    }

    let use_key = source.job_id.unwrap_or_else(Uuid::now_v7);
    let mut promo_credits = 0;
    if price.credits > 0 {
        promo_credits = use_promo(tx, org, use_key, &promo, price.credits).await?;
        let reserved = if source.job_id.is_some() {
            price.credits
        } else {
            0
        };
        let entry = LedgerEntry {
            kind: if source.job_id.is_some() {
                "reserve"
            } else {
                "spend"
            },
            balance_change: promo_credits - price.credits,
            promo_change: -promo_credits,
            reserved_change: reserved,
            source,
            note: None,
            actor: None,
            idempotency_key: match source.job_id {
                Some(id) => format!("job:{id}:reserve"),
                None => format!("call:{use_key}"),
            },
        };
        post(tx, entry).await?;
    }
    if let Some(allowance) = allowance.filter(|_| price.pass_seconds > 0) {
        use_allowance(tx, org, allowance.month_start, price.pass_seconds).await?;
    }
    Ok(Held {
        credits: price.credits,
        pass_seconds: price.pass_seconds,
        pass_month: allowance.map(|a| a.month_start),
        promo_credits,
        use_key,
    })
}

/// Credits with an end of their own that can be spent now, the ones that end first in front: gifts,
/// and those of this month.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PromoLot {
    #[serde(skip)]
    pub id: Uuid,
    /// What the promotion is called. Empty for the credits of a month.
    pub name: String,
    /// `free` or the plan, for the credits of a month.
    pub plan: Option<String>,
    pub credits: i64,
    pub expires_at: DateTime<Utc>,
}

pub async fn open_promo(conn: &mut PgConnection, org: Uuid) -> Result<Vec<PromoLot>> {
    sqlx::query_as(
        r#"
        SELECT g.id, COALESCE(p.headline, '') AS name, g.plan, g.remaining AS credits, g.expires_at
        FROM promo_grants g
        LEFT JOIN promotion_gifts s ON s.id = g.gift_id
        LEFT JOIN promotions p ON p.id = s.promotion_id
        WHERE g.organization_id = $1 AND g.remaining > 0 AND g.expires_at > NOW()
        ORDER BY g.expires_at, g.id
        "#,
    )
    .bind(org)
    .fetch_all(conn)
    .await
    .map_err(db_err)
}

/// Takes as much of the price from promo credits as they cover. The wallet is locked already.
async fn use_promo(
    tx: &mut PgConnection,
    org: Uuid,
    use_key: Uuid,
    lots: &[PromoLot],
    price: i64,
) -> Result<i64> {
    let mut left = price;
    for lot in lots {
        let part = left.min(lot.credits);
        if part == 0 {
            break;
        }
        left -= part;
        sqlx::query("UPDATE promo_grants SET remaining = remaining - $2 WHERE id = $1")
            .bind(lot.id)
            .bind(part)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        sqlx::query(
            "INSERT INTO promo_uses (use_key, grant_id, organization_id, credits) VALUES ($1, $2, $3, $4)",
        )
        .bind(use_key)
        .bind(lot.id)
        .bind(org)
        .bind(part)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    }
    Ok(price - left)
}

/// Locks the wallet, which orders everything that moves credits of a workspace.
pub async fn lock_wallet(tx: &mut PgConnection, org: Uuid) -> Result<()> {
    sqlx::query("INSERT INTO credit_wallets (organization_id) VALUES ($1) ON CONFLICT DO NOTHING")
        .bind(org)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    sqlx::query("SELECT 1 FROM credit_wallets WHERE organization_id = $1 FOR UPDATE")
        .bind(org)
        .execute(tx)
        .await
        .map_err(db_err)?;
    Ok(())
}

/// Whether the wallet has this much, without taking it.
pub async fn check_credits(pool: &PgPool, org: Uuid, credits: i64) -> Result<()> {
    if credits == 0 {
        return Ok(());
    }
    let spendable: i64 = sqlx::query_scalar(
        r#"
        SELECT (
            COALESCE((SELECT balance FROM credit_wallets
                WHERE organization_id = $1 AND (expires_at IS NULL OR expires_at > NOW())), 0)
            + COALESCE((SELECT SUM(remaining) FROM promo_grants
                WHERE organization_id = $1 AND expires_at > NOW()), 0)
        )::BIGINT
        "#,
    )
    .bind(org)
    .fetch_one(pool)
    .await
    .map_err(db_err)?;
    if credits > spendable {
        return Err(MotiveboxError::PaymentRequired(format!(
            "this needs about {} and you have {spendable}",
            credits_text(credits)
        )));
    }
    Ok(())
}

pub fn credits_text(credits: i64) -> String {
    match credits {
        1 => "1 credit".to_string(),
        n => format!("{n} credits"),
    }
}

async fn use_allowance(
    conn: &mut PgConnection,
    org: Uuid,
    month: DateTime<Utc>,
    render_seconds: i64,
) -> Result<()> {
    sqlx::query(
        r#"
        INSERT INTO pass_usage (organization_id, month_start, render_seconds) VALUES ($1, $2, $3)
        ON CONFLICT (organization_id, month_start) DO UPDATE
        SET render_seconds = pass_usage.render_seconds + $3
        "#,
    )
    .bind(org)
    .bind(month)
    .bind(render_seconds)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// The credits of the current month, of a plan or of working without one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct MonthCredits {
    plan: &'static str,
    credits: i64,
    month_start: DateTime<Utc>,
    ends_at: DateTime<Utc>,
}

impl MonthCredits {
    fn due(
        pass: Option<&Pass>,
        free_since: Option<DateTime<Utc>>,
        now: DateTime<Utc>,
    ) -> Option<Self> {
        if let Some(pass) = pass.filter(|pass| pass.state(now) == PassState::Active) {
            let month = pass.usage_month(now);
            let credits = pass.credits_this_month(now);
            return (credits > 0).then(|| Self {
                plan: pass.plan.as_str(),
                credits,
                month_start: month.starts_at,
                ends_at: month.ends_at.min(pass.ends_at),
            });
        }
        let month = PlanMonth::at(free_since?, now);
        Some(Self {
            plan: "free",
            credits: FREE_CREDITS_PER_MONTH,
            month_start: month.starts_at,
            ends_at: month.ends_at,
        })
    }

    /// Hands them out once. A month that grew, because the plan was renewed or became a larger one,
    /// gets the difference.
    async fn hand_out(self, conn: &mut PgConnection, pool: &PgPool, org: Uuid) -> Result<()> {
        if self.handed_out(conn, org).await? >= self.credits {
            return Ok(());
        }
        // Tenants can look at credits but not make them.
        as_system(async {
            let mut tx = pool.begin().await.map_err(db_err)?;
            lock_wallet(&mut tx, org).await?;
            let more = self.credits - self.handed_out(&mut tx, org).await?;
            if more <= 0 {
                return Ok(());
            }
            sqlx::query(
                r#"
                INSERT INTO promo_grants (
                    id, organization_id, plan, month_start, credits, remaining, expires_at
                )
                VALUES ($1, $2, $3, $4, $5, $5, $6)
                ON CONFLICT (organization_id, month_start) WHERE plan IS NOT NULL DO UPDATE
                SET plan = $3, credits = promo_grants.credits + $5,
                    remaining = promo_grants.remaining + $5,
                    expires_at = GREATEST(promo_grants.expires_at, $6)
                "#,
            )
            .bind(Uuid::now_v7())
            .bind(org)
            .bind(self.plan)
            .bind(self.month_start)
            .bind(more)
            .bind(self.ends_at)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
            let entry = LedgerEntry {
                kind: "plan",
                balance_change: 0,
                promo_change: more,
                reserved_change: 0,
                source: Hold {
                    organization_id: org,
                    item: self.plan,
                    job_id: None,
                    video_id: None,
                },
                note: None,
                actor: None,
                // The lock and the count above see to it that this happens once.
                idempotency_key: format!("plan:{}", Uuid::now_v7()),
            };
            post(&mut tx, entry).await?;
            tx.commit().await.map_err(db_err)
        })
        .await
    }

    async fn handed_out(&self, conn: &mut PgConnection, org: Uuid) -> Result<i64> {
        sqlx::query_scalar(
            r#"
            SELECT COALESCE(SUM(credits), 0)::BIGINT FROM promo_grants
            WHERE organization_id = $1 AND month_start = $2 AND plan IS NOT NULL
            "#,
        )
        .bind(org)
        .bind(self.month_start)
        .fetch_one(conn)
        .await
        .map_err(db_err)
    }
}

pub struct LedgerEntry<'a> {
    pub kind: &'static str,
    /// Bought credits, and the ones of a trial.
    pub balance_change: i64,
    pub promo_change: i64,
    pub reserved_change: i64,
    pub source: Hold<'a>,
    pub note: Option<&'a str>,
    /// The operator behind a manual adjustment.
    pub actor: Option<&'a str>,
    pub idempotency_key: String,
}

/// Changes a wallet and writes down why. Returns false if this entry was already made.
pub async fn post(tx: &mut PgConnection, entry: LedgerEntry<'_>) -> Result<bool> {
    let org = entry.source.organization_id;
    // Locked before looking for a duplicate, so two copies of one webhook take turns.
    lock_wallet(tx, org).await?;
    let done: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM credit_ledger_entries WHERE organization_id = $1 AND idempotency_key = $2)",
    )
    .bind(org)
    .bind(&entry.idempotency_key)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    if done {
        return Ok(false);
    }
    let (balance_after, promo_after): (i64, i64) = sqlx::query_as(
        r#"
        UPDATE credit_wallets
        SET balance = balance + $2, reserved = reserved + $3, promo = promo + $4, updated_at = NOW()
        WHERE organization_id = $1
        RETURNING balance, promo
        "#,
    )
    .bind(org)
    .bind(entry.balance_change)
    .bind(entry.reserved_change)
    .bind(entry.promo_change)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    sqlx::query(
        r#"
        INSERT INTO credit_ledger_entries (
            organization_id, kind, balance_change, reserved_change, balance_after, item, job_id,
            video_id, note, actor, idempotency_key, promo_change, promo_after
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
        "#,
    )
    .bind(org)
    .bind(entry.kind)
    .bind(entry.balance_change)
    .bind(entry.reserved_change)
    .bind(balance_after)
    .bind(entry.source.item)
    .bind(entry.source.job_id)
    .bind(entry.source.video_id)
    .bind(entry.note)
    .bind(entry.actor)
    .bind(&entry.idempotency_key)
    .bind(entry.promo_change)
    .bind(promo_after)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    Ok(true)
}

/// Credits taken for a call that answers at once. Dropped without [`Spent::keep`], because the call
/// failed or the browser went away, it gives them back.
pub struct Spent {
    pool: PgPool,
    organization_id: Uuid,
    item: &'static str,
    video_id: Option<Uuid>,
    held: Option<Held>,
}

pub async fn spend(
    pool: &PgPool,
    organization_id: Uuid,
    item: &'static str,
    video_id: Option<Uuid>,
    charge: Charge,
) -> Result<Spent> {
    let mut tx = as_system(pool.begin()).await.map_err(db_err)?;
    let source = Hold {
        organization_id,
        item,
        job_id: None,
        video_id,
    };
    let held = hold(&mut tx, source, charge).await?;
    tx.commit().await.map_err(db_err)?;
    Ok(Spent {
        pool: pool.clone(),
        organization_id,
        item,
        video_id,
        held: (!held.is_free()).then_some(held),
    })
}

impl Spent {
    pub fn keep(mut self) {
        self.held = None;
    }
}

impl Drop for Spent {
    fn drop(&mut self) {
        let Some(held) = self.held.take() else {
            return;
        };
        let (pool, org) = (self.pool.clone(), self.organization_id);
        let (item, video_id) = (self.item, self.video_id);
        tokio::spawn(as_system(async move {
            if let Err(err) = refund(&pool, org, item, video_id, held).await {
                error!(organization_id = %org, item, error = %err, "could not return credits");
            }
        }));
    }
}

async fn refund(
    pool: &PgPool,
    organization_id: Uuid,
    item: &str,
    video_id: Option<Uuid>,
    held: Held,
) -> Result<()> {
    let mut tx = pool.begin().await.map_err(db_err)?;
    if held.credits > 0 {
        lock_wallet(&mut tx, organization_id).await?;
        let promo_change = if held.promo_credits > 0 {
            sqlx::query_scalar("SELECT return_promo_credits($1)")
                .bind(held.use_key)
                .fetch_one(&mut *tx)
                .await
                .map_err(db_err)?
        } else {
            0
        };
        let entry = LedgerEntry {
            kind: "refund",
            balance_change: held.credits - held.promo_credits,
            promo_change,
            reserved_change: 0,
            source: Hold {
                organization_id,
                item,
                job_id: None,
                video_id,
            },
            note: None,
            actor: None,
            idempotency_key: format!("refund:{}", Uuid::now_v7()),
        };
        post(&mut tx, entry).await?;
    }
    tx.commit().await.map_err(db_err)
}

fn db_err(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "billing query failed");
    MotiveboxError::Internal("internal database error".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan(access: Access, pass_ends_in_days: Option<i64>, own_keys: Vec<KeyProvider>) -> Plan {
        Plan {
            access,
            pass: pass_ends_in_days.map(|days| Pass {
                plan: PassPlan::Editor,
                started_at: Utc::now() - Duration::days(20),
                ends_at: Utc::now() + Duration::days(days),
            }),
            own_keys,
            missing: vec![],
            free: false,
        }
    }

    fn script(plan: &Plan) -> (BillingMode, Charge) {
        let quote = plan.quote(
            KeyProvider::Openrouter,
            BillableOperation::ScriptAndHooks { seconds: 60 },
        );
        (quote.billing_mode, quote.charge)
    }

    #[test]
    fn a_step_without_a_provider_key_is_priced_but_refused() {
        let step = |own_keys| {
            let mut plan = plan(Access::Credits, Some(5), own_keys);
            plan.missing = vec![KeyProvider::Openrouter];
            plan.quote(KeyProvider::Openrouter, BillableOperation::TopicResearch)
        };
        assert_eq!(step(vec![]).charge, Charge::Credits(3));
        assert!(step(vec![]).check_provider().is_err());
        assert!(step(vec![KeyProvider::Openrouter]).check_provider().is_ok());
    }

    #[test]
    fn invited_workspaces_and_local_mode_pay_nothing() {
        for (access, mode) in [
            (Access::Local, BillingMode::Local),
            (Access::Managed, BillingMode::Managed),
            (Access::Byok, BillingMode::Byok),
        ] {
            assert_eq!(script(&plan(access, None, vec![])), (mode, Charge::Free));
        }
    }

    #[test]
    fn own_keys_work_only_with_a_pass() {
        let keys = vec![KeyProvider::Openrouter];
        let paid = (BillingMode::Managed, Charge::Credits(8));
        assert_eq!(script(&plan(Access::Credits, None, keys.clone())), paid);
        assert_eq!(script(&plan(Access::Credits, Some(5), vec![])), paid);
        assert_eq!(
            script(&plan(Access::Credits, Some(5), keys.clone())),
            (BillingMode::Byok, Charge::Free)
        );
        // Paused from day 4 of the grace period, while the pass limits still hold.
        let lapsed = plan(Access::Credits, Some(-4), keys);
        assert_eq!(script(&lapsed), paid);
        assert_eq!(lapsed.limits(), Some(PassPlan::Editor.limits()));
    }

    #[test]
    fn a_cleverer_model_costs_more_credits() {
        let routing = RoutingConfig::default();
        let with_pass = plan(Access::Credits, Some(5), vec![]);
        let charge = |plan: &Plan, work, level, operation| {
            plan.quote_work(&routing, work, level, operation).charge
        };
        let script = BillableOperation::ScriptAndHooks { seconds: 60 };
        let scripts = Level::ALL.map(|l| charge(&with_pass, Work::Script, Some(l), script));
        assert_eq!(scripts, [2, 6, 8, 16].map(Charge::Credits));
        assert_eq!(charge(&with_pass, Work::Script, None, script), scripts[2]);
        let edit = BillableOperation::AiCoEditorPatch;
        let edits =
            [Level::Saver, Level::Smart].map(|l| charge(&with_pass, Work::Edits, Some(l), edit));
        assert_eq!(edits, [1, 4].map(Charge::Credits));
        // Without a plan everything is done by the saver models, whatever was chosen.
        let mut free = plan(Access::Credits, None, vec![]);
        free.free = true;
        for level in [None, Some(Level::Best)] {
            assert_eq!(charge(&free, Work::Script, level, script), scripts[0]);
        }
        let invited = plan(Access::Managed, None, vec![]);
        assert_eq!(
            charge(&invited, Work::Script, Some(Level::Best), script),
            Charge::Free
        );
    }

    #[test]
    fn a_month_brings_the_credits_of_the_plan_or_the_free_ones() {
        let now = Utc::now();
        let joined = now - Duration::days(100);
        let of = |plan, ends_in| Pass {
            plan,
            started_at: now - Duration::days(1),
            ends_at: now + Duration::days(ends_in),
        };
        let due = |pass: Option<Pass>, free: bool| {
            MonthCredits::due(pass.as_ref(), free.then_some(joined), now)
                .map(|due| (due.plan, due.credits))
        };
        assert_eq!(due(None, true), Some(("free", 60)));
        assert_eq!(due(None, false), None);
        assert_eq!(due(Some(of(PassPlan::Pro, 60)), true), Some(("pro", 1_500)));
        assert_eq!(due(Some(of(PassPlan::OwnKey, 60)), true), None);
        assert_eq!(due(Some(of(PassPlan::Pro, -1)), true), Some(("free", 60)));
    }

    #[test]
    fn a_key_for_one_provider_does_not_pay_for_another() {
        let mut plan = plan(Access::Credits, Some(5), vec![KeyProvider::Openrouter]);
        let voice = plan.quote(
            KeyProvider::Elevenlabs,
            BillableOperation::VoiceTts {
                tier: voice_tier("eleven_v4"),
                char_count: 501,
            },
        );
        assert_eq!(voice.billing_mode, BillingMode::Managed);
        assert_eq!(voice.charge, Charge::Credits(20));

        // The built-in voice is free, with or without anybody's key.
        plan.missing = vec![KeyProvider::Openrouter, KeyProvider::Elevenlabs];
        let built_in = plan.quote_voice(
            BUILT_IN_VOICE,
            BillableOperation::VoiceTts {
                tier: voice_tier(""),
                char_count: 9_000,
            },
        );
        assert_eq!(built_in.charge, Charge::Free);
        assert!(built_in.check_provider().is_ok());
    }
}
