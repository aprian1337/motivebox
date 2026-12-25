-- The accounts and choices that operators enter in the console: AI keys, payments, email, camera
-- footage, models and sign-up. All of a service is sealed by the vault as one text, so that nothing
-- about it can be read or swapped in the database. Not granted to the tenant role.
CREATE TABLE service_settings (
    service TEXT PRIMARY KEY,
    nonce BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
