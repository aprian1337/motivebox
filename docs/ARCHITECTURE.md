# MOTIVEBOX — Technical Architecture Specification

**Version:** 3.0 (Final Pre-Phase-0 Architecture)  
**Date:** December 18, 2026  
**Product Scope:** Motivebox Studio + Dedicated Motivebox Admin (Local-First & Cloud-Ready Dual Mode)  
**Master Plan Reference:** [../MOTIVEBOX.md](../MOTIVEBOX.md)

---

## 1. Architectural Goals & Hard Constraints

1. **Solo-Founder Maintainability:** Minimize moving parts, cross-language boilerplate, and operational toil without compromising production correctness or future scalability.
2. **Rust Backend Modular Monolith:** Rust (Edition 2024, MSRV 1.85+) + Axum 0.8 + Tokio + SQLx + PostgreSQL 18. No PHP; no premature microservices; no premature Kubernetes; no Temporal in MVP.
3. **Local-First Dual-Mode Parity:** The exact same codebase runs locally via Docker Compose (`MOTIVEBOX_MODE=local`, zero mandatory paid cloud infrastructure) and in production Cloud SaaS mode (`MOTIVEBOX_MODE=cloud`, managed PostgreSQL + Cloudflare R2 + multi-tenant RLS).
4. **Isolated Rendering Process:** Node.js + Remotion + FFmpeg runs in a separate OS process/container (`workers/renderer`) with zero database credentials and zero AI API keys.
5. **AI Provider Agnosticism & Compliance Firewall:** Capability-based provider traits supporting OpenRouter, native APIs, OpenAI-compatible endpoints, and BYOK, with a hard **compile-time firewall** separating the founder's Personal Development Runtime from the Commercial Customer Runtime.
6. **Declarative Scene Boundary:** AI emits validated `SceneDocumentV1` JSON, never React or Remotion code. The one exception is `scene.custom`: a drawing program for one scene. The server only stores it. The preview and the renderer run it in QuickJS compiled to WebAssembly (`packages/compositions/src/custom`), with a limit on steps, memory and stack, and draw the list of shapes it returns. If it fails, the template of the scene stands in. `POST /check` on the renderer plays it, lists what is wrong and takes six pictures, which the `custom_scene` stage shows to the model until nothing is wrong. `custom_scene_guide.md` tells the model what `prelude.ts` offers, so change both together. A scene can also bring its own tools: see 4.3.

---

## 2. System Context & Deployment Topology

```mermaid
flowchart TB
    subgraph Clients["Frontend SPAs (Local Vite/Nginx or Cloudflare Pages)"]
        Studio["Motivebox Studio (app.motivebox.*)<br/>React + TS + Vite + Remotion Player"]
        Admin["Motivebox Admin (admin.motivebox.*)<br/>Dedicated Ops SPA + Mandatory MFA (Phase 2+)"]
    end

    subgraph RustCore["Rust Modular Monolith (motivebox-server: --mode all|api|worker)"]
        API["Axum HTTP API + SSE + Auth/RBAC/Entitlements"]
        Jobs["PostgreSQL SKIP LOCKED Durable Job Runner"]
        Stages["Pure Idempotent Stage Pipelines (Temporal-Ready Seam)"]
        Providers["4 Capability Traits (TextLlm / Search / ImageGen / VoiceTts)"]
        Storage["object_store 0.14.2 (LocalFileSystem or Cloudflare R2/S3)"]
    end

    subgraph RenderTier["Isolated Render Container (Node.js 22)"]
        Renderer["motivebox-renderer<br/>Remotion + Chromium + FFmpeg Audio Master<br/>Non-Root · Egress-Restricted · No DB Creds"]
    end

    subgraph State["Authoritative Persistence"]
        PG[("PostgreSQL 18<br/>RLS · Credit Ledger · Jobs · LISTEN/NOTIFY")]
    end

    subgraph Ext["External Services (Adapter Layer)"]
        LLM["OpenRouter / Anthropic / OpenAI / Gemini / Ollama(local)"]
        MediaAI["fal.ai (FLUX Multi-Ref) / ElevenLabs (/with-timestamps)"]
        Payments["Midtrans (IDR QRIS/VA) · Dodo Payments (USD cards)"]
    end

    Studio --> API
    Admin --> API
    API --> PG
    Jobs --> PG
    API -. "Live Job Progress (SSE via PG LISTEN/NOTIFY)" .-> Studio
    Jobs --> Stages
    Stages --> Providers
    Stages --> Storage
    Providers --> LLM
    Providers --> MediaAI
    API --> Payments
    Stages -- "HMAC-Signed Render Request + Asset URLs" --> Renderer
    Renderer -- "Fetch Assets & Upload MP4 (Pre-signed URL)" --> Storage
    Renderer -- "HMAC-Signed Progress/Completion Webhook" --> API
```

