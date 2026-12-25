# MOTIVEBOX STUDIO — Phase 0 Technical Validation Specification

**Version:** 3.0  
**Duration:** 3 Weeks (Solo Founder Sprint)  
**Primary Objective:** Prove end-to-end animated storytelling video quality, character consistency, Bahasa Indonesia audio-caption sync, human-in-the-loop editing, crash recovery, and verified Rupiah COGS locally **before building any multi-tenant SaaS, billing, or Admin infrastructure.**  
**Hard Exit Gate:** Produce and publish **≥ 3 complete, studio-grade 60-second animated storytelling videos** on real channels passing all 8 measurable acceptance criteria in Section 8.

---

## 1. Strict Phase 0 Scope Boundary

### Included in Phase 0 (Build This)
- Local 4-container Docker Compose environment (`postgres`, `motivebox-server`, `motivebox-renderer`, `studio`).
- 2-crate Rust workspace (`motivebox-core`, `motivebox-server`) + optional `motivebox-dev-providers` (`dev-cli-providers` feature).
- Automated contract generation (`openapi.yaml` + `scene-document.v1.schema.json` -> TypeScript types + AJV validator).
- 9-table PostgreSQL 18 schema (cloud-ready with `organization_id` on every table).
- `object_store` 0.14.2 (`LocalFileSystem` backing `/data/media`) with signed streaming routes.
- PostgreSQL `FOR UPDATE SKIP LOCKED` durable job queue with lease heartbeat, crash recovery, cancellation, and SSE progress.
- 4 AI Capability Adapters: `OpenRouter` (LLM/Search), `FalFlux` (Character Turnaround + Multi-Ref Scene Visuals), `ElevenLabs` (`/with-timestamps`), and `OpenAiCompat` (custom base URL / Ollama).
- Isolated Node.js `workers/renderer` executing **6 flagship Remotion templates** (`packages/compositions`) + FFmpeg audio mastering (BGM ducking + `-14 LUFS`).
- Minimal local **Motivebox Studio** UI: Project Identity form, Story & Voice canvas, Scene & Timeline Studio with live **`@remotion/player`** preview, single-scene regeneration, 1080p MP4 export, and a local `/costs` ledger viewer.
- Local backup/restore script (`scripts/backup-local.sh`).

### Explicitly Excluded from Phase 0 (DO NOT BUILD YET)
- User registration, login, OAuth, sessions, or PostgreSQL RLS enforcement (`MOTIVEBOX_MODE=local` uses a seeded single local org).
- Midtrans QRIS checkout, subscription billing, or hard credit-balance blocking (log exact USD/IDR spend to `usage_cost_events` only!).
- Dedicated Motivebox Admin SPA (`apps/admin`).
- BYOK cloud encryption UI (local `.env` / TOML config only).
- Temporal, Redis/Valkey, Terraform, Kubernetes, social publishing OAuth, custom voice cloning, or Creative Learning ML.

---

## 2. Three-Week Execution Plan

### Week 1 — Foundation, Contracts & Quality Benchmarks
1. Initialize monorepo (`pnpm-workspace.yaml`, `backend/Cargo.toml`, `docker-compose.yml`) and verify `mold`/`lld` fast Rust builds + explicit `rustls` `ring` provider initialization.
2. Apply 9 SQLx migrations to local PostgreSQL 18 and implement `motivebox-server`'s `jobs` module (`SKIP LOCKED`, 90s lease, 30s heartbeat, crash reaper, `LISTEN/NOTIFY` SSE).
3. Lock `SceneDocumentV1` structs in `motivebox-core` and wire `scripts/gen-contracts.sh` (`utoipa-axum` + `schemars` -> `packages/contracts/`).
4. Implement `OpenRouterAdapter`, `FalFluxAdapter`, and `ElevenLabsAdapter` (`/with-timestamps`).
5. **Week 1 Quality Checkpoint:**
   - Generate 1 Character Turnaround Sheet + 4 transparent expression sprites and verify visual consistency across 4 test scenes.
   - Generate 60 seconds of **Bahasa Indonesia** narration via ElevenLabs `/with-timestamps` and measure word-level timestamp alignment drift against the waveform (target: ≤ 150ms; if > 150ms, benchmark Google Gemini TTS / Scribe v2 immediately).

