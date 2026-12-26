-- Lays the sounds of a whole episode.
ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'scene_voice', 'transcribe', 'scene_plan', 'translate',
    'character_sheet', 'scene_visuals', 'scene_regen', 'scene_clip', 'custom_scene', 'film',
    'soundtrack', 'scene_footage', 'footage', 'own_clip', 'render', 'youtube_upload',
    'topic_ideas', 'publish_kit', 'thumbnail', 'short_moments', 'short'
));
