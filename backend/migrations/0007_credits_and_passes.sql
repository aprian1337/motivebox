-- Phase 3: prepaid credits, Studio Pass and what every job costs its workspace.

-- 'credits' pays per use with prepaid credits, or with its own keys while it has a Studio Pass.
-- 'managed' and 'byok' are for workspaces invited by Motivebox, which pay nothing.
ALTER TABLE organizations DROP CONSTRAINT organizations_ai_access_check;
ALTER TABLE organizations ADD CONSTRAINT organizations_ai_access_check
    CHECK (ai_access IN ('managed', 'byok', 'credits'));
ALTER TABLE account_links DROP CONSTRAINT account_links_ai_access_check;
ALTER TABLE account_links ADD CONSTRAINT account_links_ai_access_check
    CHECK (ai_access IN ('managed', 'byok', 'credits'));

CREATE TABLE credit_wallets (
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    -- What can be spent now. Credits held by running jobs are in `reserved`.
    balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
    reserved BIGINT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
    expires_at TIMESTAMPTZ,
    -- Empty until the first purchase: the workspace is on its trial.
    first_paid_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Every change of a wallet. The sums of both change columns always equal the wallet.
CREATE TABLE credit_ledger_entries (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN (
        'trial', 'purchase', 'reserve', 'capture', 'refund_failure', 'spend', 'refund',
        'adjustment', 'expiry'
    )),
    balance_change BIGINT NOT NULL,
    reserved_change BIGINT NOT NULL DEFAULT 0,
    balance_after BIGINT NOT NULL,
    -- The operation or the pack, e.g. 'script' or 'creator'.
    item TEXT NOT NULL,
    job_id UUID,
    video_id UUID,
    note TEXT,
    actor TEXT,
    idempotency_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, idempotency_key)
);
CREATE INDEX idx_credit_ledger_org ON credit_ledger_entries (organization_id, id DESC);

CREATE FUNCTION credit_ledger_is_append_only() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'credit_ledger_entries is append-only';
END;
$$;
CREATE TRIGGER credit_ledger_append_only
    BEFORE UPDATE OR DELETE ON credit_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION credit_ledger_is_append_only();
CREATE TRIGGER credit_ledger_no_truncate
    BEFORE TRUNCATE ON credit_ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION credit_ledger_is_append_only();

-- Prepaid: a pass runs until `ends_at` and never renews by itself. Whether it is active, in its
-- grace period or over follows from the date.
CREATE TABLE studio_passes (
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    plan TEXT NOT NULL CHECK (plan IN ('editor', 'pro', 'studio')),
    started_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- What a pass holder used of the monthly allowances.
CREATE TABLE pass_usage (
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    month_start TIMESTAMPTZ NOT NULL,
    render_seconds BIGINT NOT NULL DEFAULT 0 CHECK (render_seconds >= 0),
    ai_edits BIGINT NOT NULL DEFAULT 0 CHECK (ai_edits >= 0),
    PRIMARY KEY (organization_id, month_start)
);

ALTER TABLE jobs
    -- Whose provider keys the job runs on. Fixed when it is queued, together with its price.
    ADD COLUMN billing_mode TEXT NOT NULL DEFAULT 'managed'
        CHECK (billing_mode IN ('managed', 'byok', 'local')),
    ADD COLUMN credits BIGINT NOT NULL DEFAULT 0 CHECK (credits >= 0),
    ADD COLUMN pass_seconds BIGINT NOT NULL DEFAULT 0 CHECK (pass_seconds >= 0),
    ADD COLUMN pass_month TIMESTAMPTZ,
    ADD COLUMN charge_state TEXT NOT NULL DEFAULT 'none'
        CHECK (charge_state IN ('none', 'held', 'captured', 'released'));
UPDATE jobs SET billing_mode = 'byok' FROM organizations o
WHERE o.id = jobs.organization_id AND o.ai_access = 'byok';

-- Settles a job in the same statement that finishes it, whichever code path that is. A job that an
-- operator retries after its credits were returned runs at no cost.
CREATE FUNCTION settle_job_charge(job jobs, succeeded BOOLEAN) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
    returned BIGINT := CASE WHEN succeeded THEN 0 ELSE job.credits END;
    new_balance BIGINT;
BEGIN
    IF job.credits > 0 THEN
        UPDATE credit_wallets
        SET reserved = reserved - job.credits, balance = balance + returned, updated_at = NOW()
        WHERE organization_id = job.organization_id
        RETURNING balance INTO new_balance;
        INSERT INTO credit_ledger_entries (
            organization_id, kind, balance_change, reserved_change, balance_after, item, job_id,
            video_id, idempotency_key
        ) VALUES (
            job.organization_id, CASE WHEN succeeded THEN 'capture' ELSE 'refund_failure' END,
            returned, -job.credits, new_balance, job.stage, job.id, job.video_id,
            'job:' || job.id || ':settle'
        );
    END IF;
    IF job.pass_seconds > 0 AND NOT succeeded THEN
        UPDATE pass_usage SET render_seconds = GREATEST(render_seconds - job.pass_seconds, 0)
        WHERE organization_id = job.organization_id AND month_start = job.pass_month;
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION settle_job_charge(jobs, BOOLEAN) FROM PUBLIC;

-- Runs with the owner's rights, because tenants may finish jobs but not touch wallets.
CREATE FUNCTION settle_finished_job() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM settle_job_charge(OLD, FALSE);
        RETURN OLD;
    END IF;
    PERFORM settle_job_charge(NEW, NEW.status = 'succeeded');
    NEW.charge_state := CASE WHEN NEW.status = 'succeeded' THEN 'captured' ELSE 'released' END;
    RETURN NEW;
END;
$$;
CREATE TRIGGER jobs_settle_charge
    BEFORE UPDATE OF status ON jobs FOR EACH ROW
    WHEN (OLD.charge_state = 'held' AND NEW.status IN ('succeeded', 'failed', 'dead_letter', 'canceled'))
    EXECUTE FUNCTION settle_finished_job();
CREATE TRIGGER jobs_release_charge
    BEFORE DELETE ON jobs FOR EACH ROW
    WHEN (OLD.charge_state = 'held')
    EXECUTE FUNCTION settle_finished_job();

-- A tenant can look at its money but only the server's own code can move it.
DO $$
DECLARE
    tenant_table TEXT;
BEGIN
    FOREACH tenant_table IN ARRAY ARRAY[
        'credit_wallets', 'credit_ledger_entries', 'studio_passes', 'pass_usage'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
        EXECUTE format(
            'CREATE POLICY tenant_rows ON %I FOR SELECT TO motivebox_tenant
                USING (organization_id = current_org_id())',
            tenant_table
        );
        EXECUTE format('GRANT SELECT ON %I TO motivebox_tenant', tenant_table);
    END LOOP;
END;
$$;
