-- Topics a project could make next, with the evidence they came from.

-- What the channel is about, in the creator's own words.
ALTER TABLE projects ADD COLUMN about TEXT NOT NULL DEFAULT '';

ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'transcribe', 'scene_plan', 'translate', 'character_sheet',
    'scene_visuals', 'scene_regen', 'scene_clip', 'render', 'youtube_upload', 'topic_ideas'
));

CREATE TABLE topic_ideas (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    -- The search it came from.
    job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'kept', 'dismissed')),
    -- The episode made from it.
    video_id UUID REFERENCES videos(id) ON DELETE SET NULL,
    potential SMALLINT NOT NULL,
    idea_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_topic_ideas_project
    ON topic_ideas (organization_id, project_id, created_at DESC, potential DESC);
CREATE INDEX idx_jobs_topic_ideas
    ON jobs (organization_id, (payload_json->>'project_id'), created_at DESC)
    WHERE stage = 'topic_ideas';

ALTER TABLE topic_ideas ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_rows ON topic_ideas TO motivebox_tenant
    USING (organization_id = current_org_id())
    WITH CHECK (organization_id = current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON topic_ideas TO motivebox_tenant;
