//! Who brought a customer, what that earns, and how it is paid out.

use chrono::{Duration, Months, Utc};
use motivebox_core::commerce::{
    AFFILIATE_HOLD_DAYS, AFFILIATE_IDR_PER_CREDIT, AFFILIATE_MIN_BANK_IDR, AFFILIATE_MONTHS,
    CREDIT_VALIDITY_MONTHS, commission_idr,
};
use motivebox_core::error::{MotiveboxError, Result};
use sqlx::PgConnection;
use tracing::error;
use uuid::Uuid;

use crate::billing::{Hold, LedgerEntry, post};

fn db_err(err: sqlx::Error) -> MotiveboxError {
    error!(error = %err, "affiliate query failed");
    MotiveboxError::Internal("internal database error".to_string())
}

/// The code in the link of a workspace, made the first time it is asked for.
pub async fn code_of(conn: &mut PgConnection, org: Uuid) -> Result<String> {
    let fresh = Uuid::new_v4().simple().to_string()[..10].to_string();
    sqlx::query_scalar(
        r#"
        INSERT INTO affiliate_links (organization_id, code) VALUES ($1, $2)
        ON CONFLICT (organization_id) DO UPDATE SET organization_id = EXCLUDED.organization_id
        RETURNING code
        "#,
    )
    .bind(org)
    .bind(fresh)
    .fetch_one(conn)
    .await
    .map_err(db_err)
}

/// Drops what no link of ours can hold.
pub fn clean(code: Option<String>) -> Option<String> {
    code.filter(|code| code.len() <= 32 && code.bytes().all(|b| b.is_ascii_alphanumeric()))
}

