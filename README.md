<p align="left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/brand/motivebox-wordmark-dark.svg" />
    <img src="./assets/brand/motivebox-wordmark-light.svg" alt="Motivebox" height="42" />
  </picture>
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
- **[DESIGN.md](./DESIGN.md)** — Design system: references, color and type tokens, motion, components + vector assets in [assets/brand/](./assets/brand/).

## Run it on your computer

You need Docker (for PostgreSQL), Node.js 22 with pnpm, Rust, FFmpeg, and Chrome or Chromium.

```bash
pnpm install
docker compose up -d postgres
pnpm dev:mock
```

Open http://localhost:5173. `dev:mock` replaces the AI provider with a stand-in on your computer, so you
can go from an idea to a finished MP4 without a key and without paying. The first start compiles the
server and takes a few minutes.

For real videos, put your `OPENROUTER_API_KEY` in `.env` (the first start creates it, with fresh local
secrets) and run `pnpm dev`. Every paid step records its cost in the Costs view.

If Chrome is not in a standard place, set `CHROME_EXECUTABLE_PATH` in `.env`. If you have PostgreSQL already,
skip Docker and set `DATABASE_URL`.

### Run it for other people

`pnpm dev:cloud` starts the cloud mode on your computer: accounts, workspaces, creators' own provider keys, and
the operations console at http://localhost:5174. [docs/DEPLOY_CLOUD.md](./docs/DEPLOY_CLOUD.md) puts it on a server.

### Back up and restore

```bash
bash scripts/backup-local.sh
bash scripts/restore-local.sh backups/<timestamp>   # stop the server first
```

A backup holds the database and all media. Restoring replaces the database in one transaction and keeps
the media folder that was there next to the restored one.

### Check that it works

| Command | What it checks |
|---|---|
| `pnpm check` | Lint, Rust tests, and types |
| `pnpm test:ts` | Contracts, video templates, and renderer |
| `pnpm test:e2e` | Idea to mastered MP4 on the running app (start it with `pnpm dev:mock`) |
| `pnpm test:prompt` | A video from one prompt in Studio: summary, one sample scene, another look, the rest, and changes by asking (same app) |
| `MOCK_FAIL_RATE=0.1 pnpm dev:mock`, then `node scripts/dev/soak.mjs` | 30 episodes at once with a provider that refuses one request in ten. Fewer than 5% of steps may fail |
| `PG_ADMIN_URL=... pnpm test:cloud` | Cloud mode with two workspaces: neither can reach the other through any route or table, and the console needs an operator with an authenticator |
| `PG_ADMIN_URL=... pnpm test:api` | Another program makes an episode with an API key and gets signed webhooks. Runs every example of the guide at `/developers` |
| `xvfb-run python3 scripts/dev/check-memory.py <url>` | Memory of every page in Safari's engine at iPhone size |
| `PG_ADMIN_URL=... pnpm test:recovery` | Kills the server during paid work and during an export, then restores a backup. Nothing may be lost or paid for twice |

## Status

All six phases of the [roadmap](./MOTIVEBOX.md) are built: idea to mastered 1080p export, a versioned Project
Identity (look, cast, voice, script rules), AI character drawings, a publishing log, crash recovery, backups, and
the cloud mode with accounts, isolated workspaces, encrypted provider keys and an operations console, credits and
passes paid in rupiah or dollars, suggestions learned from edits, YouTube uploads, AI video clips, review links,
12 languages, own recordings, and an API with webhooks. All of it is tested against stand-ins for the AI provider,
R2, the payment gateways and YouTube. The exit gates still need real accounts, videos and paying customers
([criteria](./docs/PHASE_0_SPEC.md#8-measurable-phase-0-acceptance-criteria-gono-go-exit-gate)).
