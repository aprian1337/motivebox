-- Who speaks in an episode that tells a story, and how they sound. NULL when one narrator says it all.
ALTER TABLE videos ADD COLUMN cast_json JSONB;