---

## 3. Monorepo & Rust Workspace Structure

To avoid Rust incremental compile-time drag and crate-boundary boilerplate, the backend uses **2 core crates** (+ 1 optional dev-only crate excluded from production builds):

```text
motivebox/
├── MOTIVEBOX.md                       # Business, product & commercial single source of truth
├── DESIGN.md                          # Brand identity & design system specification
├── docs/
│   ├── ARCHITECTURE.md                # This specification
│   ├── PHASE_0_SPEC.md                # 3-week validation specification
│   └── ADR/                           # Architecture Decision Records
├── assets/
│   ├── brand/                         # Official Motivebox SVGs (symbol, wordmarks, favicon)
│   └── audio/                         # Commercially cleared royalty-free BGM & SFX bundle
├── apps/
│   ├── studio/                        # Motivebox Studio SPA (React + TS + Vite + @remotion/player)
│   └── admin/                         # Motivebox Admin SPA (dedicated app, active Phase 2+)
├── packages/
│   ├── ui/                            # Shared Motivebox Design System (Radix + Tailwind + tokens)
│   ├── compositions/                  # Shared Remotion templates (used by Studio preview & Renderer)
│   └── contracts/                     # Generated openapi.yaml, scene-document.v1.schema.json, TS types
├── backend/                           # Single Cargo Workspace (Edition 2024, MSRV 1.85+)
│   ├── Cargo.toml
│   ├── migrations/                    # Forward-only SQLx PostgreSQL migrations
│   └── crates/
│       ├── motivebox-core/            # Pure domain types, SceneDocumentV1 (schemars), capability traits,
│       │                              # credit math, RBAC/ABAC policies (ZERO Axum/SQLx deps)
│       ├── motivebox-server/          # Modular monolith binary (--mode all|api|worker):
│       │   └── src/
│       │       ├── main.rs            # Startup, rustls ring provider init, config loader
│       │       ├── api/               # Axum routers, extractors, utoipa OpenAPI, SSE
│       │       ├── modules/           # identity, projects, videos, assets, billing, admin
│       │       ├── jobs/              # PG SKIP LOCKED queue, lease heartbeat, crash recovery
│       │       ├── stages/            # Pure idempotent pipeline stages
│       │       ├── providers/         # Thin reqwest adapters (OpenRouter, Fal, ElevenLabs, Midtrans)
│       │       └── storage/           # object_store wrapper (LocalFS + S3/R2 signing)
│       └── motivebox-dev-providers/   # Optional dev-only crate behind cfg feature "dev-cli-providers"
│                                      # NEVER compiled into production release/cloud builds!
├── workers/
│   └── renderer/                      # Isolated Node.js 22 + Remotion + FFmpeg HTTP worker
├── scripts/
│   ├── gen-contracts.sh               # Rust -> OpenAPI & JSON Schema -> TypeScript types
│   └── backup-local.sh                # Local pg_dump + media_data backup/restore utility
├── docker-compose.yml                 # 1-command local mode stack
└── pnpm-workspace.yaml
```

---

## 4. Exact Technology Stack & Trade-Off Rationale

### 4.1 Rust Backend Crate Selection (Verified December 2026)

| Layer | Crate / Tool | Rationale & Gotchas Handled |
|---|---|---|
| **Web & Async** | `axum` 0.8 · `tokio` · `tower` · `tower-http` 0.7 | De-facto Tokio HTTP framework; native SSE; composable middleware. *(Use `TimeoutLayer::with_status_code` in `tower-http` 0.7.)* |
| **Database** | `sqlx` 0.8 (`postgres`, `uuid`, `chrono`, `rust_decimal`, `json`) | Direct SQL control for `FOR UPDATE SKIP LOCKED`, PostgreSQL RLS (role and setting per connection), and atomic financial ledger transactions without ORM leakage. |
| **Storage** | `object_store` 0.14.2 (`local` + `aws` features) | Unified Apache Arrow trait supporting `LocalFileSystem` and Cloudflare R2 (including R2 jurisdiction buckets, presigned PUT/GET with `Content-Type`, and multipart uploads). |
| **TLS Pinning** | `rustls` (`ring` default provider) | Explicitly call `rustls::crypto::ring::default_provider().install_default()` at startup to prevent `ring` (`sqlx`) vs `aws-lc-rs` (`object_store`/`reqwest`) CryptoProvider collisions. |
| **HTTP & SSRF** | `reqwest` (`rustls`, `json`, `stream`) | Thin typed REST adapters (~150 LOC/provider) instead of churn-prone Rust LLM agent frameworks; custom DNS resolver enforces private-IP SSRF blocking in Cloud Mode. |
| **Contracts** | `utoipa` + `utoipa-axum` · `schemars` | Generates `openapi.yaml` and `scene-document.v1.schema.json` directly from live Rust types. Eliminates separate `ts-rs` duplication. |
| **Financial Types** | `i64` (credits & IDR) · `rust_decimal::Decimal` (USD costs) | Zero floating-point rounding bugs on billing, ledger balances, or micro-dollar token rates. |
| **Auth & Crypto** | `argon2` · `aes-gcm` · `hmac` · `sha2` · `secrecy` · `totp-rs` | Audited RustCrypto primitives; `SecretString` prevents accidental credential leakage in logs/traces. |
| **Build Velocity** | `mold`/`lld` · `sccache` · `cargo-chef` · `cargo-nextest` | Mitigates solo-founder Rust compile-time overhead in local dev and Docker CI. |

