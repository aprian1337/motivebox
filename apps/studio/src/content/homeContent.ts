export const STEPS = [
  {
    title: "Start with a question",
    body: "Motivebox looks for sources, summarizes them and lists the links. You read them before a word is written.",
  },
  {
    title: "Approve the script",
    body: "Pick one of three opening lines, then edit the script until it sounds like you. Nothing is recorded before that.",
  },
  {
    title: "Get scenes cut to the voice",
    body: "The narration sets the timing. Every scene uses your channel's colors, fonts and host, with captions on every word.",
  },
  {
    title: "Fix one scene, export",
    body: "Change a headline, move a caption or redraw a single scene. The other scenes stay as they are. Then export the MP4.",
  },
] as const;

export const TEMPLATES = [
  { variant: "hook", title: "Opening title", body: "One line, large enough to stop a thumb." },
  { variant: "compare", title: "Compare two", body: "The myth and the fact, side by side." },
  { variant: "character", title: "Host explains", body: "Your recurring character with four expressions." },
  { variant: "stat", title: "Big number", body: "The figure people should remember." },
] as const;

export const PASSES = [
  {
    name: "Editor",
    price: "Rp99k",
    audience: "One person, one to three channels",
    points: ["3 projects", "15 GB storage", "30 render minutes a month"],
  },
  {
    name: "Pro",
    price: "Rp199k",
    audience: "Several series every week",
    points: ["10 projects", "50 GB storage", "90 render minutes a month"],
  },
  {
    name: "Studio",
    price: "Rp399k",
    audience: "Small teams",
    points: ["Unlimited projects, 5 seats", "150 GB storage", "240 render minutes a month"],
  },
] as const;

export const FAQ = [
  {
    question: "Can I change a video after it is generated?",
    answer:
      "Yes. Layouts, headlines, caption words, timing, colors, fonts and music all stay editable. Only a new drawing or a new recording makes a paid call.",
  },
  {
    question: "Which AI providers does it use?",
    answer:
      "Your own account at OpenRouter covers research, writing, drawing and voice. You can also use ElevenLabs directly for the voice. The Costs page lists every call.",
  },
  {
    question: "How does a channel stay consistent?",
    answer:
      "A project stores the look, the cast, the voice and the tone as numbered versions. New episodes start from the latest one. Older episodes keep theirs.",
  },
  {
    question: "Can I run it on my own computer?",
    answer:
      "Yes. The server, database, renderer and Studio start with Docker Compose. Your files stay on your machine, except for what is sent to the AI providers you configure.",
  },
  {
    question: "Which formats can I export?",
    answer:
      "1080p MP4 at 30 frames per second, vertical 9:16 or wide 16:9, leveled to -14 LUFS for YouTube, TikTok and Reels.",
  },
] as const;

export const LEGAL = {
  privacy: {
    title: "Privacy",
    body: "On your own machine, projects and media stay on that machine. Text you ask Motivebox to research, write or speak is sent to the AI providers you configure. The demo on this site stores nothing.",
  },
  terms: {
    title: "Terms",
    body: "You own the scripts, characters and videos you make. Check facts and rights before you publish: sources and generated text can be wrong.",
  },
} as const;
