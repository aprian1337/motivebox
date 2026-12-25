//! Gifts and promotions: who gets one, what happens when it is opened or used, and how it ends.
//!
//! The housekeeping hands them out ([`run`]), so launching only marks a promotion as running.
//! Everything here needs a connection in the system scope.

use std::collections::HashSet;

use chrono::{DateTime, Duration, Utc};
use motivebox_core::commerce::Pass;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::promotions::{Audience, Deal, Facts, Reward, ShopItem, Tier};
use sha2::{Digest, Sha256};
use sqlx::types::Json;
use sqlx::{FromRow, PgConnection, PgPool};
use tracing::{error, info};
use uuid::Uuid;

use crate::auth::{hash_token, mailbox};
use crate::billing::{Hold, LedgerEntry, credits_text, load_pass, lock_wallet, post};
use crate::email::{self, Header, Message};
use crate::payments::{Order, day, save_pass};

/// An audience changes slowly, and looking through it reads every workspace.
const LOOK_AGAIN_MINUTES: i32 = 10;
/// People reached in one round, so that the housekeeping goes on with other things.
const BATCH: usize = 200;
/// Gifts and credits get one reminder this long before they end.
const REMIND_DAYS: i32 = 3;
/// Payments with the same one-time offer that may wait at once, for people who change the method.
const MAX_WAITING_ORDERS: i64 = 5;

fn db_err(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "promotion query failed");
    MotiveboxError::Internal("internal database error".to_string())
}

// ---------------------------------------------------------------------------------------------
// Who

/// A workspace that pays with credits, its owner, and what an audience can ask about it.
#[derive(Debug, Clone)]
pub struct Candidate {
    pub name: String,
    pub email: String,
    /// Agreed to get offers by email.
    pub by_email: bool,
    pub unsubscribe_key: Uuid,
    pub facts: Facts,
}

#[derive(FromRow)]
struct CandidateRow {
    id: Uuid,
    name: String,
    email: String,
    offers_by_email: bool,
    unsubscribe_key: Uuid,
    created_at: DateTime<Utc>,
    last_seen_at: Option<DateTime<Utc>>,
    first_paid_at: Option<DateTime<Utc>>,
    credits_left: i64,
    plan: Option<String>,
    pass_ends_at: Option<DateTime<Utc>>,
    payments: i64,
    paid_idr: i64,
    last_paid_at: Option<DateTime<Utc>>,
    exports: i64,
    last_export_at: Option<DateTime<Utc>>,
    credits_used_30d: i64,
}

impl CandidateRow {
    fn read(self, now: DateTime<Utc>) -> Candidate {
        let since = |at: DateTime<Utc>| (now - at).num_days().max(0);
        let runs = self.pass_ends_at.is_some_and(|at| at > now);
        let tier = match self.plan.as_deref().filter(|_| runs) {
            Some("own_key") => Tier::OwnKey,
            Some("editor") => Tier::Editor,
            Some("pro") => Tier::Pro,
            Some(_) => Tier::Studio,
            None if self.first_paid_at.is_some() => Tier::Credits,
            None => Tier::Free,
        };
        Candidate {
            facts: Facts {
                workspace: self.id,
                tier,
                days_since_seen: since(self.last_seen_at.unwrap_or(self.created_at)),
                days_since_signup: since(self.created_at),
                paid_idr: self.paid_idr,
                payments: self.payments,
                days_since_payment: self.last_paid_at.map(since),
                exports: self.exports,
                days_since_export: self.last_export_at.map(since),
                credits_left: self.credits_left,
                credits_used_30d: self.credits_used_30d,
                days_to_pass_end: self
                    .pass_ends_at
                    .filter(|_| runs)
                    .map(|at| (at - now).num_days()),
                days_since_pass_end: self.pass_ends_at.filter(|_| !runs).map(since),
            },
            name: self.name,
            email: self.email,
            by_email: self.offers_by_email,
            unsubscribe_key: self.unsubscribe_key,
        }
    }
}

