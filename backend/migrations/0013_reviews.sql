-- Phase 5: a link that shows an episode to people without an account, and what they say about it.

-- One link per episode. Its address is computed from the id, and deleting the row closes it.
CREATE TABLE review_links (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    video_id UUID NOT NULL UNIQUE REFERENCES videos(id) ON DELETE CASCADE,
    -- Gets an email when notes come in.
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_opened_at TIMESTAMPTZ
);

CREATE TABLE review_notes (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    video_id UUID NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    -- Null for someone who came through the link.
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    author TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note', 'approved')),
    body TEXT NOT NULL DEFAULT '',
    -- The moment of the video it is about.
    at_ms INTEGER CHECK (at_ms >= 0),
    -- The version of the scenes that the person saw.
    scene_revision INTEGER NOT NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (kind = 'approved' OR body <> '')
);
CREATE INDEX idx_review_notes_video ON review_notes (organization_id, video_id, created_at);

DO $$
DECLARE
    tenant_table TEXT;
BEGIN
    FOREACH tenant_table IN ARRAY ARRAY['review_links', 'review_notes'] LOOP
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