### 4.2 Frontend & Rendering Stack
- **Studio (`apps/studio`) & Admin (`apps/admin`):** React 19 + TypeScript + Vite + Tailwind CSS v4 + Radix UI primitives + TanStack Query + TanStack Router + Zustand (local timeline editor state) + `openapi-fetch`.
- **Client-Side Live Preview:** `@remotion/player` inside `apps/studio` importing `packages/compositions` directly—delivers instant interactive timeline scrubbing at **$0 server compute cost** with 100% WYSIWYG parity to final server exports.
- **Server-Side Renderer (`workers/renderer`):** Node.js 22 + Remotion + headless Chromium + FFmpeg. Performs frame rendering + FFmpeg audio mastering (narration + sidechain-ducked royalty-free BGM + SFX + `loudnorm=I=-14:TP=-1.5:LRA=11`).

### 4.3 Open Scenes: Any Tool, in a Closed Page
Code that has an `import`, or `export default`, is an *open scene* (`isOpenScene`, `custom_scene::is_open`). It may use everything a browser has and every npm package: Three.js, D3, a physics engine, shaders. Isolation keeps it safe, not a list of allowed tools.

1. **Packing:** `POST /tools` on the renderer installs the packages without their install scripts, bundles them with esbuild and checks the licences of what ended up in the bundle. The server keeps the bundle as an asset (`scene_tools`), and the scene or world names it with the exact versions (`custom.tools`). Playing it later needs no npm.
2. **Playing:** `OpenProgram` runs the code in an iframe with an opaque origin and a policy without any network. It sees neither Studio, its cookies and storage, nor other scenes, and gets everything through one message port: facts, fonts, packages, and films as bitmaps. The page around it has `frame-src 'none'`, so the iframe cannot go to an address either. Studio and the renderer both set that policy.
3. **Time:** the clock, animation frames and random numbers of the page follow the `t` that is drawn, so exports and tabs agree.
4. **Checking:** `inspectOpen.ts` looks for mistakes, movement, the same picture for the same `t`, text and speed, as `inspect.ts` does for shapes.

Not possible, on purpose: loading something while it plays, packages whose licence forbids films that are sold or this product, packages that need Node, and bundles over 12 MB. There is no graphics card: a picture in 3D takes about 0.2 to 1 second on 4 cores.

---

## 5. Cross-Language Contract Architecture

Motivebox maintains **two versioned contract artifacts** generated from Rust in under 5 seconds via `scripts/gen-contracts.sh`:

1. **`packages/contracts/openapi.yaml` (via `utoipa-axum`):**
   - Drives `openapi-typescript` -> strongly typed API clients for `apps/studio` and `apps/admin`.
2. **`packages/contracts/scene-document.v1.schema.json` (via `schemars` on `motivebox_core::SceneDocumentV1`):**
   - **Purpose 1:** Passed directly as the JSON Schema constraint for LLM Structured Outputs during Scene Planning.
   - **Purpose 2:** Generates TypeScript interfaces (`packages/contracts/src/scene-dsl.ts`) consumed by `packages/compositions` and `@remotion/player`.
   - **Purpose 3:** Compiled by AJV inside `workers/renderer` to validate every inbound render payload before Chromium launches.

**CI Drift Gate:** Pull requests run `scripts/gen-contracts.sh && git diff --exit-code packages/contracts/`—making silent Rust/TypeScript schema drift impossible.

