# MOTIVEBOX Design System (v4.0)

Single source of truth for the Motivebox visual identity, design tokens, typography, motion choreography, and craft standards across `motivebox.aprian1337.dev` (`/`) and Motivebox Studio (`/studio`).

---

## 1. Design Read & Dials

Motivebox serves two distinct modes of work: a flagship creative showcase that proves the studio engine live on the page, and a calm, precision editing room where creators spend hours directing stories. Each surface declares its own dials and holds them consistently from top to bottom.

- **Homepage (`/`):** Reading this as a flagship creative production showcase for Indonesian creators and solo storytellers, in an editorial-instrument dark studio aesthetic with a warm-paper light mode and a single Motive Cerulean accent. **Dial: `ENERGY 3 / RHYTHM 3 / MOTION 3`**.
- **Studio Workstation (`/studio`):** Reading this as a nonlinear animated storytelling workstation for creators, in a low-glare dark editing room aesthetic with a clean paper light mode and Motive Cerulean active-state focus. **Dial: `ENERGY 1 / RHYTHM 2 / MOTION 1`**.

### Five Levers Applied
1. **One focal point per screen:** On `/`, the live 9:16 Remotion stage is the unmistakable anchor; on `/studio`, the portrait preview monitor commands center stage while timeline and inspector defer to it.
2. **Hierarchical contrast:** Display headlines use tight-tracked `Instrument Sans` paired with one italic `Instrument Serif` emphasis word; UI chrome stays restrained in `Geist`; timecodes and frame counters use tabular `IBM Plex Mono`.
3. **Whitespace as structure:** Generous vertical pacing separates narrative chapters on `/` instead of boxed cards; hairline dividers separate panes in `/studio` instead of nested containers.
4. **One deliberate accent:** Motive Cerulean (`#2563EB` light / `#38BDF8` dark) marks active focus, playheads, and primary actions. Zero rainbow gradients, zero neon glow stacking.
5. **Identity motif:** The interlocking double-bracket Motivebox frame (`[ ]`) echoes across the logo mark, the 9:16 stage framing, and the scroll-drawn production track.

---

## 2. Brand Foundation & Voice

- **Parent Brand:** Motivebox
- **Primary Product:** Motivebox Studio
- **Future Extensions (not active in MVP):** Motivebox Labs, Motivebox Cloud, Motivebox API
- **Tagline:** *A home for creative possibilities.*
- **Copywriting Rules (Hard Gate):**
  - Never use em dashes (`—`) in UI copy. Use commas, periods, colons, or parentheses.
  - Never use generic AI buzzwords (*AI-Powered, Revolutionary, Next-Generation, Seamless, Cutting-Edge, Effortless, Ultimate*).
  - Never use generic CTAs (*Get Started, Learn More, Try Now, Explore*). Use action-specific labels (*Open Motivebox Studio, Inspect Live Scene, Play Preview, Render MP4*).
  - Never invent statistics, testimonials, or unverified compliance badges.

---

## 3. Purpose Log (Every Visual Technique Justified)

Every visual technique used in Motivebox passes the purpose test:

| Technique | Where Used | Written Purpose |
|---|---|---|
| **Dark default + Light toggle** | Global (`data-theme="dark" \| "light"`) | Video editors judge color and contrast against a low-glare dark canvas; creators reading docs or working in bright daylight can switch to warm paper light mode without broken styles. |
| **Single atmospheric radial gradient** | Behind the `/` hero 9:16 stage only (1 instance) | Separates the vertical video frame from the dark backdrop and establishes focal depth without washing the page in neon. |
| **Subtle backdrop blur (`backdrop-filter: blur(12px)`)** | Fixed top navigation bar on `/` only (1 element) | Preserves legibility of navigation links as editorial sections scroll underneath, staying strictly within the 1-2 element dose cap. |
| **Italic serif emphasis word** | One word per display headline on `/` (`Instrument Serif`) | Introduces editorial craft and human storytelling warmth inside a technical production tool, breaking generic SaaS sans-serif sameness. |
| **Tabular monospace readouts** | Timecodes, frame counters, LUFS, IDR pricing, scroll telemetry | Keeps live-updating numbers horizontally stable without jitter and signals precision instrumentation. |
| **Pinned scroll stage (`320svh`)** | `#stage` section on `/` desktop | Lets visitors scrub real Remotion frames and inspect the 4-stage pipeline simply by scrolling, proving the engine live rather than showing static mockups. |
| **Hairline 1px borders** | Studio panes, timeline tracks, inspector rows | Defines spatial boundaries cleanly at high information density without heavy drop shadows or nested cards. |
| **Selective elevation shadow** | Floating `Cmd+K` Co-Editor dialog and Radix popovers only | Signals a temporary modal layer above the editing canvas. Never applied to regular cards or buttons. |
| **Strict radius hierarchy** | `6px` controls, `10px` panels, `16px` stage frames, `999px` playhead/toggles | Distinguishes interactive buttons from structural containers and media frames; never makes every element a pill. |

