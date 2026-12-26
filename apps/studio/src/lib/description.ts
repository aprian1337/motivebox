import type { ProductionResponse, PublishingResponse } from "./api.js";
import { chapterLines, readChapters } from "./chapters.js";
import { saidIn } from "./story.js";
import { creditLine, creditsInOrder } from "./footage.js";

export interface ResearchSource {
  title: string;
  url: string;
  snippet?: string;
}

export const sourcesOf = (production: ProductionResponse): ResearchSource[] =>
  (production.research as { sources?: ResearchSource[] } | null)?.sources ?? [];

/** What YouTube takes, in bytes. */
const DESCRIPTION_MAX = 5000;
const fits = (text: string) => new TextEncoder().encode(text).length <= DESCRIPTION_MAX;

/** YouTube refuses these two in titles and descriptions. */
export const plain = (text: string) => text.replace(/[<>]/g, "");

/** The first two sentences that are said. */
export const openingOf = (script: string) =>
  saidIn(readChapters(script)[0].text)
    .trim()
    .split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");

/**
 * The intro, then what follows from the scenes: chapters, sources and credits. When that is more than
 * YouTube takes, the credits that no licence asks for go first, then the sources.
 */
export function descriptionOf(
  production: ProductionResponse,
  publishing: Pick<PublishingResponse, "kit" | "short_of"> | null
): string {
  const { script_text, scene_document, video } = production;
  const intro = publishing?.kit?.intro || openingOf(script_text ?? "");
  const full = publishing?.short_of;
  const chapters = scene_document ? chapterLines(scene_document, video.title).join("\n") : "";
  const sources = sourcesOf(production)
    .map((source) => `${source.title || source.url}\n${source.url}`)
    .join("\n\n");
  const credits = creditsInOrder(production);
  const needed = credits.filter((c) => c.credit_needed).map(creditLine);
  const kind = credits.filter((c) => !c.credit_needed).map(creditLine);
  // The license of the built-in voice asks for this line.
  const voice =
    production.narration?.built_in_voice &&
    (video.language === "id"
      ? "Suara narasi dibuat dengan AI (Supertonic 3)."
      : "The narration is an AI voice (Supertonic 3).");
  const text = (sources: string, credits: string[]) =>
    plain(
      [
        intro,
        full?.published_url && `${full.title}\n${full.published_url}`,
        chapters,
        sources && `Sources\n\n${sources}`,
        credits.length > 0 && `Footage\n\n${credits.join("\n")}`,
        voice,
      ]
        .filter(Boolean)
        .join("\n\n")
    );
  while (kind.length > 0 && !fits(text(sources, [...needed, ...kind]))) kind.pop();
  const whole = text(sources, [...needed, ...kind]);
  return fits(whole) ? whole : text("", needed);
}
