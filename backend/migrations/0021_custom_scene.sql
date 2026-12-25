-- Scenes drawn from scratch. What each job made stays in its result_json, which is where the older
-- versions of a scene come from.
ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'transcribe', 'scene_plan', 'translate', 'character_sheet',
    'scene_visuals', 'scene_regen', 'scene_clip', 'custom_scene', 'scene_footage', 'footage',
    'own_clip', 'render', 'youtube_upload', 'topic_ideas'
));
