# Motivebox — Design Direction & UI Contract

**Status:** Active redesign brief  
**Product:** Motivebox Studio  
**Product category:** Creative production workspace for explainers and short-form video  
**Brand signal:** Cobalt  
**Scope:** Marketing website and the complete Studio experience  
**Rule:** This document is the single source of truth for visual and interaction decisions. If an installed skill, generated suggestion, or existing component conflicts with this document, follow this document unless the product owner explicitly changes it.

---

## 1. Product truth

Motivebox helps a creator take an explainer video from idea to finished export in one connected production workflow. The product includes:

- Script and story development.
- Scene planning and storyboard.
- Voice and narration.
- Brand identity and visual direction.
- Captions and styling.
- Production cost visibility.
- Preview, timeline editing, rendering, and export.

Do not imply capabilities that do not exist in the repository. Inspect the actual application and use real screens, real states, and real sample-project content as product proof. Never invent customer logos, testimonials, adoption numbers, performance claims, prices, guarantees, integrations, or AI capabilities.

The interface should make the workflow and the creative output understandable immediately. Motivebox is not a generic AI wrapper, analytics dashboard, template marketplace, or project-management clone.

## 2. Design objective

Create a distinctive, credible creative tool with the visual confidence of a well-made independent creative product and the clarity of excellent software.

The result must be:
- **Recognizable:** has a visual point of view, not a theme assembled from common SaaS patterns.
- **Product-led:** show the actual work being made and the controls that make it.
- **Purposeful:** every visual element supports hierarchy, orientation, editing, or comprehension.
- **Coherent:** homepage and Studio feel like the same product, while serving different jobs.
- **Calm under complexity:** dense editing surfaces remain legible and efficient.
- **Responsive:** designed deliberately for desktop, tablet, and mobile rather than merely shrunk.

Avoid the familiar AI-generated landing page recipe: giant centered gradient headline, floating glass cards, glowing blobs, random decorative orbs, three identical feature cards, fake dashboard mockups, generic icon tiles, excessive pills, and meaningless scroll animations. Do not replace these with another generic recipe.

Do not make arbitrary aesthetic choices to appear creative. Establish a clear direction from product needs and inspected references, then apply it consistently.

## 3. Reference research

Inspect the current, live official pages before making design decisions. Do not rely on memory, screenshots from search snippets, or generic summaries. Record what you actually inspected and the specific patterns worth transferring.

### Primary references

1. **Descript** — https://www.descript.com/  
   Study how it explains an end-to-end creative workflow, connects product promise to product evidence, and varies section composition. Transfer the clarity of the workflow narrative, not its brand styling or copy.

2. **Linear** — https://linear.app/  
   Study typographic hierarchy, restrained surfaces, spatial grouping, product UI presentation, and how real interface details carry the marketing story. Transfer the precision and product-first presentation, not its exact page.

3. **Raycast** — https://www.raycast.com/  
   Study interaction-led product demonstrations, focused feature storytelling, and how a distinctive product interface becomes the visual identity. Transfer the specificity of demos, not its visual identity.

4. **Runway** — https://runway.com/ and https://runway.com/product/ai-video-editor  
   Study how a complex creative workflow is made understandable through input, refinement, preview, and output. Transfer the explanatory structure where it maps to real Motivebox capabilities.

5. **Riverside** — https://riverside.com/ and https://riverside.com/video-editor  
   Study feature storytelling grounded in actual editing tasks, timeline/media controls, and use-case-specific explanations.

### Reference rules

- Inspect the real pages at desktop and mobile widths where possible.
- Capture or document the exact sections and UI patterns you studied.
- For each major design decision, name the reference and the observed pattern that informed it.
- References are evidence for hierarchy, composition, interaction, density, and storytelling. They are not permission to copy another company's logo, product copy, proprietary imagery, or entire branded design.
- Do not claim pixel-perfect inspection if you did not capture and inspect screenshots.
- If a reference is unavailable, state that and use another inspected source. Do not fabricate observations.
- Do not search endlessly. Choose a small set of relevant patterns and make a decision.

## 4. Brand foundations

### 4.1 Color

The brand accent is **Cobalt Signal**. It is a functional signal, not a decorative wash.

| Token | Dark theme | Light theme | Purpose |
|---|---|---|---|
| Canvas | #101317 | #F5F7FA | Main background |
| Surface | #171C22 | #FFFFFF | Work areas |
| Elevated | #20272F | #EEF2F5 | Hover / selected surface |
| Inset | #0C0F13 | #E9EDF1 | Inputs / preview wells |
| Primary ink | #F2F4F6 | #171C22 | Main text |
| Secondary ink | #A7B0BA | #4D5965 | Supporting text |
| Muted ink | #82909D | #5B6875 | Metadata |
| Border | rgba(205,218,230,.11) | rgba(25,39,52,.11) | Structural separation |
| Cobalt Signal | #718BFF | #3657D6 | Primary action / active state |
| Secondary signal | #A8B4E8 | #A8B4E8 | Secondary data signal |

