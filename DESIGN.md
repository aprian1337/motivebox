# MOTIVEBOX Design System (v5.0)

Commercial creative studio design system for Motivebox (`motivebox.aprian1337.dev`) and Motivebox Studio (`/studio`), anchored to real pro video studio benchmarks (OpusClip, Kling AI, CapCut Web, HeyGen, Ayclip, Refs.gallery Studio) and `elayadesign/ai-design-skills` (`landing-page-design` + `figma-designer`).

---

## 1. Strategic & Visual Direction

Motivebox is a **commercial animated storytelling studio**, not a developer documentation site. Every screen speaks directly to content creators, channel owners, and small production teams.

- **Homepage (`/`):** High-contrast obsidian dark showcase (`#000000` canvas, `#181818` studio frames, crisp `#FFFFFF` primary typography) with clean Light Mode parity (`#FFFFFF` canvas, `#F5F5F7` frames). Leads with a clear creator promise, an interactive story prompt launch bar, and a full-width live interactive studio preview window.
- **Studio Workstation (`/studio`):** CapCut Web / OpusClip grade nonlinear editing (NLE) interface: compact 52px top bar, 56px vertical left tool rail, collapsible tool drawer, generous centered portrait/landscape monitor, true multi-track bottom timeline (Visual Scenes, Captions, Audio), and structured right property inspector.

---

## 2. Two-Layer Color Architecture

All surfaces are **strictly flat** (zero background gradients, zero neon glow stacking, zero dot-grid textures). One brand accent below 80% saturation: **Motive Cerulean**.

### Dark Theme (Default)
| Semantic Role | Hex | Usage |
|---|---|---|
| `Surface/Canvas` | `#000000` | Page and workstation void backdrop |
| `Surface/Primary` | `#181818` | Studio frames, NLE panels, cards, floating nav |
| `Surface/Elevated` | `#1F1F1F` | Nested interactive modules, timeline deck |
| `Surface/Hover` | `#272727` | Hover states, form inputs, unselected chips |
| `Border/Subtle` | `#272727` | 4-sided container borders and hairline dividers |
| `Border/Strong` | `#313131` | Active frames, focused inputs |
| `Text/Primary` | `#FFFFFF` | Headings, active labels, primary values |
| `Text/Secondary` | `#A1A1AA` | Subheadlines, body copy, secondary controls |
| `Text/Muted` | `#71717A` | Captions, timestamps, metadata |
| `Action/Primary` | `#2B8AE3` | Primary buttons, active playhead, selected state |
| `Action/Primary-Hover` | `#1D76CC` | Primary button hover (`#FFFFFF` text >= 4.7:1) |
| `Semantic/Success` | `#22C55E` | Online runtime, synced captions, valid render |
| `Semantic/Warning` | `#EAB308` | Unsaved draft warnings, cost notices |
| `Semantic/Error` | `#EF4444` | Validation failures, destructive confirmation |

### Light Theme
| Semantic Role | Hex | Usage |
|---|---|---|
| `Surface/Canvas` | `#FFFFFF` | Clean studio paper backdrop |
| `Surface/Primary` | `#F5F5F7` | Studio frames, NLE panels, cards |
| `Surface/Elevated` | `#EBEBEF` | Nested modules, hover pills |
| `Surface/Hover` | `#E2E2E8` | Hover states, active chips |
| `Border/Subtle` | `#E4E4E7` | 4-sided container borders |
| `Border/Strong` | `#D4D4D8` | Active frames and focused inputs |
| `Text/Primary` | `#09090B` | Headings and primary labels |
| `Text/Secondary` | `#52525B` | Body copy and descriptions |
| `Text/Muted` | `#71717A` | Metadata and timestamps |
| `Action/Primary` | `#0B66B8` | Primary CTA fill (`#FFFFFF` text 5.9:1 AA) |
| `Action/Primary-Hover` | `#085296` | Hover state |

### Hero Text Gradient Exception
The **only** gradient permitted in the system is the subtle left-to-right text gradient on the Hero `Heading 1`:
- Dark mode: `#FFFFFF` to `#9B9B9B`
- Light mode: `#000000` to `#666666`

