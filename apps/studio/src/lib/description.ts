import type { ProductionResponse, PublishingResponse } from "./api.js";
import { chapterLines, readChapters } from "./chapters.js";
import { creditLines } from "./footage.js";

export interface ResearchSource {
  title: string;
  url: string;
  snippet?: string;
}

export const sourcesOf = (production: ProductionResponse): ResearchSource[] =>
  (production.research as { sources?: ResearchSource[] } | null)?.sources ?? [];

/** YouTube refuses these two in titles and descriptions. */
export const plain = (text: string) => text.replace(/[<>]/g, "");

/** The first two sentences that are said. */
export const openingOf = (script: string) =>
  readChapters(script)[0]
    .text.trim()
    .split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");

/** The intro, then what follows from the scenes: chapters, sources and credits. */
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
  const footage = creditLines(production).join("\n");
  return plain(
    [
      intro,
      full?.published_url && `${full.title}\n${full.published_url}`,
      chapters,
      sources && `Sources\n\n${sources}`,
      footage && `Footage\n\n${footage}`,
    ]
      .filter(Boolean)
      .join("\n\n")
  );
}
