<p align="left">
  <img src="./assets/brand/motivebox-wordmark-dark.svg" alt="Motivebox" height="42" />
</p>

# Motivebox

**A home for creative possibilities.**

Motivebox is a creative production platform that helps creators and small studios turn ideas into finished, cohesive creative work through structured workflows, intelligent tools, and lasting creative direction.

**Motivebox Studio**—our flagship product—is a local-first, cloud-ready animated storytelling production workspace featuring persistent Project Identities, locked character consistency, validated declarative scenes (`SceneDocumentV1`), live browser preview (`@remotion/player`), and mastered 1080p video exports.

---

## Core Blueprint Documentation (v3.0)

- **[MOTIVEBOX.md](./MOTIVEBOX.md)** — Master product, business, commercial model (PAYG QRIS Credits + Studio Pass BYOK), credit economics, Admin vision, and 6-phase roadmap.
- **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)** — Definitive Rust (`axum` / `tokio` / `sqlx`) modular monolith + Node.js Remotion Renderer, dual-mode Local/Cloud seam, cross-language contracts, and provider-agnostic AI architecture.
- **[docs/PHASE_0_SPEC.md](./docs/PHASE_0_SPEC.md)** — 3-week Phase 0 validation plan, 9-table schema, `SceneDocumentV1` spec, Docker Compose topology, and 8 Go/No-Go acceptance criteria.
- **[DESIGN.md](./DESIGN.md)** — Motivebox Brand Identity & Design System (WCAG-verified color tokens, typography, soft-oval shape language, component specifications) + vector assets in [assets/brand/](./assets/brand/).

## Local-First Quick Start (Phase 0)

```bash
# 1. Start PostgreSQL 18 (migrations apply automatically on server boot)
docker compose up -d postgres

# 2. Copy local environment template and add your provider API keys
cp .env.example .env

# 3. Install & build workspace packages
pnpm install
pnpm --filter @motivebox/contracts run build
pnpm --filter @motivebox/compositions run build
pnpm --filter @motivebox/renderer run build

# 4. Run the 3 local services (separate terminals)
PORT=4001 RENDERER_HMAC_SECRET=<match-.env> pnpm --filter @motivebox/renderer run start
cargo run --manifest-path backend/Cargo.toml --bin motivebox-server -- --mode all
pnpm --filter @motivebox/studio run dev
```

Backup & restore local PostgreSQL + `./data/media`:

```bash
bash scripts/backup-local.sh
bash scripts/restore-local.sh backups/<timestamp>
```

## Current Status

**Stage:** Phase 0 End-to-End Local Stack Verified (Rust modular monolith + PostgreSQL 18 + Node.js Remotion Renderer with LLM-authored `MotionCanvas` vector animations + FFmpeg `-14 LUFS` mastering + Motivebox Studio Finishing Suite & `Cmd+K` AI Co-Editor). Zero fal.ai required — only `OPENROUTER_API_KEY` (and optional `ELEVENLABS_API_KEY`) is needed for live AI production.