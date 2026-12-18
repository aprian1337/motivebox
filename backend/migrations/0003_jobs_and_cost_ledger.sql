-- Phase 0 Core Schema: PostgreSQL Durable Job Queue and Usage Cost Ledger

CREATE TABLE jobs (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    video_id UUID REFERENCES videos(id) ON DELETE CASCADE,
    stage TEXT NOT NULL CHECK (
        stage IN (
            'research',
            'script',
            'voice',
            'scene_plan',
            'character_sheet',
            'scene_visuals',
            'scene_regen',
            'render'
        )
    ),
    status TEXT NOT NULL DEFAULT 'queued' CHECK (
        status IN (
            'queued',
            'running',
            'succeeded',
            'failed',
            'canceled',
            'dead_letter'
        )
    ),
    priority SMALLINT NOT NULL DEFAULT 0,
    idempotency_key TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    result_json JSONB,
    progress_pct SMALLINT NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
    attempt INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
    run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    lease_until TIMESTAMPTZ,
    cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, idempotency_key)
);

CREATE INDEX idx_jobs_dequeue
    ON jobs (priority DESC, created_at ASC)
    WHERE status = 'queued';

CREATE INDEX idx_jobs_lease_expiry
    ON jobs (lease_until)
    WHERE status = 'running';

CREATE INDEX idx_jobs_org_video
    ON jobs (organization_id, video_id, created_at DESC);

CREATE TABLE usage_cost_events (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    video_id UUID REFERENCES videos(id) ON DELETE SET NULL,
    job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
    capability TEXT NOT NULL CHECK (
        capability IN (
            'research',
            'text_llm',
            'image_gen',
            'image_vision',
            'voice_tts',
            'stt_align',
            'render'
        )
    ),
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    billing_mode TEXT NOT NULL DEFAULT 'local' CHECK (
        billing_mode IN ('personal_dev', 'local', 'managed', 'byok')
    ),
    input_units BIGINT NOT NULL DEFAULT 0 CHECK (input_units >= 0),
    output_units BIGINT NOT NULL DEFAULT 0 CHECK (output_units >= 0),
    actual_usd_cost NUMERIC(12, 6) NOT NULL DEFAULT 0 CHECK (actual_usd_cost >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_usage_cost_events_org_created
    ON usage_cost_events (organization_id, created_at DESC);

CREATE INDEX idx_usage_cost_events_video
    ON usage_cost_events (video_id);
