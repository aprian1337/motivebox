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
  tagline: string;
  priceIdr: string;
  credits: string;
  videoEstimate: string;
  featured?: boolean;
  features: Array<{ label: string; included: boolean }>;
}

export interface PassPlan {
  id: string;
  name: string;
  tagline: string;
  monthlyPrice: string;
  yearlyPrice: string;
  ctaLabel: string;
  featured?: boolean;
  features: Array<{ label: string; included: boolean }>;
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
      { id: "feat-hook", title: "Opening Hook", tag: "Motion Canvas", previewFrame: 24 },
      { id: "feat-compare", title: "Split Compare", tag: "Myth vs Fact", previewFrame: 125 },
      { id: "feat-stat", title: "Kinetic Stat", tag: "Data Callout", previewFrame: 295 },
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
    heading: "Simple pricing for every creator",
    subcopy:
      "Choose a monthly Studio Pass with BYOK and permanent storage, or top up one-time QRIS credit packs with zero subscription.",
    trustRow: [
      "QRIS & local Indonesian payments",
      "Cancel or switch anytime",
      "12-month rolling credit validity",
      "30-day export grace window",
    ],
    passPlans: [
      {
        id: "pass-editor",
        name: "Editor Pass",
        tagline: "For solo creators building consistent channels",
        monthlyPrice: "Rp99k",
        yearlyPrice: "Rp79k",
        ctaLabel: "Start with Editor",
        features: [
          { label: "3 active projects & 10 characters", included: true },
          { label: "15 GB permanent project storage", included: true },
          { label: "30 cloud render minutes / month", included: true },
          { label: "Full BYOK API key support", included: true },
          { label: "50 AI Co-Editor edits / month", included: true },
          { label: "Priority render queue", included: false },
          { label: "Team seats & shared brand kits", included: false },
        ],
      },
      {
        id: "pass-pro",
        name: "Pro Pass",
        tagline: "For active creators publishing multiple series",
        monthlyPrice: "Rp199k",
        yearlyPrice: "Rp159k",
        ctaLabel: "Start with Pro",
        featured: true,
        features: [
          { label: "10 active projects & 30 characters", included: true },
          { label: "50 GB permanent project storage", included: true },
          { label: "90 cloud render minutes / month", included: true },
          { label: "Full BYOK + +15% credit pack bonus", included: true },
          { label: "150 AI Co-Editor edits / month", included: true },
          { label: "Priority cloud render queue", included: true },
          { label: "Team seats & shared workspaces", included: false },
        ],
      },
      {
        id: "pass-studio",
        name: "Studio Pass",
        tagline: "For small content studios and production teams",
        monthlyPrice: "Rp399k",
        yearlyPrice: "Rp319k",
        ctaLabel: "Launch Studio Plan",
        features: [
          { label: "Unlimited projects & 50 characters", included: true },
          { label: "150 GB permanent project storage", included: true },
          { label: "240 cloud render minutes / month", included: true },
          { label: "Full BYOK + +20% credit pack bonus", included: true },
          { label: "400 AI Co-Editor edits / month", included: true },
          { label: "Priority cloud render queue", included: true },
          { label: "Up to 5 team seats & shared brand kits", included: true },
        ],
      },
    ] as PassPlan[],
    creditPacks: [
      {
        id: "pack-50",
        name: "Starter Pack",
        tagline: "Test your first animated episodes via QRIS",
        priceIdr: "Rp50k",
        credits: "250 credits",
        videoEstimate: "~2 to 3 videos (60s)",
        features: [
          { label: "1 active project + full Studio editor", included: true },
          { label: "12-month rolling credit validity", included: true },
          { label: "90-day rolling media retention", included: true },
          { label: "Zero monthly subscription", included: true },
        ],
      },
      {
        id: "pack-99",
        name: "Creator Pack",
        tagline: "Most flexible pack for weekly solo channels",
        priceIdr: "Rp99k",
        credits: "520 credits",
        videoEstimate: "~4 to 6 videos (60s)",
        featured: true,
        features: [
          { label: "1 active project + full Studio editor", included: true },
          { label: "12-month rolling credit validity", included: true },
          { label: "90-day rolling media retention", included: true },
          { label: "Clean 1080p MP4 (-14 LUFS) export", included: true },
        ],
      },
      {
        id: "pack-249",
        name: "Pro Pack",
        tagline: "Built for multi-part series and daily sprints",
        priceIdr: "Rp249k",
        credits: "1,400 credits",
        videoEstimate: "~10 to 15 videos (60s)",
        features: [
          { label: "1 active project + full Studio editor", included: true },
          { label: "12-month rolling credit validity", included: true },
          { label: "90-day rolling media retention", included: true },
          { label: "Lower effective cost per credit", included: true },
        ],
      },
      {
        id: "pack-499",
        name: "Studio Pack",
        tagline: "Highest volume pack for production batches",
        priceIdr: "Rp499k",
        credits: "3,000 credits",
        videoEstimate: "~20 to 33 videos (60s)",
        features: [
          { label: "1 active project + full Studio editor", included: true },
          { label: "12-month rolling credit validity", included: true },
          { label: "90-day rolling media retention", included: true },
          { label: "Best per-credit QRIS rate", included: true },
        ],
      },
    ] as CreditPack[],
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
