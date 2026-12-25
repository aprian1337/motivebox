-- Gifts and promotions that operators give to a part of the customers, and promo credits, which are
-- kept apart from bought ones: they always end, they are used first, and they never count as paid.

-- When somebody was here last. Sessions are deleted when people sign out, so they cannot tell.
ALTER TABLE users
    ADD COLUMN last_seen_at TIMESTAMPTZ,
    ADD COLUMN offers_by_email BOOLEAN NOT NULL DEFAULT TRUE,
    -- In the link at the foot of an offer, which has to work without signing in.
    ADD COLUMN unsubscribe_key UUID NOT NULL DEFAULT gen_random_uuid();
UPDATE users u SET last_seen_at = GREATEST(
    u.last_login_at, (SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id)
);
CREATE UNIQUE INDEX idx_users_unsubscribe_key ON users (unsubscribe_key);
ALTER TABLE email_outbox ADD COLUMN unsubscribe_url TEXT;

CREATE TABLE promotions (
    id UUID PRIMARY KEY,
    -- For operators only.
    name TEXT NOT NULL,
    -- What customers read.
    headline TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    reward JSONB NOT NULL,
    audience JSONB NOT NULL,
    -- 'once' goes out at the start, 'ongoing' also to whoever joins the audience later, and 'code'
    -- waits for people to enter it.
    delivery TEXT NOT NULL CHECK (delivery IN ('once', 'ongoing', 'code')),
    code TEXT UNIQUE CHECK (code = UPPER(code)),
    starts_at TIMESTAMPTZ NOT NULL,
    -- After this nothing can be opened or used any more.
    ends_at TIMESTAMPTZ,
    -- How long each customer has to open or use it.
    open_days INTEGER NOT NULL CHECK (open_days > 0),
    max_people BIGINT CHECK (max_people > 0),
    -- Leaves out whoever got something in this many days.
    quiet_days INTEGER NOT NULL DEFAULT 0 CHECK (quiet_days >= 0),
    -- Share of the audience that gets nothing, to compare with.
    holdout_percent INTEGER NOT NULL DEFAULT 0 CHECK (holdout_percent BETWEEN 0 AND 50),
    notify BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'running', 'paused', 'ended')),
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    launched_at TIMESTAMPTZ,
    -- When the audience was looked through last.
    checked_at TIMESTAMPTZ,
    -- Set when a promotion that goes out once has reached everybody.
    delivered_at TIMESTAMPTZ,
    CHECK ((delivery = 'code') = (code IS NOT NULL)),
    CHECK (ends_at > starts_at)
);

-- One customer's share of a promotion.
CREATE TABLE promotion_gifts (
    id UUID PRIMARY KEY,
    promotion_id UUID NOT NULL REFERENCES promotions(id),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    -- Of the owner, so that ten accounts of one person get it once.
    mailbox_hash BYTEA NOT NULL,
    -- 'waiting' to be opened or used, 'opened', 'used' up in a purchase, 'expired', or 'control'
    -- for the ones that got nothing and do not know.
    status TEXT NOT NULL CHECK (status IN ('waiting', 'opened', 'used', 'expired', 'control')),
    given_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at TIMESTAMPTZ NOT NULL,
    opened_at TIMESTAMPTZ,
    used_at TIMESTAMPTZ,
    reminded_at TIMESTAMPTZ,
    UNIQUE (promotion_id, organization_id),
    UNIQUE (promotion_id, mailbox_hash)
);
CREATE INDEX idx_promotion_gifts_org ON promotion_gifts (organization_id, given_at DESC);
CREATE INDEX idx_promotion_gifts_waiting ON promotion_gifts (ends_at) WHERE status = 'waiting';

ALTER TABLE payment_orders
    ADD COLUMN gift_id UUID REFERENCES promotion_gifts(id) ON DELETE SET NULL,
    -- The price before a discount.
    ADD COLUMN list_idr BIGINT CHECK (list_idr >= amount_idr),
    -- Promo credits that come on top, as promised when the order was made.
    ADD COLUMN promo_credits BIGINT NOT NULL DEFAULT 0 CHECK (promo_credits >= 0);
CREATE INDEX idx_payment_orders_gift ON payment_orders (gift_id) WHERE gift_id IS NOT NULL;

-- Promo credits with an end of their own. credits = remaining + expired + what was used or is held.
CREATE TABLE promo_grants (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    gift_id UUID NOT NULL REFERENCES promotion_gifts(id) ON DELETE CASCADE,
    -- Set when they came with a purchase.
    order_id UUID REFERENCES payment_orders(id) ON DELETE SET NULL,
    credits BIGINT NOT NULL CHECK (credits > 0),
    remaining BIGINT NOT NULL CHECK (remaining >= 0),
    -- Ran out of time, or were taken back.
    expired BIGINT NOT NULL DEFAULT 0 CHECK (expired >= 0),
    expires_at TIMESTAMPTZ NOT NULL,
    taken_back_at TIMESTAMPTZ,
    reminded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (remaining + expired <= credits)
);
CREATE INDEX idx_promo_grants_open ON promo_grants (organization_id, expires_at) WHERE remaining > 0;
CREATE INDEX idx_promo_grants_gift ON promo_grants (gift_id);

