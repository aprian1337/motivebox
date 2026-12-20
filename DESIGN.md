# MOTIVEBOX Design System (v6.0)

Flagship commercial video studio design system for Motivebox (`motivebox.aprian1337.dev`) and Motivebox Studio (`/studio`). Synthesized from live visual analysis of OpusClip (`opus.pro`), Kling AI (`kling.ai`), and CapCut (`capcut.com`) combined with `ui-ux-pro-max`, `uizze-ui`, `antislop`, `scrolltide-ai-studio`, and `elayadesign/ai-design-skills`.

---

## 1. Visual Philosophy

Motivebox looks and feels like a **flagship commercial video production platform**, not an indie developer wireframe:
- **High-Contrast Monochrome Authority + Single Studio Accent:** Pitch-black `#000000` canvas paired with `#111216` dark studio surfaces and **solid `#FFFFFF` primary pill CTAs** (with `#09090B` ink) on dark mode; crisp `#FFFFFF` canvas paired with `#F5F6F8` surfaces and **solid `#0B0B0F` primary pill CTAs** (with `#FFFFFF` ink) on light mode. **Motive Cerulean (`#38BDF8` dark / `#0284C7` light)** serves strictly as the active studio instrument accent (playhead, active scene border, live spotlight aura).
- **Atmospheric Stage Depth (Purpose-Tested):** One restrained radial cerulean spotlight sits behind the hero cinema showcase frame to separate the live 9:16 stage from the pitch-black ground, echoing OpusClip's studio framing without neon clutter.
- **Video-Native Product Metaphors:** Real Remotion compositions, staggered multi-scene vertical frames, an interactive filmstrip timeline scrubber, a tactile `Raw Script | Animated Scene` split-comparison slider, a numbered `01`-`04` interactive capability stage, and a horizontal template reel.
- **100% English Flagship Copy:** Crisp, creator-focused English across every navigation item, headline, studio control, pricing tier, and FAQ. Zero em dashes, zero AI buzzwords, zero developer jargon on the homepage.

---

## 2. Color Tokens

### Dark Mode (Default — Cinema Editing Room)
| Token | Value | Usage |
|---|---|---|
| `--mb-bg-canvas` | `#000000` | Primary backdrop and studio void |
| `--mb-bg-surface` | `#111216` | Showcase frames, panels, drawers |
| `--mb-bg-elevated` | `#181A20` | Interactive cards, track lanes, inputs |
| `--mb-bg-inset` | `#0A0B0E` | Recessed wells, timeline track |
| `--mb-border-subtle` | `rgba(255, 255, 255, 0.09)` | Hairline structural borders |
| `--mb-border-strong` | `rgba(255, 255, 255, 0.18)` | Active frames and focused controls |
| `--mb-ink-primary` | `#FFFFFF` | Headlines and primary labels |
| `--mb-ink-secondary` | `#A1A6B3` | Subheadlines and body copy |
| `--mb-ink-muted` | `#6E7485` | Timestamps and metadata |
| `--mb-cta-bg` | `#FFFFFF` | Primary CTA fill (solid high-contrast pill) |
| `--mb-cta-ink` | `#09090B` | Primary CTA text (20:1 contrast) |
| `--mb-brand-primary` | `#38BDF8` | Active playhead, selection ring, focus cue |

### Light Mode (Luminous Consumer Studio — CapCut Parity)
| Token | Value | Usage |
|---|---|---|
| `--mb-bg-canvas` | `#FFFFFF` | Crisp studio canvas |
| `--mb-bg-surface` | `#F5F6F8` | Elevated cards and showcase chrome |
| `--mb-bg-elevated` | `#ECEEF2` | Hover states and nested panels |
| `--mb-bg-inset` | `#FFFFFF` | Recessed wells and inputs |
| `--mb-border-subtle` | `rgba(11, 11, 15, 0.09)` | Hairline borders |
| `--mb-border-strong` | `rgba(11, 11, 15, 0.18)` | Focused controls |
| `--mb-ink-primary` | `#0B0B0F` | Primary headlines and labels |
| `--mb-ink-secondary` | `#4B5162` | Body copy |
| `--mb-ink-muted` | `#6B7280` | Metadata |
| `--mb-cta-bg` | `#0B0B0F` | Primary CTA fill (solid black pill) |
| `--mb-cta-ink` | `#FFFFFF` | Primary CTA text (19.5:1 contrast) |
| `--mb-brand-primary` | `#0284C7` | Active playhead and accent focus |

---

## 3. Typography, Icons & Motion

- **Typeface:** `Geist Variable` across all display and UI surfaces; `Geist Mono Variable` strictly for timecodes, frame numbers, LUFS levels, and tabular IDR amounts.
- **Icons:** Phosphor Icons (`@phosphor-icons/react`) at uniform stroke weight.
- **Motion:** Weighted deceleration `cubic-bezier(0.22, 1, 0.36, 1)` (`500ms` layout, `300ms` hover/color), `prefers-reduced-motion` respected everywhere.
- **Responsive Standards:** Verified at `1440x900` (desktop) and `390x844` (mobile) with `0px` horizontal overflow and `>= 44x44px` mobile touch targets.
