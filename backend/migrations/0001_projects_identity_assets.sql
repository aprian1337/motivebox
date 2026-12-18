-- Phase 0 Core Schema: Projects, Immutable Project Identity Versions, and Character Bibles
-- Every table includes organization_id UUID NOT NULL for seamless Phase 2 RLS activation.

CREATE TABLE projects (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    name TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'id',
    default_aspect_ratio TEXT NOT NULL DEFAULT '9:16',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_projects_org ON projects (organization_id, created_at DESC);

CREATE TABLE project_identity_versions (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version_num INTEGER NOT NULL CHECK (version_num >= 1),
    style_bible_json JSONB NOT NULL,
    voice_bible_json JSONB NOT NULL,
    storytelling_bible_json JSONB NOT NULL,
    content_rules_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    locks_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (project_id, version_num)
);

CREATE INDEX idx_identity_versions_org_project
    ON project_identity_versions (organization_id, project_id, version_num DESC);

CREATE TABLE assets (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
    kind TEXT NOT NULL CHECK (
        kind IN (
            'character_sheet',
            'sprite',
            'background',
            'illustration',
            'narration',
            'bgm',
            'sfx',
            'export'
        )
    ),
    storage_key TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    bytes BIGINT NOT NULL CHECK (bytes >= 0),
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assets_org_project ON assets (organization_id, project_id, created_at DESC);
CREATE INDEX idx_assets_sha256 ON assets (organization_id, sha256);

CREATE TABLE characters (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'main',
    traits_json JSONB NOT NULL,
    turnaround_asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
    approved_sprite_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    version_num INTEGER NOT NULL DEFAULT 1 CHECK (version_num >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_characters_org_project ON characters (organization_id, project_id);
