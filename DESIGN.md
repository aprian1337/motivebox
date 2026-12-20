# MOTIVEBOX Design System (v7.0)

**Brand:** MOTIVEBOX  
**Tagline:** Make ideas move.  
**Primary Identity:** Cyan & Ocean Blue  
**Themes:** Light, Dark, and System preference (persisted across `/` and `/studio`).

---

## 1. Brand Palette & Semantic Tokens

Motivebox uses a deep ocean navy dark environment and a cool-white blue-gray light environment, anchored by a luminous cyan-to-ocean accent reserved strictly for primary actions, active states, and focal highlights.

### Dark Mode (Deep Ocean Navy)
| Semantic Token | Hex / Value | Role |
|---|---|---|
| `--mb-bg-canvas` | `#050D1A` | Deep navy page and workstation backdrop |
| `--mb-bg-surface` | `#0A1628` | Sidebar rail, header, primary cards, inspector |
| `--mb-bg-elevated` | `#10223A` | Elevated panels, hover surfaces, nested cards |
| `--mb-bg-inset` | `#071120` | Inputs, timeline deck, recessed wells |
| `--mb-border-subtle` | `rgba(148, 210, 255, 0.12)` | Crisp ocean-tinted structural hairlines |
| `--mb-border-strong` | `rgba(56, 189, 248, 0.28)` | Active frames, focused inputs |
| `--mb-ink-primary` | `#F1F7FF` | Display headings and primary labels (16.8:1) |
| `--mb-ink-secondary` | `#94ADC9` | Subheadlines and body copy (7.6:1) |
| `--mb-ink-muted` | `#647E9E` | Captions, timecodes, metadata (4.6:1) |
| `--mb-brand-cyan` | `#22D3EE` | Headline accent (`move.`), playhead, active icons |
| `--mb-brand-ocean` | `#0284C7` | Ocean blue depth and gradient stop |
| `--mb-cta-grad` | `linear-gradient(135deg, #22D3EE 0%, #0EA5E9 52%, #0284C7 100%)` | Selective primary CTA fill |

### Light Mode (Cool White & Mist Blue)
| Semantic Token | Hex / Value | Role |
|---|---|---|
| `--mb-bg-canvas` | `#F6FAFF` | Cool white page backdrop |
| `--mb-bg-surface` | `#FFFFFF` | Pure white elevated cards, panels, sidebar |
| `--mb-bg-elevated` | `#EEF5FC` | Subtle ice-blue hover and selected rows |
| `--mb-bg-inset` | `#F0F6FC` | Input wells and recessed timeline track |
| `--mb-border-subtle` | `rgba(15, 42, 74, 0.10)` | Subtle blue-gray hairlines |
| `--mb-border-strong` | `rgba(2, 132, 199, 0.28)` | Focused controls and active frames |
| `--mb-ink-primary` | `#0B192C` | Deep ocean ink headings (16.4:1) |
| `--mb-ink-secondary` | `#475D78` | Body copy and descriptions (6.5:1) |
| `--mb-ink-muted` | `#647A96` | Metadata and timestamps (4.6:1) |
| `--mb-brand-cyan` | `#0891B2` | High-contrast cyan accent on light (4.6:1+) |
| `--mb-brand-ocean` | `#0284C7` | Ocean blue accent and links |
| `--mb-cta-grad` | `linear-gradient(135deg, #06B6D4 0%, #0EA5E9 55%, #0284C7 100%)` | Primary CTA fill with `#FFFFFF` text |

---

## 2. Selective Gradients & Glassmorphism

- **Selective Gradients:** Applied ONLY to the hero atmospheric composition, the brand `M` mark, primary CTA buttons (`Start creating`, `Generate` / `Export MP4`), generation progress bars, and the featured pricing callout highlight. Never applied to regular cards or backgrounds.
- **Selective Glassmorphism:** Applied ONLY to the top navigation bar, floating hero Play overlay, studio floating overlays, and the command/prompt bar (`backdrop-filter: blur(14px)` with translucent ocean-tinted fill and hairline border). Never turns the entire interface into glass.

---

## 3. Typography & Hierarchy

- **Primary Typeface:** `Geist Variable` across all display headings, navigation, body copy, and UI controls.
- **Monospace:** `Geist Mono Variable` strictly for timecodes (`00:00 / 00:15`), frame counters, resolution badges, and IDR pricing.
- **Scale:**
  - Hero Display: `clamp(2.75rem, 5.2vw, 4.5rem)`, weight `700`, line-height `1.04`, tracking `-0.035em`.
  - Section Heading: `clamp(1.75rem, 3vw, 2.65rem)`, weight `600`, line-height `1.1`, tracking `-0.025em`.
  - Body Copy: `1rem` (`16px`), line-height `1.6`.
  - Studio Controls: `0.8125rem` (`13px`)–`0.875rem` (`14px`), weight `500`.

---

## 4. Studio Architecture & Generation States

The Studio (`/studio`) is dedicated creative-production software organized into 4 functional zones:
1. **Left Navigation Sidebar:** Brand mark, workspace links (`Studio`, `Story & Voice`, `Identity & Cast`, `Costs`), Studio Pass card, and Light/Dark/System theme toggle.
2. **Workspace Header:** `My Workspace > [Project]` breadcrumb, Undo/Redo, Preview toggle, and primary Cyan-to-Ocean `Export MP4` CTA.
3. **Center Creative Canvas + Timeline + Docked Prompt Composer:** Scene thumbnail strip, generous centered live `@remotion/player` monitor, filmstrip timeline with cyan playhead, and bottom prompt composer (`Describe what you want to create or edit...` + `Refine` + `Generate`).
4. **Right Contextual Inspector:** Tabbed `Scene`, `Style`, `Captions`, and `Audio` controls.

Every async job displays explicit state feedback: **Idle**, **Queued**, **Generating** (with cyan progress bar), **Completed**, **Failed** (with retry action), **Retrying**, and **Empty**.

---

## 5. Accessibility & Responsive Standards

- WCAG AA contrast (`>= 4.5:1` body, `>= 3:1` large text and UI controls) in both Light and Dark themes.
- Full keyboard navigation, visible cyan focus rings, `prefers-reduced-motion` support, `>= 44x44px` mobile touch targets, and `0px` horizontal overflow across `390px`, `768px`, and `1440px`.
