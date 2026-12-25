import type { WordCue } from "@motivebox/contracts";

/** The shortest time a part of a word stays on screen. */
const MIN_PART_MS = 50;

/**
 * Cuts a caption word in two, at a space if it has one, else at `cursor`, else in the middle. The
 * time is shared by the number of letters. Null when there is nothing to cut.
 */
export function splitWord(cue: WordCue, cursor: number | null): [WordCue, WordCue] | null {
  const { word, start_ms, end_ms } = cue;
  const inside = (at: number) => at > 0 && at < word.length;
  const space = word.trim().indexOf(" ");
  const at =
    cursor !== null && inside(cursor)
      ? cursor
      : space > 0
        ? word.indexOf(" ", word.search(/\S/))
        : Math.floor(word.length / 2);
  const [first, second] = [word.slice(0, at).trim(), word.slice(at).trim()];
  if (!first || !second || end_ms - start_ms < 2 * MIN_PART_MS) return null;
  const share = first.length / (first.length + second.length);
  const cut = Math.min(
    end_ms - MIN_PART_MS,
    Math.max(start_ms + MIN_PART_MS, Math.round(start_ms + (end_ms - start_ms) * share))
  );
  return [
    { ...cue, word: first, end_ms: cut },
    { ...cue, word: second, start_ms: cut },
  ];
}

/** Shows a word and the one after it together. */
export function joinWithNext(words: readonly WordCue[], index: number): WordCue[] {
  const [first, second] = [words[index], words[index + 1]];
  if (!first || !second) return [...words];
  const joined: WordCue = {
    ...first,
    word: `${first.word} ${second.word}`,
    end_ms: Math.max(first.end_ms, second.end_ms),
    emphasis: Boolean(first.emphasis || second.emphasis),
  };
  return [...words.slice(0, index), joined, ...words.slice(index + 2)];
}
