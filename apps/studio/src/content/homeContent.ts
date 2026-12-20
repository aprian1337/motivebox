export interface HeroPreset {
  id: string;
  label: string;
  prompt: string;
}

export interface TimelineSceneItem {
  id: string;
  index: string;
  shortLabel: string;
  title: string;
  template: string;
  durationSec: number;
  seekFrame: number;
}

export interface CapabilityItem {
  id: "identity" | "captions" | "coeditor" | "export";
  number: string;
  title: string;
  summary: string;
  detail: string;
}

export interface TemplateSlide {
  id: string;
  name: string;
  tag: string;
  description: string;
  previewFrame: number;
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
    brand: "Motivebox",
    links: [
      { label: "Showcase", href: "#showcase" },
      { label: "Capabilities", href: "#capabilities" },
      { label: "Templates", href: "#templates" },
      { label: "Pricing", href: "#pricing" },
    ],
    cta: "Open Studio",
  },
  hero: {
    headlineLine1: "Turn one story into",
    headlineLine2: "an animated episode",
    subheadline:
      "Write your script, lock your character and visual identity, and direct every 9:16 scene, caption, and audio track before exporting broadcast-ready MP4s.",
    inputPlaceholder: "Describe a story idea or paste a short script...",
    primaryCta: "Create in Studio",
    secondaryCta: "Try Sample",
    proofLine:
      "Run locally on your own machine with Docker, or top up with QRIS credits with zero monthly lock in.",
    presets: [
      {
        id: "muscle-soreness",
        label: "Why muscles ache 48 hours after training",
        prompt: "Why do muscles feel sore two days after a workout?",
      },
      {
        id: "compound-interest",
        label: "How compound interest grows in 60 seconds",
        prompt: "Explain how compound interest multiplies small monthly savings.",
      },
      {
        id: "caffeine-brain",
        label: "How caffeine blocks sleep signals",
        prompt: "Show how caffeine blocks adenosine receptors in 45 seconds.",
      },
    ] as HeroPreset[],
  },
  scenes: [
    {
      id: "sc_01",
      index: "01",
      shortLabel: "Hook",
      title: "Opening Hook Title",
      template: "Hook Title Card",
      durationSec: 3.5,
      seekFrame: 24,
    },
    {
      id: "sc_02",
      index: "02",
      shortLabel: "Compare",
      title: "Myth vs Mechanism",
      template: "Split Compare",
      durationSec: 2.5,
      seekFrame: 125,
    },
    {
      id: "sc_03",
      index: "03",
      shortLabel: "Explain",
      title: "Muscle Fiber Adaptation",
      template: "Character Explain",
      durationSec: 2.5,
      seekFrame: 205,
    },
    {
      id: "sc_04",
      index: "04",
      shortLabel: "Stat",
      title: "48 Hour Recovery Peak",
      template: "Kinetic Stat Callout",
      durationSec: 3.3,
      seekFrame: 295,
    },
    {
      id: "sc_05",
      index: "05",
      shortLabel: "Outro",
      title: "Channel Sign Off",
      template: "Outro CTA",
      durationSec: 3.4,
      seekFrame: 395,
    },
  ] as TimelineSceneItem[],
  taglineReveal:
    "Not a black box generator that locks your output. Every scene, caption, color, and frame stays under your direction.",
  splitCompare: {
    heading: "From plain script to animated frame",
    subheading:
      "Drag the divider to compare a structured scene draft against the live 1080x1920 Remotion render.",
    leftLabel: "Structured Script",
    rightLabel: "Animated Frame",
  },
  capabilities: {
    heading: "Built like a real editing room",
    subheading:
      "Every stage of animated storytelling lives in one unified workspace, from brand lock to final loudness mastering.",
    items: [
      {
        id: "identity",
        number: "01",
        title: "Project Identity Lock",
        summary: "Keep characters, colors, typography, and voice tone consistent across every episode.",
        detail:
          "Define your channel bible once. Proposed updates always ask for explicit approval and keep full version history.",
      },
      {
        id: "captions",
        number: "02",
        title: "Karaoke Captions & Safe Zones",
        summary: "Word level timing with live TikTok, Reels, and YouTube Shorts safe margin guides.",
        detail:
          "Switch between Word Highlight, Clean Subtitle Bar, and Kinetic Pop without re rendering your narration.",
      },
      {
        id: "coeditor",
        number: "03",
        title: "Cmd+K AI Co Editor",
        summary: "Describe targeted edits in plain language and preview the exact patch diff live.",
        detail:
          "Inspect every change directly on the canvas before applying, with instant undo and clear credit estimates.",
      },
      {
        id: "export",
        number: "04",
        title: "Local First & Cloud Mastering",
        summary: "Export deterministic 30 fps H.264 MP4s normalized to broadcast loudness.",
        detail:
          "Run the full Rust, PostgreSQL, Remotion, and FFmpeg pipeline locally or scale on managed cloud workers.",
      },
    ] as CapabilityItem[],
  },
  templates: {
    heading: "Scene templates engineered for retention",
    subheading:
      "Every beat renders from deterministic vector motion and structured layouts that stay crisp at 1080x1920.",
    slides: [
      {
        id: "tpl-hook",
        name: "Hook Title Card",
        tag: "Opening 3s",
        description: "High contrast headline entrance with animated MotionCanvas vector arcs and channel badge.",
        previewFrame: 24,
      },
      {
        id: "tpl-split",
        name: "Split Compare",
        tag: "Myth vs Fact",
        description: "Side by side visual contrast card built to clarify comparisons in a single glance.",
        previewFrame: 125,
      },
      {
        id: "tpl-char",
        name: "Character Explain",
        tag: "Host Beat",
        description: "Consistent host presenter layout anchored to your channel palette and caption safe zone.",
        previewFrame: 205,
      },
      {
        id: "tpl-stat",
        name: "Kinetic Stat Callout",
        tag: "Data Proof",
        description: "Animated numeric callout synchronized with narrated word timestamps.",
        previewFrame: 295,
      },
      {
        id: "tpl-outro",
        name: "Outro CTA",
        tag: "Closing",
        description: "Consistent episode sign off with brand accent lock and smooth audio fade.",
        previewFrame: 395,
      },
    ] as TemplateSlide[],
  },
  pricing: {
    heading: "Simple pricing in Indonesian Rupiah",
    subheading:
      "Start with Pay As You Go QRIS credit packs with zero monthly commitment, or unlock BYOK API keys and permanent multi channel storage with Studio Pass.",
    payg: {
      title: "Pay As You Go Credits",
      subtitle: "Top up with QRIS whenever you produce. No recurring monthly bill.",
      cta: "Preview Cost Estimator",
      rules: [
        "1 active project with full Studio timeline and editor access",
        "12 month rolling credit validity from your latest top up",
        "90 day rolling asset retention for generated media",
        "Upfront credit estimate shown before every render",
      ],
      packs: [
        {
          id: "pack-50",
          name: "Starter",
          priceIdr: "Rp50.000",
          credits: "500 credits",
          estimate: "Great for testing your first 3 to 5 short animated episodes.",
        },
        {
          id: "pack-99",
          name: "Creator",
          priceIdr: "Rp99.000",
          credits: "1,050 credits",
          estimate: "Built for weekly solo channels producing 8 to 10 shorts.",
        },
        {
          id: "pack-249",
          name: "Series",
          priceIdr: "Rp249.000",
          credits: "2,800 credits",
          estimate: "Ideal for daily publishing sprints and multi part series.",
        },
        {
          id: "pack-499",
          name: "Batch",
          priceIdr: "Rp499.000",
          credits: "5,900 credits",
          estimate: "Lowest per credit rate for small production studios.",
        },
      ] as CreditPack[],
    },
    pass: {
      title: "Studio Pass + BYOK",
      subtitle: "Connect your own OpenRouter, Anthropic, OpenAI, Gemini, or ElevenLabs API keys.",
      cta: "Open Motivebox Studio",
      rules: [
        "Bring Your Own Key across all paid Studio Pass tiers",
        "Permanent project storage within plan fair use quotas",
        "Included monthly cloud render minutes and multi channel workspaces",
        "Projects remain readable and exportable for 30 days if a pass expires",
      ],
      tiers: [
        {
          id: "pass-creator",
          name: "Creator",
          priceIdr: "Rp99.000",
          projects: "3 projects",
          storage: "25 GB permanent",
          renderCap: "45 render min / mo",
          byokNote: "Full BYOK",
        },
        {
          id: "pass-pro",
          name: "Creator Pro",
          priceIdr: "Rp199.000",
          projects: "10 projects",
          storage: "100 GB permanent",
          renderCap: "150 render min / mo",
          byokNote: "BYOK + priority queue",
        },
        {
          id: "pass-studio",
          name: "Studio",
          priceIdr: "Rp399.000",
          projects: "Unlimited projects",
          storage: "300 GB permanent",
          renderCap: "400 render min / mo",
          byokNote: "Team workspaces + BYOK",
        },
      ] as PassTier[],
    },
  },
  faq: {
    heading: "Frequently asked questions",
    items: [
      {
        id: "faq-1",
        question: "What is the difference between QRIS Credits and Studio Pass?",
        answer:
          "QRIS Credits let you generate and render videos with zero monthly subscription and no API key setup. Studio Pass is built for regular creators who want to connect their own AI provider keys, store multiple channels permanently, and receive monthly cloud render minutes.",
      },
      {
        id: "faq-2",
        question: "Can I edit scenes and captions after generation?",
        answer:
          "Yes. Every scene template, caption word, color token, duration, and background track stays editable directly inside Motivebox Studio without regenerating the whole episode.",
      },
      {
        id: "faq-3",
        question: "Can I run Motivebox locally on my own computer?",
        answer:
          "Yes. Motivebox runs locally via Docker Compose with its Rust backend, PostgreSQL job queue, Remotion renderer, and FFmpeg normalizer with no mandatory cloud infrastructure.",
      },
      {
        id: "faq-4",
        question: "Which AI providers are supported in BYOK mode?",
        answer:
          "BYOK supports OpenRouter, official Anthropic, OpenAI, Google Gemini, ElevenLabs, and custom OpenAI compatible endpoints.",
      },
      {
        id: "faq-5",
        question: "What happens to my projects if my Studio Pass expires?",
        answer:
          "Your projects are never deleted immediately. You retain read and export access for 30 days so you can renew or download all assets safely.",
      },
      {
        id: "faq-6",
        question: "What export resolution and audio loudness do I get?",
        answer:
          "Exports render deterministic 1080x1920 or 1920x1080 H.264 MP4 files at 30 fps with AAC audio mastered to broadcast loudness (14 LUFS).",
      },
    ] as FaqItem[],
  },
  finalCta: {
    heading: "Direct your next episode in Motivebox Studio",
    subheading:
      "Open the live browser workstation right now to scrub scenes, test caption styles, and inspect Cmd+K edits.",
    cta: "Open Motivebox Studio",
  },
  footer: {
    copyright: "Motivebox Studio. Animated storytelling platform for creators.",
    privacyBody:
      "In local mode, all projects and assets remain on your own machine. In cloud mode, BYOK provider credentials are encrypted at rest and used strictly for jobs you explicitly trigger.",
    termsBody:
      "You own 100% of the scripts, identities, and exported videos you create in Motivebox Studio. QRIS credit packs remain valid for 12 rolling months from your latest top up.",
  },
} as const;
