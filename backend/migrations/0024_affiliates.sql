-- People who bring customers earn a share of what those pay.

CREATE TABLE affiliate_links (
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The code a new account came with, until its address is confirmed.
ALTER TABLE account_links ADD COLUMN affiliate_code TEXT;

CREATE TABLE referrals (
    -- The new customer.
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    affiliate_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (organization_id <> affiliate_id)
);
CREATE INDEX idx_referrals_affiliate ON referrals (affiliate_id);

CREATE TABLE affiliate_payouts (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('credits', 'bank')),
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    credits BIGINT NOT NULL DEFAULT 0 CHECK (credits >= 0),
    -- Where the money goes. Only the last four digits stay once it is settled.
    bank TEXT,
    account_number TEXT,
    account_name TEXT,
    status TEXT NOT NULL CHECK (status IN ('requested', 'paid', 'refused')),
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    settled_at TIMESTAMPTZ
);
CREATE INDEX idx_affiliate_payouts_org ON affiliate_payouts (organization_id, created_at DESC);
CREATE INDEX idx_affiliate_payouts_open ON affiliate_payouts (created_at) WHERE status = 'requested';

CREATE TABLE affiliate_commissions (
    id UUID PRIMARY KEY,
    -- Who earned it.
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    order_id UUID NOT NULL UNIQUE REFERENCES payment_orders(id) ON DELETE CASCADE,
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    -- A payment can still be taken back before this.
    available_at TIMESTAMPTZ NOT NULL,
    reversed_at TIMESTAMPTZ,
    payout_id UUID REFERENCES affiliate_payouts(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_affiliate_commissions_org ON affiliate_commissions (organization_id, created_at DESC);

ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_entries_kind_check;
ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_entries_kind_check CHECK (kind IN (
    'trial', 'purchase', 'reserve', 'capture', 'refund_failure', 'spend', 'refund', 'adjustment',
    'expiry', 'affiliate'
));

-- Written by the server alone. An affiliate never sees who the customers are.
ALTER TABLE affiliate_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE affiliate_commissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_rows ON affiliate_links FOR SELECT TO motivebox_tenant
    USING (organization_id = current_org_id());
CREATE POLICY tenant_rows ON affiliate_payouts FOR SELECT TO motivebox_tenant
    USING (organization_id = current_org_id());
CREATE POLICY tenant_rows ON affiliate_commissions FOR SELECT TO motivebox_tenant
    USING (organization_id = current_org_id());
GRANT SELECT ON affiliate_links, affiliate_payouts, affiliate_commissions TO motivebox_tenant;