### Week 2 — 6 Flagship Remotion Templates, FFmpeg Mastering & Studio Editor
1. Build **6 studio-grade animated templates** in `packages/compositions` adhering to Motivebox visual craft (smooth spring physics, typography hierarchy, safe margins for 9:16 Reels/Shorts UI chrome):
   - `hook_title_card`: High-impact animated opening hook with kinetic typography and visual tease.
   - `character_explain`: Layered character sprite (with subtle idle/entrance motion & expression swap) over atmospheric background + caption rail.
   - `split_compare`: Side-by-side animated comparison (e.g., Myth vs. Fact / Before vs. After).
   - `kinetic_stat_callout`: Animated counter/data callout with editorial highlight badge.
   - `illustrated_pan`: Full-bleed multi-ref scene illustration with controlled slow camera pan/push-in + depth vignette.
   - `outro_cta`: Clean branded closing card with subtle recurring visual motif.
2. Build `workers/renderer` HTTP service (`POST /render`, HMAC-authenticated, AJV schema validation) + FFmpeg post-processing chain (narration `0 dB` + sidechain-ducked royalty-free BGM `-22 dB` + transition SFX + `loudnorm=I=-14:TP=-1.5:LRA=11`).
3. Build `apps/studio` using Motivebox `DESIGN.md` cool-carbon & Motive Cerulean tokens so Phase 0 validation videos require **zero CapCut post-processing**:
   - Project Identity setup (preset selector, Character Turnaround gallery, Voice selector, Tone).
   - Story & Voice workspace (Topic -> Cited Research -> Script Editor -> Generate Voice with real duration display).
   - Scene & Timeline Studio (**`@remotion/player`** live preview with TikTok/Reels/Shorts safe-zone HUD overlay, 50-step Undo/Redo, scene reorder/delete/duplicate/split & 1-click Auto-Sync durations, live **Style Tab** with per-video override vs. Promote to Identity vN+1, clickable **Transcript Caption Editor** with Bulk Find & Replace / per-word `emphasis` / `max_words_per_chunk` / `hide_captions`, Character sprite/expression/position picker, CC0 BGM picker with live preview, single-scene visual regen, **v0.5 `Cmd+K` AI Co-Editor** dry-run JSON Patch bar, and 1-click Export MP4).
4. **Week 2 Checkpoint:** Render **Video #1** completely through Studio UI; verify frame-accurate WYSIWYG parity between `@remotion/player` and exported 1080p MP4.

### Week 3 — 3 Real Videos, Chaos/Recovery Testing & Cost Audit
1. Produce **3 distinct 60-second animated storytelling videos** using only Motivebox Studio's UI (e.g., 2 episodes for Channel A testing recurring character consistency across episodes + 1 episode for Channel B testing independent Project Identity isolation).
2. Run **Failure & Recovery Drills:**
   - Kill `motivebox-server` mid-stage and verify automatic lease recovery on restart with zero duplicate upstream AI calls (`idempotency_key` check).
   - Trigger single-scene regeneration on 5 scenes and verify neighboring scenes, audio sync, and character traits remain intact.
   - Run `scripts/backup-local.sh` and restore into a clean Postgres/media volume.
3. Publish all 3 videos on real YouTube Shorts / TikTok / Instagram Reels channels.
4. Export full cost audit from `usage_cost_events` and conduct feedback interviews with **≥ 10 target Indonesian creators/studios** showing the 3 finished videos + Rp 50k PAYG / Rp 99k Studio Pass pricing.

---

## 3. Minimal Phase 0 Database Schema (9 Tables)

All primary keys are `UUID` (`uuidv7` / `gen_random_uuid()`). Every table includes `organization_id UUID NOT NULL` (seeded as `00000000-0000-0000-0000-000000000001` in Local Mode) to ensure seamless Phase 2 multi-tenant RLS migration.

