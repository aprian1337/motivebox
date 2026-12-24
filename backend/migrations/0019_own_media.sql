-- Clips and photos the creator uploads. They are `scene_clip` and `background` assets that carry their
-- file name in metadata_json->'own'. A clip has no 'duration_ms' there until it can be played.
ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'transcribe', 'scene_plan', 'translate', 'character_sheet',
    'scene_visuals', 'scene_regen', 'scene_clip', 'scene_footage', 'footage', 'own_clip', 'render',
    'youtube_upload', 'topic_ideas'
));
