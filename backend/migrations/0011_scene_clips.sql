-- Short video clips behind a scene, made by a video model.
ALTER TABLE jobs DROP CONSTRAINT jobs_stage_check;
ALTER TABLE jobs ADD CONSTRAINT jobs_stage_check CHECK (stage IN (
    'research', 'script', 'voice', 'scene_plan', 'character_sheet', 'scene_visuals', 'scene_regen',
    'scene_clip', 'render', 'youtube_upload'
));

ALTER TABLE assets DROP CONSTRAINT assets_kind_check;
ALTER TABLE assets ADD CONSTRAINT assets_kind_check CHECK (kind IN (
    'character_sheet', 'sprite', 'background', 'illustration', 'narration', 'bgm', 'sfx', 'export',
    'scene_clip'
));

ALTER TABLE usage_cost_events DROP CONSTRAINT usage_cost_events_capability_check;
ALTER TABLE usage_cost_events ADD CONSTRAINT usage_cost_events_capability_check CHECK (capability IN (
    'research', 'text_llm', 'co_editor_patch', 'image_gen', 'image_vision', 'voice_tts', 'stt_align',
    'render', 'video_gen'
));