/// Remembers who brought a new workspace. An unknown code counts for nobody.
pub async fn refer(conn: &mut PgConnection, customer: Uuid, code: &str) -> Result<()> {
    sqlx::query(
        r#"
        INSERT INTO referrals (organization_id, affiliate_id)
        SELECT $1, organization_id FROM affiliate_links WHERE code = $2 AND organization_id <> $1
        ON CONFLICT DO NOTHING
        "#,
    )
    .bind(customer)
    .bind(code)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// Gives the affiliate a share of a payment, in the transaction that settles it.
pub async fn earn(
    conn: &mut PgConnection,
    customer: Uuid,
    order_id: Uuid,
    paid_idr: i64,
) -> Result<()> {
    let now = Utc::now();
    sqlx::query(
        r#"
        INSERT INTO affiliate_commissions (id, organization_id, order_id, amount_idr, available_at)
        SELECT $1, affiliate_id, $2, $3, $4 FROM referrals
        WHERE organization_id = $5 AND created_at > $6
        ON CONFLICT (order_id) DO NOTHING
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(order_id)
    .bind(commission_idr(paid_idr))
    .bind(now + Duration::days(AFFILIATE_HOLD_DAYS))
    .bind(customer)
    .bind(now - Months::new(AFFILIATE_MONTHS))
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// A refunded payment earns nothing. What was paid out already stays paid.
pub async fn take_back(conn: &mut PgConnection, order_id: Uuid) -> Result<()> {
    sqlx::query(
        "UPDATE affiliate_commissions SET reversed_at = NOW() WHERE order_id = $1 AND payout_id IS NULL",
    )
    .bind(order_id)
    .execute(conn)
    .await
    .map_err(db_err)?;
    Ok(())
}

pub struct BankAccount {
    pub bank: String,
    pub account_number: String,
    pub account_name: String,
}

/// Pays out everything that is free to take: at once as credits, or as a request for an operator.
pub async fn pay_out(tx: &mut PgConnection, org: Uuid, to: Option<BankAccount>) -> Result<Uuid> {
    // Two requests at once take turns.
    sqlx::query("SELECT 1 FROM affiliate_links WHERE organization_id = $1 FOR UPDATE")
        .bind(org)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    let free: Vec<(Uuid, i64)> = sqlx::query_as(
        r#"
        SELECT id, amount_idr FROM affiliate_commissions
        WHERE organization_id = $1 AND payout_id IS NULL AND reversed_at IS NULL
          AND available_at <= NOW()
        FOR UPDATE
        "#,
    )
    .bind(org)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_err)?;
    let amount: i64 = free.iter().map(|(_, amount)| amount).sum();
    let credits = match to {
        Some(_) => 0,
        None => amount / AFFILIATE_IDR_PER_CREDIT,
    };
    if to.is_some() && amount < AFFILIATE_MIN_BANK_IDR {
        return Err(MotiveboxError::Conflict(
            "a bank transfer starts at Rp 100,000".to_string(),
        ));
    }
    if to.is_none() && credits == 0 {
        return Err(MotiveboxError::Conflict(
            "there is nothing to pay out yet".to_string(),
        ));
    }

    let id = Uuid::now_v7();
    let (kind, status) = match to {
        Some(_) => ("bank", "requested"),
        None => ("credits", "paid"),
    };
    let to = to.map(|to| (to.bank, to.account_number, to.account_name));
    let (bank, account_number, account_name) = match to {
        Some((bank, number, name)) => (Some(bank), Some(number), Some(name)),
        None => (None, None, None),
    };
    sqlx::query(
        r#"
        INSERT INTO affiliate_payouts (
            id, organization_id, kind, amount_idr, credits, bank, account_number, account_name,
            status, settled_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9 = 'paid' THEN NOW() END)
        "#,
    )
    .bind(id)
    .bind(org)
    .bind(kind)
    .bind(amount)
    .bind(credits)
    .bind(bank)
    .bind(account_number)
    .bind(account_name)
    .bind(status)
    .execute(&mut *tx)
    .await
    .map_err(db_err)?;
    let ids: Vec<Uuid> = free.into_iter().map(|(id, _)| id).collect();
    sqlx::query("UPDATE affiliate_commissions SET payout_id = $1 WHERE id = ANY($2)")
        .bind(id)
        .bind(ids)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
    if credits > 0 {
        give_credits(tx, org, id, credits).await?;
    }
    Ok(id)
}

async fn give_credits(
    tx: &mut PgConnection,
    org: Uuid,
    payout_id: Uuid,
    credits: i64,
) -> Result<()> {
    let entry = LedgerEntry {
        kind: "affiliate",
        balance_change: credits,
        promo_change: 0,
        reserved_change: 0,
        source: Hold {
            organization_id: org,
            item: "affiliate",
            job_id: None,
            video_id: None,
        },
        note: None,
        actor: None,
        idempotency_key: format!("affiliate:{payout_id}"),
    };
    post(tx, entry).await?;
    // Earned credits are worth as much as bought ones.
    sqlx::query(
        r#"
        UPDATE credit_wallets
        SET expires_at = GREATEST(expires_at, $2), first_paid_at = COALESCE(first_paid_at, NOW())
        WHERE organization_id = $1
        "#,
    )
    .bind(org)
    .bind(Utc::now() + Months::new(CREDIT_VALIDITY_MONTHS as u32))
    .execute(tx)
    .await
    .map_err(db_err)?;
    Ok(())
}

/// Closes a requested transfer. A refused one gives the earnings back to the affiliate.
pub async fn settle(tx: &mut PgConnection, id: Uuid, paid: bool, note: &str) -> Result<Uuid> {
    let org: Option<Uuid> = sqlx::query_scalar(
        r#"
        UPDATE affiliate_payouts
        SET status = CASE WHEN $2 THEN 'paid' ELSE 'refused' END, note = $3, settled_at = NOW(),
            account_number = RIGHT(account_number, 4)
        WHERE id = $1 AND status = 'requested'
        RETURNING organization_id
        "#,
    )
    .bind(id)
    .bind(paid)
    .bind(note)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_err)?;
    let org =
        org.ok_or_else(|| MotiveboxError::Conflict("this payout is closed already".to_string()))?;
    if !paid {
        sqlx::query("UPDATE affiliate_commissions SET payout_id = NULL WHERE payout_id = $1")
            .bind(id)
            .execute(tx)
            .await
            .map_err(db_err)?;
    }
    Ok(org)
}
