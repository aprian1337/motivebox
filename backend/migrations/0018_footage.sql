-- Camera footage from free stock libraries. The clips are ordinary `scene_clip` assets that carry
-- their origin and licence in metadata_json->'footage'.
ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'transcribe', 'scene_plan', 'translate', 'character_sheet',
    'scene_visuals', 'scene_regen', 'scene_clip', 'scene_footage', 'footage', 'render',
    'youtube_upload', 'topic_ideas'
));
