import type { SceneDocumentV1 } from "@motivebox/contracts";

const MAX_CHARS = 42;
const MAX_LINE_MS = 5_000;
const PAUSE_MS = 700;

const stamp = (ms: number) => {
  const part = (value: number, length = 2) => String(Math.floor(value)).padStart(length, "0");
  return `${part(ms / 3_600_000)}:${part((ms / 60_000) % 60)}:${part((ms / 1000) % 60)},${part(ms % 1000, 3)}`;
};

/** The captions as a file for the subtitle settings of YouTube, a sentence or a breath per line. */
export function srtText(document: Pick<SceneDocumentV1, "captions">): string {
  const lines: Array<{ text: string; start: number; end: number }> = [];
  for (const { word, start_ms, end_ms } of document.captions.words) {
    const line = lines.at(-1);
    const joins =
      line &&
      !/[.!?…]$/.test(line.text) &&
      start_ms - line.end < PAUSE_MS &&
      end_ms - line.start <= MAX_LINE_MS &&
      line.text.length + word.length < MAX_CHARS;
    if (joins) {
      line.text += ` ${word}`;
      line.end = end_ms;
    } else {
      lines.push({ text: word, start: start_ms, end: end_ms });
    }
  }
  return lines
    .map(({ text, start, end }, i) => `${i + 1}\n${stamp(start)} --> ${stamp(end)}\n${text}\n`)
    .join("\n");
}
