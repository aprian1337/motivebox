# MOTIVEBOX — Master Product, Business & Commercial Plan

**Document Version:** 3.0 (Consolidated Pre-Phase-0 Baseline)  
**Date:** December 18, 2026  
**Parent Brand:** Motivebox  
**Primary Product:** Motivebox Studio  
**Operating Profile:** Solo Founder · Indonesia-First Launch (IDR Primary, Global-Ready) · Local-First Dual-Mode Architecture  
**Companion Specifications:**
- Technical Architecture: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Phase 0 Validation Spec: [docs/PHASE_0_SPEC.md](./docs/PHASE_0_SPEC.md)
- Brand Identity & Design System: [DESIGN.md](./DESIGN.md)

---

## 1. Executive Summary & Brand Architecture

### 1.1 What Motivebox Is
**Motivebox** is a creative production platform designed to help individuals and small creative teams turn ideas into finished, cohesive creative work through structured workflows, intelligent tools, and consistent creative direction.

**Motivebox Studio**—the initial flagship product—is an AI-assisted **animated storytelling and explainer video production studio**. Unlike prompt-to-video wrappers that generate disposable, inconsistent clips, Motivebox Studio combines persistent brand/character identity, source-backed research, structured declarative scenes, real-time browser preview, and human-in-the-loop editing into a repeatable production studio.

Motivebox serves two sequential purposes:
1. **Personal Production Engine (Local-First):** Runs locally on the founder's machine via Docker Compose with zero mandatory paid cloud infrastructure to produce real Indonesian storytelling and educational channels.
2. **Commercial Creative SaaS (Cloud Mode):** Operates from the exact same codebase as a secure, multi-tenant SaaS launching first in **Indonesia (IDR + QRIS)** and structured to expand globally (**USD Merchant of Record**) once retention is proven.

### 1.2 Brand Architecture (Scalable Multi-Product Umbrella)

| Brand Entity | Role | Current Status |
|---|---|---|
| **Motivebox** | Parent company and creative platform brand | **Active Foundation** |
| **Motivebox Studio** | Flagship creative production workspace (initially animated storytelling & explainer video) | **Built (Phases 0–5)** |
| **Motivebox Labs** | Experimental R&D tools, novel creative workflows, and early prototypes | **Graduated:** its first experiment, a whole video from one prompt, is part of Studio. The Labs page is gone until there is a new one |
| **Motivebox Cloud** | Managed rendering infrastructure, storage, and scalable cloud production services | **Foundation built:** the export workers and storage that Studio uses, open to other programs through the API |
| **Motivebox API** | Programmable developer API, webhooks, and headless creative automation | **Foundation built:** workspace keys, whole-episode runs, signed webhooks and a guide at `/developers` |

> **Scope Discipline (Phases 0–3):** Only **Motivebox Studio** (plus its dedicated internal **Motivebox Admin** operations console) is built in Phases 0–3. Labs, Cloud, and API exist strictly as brand-architecture placeholders so naming, domains, and code boundaries remain coherent long-term without premature engineering.

### 1.3 Positioning & Core Differentiation
- **Parent Brand Tagline:** *"A home for creative possibilities."*
- **Motivebox Studio Product Line:** *"Ideas into something real."*
- **Core Differentiation (Non-Negotiable Moat):**
  1. **Project Identity System:** Independent per-channel/brand Identity containing Character Bible, Visual Style Bible, Voice Bible, Storytelling Bible, Content Rules, Approved Assets, and immutable per-video snapshots.
  2. **Character & Visual Consistency Pipeline:** Canonical Character Turnaround Sheets + Layered Sprite Reuse (100% visual consistency at ~50% lower image cost) + Multi-Reference image conditioning (never relying on text prompts alone).
  3. **Structured Scene DSL (`SceneDocumentV1`):** AI generates validated declarative JSON constrained to studio-crafted Remotion motion-graphics templates. A creator may ask for a scene of its own: then AI writes a small drawing program for that one scene, which runs in a sealed interpreter (QuickJS in WebAssembly) without page, network, files or clock, may only return a list of shapes, and has to pass an automatic check before it is shown.
  4. **Human-in-the-Loop Creative Studio + Deterministic AI Co-Editor:** Instant client-side `@remotion/player` preview (zero server compute cost), in-Studio live style & transcript caption editors, TikTok/Reels/Shorts safe-zone guides, single-scene visual regeneration, **natural-language AI Co-Editor (`Cmd+K`) emitting validated `SceneDocumentV1` JSON Patches with dry-run preview & Undo/Redo**, and FFmpeg audio mastering (BGM ducking + `-14 LUFS`)—eliminating the "export to CapCut" finishing tax.
  5. **Provider-Agnostic AI & Flexible Purchasing:** Works seamlessly with both zero-setup **Managed AI (PAYG QRIS Credits)** and power-user **BYOK (Studio Pass)** across OpenRouter, native APIs, and OpenAI-compatible endpoints.
  6. **Human-Approved Creative Learning (Phase 4):** Logs structured manual edits from Phase 1 onward and later surfaces auditable identity-update suggestions that always require explicit human approval.

---

## 2. Target Market & Indonesia-First Go-To-Market Strategy

