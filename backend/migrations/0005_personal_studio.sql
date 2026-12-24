-- Phase 1: publishing log, drawings waiting for approval, and the edits creators keep making.

ALTER TABLE videos
    ADD COLUMN published_at TIMESTAMPTZ,
    ADD COLUMN published_url TEXT;

CREATE INDEX idx_videos_org_published
    ON videos (organization_id, published_at DESC)
    WHERE published_at IS NOT NULL;

-- Generated drawings stay here until the creator keeps them.
ALTER TABLE characters
    ADD COLUMN draft_sprite_ids_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- One row per thing a creator changed in an episode: what was generated, and what they made of it.
-- Autosave updates the row, so only the final difference is kept.
CREATE TABLE creative_learning_events (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    field TEXT NOT NULL,
    before_json JSONB NOT NULL,
    after_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (video_id, field)
);

CREATE INDEX idx_creative_learning_org_project
    ON creative_learning_events (organization_id, project_id, updated_at DESC);