---

## 3. Typography System

- **Single Primary Typeface:** `Geist Variable` across the entire website and studio.
- **Numeric / Timecode Monospace:** `Geist Mono Variable` strictly for timecodes (`00:00:24`), frame counters, LUFS levels, and IDR prices.
- **Hard Rules:**
  - Zero italic fonts anywhere in the interface.
  - Maximum font weight is Semibold (`600`) or Bold (`700`); never `900` (ultra-bold).
  - Every text element uses a named Tailwind-scale text style (`heading-1` through `caption-5`).
  - Sentence case for headings and buttons.
  - Zero hyphens inside sentences, zero em dashes, zero periods in the Hero `Heading 1`.
  - Apply `text-wrap: balance` on headings and `text-wrap: pretty` on body copy so no orphaned single word sits alone on the last line.

### Named Text Styles (Tailwind Scale Only)
| Class | Size / Line Height | Weight | Role |
|---|---|---|---|
| `.heading-1` | `60px / 60px` (`text-6xl`) | `600` | Hero display headline |
| `.heading-2` | `48px / 48px` (`text-5xl`) | `600` | Tagline reveal and major section headings |
| `.heading-3` | `36px / 40px` (`text-4xl`) | `600` | Section titles |
| `.heading-4` | `30px / 36px` (`text-3xl`) | `600` | Feature showcase titles |
| `.heading-5` | `24px / 32px` (`text-2xl`) | `600` | Pricing and modal headers |
| `.title-2` | `18px / 28px` (`text-lg`) | `500` | Card and drawer headers |
| `.title-3` | `16px / 24px` (`text-base`) | `500` | Navigation links and item titles |
| `.title-4` | `14px / 20px` (`text-sm`) | `500` | Studio panel labels |
| `.body-3` | `16px / 24px` (`text-base`) | `400` | Primary editorial body copy |
| `.body-6` | `14px / 20px` (`text-sm`) | `400` | Secondary descriptions and FAQ answers |
| `.button-md` | `16px / 24px` (`text-base`) | `600` | Primary action buttons (`py-2 px-3` min) |
| `.button-sm` | `14px / 20px` (`text-sm`) | `600` | Header and compact studio buttons |
| `.caption-4` | `12px / 16px` (`text-xs`) | `500` | Timecodes, badges, form labels |

---

## 4. Spacing, Nested Radii & Borders

- **Strict Spacing Scale:** `0, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96` px.
- **Nested Radius Formula:** Whenever an inner element sits inside a rounded parent with gap < 32px, `inner radius = outer radius - gap` (for results > 2px). Example: `rounded-2xl` (16px) showcase frame with `p-2` (8px) padding contains `rounded-lg` (8px) inner panes.
- **Borders:** Full 4-sided borders on cards/panels or none at all. Never apply a single-side decorative stripe to a card.

---

## 5. Icons & Motion

- **Icon Family:** **Phosphor Icons** (`@phosphor-icons/react`) at consistent stroke weight across both `/` and `/studio`.
- **Motion Curve:** Weighted deceleration `cubic-bezier(0.22, 1, 0.36, 1)` (`500ms` layout/position, `300ms` color/opacity). Animate only `transform` and `opacity`. Respect `prefers-reduced-motion`.
- **Mandatory Tagline Reveal (`/`):** Mid-page large type section where each word transitions individually from 28% opacity to 100% opacity in reading order as the visitor scrolls (throttled via single `requestAnimationFrame`).

---

## 6. Responsive & Ship Standards

- **Desktop Container:** `1280px` max width (`max-w-7xl`) centered inside `1440px` viewport.
- **Mobile (`390px`):** `0px` horizontal overflow, primary CTA visible in the first screen, minimum `44x44px` touch targets, full-height mobile drawer navigation with staggered 60ms link entrances.
- **Accessibility & Ship Hygiene:** Skip-to-content link, visible `2px` focus rings on every interactive control, full state coverage (hover, active `scale(0.98)`, focus, disabled, loading, empty, error), Privacy and Terms dialogs (zero dead `#` links), branded favicon, and semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`).