### 5.2 AI Co-Editor Deterministic Patch Architecture ("Prompt-to-Edit")
Unlike black-box prompt-to-video tools that burn unpredictable credits regenerating entire clips, Motivebox's AI Co-Editor operates as a **strictly typed JSON Patch planner** over `SceneDocumentV1`:
- **Endpoint:** `POST /api/v1/videos/{id}/co-editor/propose` accepting `{ current_document, selected_scene_id?, instruction, identity_locks }`.
- **Model levels:** Text work runs at one of four levels (`saver`, `balanced`, `smart`, `best`), each with a model, a backup, an effort and a weight (`[routing.levels]`, or the console). `[routing.work]` gives each kind of work its usual level, edits the cheapest. A creator's own choice is kept in `videos.ai_levels`, copied to the next episode of the project, and written into the job when it is bought. The usual level costs the normal credits; another level costs them times its weight over the weight of the usual one, rounded up.
- **Structured Output Contract (`CoEditorProposalV1`):** Emits `{ summary_id, json_patches: RFC6902Patch[], deferred_media_jobs: DeferredMediaAction[] }`.
- **Server-Side Rust Validation Gate:** Before returning a proposal, `motivebox-server` applies `json_patches` to a cloned `SceneDocumentV1`, normalizes contiguous `start_ms`, and runs `SceneDocumentV1::validate()` (verifying enums, asset ownership, `±250ms` audio drift, and `identity_locks` warnings). On validation failure, Rust performs 1 automatic repair retry with the exact validation error; if still invalid, any reserved credit is refunded atomically.
- **Zero-Surprise Dry-Run UX:** Studio renders the proposed `SceneDocumentV1` live in `@remotion/player` alongside a concise diff card (`Apply Edit` pushes onto the 50-step Undo stack; `Discard` leaves the document untouched). Any suggested image or voice regeneration in `deferred_media_jobs` requires an explicit user opt-in checkbox with its separate credit cost (`+8 cr` / `+5–10 cr`).
- **Backward-Compatible `SceneDocumentV1` Finishing Fields:** Optional defaulted fields (`WordCue.emphasis`, `CaptionTrack.max_words_per_chunk`, `CaptionTrack.font_scale_pct`, `CaptionTrack.position`, `SceneSpec.hide_captions`, `SceneSpec.inverted`, `SceneSpec.sounds`, `SceneSpec.quiet_exit`, `logo`, `footage_look`, `progress_bar`) keep existing persisted v1.0 documents 100% valid while unlocking CapCut/Submagic-grade finishing inside Motivebox.

---

## 6. Local-First vs. Cloud SaaS Dual-Mode Seam

95% of the codebase is **100% identical** across Local Mode and Cloud Mode. All environmental differences are isolated behind **4 narrow runtime adapters** selected by `MOTIVEBOX_MODE=local|cloud`:

| Seam | `MOTIVEBOX_MODE=local` (Personal Docker Compose) | `MOTIVEBOX_MODE=cloud` (Production Multi-Tenant SaaS) |
|---|---|---|
| **1. Media Storage** | `object_store::local::LocalFileSystem` (`/data/media`), served via HMAC-signed Axum streaming routes (`/internal/media/...`) | `object_store::aws::AmazonS3` targeting **Cloudflare R2** with time-limited pre-signed GET/PUT URLs & zero egress |
| **2. Authentication & Tenancy** | Auto-authenticated seeded local owner (`org_id = 0000...0001`), bound strictly to `127.0.0.1` | Argon2id + Google OAuth2 + HttpOnly Secure sessions + **PostgreSQL Row-Level Security (RLS)** on every tenant table + separate Admin MFA (`__Host-motivebox_admin`) |
| **3. Billing & Credit Gate** | `BillingMode::LogOnly` — records actual USD API spend to `usage_cost_events` without blocking on wallet balance | `BillingMode::Enforced` — atomic `credit_wallets` reservation + Midtrans QRIS/VA checkout + Studio Pass entitlement & render-minute enforcement |
| **4. Secrets & SSRF** | `.env` / `~/.config/motivebox/dev-providers.toml`; HTTP `localhost` allowed for Ollama | Cloud Secret Manager env vars (Managed keys) + AES-256-GCM DB vault (BYOK keys); strict HTTPS + private-IP DNS SSRF blocker |

---

## 7. Database Strategy & Durable Job Orchestration

### 7.1 Schema Evolution (9 Tables in Phase 0 -> ~24 Tables in Phase 2–3)
- **Phase 0–1 (9 Core Tables):** `projects`, `project_identity_versions`, `characters`, `assets`, `videos`, `video_versions`, `jobs`, `render_artifacts`, `usage_cost_events`. Every table includes `organization_id UUID NOT NULL` from Day 1 so Phase 2 RLS requires zero schema rewrites.
- **Phase 2–3 (+15 SaaS Tables):** `users`, `sessions`, `organizations`, `organization_members`, `platform_admins`, `audit_logs`, `plans`, `plan_versions`, `subscriptions`, `payment_transactions`, `credit_wallets`, `credit_ledger_entries`, `org_provider_credentials`, `ai_provider_configs`, `webhook_events` (+ `feature_flags`, `organization_feature_overrides`, `creative_learning_events`).

