-- Phase 0 production loop: persisted hooks and scene revisions, resumable jobs, co-editor costs.

ALTER TABLE video_versions
    ADD COLUMN hook_options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN scene_dsl_revision INTEGER NOT NULL DEFAULT 0 CHECK (scene_dsl_revision >= 0);

-- Paid provider results are checkpointed here so a retried job never buys the same result twice.
ALTER TABLE jobs
    ADD COLUMN checkpoint_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 'co_editor_patch' was missing, so every Cmd+K cost insert was rejected and lost.
ALTER TABLE usage_cost_events DROP CONSTRAINT usage_cost_events_capability_check;
ALTER TABLE usage_cost_events ADD CONSTRAINT usage_cost_events_capability_check CHECK (
    capability IN (
        'research',
        'text_llm',
        'co_editor_patch',
        'image_gen',
        'image_vision',
        'voice_tts',
        'stt_align',
        'render'
    )
);
