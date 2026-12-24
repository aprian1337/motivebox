import type { RakaExpression } from "../components/Raka.js";

/** What the host says in the hero, one topic per film color. */
export const TOPICS: Array<{
  color: string;
  name: string;
  line: string;
  expression: RakaExpression;
}> = [
  {
    color: "#FCC24C",
    name: "Muscles",
    line: "Why do muscles hurt two days later?",
    expression: "explaining",
  },
  {
    color: "#FF6DA6",
    name: "Heart",
    line: "Your heart beats 100,000 times a day",
    expression: "surprised",
  },
  {
    color: "#4CC38A",
    name: "Bacteria",
    line: "Wait, half of you is bacteria?",
    expression: "curious",
  },
  {
    color: "#B593FF",
    name: "Interest",
    line: "How does interest sneak up on you?",
    expression: "neutral",
  },
];

export const CLIPS: Array<{ id: string; wide?: boolean }> = [
  { id: "heart" },
  { id: "earth" },
  { id: "coffee", wide: true },
  { id: "host" },
  { id: "interest" },
  { id: "galaxy" },
  { id: "sleep", wide: true },
  { id: "bacteria" },
];

export const STEPS = [
  {
    title: "It reads first",
    body: "Give it a question. Motivebox finds sources, sums them up and hands you the links, so you can check a claim before it becomes a line.",
    color: "#4CC38A",
  },
  {
    title: "You pick the words",
    body: "Choose one of three openings and edit the script until it sounds like you. Nothing is recorded until you say so.",
    color: "#FCC24C",
  },
  {
    title: "Scenes land on the beat",
    body: "The recorded voice sets the timing. Every scene cuts to it, and every word gets its caption.",
    color: "#B593FF",
  },
  {
    title: "Fix one thing, export",
    body: "Redraw a single scene, move one caption, change a color. The rest stays put. Then download the MP4.",
    color: "#FF6DA6",
  },
] as const;

export const SOURCES = [
  {
    title: "Delayed onset muscle soreness: treatment strategies and performance factors",
    from: "Sports Medicine, 2003",
  },
  {
    title: "Treatment and prevention of delayed onset muscle soreness",
    from: "Journal of Strength and Conditioning Research, 2003",
  },
] as const;

export const OPENINGS = [
  "It was never lactic acid.",
  "The second day is the worst for a reason.",
  "Why does leg day punish you on Thursday?",
] as const;

export const PLANS = [
  {
    name: "Editor",
    price: { IDR: "Rp99k", USD: "$9" },
    audience: "One person, a few channels",
    points: ["3 projects", "15 GB storage", "30 export minutes a month"],
  },
  {
    name: "Pro",
    price: { IDR: "Rp199k", USD: "$19" },
    audience: "Several series every week",
    points: ["10 projects", "50 GB storage", "90 export minutes a month"],
  },
  {
    name: "Studio",
    price: { IDR: "Rp399k", USD: "$39" },
    audience: "A small team",
    points: ["Unlimited projects, 5 seats", "150 GB storage", "240 export minutes a month"],
  },
] as const;

export const FAQ = [
  {
    question: "Can I change a video after it is made?",
    answer:
      "Yes. Layouts, headlines, caption words, timing, colors, fonts and music stay editable. Only a new drawing or a new recording makes a paid call.",
  },
  {
    question: "Which AI does it use?",
    answer:
      "Your own OpenRouter account covers research, writing, drawing and voice. You can also use ElevenLabs directly for the voice. The Costs page lists every call.",
  },
  {
    question: "How does a channel stay consistent?",
    answer:
      "A project stores the look, the cast, the voice and the tone as numbered versions. New episodes start from the latest one, and older episodes keep theirs.",
  },
  {
    question: "Can I run it on my own computer?",
    answer:
      "Yes. Docker Compose starts the server, database, renderer and Studio. Your files stay on your machine, except for what is sent to the AI providers you configure.",
  },
  {
    question: "What can I export?",
    answer:
      "1080p MP4 at 30 frames per second, vertical or wide, at the loudness YouTube, TikTok and Reels expect.",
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