### 7.2 PostgreSQL-Backed Durable Job Queue (Deferring Temporal Safely)
Interactive creative production is **human-in-the-loop (HITL)** and non-linear (users revisit scripts/scenes days later, tweak one scene, and re-export). A stage-level PostgreSQL state machine avoids Temporal's 37-table overhead and workflow replay-determinism hazards while preserving full durability:
- **Dequeue:** `SELECT ... FROM jobs WHERE status = 'queued' AND run_after <= NOW() ORDER BY priority DESC, created_at ASC FOR UPDATE SKIP LOCKED LIMIT 1`.
- **Lease & Crash Recovery:** Worker sets `status = 'running'`, `lease_until = NOW() + interval '90 seconds'`, and spawns a 30-second heartbeat task extending `lease_until`. On process crash/restart, a reaper loop re-queues any `running` job whose `lease_until < NOW()` (up to `max_attempts`, then moves to `dead_letter` and refunds reserved credits).
- **Idempotency:** Every job carries a deterministic `idempotency_key` (`UNIQUE`) preventing duplicate execution or double-charging on retries.
- **Live Progress (SSE):** `progress.rs` announces every change of a job with `NOTIFY job_progress`, or through Valkey when `VALKEY_URL` is set, and falls back to PostgreSQL when Valkey does not answer. Every server listens to both and streams the events to its open Studios.
- **Several servers:** A server keeps nothing of its own. Sessions, sign-in limits, jobs and leases live in PostgreSQL, media in R2. On SIGTERM a server finishes its jobs, closes its event streams and stops; `scripts/dev/e2e-replicas.mjs` checks all of this.
- **Translations:** A translation is a video with `translated_from` and its own `language`. The `translate` job replaces every text of the scenes (`motivebox_core::translation`) and keeps their lengths, so the creator reads the words before paying for the voice.
- **New recordings keep the scenes:** `motivebox_core::retime` matches the words of the old scenes with those of a new narration and moves every cut to the same place in the text. It runs whenever a narration is saved.
- **One scene again:** The `scene_voice` job says one scene again, with the voice of the project or from a recording (`PUT /videos/{id}/narration?scene_id=`). `motivebox_core::retake` finds the stretch of the narration that belongs to the scene, `/splice` in the renderer puts the take in its place at the same loudness, and only the words, scenes and script from there on change.
- **Drawings are looked at:** After each expression of a character, a fast model with eyes compares the drawing with the first one and with the pose that was asked for. A drawing with a visible fault is made once more, with the fault named. The creator pays nothing extra.
- **Own recordings:** `PUT /videos/{id}/narration` takes an MP3, M4A or WAV, reads its type and length from the bytes (`audio.rs`) and starts a `transcribe` job. When the recording says the script, the script spells the captions; otherwise the transcript becomes the script.
- **Public site:** motivebox.aprian1337.dev is Studio built without a server, so its `/studio` is a demo. `VITE_STUDIO_URL` in `deploy-studio.yml` is the address of the real one, for every link to Studio and for the API guide. Servers build without it, link to themselves and open Studio at `/`, without the home page (`apps/studio/src/lib/site.ts`).
- **Privacy and terms:** `apps/studio/src/content/legalContent.ts` holds both texts in both languages, shown at `/privacy` and `/terms`. Google checks these addresses. A change to what is stored, for how long, or who receives it changes the text too.
- **API guide:** its examples are in `apps/studio/src/content/apiExamples.ts`, and `pnpm test:api` runs each of them.
- **Examples:** `apps/studio/src/examples` holds the words and drawings of each example in both languages, and `voices.json` when every word is said. The voices are in `assets/examples` (made with Supertonic 3, OpenRAIL-M) and are registered as bundled assets, so a copied document may point at them. Studio makes the copy with the normal calls for an episode.
- **Languages in Studio:** the English text is the key: `t("Save")`, or `tx` when a value is an element. `apps/studio/src/locales/id.json` holds the translations, `other.id.json` those of server messages and shared packages. `scripts/check-words.mjs` runs with the type check and fails when a text has no translation.
- **Affiliates:** `affiliates.rs`. Studio keeps the code of a link (`?ref=`) for 60 days and sends it with a sign-up, by email or Google. `referrals` is written when the account is made, and only for a mailbox that never had a trial. A commission is part of the transaction that settles a payment (`order_id` is unique, so it counts once), and a refund takes it back unless it was paid out. An affiliate never sees who the customers are, and a bank account number is cut to four digits once the transfer is settled.
- **Camera footage:** `footage.rs` asks every library at once. Wikimedia Commons and NASA need no key and are always there (`footage/archives.rs`), Pexels and Pixabay join when the server has their keys and come first. On Commons every file has its own terms, so a find without a licence that allows earning and changing (public domain, CC0, CC BY) never leaves the server. BY-SA stays out because it would spread to the whole video. NASA is only asked for photos, about space and the Earth. The licence is kept with the clip, and one that needs a credit puts it in the description. Commons has WebM, which the renderer turns into MP4 before it is used.
- **The check before publishing:** `motivebox_core::readiness` is plain code without AI: it compares the words, openings, shape and shots with the other episodes of the project, looks for silent footage, missing licences, figures the research does not have and subjects that need care. A finding has a key made from what it is about, so "this is fine" (`videos.accepted_findings`) ends when that changes. Studio turns kinds into words in `lib/readiness.ts`.
- **Shorts from a long episode:** `short_moments` lets the model name runs of scenes, `motivebox_core::shorts` fits them to sentences and 12 to 90 seconds. `POST /videos/{id}/shorts` makes a video with `short_of`, and the `short` job cuts the recording (`POST /cut` on the renderer) and lays the scenes out upright. Wide pictures get `framed`, which shows them whole under the title. A Short is never compared with its own episode.
- **Thumbnails:** `ThumbnailComposition` draws one scene without its words and puts the words of the design on it. Studio shows it live, `POST /still` on the renderer makes the JPEG, and an upload sends it with `thumbnails.set`. If YouTube refuses the picture, the video still counts as sent and the job says `thumbnail_sent: false`.
- **Review links:** `api/reviews.rs` serves `/api/v1/review/{token}` without a session. The token is the id of a `review_links` row with an HMAC, so nothing secret is stored and deleting the row closes the address. Visitors get the scenes without prompts and signed URLs of the files these scenes use, nothing else.
- **Runs:** `api/runs.rs` keeps a list of missing stages in `production_runs` and starts the next one when the last job is over. Every stage goes through the same code as a click in Studio, so prices, limits and refunds are the same. `FOR UPDATE SKIP LOCKED` and one idempotency key for each step let every server move every run on. `until` says how far a run goes: `scenes`, `look` (one sample scene), `video` or `export`.
- **Videos from a prompt:** `api/prompt_videos.rs` makes the video and its run in one request. `GET …/prompt-videos/prices` adds up the same prices the stages take, for each level. Before there is a script the length is what was asked for, so the total is an estimate. A sample is the `film` stage with one scene, and a wish about it goes into the brief of the world, so the other scenes follow it.
- **API keys:** `Authorization: Bearer mbx_…` is accepted in `auth::gate`. Only the hash is stored. `is_developer_route` lists what a key may reach, and the same list cuts the public `/api/v1/openapi.json` out of the full contract. A key never has more rights than an editor and ends with the membership of the person who made it.
- **Webhooks:** The trigger `tell_webhooks` writes a `webhook_deliveries` row in the transaction that ends a job or a run, so no news is lost. `webhooks.rs` signs and sends them (Standard Webhooks) through the same HTTP client that blocks private addresses, and tries six more times.
- **Google sign-in:** `api/google.rs` keeps the trip to Google (state, PKCE secret, nonce) in a sealed cookie, so an answer only counts in the browser that asked. `google_accounts` ties Google's own id to a person. An address that has an account is joined only after its password was entered once, because whoever made that account may not own the address. `GoogleAccess` reads the client from `google_client` on every use, so a change in the console reaches every server.
- **Connections:** One page in Studio for every outside account of a workspace. OpenRouter connects with OAuth and PKCE: `lib/connect.ts` keeps the secret in the tab, and the server trades the code for a key and stores it like a typed one. Claude subscriptions are never connected here: Anthropic forbids products to collect or store those credentials, so Claude models come through an API key.
- **Human Approval Gates:** Pipeline stages complete cleanly and update `videos.current_stage` (e.g., `script_ready`, `timeline_ready`), waiting indefinitely at zero compute cost until the user edits and explicitly triggers the next stage.

