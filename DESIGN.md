# Motivebox Design System (v10)

**Product:** Motivebox Studio  
**Tagline:** A complete desk for short-form production.  
**Design direction:** Editorial Creative Technology × Premium Creative Workstation.  
**Brand:** Cobalt Signal.  
**Themes:** Light, Dark, and System.  
**Default theme preference:** System. Respect an explicit saved Light or Dark choice.

This is the single source of truth for visual decisions. Do not introduce a second palette, type system, radius scale, or component language in agent instructions or feature CSS.

## 1. Art direction

Motivebox should feel like a working edit suite with the judgement of an independent print studio: tactile, direct, visually authored, and exact where the work gets dense. Distinctive, not decorative. Premium, not generic.

- Homepage: editorial storytelling, confident typography, asymmetrical composition, generous negative space, real product media.
- Studio: a focused creative workstation. Canvas, timeline, scene structure, and inspector are the product; avoid admin-dashboard patterns.
- Give each section a clear visual rhythm. Do not turn every content group into a rounded card.
- Use borders and tonal shifts before shadows. Avoid nested cards, excessive pills, glow, neon outlines, decorative gradients, and glass panels.
- Motion should communicate state or hierarchy, not decorate empty space.

### Antislop liveliness dials

- **Homepage:** ENERGY 3 / RHYTHM 3 / MOTION 2. The opening uses a decisive editorial statement and asymmetric product proof; later sections change composition to keep the story moving. Motion is reserved for the live product preview and restrained reveal feedback.
- **Studio:** ENERGY 2 / RHYTHM 2 / MOTION 1. The editing surface stays calm and information-dense; variation comes from the distinct jobs of the canvas, timeline, story, identity, and cost ledger. Motion is limited to playback and direct interaction feedback.
- **Identity motif:** the edit mark. A precise vertical rule, frame index, or trim edge marks the active workspace or selected creative object. Use these only to locate the user's attention.
- **Design Read:** homepage as an experience for creators who need repeatable visual storytelling; Studio as an operational creative workstation for building, refining, and exporting those stories.

## 2. Color system

### Dark — Cool Carbon
| Token | Value | Role |
|---|---|---|
| Canvas | #101317 | Main app background |
| Surface | #171C22 | Work areas and panels |
| Elevated | #20272F | Selected / hover surfaces |
| Inset | #0C0F13 | Inputs, preview wells |
| Primary ink | #F2F4F6 | Main text |
| Secondary ink | #A7B0BA | Supporting text |
| Muted ink | #82909D | Metadata with WCAG AA contrast on common dark surfaces |
| Border | rgba(205,218,230,.11) | Structural separators |
| Cobalt Signal | #718BFF | Primary action and active state |
| Secondary signal | #A8B4E8 | Secondary signal / timeline playhead |

### Light — Alabaster
| Token | Value | Role |
|---|---|---|
| Canvas | #F5F7FA | Main app background |
| Surface | #FFFFFF | Work areas and panels |
| Elevated | #EEF2F5 | Selected / hover surfaces |
| Inset | #E9EDF1 | Inputs, preview wells |
| Primary ink | #171C22 | Main text |
| Secondary ink | #4D5965 | Supporting text |
| Muted ink | #5B6875 | Metadata with WCAG AA contrast on common light surfaces |
| Border | rgba(25,39,52,.11) | Structural separators |
| Cobalt Signal | #3657D6 | Primary action and active state |
| Secondary signal | #A8B4E8 | Secondary signal / timeline playhead |

Color rules:
- Accent is a functional signal, not a background theme. Use it for primary actions, active selection, focus, and meaningful progress.
- No full-screen blue/purple gradients, neon glow, or cyan text as a default. cobalt accent is reserved for action and selection, not sprayed across decoration.
- Keep preview media neutral and true to the actual creative content.
- Validate WCAG AA contrast for text and controls in both themes.

## 3. Typography

- **Display / interface headings:** Archivo variable. Use its width axis for compact, assertive headlines; avoid fake italic emphasis.
- **UI / body:** IBM Plex Sans. Keep dense controls and long-form copy legible with real weights, not synthetic bold.
- **Technical metadata:** IBM Plex Mono, reserved for timecodes, frame counts, IDs, and numeric telemetry.
- Avoid using serif for dense controls or long body copy.
- Headings use tight tracking and clear scale contrast; do not make every heading oversized or bold.

## 4. Shape, spacing, and depth

- Radius scale: 5 / 8 / 12 / 16 / 22px. Use small radii for controls, medium for functional panels, large only for major media surfaces.
- Prefer 1px separators and surface contrast over shadows.
- Shadows are reserved for floating controls, menus, and important overlays.
- Glass is limited to a small number of floating controls. Navigation should remain legible and calm.
- Use consistent spacing, but do not force every section into identical grids.

## 5. Studio workstation

The Studio is a creative production workstation, not an admin dashboard.

- Keep the editing canvas visually dominant.
- Scene navigation, timeline, preview, and inspector should read as distinct tools, not a stack of cards.
- Use monospace only for timecodes and technical values.
- Selected scene and playhead states must be clear without glowing effects.
- Keep all real states: loading, empty, queued, generating, completed, failed, retrying.
- Preserve keyboard access, visible focus, reduced-motion support, and mobile usability.

## 6. Homepage

- The hero pairs a clear product promise with one authentic, interactive edit-suite preview. Show scene structure, preview, inspector context, and timeline as one coherent workspace—not a collage of floating device cards.
- The workflow is a quiet four-step sequence; use numbering and alignment instead of icon tiles.
- Show scene formats as finished creative outputs in an editorial gallery. Keep the content visible and the frames secondary.
- Explain capabilities through one selectable feature list and one contextual preview surface, not a grid of feature cards.
- Present Studio Pass and PAYG as calm, comparable pricing columns with clear inclusions. No gradient hero plan or decorative popularity badges.
- FAQs are simple disclosure rows. The closing action is typographic and left-aligned, not another rounded promotional card.
- Reuse the product's cobalt accent only for actions, active states, and meaningful signals. Keep the rest of the page on quiet carbon/alabaster surfaces.

## 7. Accessibility and responsive behavior

- WCAG AA contrast for text and controls.
- Full keyboard navigation and visible focus indicators.
- Respect `prefers-reduced-motion`.
- Touch targets at least 44px where practical.
- No horizontal overflow at 390px, 768px, and 1440px.
