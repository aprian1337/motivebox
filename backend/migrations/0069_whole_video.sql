-- How far a run goes, so that Studio knows an episode that was made from a prompt.
ALTER TABLE production_runs ADD COLUMN until TEXT NOT NULL DEFAULT 'scenes'
    CHECK (until IN ('scenes', 'look', 'video', 'export'));

-- The look that was chosen for one episode before it had scenes. NULL when it follows its project.
ALTER TABLE videos ADD COLUMN look_json JSONB;
