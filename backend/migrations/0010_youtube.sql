-- Phase 4: sending finished exports to the project's own YouTube channel.
ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'scene_plan', 'character_sheet', 'scene_visuals', 'scene_regen',
    'render', 'youtube_upload'
));

CREATE TABLE youtube_channels (
    project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    channel_id TEXT NOT NULL,
    title TEXT NOT NULL,
    thumbnail_url TEXT,
    -- The refresh token, sealed by the vault.
    nonce BYTEA NOT NULL,
    ciphertext BYTEA NOT NULL,
    -- Google no longer accepts the token.
    needs_reconnect BOOLEAN NOT NULL DEFAULT FALSE,
    connected_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One trip to Google's consent page and back.
CREATE TABLE youtube_connect_requests (
    state_hash BYTEA PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    -- Where the person started, to bring them back there.
    video_id UUID REFERENCES videos(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    code_verifier TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE youtube_uploads (
    -- The job that made it, so a job never records two.
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    youtube_id TEXT NOT NULL,
    channel_title TEXT NOT NULL,
    title TEXT NOT NULL,
    privacy TEXT NOT NULL CHECK (privacy IN ('private', 'unlisted', 'public')),
    -- When YouTube makes a private video public.
    publish_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_youtube_uploads_video
    ON youtube_uploads (organization_id, video_id, created_at DESC);

DO $$
DECLARE
    tenant_table TEXT;
BEGIN
    FOREACH tenant_table IN ARRAY ARRAY[
        'youtube_channels', 'youtube_connect_requests', 'youtube_uploads'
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