| Table | Purpose | Key Columns & Constraints |
|---|---|---|
| `projects` | Independent channel/brand container | `id`, `organization_id`, `name`, `language`, `default_aspect_ratio`, `created_at`, `updated_at` |
| `project_identity_versions` | Immutable versioned Project Identity | `id`, `organization_id`, `project_id`, `version_num`, `style_bible_json`, `voice_bible_json`, `storytelling_bible_json`, `content_rules_json`, `locks_json`, `created_at` (`UNIQUE(project_id, version_num)`) |
| `characters` | Character Bible & locked visual refs | `id`, `organization_id`, `project_id`, `name`, `role`, `traits_json`, `turnaround_asset_id`, `approved_sprite_ids_json`, `version_num`, `created_at` |
| `assets` | Storage-backed media registry | `id`, `organization_id`, `project_id`, `kind` (`character_sheet\|sprite\|background\|illustration\|narration\|bgm\|export`), `storage_key`, `mime_type`, `sha256`, `bytes`, `metadata_json`, `created_at` |
| `videos` | Video production header | `id`, `organization_id`, `project_id`, `identity_version_id` (immutable snapshot FK), `title`, `topic_brief`, `aspect_ratio`, `target_duration_sec`, `current_stage`, `created_at`, `updated_at` |
| `video_versions` | Versioned production artifacts | `id`, `organization_id`, `video_id`, `version_num`, `research_json`, `script_text`, `voice_asset_id`, `word_timestamps_json`, `scene_dsl_json`, `scene_dsl_schema_version`, `created_at` |
| `jobs` | Durable PostgreSQL job queue | `id`, `organization_id`, `video_id`, `stage`, `status` (`queued\|running\|succeeded\|failed\|canceled\|dead_letter`), `idempotency_key UNIQUE`, `payload_json`, `progress_pct`, `attempt`, `max_attempts`, `lease_until`, `cancel_requested`, `last_error`, `created_at`, `updated_at` |
| `render_artifacts` | Final exported video outputs | `id`, `organization_id`, `video_id`, `video_version_id`, `asset_id`, `resolution`, `duration_ms`, `render_duration_ms`, `created_at` |
| `usage_cost_events` | Authoritative AI & render cost ledger | `id`, `organization_id`, `video_id`, `job_id`, `capability`, `provider`, `model`, `billing_mode` (`personal_dev\|local\|managed\|byok`), `input_units`, `output_units`, `actual_usd_cost NUMERIC(12,6)`, `created_at` |

*Required Phase 0 Indexes:* Partial index on `jobs(priority DESC, created_at ASC) WHERE status = 'queued'`; index on `jobs(lease_until) WHERE status = 'running'`; composite indexes `(organization_id, project_id)` on `videos` and `assets`.

---

## 4. `SceneDocumentV1` Contract Specification

Exported from `motivebox-core` via `schemars` to `packages/contracts/scene-document.v1.schema.json`.

```json
{
  "schema_version": "1.0",
  "video_id": "01941234-5678-7000-8000-000000000001",
  "identity_version_id": "01941234-5678-7000-8000-000000000002",
  "canvas": {
    "width": 1080,
    "height": 1920,
    "fps": 30
  },
  "style_tokens": {
    "preset": "editorial_2d",
    "surface_color": "#0C0E12",
    "brand_accent": "#3DA9F4",
    "highlight_accent": "#3DC2E6",
    "text_primary": "#EEF2F6",
    "font_display": "Instrument Sans",
    "font_body": "Geist"
  },
  "audio": {
    "narration_asset_id": "01941234-5678-7000-8000-000000000010",
    "bgm_asset_id": "01941234-5678-7000-8000-000000000011",
    "bgm_duck_db": -22,
    "target_lufs": -14
  },
  "captions": {
    "style": "word_highlight_pill",
    "safe_bottom_px": 320,
    "words": [
      { "word": "Kenapa", "start_ms": 110, "end_ms": 460 },
      { "word": "otot", "start_ms": 470, "end_ms": 790 }
    ]
  },
  "scenes": [
    {
      "scene_id": "sc_01",
      "template": "character_explain",
      "start_ms": 0,
      "duration_ms": 4200,
      "narration_segment": "Kenapa otot terasa pegal dua hari setelah olahraga?",
      "visual_prompt": "Warm editorial gym interior background, flat-shaded daylight, no text",
      "background_asset_id": "01941234-5678-7000-8000-000000000020",
      "character_layer": {
        "character_id": "01941234-5678-7000-8000-000000000005",
        "sprite_asset_id": "01941234-5678-7000-8000-000000000021",
        "expression": "curious",
        "position": "bottom_center"
      },
      "overlay": {
        "headline": "Kenapa Otot Pegal?",
        "stat_value": null,
        "badge": "DOMS"
      },
      "camera_motion": "slow_push_in",
      "transition_out": "soft_wipe_left"
    }
  ]
}
```