### 2.1 Market Context (Verified December 2026)
- **Scale:** Indonesia ranks #2 globally with **15.3 million creator accounts** (1,000+ followers across IG, TikTok, YouTube), **180 million adult TikTok users**, and **151 million YouTube users** (*Verified: Influencers.club Dec 2026; DataReportal Digital 2026 Indonesia*).
- **Payment Reality:** Digital wallets (35%), Bank Transfers/VA (26%), and **QRIS** (71.9M users as of Oct 2026) dominate Indonesian online commerce; credit cards represent only **~13%** (*Verified: PaymentsCMI; Bank Indonesia*).
- **Local Price Anchors & Competition:**
  - **Canva Pro Indonesia:** Rp 95,000/mo (*Verified Dec 2026*).
  - **CapCut Pro Indonesia:** Rp 144,000/mo (in-app) to Rp 188,000/mo (official web; launched **EditPilot** PC prompt editing Aug 2026), alongside an active gray market for Rp 21k–50k shared accounts (*Verified: JoinBareng & Literally Apps Dec 2026*).
  - **Global AI Video Editors (USD Card Friction):** Descript Underlord ($24–$65/mo ≈ Rp 444k–1.2M/mo), OpusClip 4.0 AI Producer ($15–$29/mo ≈ Rp 278k–537k/mo), InVideo AI Magic Box ($20–$120/mo ≈ Rp 370k–2.2M/mo), Submagic + Iris ($19–$69/mo ≈ Rp 352k–1.28M/mo), and StoryShort/Revid.ai ($39–$199/mo ≈ Rp 722k–3.68M/mo)—widely criticized for opaque credit burn on prompt edits and weak recurring-character control (*Verified Dec 2026*).
  - **Platform Policy Tailwind:** YouTube's **July 15, 2025 "Inauthentic Content"** policy (actively enforced through 2026) demonetizes mass-produced, template-repetitive AI videos and bars AI personas dispensing financial, medical, legal, or political advice (*Verified: YouTube Help Center Nov 2026*). Serious channels are moving *away* from low-control autopilot "AI slop" tools toward consistent, original, editable storytelling tools.

### 2.2 Initial Beachhead Segment (Focused Wedge)
Motivebox Studio explicitly **does not** chase hobbyist zero-budget creators looking for Rp 25k shared accounts. Initial launch targets two high-intent Indonesian segments:
1. **Revenue-Focused Educational & Storytelling Channels:** Indonesian faceless/illustrated YouTube Shorts, TikTok, and Reels creators in safe, high-retention niches (sports/fitness explainers, history, science, culture, book summaries, tech explainers) who currently spend 3–6 hours manually stitching ChatGPT + ElevenLabs + Canva + CapCut per video.
2. **Small Indonesian Content Studios & UMKM Social Agencies:** 2–10 person teams producing recurring brand explainers who currently pay Rp 150,000–Rp 500,000 *per video* to freelance motion designers.

### 2.3 Go-To-Market Plan (Solo Founder, Low-CAC)
1. **Dogfood-First Proof (Phases 0–1):** Operate 2 real Indonesian channels produced 100% with Motivebox Studio. Publish behind-the-scenes production breakdowns showing consistent characters created in under 20 minutes.
2. **Direct Sample Outreach (Phase 2):** Reach out to 50 active Indonesian educational/storytelling channel owners and micro-agencies with a bespoke 30-second sample produced in their own channel's visual style.
3. **Founder-Led Beta Cohort (Phase 2–3):** Onboard 15–30 private beta creators with direct WhatsApp support to refine Bahasa Indonesia TTS pacing, templates, and pricing conversion before public launch.
4. **Affiliate & Creator Community Loop (Phase 4):** 20% recurring/pack affiliate program with Indonesian creator educators once onboarding is self-serve. *Built Dec 25, 2026:* every workspace that pays with credits has a link. It earns 20% of each pack and pass a new customer pays for in the 12 months after signing up. Earnings wait 14 days for refunds, then go out as credits (Rp 150 each) or, from Rp 100,000, as a bank transfer an operator makes by hand. A commission comes on top of the AI cost, so the two large packs keep about 26% to 28%, and 14% to 18% with the 20% bonus of the largest pass (estimates).

---

## 3. Product Architecture & Core User Experience

### 3.1 Information Hierarchy
- **Organization / Workspace:** Billing entity, credit wallet, Studio Pass subscription, BYOK credential vault, members (single-owner in Local Mode & Phase 1; multi-seat in Cloud Mode).
- **Project:** Independent creative channel or brand workspace owning its **Project Identity** (Character Bible, Visual Style Bible, Voice Bible, Storytelling Bible, Content Rules), Asset Library, and Videos. Different projects never leak identity settings across boundaries.
- **Video:** Individual production asset storing topic brief, cited research, script versions, generated voice + word timestamps, validated `SceneDocumentV1` JSON, render artifacts, immutable `identity_version_id` snapshot, and itemized cost ledger.

### 3.2 Studio Workflow (Streamlined 4-Stage Creative Flow)
Rather than forcing creators across 11 fragmented screens, Motivebox Studio organizes production into four cohesive workspaces:
1. **Project Identity Studio (Once per Channel, Versioned):** Guided 3-minute onboarding selecting 1 of 4 curated visual styles (*Editorial 2D*, *Clean Motion Graphics*, *Editorial Daylight Paper*, *Cinematic Illustration*), generating and locking Character Turnaround Sheets + reusable sprites, configuring Voice Identity and Storytelling Tone, with granular per-element locks.
2. **Story & Voice Workspace:** Topic brief -> verifiable cited web research (never fabricated sources) -> structured script editor (Hook, Narrative, Transitions, CTA + Hook Variations) -> Voice synthesis returning real audio + native character/word timestamps so pacing uses **actual spoken duration**.
3. **Scene & Timeline Studio:** Split workspace with scene strip (left), **real-time interactive `@remotion/player` preview** with optional TikTok/Reels/Shorts safe-zone HUD (center, zero server compute cost), **AI Co-Editor Command Bar (`Cmd+K`)**, and 4-tab inspector (`Scene`, `Style`, `Captions`, `Audio & Export`) on the right. Creators edit visual colors/fonts, fix Indonesian caption typos inline, swap character sprites/expressions, preview CC0 BGM live, undo/redo freely, or prompt the AI Co-Editor—without exporting to CapCut.
4. **Export & Library:** One-click 1080p MP4 export (9:16 or 16:9) rendered via isolated Remotion + FFmpeg audio mastering (narration + auto-ducked royalty-free BGM + SFX + `-14 LUFS` normalization), downloadable from local storage or Cloudflare R2 CDN.

