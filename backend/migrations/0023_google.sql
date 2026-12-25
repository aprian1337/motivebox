-- Signing in with Google, and the OAuth client that operators enter in the console. Neither table
-- is granted to the tenant role.

-- People who only use Google have no password.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE google_accounts (
    -- Google's own id of the account. It stays when the address changes.
    google_id TEXT PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE google_client (
    only_one BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_one),
    client_id TEXT NOT NULL,
    -- The client secret, sealed by the vault.
    nonce BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