---

## 8. AI Provider-Agnostic Architecture & Runtime Firewall

### 8.1 Capability-Specific Rust Traits (`motivebox-core`)
OpenRouter excels as an LLM, Vision, Search, and **now also Speech (TTS + STT)** gateway—having launched **9 ElevenLabs TTS models (`elevenlabs/eleven-v4` at USD 80/M chars, `eleven-v4-turbo`, `eleven-v3`, `eleven-turbo-v2.5`) and 2 ElevenLabs STT models (`Scribe v2/v3`)** on **October 7, 2026** alongside Google Gemini 3.8 Flash TTS with zero separate monthly subscription! However, OpenRouter's `/api/v1/audio/speech` returns raw audio bytes (without ElevenLabs' native `/with-timestamps` JSON), and multi-reference character image generation remains strongest on fal.ai. Motivebox therefore exposes **4 MVP capability traits** (+ 1 lightweight alignment helper):

1. **`TextLlmProvider`**: Text generation, strict JSON Schema structured output, tool calling, vision understanding, translation.
   - *Adapters:* `OpenRouterAdapter`, `OpenAiCompatAdapter` (OpenAI, DeepSeek, Groq, local Ollama, custom base URLs), `AnthropicNativeAdapter`, `GeminiNativeAdapter`.
