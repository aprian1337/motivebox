-- YouTube lets us keep what it says about a channel for 30 days, unless we ask again.
ALTER TABLE youtube_channels
    -- When YouTube last told us the name and picture.
    ADD COLUMN checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- When we last asked, whatever came of it.
    ADD COLUMN tried_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
UPDATE youtube_channels SET checked_at = created_at, tried_at = created_at;
CREATE INDEX idx_youtube_channels_checked ON youtube_channels (checked_at);

-- An upload points at its channel instead of keeping a copy of the name.
ALTER TABLE youtube_uploads ADD COLUMN channel_id TEXT;
UPDATE youtube_uploads u SET channel_id = c.channel_id
FROM videos v JOIN youtube_channels c ON c.project_id = v.project_id
WHERE v.id = u.video_id AND c.title = u.channel_title;
ALTER TABLE youtube_uploads DROP COLUMN channel_title;
