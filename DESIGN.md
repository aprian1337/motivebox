# MOTIVEBOX Design System v8.0: "Editing Bay"

Tagline: **Make ideas move.** Direction: Experimental Creative Minimalism, editorial creative technology meeting a premium creative workstation.

## 1. Direction selection

| | A. Contact Sheet (paper, serif-led) | B. Editing Bay (graphite, timeline motifs) | C. Swiss Poster (mono-heavy) |
|---|---|---|---|
| Distinctiveness | High, but serif italics are a cliche | High, matches the product | Medium, reads as developer tool |
| Product identity | Weak for video | Strong: frames, sequence, timecode | Moderate |
| Studio usability | Light-only bias | Canvas dominant, long-session comfort | Dense, tiring |
| Scalability | Hard in dark | Both themes natural | Limited |

**Chosen: B, Editing Bay.** Frames, sequence and timecode are real product concepts, so the motifs are purposeful and not decoration.

## 2. Principles
1. Neutrals carry the interface. Cyan is a signal: primary action, live state, selection, the word "move."
2. The canvas is the hero. Chrome recedes, hairlines replace boxes.
3. Type does the art direction. Large, tight, confident headings against small mono metadata.
4. Motifs are functional: frame numbers (F 024), timecode (TC), ruler ticks, ghost-frame trail.
5. No glow, no blobs, no decorative 3D.

## 3. Color tokens (CSS variables in `apps/studio/src/styles/app.css`)
| Token | Dark (graphite) | Light (paper) |
|---|---|---|
| canvas | `#0e0f11` | `#f4f2ee` |
| surface | `#151619` | `#fbfaf8` |
| elevated | `#1c1e22` | `#ebe9e4` |
| inset | `#0a0b0c` | `#eceae5` |
| stage (video backdrop, both themes) | `#0b0c0e` | `#0e0f11` |
| ink | `#ecedef` | `#121316` |
| ink-secondary | `#a1a5ab` | `#51555c` |
| ink-muted (WCAG AA >= 5.1:1) | `#8a9099` | `#5c6068` |
| line | white 9% | ink 12% |
| line-strong | white 20% | ink 30% |
| accent (signal / display / 2px bars) | Cyan `#22d3ee` | Ocean `#0891b2` |
| accent-text (normal-size accent copy, >= 5.1:1) | `#67e0f2` | `#0b6983` |
| primary CTA | cyan fill, near-black ink | near-black fill, paper ink |
| success / warning / danger | `#34d399` / `#fbbf24` / `#f87171` | `#059669` / `#b45309` / `#dc2626` |

Gradients: only the featured pricing plan (deep teal, `#0e7490` to `#0a4656`). Glass: nav bar, hero play control, command menu only.

## 4. Typography
- Display: Instrument Sans Variable, weight 600, tracking -0.03 to -0.055em, leading 0.9 to 1.05. Hero `clamp(3.6rem, 10.5vw, 9.5rem)`.
- Body/UI: Geist Variable, 14 to 16px, leading 1.6.
- Metadata: Geist Mono, 11 to 12px, for frame numbers, timecode, ids.
- Max 2 weights per view (500, 600). No all-caps paragraphs; caps only for short badges.

## 5. Spacing, radius, layout
- 4px base grid. Sections use 80 to 112px vertical rhythm. Page max width 1360px.
- Radius: 2px buttons and frames, 4 to 6px inputs and panels. No pill buttons, no radius above 8px.
- Compositions must differ per section: headline-over-sequence hero, staggered timeline, uneven contact sheet, accordion plus preview, pricing table, FAQ, full-bleed closing.

## 6. Surfaces, borders, elevation
Hairline 1px borders instead of cards. One shadow token for the live preview frame only. Never nest bordered boxes.

## 7. Components
- **Primary button**: solid `.mb-cta-primary`, 2px radius, 46px min height on marketing, 36px in Studio.
- **Secondary**: underlined text link with `decoration-line-strong`, hover decoration accent.
- **Inputs**: inset fill, 1px line, focus ring 2px accent.
- **Nav**: 64px glass bar, wordmark left, 4 links, theme toggle, Studio, Start creating.
- **Studio**: 204px rail (active = elevated fill + 2px accent inset bar), scene list, dominant canvas on `stage` color, 296px properties panel, transport + sequence strip below canvas.
- **Dialogs and command menu**: Radix, glass panel allowed, same radius rules.

## 8. Motion
Reveal on scroll: 24px rise, 650ms ease-out, staggered 60ms. Hero preview is the only live Remotion Player (max 1 per page). `prefers-reduced-motion` disables reveals.

## 9. Responsive
Breakpoints 390 / 768 / 1024 / 1440. Mobile: stacked hero, drawer nav, 44px targets, Studio tab nav. Zero horizontal overflow is a release gate.

## 10. Accessibility
Body contrast at least 4.5:1 in both themes, visible focus ring, skip link, aria labels on icon buttons, keyboard-operable accordions and dialogs.

## 11. Do and Don't
- Do use `F 024` and `TC 00:00:15` style metadata. Don't invent stats.
- Do let one cyan element per viewport carry emphasis. Don't tint every icon cyan.
- Do use hairline rules between content. Don't wrap each item in a rounded card.
- Do keep copy in English with no em dashes. Don't use "Get Started" or "Learn more".
