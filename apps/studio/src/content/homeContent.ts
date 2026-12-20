export interface WorkflowStage {
  id: "imagine" | "create" | "refine" | "deliver";
  title: string;
  subtitle: string;
}

export interface FeaturedPiece {
  id: string;
  title: string;
  tag: string;
  previewFrame: number;
}

export interface CapabilityPillar {
  id: "identity" | "captions" | "coeditor" | "mastering";
  number: string;
  title: string;
  summary: string;
  detail: string;
}

export interface CreditPack {
  id: string;
  name: string;
  priceIdr: string;
  credits: string;
  estimate: string;
}

export interface PassTier {
  id: string;
  name: string;
  priceIdr: string;
  projects: string;
  storage: string;
  renderCap: string;
  byokNote: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const HOME_CONTENT = {
  nav: {
    brand: "MOTIVEBOX",
    links: [
      { label: "Product", href: "#workflow" },
      { label: "Templates", href: "#featured" },
      { label: "Pricing", href: "#pricing" },
      { label: "Resources", href: "#faq" },
    ],
    secondaryAction: "Studio",
    primaryCta: "Start creating",
  },
  hero: {
    headlineTop: "Make ideas",
    headlineAccent: "move.",
    subcopy:
      "Turn your concepts into production-ready visual stories with consistent characters, timed captions, and full timeline control.",
    primaryCta: "Start creating",
    secondaryCta: "Explore the studio",
  },
  workflow: [
    { id: "imagine", title: "Imagine", subtitle: "Bring your ideas to life" },
    { id: "create", title: "Create", subtitle: "Generate structured visuals" },
    { id: "refine", title: "Refine", subtitle: "Perfect every detail" },
    { id: "deliver", title: "Deliver", subtitle: "Share your story" },
  ] as WorkflowStage[],
  featured: {
    heading: "Create without limits",
    subcopy:
      "From short vertical explainers to recurring animated series, Motivebox helps you produce more, faster.",
    planCardHeading: "Flexible credits. Studio Pass available.",
    planCardCta: "Explore plans",
    pieces: [
      {
        id: "feat-hook",
        title: "Opening Hook",
        tag: "Motion Canvas",
        previewFrame: 24,
      },
      {
        id: "feat-compare",
        title: "Split Compare",
        tag: "Myth vs Fact",
        previewFrame: 125,
      },
      {
        id: "feat-stat",
        title: "Kinetic Stat",
        tag: "Data Callout",
        previewFrame: 295,
      },
    ] as FeaturedPiece[],
  },
  capabilities: {
    heading: "Designed for real production workflows",
    subcopy:
      "Every stage of animated storytelling stays editable inside one workspace, from Project Identity to broadcast loudness export.",
    items: [
      {
        id: "identity",
        number: "01",
        title: "Project Identity System",
        summary: "Keep characters, palette tokens, typography, and voice rules locked per channel.",
        detail:
          "Every episode inherits your approved visual and storytelling bible. Proposed identity updates always require explicit approval.",
      },
      {
        id: "captions",
        number: "02",
        title: "Timed Captions & Safe Zones",
        summary: "Word-level highlight timing with live TikTok, Reels, and Shorts safe margin guides.",
        detail:
          "Switch caption presets, edit transcript words inline, and adjust safe margins without regenerating audio.",
      },
      {
        id: "coeditor",
        number: "03",
        title: "Contextual AI Co-Editor (Cmd+K)",
        summary: "Describe targeted edits in plain English and preview exact patch diffs on canvas.",
        detail:
          "Inspect changes before applying, undo or redo freely, and see upfront credit costs before any visual regeneration.",
      },
      {
        id: "mastering",
        number: "04",
        title: "Local-First & Cloud Mastering",
        summary: "Render deterministic 30 fps 1080p MP4s normalized to broadcast -14 LUFS loudness.",
        detail:
          "Run the full Rust, PostgreSQL, Remotion, and FFmpeg pipeline locally with Docker Compose or scale on cloud workers.",
      },
    ] as CapabilityPillar[],
  },
  pricing: {
    heading: "Flexible credits or Studio Pass",
    subcopy:
      "Start with one-time QRIS credit packs with no monthly subscription, or unlock BYOK providers, permanent storage, and multi-channel workspaces with Studio Pass.",
    payg: {
      title: "PAYG Credits",
      subtitle: "One-time QRIS credit packs. No recurring subscription required.",
      cta: "Open Cost Estimator",
      rules: [
        "1 active project with full Studio editing access",
        "12-month rolling credit validity from your latest top-up",
        "90-day rolling asset retention for generated media",
        "Transparent credit estimate shown before every render",
      ],
      packs: [
        {
          id: "pack-50",
          name: "Starter",
          priceIdr: "Rp50,000",
          credits: "250 cr",
          estimate: "Great for testing your first 2 to 3 short animated episodes.",
        },
        {
          id: "pack-99",
          name: "Creator",
          priceIdr: "Rp99,000",
          credits: "520 cr",
          estimate: "Fits weekly solo creators producing 4 to 6 shorts.",
        },
        {
          id: "pack-249",
          name: "Pro",
          priceIdr: "Rp249,000",
          credits: "1,400 cr",
          estimate: "Built for recurring series and daily publishing sprints.",
        },
        {
          id: "pack-499",
          name: "Studio",
          priceIdr: "Rp499,000",
          credits: "3,000 cr",
          estimate: "Lowest per-credit rate for small production teams.",
        },
      ] as CreditPack[],
    },
    pass: {
      title: "Studio Pass",
      subtitle: "Monthly plans with BYOK API keys, permanent storage, and included render minutes.",
      cta: "Start creating",
      rules: [
        "Bring Your Own Key (OpenRouter, Anthropic, OpenAI, Gemini, ElevenLabs)",
        "Permanent project storage within plan fair-use quotas",
        "Included monthly cloud render minutes and multi-channel workspaces",
        "30-day read and export grace window if a subscription expires",
      ],
      tiers: [
        {
          id: "pass-editor",
          name: "Editor Pass",
          priceIdr: "Rp99,000",
          projects: "3 projects",
          storage: "15 GB permanent",
          renderCap: "30 render min / mo",
          byokNote: "Full BYOK",
        },
        {
          id: "pass-pro",
          name: "Pro Pass",
          priceIdr: "Rp199,000",
          projects: "10 projects",
          storage: "50 GB permanent",
          renderCap: "90 render min / mo",
          byokNote: "BYOK + priority queue",
        },
        {
          id: "pass-studio",
          name: "Studio Pass",
          priceIdr: "Rp399,000",
          projects: "Unlimited projects",
          storage: "150 GB permanent",
          renderCap: "240 render min / mo",
          byokNote: "5 seats + BYOK",
        },
      ] as PassTier[],
    },
  },
  faq: {
    heading: "Frequently asked questions",
    items: [
      {
        id: "faq-1",
        question: "What is the difference between PAYG Credits and Studio Pass?",
        answer:
          "PAYG Credits let you top up via QRIS with zero monthly subscription and no API key setup. Studio Pass is a monthly workspace plan that unlocks BYOK API keys, permanent project storage, included cloud render minutes, and multiple channels.",
      },
      {
        id: "faq-2",
        question: "Can I edit scenes, captions, and styles after generation?",
        answer:
          "Yes. Every scene template, caption word, color token, duration, and background audio track remains editable in Motivebox Studio without regenerating the full episode.",
      },
      {
        id: "faq-3",
        question: "Can I run Motivebox locally on my own computer?",
        answer:
          "Yes. Motivebox runs locally via Docker Compose with its Rust backend, PostgreSQL durable job queue, Remotion renderer, and FFmpeg normalizer with no mandatory cloud infrastructure.",
      },
      {
        id: "faq-4",
        question: "What happens if my Studio Pass subscription expires?",
        answer:
          "Your work is never deleted immediately. You retain full read and export access during a 30-day grace window, and your primary project transitions cleanly to PAYG access.",
      },
    ] as FaqItem[],
  },
  closing: {
    heading: "Make ideas move.",
    subcopy:
      "Launch Motivebox Studio in your browser to inspect the timeline, live Remotion canvas, and Cmd+K co-editor.",
    cta: "Start creating",
  },
  footer: {
    copyright: "MOTIVEBOX. Make ideas move.",
    privacyBody:
      "In local mode, all projects and media stay on your own machine. In cloud mode, BYOK API credentials are encrypted at rest and used only for jobs you explicitly trigger.",
    termsBody:
      "You retain 100% ownership of your scripts, visual identities, and exported MP4 videos. PAYG QRIS credits remain valid for 12 rolling months from your latest top-up.",
  },
} as const;
