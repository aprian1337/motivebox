-- Phase 0 Core Schema: Videos, Versioned Production Artifacts, and Render Artifacts

CREATE TABLE videos (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    identity_version_id UUID NOT NULL REFERENCES project_identity_versions(id) ON DELETE RESTRICT,
    title TEXT NOT NULL,
    topic_brief TEXT NOT NULL,
    aspect_ratio TEXT NOT NULL DEFAULT '9:16',
    target_duration_sec INTEGER NOT NULL DEFAULT 60 CHECK (target_duration_sec BETWEEN 10 AND 600),
    current_stage TEXT NOT NULL DEFAULT 'draft' CHECK (
        current_stage IN (
            'draft',
            'research_ready',
            'script_ready',
            'voice_ready',
            'timeline_ready',
            'exported',
            'failed'
        )
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_videos_org_project ON videos (organization_id, project_id, created_at DESC);

CREATE TABLE video_versions (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    version_num INTEGER NOT NULL CHECK (version_num >= 1),
    research_json JSONB,
    script_text TEXT,
    voice_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    word_timestamps_json JSONB,
    scene_dsl_json JSONB,
    scene_dsl_schema_version TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (video_id, version_num)
);

CREATE INDEX idx_video_versions_org_video ON video_versions (organization_id, video_id, version_num DESC);

CREATE TABLE render_artifacts (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    video_version_id UUID NOT NULL REFERENCES video_versions(id) ON DELETE RESTRICT,
    asset_id UUID NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
    resolution TEXT NOT NULL,
    duration_ms INTEGER NOT NULL CHECK (duration_ms > 0),
    render_duration_ms INTEGER NOT NULL CHECK (render_duration_ms >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_render_artifacts_org_video ON render_artifacts (organization_id, video_id, created_at DESC);