### 3.3 Competitive Studio Editing Suite & Explicit Anti-Bloat Guardrails
To eliminate the "export raw video to CapCut" retention leak while competing directly against Descript Underlord, OpusClip AI Producer, InVideo Magic Box, and Submagic:

| Pillar | Phase 0 / MVP *(Immediate Finishing Gate)* | Phase 2–3 *(Beta & Commercial Launch)* | Explicit "Do NOT Build" Guardrails |
|---|---|---|---|
| **Live Style & Theme Editor** | Live color pickers (`surface`, `brand_accent`, `highlight_accent`, `text_primary`), 6 bundled Google Font pairings, automatic WCAG contrast warning, and explicit **`Per-Video Override` vs `Promote to Identity vN+1`** action | Per-scene theme inversion, Channel Brand Watermark / Logo overlay, saved Project Brand Kits | No freeform pixel drag-and-drop canvas (breaks 9:16 ↔ 16:9 auto-reframe); no custom `.woff2` uploads before Phase 4 |
| **Transcript Caption Editor** | Clickable flowing transcript (click to seek, double-click to edit), **Bulk Find & Replace** for Bahasa Indonesia STT typos, per-word `emphasis` highlight, `max_words_per_chunk` (`1–6`), per-scene `hide_captions` toggle, collapsible per-word timing drawer | 6–8 viral Indonesian caption animation presets, font scale & `top/center/bottom` position controls, word Split/Merge & `±50ms` nudge | No bilingual dual-track subtitles or `.srt`/`.vtt` import until Phase 4+ |
| **AI Co-Editor (`Cmd+K`)** | **v0.5 Inline Command Bar** emitting validated `SceneDocumentV1` JSON Patches (copy, templates, style, captions, camera, transitions, durations) with **Live Dry-Run Preview + Diff Card + Apply/Discard + Undo** | **v1.0 Multi-Action Co-Editor** with upfront cost split (`1 cr` instant JSON patch vs opt-in `8 cr` visual regen checkbox) + Indonesian quick-action prompt chips | Never emit arbitrary React/Remotion/CSS code; never auto-charge visual/voice regens without explicit checkbox opt-in |
| **Timeline & Audio Finishing** | 50-step **Undo/Redo** (`Cmd+Z`/`Shift+Z`), Delete/Duplicate/Split scene, **1-click Auto-Sync Durations to Audio** (`±250ms`), visual **TikTok/Reels/Shorts Safe-Zone HUD**, Character sprite/expression/position picker, **BGM track picker + live BGM preview** | Project Asset Library drawer + Custom Asset Upload (PNG/JPG/WebP logo/charts), Per-Scene CC0 Transition SFX picker, Single-Scene Narration Punch-In Regen (voice, upload or microphone) | No keyframe/bezier animation curves, no arbitrary multi-track NLE, no raw camera footage/rotoscoping/green-screen, no HeyGen talking-head clone |

---

## 4. Commercial & Monetization Model (Approved v3.0 Structure)

Motivebox uses a **Unified Two-Track Commercial Model** engineered specifically for Indonesia's QRIS push-payment economy and USD-denominated AI costs (verified FX rate: **1 USD = Rp 18,443** as of Dec 17, 2026; modeled conservatively at **Rp 18,500 / USD**).

### 4.1 Track B — Motivebox PAYG (Managed AI Credits · Rp 0/mo Platform Fee)
Designed for frictionless adoption by non-technical Indonesian creators who do not hold international USD credit cards or developer API accounts.
- **Entry:** Free account registration (Email/WhatsApp OTP) + **One-Time Verified Trial** (75 credits, 1 watermarked 720p export, expires in 7 days). No recurring free tier.
- **Purchasing:** Prepaid **QRIS / VA Credit Packs** with zero monthly subscription commitment.
- **Full Core Product Access:** Includes full Motivebox Studio Editor, Project Identity, Character Bible, live `@remotion/player` preview, single-scene regeneration, and clean 1080p MP4 export.
- **Platform Resource Boundaries:**
  - **1 Active Project** (max 3 Characters).
  - **2 GB Active Storage** with **90-day rolling asset retention** (every new credit pack purchase extends retention of all assets by 90 days; automated warnings sent at Day 75 so users can download MP4s or top up).
  - Both **AI operations** and **Final 1080p MP4 Renders** consume credits.
  - Managed AI routing only (BYOK requires Studio Pass).

#### Approved QRIS Credit Packs

