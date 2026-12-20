export interface StageBeat {
  id: string;
  indexLabel: string;
  sceneId: string;
  template: string;
  title: string;
  summary: string;
  frameStart: number;
  frameEnd: number;
}

export interface ArchitectureLayer {
  code: string;
  title: string;
  detail: string;
  spec: string;
}

export interface CreditPack {
  id: string;
  label: string;
  priceIdr: string;
  credits: string;
  estimateNote: string;
}

export interface StudioPassTier {
  id: string;
  name: string;
  priceIdr: string;
  period: string;
  channels: string;
  storage: string;
  renderMinutes: string;
  byok: string;
}

export const HOME_CONTENT = {
  nav: {
    brand: "Motivebox",
    links: [
      { label: "Live Stage", href: "#stage" },
      { label: "Architecture", href: "#architecture" },
      { label: "Pricing", href: "#pricing" },
    ],
    cta: "Open Studio",
  },
  hero: {
    headlineLead: "Direct animated stories that keep their",
    headlineItalic: "identity.",
    subcopy:
      "Motivebox Studio turns structured scripts into editable Remotion scenes, frame-accurate Indonesian captions, and broadcast-loudness MP4 exports. Run it locally on your own machine or publish through managed cloud credits.",
    primaryCta: "Open Motivebox Studio",
    secondaryCta: "Scrub Live Stage",
    stageCaption: "Live Remotion composition rendered in your browser. Zero static mockups.",
  },
  stage: {
    sectionLabel: "01 / Interactive Production Stage",
    headingLead: "Scroll to scrub a real",
    headingItalic: "composition.",
    intro:
      "Every scene in Motivebox is a validated SceneDocumentV1 JSON contract, never fragile raw source code. Scroll through the live 9:16 explainer below to inspect how each beat animates deterministically at 30 fps.",
    beats: [
      {
        id: "beat-01",
        indexLabel: "01",
        sceneId: "sc_01",
        template: "hook_title_card",
        title: "Opening Hook & MotionCanvas",
        summary:
          "Declarative SVG progress rings and Bezier strokes animate on frame-accurate spring curves alongside the channel badge.",
        frameStart: 0,
        frameEnd: 105,
      },
      {
        id: "beat-02",
        indexLabel: "02",
        sceneId: "sc_02",
        template: "split_compare",
        title: "Myth vs Mechanism Split",
        summary:
          "Structured contrast layout separates common misconceptions from verified facts without manual keyframing.",
        frameStart: 105,
        frameEnd: 180,
      },
      {
        id: "beat-03",
        indexLabel: "03",
        sceneId: "sc_03",
        template: "motion_canvas",
        title: "LLM-Authored Vector Diagram",
        summary:
          "Instead of unpredictable raster video clips, the language model authors crisp vector primitives that stay sharp at 1080x1920.",
        frameStart: 180,
        frameEnd: 270,
      },
      {
        id: "beat-04",
        indexLabel: "04",
        sceneId: "sc_04",
        template: "stat_callout",
        title: "Timed Stat Callout & Captions",
        summary:
          "Word-level timestamps drive highlighted captions inside the 300px TikTok and Reels safe zone.",
        frameStart: 270,
        frameEnd: 360,
      },
      {
        id: "beat-05",
        indexLabel: "05",
        sceneId: "sc_05",
        template: "closing_cta",
        title: "Consistent Channel Sign-Off",
        summary:
          "Every episode closes with locked typography, brand accent tokens, and FFmpeg -14 LUFS loudness normalization.",
        frameStart: 360,
        frameEnd: 450,
      },
    ] as StageBeat[],
  },
  architecture: {
    sectionLabel: "02 / Built for Control, Not Black Boxes",
    headingLead: "Four layers that keep every episode",
    headingItalic: "editable.",
    intro:
      "Most video generators lock you inside a single opaque render. Motivebox separates creative identity, scene structure, human finishing, and deterministic rendering so you can change one word or one color without regenerating the entire video.",
    layers: [
      {
        code: "L1",
        title: "Project Identity Bible",
        detail:
          "Store your character rules, visual palette, typography, voice tone, and storytelling pacing per channel. Proposed updates require explicit human approval and keep version history.",
        spec: "Versioned per project",
      },
      {
        code: "L2",
        title: "SceneDocumentV1 & Vector MotionCanvas",
        detail:
          "Language models output strict JSON scene contracts and declarative SVG motion elements. No external raster video API lock-in, and every primitive validates before rendering.",
        spec: "Zero fal.ai dependency",
      },
      {
        code: "L3",
        title: "Studio Finishing & Cmd+K Co-Editor",
        detail:
          "Adjust caption position, word chunking, emphasis highlights, background music ducking, or prompt targeted JSON patches with full preview diffs and instant undo.",
        spec: "Human-in-the-loop",
      },
      {
        code: "L4",
        title: "Local-First Rust + Remotion Engine",
        detail:
          "Run the full Axum backend, PostgreSQL durable job queue, Remotion renderer, and FFmpeg normalizer locally with Docker Compose, or deploy to cloud infrastructure when scaling.",
        spec: "1080x1920 H.264 / -14 LUFS",
      },
    ] as ArchitectureLayer[],
  },
  pricing: {
    sectionLabel: "03 / Transparent Indonesian Pricing",
    headingLead: "Pay per episode, or bring your own",
    headingItalic: "keys.",
    intro:
      "Two honest ways to run Motivebox Studio. Start with QRIS credit packs with zero monthly commitment, or unlock BYOK providers, permanent project storage, and multi-channel workspaces with Studio Pass.",
    payg: {
      title: "Managed AI Credits (QRIS)",
      subtitle: "No recurring subscription. Pay only when you generate scripts, voices, and renders.",
      rules: [
        "1 active project included with full Studio editor access",
        "12-month rolling credit validity from your latest top-up",
        "90-day rolling asset retention for generated media",
        "Transparent IDR cost estimate shown before every render",
      ],
      packs: [
        {
          id: "pack-50",
          label: "Starter Pack",
          priceIdr: "Rp50.000",
          credits: "500 credits",
          estimateNote: "Ideal for testing your first 3 to 5 short explainer episodes.",
        },
        {
          id: "pack-99",
          label: "Creator Pack",
          priceIdr: "Rp99.000",
          credits: "1.050 credits",
          estimateNote: "Fits weekly solo channels producing 8 to 10 vertical shorts.",
        },
        {
          id: "pack-249",
          label: "Series Pack",
          priceIdr: "Rp249.000",
          credits: "2.800 credits",
          estimateNote: "Built for daily publishing sprints and multi-part explainers.",
        },
        {
          id: "pack-499",
          label: "Batch Pack",
          priceIdr: "Rp499.000",
          credits: "5.900 credits",
          estimateNote: "Lowest per-credit rate for small Indonesian content teams.",
        },
      ] as CreditPack[],
    },
    pass: {
      title: "Studio Pass (Subscription + BYOK)",
      subtitle: "Connect OpenRouter, Anthropic, OpenAI, Gemini, or ElevenLabs directly with your own API keys.",
      rules: [
        "Bring your own AI provider credentials across all paid tiers",
        "Permanent project storage within plan fair-use caps",
        "Included monthly cloud render minutes and multi-channel workspaces",
        "If a pass expires, projects remain readable and exportable for 30 days",
      ],
      tiers: [
        {
          id: "pass-creator",
          name: "Creator",
          priceIdr: "Rp99.000",
          period: "/ bulan",
          channels: "3 projects",
          storage: "25 GB permanent",
          renderMinutes: "45 render min/mo",
          byok: "Full BYOK support",
        },
        {
          id: "pass-pro",
          name: "Creator Pro",
          priceIdr: "Rp199.000",
          period: "/ bulan",
          channels: "10 projects",
          storage: "100 GB permanent",
          renderMinutes: "150 render min/mo",
          byok: "Full BYOK + priority queue",
        },
        {
          id: "pass-studio",
          name: "Studio",
          priceIdr: "Rp399.000",
          period: "/ bulan",
          channels: "Unlimited projects",
          storage: "300 GB permanent",
          renderMinutes: "400 render min/mo",
          byok: "Team workspaces + BYOK",
        },
      ] as StudioPassTier[],
    },
  },
  closing: {
    headingLead: "Your next episode is already loaded in the",
    headingItalic: "workstation.",
    subcopy:
      "Open Motivebox Studio directly in your browser to inspect the timeline, edit Bahasa Indonesia captions, test Cmd+K patches, and scrub the live Remotion player.",
    cta: "Open Motivebox Studio",
    footerNote: "Motivebox Studio. Local-first creative production platform.",
  },
} as const;
