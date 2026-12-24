-- Phase 4: what a creator answered to a suggested change of a Project Identity.
CREATE TABLE identity_suggestion_answers (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    suggestion_key TEXT NOT NULL,
    accepted BOOLEAN NOT NULL,
    -- The suggestion and its evidence, as the creator saw them.
    suggestion_json JSONB NOT NULL,
    -- The version that took it over.
    identity_version_id UUID REFERENCES project_identity_versions(id) ON DELETE SET NULL,
    answered_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_suggestion_answers_project
    ON identity_suggestion_answers (organization_id, project_id, created_at DESC);

ALTER TABLE identity_suggestion_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_rows ON identity_suggestion_answers TO motivebox_tenant
    USING (organization_id = current_org_id())
    WITH CHECK (organization_id = current_org_id());
GRANT SELECT, INSERT, DELETE ON identity_suggestion_answers TO motivebox_tenant;
