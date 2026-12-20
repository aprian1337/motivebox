# Motivebox — Agent Operating Guide

Motivebox is an AI-assisted creative production platform (**Motivebox Studio**) built as a local-first, cloud-ready Rust + TypeScript monorepo.

## Authoritative Docs (Read on Demand)

- **Product, Commercial & Roadmap:** `MOTIVEBOX.md`
- **System Architecture & Dual-Mode Adapters:** `docs/ARCHITECTURE.md`
- **Current Phase Specification & Exit Criteria:** `docs/PHASE_0_SPEC.md`
- **Brand Identity & Design System (Source of Truth for UI):** `DESIGN.md`
- **Canonical Domain Vocabulary:** `GLOSSARY.md`

Use terms from `GLOSSARY.md` consistently across SQL, Rust, OpenAPI, TypeScript, and UI copy. Brand is **Motivebox** (product: **Motivebox Studio**).

## Workspace Skills (`.agents/skills/`)

Load the relevant `SKILL.md` before starting work in its domain (see `.agents/skills/SOURCES.md` for pinned upstream versions):

| Task | Skills to Load |
| --- | --- |
| New domain entities, schemas, or boundaries | `domain-modeling`, `codebase-design` |
| Implementing a spec or feature slice | `implement-spec`, `tdd` |
| Debugging failures or regressions | `diagnosing-bugs` |
| Refactoring or reducing coupling | `improve-codebase-architecture` |
| Pre-commit / pre-PR review (major milestones only) | `code-review` (two-axis: Standards vs `docs/ARCHITECTURE.md` + Spec vs `docs/PHASE_0_SPEC.md`) — reserve for very large multi-package changes or architectural overhauls |
| Building or refining Motivebox Studio / Admin UI | `landing-page-design`, `figma-designer`, `anti-ui-slop`, `antislop`, `antislop-ui`, `antislop-layoutmobile`, `antislop-copywriting`, `antislop-human`, `antislop-pixel`, `scrolltide-ai-studio`, `ui-design`, `ui-ux-pro-max`, `uizze-ui` (always anchored to `DESIGN.md`) |
| Authoring Remotion compositions, captions, AI motion edits, or renderer | `remotion-best-practices`, `remotion-markup`, `remotion-captions`, `remotion-render`, `remotion-saas`, `remotion-interactivity` |
| Editing `AGENTS.md` or custom skills | `writing-for-agents` |

## Non-Negotiable Architecture & Compliance Invariants

1. **Language Boundaries:** Keep the backend and durable job orchestration in Rust (`Axum` + `Tokio` + `SQLx` + `PostgreSQL 18`). Keep TypeScript for `apps/studio`, `apps/admin`, `workers/renderer` (Remotion + FFmpeg), and `packages/contracts`.
2. **Dev-Only CLI Provider Firewall:** `motivebox-dev-providers` (`ClaudeCodeCliAdapter`) must remain strictly gated behind Cargo feature `dev-cli-providers` AND `MOTIVEBOX_MODE=local`. Keep release and Docker builds free of `dev-cli-providers`. Spawn only the unmodified local `claude` CLI; keep OAuth tokens untouched (zero reading, caching, or proxying).
3. **Single-Source-of-Truth Contracts:** Define HTTP APIs (`utoipa-axum`) and `SceneDocumentV1` (`schemars` with `#[serde(deny_unknown_fields)]`) in Rust, then run `pnpm gen:contracts` (`scripts/gen-contracts.sh`). Treat `packages/contracts/generated/*`, `packages/contracts/src/api.d.ts`, and `packages/contracts/src/scene-dsl.ts` as generated outputs.
4. **Tenant Isolation & Security:** Include `organization_id UUID NOT NULL` on every table and scope all queries, signed media tokens, SSE events, and job idempotency keys (`UNIQUE (organization_id, idempotency_key)`) by `organization_id`. Route all outbound provider/media HTTP calls through `security::build_http_client` (explicit timeouts, no redirects, Cloud DNS-pinning SSRF guard) and sign renderer webhooks with `X-Motivebox-Signature: sha256=<hmac>`.
5. **Dual-Mode Discipline:** Keep `MOTIVEBOX_MODE=local` runnable with zero mandatory paid cloud services (`docker compose up` + local PostgreSQL + `LocalFileSystem` storage). Defer Phase 2/3 SaaS subsystems (user auth/RLS enforcement, Midtrans billing, Admin SPA, Temporal, Redis) until Phase 0 exit criteria pass.
6. **Rust TLS Provider:** Keep `rustls::crypto::ring::default_provider().install_default()` at binary startup to match `sqlx` `tls-rustls-ring`.

## Studio UI Craft Gate (Zero UI Slop)

Motivebox Studio is a **creative production workstation**, not a generic SaaS dashboard:

1. **Anchor to `DESIGN.md` first:** Use `DESIGN.md` v8 as the sole source of truth: Cool Carbon dark / Alabaster light, Motive Cerulean + Signal Cyan, Instrument Sans + selective Instrument Serif + IBM Plex Mono, radius scale `5, 8, 12, 16, 22`. Do not create competing palette or typography rules in this guide. Use `ui-ux-pro-max` (`python3 .agents/skills/ui-ux-pro-max/scripts/search.py ...`) for interaction patterns, layout craft, and UX heuristics while keeping `DESIGN.md` authoritative for brand palette and typography.
2. **Prove the studio on first paint:** Lead with the creative workspace (canvas, timeline, character/identity inspector, live preview) rather than generic KPI cards, decorative sparkles, purple gradients, neon glow, or placeholder copy. Avoid card grids and nested card containers; use editorial hierarchy, spatial grouping, and quiet separators.
3. **Ship every real state:** Loading skeletons, intentional empty states, actionable error recovery, and clear cost estimates before AI/render execution.
4. **Run the finish gate before shipping frontend changes:**
   - Execute `node .agents/skills/anti-ui-slop/scripts/count-finish.mjs --radius "5,8,12,16,22" <changed-files>` and fix any failed count.
   - Reserve independent fresh-context UI critique (`uizze-critique.md`) for very large UI overhauls or brand/design-system milestones only (not routine feature tweaks).

## Git & Versioning Discipline

Keep commit history atomic, scoped, and cleanly revertible (`git revert <sha>`):

- **One logical unit per commit & push:** Commit and push each feature, subsystem, refactor, or fix independently (e.g., `feat(compositions): add 6 flagship Remotion templates`, `feat(renderer): add isolated Remotion + FFmpeg worker`, `feat(studio): build Identity & Character Bible workspace`) instead of bundling multiple features into one mega-commit.
- **Keep every commit self-contained and green:** Each commit must build, lint, and pass tests on its own (include updated generated contracts in the same commit that changes Rust schemas/APIs).
- **Use Conventional Commits:** `feat(<scope>):`, `fix(<scope>):`, `refactor(<scope>):`, `docs(<scope>):`, `chore(<scope>):`, `test(<scope>):`.

## Verification Gate Before Committing

Run all checks cleanly with zero warnings before committing or pushing:

- `pnpm gen:contracts` (whenever Rust API DTOs or `SceneDocumentV1` change)
- `pnpm check && pnpm test:ts`
- `cargo clippy --manifest-path backend/Cargo.toml --features motivebox-server/dev-cli-providers --all-targets -- -D warnings`
- `cargo test --manifest-path backend/Cargo.toml --features motivebox-server/dev-cli-providers`
- Independent multi-agent `code-review` / UI critique ONLY for very large architectural or multi-package milestones.