---

## 4. Color System

Palette is intentionally restricted to **cool ink neutrals**, **warm paper light neutrals**, **1 core brand accent (Motive Cerulean)**, and **semantic feedback colors** (success emerald, warning amber, danger rose). All foreground/background pairs meet or exceed **WCAG AA (4.5:1 normal text, 3:1 large text)**.

### Dark Theme (Default, Studio Editing Room)
| Token | Hex | Contrast on Canvas | Role |
|---|---|---|---|
| `--mb-bg-canvas` | `#090B0E` | — | Primary editing canvas and page backdrop |
| `--mb-bg-surface` | `#10141A` | — | Elevated panels, timeline deck, inspector |
| `--mb-bg-elevated` | `#161C24` | — | Hover states, modal surfaces, active track rows |
| `--mb-bg-inset` | `#06080B` | — | Input fields, 9:16 stage well, code/DSL boxes |
| `--mb-ink-primary` | `#F3F5F8` | 17.8:1 | Headlines, primary labels, active tabs |
| `--mb-ink-secondary` | `#A2AEBE` | 8.2:1 | Body copy, descriptions, secondary controls |
| `--mb-ink-muted` | `#748296` | 4.9:1 | Captions, mono metadata, inactive tab labels |
| `--mb-border-subtle` | `rgba(243, 245, 248, 0.08)` | — | Structural hairlines |
| `--mb-border-strong` | `rgba(243, 245, 248, 0.16)` | — | Focused inputs, active stage frame |
| `--mb-brand-primary` | `#38BDF8` | 9.9:1 | Primary accent, playhead, active highlights |
| `--mb-brand-deep` | `#0284C7` | 4.8:1 | High-contrast solid button fill with `#FFFFFF` text |
| `--mb-brand-soft` | `rgba(56, 189, 248, 0.12)` | — | Active row tint, selected scene highlight |
| `--mb-success` | `#34D399` | 10.7:1 | Online status, valid DSL, passed render |
| `--mb-warning` | `#FBBF24` | 11.4:1 | Unsaved changes, cost alerts |
| `--mb-danger` | `#F87171` | 6.8:1 | Validation errors, destructive confirmation |

### Light Theme (Warm Paper Editorial)
| Token | Hex | Contrast on Canvas | Role |
|---|---|---|---|
| `--mb-bg-canvas` | `#F7F6F2` | — | Warm paper backdrop |
| `--mb-bg-surface` | `#FFFFFF` | — | Clean elevated panels and inspector |
| `--mb-bg-elevated` | `#EEEDE8` | — | Hover states and secondary fills |
| `--mb-bg-inset` | `#E8E6DF` | — | Input wells and recessed track lanes |
| `--mb-ink-primary` | `#11161F` | 16.9:1 | Headlines and primary labels |
| `--mb-ink-secondary` | `#46505E` | 7.6:1 | Body copy and descriptions |
| `--mb-ink-muted` | `#5C6776` | 5.2:1 | Captions and metadata |
| `--mb-border-subtle` | `rgba(17, 22, 31, 0.09)` | — | Structural hairlines |
| `--mb-border-strong` | `rgba(17, 22, 31, 0.20)` | — | Focused borders |
| `--mb-brand-primary` | `#0369A1` | 5.9:1 | Primary links, active tabs, accents on light |
| `--mb-brand-deep` | `#0369A1` | 5.9:1 | Primary CTA button fill with `#FFFFFF` text |
| `--mb-brand-soft` | `rgba(3, 105, 161, 0.10)` | — | Active selection tint |
| `--mb-success` | `#047857` | 5.4:1 | Online status and valid checks |
| `--mb-warning` | `#B45309` | 5.0:1 | Cost alerts and warnings |
| `--mb-danger` | `#B91C1C` | 6.2:1 | Errors and destructive actions |

