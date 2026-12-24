-- An episode in another language than its project, made from another episode.
ALTER TABLE videos ADD COLUMN language TEXT;
ALTER TABLE videos ADD COLUMN translated_from UUID REFERENCES videos (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX videos_one_per_language ON videos (translated_from, language);

ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'scene_plan', 'translate', 'character_sheet', 'scene_visuals',
    'scene_regen', 'scene_clip', 'render', 'youtube_upload'
));
