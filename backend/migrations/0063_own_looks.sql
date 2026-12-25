-- Looks that a workspace made for itself, to start episodes and projects with.
CREATE TABLE own_looks (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
    style_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX own_looks_by_org ON own_looks (organization_id, created_at DESC);

ALTER TABLE own_looks ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_rows ON own_looks TO motivebox_tenant
    USING (organization_id = current_org_id())
    WITH CHECK (organization_id = current_org_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON own_looks TO motivebox_tenant;
