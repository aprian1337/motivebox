import { countWords, readChapters } from "../chapters.js";
import { readLine, sameName } from "../story.js";

/** Short enough to read again without regret: about 5 to 15 seconds. */
const MIN_WORDS = 12;
const MAX_WORDS = 34;

/** A piece of the script that is read in one take. */
export interface Part {
  /** The same words have the same id, so a take survives changes elsewhere in the script. */
  id: string;
  text: string;
  /** Set on the first part of a chapter. Shown, not read aloud. */
  chapter: string | null;
  /** Whose words these are in a story. */
  speaker: string | null;
  /** The silence before it, in seconds. */
  pauseSec: number;
}

const sentencesOf = (text: string) =>
  text.match(/[^.!?…]+(?:[.!?…]+["'”’)]*(?=\s|$)|[.!?…]+|$)/g)?.map((s) => s.trim()) ?? [text];

/** Puts neighbours together until each piece has enough words, without growing past the limit. */
function gather(pieces: string[], joint: string): string[] {
  const groups: string[] = [];
  for (const piece of pieces.filter(Boolean)) {
    const last = groups.at(-1);
    const words = countWords(piece);
    if (
      last !== undefined &&
      (countWords(last) < MIN_WORDS || words < MIN_WORDS) &&
      countWords(last) + words <= MAX_WORDS
    ) {
      groups[groups.length - 1] = last + joint + piece;
    } else groups.push(piece);
  }
  return groups;
}

function idOf(text: string): string {
  let hash = 5381;
  for (const ch of text) hash = (Math.imul(hash, 33) ^ ch.codePointAt(0)!) >>> 0;
  return `${hash.toString(36)}-${text.length}`;
}

/** Turns of a story, or the whole text when nobody in it has a name. */
function turnsOf(text: string): Array<{ speaker: string | null; text: string }> {
  const turns: Array<{ speaker: string | null; text: string }> = [];
  for (const line of text.split("\n")) {
    const read = readLine(line);
    if (read.kind === "action") continue;
    const said = read.by ? read.text : line;
    const last = turns.at(-1);
    const goesOn =
      !read.text ||
      (last && (last.speaker === read.by || sameName(last.speaker ?? "", read.by ?? "")));
    if (last && goesOn) last.text += `\n${said}`;
    else turns.push({ speaker: read.by, text: said });
  }
  return turns;
}

export function partsOf(script: string): Part[] {
  const parts: Part[] = [];
  const seen = new Map<string, number>();
  for (const { title, text } of readChapters(script)) {
    let first = true;
    for (const { speaker, text: said } of turnsOf(text)) {
      const paragraphs = said
        .split(/\n\s*\n/)
        .map((p) => p.replace(/\s+/g, " ").trim())
        .flatMap((p) => (countWords(p) > MAX_WORDS ? gather(sentencesOf(p), " ") : [p]));
      for (const words of gather(paragraphs, " ")) {
        const id = idOf(words);
        const before = seen.get(id) ?? 0;
        seen.set(id, before + 1);
        parts.push({
          id: before ? `${id}-${before}` : id,
          text: words,
          chapter: first ? title : null,
          speaker,
          pauseSec: parts.length === 0 ? 0 : first ? 0.7 : 0.35,
        });
        first = false;
      }
    }
  }
  return parts;
}