| Credit Pack | Price (IDR / USD) | Credits Granted | Effective Price / Credit | Approx. 60s Videos | BI QRIS MDR Tier (Eff. Oct 1, 2026) |
|---|---|---|---|---|---|
| **Starter Pack** | **Rp 50,000** / **$3** | **250 cr** | Rp 200 | ~7 videos | **0% MDR** (≤ Rp 100k, all categories)* |
| **Creator Pack** | **Rp 99,000** / **$6** | **520 cr** | Rp 190 | ~15 videos | **0% MDR** (≤ Rp 100k, all categories)* |
| **Pro Pack** | **Rp 249,000** / **$15** | **1,400 cr** | Rp 178 | ~41 videos | **0% if UMI** (≤ Rp 500k) / **0.7%** Regular |
| **Studio Pack** | **Rp 499,000** / **$29** | **3,000 cr** | Rp 166 | ~88 videos | **0% if UMI** (≤ Rp 500k) / **0.7%** Regular |
| **Long Pack** (added Dec 25, 2026) | **Rp 899,000** / **$52** | **6,000 cr** | Rp 150 | ~176 videos | **0.7%** Regular |
| **Channel Pack** (added Dec 25, 2026) | **Rp 1,749,000** / **$95** | **12,000 cr** | Rp 146 | ~352 videos | **0.7%** Regular |

*Repriced Dec 25, 2026 after a comparison (Dwiky asked to be cheaper than the competition). A video at the usual AI levels, with the built-in voice and camera footage, takes 34 credits for 1 minute, 55 for 3, 89 for 5 and 174 for 10 (before: 50, 91, 149 and 294). An ElevenLabs voice adds 20, 60, 100 and 190. Dollar packs went from $5/9/19/39/69/129 to the prices above.*