2. **`SearchProvider`**: Grounded web search returning structured citations `{url, title, snippet, published_at}`.
   - *Adapters:* `OpenRouterExaAdapter`, `TavilyAdapter`, `PerplexitySonarAdapter`.
3. **`ImageGenProvider`**: Text-to-image, **Multi-Reference Character Conditioning**, image editing, background removal (transparent character sprites).
   - *Adapters:* `FalFluxAdapter` (FLUX.2 / FLUX 3.1 Image + BiRefNet), `OpenAiImageAdapter`.
4. **`VoiceTtsProvider` + `SttAlignProvider`**:
   - *Path A (Zero-Subscription Unified OpenRouter):* `OpenRouterTtsAdapter` (`POST /api/v1/audio/speech` with `elevenlabs/eleven-v4` or `google/gemini-3.8-flash-tts`) + `OpenRouterSttAdapter` (`elevenlabs/scribe-v2` word timestamps at ~USD 0.0037/min ≈ Rp 68/video!).
   - *Path B (Direct ElevenLabs Single-Call):* `ElevenLabsDirectAdapter` (`/with-timestamps`, returns audio + character-level alignment in 1 HTTP call).
   - Voice references are stored as `{provider, model_id, voice_id}` tuples—never bare strings.
5. **`VideoGenProvider`**: Silent clips behind scenes, ordered first and collected later (`scene_clip` jobs).
   - *Adapter:* `OpenRouterClient` (`POST /api/v1/videos`, Google Veo 3.1 Lite by default).