### Mandatory Validation Rules (Enforced in Rust + Renderer AJV)
1. `schema_version` must equal `"1.0"`.
2. `scenes.len()` between `1` and `40`; every `scene_id` unique; `duration_ms >= 500`.
3. `sum(scenes.duration_ms)` must align with `narration` audio duration within `±250ms`.
4. Every `*_asset_id` must resolve to an existing row in `assets` owned by the video's `organization_id`.
5. `template`, `camera_motion`, `transition_out`, and `captions.style` must match strict allowlisted enums—zero arbitrary CSS/JS strings. (Since then `scene.custom.code` may hold a drawing program, see ARCHITECTURE.md, principle 6.)

---

## 5. AI Provider Interfaces & Local Configuration

### 5.1 Four Capability Trait Signatures (Conceptual Contract — Rust `motivebox-core`)
- **`TextLlmProvider::complete_structured(req: StructuredLlmRequest) -> Result<StructuredLlmResponse>`**
  - Inputs: `model`, `system_prompt` (cacheable prefix), `user_prompt`, `json_schema`, `temperature`, `images[]` (optional vision).
  - Returns: Validated JSON `Value`, `input_tokens`, `cached_tokens`, `output_tokens`, `reported_usd_cost`.
- **`SearchProvider::search(req: SearchRequest) -> Result<SearchResponse>`**
  - Inputs: `query`, `language`, `max_results`.
  - Returns: `Vec<CitedSource { url, title, domain, snippet, published_at }>`, `usd_cost`.
- **`ImageGenProvider::generate(req: ImageGenRequest) -> Result<ImageGenResponse>`**
  - Inputs: `model`, `prompt`, `negative_constraints`, `aspect_ratio`, `reference_image_urls[]` (Character Turnaround + Style refs), `transparent_bg: bool`.
  - Returns: `image_bytes`, `mime_type`, `width`, `height`, `usd_cost`.
- **`VoiceTtsProvider::synthesize(req: TtsRequest) -> Result<TtsResponse>`**
  - Inputs: `provider_voice_ref { provider, model_id, voice_id }`, `text`, `language`, `speed`, `pronunciation_rules[]`.
  - Returns: `audio_bytes`, `duration_ms`, `word_timestamps: Vec<WordCue { word, start_ms, end_ms }>`, `char_count`, `usd_cost`.

### 5.2 Flexible Local Provider Configuration (`config/providers.local.toml`)
Allows switching models/providers dynamically in Phase 0 without code edits—including **OpenRouter's unified ElevenLabs TTS + Scribe STT** (no separate ElevenLabs subscription required!) and optional local dev-only `claude_code_cli` (compiled strictly under `--features dev-cli-providers`):
```toml
[routing.research]
search_provider = "openrouter_exa"
synthesis_provider = "openrouter"
synthesis_model = "google/gemini-3.8-flash"

[routing.script_and_scene]
# Switch between "openrouter", "anthropic", or local dev-only "claude_code_cli"
provider = "openrouter"
model = "anthropic/claude-sonnet-5.5"
fallback_model = "openai/gpt-5.6-sol"

[routing.co_editor]
# Fast structured JSON Patch tier (~Rp 8-22 COGS/call; never route 1-credit patches to heavy models)
provider = "openrouter"
model = "anthropic/claude-haiku-5.5"
fallback_model = "google/gemini-3.5-flash-lite"

[routing.image]
provider = "fal_flux"
model = "fal-ai/flux-2/edit"

[routing.voice]
# Option A (Zero monthly sub): "openrouter_tts" (elevenlabs/eleven-v4) + "openrouter_stt" (elevenlabs/scribe-v2)
# Option B (Direct single-call timestamps): "elevenlabs_direct" (/with-timestamps)
provider = "openrouter_tts"
model = "elevenlabs/eleven-v4"
align_provider = "openrouter_stt"
align_model = "elevenlabs/scribe-v2"
fallback_model = "google/gemini-3.8-flash-tts"
```

### 5.3 Bundled CC0 / Public Domain Audio Library (`assets/audio/`)
Bundle 6–8 commercially cleared **CC0 / Public Domain** background tracks (e.g., FreePD / Musopen) and 10–15 transition SFX (Freesound CC0) directly in `assets/audio/` so Phase 0–3 videos incur **Rp 0 licensing cost** and **zero YouTube Content ID claims**.

---

## 6. Remotion Renderer Interface & Local Docker Compose

