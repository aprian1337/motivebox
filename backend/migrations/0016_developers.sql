-- Phase 5: the API for other programs, the news they get, whole episodes in one go, and Labs.

CREATE TABLE api_keys (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    name TEXT NOT NULL,
    -- The start of the key, so people can tell their keys apart.
    prefix TEXT NOT NULL,
    key_hash BYTEA NOT NULL UNIQUE,
    -- The key can do what this person may do, and stops when they leave.
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
);
CREATE INDEX idx_api_keys_organization ON api_keys (organization_id);

CREATE TABLE webhook_endpoints (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    url TEXT NOT NULL,
    -- Encrypted with VAULT_KEY.
    secret_nonce BYTEA NOT NULL,
    secret_ciphertext BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_webhook_endpoints_organization ON webhook_endpoints (organization_id);

CREATE TABLE webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    endpoint_id UUID NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
    event TEXT NOT NULL,
    data_json JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'delivered', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- What the other side answered last.
    answer TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_webhook_deliveries_due ON webhook_deliveries (next_attempt_at) WHERE status = 'waiting';
CREATE INDEX idx_webhook_deliveries_endpoint ON webhook_deliveries (endpoint_id, created_at DESC);

-- An episode made in one go: the steps that are left, one job at a time.
CREATE TABLE production_runs (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    stages TEXT[] NOT NULL,
    job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'failed', 'canceled')),
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX production_runs_one_at_a_time ON production_runs (video_id) WHERE status = 'running';
CREATE INDEX idx_production_runs_video ON production_runs (video_id, created_at DESC);

CREATE TABLE lab_experiments (
    organization_id UUID NOT NULL REFERENCES organizations(id),
    experiment TEXT NOT NULL,
    turned_on_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (organization_id, experiment)
);

-- Written in the same transaction as the news itself, so none is lost and none is made up.
CREATE FUNCTION tell_webhooks() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    outcome TEXT := CASE NEW.status WHEN 'dead_letter' THEN 'failed' ELSE NEW.status END;
BEGIN
    IF TG_TABLE_NAME = 'jobs' THEN
        INSERT INTO webhook_deliveries (organization_id, endpoint_id, event, data_json)
        SELECT NEW.organization_id, e.id, 'job.' || outcome, jsonb_build_object(
            'job_id', NEW.id, 'video_id', NEW.video_id, 'stage', NEW.stage, 'error', NEW.last_error
        )
        FROM webhook_endpoints e WHERE e.organization_id = NEW.organization_id;
    ELSE
        INSERT INTO webhook_deliveries (organization_id, endpoint_id, event, data_json)
        SELECT NEW.organization_id, e.id, 'run.' || outcome, jsonb_build_object(
            'run_id', NEW.id, 'video_id', NEW.video_id, 'error', NEW.error
        )
        FROM webhook_endpoints e WHERE e.organization_id = NEW.organization_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER jobs_tell_webhooks AFTER UPDATE OF status ON jobs
    FOR EACH ROW WHEN (NEW.status IN ('succeeded', 'failed', 'dead_letter', 'canceled') AND OLD.status <> NEW.status)
    EXECUTE FUNCTION tell_webhooks();
CREATE TRIGGER runs_tell_webhooks AFTER UPDATE OF status ON production_runs
    FOR EACH ROW WHEN (NEW.status <> 'running' AND OLD.status <> NEW.status)
    EXECUTE FUNCTION tell_webhooks();

DO $$
DECLARE
    tenant_table TEXT;
BEGIN
    FOREACH tenant_table IN ARRAY ARRAY[
        'api_keys', 'webhook_endpoints', 'webhook_deliveries', 'production_runs', 'lab_experiments'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
        EXECUTE format(
            'CREATE POLICY tenant_rows ON %I TO motivebox_tenant
                USING (organization_id = current_org_id())
                WITH CHECK (organization_id = current_org_id())',
            tenant_table
        );
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO motivebox_tenant', tenant_table);
    END LOOP;
END;
$$;