### 8.2 Compile-Time Firewall: Personal Dev vs. Customer Runtime
- **Personal Dev Runtime (`motivebox-dev-providers`, gated by `#[cfg(feature = "dev-cli-providers")]`):** Loaded strictly in local dev builds (`cargo run --features dev-cli-providers`) configured via `~/.config/motivebox/dev-providers.toml`. Supports invoking unmodified local **`claude -p --output-format json`** strictly for personal Phase 0/1 development testing (subject to personal Claude Pro 5-hour session limits and Anthropic's consumer terms—never extracting/proxying OAuth tokens), alongside direct API keys and OpenRouter.
- **Commercial Customer Runtime (Default Production Build):** Compiles **without** `dev-cli-providers`. Resolves credentials strictly from:
  - `CredentialSource::Managed` (platform environment/Secret Manager keys; requires pre-flight credit reservation), OR
  - `CredentialSource::CustomerByok` (org-specific AES-256-GCM encrypted row in `org_provider_credentials`; requires active Studio Pass; zero plaintext return; never falls back silently to Managed keys unless explicitly opted in).

---

## 9. Payment, Credit Ledger & Entitlement Architecture

1. **Two-Phase Credit Reservation (ACID):**
   - `POST /api/v1/videos/{id}/estimate` computes exact credit cost before execution.
   - Enqueueing a Managed AI or PAYG render job locks `credit_wallets` (`FOR UPDATE`), moves `estimated_credits` to `reserved_credits`, inserts a `reserve` entry in append-only `credit_ledger_entries`, and inserts the `jobs` row in **one PostgreSQL transaction**.
   - On completion, `actual_credits` is captured and unused `estimated - actual` is refunded atomically; on permanent failure, 100% is released (`refund_failure`).
2. **Payment Gateway Adapter (Provider Selected in Phase 3 — Individual Onboarding First):**
   - `payments.rs` holds both gateways: `midtrans.rs` (QRIS and bank transfers in rupiah) and `dodo.rs` (cards in dollars). Each turns webhooks and polled answers into the same `News`, and `payments::apply` is the only place that grants anything. `amount_idr` keeps every order in rupiah for the reports; `amount_usd_cents` is what a card order must match.
   - Records raw webhook in `webhook_events` (`UNIQUE(provider, external_event_id)`), verifies signature in constant time, grants credits with deterministic `idempotency_key`, resets `credit_wallets.expires_at = NOW() + interval '12 months'`, and extends PAYG retention by 90 days.
   - Nightly reconciliation task polls gateway status for any `pending` order older than 15 minutes.
3. **Studio Pass Expiration State Machine & Low-Cost Reminders:**
   - Daily Rust scheduler transitions expired Studio Passes cleanly: `active` -> `grace_period` (Days 1–7; BYOK paused Day 4) -> `downgraded_payg` (Days 8–30; user picks 1 active project, Projects #2..N marked `archived_readonly`, BYOK keys marked `paused`) -> `pruned_excess` (Day 90+ lifecycle cleanup of raw media >2 GB after Day-75 warning; scripts & metadata preserved).
   - Notifications use **Transactional Email (Resend free tier) + In-App Banners** only—zero unofficial WhatsApp bots.

---

## 10. Security, Observability & CI/CD

### 10.1 Security Invariants (Non-Negotiable from Cloud Beta Day 1)
- **PostgreSQL Row-Level Security (RLS):** Requests and jobs run inside `tenancy::as_tenant(org, …)`. Every connection they take switches to the role `motivebox_tenant`, which does not own the tables, and sets `app.current_org_id`. Code without a scope gets that role with no workspace, so it sees nothing. Only `tenancy::as_system` (sign-in, the console, the job queue) uses the owner role. A task started with `tokio::spawn` loses its scope and must set it again. `pnpm test:cloud` checks every route and table with two workspaces.
- **Separate Admin Security Boundary:** `admin.motivebox.*` authenticates against `platform_admins` with distinct `__Host-motivebox_admin` cookies, mandatory TOTP/WebAuthn MFA, 8-hour idle timeout, and immutable `audit_logs` on every privileged mutation.
- **Renderer Sandbox:** `workers/renderer` runs non-root with read-only rootfs, memory cgroups (`4 GB`), an export is ended when it stands still for 20 minutes, no DB/AI secrets. It reaches the storage and, for the tools of open scenes, the npm registry; the scenes it plays reach nothing. User-uploaded assets are MIME-validated, re-encoded/EXIF-stripped, and stored in Motivebox storage before ever reaching Chromium.
- **SSRF Protection:** Custom `reqwest` DNS resolver in Cloud Mode blocks all loopback, RFC1918 private, link-local (`169.254.169.254`), and ULA IPv6 ranges on custom BYOK base URLs and disables redirects.
- **Pre-Generation Content Safety:** Lightweight moderation check before calling Motivebox Managed master API keys to protect upstream provider accounts from abusive tenants. Refused texts wait under Refused texts in the console (`refused_texts`, kept for 90 days), where an operator can let one through.
- **Shared logins:** An account is signed in on five devices at most. A sixth signs out the one that was quiet the longest.

### 10.2 Observability, Backups & CI/CD
- **Observability:** Structured JSON `tracing` spans (`request_id`, `org_id`, `video_id`, `job_id`). Local Mode logs to stdout + built-in `/costs` view; Cloud Mode ships OTLP traces/metrics to **Grafana Cloud Free Tier**, exceptions to **Sentry**, and high-priority operational alerts via Email/Telegram bot.
- **Telling operators:** `alerts.rs` turns counts from the database into a list of problems. The overview of the console shows it, and the housekeeping tells what is urgent in Telegram (a bot connected under Services) and by email: once when it is there for two rounds, again after a day, and in Telegram when it is over. A server that is down cannot do that, so `.github/workflows/uptime.yml` looks from outside every half hour and GitHub emails when nobody answers.
- **Security checks:** `.github/workflows/security.yml` looks for secrets in every commit (gitleaks) and for known holes in packages and crates (`pnpm audit`, `cargo audit`), on every push and every Monday.
- **Backups & DR:** Local Mode uses `scripts/backup-local.sh` (`pg_dump` + `/data/media` archive). Cloud Mode runs `scripts/backup-offsite.sh` every day: a dump in `backups/` for two weeks and a copy in R2 for a month, one name per day of the month (`backups.rs`), read back and compared. `scripts/restore-offsite.sh` brings one back, and the package test does so on every push. The console says when there is no copy from the last two days.
- **GitHub Actions CI:** `cargo fmt --check`, `cargo clippy -D warnings`, `cargo nextest run` (including real-Postgres RLS & concurrent credit-hold tests), `pnpm typecheck`, contract drift gate (`scripts/gen-contracts.sh`), 3-second golden Remotion smoke render, `cargo audit`, and `gitleaks`.
