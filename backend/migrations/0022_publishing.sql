-- Getting an episode ready to publish: findings the creator judged, the words and the picture that
-- go with it, and Shorts made from a longer episode.
ALTER TABLE videos ADD COLUMN short_of UUID REFERENCES videos (id) ON DELETE SET NULL;
ALTER TABLE videos ADD COLUMN accepted_findings TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE videos ADD COLUMN publish_kit_json JSONB;
ALTER TABLE videos ADD COLUMN thumbnail_json JSONB;
ALTER TABLE videos ADD COLUMN thumbnail_asset_id UUID REFERENCES assets (id) ON DELETE SET NULL;
CREATE INDEX videos_short_of ON videos (short_of) WHERE short_of IS NOT NULL;

ALTER TABLE assets DROP CONSTRAINT assets_kind_check;
ALTER TABLE assets ADD CONSTRAINT assets_kind_check CHECK (kind IN (
    'character_sheet', 'sprite', 'background', 'illustration', 'narration', 'bgm', 'sfx', 'export',
    'scene_clip', 'thumbnail'
));

ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'transcribe', 'scene_plan', 'translate', 'character_sheet',
    'scene_visuals', 'scene_regen', 'scene_clip', 'custom_scene', 'scene_footage', 'footage',
    'own_clip', 'render', 'youtube_upload', 'topic_ideas', 'publish_kit', 'thumbnail',
    'short_moments', 'short'
));