Rules:
- Preserve the existing theme system and user theme preference behavior.
- Support Light, Dark, and System modes.
- Check contrast in both themes; all meaningful text and controls must meet WCAG AA.
- Use cobalt for primary actions, active selection, focus, and meaningful progress.
- Do not use orange as a competing brand accent.
- No full-page blue/purple gradients, neon glow, cyan decoration, or gradients used to disguise weak hierarchy.
- Media previews should show the actual creative content with neutral, accurate color.

### 4.2 Typography

Use the existing brand type system:
- **Archivo variable:** display and interface headings.
- **IBM Plex Sans:** UI, labels, body copy, and long-form content.
- **IBM Plex Mono:** timecodes, frame counts, IDs, technical values, and numeric telemetry only.

Rules:
- Load and use the existing local font assets and font-face definitions where available. Do not silently substitute a new font family.
- Use clear hierarchy and deliberate line breaks.
- Avoid fake italic emphasis, excessive ultra-bold weights, and oversized headings everywhere.
- Do not use monospace for ordinary body copy.
- Do not introduce a second type system.

### 4.3 Shape, borders, and depth

Approved radius scale: **5 / 8 / 12 / 16 / 22px**.

- Use small radii for controls, medium radii for functional panels, and large radii only for major media surfaces.
- Prefer spacing, alignment, surface contrast, and quiet separators over shadows.
- Shadows are for floating menus, popovers, and overlays that need elevation.
- Avoid nested cards, card grids, glass panels, excessive rounded pills, and borders around every element.
- Do not force all sections into identical grids.

### 4.4 Icons

Use the icon library already established in the project (Phosphor and Lucide where currently used). Be consistent within a given interface context. Do not add another icon dependency for cosmetic variety. Icons must have a clear semantic purpose; do not use icon tiles as decoration.

## 5. Homepage direction

The homepage has one job: make the product's value and workflow clear, show credible product evidence, and guide the visitor to the next step.

### Required principles

- Lead with a precise product promise for the intended creator.
- Show a real Motivebox Studio preview, not a fake dashboard collage.
- The product preview should communicate the relationship between scenes/story, canvas or preview, timeline, and relevant inspector controls.
- Explain the production workflow in a way that matches actual product behavior.
- Use real outputs from the repository's sample project or actual compositions.
- Give sections distinct compositions and rhythm. Do not repeat the same three-column card layout down the page.
- Make the primary action obvious. Secondary actions must not compete with it.
- Pricing must remain truthful and consistent with the actual product.

### Pricing preservation

The current pricing plans, prices, inclusions, billing details, and overall comparison structure were previously considered acceptable. Preserve their meaning and existing plan structure. Do not invent new tiers, features, prices, discounts, guarantees, or popularity claims. A visual refinement is allowed only if it improves consistency and readability without changing the commercial proposition or making the section more gimmicky.

### Content rules

- Use concise, concrete language. Explain what the user can make and how.
- No invented testimonials, customer logos, usage metrics, awards, or claims.
- Do not use vague AI marketing phrases such as "revolutionize", "supercharge", "effortless", "next-level", or "cutting-edge".
- Do not create fake product UI that suggests unavailable functionality.
- Every CTA must have a real destination or action.

## 6. Studio direction

Studio is a creative production workstation, not an admin dashboard.

### Workstation hierarchy

The creative work is the main event. Establish a clear relationship between:
1. Project / workspace navigation.
2. Scene or storyboard structure.
3. Main canvas / preview.
4. Timeline and editing controls.
5. Contextual inspector for the selected object or workflow.
6. Production actions such as preview, render, and export.

Do not force all six into equally prominent panels. Their hierarchy should respond to the current task and available viewport.

### Workspace-specific behavior

- **Timeline / editing:** prioritize the preview and timeline; keep scene navigation and inspector accessible without competing for attention.
- **Story / voice:** make script, scene sequence, narration, and voice state easy to understand and edit.
- **Identity:** make brand and character settings feel connected to the creative output, with clear preview of their effect.
- **Captions / style:** show the selected caption or style in context; make controls precise and scannable.
- **Costs:** communicate estimated and actual production costs clearly; do not make it look like a generic finance dashboard.
- **Render / export:** communicate configuration, progress, completion, and actionable failure states.

Inspect the existing code and actual behavior before changing any of these. Do not invent interactions or backend behavior to make a mockup look impressive.