### 6.1 Renderer HTTP Contract (`workers/renderer` on internal port `4001`)
- **`POST /render`** (Header: `X-Motivebox-Signature: sha256=<hmac>`):
  - Body: `{ job_id, scene_document, asset_urls: Record<AssetId, SignedGetUrl>, output_upload_url: SignedPutUrl, callback_url, preset: "1080p_mp4" }`.
  - Execution: Validate `scene_document` via AJV -> render silent video via Remotion (`@remotion/renderer`) -> mix narration + ducked BGM + SFX + `-14 LUFS` via FFmpeg -> PUT final MP4 to `output_upload_url` -> POST signed `{ job_id, status, duration_ms, render_duration_ms, bytes }` to `callback_url`.
- **`GET /health`**: Returns Chromium + FFmpeg availability and active render count (`0` or `1`).

### 6.2 Local Docker Compose Stack (Zero Paid Cloud Services)

| Service | Image / Build | Port Binding | Volumes / Constraints |
|---|---|---|---|
| `postgres` | `postgres:18-alpine` | `127.0.0.1:5432` | `motivebox_pg_data:/var/lib/postgresql/data` |
| `motivebox-server` | Rust (`cargo-chef` multi-stage) | `127.0.0.1:8080` | `motivebox_media_data:/data/media`; `MOTIVEBOX_MODE=local` |
| `motivebox-renderer` | Node 22 + Chromium + FFmpeg | Internal `:4001` only | `mem_limit: 4g`; `MAX_CONCURRENT_RENDERS=1`; non-root user; no DB env vars |
| `studio` | Node 22 Vite dev / Nginx | `127.0.0.1:5173` | Proxies `/api` to `motivebox-server:8080` |

---

## 7. Phase 0 Testing Strategy

1. **Rust Unit & Contract Tests (`cargo nextest`):** `SceneDocumentV1` validation invariants, timestamp character-to-word converter, credit estimation math, HMAC signature verification.
2. **Real-Postgres Integration Tests (`sqlx::test`):** Concurrent job dequeue (`SKIP LOCKED` ensures two workers never claim the same job), lease expiry crash recovery, and `idempotency_key` deduplication.
3. **Mocked Provider Tests (`wiremock`):** Verify OpenRouter 429 retry/fallback, ElevenLabs `/with-timestamps` parsing, and fal.ai async polling without spending live API money in CI.
4. **Golden Render Smoke Test:** Render a 3-second fixture `SceneDocumentV1` through `workers/renderer` and assert valid H.264/AAC MP4 output with integrated loudness within `-14 ± 1.5 LUFS`.

---

## 8. Measurable Phase 0 Acceptance Criteria (Go/No-Go Exit Gate)

Phase 1 **does not begin** until all 8 criteria pass on real runs:

| # | Metric | Mandatory Pass Threshold | How Measured |
|---|---|---|---|
| **1** | **Publish-Ready Videos** | ≥ **3 complete 60s videos** live on real channels (2 from same channel verifying cross-episode consistency, 1 from second channel verifying identity isolation) | Public video links + archive |
| **2** | **Human Production Time** | ≤ **25 minutes** active human effort per 60s video (brief -> edits -> final export) | Timed production log per video |
| **3** | **Character Consistency** | ≥ **85%** of scenes match the locked Character Bible without distracting face/outfit drift | Blind frame-by-frame review |
| **4** | **Bahasa Indonesia Sync** | Caption word-highlight drift **≤ 150ms** across full 60s Indonesian narration | Waveform spot-check at 10s/30s/55s |
| **5** | **WYSIWYG Preview Parity** | 100% visual & timing match between `@remotion/player` preview and exported 1080p MP4 | Side-by-side frame inspection |
| **6** | **Single-Scene Regen** | ≥ **90%** success rate regenerating 1 scene without mutating neighboring scenes or narration timing | 5 consecutive regen tests |
| **7** | **Crash Recovery & Backup** | Killing `motivebox-server` mid-job recovers cleanly after lease timeout with zero duplicate AI calls; `backup-local.sh` restores cleanly | Executed chaos + restore drill |
| **8** | **Verified Direct COGS & Market Signal** | Actual `usage_cost_events` average **≤ Rp 13,500 (USD 0.73)** per 60s video (Sprite-Reuse target ≤ Rp 9,000); ≥ **4 of 10** interviewed Indonesian creators/studios opt into Phase 2 beta | SQL cost report + interview notes |