-- Which grants paid for a job or a call, so that they get back what failed.
CREATE TABLE promo_uses (
    -- The job, or a number of its own for a call that answers at once.
    use_key UUID NOT NULL,
    grant_id UUID NOT NULL REFERENCES promo_grants(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    credits BIGINT NOT NULL CHECK (credits > 0),
    returned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (use_key, grant_id)
);

-- `balance` stays what was bought. `reserved` holds both kinds.
ALTER TABLE credit_wallets ADD COLUMN promo BIGINT NOT NULL DEFAULT 0 CHECK (promo >= 0);
ALTER TABLE credit_ledger_entries
    ADD COLUMN promo_change BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN promo_after BIGINT NOT NULL DEFAULT 0;
ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_entries_kind_check;
ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_entries_kind_check CHECK (kind IN (
    'trial', 'purchase', 'reserve', 'capture', 'refund_failure', 'spend', 'refund', 'adjustment',
    'expiry', 'affiliate', 'promo', 'promo_expiry'
));
ALTER TABLE jobs ADD COLUMN promo_credits BIGINT NOT NULL DEFAULT 0
    CHECK (promo_credits >= 0 AND promo_credits <= credits);

-- Gives promo credits back to the grants they came from, and says how many. Work that failed must
-- not cost somebody their gift, so what ran out meanwhile gets another day. The caller holds the
-- lock of the wallet.
CREATE FUNCTION return_promo_credits(key UUID) RETURNS BIGINT LANGUAGE sql AS $$
    WITH back AS (
        UPDATE promo_uses SET returned = TRUE WHERE use_key = key AND NOT returned
        RETURNING grant_id, credits
    ), kept AS (
        UPDATE promo_grants g
        SET remaining = g.remaining + CASE WHEN g.taken_back_at IS NULL THEN back.credits ELSE 0 END,
            expired = g.expired + CASE WHEN g.taken_back_at IS NULL THEN 0 ELSE back.credits END,
            expires_at = GREATEST(g.expires_at, NOW() + INTERVAL '1 day')
        FROM back WHERE g.id = back.grant_id
        RETURNING CASE WHEN g.taken_back_at IS NULL THEN back.credits ELSE 0 END AS credits
    )
    SELECT COALESCE(SUM(credits), 0)::BIGINT FROM kept
$$;
REVOKE EXECUTE ON FUNCTION return_promo_credits(UUID) FROM PUBLIC;

CREATE OR REPLACE FUNCTION settle_job_charge(job jobs, succeeded BOOLEAN) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
    bought BIGINT := CASE WHEN succeeded THEN 0 ELSE job.credits - job.promo_credits END;
    promo_back BIGINT := 0;
    wallet credit_wallets;
BEGIN
    IF job.credits > 0 THEN
        PERFORM 1 FROM credit_wallets WHERE organization_id = job.organization_id FOR UPDATE;
        IF job.promo_credits > 0 AND NOT succeeded THEN
            promo_back := return_promo_credits(job.id);
        END IF;
        UPDATE credit_wallets
        SET reserved = reserved - job.credits, balance = balance + bought,
            promo = promo + promo_back, updated_at = NOW()
        WHERE organization_id = job.organization_id
        RETURNING * INTO wallet;
        INSERT INTO credit_ledger_entries (
            organization_id, kind, balance_change, reserved_change, balance_after, promo_change,
            promo_after, item, job_id, video_id, idempotency_key
        ) VALUES (
            job.organization_id, CASE WHEN succeeded THEN 'capture' ELSE 'refund_failure' END,
            bought, -job.credits, wallet.balance, promo_back, wallet.promo, job.stage, job.id,
            job.video_id, 'job:' || job.id || ':settle'
        );
    END IF;
    IF job.pass_seconds > 0 AND NOT succeeded THEN
        UPDATE pass_usage SET render_seconds = GREATEST(render_seconds - job.pass_seconds, 0)
        WHERE organization_id = job.organization_id AND month_start = job.pass_month;
    END IF;
END;
$$;

-- Written by the server alone. Customers see their promo credits; gifts only through the server,
-- because the ones that got nothing on purpose must not find out that way.
ALTER TABLE promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE promotion_gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE promo_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE promo_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_rows ON promo_grants FOR SELECT TO motivebox_tenant
    USING (organization_id = current_org_id());
GRANT SELECT ON promo_grants TO motivebox_tenant;
