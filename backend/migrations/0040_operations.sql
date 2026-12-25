-- What operators need to run the platform: messages about problems, and texts that the content
-- check refused. None of these tables is granted to the tenant role.

-- The Telegram bot that tells operators about problems.
CREATE TABLE telegram_bot (
    only_one BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_one),
    username TEXT NOT NULL,
    -- The token, sealed by the vault.
    nonce BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    -- What the bot has to hear before it knows its chat.
    code TEXT NOT NULL,
    chat_id BIGINT,
    chat_name TEXT,
    updated_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Problems that go on right now. A row leaves when the problem does.
CREATE TABLE operator_alerts (
    problem TEXT PRIMARY KEY,
    message TEXT NOT NULL,
    began_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    told_at TIMESTAMPTZ
);

-- Texts that the content check refused, for a person to look at.
CREATE TABLE refused_texts (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    content_hash BYTEA NOT NULL,
    stage TEXT NOT NULL,
    content TEXT NOT NULL,
    reason TEXT NOT NULL,
    tries INT NOT NULL DEFAULT 1,
    decision TEXT CHECK (decision IN ('allowed', 'refused')),
    decided_by TEXT,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, content_hash)
);
CREATE INDEX idx_refused_texts_open ON refused_texts (created_at DESC) WHERE decision IS NULL;
