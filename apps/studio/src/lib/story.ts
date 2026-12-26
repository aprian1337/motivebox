import type { WordCue } from "@motivebox/contracts";
import type { Cast } from "./api.js";

/** A line of a story: said by somebody (null is the narrator), or something that happens unsaid. */
export type StoryLine =
  { kind: "said"; by: string | null; text: string } | { kind: "action"; text: string };

export const MAX_CHARACTERS = 8;
export const MAX_NAME = 30;
export const MAX_ABOUT = 400;
export const MAX_PITCH = 6;
export const PACES = { min: 80, max: 130 };

export const EMPTY_CAST: Cast = {
  narrator: { voice: "f1", pitch: 0, pace: 100 },
  characters: [],
};

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The marks of a script: `@Kiki: words` is said by Kiki, `> The door opens` happens unsaid. */
export function readLine(line: string): StoryLine {
  const bare = line.trim();
  if (bare.startsWith("> ")) return { kind: "action", text: bare.slice(2).trim() };
  const said = /^@([^:]*):(.*)$/s.exec(bare);
  const name = said?.[1].trim() ?? "";
  return said && name && [...name].length <= MAX_NAME
    ? { kind: "said", by: name, text: said[2].trim() }
    : { kind: "said", by: null, text: bare };
}

export const readLines = (text: string): StoryLine[] =>
  text
    .split("\n")
    .filter((line) => line.trim())
    .map(readLine);

const writeLine = (line: StoryLine) => {
  const text = line.text.replace(/\s+/g, " ").trim();
  if (line.kind === "action") return `> ${text}`;
  return line.by ? `@${line.by}: ${text}` : text;
};

/** Lines without words are left out. */
export const writeLines = (lines: StoryLine[]) =>
  lines
    .filter((line) => line.text.trim())
    .map(writeLine)
    .join("\n\n");

/** Only what is said aloud, without names and actions. */
export const saidIn = (text: string) =>
  text
    .split("\n")
    .flatMap((line) => {
      const read = readLine(line);
      if (read.kind === "action") return [];
      return [read.by ? read.text : line];
    })
    .join("\n");

/**
 * Lines from somewhere else. Scripts are mostly written as "Kiki: words" and "(the door opens)".
 * A name in front counts when somebody is called that, or when it comes back in the same text.
 */
export function readPasted(text: string, known: string[]): StoryLine[] {
  const lines = text.split("\n").filter((line) => line.trim());
  const named = (line: string) => /^@?(\p{L}[^:.!?,]{0,29}):\s*(.+)$/u.exec(line.trim());
  const names = lines.flatMap((line) => named(line)?.[1].trim() ?? []);
  return lines.map((line) => {
    const aside = /^[([*](.+)[)\]*]$/.exec(line.trim());
    if (aside) return { kind: "action", text: aside[1].trim() };
    const [, name = "", said = ""] = named(line) ?? [];
    const by = known.find((one) => sameName(one, name)) ?? name.trim();
    const counts = names.filter((one) => sameName(one, by)).length;
    return by && (counts > 1 || known.includes(by))
      ? { kind: "said", by, text: said }
      : readLine(line);
  });
}

/** Who answers after line `index`: whoever spoke before this one, else somebody else of the cast. */
export function answersAfter(lines: StoryLine[], index: number, names: string[]): string | null {
  const before = lines
    .slice(0, index + 1)
    .flatMap((line) => (line.kind === "said" ? [line.by] : []));
  const last = before.at(-1) ?? null;
  return (
    before.reverse().find((by) => by && by !== last) ?? names.find((name) => name !== last) ?? last
  );
}

/** Changes a name in front of every line. The other lines stay as they were typed. */
export const renameSpeaker = (script: string, from: string, to: string) =>
  script.replace(/^([ \t]*@)([^:\n]*)(?=:)/gm, (mark, at: string, name: string) =>
    sameName(name, from) ? at + to : mark
  );

export const linesOf = (script: string, name: string) =>
  readLines(script).flatMap((line) =>
    line.kind === "said" && line.by && sameName(line.by, name) ? [line.text] : []
  );

/** Spoken words as the script writes them, a line for every turn. */
export function taggedText(cues: WordCue[]): string {
  const lines: Array<{ by: string | null; text: string }> = [];
  for (const { word, speaker } of cues) {
    const by = speaker ?? null;
    const last = lines.at(-1);
    if (last && last.by === by) last.text += ` ${word.trim()}`;
    else lines.push({ by, text: word.trim() });
  }
  return writeLines(lines.map((line) => ({ kind: "said", ...line })));
}
