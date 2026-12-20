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
      { label: "Workflow", href: "#workflow" },
      { label: "Scene examples", href: "#featured" },
      { label: "Pricing", href: "#pricing" },
      { label: "FAQ", href: "#faq" },
    ],
    secondaryAction: "Studio",
    primaryCta: "Open Studio",
  },
  hero: {
    headlineTop: "An edit suite",
    headlineAccent: "for explainers.",
    subcopy:
      "Write the brief, build scenes, shape the voice, and finish the cut without bouncing between disconnected tools.",
    primaryCta: "Open Studio",
    secondaryCta: "Explore the workflow",
  },
  workflow: [
    { id: "imagine", title: "Set the idea", subtitle: "Start with a topic and point of view" },
    { id: "create", title: "Build the scenes", subtitle: "Shape visuals around the narration" },
    { id: "refine", title: "Edit the details", subtitle: "Tune timing, captions, and style" },
    { id: "deliver", title: "Prepare the export", subtitle: "Review the finished composition" },
  ] as WorkflowStage[],
  featured: {
    heading: "Three scene formats. One editable timeline.",
    subcopy:
      "Hooks, comparisons and data-led scenes are starting points—not flattened templates. Every scene stays on the timeline, ready to change.",
    planCardHeading: "Choose how you fund production.",
    planCardCta: "Compare pricing",
    pieces: [
      { id: "feat-hook", title: "Opening Hook", tag: "Motion Canvas", previewFrame: 24 },
      { id: "feat-compare", title: "Split Compare", tag: "Myth vs Fact", previewFrame: 125 },
      { id: "feat-stat", title: "Kinetic Stat", tag: "Data Callout", previewFrame: 295 },
    ] as FeaturedPiece[],
  },
  capabilities: {
    heading: "The parts stay editable.",
    subcopy:
      "Keep project identity, captions, scene changes, and audio finishing in the same production workspace.",
    items: [
      {
        id: "identity",
        number: "01",
        title: "Project Identity System",
        summary: "Keep characters, palette tokens, typography, and voice rules together.",
        detail:
          "Episodes inherit the approved visual and storytelling bible. Proposed identity updates require explicit approval.",
      },
      {
        id: "captions",
        number: "02",
        title: "Timed Captions & Safe Zones",
        summary: "Edit word level timing and check TikTok, Reels, and Shorts safe margins.",
        detail:
          "Switch caption presets, edit transcript words inline, and adjust safe margins without regenerating audio.",
      },
      {
        id: "coeditor",
        number: "03",
        title: "Contextual Co-Editor",
        summary: "Describe a targeted edit and inspect the proposed changes before applying them.",
        detail:
          "Review patch diffs on the canvas, undo or redo edits, and see estimated credit costs before media regeneration.",
      },
      {
        id: "mastering",
        number: "04",
        title: "Local and Cloud Mastering",
        summary: "Prepare 1080p MP4 output with audio normalized to the project target.",
        detail:
          "Run the Rust, PostgreSQL, Remotion, and FFmpeg pipeline locally with Docker Compose or use cloud workers.",
      },
    ] as CapabilityPillar[],
  },
  pricing: {
    heading: "Choose how you fund production",
    subcopy:
      "Use one time QRIS credit packs or a monthly Studio Pass with BYOK keys, project storage, and included cloud render minutes.",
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
        ctaLabel: "Open Studio preview",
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
        ctaLabel: "Open Studio preview",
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
        ctaLabel: "Open Studio preview",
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
        tagline: "For multi part series and regular production",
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
        tagline: "For larger batches and recurring series",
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
    heading: "Questions before you make the first cut",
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
      "Open the editor to inspect the scene list, live Remotion canvas, and contextual edit controls.",
    cta: "Open Studio",
  },
  footer: {
    copyright: "MOTIVEBOX. Make ideas move.",
    privacyBody:
      "In local mode, all projects and media stay on your own machine. In cloud mode, BYOK API credentials are encrypted at rest and used only for jobs you explicitly trigger.",
    termsBody:
      "You retain 100% ownership of your scripts, visual identities, and exported MP4 videos. PAYG QRIS credits remain valid for 12 rolling months from your latest top-up.",
  },
} as const;
