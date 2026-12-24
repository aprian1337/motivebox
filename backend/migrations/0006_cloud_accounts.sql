-- Phase 2: accounts, tenant isolation, the provider key vault and the operations console.

CREATE TABLE organizations (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    suspended_reason TEXT,
    -- 'managed' runs on Motivebox's provider keys, 'byok' only on the organization's own.
    ai_access TEXT NOT NULL DEFAULT 'byok' CHECK (ai_access IN ('managed', 'byok')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The single workspace of local mode. It also owns the bundled music and host drawings.
INSERT INTO organizations (id, name, ai_access)
VALUES ('00000000-0000-0000-0000-000000000001', 'Local workspace', 'managed');

CREATE TABLE users (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL CHECK (email = LOWER(email)),
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX idx_users_email ON users (email);

CREATE TABLE organization_members (
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX idx_organization_members_user ON organization_members (user_id);

-- Session and link tokens are stored only as SHA-256, so a leaked table signs nobody in.
CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions (user_id);

CREATE TABLE platform_admins (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE CHECK (email = LOWER(email)),
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('super_admin', 'ops', 'finance', 'support')),
    password_hash TEXT,
    totp_secret BYTEA,
    totp_confirmed_at TIMESTAMPTZ,
    -- The last accepted time step, so a code works once.
    totp_last_step BIGINT NOT NULL DEFAULT 0,
    disabled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_sessions (
    token_hash BYTEA PRIMARY KEY,
    admin_id UUID NOT NULL REFERENCES platform_admins(id) ON DELETE CASCADE,
    mfa_passed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- One-time links: an invitation, a password reset, or the first sign-in of an admin.
CREATE TABLE account_links (
    token_hash BYTEA PRIMARY KEY,
    id UUID NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('invite', 'password_reset', 'admin_setup')),
    email TEXT NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    admin_id UUID REFERENCES platform_admins(id) ON DELETE CASCADE,
    ai_access TEXT NOT NULL DEFAULT 'byok' CHECK (ai_access IN ('managed', 'byok')),
    note TEXT,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ
);

CREATE TABLE auth_attempts (
    subject TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_auth_attempts_subject ON auth_attempts (subject, created_at DESC);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    organization_id UUID,
    target TEXT,
    detail_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_org ON audit_logs (organization_id, created_at DESC);

CREATE FUNCTION audit_logs_are_append_only() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;
CREATE TRIGGER audit_logs_append_only
    BEFORE UPDATE OR DELETE ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION audit_logs_are_append_only();
CREATE TRIGGER audit_logs_no_truncate
    BEFORE TRUNCATE ON audit_logs
    FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_are_append_only();

CREATE TABLE org_provider_credentials (
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('openrouter', 'elevenlabs')),
    -- AES-256-GCM, with the organization and provider as associated data.
    nonce BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    last_four TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (organization_id, provider)
);

-- Files every workspace may use but none may change.
ALTER TABLE assets ADD COLUMN bundled BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE assets SET bundled = TRUE WHERE storage_key LIKE '%/bundled/%';

-- Row-level security. Requests and jobs of a tenant run as this role, which is not the owner of
-- the tables, so the policies hold even for a query that forgets its organization filter.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'motivebox_tenant') THEN
        CREATE ROLE motivebox_tenant NOLOGIN;
    END IF;
    -- Another database on the same server may have made the role already.
    IF NOT pg_has_role(current_user, 'motivebox_tenant', 'SET') THEN
        EXECUTE format('GRANT motivebox_tenant TO %I', current_user);
    END IF;
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO motivebox_tenant', current_schema());
END;
$$;

CREATE FUNCTION current_org_id() RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.current_org_id', TRUE), '')::UUID
$$;

DO $$
DECLARE
    tenant_table TEXT;
BEGIN
    FOREACH tenant_table IN ARRAY ARRAY[
        'projects', 'project_identity_versions', 'characters', 'assets', 'videos', 'video_versions',
        'render_artifacts', 'jobs', 'usage_cost_events', 'creative_learning_events',
        'org_provider_credentials'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
        EXECUTE format(
            'CREATE POLICY tenant_rows ON %I TO motivebox_tenant
                USING (organization_id = current_org_id())
                WITH CHECK (organization_id = current_org_id())',
            tenant_table
        );
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO motivebox_tenant', tenant_table);
        IF tenant_table <> 'org_provider_credentials' THEN
            EXECUTE format(
                'ALTER TABLE %I ADD FOREIGN KEY (organization_id) REFERENCES organizations(id)',
                tenant_table
            );
        END IF;
    END LOOP;
END;
$$;

CREATE POLICY bundled_rows ON assets FOR SELECT TO motivebox_tenant USING (bundled);

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_organization ON organizations TO motivebox_tenant
    USING (id = current_org_id()) WITH CHECK (id = current_org_id());
GRANT SELECT, UPDATE (name, updated_at) ON organizations TO motivebox_tenant;
