-- How clever the model for each kind of work is, as chosen for one episode. What is not named here
-- follows the server.
ALTER TABLE videos ADD COLUMN ai_levels JSONB NOT NULL DEFAULT '{}'
    CHECK (jsonb_typeof(ai_levels) = 'object');