*Compared on Dec 25, 2026, for one minute of video, on the cheapest monthly plan listed in dollars and used up completely: Motivebox $0.33 to $0.41 (Rp 4,960 to Rp 6,800); [Fliki](https://fliki.ai/pricing) $0.47 ($28, 60 one-minute videos by its own count, up to 90 minutes in all); [Pictory](https://pictory.ai/pricing) $0.97; [Golpo](https://video.golpoai.com/pricing) $2.00; [Revid](https://www.revid.ai/pricing) $1.56 to $3.12. Fliki gets cheaper than us with standard voices and stock clips only, 0.5 credits a minute, for somebody who uses up a whole month.*

*Estimated cost: about Rp 1,900 for the 34 credits (Rp 56 each), and at most about Rp 81 a credit for the dearest steps (AI pictures and clips). The cheapest credit we sell is Rp 146, or about Rp 96 after the 20% pass bonus and an affiliate's 20%, so no pack sells below cost. These are estimates until real models have made episodes; the console shows the measured cost.*

*The homepage reads its prices from `apps/studio/src/content/prices.json`. A test in motivebox-core fails when it differs from the code.*

*\*Note: Bank Indonesia Press Release No. 28/159/DKom reduced QRIS MDR to 0% on transactions ≤ Rp 100,000 effective Oct 1, 2026 (and 0% ≤ Rp 500,000 for Usaha Mikro). Written confirmation with Midtrans on PJP fee pass-through is tracked in Section 9.*

### 4.2 Track A — Motivebox Studio Pass (Recurring Platform Subscription + BYOK)
Designed for active multi-channel creators, technical creators with their own AI API accounts, and Indonesian studios/agencies. *(The earlier Rp 49,000 recurring hypothesis is formally retired—Rp 50,000 serves instead as the PAYG Starter Pack.)*

| Studio Pass Tier | Monthly Price (Annual -20%) | BYOK & Studio Finishing | Projects & Seats | Permanent Storage (Fair-Use) | Included Cloud Render Mins/Mo | Included Managed AI Co-Editor / Bonus |
|---|---|---|---|---|---|---|
| **Editor Pass** | **Rp 99,000/mo** (Rp 79k/mo yr) | **BYOK + Custom Watermark + Asset Library** | 3 Projects · 10 Characters · 1 Seat | **15 GB** | **30 mins/mo** | **50 AI edits/mo** *(~Rp 450–1.1k COGS)* · **+10% pack bonus** |
| **Pro Pass** | **Rp 199,000/mo** (Rp 159k/mo yr) | **BYOK + Custom Watermark + Brand Kits** | 10 Projects · 30 Characters · 1 Seat | **50 GB** | **90 mins/mo** (Priority Queue) | **150 AI edits/mo** *(~Rp 1.5k–3.3k COGS)* · **+15% pack bonus** |
| **Studio / Agency Pass** | **Rp 399,000/mo** (Rp 319k/mo yr) | **BYOK + Shared Brand Kits & Templates** | Unlimited Projects · 50 Characters · 5 Seats | **150 GB** | **240 mins/mo** (Priority Queue) | **400 AI edits/mo** *(~Rp 3.6k–8.8k COGS)* · **+20% pack bonus** |

**Fair-Use & Add-On Policies:**
- **Mixed Mode Supported:** Studio Pass subscribers may mix BYOK and Managed Credits per capability (e.g., BYOK OpenRouter for LLM + Managed Credits for ElevenLabs voice). Included monthly AI Co-Editor edits apply to fast-tier JSON Patch edits (`SceneDocumentV1` styling, captions, copy, templates, timing) and cost Motivebox <1% of Pass revenue—giving non-BYOK Indonesian creators a clear reason to upgrade from PAYG and replace CapCut Pro (Rp 144k–188k/mo) + Submagic (Rp 352k+/mo).
- **Render Overage:** Additional cloud render minutes beyond monthly Pass allowance consume **2 credits / 30s** (or extra render packs). Concurrency caps: 1 concurrent render (PAYG / Editor Pass), 2 (Pro Pass), 3 (Studio Pass). Hard render timeout: 5 minutes per 90s clip.
- **Storage Add-On:** Permanent storage is governed by explicit GB quotas (15 / 50 / 150 GB) plus automated cleanup of 24-hour intermediate render chunks; extra storage add-on priced at **Rp 25,000 / 50 GB/mo**.

### 4.3 Studio Pass Subscription Expiration & Downgrade Policy (Mandatory Governance)
Motivebox never holds customer creative work hostage upon subscription lapse:
1. **Days 1–7 (Grace Period):** Account remains readable; renewal reminders sent via **transactional Email + In-App banners** (no fragile/ToS-violating unofficial WhatsApp bots). BYOK execution pauses on **Day 4**; existing exported MP4s remain freely downloadable.
2. **Days 8–30 (Automatic Transition to PAYG Track):**
   - **Zero data deleted.** Account transitions cleanly to PAYG rules.
   - **Project Access:** User designates **1 Active Project** to continue editing using PAYG credits. Additional projects (Project #2..N) enter **Read-Only Archive Mode**—all scripts, timelines, and rendered MP4s remain viewable and downloadable, but new edits/renders on archived projects require renewing a Studio Pass or consolidating projects.
   - **BYOK Credentials:** Encrypted BYOK keys move to `paused` status (retained safely for easy reactivation; blocked from execution while unsubscribed; user may delete them anytime).
   - **Storage Over-Quota Window:** If total storage exceeds PAYG's 2 GB limit, user receives a **30-day download/cleanup window** with no uploads blocked on the 1 active project until Day 30.
3. **Days 31–90 (Archive Retention & Pruning):**
   - Read-only MP4 downloads remain accessible through Day 90.
   - At **Day 75**, a final Email + In-App notice is sent before lifecycle pruning.
   - After **Day 90** with neither a renewed Studio Pass nor a PAYG credit top-up, raw intermediate/unreferenced media above 2 GB is pruned to protect storage economics. Project metadata, Identity Bibles, and script history remain preserved in PostgreSQL indefinitely.

---

## 5. Credit Economics, Pricing Math & Accounting Policy

### 5.1 Non-Arbitrary Credit Formula
- **FX Basis:** 1 USD = Rp 18,500 (conservative buffer above Dec 17, 2026 spot Rp 18,443; automatic tariff review trigger if USD/IDR crosses Rp 20,000).
- **Unit Anchor:** **1 Credit = Rp 200** base retail (5 credits = Rp 1,000).
- **Formula:** `Credits = ceil((Verified_USD_COGS × 18,500 × 2.45) / 200)` — yields **58%–65% gross margin** across Managed AI operations, absorbing retries (~10%), payment fees, FX variance, and infrastructure overhead.

| Billable Operation | Verified Provider Basis (Dec 2026) | Direct COGS (USD / IDR) | Credits Charged | Retail Value (Base) | Gross Margin |
|---|---|---|---|---|---|
| **Topic Research** (1 topic) | OpenRouter Exa (USD 0.007) + saver model | USD 0.008 / Rp 148 | **3 cr** | Rp 600 | **75%** |
| **Topic Ideas** (5 ideas with their research) | 3 Exa searches with synthesis (USD 0.045) + Haiku plan + Sonnet 5.5 (est. USD 0.065) | USD 0.11 / Rp 2,035 | **24 cr** | Rp 4,800 | **58%** |
| **Script + Hooks** (1 pass) | Claude Sonnet 5.5 w/ prompt cache | USD 0.032 / Rp 592 | **8 cr**, +3 a minute after 2:00 | Rp 1,600 | **63%** |
| **Scene Planning** (`SceneDocumentV1`) | Balanced model (Gemini, est.) | USD 0.025 / Rp 463 | **8 cr**, +6 a minute after 2:00 | Rp 1,600 | **71%** |
| **Translation** (a whole episode) | Claude Sonnet 5.5, scene by scene (est.) | USD 0.033 / Rp 610 | **8 cr**, +4 a minute after 2:00 | Rp 1,600 | **62%** |
| **AI Co-Editor Patch** (1 fast JSON edit) | Claude Haiku 5.5 / Gemini 3.5 Flash-Lite *(never Sonnet 5.5)* | USD 0.0004–0.0012 / Rp 8–22 | **1 cr** | Rp 200 | **89%–95.5%** |
| **Voice TTS — Fast** (per 500 chars / ~30s) | ElevenLabs Flash v2.5 (USD 0.04/1k chars; direct or OpenRouter) | USD 0.020 / Rp 370 | **5 cr** | Rp 1,000 | **63%** |
| **Voice TTS — Studio** (per 500 chars / ~30s) | ElevenLabs v4 / Multilingual v2 (USD 0.08/1k; direct or OpenRouter) | USD 0.040 / Rp 740 | **10 cr** | Rp 2,000 | **63%** |
| **Scene Image / Regen** (1 image) | fal.ai FLUX.2 / FLUX 3.1 Multi-Ref (est.) | USD 0.035 / Rp 648 | **8 cr** | Rp 1,600 | **60%** |
| **Character Turnaround Sheet** (1 char) | Multi-view sheet + BG removal (once/char) | USD 0.100 / Rp 1,850 | **20 cr** | Rp 4,000 | **54%** |
| **Scene Clip** (4, 6 or 8 s, silent, 720p) | Google Veo 3.1 Lite via OpenRouter | USD 0.12 to 0.24 / Rp 2,220 to 4,440 | **28, 42 or 56 cr** | Rp 5,600 to 11,200 | **60%** |
| **Camera Footage** (a whole episode; one clip by hand is free) | Saver-model search plan and one look at up to 6 stills per scene (est. USD 0.007). The clips from the free libraries cost nothing | USD 0.007 / Rp 130 | **6 cr**, +4 a minute after 2:00 | Rp 1,200 | **89%** |
| **Own Scene** (one scene drawn from scratch, or one change to it) | Claude Sonnet 5.5 writes it, looks at 4 pictures of it and corrects it, up to 4 times (est. USD 0.13) | USD 0.13 / Rp 2,405 | **30 cr** | Rp 6,000 | **60%** |
| **Film** (every scene of an episode edited by AI in code, with one shared world) | Claude Sonnet writes the world and each scene, looks at pictures and corrects (est. USD 0.13 a scene, not measured with a real model yet) | USD 1.70 / Rp 31,450 for 12 scenes | **30 cr** a scene and 30 for the world, 390 for a minute | Rp 78,000 | **60%** |
| **Soundtrack** (every sound of an episode chosen anew; part of a film) | Claude Sonnet reads the film and the library of sounds twice (est., not measured) | USD 0.17 / Rp 3,145 | **40 cr**, +10 a minute after 2:00 | Rp 8,000 | **61%** |
| **Titles and Description** (4 titles, intro, tags, thumbnail lines) | Balanced model, one pass over the script (est.) | USD 0.02 / Rp 361 | **5 cr** | Rp 1,000 | **64%** |
| **Moments for Shorts** (3 to 5 parts of a long episode) | Claude Sonnet 5.5, one pass over the scenes (est.) | USD 0.026 / Rp 481 | **6 cr** | Rp 1,200 | **60%** |
| **The Check, a Thumbnail, a Short from a Moment** | No AI: rules, one browser frame, and a cut of the recording | under USD 0.001 | **0 cr (FREE)** | Rp 0 | N/A |
| **Image Vision Check** (1 image) | Gemini Flash / Sonnet Vision | USD 0.005 / Rp 93 | **1 cr** | Rp 200 | **54%** |
| **STT + Alignment** (OpenRouter audio / Phase 3 uploads, /min) | ElevenLabs Scribe v2 on OpenRouter (USD 0.22/hr ≈ USD 0.0037/min) | USD 0.004–0.006 / Rp 74–111 | **2 cr** *(0 cr when bundled w/ OpenRouter TTS)* | Rp 400 | **72%+** |
| **1080p MP4 Export** (per 30s — PAYG only) | About 18 vCPU minutes per minute of video, measured, at an assumed USD 0.04 per vCPU hour | USD 0.006 / Rp 111 | **2 cr** | Rp 400 | **72%** |
| **Live `@remotion/player` Preview & Manual Edits** | Client browser CPU | USD 0 / Rp 0 | **0 cr (FREE)** | Rp 0 | N/A |

- **Long episodes (2 to 10 minutes):** the script, the scene plan, the translation and the choice of footage are made chapter by chapter, so they cost more per started minute after the first two. The amounts per minute are estimates until they are measured with real models. Voice and export were already priced by length. An episode has at most 240 scenes.
- **Complete 60s Video Retail Cost (PAYG):** **34 credits (Rp 6,800)** with the built-in voice and camera footage, **81 credits** with 6 AI pictures and a fast ElevenLabs voice instead of footage and titles, and **139 credits** with 12 AI pictures and the better voice. *(Note: If an optional "Deep Multi-Scene Rewrite" routed to Sonnet 5.5 is added later, price it at **3 cr = Rp 600** for ~61% GM—never at 1 cr.)*

### 5.2 Transparent Execution Rules & Financial Governance
1. **Upfront Estimation Required:** Every billable action (AI generation, regeneration, or PAYG cloud export) displays an itemized credit estimate *before* execution (`POST /api/v1/videos/{id}/estimate`).
2. **Atomic Two-Phase Commit Ledger:** `Reserve` (row-level DB lock) -> `Execute` -> `Capture Actual / Refund Excess`. Permanent job failures automatically reverse 100% of reserved credits with an immutable ledger row (`refund_failure`).
3. **12-Month Rolling Credit Validity:** Purchased credits remain valid for **12 months**, and **any subsequent credit pack purchase or active Studio Pass resets the 12-month expiration for the entire balance**. This satisfies IFRS 15 / PSAK 72 deferred-revenue accounting (clean breakage closure without eternal balance-sheet liability) and bounds multi-year USD/IDR FX exposure while feeling non-expiring to active creators.
4. **Promo Credits (Built Dec 25, 2026):** credits that were given stand in their own grants (`promo_grants`), beside the 12-month balance. They are used first, soonest ending first, end on their own date, and go back to their grant when a job fails. They are no revenue: margin reports count only what was sold, and the promotion shows what its used credits cost. Offers do not stack, the best one counts for each purchase, and a discount is at most 70%.
5. **QRIS Refund Policy:** Failed platform/AI jobs refund instantaneously in Motivebox Credits. Cash refunds apply strictly to duplicate or erroneous unused payment settlements processed manually within 7 business days (since QRIS lacks universal automated issuer API refunds) and recorded in the Admin audit ledger.

### 5.3 Unit Economics Summary *(Hypothetical Scale Model — Pre-PKP UMKM 0.5% Tax)*

*Assumed Customer Mix:* 60% PAYG Active (Rp 135k/mo @ 58% GM) · 25% Editor/Pro Pass BYOK (Rp 145k/mo @ 85% GM) · 10% Pro Hybrid (Rp 298k/mo @ 76% GM) · 5% Agency Pass (Rp 399k/mo @ 82% GM) -> **Blended Revenue = Rp 167,000/customer/mo** · **Blended Gross Margin = 68.7%**.

| Active Paying Customers | Monthly Gross Revenue | Variable COGS (AI + Render + R2 + Pay) | Fixed Cloud Infra & Tools | Net Cashflow (Before Founder Salary) |
|---|---|---|---|---|
| **10** | Rp 1,670,000 | -Rp 523,000 | -Rp 1,650,000 | **-Rp 503,000** *(Infra break-even: 15 users)* |
| **50** | Rp 8,350,000 | -Rp 2,613,000 | -Rp 2,800,000 | **+Rp 2,937,000** |
| **100** | Rp 16,700,000 | -Rp 5,227,000 | -Rp 4,500,000 | **+Rp 6,973,000** |
| **500** | Rp 83,500,000 | -Rp 26,135,000 | -Rp 15,000,000 | **+Rp 42,365,000** |

*Tax & Licensing Thresholds to Watch:*
- **Remotion License:** Free for solo founder and teams of **≤ 3 people** (including commercial SaaS automation). At **4+ people** (including contractors operating Remotion), `Remotion for Automators` applies at **USD 0.01/render with USD 100/month minimum** (*Verified: Remotion License FAQ Nov–Dec 2026*).
- **Indonesian PKP / PPN:** Below Rp 4.8B/year gross revenue, solo entity qualifies for **0.5% PPh Final UMKM**. Above Rp 4.8B/year (~2,400 active ID customers at Rp 167k ARPU), switch displayed prices to exclude **11% effective PPN** (12% × 11/12 DPP under PMK 131/2024).

---

## 6. AI Provider Agnosticism & Runtime Compliance Policy

Motivebox enforces an absolute architectural and legal boundary between two runtimes:
1. **Personal Development Runtime (`dev-cli-providers` Cargo feature — Local Dev Only):** Allows the founder to switch dynamically via `~/.config/motivebox/dev-providers.toml` across official unmodified **Claude Code CLI (`claude -p`)** for personal local dev testing (subject to personal Claude Pro 5-hour session limits and Anthropic's ongoing policy notices—never extracting or proxying OAuth tokens), direct API keys (Anthropic, OpenAI, Gemini, OpenRouter), and local inference (Ollama). **This feature is never compiled into production cloud binaries.**
2. **Commercial Customer Runtime (Default Production Binary):** Supports **official API-key integrations only** (OpenRouter—including **OpenRouter's native ElevenLabs v4/v3/Turbo TTS + Scribe STT launched Oct 7, 2026**—Direct ElevenLabs API, Anthropic API, OpenAI API, Google Gemini API, OpenAI-compatible endpoints with SSRF protection, and fal.ai). **Consumer AI subscriptions (Claude Pro/Max/Ultra, ChatGPT Plus) are strictly prohibited from API proxying, OAuth token extraction, or shared commercial routing** (*Verified: Anthropic April 4 & Nov 12, 2026 Usage Policy bans third-party OAuth harnesses*).

---

## 7. Dedicated Admin Application — Complete Vision & Phasing

**Motivebox Admin** (`admin.motivebox.*`) is a separate first-class application with isolated authentication, mandatory TOTP/WebAuthn MFA, and code-defined platform roles (`super_admin`, `ops`, `finance`, `support`), strictly separated from customer organization roles (`owner`, `admin`, `editor`, `viewer`).

| Module | Phase 0–1 (Local) | Phase 2–3 (Commercial Launch Admin v1) | Phase 4–5 (Full Operations Console) |
|---|---|---|---|
| **Platform Command Center** | Local `/costs` view | Live orgs, videos/day, render pass rate, daily AI spend, failed jobs | MRR/GM dashboard, real-time anomaly alerts |
| **Customer & Subscription Ops** | — | Org/User search, suspend/reactivate, Studio Pass status & expiry override | Read-only audited impersonation, health scoring |
| **Plans, Credits & Billing** | — | Append-only credit ledger, audited manual adjustment, payment tx & reconciliation | Dynamic Plan Builder (versioned pricing), automated refunds/invoices |
| **AI Providers & Routing** | Local TOML config | Provider health, active model registry, unit cost table, circuit-breaker status | Dynamic per-task routing & automated cost/quality failover |
| **Video & Workflow Ops** | Local job table | Job queue inspector, error details, audited idempotent Retry/Cancel | Worker concurrency controls, p95 render telemetry |
| **FinOps & Cost Monitoring** | Per-video USD log | Cost per video, cost per org, gross margin by pack/tier | Loss-making account alerts, cohort breakage reports |
| **Security, Safety & Audit** | — | Admin RBAC + MFA, immutable audit logs, manual org takedown | Content moderation queue, session revocation, compliance exports |

*Promotions (built Dec 25, 2026):* operators give promo credits, pass days, extra credits with packs or discounts to everyone, to a segment (tier, last visit, payments, balance, exports, pass) or to chosen workspaces; once, for as long as it runs, or by a code. Nine ready audiences cover the usual cases, such as loyal customers and people away for six months. Before a launch the page shows who it reaches, the most it can cost and what is left of each pack's margin. A cap, a quiet period between promotions and a group that gets nothing keep the cost and the result measurable. Only `finance` and `super_admin` launch, and every step is in the audit log.

*UI Discipline:* Unreleased modules are documented in a clean **`Roadmap & Modules`** view with explicit `NEXT` / `SOON` / `LATER` badges—never cluttering the active incident-response sidebar with 60 disabled controls and never showing fake operational data.

---

## 8. Phased Implementation Roadmap (Solo Founder)

| Phase | Timeline | Core Goal | Exit Criteria |
|---|---|---|---|
| **Phase 0: Validation** | Weeks 1–3 | Prove studio-grade animated video output, character consistency, Bahasa Indonesia timing, and actual COGS locally. | **3 publish-ready 60s videos** live on real channels; ≤25 min human effort; ≤Rp 13.5k COGS; ≥85% character consistency; ≤150ms caption drift. |
| **Phase 1: Personal Studio** | Weeks 4–8 | Daily-driver local tool producing 3–5 videos/week for founder's own channels. | **15+ real videos published**; full Project Identity CRUD; <5% failure rate; local backup/restore verified. |
| **Phase 2: Cloud & Private Beta** | Weeks 9–13 | Deploy Cloud Mode with PostgreSQL RLS, R2 storage, BYOK vault, and Admin v0.1 for 10–20 invited Indonesian creators. | ≥10 external creators publish ≥30 videos; zero cross-tenant RLS leaks; ≥50% weekly return rate. |
| **Phase 3: Commercial Launch (ID)** | Weeks 14–18 | Self-serve Indonesian QRIS PAYG packs + Studio Pass (Rp 99k/199k/399k) + Email reminders + Admin v1. | **25–50 paying Indonesian customers**; gross margin ≥65%; infrastructure cashflow-positive. |
| **Phase 4: Expansion & Retention** | Months 6–9 | Creative Learning Inbox (human-approved), YouTube API upload, optional Pro AI motion clips, **Global USD MoR (Dodo/Paddle)** + English launch. | ≥Rp 35M–Rp 100M MRR; multi-currency billing operational; multi-replica API + Valkey Redis. |
| **Phase 5: Creative Platform** | Months 10–18+ | Team review links, localization/dubbing, user audio uploads (STT/alignment), **Motivebox Labs / Cloud / API** foundations, Remotion Automators license if ≥4 staff. | Sustainable profitable SaaS ready for small team hiring. |

---

## 9. Confirmed Decisions, Deferred Items & Pre-Phase-0 Risk Register

### 9.1 Resolved Operational Decisions (Confirmed Dec 18, 2026)
1. **Active Repository:** Consolidated in **`aprian1337/motivebox`** with clean `motivebox-*` crate/package naming from commit 1.
2. **Notifications & Reminders:** **Transactional Email** (Resend free tier, 3,000 emails/mo at Rp 0) + **In-App Banners** ONLY for Studio Pass renewal (Day 25/28/30) and PAYG retention (Day 75). Unofficial WhatsApp Web background bots are explicitly **excluded** due to Meta ToS ban risk and operational fragility.
3. **Personal Dev Testing & Voice Routing:**
   - Local dev testing may use unmodified **Claude Code CLI (`claude -p`)** via the dev-only `dev-cli-providers` Cargo feature (strictly excluded from production cloud builds) alongside OpenRouter/direct API keys.
   - Voice TTS + Alignment supports **BOTH** **OpenRouter ElevenLabs (`elevenlabs/eleven-v4` + `Scribe` STT alignment on one pay-as-you-go balance, zero monthly subscription!)** AND **Direct ElevenLabs API (`/with-timestamps`)**.
4. **Bundled BGM & SFX Audio Library:** Curated **CC0 / Public Domain** commercial-safe music (FreePD/Musopen) and sound effects (Freesound CC0) bundled into `assets/audio/`—zero YouTube Content ID claims, zero SaaS redistribution license risk, Rp 0 cost.

### 9.2 Deferred Founder Decisions (Tracked for Later Phases)
1. **Payment Gateway Selection (Deferred to Phase 3):** Final choice between Midtrans, Xendit, or alternative Indonesian QRIS/VA gateway will be made prior to Phase 3 launch, defaulting to **Individual (Perorangan)** onboarding first (verifying BI Usaha Mikro 0% QRIS MDR ≤ Rp 500k and gateway fee pass-through before signing).
2. **Production Domain Registration (Deferred to Phase 2):** Finalize `motivebox.com` / `motivebox.id` (`app.`, `admin.`, `api.`) prior to Phase 2 Cloud Beta deployment.

### 9.3 Explicit Financial & Technical Assumptions
- **FX Assumption:** 1 USD = Rp 18,500 (must re-evaluate credit pack prices if rupiah weakens past Rp 20,000/USD).
- **Image Regen Factor:** Modeled at **1.5× regenerations** per video (measured empirically during Phase 0).
- **Bahasa Indonesia TTS Alignment:** Validated in Phase 0 Week 1 comparing OpenRouter ElevenLabs v4 + Scribe STT vs. Direct ElevenLabs `/with-timestamps` (target ≤ 150ms drift).
- **Customer Mix & Churn:** Phase 3–4 scenarios assume 60% PAYG / 40% Studio Pass mix; actual Indonesian conversion and Month-2 retention remain unvalidated hypotheses until Phase 2–3.

### 9.4 Top Technical & Commercial Risks

| Risk | Severity | Mitigation |
|---|---|---|
| **Output looks like a stiff AI slideshow** | **Critical** | Phase 0 hard Go/No-Go gate: build 6 high-craft Remotion templates + FFmpeg CC0 audio mastering and publish 3 real videos before writing SaaS CRUD. |
| **Anthropic policy shift on local `claude -p`** | **Medium** | Keep `OpenRouterAdapter` (including 50 free reqs/day + pay-as-you-go) as primary tested API path; `dev-cli-providers` is optional and never compiled into Cloud builds. |
| **Upstream API account suspension from abusive tenant** | **High** | Automated pre-generation moderation before calling master keys; BYOK isolation; strict per-org hourly job caps. |
| **Indonesian "patungan" account sharing on Studio Pass** | **Medium** | Enforce max concurrent active sessions per seat + per-org render minute quotas + seat-bound permissions. |
| **Headless Chromium SSRF / OOM in Renderer** | **High** | Separate non-root, egress-restricted renderer container; never pass raw user URLs; enforce 5-min timeout & memory cgroups. |
| **Solo-founder scope creep into Admin/Enterprise** | **High** | Strict Phase 0–1 anti-scope list (no Admin SPA, no Temporal, no Redis, no OAuth until Phase 2). |