/// Every workspace that can get something: active, with an owner, and paying with credits. The
/// invited ones pay nothing, so there is nothing to give. With an id, only that one.
pub async fn candidates(conn: &mut PgConnection, only: Option<Uuid>) -> Result<Vec<Candidate>> {
    let rows: Vec<CandidateRow> = sqlx::query_as(
        r#"
        WITH owners AS (
            SELECT DISTINCT ON (m.organization_id) m.organization_id, u.email, u.offers_by_email,
                   u.unsubscribe_key
            FROM organization_members m JOIN users u ON u.id = m.user_id
            WHERE m.role = 'owner' ORDER BY m.organization_id, m.created_at
        ), seen AS (
            SELECT m.organization_id, MAX(COALESCE(u.last_seen_at, u.last_login_at)) AS at
            FROM organization_members m JOIN users u ON u.id = m.user_id GROUP BY 1
        ), paid AS (
            SELECT organization_id, COUNT(*) AS payments, SUM(amount_idr)::BIGINT AS paid_idr,
                   MAX(paid_at) AS last_paid_at
            FROM payment_orders WHERE status = 'paid' GROUP BY 1
        ), exported AS (
            SELECT organization_id, COUNT(*) AS exports, MAX(created_at) AS last_export_at
            FROM render_artifacts GROUP BY 1
        ), promo AS (
            SELECT organization_id, SUM(remaining)::BIGINT AS credits
            FROM promo_grants WHERE remaining > 0 AND expires_at > NOW() GROUP BY 1
        ), used AS (
            SELECT organization_id, -SUM(balance_change + promo_change)::BIGINT AS credits
            FROM credit_ledger_entries
            WHERE kind IN ('reserve', 'spend', 'refund', 'refund_failure')
              AND created_at > NOW() - INTERVAL '30 days'
            GROUP BY 1
        )
        SELECT o.id, o.name, owners.email, owners.offers_by_email, owners.unsubscribe_key,
               o.created_at, seen.at AS last_seen_at, w.first_paid_at,
               (CASE WHEN w.expires_at <= NOW() THEN 0 ELSE COALESCE(w.balance, 0) END
                   + COALESCE(promo.credits, 0))::BIGINT AS credits_left,
               s.plan, s.ends_at AS pass_ends_at, COALESCE(paid.payments, 0) AS payments,
               COALESCE(paid.paid_idr, 0) AS paid_idr, paid.last_paid_at,
               COALESCE(exported.exports, 0) AS exports, exported.last_export_at,
               GREATEST(COALESCE(used.credits, 0), 0) AS credits_used_30d
        FROM organizations o
        JOIN owners ON owners.organization_id = o.id
        LEFT JOIN seen ON seen.organization_id = o.id
        LEFT JOIN credit_wallets w ON w.organization_id = o.id
        LEFT JOIN studio_passes s ON s.organization_id = o.id
        LEFT JOIN paid ON paid.organization_id = o.id
        LEFT JOIN exported ON exported.organization_id = o.id
        LEFT JOIN promo ON promo.organization_id = o.id
        LEFT JOIN used ON used.organization_id = o.id
        WHERE o.status = 'active' AND o.ai_access = 'credits' AND ($1::UUID IS NULL OR o.id = $1)
        ORDER BY seen.at DESC NULLS LAST, o.id
        "#,
    )
    .bind(only)
    .fetch_all(conn)
    .await
    .map_err(db_err)?;
    let now = Utc::now();
    Ok(rows.into_iter().map(|row| row.read(now)).collect())
}

/// Workspaces that got something in the last days.
pub async fn recently_given(conn: &mut PgConnection, days: i32) -> Result<HashSet<Uuid>> {
    if days == 0 {
        return Ok(HashSet::new());
    }
    let ids: Vec<Uuid> = sqlx::query_scalar(
        r#"
        SELECT DISTINCT organization_id FROM promotion_gifts
        WHERE status <> 'control' AND given_at > NOW() - make_interval(days => $1)
        "#,
    )
    .bind(days)
    .fetch_all(conn)
    .await
    .map_err(db_err)?;
    Ok(ids.into_iter().collect())
}

/// Whether a workspace is in the part that gets nothing. Always the same answer for one promotion.
pub fn is_held_out(promotion: Uuid, workspace: Uuid, percent: i32) -> bool {
    let mut hash = Sha256::new();
    hash.update(promotion.as_bytes());
    hash.update(workspace.as_bytes());
    let digest = hash.finalize();
    i32::from(u16::from_be_bytes([digest[0], digest[1]]) % 100) < percent
}

// ---------------------------------------------------------------------------------------------
// Handing out

#[derive(Debug, Clone, FromRow)]
pub struct Promotion {
    pub id: Uuid,
    pub name: String,
    pub headline: String,
    pub message: String,
    pub reward: Json<Reward>,
    pub audience: Json<Audience>,
    pub delivery: String,
    pub code: Option<String>,
    pub starts_at: DateTime<Utc>,
    pub ends_at: Option<DateTime<Utc>>,
    pub open_days: i32,
    pub max_people: Option<i64>,
    pub quiet_days: i32,
    pub holdout_percent: i32,
    pub notify: bool,
    pub status: String,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub launched_at: Option<DateTime<Utc>>,
    pub delivered_at: Option<DateTime<Utc>>,
}

impl Promotion {
    /// When a gift that is handed out now ends.
    fn gift_ends_at(&self, now: DateTime<Utc>) -> DateTime<Utc> {
        let own = now + Duration::days(i64::from(self.open_days));
        self.ends_at.map_or(own, |end| own.min(end))
    }
}

