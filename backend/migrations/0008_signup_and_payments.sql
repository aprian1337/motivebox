-- Phase 3: self-serve sign-up, team seats, email, and payments.

ALTER TABLE account_links DROP CONSTRAINT account_links_kind_check;
ALTER TABLE account_links ADD CONSTRAINT account_links_kind_check
    CHECK (kind IN ('invite', 'password_reset', 'admin_setup', 'signup', 'member'));
-- Set for 'member': the workspace to join, and as what.
ALTER TABLE account_links
    ADD COLUMN organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    ADD COLUMN role TEXT CHECK (role IN ('admin', 'editor', 'viewer'));

-- One trial for each mailbox, whatever dots or +tags its owner adds. Kept as a SHA-256.
CREATE TABLE trial_claims (
    mailbox_hash BYTEA PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Written in the same transaction as the event it reports, sent afterwards by the worker.
CREATE TABLE email_outbox (
    id UUID PRIMARY KEY,
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    html TEXT NOT NULL,
    body_text TEXT NOT NULL,
    -- Makes sure that a reminder goes out once.
    dedupe_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
);
CREATE INDEX idx_email_outbox_queue ON email_outbox (run_after) WHERE status = 'queued';

CREATE TABLE payment_orders (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK (kind IN ('pack', 'pass')),
    -- The pack or the pass plan.
    item TEXT NOT NULL,
    term TEXT CHECK (term IN ('month', 'year')),
    amount_idr BIGINT NOT NULL CHECK (amount_idr > 0),
    -- What the pack gives, bonus included, as promised when the order was made.
    credits BIGINT NOT NULL DEFAULT 0 CHECK (credits >= 0),
    method TEXT NOT NULL CHECK (method IN ('qris', 'bca', 'bni', 'bri', 'permata')),
    gateway TEXT NOT NULL DEFAULT 'midtrans',
    gateway_ref TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'expired', 'failed', 'refunded')),
    -- One of these is what the customer pays with.
    qr_image_url TEXT,
    qr_string TEXT,
    va_number TEXT,
    -- Something an operator has to look at, such as a payment that was taken back.
    review_note TEXT,
    refund_note TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_payment_orders_org ON payment_orders (organization_id, created_at DESC);
CREATE INDEX idx_payment_orders_open ON payment_orders (checked_at) WHERE status = 'pending';

CREATE TABLE webhook_events (
    gateway TEXT NOT NULL,
    event_key TEXT NOT NULL,
    order_id UUID,
    payload_json JSONB NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (gateway, event_key)
);

ALTER TABLE payment_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_rows ON payment_orders FOR SELECT TO motivebox_tenant
    USING (organization_id = current_org_id());
GRANT SELECT ON payment_orders TO motivebox_tenant;

-- An archived project can be opened and downloaded but not changed.
ALTER TABLE projects ADD COLUMN archived_at TIMESTAMPTZ;

-- Answers of the safety check that runs before Motivebox's own provider keys are used.
CREATE TABLE moderation_checks (
    content_hash BYTEA PRIMARY KEY,
    allowed BOOLEAN NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
