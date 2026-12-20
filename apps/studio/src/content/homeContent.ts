export interface PipelineStage {
  id: "research" | "identity" | "timeline" | "mastering";
  number: string;
  title: string;
  summary: string;
  detail: string;
  outputSpec: string;
}

export interface TemplateSpecimen {
  id: "hook" | "compare" | "character" | "stat";
  frame: string;
  title: string;
  templateCode: string;
  purpose: string;
  durationLabel: string;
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
      { label: "Workstation", href: "#workspace" },
      { label: "Templates", href: "#templates" },
      { label: "Pricing", href: "#pricing" },
      { label: "FAQ", href: "#faq" },
    ],
    secondaryAction: "Open Studio",
    primaryCta: "Start creating",
  },
  hero: {
    headlineLines: ["Make", "ideas"],
    headlineAccent: "move.",
    subcopy:
      "Produce multi-scene animated explainers from a single brief. Lock your character bible, edit word-timed captions on a real timeline, and master 1080p MP4s at -14 LUFS.",
    primaryCta: "Start creating",
    secondaryCta: "Inspect workstation",
    architectureFacts: [
      { label: "Composition Engine", value: "Declarative Remotion 30 fps" },
      { label: "Channel Consistency", value: "Versioned Character & Style Bible" },
      { label: "Execution Modes", value: "Local Docker or Cloud Queue" },
    ],
  },
  pipeline: {
    heading: "From topic brief to broadcast MP4 in four editable stages",
    subcopy:
      "Every stage writes to an explicit, versioned SceneDocumentV1 contract so you can adjust any hook, word cue, or scene visual without rebuilding the rest of the episode.",
    stages: [
      {
        id: "research",
        number: "01",
        title: "Cited Research & Spoken Script",
        summary: "Ground claims in verifiable web sources and draft three opening hook angles.",
        detail:
          "Review cited literature alongside live word count, speaking duration, and upfront TTS credit estimates before synthesizing audio.",
        outputSpec: "sources[] + narration_segment + 3 hook variants",
      },
      {
        id: "identity",
        number: "02",
        title: "Locked Project Identity & Voice",
        summary: "Pin visual palette tokens, recurring 2D vector hosts, and TTS pronunciation rules.",
        detail:
          "Each saved identity snapshot receives an immutable version number so new episodes inherit your channel look without altering past videos.",
        outputSpec: "ProjectIdentity v1 + pose kit + phonetic map",
      },
      {
        id: "timeline",
        number: "03",
        title: "Timeline Canvas & Cmd+K Co-Editor",
        summary: "Scrub frame-accurate scenes, nudge word cues in milliseconds, or preview JSON diffs.",
        detail:
          "Press Cmd+K to request targeted edits in plain English. Preview exact JSON patches live on canvas and approve any credit-bearing visual regen explicitly.",
        outputSpec: "SceneDocumentV1 + word_cues[] + dry-run diff",
      },
      {
        id: "mastering",
        number: "04",
        title: "Deterministic -14 LUFS MP4 Master",
        summary: "Validate schema integrity and render 1080p H.264 video with EBU R128 loudness.",
        detail:
          "An isolated Remotion + two-pass FFmpeg worker renders clean 9:16 or 16:9 MP4 files with sidechain-ducked CC0 background music.",
        outputSpec: "1080x1920 / 1920x1080 · 30 fps · -14.0 LUFS",
      },
    ] as PipelineStage[],
  },
  workstation: {
    heading: "Built like an editing bay, not a prompt box",
    subcopy:
      "Test the platform safe-zone HUD and aspect framing below, or jump straight into the live Motivebox Studio workspace.",
  },
  templates: {
    heading: "Structured Remotion scene templates for vertical and widescreen series",
    subcopy:
      "Combine six deterministic motion templates with custom declarative scenes. Every headline, stat callout, camera move, and caption offset stays editable.",
    specimens: [
      {
        id: "hook",
        frame: "F 024",
        title: "Opening Hook Card",
        templateCode: "hook_title_card",
        purpose: "Stops scroll in the first 3.5 seconds with kinetic vector motion and topic badge.",
        durationLabel: "00:03.5",
      },
      {
        id: "compare",
        frame: "F 125",
        title: "Myth vs Fact Split",
        templateCode: "split_compare",
        purpose: "Contrasts a common misconception against cited evidence in two timed beats.",
        durationLabel: "00:02.5",
      },
      {
        id: "character",
        frame: "F 210",
        title: "Host Character Explain",
        templateCode: "character_explain",
        purpose: "Pairs your recurring 2D channel narrator with four reusable expression poses.",
        durationLabel: "00:02.5",
      },
      {
        id: "stat",
        frame: "F 295",
        title: "Kinetic Stat Callout",
        templateCode: "kinetic_stat_callout",
        purpose: "Highlights a decisive quantitative takeaway with plotted curve motion.",
        durationLabel: "00:03.3",
      },
    ] as TemplateSpecimen[],
  },
  taglineStatement:
    "Every scene, word cue, palette token, and loudness target stays under your direct control from first draft to final render.",
  pricing: {
    heading: "Predictable pricing for solo channels and small studios",
    subcopy:
      "Subscribe to a monthly Studio Pass for BYOK API keys and permanent storage, or buy one-time QRIS credit packs with zero subscription.",
    trustRow: [
      "QRIS & local Indonesian payments",
      "Cancel or switch plans anytime",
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
        ctaLabel: "Choose Editor Pass",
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
        ctaLabel: "Choose Pro Pass",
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
        ctaLabel: "Choose Studio Pass",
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
        tagline: "Flexible pack for weekly solo channels",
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
    heading: "Questions about production, billing, and local mode",
    subcopy:
      "Straight answers on how PAYG QRIS credits, BYOK keys, and local Docker rendering work together.",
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
        question: "Does Cmd+K AI Co-Editor spend credits before I approve an edit?",
        answer:
          "Drafting a dry-run JSON patch previews live on the Remotion canvas first. Any scene visual or voice regeneration that costs extra credits is listed separately as an explicit opt-in checkbox before you apply.",
      },
      {
        id: "faq-4",
        question: "How does the Project Identity lock keep recurring series consistent?",
        answer:
          "Your style tokens, character traits, expression poses, and pronunciation rules are saved as immutable Project Identity versions. Existing videos stay pinned to their original version while new episodes inherit the latest approved bible.",
      },
      {
        id: "faq-5",
        question: "Can I run Motivebox locally on my own computer?",
        answer:
          "Yes. Motivebox runs locally via Docker Compose with its Rust backend, PostgreSQL durable job queue, Remotion renderer, and FFmpeg normalizer with no mandatory cloud services.",
      },
      {
        id: "faq-6",
        question: "What happens if my Studio Pass subscription expires?",
        answer:
          "Your work is never deleted immediately. You retain full read and export access during a 30-day grace window, and your primary project transitions cleanly to PAYG access.",
      },
    ] as FaqItem[],
  },
  closing: {
    heading: "Make ideas move.",
    subcopy:
      "Open Motivebox Studio in your browser to inspect the five-scene starter episode, word-aligned captions, and Cmd+K patch editor.",
    cta: "Start creating",
  },
  footer: {
    copyright: "MOTIVEBOX Studio. Make ideas move.",
    privacyBody:
      "In local mode, all projects and media stay on your own machine. In cloud mode, BYOK API credentials are encrypted at rest and used only for jobs you explicitly trigger.",
    termsBody:
      "You retain 100% ownership of your scripts, visual identities, and exported MP4 videos. PAYG QRIS credits remain valid for 12 rolling months from your latest top-up.",
  },
} as const;
