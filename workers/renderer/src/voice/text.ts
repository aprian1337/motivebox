import { spellNumbers } from "./indonesian.js";

/** Languages the voice was trained on. It reads any other one as text without a language. */
const LANGUAGES = new Set(
  "ar bg cs da de el en es et fi fr hi hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi".split(
    " "
  )
);

/** Longer pieces make the voice lose its place. */
const MAX_PIECE_CHARS = 220;

const PICTURES = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}♥☆♡©\\]/gu;
const PLAIN: Array<[RegExp, string]> = [
  [/[–‑—]/g, "-"],
  [/[“”]/g, '"'],
  [/[‘’´`]/g, "'"],
  [/[¯_[\]|/#→←]/g, " "],
];

/** The words of a text, as they were written. A cue comes back for each of them. */
export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** Cuts words into pieces that are spoken in one breath each: sentences, short ones together. */
export function piecesOf(words: string[]): string[][] {
  const pieces: string[][] = [];
  let sentence: string[] = [];
  const length = (list: string[]) => list.join(" ").length;
  const finish = () => {
    if (sentence.length === 0) return;
    const last = pieces.at(-1);
    if (last && length(last) + length(sentence) < MAX_PIECE_CHARS / 2) last.push(...sentence);
    else pieces.push(sentence);
    sentence = [];
  };
  for (const word of words) {
    if (length(sentence) + word.length > MAX_PIECE_CHARS) {
      // A sentence without an end is cut at its last comma, or right here.
      const comma = sentence.findLastIndex((w) => /[,;:]$/.test(w));
      const rest = comma > 0 ? sentence.splice(comma + 1) : [];
      pieces.push(sentence);
      sentence = rest;
    }
    sentence.push(word);
    if (/[.!?…。！？]["'”’)]*$/.test(word)) finish();
  }
  finish();
  return pieces;
}

export interface Spelled {
  ids: BigInt64Array;
  /** Where each word starts in `ids`. A word the voice cannot say takes no place. */
  starts: number[];
}

/** What the model reads for a piece. */
export function spell(words: string[], language: string, index: Int32Array): Spelled {
  const code = LANGUAGES.has(language) ? language : "na";
  const known = (text: string) =>
    [...text].map((char) => index[char.codePointAt(0) ?? 0] ?? -1).filter((id) => id >= 0);
  const ids = known(`<${code}>`);
  const starts: number[] = [];
  const plain = (code === "id" ? spellNumbers(words) : words).map((word) =>
    PLAIN.reduce(
      (text, [found, by]) => text.replace(found, by),
      word.normalize("NFKD").replace(PICTURES, "")
    ).trim()
  );
  const last = plain.findLastIndex(Boolean);
  if (last >= 0 && !/[.!?;:,'")\]}…。」』】〉》›»]$/.test(plain[last])) plain[last] += ".";
  let first = true;
  for (const word of plain) {
    const letters = known(word);
    if (letters.length > 0 && !first) ids.push(...known(" "));
    starts.push(ids.length);
    ids.push(...letters);
    if (letters.length > 0) first = false;
  }
  ids.push(...known(`</${code}>`));
  return { ids: BigInt64Array.from(ids, BigInt), starts };
}
