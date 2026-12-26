import type { SceneDocumentV1 } from "@motivebox/contracts";
import { t } from "./i18n.js";
import { saidIn } from "./story.js";

/** From this length a script is written in chapters. */
export const LONG_EPISODE_SEC = 150;
export const MAX_CHAPTER_TITLE = 80;
const WORDS_PER_MINUTE = 150;

/** A part of the script. The first one has no title when words come before the first chapter. */
export interface ScriptChapter {
  title: string | null;
  text: string;
}

/** Reads the `## Title` lines of a script. Writing the parts again gives the same script. */
export function readChapters(script: string): ScriptChapter[] {
  const parts: ScriptChapter[] = [];
  let title: string | null = null;
  let from = 0;
  for (const line of script.matchAll(/^#{1,3}(?:[ \t]+(.*))?$/gm)) {
    const text = script.slice(from, line.index).replace(/\n{1,2}$/, "");
    if (title !== null || text) parts.push({ title, text });
    title = line[1] ?? "";
    from = line.index + line[0].length;
    from += script.slice(from).match(/^\n{1,2}/)?.[0].length ?? 0;
  }
  parts.push({ title, text: script.slice(from) });
  return parts;
}

export const writeChapters = (parts: ScriptChapter[]): string =>
  parts.map(({ title, text }) => (title === null ? text : `## ${title}\n\n${text}`)).join("\n\n");

export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** How many words are said aloud. Titles are not, and neither are the names and actions of a story. */
export const spokenWords = (script: string) =>
  readChapters(script).reduce((sum, { text }) => sum + countWords(saidIn(text)), 0);

export const spokenSeconds = (words: number) => Math.round((words / WORDS_PER_MINUTE) * 60);

/** "45 seconds", "3 minutes" or "3 min 20 s". */
export function lengthText(seconds: number): string {
  if (seconds <= 90) return `${seconds} ${seconds === 1 ? t("second") : t("seconds")}`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} minutes` : t("{minutes} min {rest} s", { minutes, rest });
}

/** 1:05, the way YouTube writes it. */
export const clockText = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

export interface Chapter {
  title: string;
  sceneId: string;
  startMs: number;
}

export const chaptersOf = (document: SceneDocumentV1): Chapter[] =>
  document.scenes.flatMap((scene) =>
    scene.chapter
      ? [{ title: scene.chapter, sceneId: scene.scene_id, startMs: scene.start_ms }]
      : []
  );

/**
 * Lines that YouTube turns into chapters. It wants at least three, the first at 0:00 and each of
 * them ten seconds or longer, so there are none when that does not work out.
 */
export function chapterLines(document: SceneDocumentV1, opening: string): string[] {
  const chapters = chaptersOf(document).map(({ title, startMs }) => ({ title, startMs }));
  if (chapters.length === 0) return [];
  if (chapters[0].startMs >= 10_000) chapters.unshift({ title: opening, startMs: 0 });
  chapters[0].startMs = 0;
  const end = document.scenes.reduce((sum, scene) => sum + scene.duration_ms, 0);
  const longEnough = chapters.filter(
    ({ startMs }, i) => (chapters[i + 1]?.startMs ?? end) - startMs >= 10_000
  );
  return longEnough.length === chapters.length && chapters.length >= 3
    ? chapters.map(({ title, startMs }) => `${clockText(startMs)} ${title}`)
    : [];
}
