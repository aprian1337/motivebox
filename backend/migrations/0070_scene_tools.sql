-- The packages that scenes import, as one script. See docs/ARCHITECTURE.md, "Open scenes".
ALTER TABLE assets DROP CONSTRAINT assets_kind_check;
ALTER TABLE assets ADD CONSTRAINT assets_kind_check CHECK (kind IN (
    'character_sheet', 'sprite', 'background', 'illustration', 'narration', 'bgm', 'sfx', 'export',
    'scene_clip', 'thumbnail', 'scene_tools'
));