### State completeness

For each relevant workflow, inspect and preserve or implement:
- Initial / loading.
- Empty / not configured.
- Ready / idle.
- Selected / editing.
- Generating / queued / rendering.
- Completed.
- Failed, with a useful recovery action.
- Disabled / unavailable, when applicable.

Do not add decorative skeletons where loading is not real. Do not hide errors behind generic toast messages.

## 7. Interaction and accessibility

- Keyboard navigation must work for all core tasks.
- Focus indicators must be visible in both themes.
- Respect `prefers-reduced-motion`.
- Touch targets should be at least 44px where practical.
- Use semantic landmarks and labels.
- Provide accessible names for icon-only controls.
- Do not encode state using color alone.
- Avoid hover-only interactions.
- Prevent horizontal overflow at 390px, 768px, and 1440px.
- Preserve browser zoom usability and readable text.
- Motion must communicate state, spatial relationship, or meaningful feedback. Avoid scroll animation added only for spectacle.

## 8. Responsive behavior

Do not treat mobile as a compressed desktop screenshot.

At minimum, design and verify:
- **Desktop (1440px):** full workstation hierarchy and efficient use of horizontal space.
- **Tablet (768px):** deliberate panel collapse, rearrangement, or navigation behavior.
- **Mobile (390px):** task-first layout, usable controls, clear navigation, no clipped primary actions or accidental horizontal scrolling.

For the Studio, decide which tasks are genuinely supported on mobile. Do not pretend dense editing is fully mobile-optimized if the underlying interactions cannot support it. Keep essential review, navigation, and project access usable.

## 9. Implementation constraints

Before implementation:
1. Read `AGENTS.md`, this file, and the relevant skills listed in `.agents/skills/SOURCES.md`.
2. Inspect the current app routes, components, styles, tokens, theme implementation, and real product behavior.
3. Identify existing reusable components and avoid parallel design systems.
4. Inspect the current homepage and every Studio workspace before deciding what to replace.
5. Record a concise design audit: what is working, what is inconsistent, what is being changed, and why.
6. Present the proposed design direction and page/workspace structure before coding.

During implementation:
- Reuse and consolidate existing tokens and components where appropriate.
- Remove obsolete CSS and dead components created by the redesign; do not pile another layer of overrides on top.
- Avoid one-off magic numbers when a shared token or existing scale applies.
- Keep business logic, data contracts, API behavior, and workflow semantics intact unless a separate product requirement authorizes a change.
- Do not remove real functionality to simplify the visual design.
- Keep changes scoped and reviewable.
- Do not add dependencies without a concrete need.
- Do not alter pricing facts or product claims.

## 10. Required finish gate

Do not call the redesign complete until all applicable checks have been performed and their results reported.

### Functional and technical
- Run the repository's relevant typecheck, lint, and test commands.
- Confirm every route still loads.
- Test primary navigation and all visible CTAs.
- Exercise important interactions and state transitions.
- Check browser console and build output for errors.
- Confirm no real functionality or data was accidentally removed.

### Visual
- Capture the actual running app at 1440px, 768px, and 390px after fonts and media load.
- Inspect both Light and Dark themes.
- Compare the captures against this contract and the documented reference observations.
- Check overflow, clipping, alignment, text wrapping, contrast, focus, and control hit areas.
- Use a fresh-context critique for a major redesign. Give the critic the captures, this contract, reference evidence, and known fixed issues. Ask for one material finding at a time; fix and recapture. Do not grade your own work with generic praise.
- Run the repository's UI finish script if present, following `AGENTS.md`.

### Delivery report
Report:
1. What pages and workspaces changed.
2. The design decisions and which inspected reference informed each one.
3. The main components and styles changed.
4. Technical checks and their actual results.
5. Visual viewports and themes actually inspected.
6. Known limitations or unresolved issues.
7. Commit SHA and deployment status, if the agent has permission and the deployment was actually verified.

Never claim screenshot QA, successful tests, or deployment unless you actually performed and verified them.

---

## 11. Non-negotiable anti-slop checklist

Before accepting any screen, ask:

- Does this look like a real creative tool, or a generic SaaS template?
- Is the actual creative work more visually important than decorative UI?
- Does each panel or section have a clear job?
- Are repeated cards, pills, gradients, glows, and shadows genuinely necessary?
- Is the hierarchy distinctive without relying on oversized type or random asymmetry?
- Does the visual language remain coherent across homepage and Studio?
- Is every displayed feature real?
- Does the design remain usable in both themes and at mobile widths?
- Can every major decision be explained by product needs or inspected reference evidence?

If the answer exposes a generic pattern, remove it or justify it with a concrete usability reason. Do not keep it because it is fashionable.
