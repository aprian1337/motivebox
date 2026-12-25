import type { RakaExpression } from "../components/Raka.js";
import { t } from "../lib/i18n.js";

/** What the host says in the hero, one topic per film color. */
export const TOPICS: Array<{
  color: string;
  name: string;
  line: string;
  expression: RakaExpression;
}> = [
  {
    color: "#FCC24C",
    name: t("Muscles"),
    line: t("Why do muscles hurt two days later?"),
    expression: "explaining",
  },
  {
    color: "#FF6DA6",
    name: t("Heart"),
    line: t("Your heart beats 100,000 times a day"),
    expression: "surprised",
  },
  {
    color: "#4CC38A",
    name: t("Bacteria"),
    line: t("Wait, half of you is bacteria?"),
    expression: "curious",
  },
  {
    color: "#B593FF",
    name: t("Interest"),
    line: t("How does interest sneak up on you?"),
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
    title: t("It reads first"),
    body: t(
      "Give it a question. Motivebox finds sources, sums them up and hands you the links, so you can check a claim before it becomes a line."
    ),
    color: "#4CC38A",
  },
  {
    title: t("You pick the words"),
    body: t(
      "Choose one of three openings and edit the script until it sounds like you. Nothing is recorded until you say so."
    ),
    color: "#FCC24C",
  },
  {
    title: t("Scenes land on the beat"),
    body: t(
      "The recorded voice sets the timing. Every scene cuts to it, and every word gets its caption."
    ),
    color: "#B593FF",
  },
  {
    title: t("Fix one thing, export"),
    body: t(
      "Redraw a single scene, move one caption, change a color. The rest stays put. Then download the MP4."
    ),
    color: "#FF6DA6",
  },
] as const;

export const SOURCES = [
  {
    title: t("Delayed onset muscle soreness: treatment strategies and performance factors"),
    from: t("Sports Medicine, 2003"),
  },
  {
    title: t("Treatment and prevention of delayed onset muscle soreness"),
    from: t("Journal of Strength and Conditioning Research, 2003"),
  },
] as const;

export const OPENINGS = [
  t("It was never lactic acid."),
  t("The second day is the worst for a reason."),
  t("Why does leg day punish you on Thursday?"),
] as const;

export const PLANS = [
  {
    name: t("Editor"),
    price: { IDR: "Rp99k", USD: "$9" },
    audience: t("One person, a few channels"),
    points: ["3 projects", "15 GB storage", t("30 export minutes a month")],
  },
  {
    name: t("Pro"),
    price: { IDR: "Rp199k", USD: "$19" },
    audience: t("Several series every week"),
    points: ["10 projects", "50 GB storage", t("90 export minutes a month")],
  },
  {
    name: t("Studio"),
    price: { IDR: "Rp399k", USD: "$39" },
    audience: t("A small team"),
    points: [t("Unlimited projects, 5 seats"), "150 GB storage", t("240 export minutes a month")],
  },
] as const;

/** `[words](address)` in an answer is a link. */
export const FAQ = [
  {
    question: t("Do I need to install anything?"),
    answer: t(
      "No. Studio runs in your browser, and our server makes the finished video."
    ),
  },
  {
    question: t("How do I get an account?"),
    answer: t(
      "Motivebox is in private beta, so new accounts start with an invitation. Write to [support@aprian1337.dev](mailto:support@aprian1337.dev) and tell us what you want to make. The demo is open to everyone, without an account."
    ),
  },
  {
    question: t("Which AI does it use, and who pays for it?"),
    answer: t(
      "Research, writing and drawing run on AI models at OpenRouter. In the beta you connect your own OpenRouter account, and it bills you directly. The Costs page lists every call. The built-in voice is free. You can also record your own, or connect ElevenLabs."
    ),
  },
  {
    question: t("Can I use real footage?"),
    answer: t(
      "Yes. Search Wikimedia Commons and NASA from the editor, or upload your own clips and photos. Motivebox checks the license of each find, and puts the credit in the video description when one is needed."
    ),
  },
  {
    question: t("Can I change a video after it is made?"),
    answer: t(
      "Yes. Layouts, headlines, captions, timing, colors, fonts and music stay editable, and edits by hand cost nothing. Only steps that use a paid AI cost something, such as a new drawing. Then you export again."
    ),
  },
  {
    question: t("How does a channel stay consistent?"),
    answer: t(
      "A project stores the look, the cast, the voice and the tone as numbered versions. New episodes start from the latest one, and older episodes keep theirs."
    ),
  },
  {
    question: t("What can I export?"),
    answer: t(
      "A 1080p MP4 at 30 frames per second, vertical or wide, up to about 10 minutes long. The loudness is set for YouTube, TikTok and Reels. You can download the subtitles as an SRT file too."
    ),
  },
  {
    question: t("Who owns the videos?"),
    answer: t(
      "You do. Keep the credits that a clip's license asks for, and say that the voice is generated if you use the built-in one. The [terms](/terms) have the details."
    ),
  },
  {
    question: t("Where is my work kept?"),
    answer: t(
      "On our server and in our cloud storage, until you delete it. AI providers get only what a step works with. The [privacy policy](/privacy) says who receives what, and for how long we keep it."
    ),
  },
] as const;
