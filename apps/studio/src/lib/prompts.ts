import { t } from "./i18n.js";

/** Prompts to start from, for people who have no topic yet. */
export const STARTERS: Array<{ name: string; prompt: string }> = [
  {
    name: t("Why the sky is blue"),
    prompt: t(
      "Explain in 45 seconds why the sky is blue and sunsets are red, for people who never liked physics."
    ),
  },
  {
    name: t("A money habit"),
    prompt: t(
      "Show in 60 seconds how a coffee a day adds up in ten years, with a chart that grows. Friendly, no lecture."
    ),
  },
  {
    name: t("An animal with a trick"),
    prompt: t(
      "Tell in 45 seconds how an octopus opens a jar and why it is so clever. Start with the strangest fact."
    ),
  },
  {
    name: t("A story from history"),
    prompt: t(
      "Tell in 90 seconds the story of the ship that brought coffee to Java, like a small adventure film."
    ),
  },
  {
    name: t("Two things compared"),
    prompt: t(
      "Compare electric and gas stoves in 60 seconds: cost, speed and safety. End with who should choose which."
    ),
  },
];

const SECONDS = /(\d+(?:[.,]\d+)?)\s*-?\s*(seconds?|secs?|detik|dtk|minutes?|mins?|menit|mnt)\b/i;
const SHORTEST = 10;
const LONGEST = 600;

/** The length that a prompt asks for, in seconds. Null when it names none that can be made. */
export function lengthIn(prompt: string): number | null {
  const found = SECONDS.exec(prompt);
  if (!found) return null;
  const number = Number(found[1].replace(",", "."));
  const seconds = Math.round(/^m/i.test(found[2]) ? number * 60 : number);
  return seconds >= SHORTEST && seconds <= LONGEST ? seconds : null;
}

/** The format that a prompt asks for by name, or by where the video goes. */
export function aspectIn(prompt: string): "9:16" | "16:9" | null {
  if (/\b(9:16|tiktok|reels?|shorts?|vertical|vertikal)\b/i.test(prompt)) return "9:16";
  if (/\b(16:9|landscape|lanskap|horizontal|widescreen)\b/i.test(prompt)) return "16:9";
  return null;
}