---

## 5. Typography System

- **Display Sans (`--font-display`):** `Instrument Sans Variable` (weights 500-700, tight tracking `-0.03em` on headlines). Architectural, crisp, built for creative tooling.
- **Display Serif Accent (`--font-serif`):** `Instrument Serif` (italic, weight 400, tracking `-0.01em`). Strictly **one word per display headline** on `/`.
- **UI & Body (`--font-sans`):** `Geist Variable` (weights 400-600). High legibility at 13px-16px across dense Studio controls and long-form Indonesian/English copy.
- **Telemetry & Mono (`--font-mono`):** `IBM Plex Mono` (weights 400-600, `font-variant-numeric: tabular-nums`). Used for frame numbers, timecodes, LUFS meters, IDR credit amounts, and JSON DSL keys. Never used for giant marketing headlines.

### Type Scale
- **Hero Display (`/`):** `clamp(2.5rem, 5.2vw, 4.75rem)`, line-height `1.02`, tracking `-0.035em`
- **Section Heading (`/`):** `clamp(1.85rem, 3.2vw, 3rem)`, line-height `1.08`, tracking `-0.03em`
- **Studio Panel Title (`/studio`):** `0.8125rem` (13px), weight 600, tracking `-0.01em`
- **Body Editorial (`/`):** `1.0625rem` (17px), line-height `1.6`, max measure `60ch`
- **Studio Control Label (`/studio`):** `0.75rem` (12px), weight 500
- **Mono Readout:** `0.6875rem` (11px), `tabular-nums`

---

## 6. Frontend Architecture & Primitives

- **Framework:** React 19 + TypeScript 5.8 + Vite 6
- **Styling Engine:** Tailwind CSS v4 (`@tailwindcss/vite`) with semantic CSS custom properties mapped inside `@theme` so dark/light themes switch instantaneously via `data-theme`.
- **Accessible Primitives:** Radix UI (`@radix-ui/react-tabs`, `@radix-ui/react-switch`, `@radix-ui/react-tooltip`, `@radix-ui/react-dialog`) for keyboard navigation, roving tabindex, Escape dismissal, and screen-reader roles.
- **Scroll Choreography (`/` only):** Single `requestAnimationFrame` loop powered by `Lenis` (`lerp: 0.09`), driving pinned stage progress directly via DOM refs without triggering React re-renders mid-scroll. Automatically disables smoothing and ambient motion when `prefers-reduced-motion: reduce` is active.
- **Live Composition Engine:** `@remotion/player` rendering `@motivebox/compositions` (`MotiveboxComposition`) backed by `@motivebox/contracts` (`SceneDocumentV1`).

---

## 7. Layout, Responsive Breakpoints & Touch Targets

- **Breakpoints:**
  - Mobile: `< 768px` (verified at `390x844`)
  - Tablet / Small Laptop: `768px - 1199px` (verified at `768x1024`)
  - Desktop: `>= 1200px` (verified at `1280x800` and `1440x900`)
- **Overflow Rule:** `html, body { overflow-x: clip; }` (never `overflow: hidden` on ancestors of `position: sticky`). Zero horizontal page overflow at every viewport.
- **Touch Targets:** Every interactive button, tab, link, and toggle meets a minimum `44x44px` hit target on mobile (`< 768px`) and at least `32px` height in dense desktop Studio toolbars.
- **Keyboard & Focus:** Every interactive element uses native `<button>`, `<a>`, `<input>`, `<select>`, or Radix primitives with `cursor: pointer` and a visible `2px solid var(--mb-brand-primary)` `:focus-visible` outline.

---

## 8. Motion Guidelines

- **Homepage (`/`):** `MOTION 3`. One pinned scroll-scrubbed stage (`#stage`) plus restrained one-shot entrance reveals (`0.75s cubic-bezier(0.16, 1, 0.3, 1)`, never replaying upward). Elements inside the pinned stage are driven purely by scroll progress and never carry conflicting CSS transitions.
- **Studio (`/studio`):** `MOTION 1`. Immediate, crisp `120ms ease-out` state transitions for hover, active selection, and tab switching. Zero decorative bounce, float, or parallax.
- **Reduced Motion:** Under `@media (prefers-reduced-motion: reduce)`, Lenis smoothing turns off, reveal targets render immediately visible, and the pinned stage remains directly navigable via standard scrolling.