/// One round: ends what is over, hands out what is due, and reminds people.
pub async fn run(pool: &PgPool, app_url: &str) -> Result<()> {
    end_what_is_over(pool).await?;
    let due: Vec<Promotion> = sqlx::query_as(
        r#"
        SELECT * FROM promotions
        WHERE status = 'running' AND starts_at <= NOW() AND delivery <> 'code'
          AND delivered_at IS NULL
          AND (checked_at IS NULL OR checked_at < NOW() - make_interval(mins => $1))
        ORDER BY checked_at NULLS FIRST
        "#,
    )
    .bind(LOOK_AGAIN_MINUTES)
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    for promotion in due {
        hand_out(pool, app_url, &promotion).await?;
    }
    remind(pool, app_url).await
}

async fn hand_out(pool: &PgPool, app_url: &str, promotion: &Promotion) -> Result<()> {
    let mut conn = pool.acquire().await.map_err(db_err)?;
    let had: Vec<(Uuid, Vec<u8>)> = sqlx::query_as(
        "SELECT organization_id, mailbox_hash FROM promotion_gifts WHERE promotion_id = $1",
    )
    .bind(promotion.id)
    .fetch_all(&mut *conn)
    .await
    .map_err(db_err)?;
    let (mut had, mailboxes): (HashSet<Uuid>, HashSet<Vec<u8>>) = had.into_iter().unzip();
    had.extend(recently_given(&mut conn, promotion.quiet_days).await?);
    let due: Vec<Candidate> = candidates(&mut conn, None)
        .await?
        .into_iter()
        .filter(|c| !had.contains(&c.facts.workspace) && promotion.audience.has(&c.facts))
        .filter(|c| !mailboxes.contains(&hash_token(&mailbox(&c.email))))
        .collect();
    drop(conn);

    let more = due.len() > BATCH;
    let mut full = false;
    for person in due.into_iter().take(BATCH) {
        let mut tx = pool.begin().await.map_err(db_err)?;
        let given = give(&mut tx, app_url, promotion, &person).await?;
        tx.commit().await.map_err(db_err)?;
        if given == Given::Full {
            full = true;
            break;
        }
    }
    // The next batch follows in the next round.
    let finished = promotion.delivery == "once" && (full || !more);
    sqlx::query(
        r#"
        UPDATE promotions SET checked_at = CASE WHEN $2 THEN NULL ELSE NOW() END,
               delivered_at = CASE WHEN $3 THEN NOW() END
        WHERE id = $1
        "#,
    )
    .bind(promotion.id)
    .bind(more && !full)
    .bind(finished)
    .execute(pool)
    .await
    .map_err(db_err)?;
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Given {
    Yes(Uuid),
    /// In the comparison group, or had it already.
    No,
    /// The promotion has reached as many people as it may, or was stopped.
    Full,
}

/// Hands a promotion to one workspace. The row of the promotion is locked, so its limit holds.
async fn give(
    tx: &mut PgConnection,
    app_url: &str,
    promotion: &Promotion,
    person: &Candidate,
) -> Result<Given> {
    let now = Utc::now();
    let open: Option<bool> = sqlx::query_scalar(
        r#"
        SELECT status = 'running' AND (ends_at IS NULL OR ends_at > NOW())
        FROM promotions WHERE id = $1 FOR UPDATE
        "#,
    )
    .bind(promotion.id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let reached: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM promotion_gifts WHERE promotion_id = $1 AND status <> 'control'",
    )
    .bind(promotion.id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    if open != Some(true) || promotion.max_people.is_some_and(|max| reached >= max) {
        return Ok(Given::Full);
    }
    let org = person.facts.workspace;
    let held_out = is_held_out(promotion.id, org, promotion.holdout_percent);
    let id = Uuid::now_v7();
    let ends_at = promotion.gift_ends_at(now);
    let stored = sqlx::query(
        r#"
        INSERT INTO promotion_gifts (id, promotion_id, organization_id, mailbox_hash, status, ends_at)
        VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING
        "#,
    )
    .bind(id)
    .bind(promotion.id)
    .bind(org)
    .bind(hash_token(&mailbox(&person.email)))
    .bind(if held_out { "control" } else { "waiting" })
    .bind(ends_at)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    if held_out || stored.rows_affected() == 0 {
        return Ok(Given::No);
    }
    if promotion.notify && person.by_email {
        let mut paragraphs = vec![describe(&promotion.reward)];
        if !promotion.message.is_empty() {
            paragraphs.insert(0, promotion.message.clone());
        }
        let label = if promotion.reward.is_gift() {
            "Open it by"
        } else {
            "Use it by"
        };
        let message = Message {
            organization_id: Some(org),
            kind: "offer",
            site: app_url,
            header: Header::Welcome,
            to: &person.email,
            subject: promotion.headline.clone(),
            paragraphs,
            details: vec![(label, day(ends_at))],
            button: Some((button(&promotion.reward), format!("{app_url}/billing"))),
            dedupe_key: format!("offer:{id}"),
        };
        email::queue_offer(tx, message, person.unsubscribe_key).await?;
    }
    Ok(Given::Yes(id))
}

fn button(reward: &Reward) -> &'static str {
    if reward.is_gift() {
        "Open your gift"
    } else {
        "See the price"
    }
}

/// The reward in words, for an email.
pub fn describe(reward: &Reward) -> String {
    let when = |every: bool| {
        if every {
            "every purchase"
        } else {
            "your next purchase"
        }
    };
    let only = |items: &[ShopItem]| {
        if items.is_empty() {
            ""
        } else {
            " It counts for the ones marked in the shop."
        }
    };
    match reward {
        Reward::Credits {
            credits,
            valid_days,
        } => format!(
            "{} for you. They are good for {valid_days} days from the moment you open them, and they are used before the ones you bought.",
            credits_text(*credits)
        ),
        Reward::PassDays { plan, days } => {
            format!("{days} days of the {} for you.", plan.name())
        }
        Reward::PackBonus {
            percent,
            valid_days,
            items,
            every_purchase,
        } => format!(
            "{percent}% more credits on top of {} of credits. The extra ones are good for {valid_days} days.{}",
            when(*every_purchase),
            only(items)
        ),
        Reward::Discount {
            percent,
            items,
            every_purchase,
        } => format!(
            "{percent}% off {}. The price in the shop is lower already.{}",
            when(*every_purchase),
            only(items)
        ),
    }
}

/// Unopened gifts end, and so do promotions with nothing left to do.
async fn end_what_is_over(pool: &PgPool) -> Result<()> {
    sqlx::query(
        "UPDATE promotions SET status = 'ended' WHERE status IN ('running', 'paused') AND ends_at <= NOW()",
    )
    .execute(pool)
    .await
    .map_err(db_err)?;
    sqlx::query(
        "UPDATE promotion_gifts SET status = 'expired' WHERE status = 'waiting' AND ends_at <= NOW()",
    )
    .execute(pool)
    .await
    .map_err(db_err)?;
    sqlx::query(
        r#"
        UPDATE promotions p SET status = 'ended'
        WHERE p.status = 'running' AND p.delivered_at IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM promotion_gifts g WHERE g.promotion_id = p.id AND g.status = 'waiting'
        )
        "#,
    )
    .execute(pool)
    .await
    .map_err(db_err)?;
    let due: Vec<Uuid> = sqlx::query_scalar(
        "SELECT DISTINCT organization_id FROM promo_grants WHERE remaining > 0 AND expires_at <= NOW()",
    )
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    for org in due {
        let mut tx = pool.begin().await.map_err(db_err)?;
        let grants = open_grants(&mut tx, org, Grants::Over).await?;
        remove(&mut tx, org, &grants, None).await?;
        tx.commit().await.map_err(db_err)?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Promo credits

struct NewGrant<'a> {
    organization_id: Uuid,
    gift_id: Uuid,
    order_id: Option<Uuid>,
    credits: i64,
    valid_days: i64,
    headline: &'a str,
}

async fn grant(tx: &mut PgConnection, new: NewGrant<'_>) -> Result<()> {
    let key = new.order_id.unwrap_or(new.gift_id);
    let entry = LedgerEntry {
        kind: "promo",
        balance_change: 0,
        promo_change: new.credits,
        reserved_change: 0,
        source: Hold {
            organization_id: new.organization_id,
            item: "promo",
            job_id: None,
            video_id: None,
        },
        note: Some(new.headline),
        actor: None,
        idempotency_key: format!("promo:{key}"),
    };
    if !post(tx, entry).await? {
        return Ok(());
    }
    sqlx::query(
        r#"
        INSERT INTO promo_grants (id, organization_id, gift_id, order_id, credits, remaining, expires_at)
        VALUES ($1, $2, $3, $4, $5, $5, $6)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(new.organization_id)
    .bind(new.gift_id)
    .bind(new.order_id)
    .bind(new.credits)
    .bind(Utc::now() + Duration::days(new.valid_days))
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(())
}

#[derive(Clone, Copy)]
enum Grants {
    /// Ran out of time.
    Over,
    OfOrder(Uuid),
    OfPromotion(Uuid),
    /// The credits of a plan, not the free ones.
    OfPlan,
}

/// The grants of a workspace to end, with the headline of a gift. Locks its wallet first.
async fn open_grants(
    tx: &mut PgConnection,
    org: Uuid,
    which: Grants,
) -> Result<Vec<(Uuid, Option<String>)>> {
    lock_wallet(tx, org).await?;
    let (over, order, promotion) = match which {
        Grants::Over => (true, None, None),
        Grants::OfOrder(id) => (false, Some(id), None),
        Grants::OfPromotion(id) => (false, None, Some(id)),
        Grants::OfPlan => (false, None, None),
    };
    sqlx::query_as(
        r#"
        SELECT g.id, p.headline FROM promo_grants g
        LEFT JOIN promotion_gifts s ON s.id = g.gift_id
        LEFT JOIN promotions p ON p.id = s.promotion_id
        WHERE g.organization_id = $1 AND (
            ($2 AND g.remaining > 0 AND g.expires_at <= NOW())
            OR g.order_id = $3 OR s.promotion_id = $4
            OR ($5 AND g.plan <> 'free' AND g.remaining > 0)
        ) AND g.taken_back_at IS NULL
        "#,
    )
    .bind(org)
    .bind(over)
    .bind(order)
    .bind(promotion)
    .bind(matches!(which, Grants::OfPlan))
    .fetch_all(tx)
    .await
    .map_err(db_err)
}

/// Ends what is left of these grants. With a person behind it they are taken back, and then a job
/// that fails later does not return credits to them.
async fn remove(
    tx: &mut PgConnection,
    org: Uuid,
    grants: &[(Uuid, Option<String>)],
    actor: Option<&str>,
) -> Result<i64> {
    let mut total = 0;
    for (id, headline) in grants {
        let left: i64 = sqlx::query_scalar(
            "SELECT remaining FROM promo_grants WHERE id = $1 AND organization_id = $2 FOR UPDATE",
        )
        .bind(id)
        .bind(org)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
        sqlx::query(
            r#"
            UPDATE promo_grants SET expired = expired + remaining, remaining = 0,
                   taken_back_at = CASE WHEN $2 THEN NOW() END
            WHERE id = $1
            "#,
        )
        .bind(id)
        .bind(actor.is_some())
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        if left == 0 {
            continue;
        }
        total += left;
        let entry = LedgerEntry {
            kind: if headline.is_some() {
                "promo_expiry"
            } else {
                "plan_expiry"
            },
            balance_change: 0,
            promo_change: -left,
            reserved_change: 0,
            source: Hold {
                organization_id: org,
                item: "promo",
                job_id: None,
                video_id: None,
            },
            note: headline.as_deref(),
            actor,
            idempotency_key: format!("promo_expiry:{}", Uuid::now_v7()),
        };
        post(tx, entry).await?;
    }
    Ok(total)
}

/// A refunded purchase takes its promo credits along, as far as they are still there.
pub async fn take_back_order(
    tx: &mut PgConnection,
    org: Uuid,
    order_id: Uuid,
    actor: &str,
) -> Result<i64> {
    let grants = open_grants(tx, org, Grants::OfOrder(order_id)).await?;
    remove(tx, org, &grants, Some(actor)).await
}

/// A plan that an operator ended takes its credits of this month along.
pub async fn take_back_plan(tx: &mut PgConnection, org: Uuid, actor: &str) -> Result<i64> {
    let grants = open_grants(tx, org, Grants::OfPlan).await?;
    remove(tx, org, &grants, Some(actor)).await
}

/// Takes back what nobody used yet of a promotion that was a mistake. Gives the credits it took.
pub async fn take_back_promotion(pool: &PgPool, promotion: Uuid, actor: &str) -> Result<i64> {
    let orgs: Vec<Uuid> = sqlx::query_scalar(
        r#"
        SELECT DISTINCT g.organization_id FROM promo_grants g
        JOIN promotion_gifts s ON s.id = g.gift_id
        WHERE s.promotion_id = $1 AND g.taken_back_at IS NULL
        "#,
    )
    .bind(promotion)
    .fetch_all(pool)
    .await
    .map_err(db_err)?;
    let mut total = 0;
    for org in orgs {
        let mut tx = pool.begin().await.map_err(db_err)?;
        let grants = open_grants(&mut tx, org, Grants::OfPromotion(promotion)).await?;
        total += remove(&mut tx, org, &grants, Some(actor)).await?;
        tx.commit().await.map_err(db_err)?;
    }
    Ok(total)
}

// ---------------------------------------------------------------------------------------------
// The customer's side

/// Something a workspace has and can open or use now.
#[derive(Debug, Clone, FromRow)]
pub struct Gift {
    pub id: Uuid,
    pub headline: String,
    pub message: String,
    pub reward: Json<Reward>,
    pub ends_at: DateTime<Utc>,
}

const LIVE_GIFTS: &str = r#"
    SELECT g.id, p.headline, p.message, p.reward, g.ends_at
    FROM promotion_gifts g JOIN promotions p ON p.id = g.promotion_id
    WHERE g.organization_id = $1 AND g.status = 'waiting' AND g.ends_at > NOW()
      AND p.status = 'running'
"#;

pub async fn live(conn: &mut PgConnection, org: Uuid) -> Result<Vec<Gift>> {
    sqlx::query_as(&format!("{LIVE_GIFTS} ORDER BY g.ends_at"))
        .bind(org)
        .fetch_all(conn)
        .await
        .map_err(db_err)
}

/// The workspaces where a gift waits for this person to open it.
pub async fn gifts_of(pool: &PgPool, user_id: Uuid) -> Result<Vec<Uuid>> {
    sqlx::query_scalar(
        r#"
        SELECT DISTINCT g.organization_id
        FROM organization_members m
        JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
        JOIN promotion_gifts g ON g.organization_id = o.id
        JOIN promotions p ON p.id = g.promotion_id
        WHERE m.user_id = $1 AND m.role IN ('owner', 'admin') AND g.status = 'waiting'
          AND g.ends_at > NOW() AND p.status = 'running'
          AND p.reward->>'kind' IN ('credits', 'pass_days')
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map_err(db_err)
}

/// Opens a gift: its credits or its days are there right away. Opening it twice gives it once.
pub async fn open(tx: &mut PgConnection, org: Uuid, id: Uuid) -> Result<Gift> {
    let gift: Option<Gift> = sqlx::query_as(&format!("{LIVE_GIFTS} AND g.id = $2 FOR UPDATE OF g"))
        .bind(org)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;
    let gift = gift.ok_or_else(|| {
        MotiveboxError::NotFound("this gift was opened already, or it is over".to_string())
    })?;
    match &*gift.reward {
        Reward::Credits {
            credits,
            valid_days,
        } => {
            let new = NewGrant {
                organization_id: org,
                gift_id: id,
                order_id: None,
                credits: *credits,
                valid_days: *valid_days,
                headline: &gift.headline,
            };
            grant(tx, new).await?;
        }
        Reward::PassDays { plan, days } => {
            // The wallet orders this against a payment for a pass.
            lock_wallet(tx, org).await?;
            let current = load_pass(tx, org).await?;
            let pass = Pass::gifted(current, *plan, *days, Utc::now());
            save_pass(tx, org, pass).await?;
            // Bought credits stay valid while a pass runs.
            sqlx::query(
                "UPDATE credit_wallets SET expires_at = GREATEST(expires_at, $2) WHERE organization_id = $1 AND balance > 0",
            )
            .bind(org)
            .bind(pass.ends_at)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        _ => {
            return Err(MotiveboxError::Conflict(
                "this offer counts by itself when you buy something".to_string(),
            ));
        }
    }
    sqlx::query("UPDATE promotion_gifts SET status = 'opened', opened_at = NOW() WHERE id = $1")
        .bind(id)
        .execute(tx)
        .await
        .map_err(db_err)?;
    info!(organization_id = %org, gift_id = %id, "gift opened");
    Ok(gift)
}

/// The way codes are stored and compared.
pub fn clean_code(code: &str) -> String {
    code.chars()
        .filter(|c| !c.is_whitespace())
        .collect::<String>()
        .to_uppercase()
}

/// Enters a code. A gift opens at once, an offer waits for the next purchase.
pub async fn enter_code(
    tx: &mut PgConnection,
    app_url: &str,
    org: Uuid,
    code: &str,
) -> Result<Gift> {
    let refused = |why: &str| MotiveboxError::Conflict(why.to_string());
    let promotion: Option<Promotion> = sqlx::query_as(
        r#"
        SELECT * FROM promotions
        WHERE code = $1 AND status <> 'draft' AND starts_at <= NOW()
        "#,
    )
    .bind(clean_code(code))
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let promotion = promotion.ok_or_else(|| {
        MotiveboxError::NotFound("this code does not exist, check the spelling".to_string())
    })?;
    if promotion.status != "running" || promotion.ends_at.is_some_and(|end| end <= Utc::now()) {
        return Err(refused("this code is over"));
    }
    let person = candidates(tx, Some(org)).await?.into_iter().next();
    let person = person
        .filter(|person| promotion.audience.has(&person.facts))
        .ok_or_else(|| refused("this code is not meant for your workspace"))?;
    let quiet = Promotion {
        // Whoever types a code is looking at the answer already.
        notify: false,
        ..promotion
    };
    let id = match give(tx, app_url, &quiet, &person).await? {
        Given::Yes(id) => id,
        Given::No => return Err(refused("you used this code before")),
        Given::Full => return Err(refused("this code has been used up")),
    };
    if quiet.reward.is_gift() {
        return open(tx, org, id).await;
    }
    Ok(Gift {
        id,
        ends_at: quiet.gift_ends_at(Utc::now()),
        headline: quiet.headline,
        message: quiet.message,
        reward: quiet.reward,
    })
}

/// The best offer for a purchase. Offers do not add up.
pub fn best_deal(
    offers: &[Gift],
    item: ShopItem,
    list_idr: i64,
    list_usd_cents: i64,
    credits: i64,
) -> Option<(&Gift, Deal)> {
    offers
        .iter()
        .filter_map(|gift| {
            let deal = gift.reward.deal(item, list_idr, list_usd_cents, credits)?;
            Some((gift, deal))
        })
        // The first of two equal ones ends sooner.
        .rev()
        .max_by_key(|(_, deal)| deal.worth_idr)
}

/// Refuses to open yet another payment with an offer that is good for one purchase.
pub async fn check_waiting_orders(conn: &mut PgConnection, gift: &Gift) -> Result<()> {
    if gift.reward.is_for_every_purchase() {
        return Ok(());
    }
    let waiting: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM payment_orders WHERE gift_id = $1 AND status = 'pending' AND expires_at > NOW()",
    )
    .bind(gift.id)
    .fetch_one(conn)
    .await
    .map_err(db_err)?;
    if waiting >= MAX_WAITING_ORDERS {
        return Err(MotiveboxError::Conflict(
            "this offer is part of other payments that still wait, finish one of them".to_string(),
        ));
    }
    Ok(())
}

/// Keeps the promise of a paid order, also when the offer has ended since it was opened. Gives the
/// day on which its promo credits end.
pub async fn settle_order(tx: &mut PgConnection, order: &Order) -> Result<Option<DateTime<Utc>>> {
    let Some(gift_id) = order.gift_id else {
        return Ok(None);
    };
    let (reward, headline): (Json<Reward>, String) = sqlx::query_as(
        r#"
        SELECT p.reward, p.headline FROM promotion_gifts g JOIN promotions p ON p.id = g.promotion_id
        WHERE g.id = $1 FOR UPDATE OF g
        "#,
    )
    .bind(gift_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_err)?;
    sqlx::query(
        r#"
        UPDATE promotion_gifts SET used_at = NOW(), status = CASE WHEN $2 THEN status ELSE 'used' END
        WHERE id = $1
        "#,
    )
    .bind(gift_id)
    .bind(reward.is_for_every_purchase())
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let Reward::PackBonus { valid_days, .. } = &*reward else {
        return Ok(None);
    };
    if order.promo_credits == 0 {
        return Ok(None);
    }
    let new = NewGrant {
        organization_id: order.organization_id,
        gift_id,
        order_id: Some(order.id),
        credits: order.promo_credits,
        valid_days: *valid_days,
        headline: &headline,
    };
    grant(tx, new).await?;
    Ok(Some(Utc::now() + Duration::days(*valid_days)))
}

// ---------------------------------------------------------------------------------------------
// Reminders

#[derive(FromRow)]
struct Reminder {
    id: Uuid,
    organization_id: Uuid,
    headline: String,
    reward: Json<Reward>,
    ends_at: DateTime<Utc>,
    email: String,
    unsubscribe_key: Uuid,
}

/// One message before something ends unused. Only for promotions that write to people, and not to
/// someone who got it a moment ago.
async fn remind(pool: &PgPool, app_url: &str) -> Result<()> {
    let mut tx = pool.begin().await.map_err(db_err)?;
    let unopened: Vec<Reminder> = sqlx::query_as(
        r#"
        WITH due AS (
            UPDATE promotion_gifts g SET reminded_at = NOW() FROM promotions p
            WHERE p.id = g.promotion_id AND p.status = 'running' AND p.notify
              AND g.status = 'waiting' AND g.reminded_at IS NULL AND g.ends_at > NOW()
              AND g.ends_at < NOW() + make_interval(days => $1)
              AND g.given_at < NOW() - make_interval(days => $1)
            RETURNING g.id, g.organization_id, p.headline, p.reward, g.ends_at
        )
        SELECT DISTINCT ON (due.id) due.*, u.email, u.unsubscribe_key
        FROM due JOIN organization_members m USING (organization_id) JOIN users u ON u.id = m.user_id
        WHERE m.role = 'owner' AND u.offers_by_email
        ORDER BY due.id, m.created_at
        "#,
    )
    .bind(REMIND_DAYS)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_err)?;
    for due in unopened {
        let message = Message {
            organization_id: Some(due.organization_id),
            kind: "offer",
            site: app_url,
            header: Header::Welcome,
            to: &due.email,
            subject: format!("Until {}: {}", day(due.ends_at), due.headline),
            paragraphs: vec![describe(&due.reward)],
            details: vec![],
            button: Some((button(&due.reward), format!("{app_url}/billing"))),
            dedupe_key: format!("offer_reminder:{}", due.id),
        };
        email::queue_offer(&mut tx, message, due.unsubscribe_key).await?;
    }
    // One message for a workspace, whatever number of gifts end together.
    let ending: Vec<(Uuid, i64, DateTime<Utc>, String, Uuid)> = sqlx::query_as(
        r#"
        WITH due AS (
            UPDATE promo_grants g SET reminded_at = NOW()
            FROM promotion_gifts s JOIN promotions p ON p.id = s.promotion_id
            WHERE s.id = g.gift_id AND p.notify AND g.remaining > 0 AND g.reminded_at IS NULL
              AND g.expires_at BETWEEN NOW() AND NOW() + make_interval(days => $1)
              AND g.created_at < NOW() - make_interval(days => $1)
            RETURNING g.organization_id, g.remaining, g.expires_at
        ), ending AS (
            SELECT organization_id, SUM(remaining)::BIGINT AS credits, MIN(expires_at) AS at
            FROM due GROUP BY 1
        )
        SELECT DISTINCT ON (organization_id) organization_id, credits, at, u.email, u.unsubscribe_key
        FROM ending JOIN organization_members m USING (organization_id) JOIN users u ON u.id = m.user_id
        WHERE m.role = 'owner' AND u.offers_by_email
        ORDER BY organization_id, m.created_at
        "#,
    )
    .bind(REMIND_DAYS)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_err)?;
    for (org, credits, at, to, key) in ending {
        let message = Message {
            organization_id: Some(org),
            kind: "offer",
            site: app_url,
            header: Header::Plain,
            to: &to,
            subject: format!("{} from us end on {}", credits_text(credits), day(at)),
            paragraphs: vec![
                "They are used first, before the ones you bought, so any step in Studio takes them."
                    .to_string(),
            ],
            details: vec![],
            button: Some(("Open Studio", format!("{app_url}/studio"))),
            dedupe_key: format!("promo_ending:{org}:{}", at.timestamp()),
        };
        email::queue_offer(&mut tx, message, key).await?;
    }
    tx.commit().await.map_err(db_err)
}

/// Ends emails with offers for the person behind the key, also the ones that wait to be sent.
/// False for an unknown key.
pub async fn stop_offers(pool: &PgPool, key: Uuid) -> Result<bool> {
    let email: Option<String> = sqlx::query_scalar(
        "UPDATE users SET offers_by_email = FALSE WHERE unsubscribe_key = $1 RETURNING email",
    )
    .bind(key)
    .fetch_optional(pool)
    .await
    .map_err(db_err)?;
    sqlx::query(
        r#"
        DELETE FROM email_outbox
        WHERE to_email = $1 AND status = 'queued' AND unsubscribe_url IS NOT NULL
        "#,
    )
    .bind(&email)
    .execute(pool)
    .await
    .map_err(db_err)?;
    Ok(email.is_some())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn offer(reward: Reward) -> Gift {
        Gift {
            id: Uuid::now_v7(),
            headline: String::new(),
            message: String::new(),
            reward: Json(reward),
            ends_at: Utc::now(),
        }
    }

    #[test]
    fn the_best_offer_counts_and_they_do_not_add_up() {
        let discount = |percent| {
            offer(Reward::Discount {
                percent,
                items: vec![],
                every_purchase: false,
            })
        };
        let bonus = |percent| {
            offer(Reward::PackBonus {
                percent,
                valid_days: 30,
                items: vec![],
                every_purchase: false,
            })
        };
        let gift = offer(Reward::Credits {
            credits: 5_000,
            valid_days: 30,
        });
        let offers = [gift, discount(10), bonus(25), discount(20)];
        let best =
            |item, credits| best_deal(&offers, item, 99_000, 900, credits).map(|(gift, _)| gift.id);
        assert_eq!(best(ShopItem::TopUp, 520), Some(offers[2].id));
        assert_eq!(
            best(ShopItem::EditorPass, 0),
            Some(offers[3].id),
            "a bonus is worth nothing on a pass"
        );
        assert!(best_deal(&offers[..1], ShopItem::TopUp, 99_000, 900, 520).is_none());
    }

    #[test]
    fn about_the_wanted_share_is_held_out_and_stays_the_same() {
        let promotion = Uuid::from_u128(7);
        let out = |percent| {
            (0..2_000)
                .filter(|n| is_held_out(promotion, Uuid::from_u128(*n), percent))
                .count()
        };
        assert_eq!(out(0), 0);
        assert!((300..500).contains(&out(20)), "{}", out(20));
        assert_eq!(out(20), out(20));
    }

    #[test]
    fn codes_are_read_the_way_people_type_them() {
        assert_eq!(clean_code(" lebaran 25 "), "LEBARAN25");
    }
}
