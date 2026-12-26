import type { CustomScene, StyleTokens, World } from "@motivebox/contracts";
import { calculateWcagContrast } from "../motion.js";
import {
  paintScene,
  type FilmFrame,
  type Painted,
  type PaintedBox,
  type PaintedText,
} from "./paint.js";
import { isOpenScene } from "./open/isOpen.js";
import { inspectOpenScene, playOpenScene } from "./open/inspectOpen.js";
import { CustomSceneProgram, loadSandbox, type SceneFacts } from "./sandbox.js";

const MOMENTS = 24;

/** What a scene shares with its film. */
export interface SceneSurroundings {
  world?: World | null;
  /** Needed for a scene that brings its own tools. */
  assetUrls?: Record<string, string>;
}
/** The pictures it looks at are this much smaller than the video. */
export const SHRUNK = 4;

/**
 * Plays a custom scene without showing it and says what a viewer would trip over. The words go back
 * to whoever wrote the scene, so each says what to do.
 */
export async function inspectCustomScene(
  custom: CustomScene,
  facts: SceneFacts,
  style: StyleTokens,
  { world, assetUrls = {} }: SceneSurroundings = {}
): Promise<string[]> {
  if (isOpenScene(custom, world)) {
    return inspectOpenScene({ custom, facts, style, world, assetUrls });
  }
  const engine = await loadSandbox();
  let program: CustomSceneProgram | null = null;
  try {
    program = new CustomSceneProgram(engine, custom.code, facts, world?.code);
    return look(program, custom, facts, style);
  } catch (err) {
    return [`The program fails: ${err instanceof Error ? err.message : String(err)}`];
  } finally {
    program?.dispose();
  }
}

/** The second at which these words are seen best, or null when the scene never shows them. */
export async function momentOfText(
  custom: CustomScene,
  facts: SceneFacts,
  style: StyleTokens,
  words: string,
  { world, assetUrls = {} }: SceneSurroundings = {}
): Promise<number | null> {
  let best = { at: null as number | null, alpha: 0.2 };
  const look = (at: number, { texts }: Painted) => {
    const alpha = Math.max(0, ...texts.filter((t) => t.words === words).map((t) => t.alpha));
    if (alpha > best.alpha + 0.01) best = { at, alpha };
  };
  const times = Array.from({ length: MOMENTS }, (_, i) => (facts.dur * i) / MOMENTS);
  if (isOpenScene(custom, world)) {
    await playOpenScene({ custom, facts, style, world, assetUrls }, async (draw) => {
      for (const at of times) look(at, (await draw(at)).painted);
    });
    return best.at;
  }
  const engine = await loadSandbox();
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  const program = new CustomSceneProgram(engine, custom.code, facts, world?.code);
  try {
    for (const at of times) look(at, paintScene(ctx, program.frame(at), { style }));
    return best.at;
  } finally {
    program.dispose();
  }
}

function look(
  program: CustomSceneProgram,
  custom: CustomScene,
  facts: SceneFacts,
  style: StyleTokens
): string[] {
  const { w, h, dur } = facts;
  const problems = new Set<string>();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w / SHRUNK);
  canvas.height = Math.round(h / SHRUNK);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  const film = standIn();
  const picture = (shapes: unknown, at: number, withoutText = false): Painted => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = style.surface_color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(1 / SHRUNK, 0, 0, 1 / SHRUNK, 0, 0);
    return paintScene(ctx, shapes, { style, withoutText, film: () => film(at) });
  };
  const pixels = () => ctx.getImageData(0, 0, canvas.width, canvas.height).data;

  const times = Array.from({ length: MOMENTS }, (_, i) => ((dur + 0.4) * i) / (MOMENTS - 1));
  const gap = times[1];
  const frames = times.map((t) => program.frame(t));
  const said = frames.map((shapes) => JSON.stringify(shapes));
  if (JSON.stringify(program.frame(times[3])) !== said[3]) {
    problems.add(
      "draw(t) gives different shapes for the same t. Remove everything that is kept between calls."
    );
  }

  const seen: Painted[] = [];
  let still = 0;
  let before: Uint8ClampedArray | null = null;
  frames.forEach((shapes, i) => {
    seen.push(picture(shapes, times[i]));
    const now = pixels();
    const change = before ? difference(before, now) : 1;
    if (change < 0.0002 && times[i] <= dur) still += 1;
    if (i === 0 && flat(now)) {
      problems.add("The first frame is empty. Start with a composed picture that begins to move.");
    }
    if (i === Math.floor(MOMENTS / 2) && flat(now)) {
      problems.add("The scene is empty halfway through.");
    }
    before = now;
  });
  if (still > MOMENTS * 0.6) {
    problems.add("Almost nothing moves. Keep something alive during the whole scene.");
  }

  for (const problem of textProblems(seen, gap, custom, facts)) problems.add(problem);

  for (const share of [0.15, 0.4, 0.6, 0.8, 0.95]) {
    const i = Math.floor(MOMENTS * share);
    const texts = seen[i].texts.filter((text) => text.alpha > 0.8);
    if (texts.length === 0) continue;
    picture(frames[i], times[i], true);
    for (const problem of hardToRead(ctx, texts)) problems.add(problem);
  }
  return [...problems].slice(0, 12);
}

/** What is wrong with the type and the controls of a scene. `seen` is it at moments `gap` seconds apart. */
export function textProblems(
  seen: readonly Painted[],
  gap: number,
  custom: CustomScene,
  facts: SceneFacts
): Set<string> {
  const { w, h, safe, dur } = facts;
  const problems = new Set<string>();
  const written = new Set(
    (custom.controls ?? []).filter((c) => c.kind === "text").flatMap((c) => wordsOf(c.value))
  );
  const smallest = Math.min(w, h) / 36;
  const readable = new Map<string, number>();
  seen.forEach(({ texts }, i) => {
    const shown = texts.filter((text) => text.alpha > 0.5);
    let count = 0;
    for (const text of shown) {
      const name = quoted(text.words);
      count += text.words.split(/\s+/).length;
      // A number that counts is one text, however often it changes.
      const lasting = text.words.replace(/\d+/g, "0");
      readable.set(lasting, (readable.get(lasting) ?? 0) + gap);
      if (wordsOf(text.words).some((word) => !written.has(word))) {
        problems.add(`${name} is written in the code. Make it a text control.`);
      }
      // Whatever waits outside the picture is not seen.
      if (text.right <= 0 || text.left >= w || text.bottom <= 0 || text.top >= h) continue;
      // Type on its way in or out may be anywhere.
      if (!resting(text, seen[i - 1]?.texts) && !resting(text, seen[i + 1]?.texts)) continue;
      const slack = Math.min(w, h) * 0.012;
      if (
        text.left < safe.x - slack ||
        text.right > safe.x + safe.w + slack ||
        text.top < safe.y - slack ||
        text.bottom > safe.y + safe.h + slack
      ) {
        problems.add(
          text.bottom > safe.y + safe.h + slack && text.top >= safe.y - slack
            ? `${name} runs into the captions. Keep it above y = ${safe.y + safe.h}.`
            : `${name} leaves the safe area. Keep it between x ${safe.x} and ${safe.x + safe.w}, y ${safe.y} and ${safe.y + safe.h}.`
        );
      }
      if (text.size < smallest) {
        problems.add(
          `${name} is too small to read on a phone. Use at least ${Math.ceil(smallest)}.`
        );
      }
      for (const other of shown) {
        if (other === text || !resting(other, seen[i - 1]?.texts, seen[i + 1]?.texts)) continue;
        if (shared(text, other) > 0.12) {
          const pair = [name, quoted(other.words)].sort();
          problems.add(`${pair[0]} and ${pair[1]} are on top of each other.`);
        }
      }
    }
    if (count > 16) {
      problems.add(`${count} words are on the screen at once. Leave at most 12.`);
    }
  });
  for (const [words, seconds] of readable) {
    if (seconds < 0.7 && dur > 1.2 && /\p{L}{2}/u.test(words)) {
      problems.add(`${quoted(words)} is gone before anybody can read it.`);
    }
  }

  for (const control of custom.controls ?? []) {
    if (!new RegExp(`\\b${control.key}\\b`).test(custom.code)) {
      problems.add(`The control "${control.key}" changes nothing. Use it or leave it out.`);
    }
  }
  return problems;
}

/** Which of the texts do not stand out from the picture on `ctx`, which was drawn without them. */
export function hardToRead(
  ctx: CanvasRenderingContext2D,
  texts: readonly PaintedText[]
): string[] {
  return texts
    .filter((text) => {
      const color = sixDigits(text.color);
      // Letters with an outline are read against that.
      if (text.outline && calculateWcagContrast(color, sixDigits(text.outline)) >= 3) return false;
      // A bright spot behind a few letters hides them just as well.
      const wide = (text.right - text.left) / 6;
      const contrasts = Array.from({ length: 6 }, (_, part) => {
        const left = text.left + wide * part;
        const behind = average(ctx, { ...text, left, right: left + wide });
        return behind ? calculateWcagContrast(color, behind) : 21;
      });
      return Math.min(...contrasts) < 1.7 || contrasts.reduce((a, b) => a + b) / 6 < 2.4;
    })
    .map((text) => `${quoted(text.words)} is hard to read on what is behind it. Change its color.`);
}

/** Something that moves and is neither bright nor dark, in place of the footage. */
export function standIn(): (at: number) => FilmFrame {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [64, 36];
  const ctx = canvas.getContext("2d");
  return (at) => {
    if (ctx) {
      for (let i = 0; i < 16; i++) {
        const tone = 74 + Math.round(26 * Math.sin(i * 0.9 + at * 3));
        ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
        ctx.fillRect(i * 4, 0, 4, 36);
      }
    }
    return { image: canvas, width: 64, height: 36 };
  };
}

const sixDigits = (color: string) =>
  color.length === 4 ? color.replace(/[0-9a-f]/gi, "$&$&") : color.slice(0, 7);
const wordsOf = (text: string) => text.toLowerCase().match(/\p{L}{2,}/gu) ?? [];
const quoted = (text: string) => `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`;

/** Whether a text stood in the same place a moment before or after. */
function resting(text: PaintedText, ...others: Array<PaintedText[] | undefined>): boolean {
  return others.some((texts) =>
    texts?.some(
      (other) =>
        other.words === text.words &&
        Math.abs(other.left - text.left) < 12 &&
        Math.abs(other.top - text.top) < 12
    )
  );
}

/** How much of the smaller one is covered. */
function shared(a: PaintedBox, b: PaintedBox): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const area = (box: PaintedBox) => (box.right - box.left) * (box.bottom - box.top);
  return (width * height) / Math.max(1, Math.min(area(a), area(b)));
}

export function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let changed = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 16) {
    count += 1;
    if (
      Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) >
      12
    ) {
      changed += 1;
    }
  }
  return changed / count;
}

export function flat(data: Uint8ClampedArray): boolean {
  let other = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (
      Math.abs(data[i] - data[0]) +
        Math.abs(data[i + 1] - data[1]) +
        Math.abs(data[i + 2] - data[2]) >
      10
    ) {
      other += 1;
    }
  }
  return other / (data.length / 16) < 0.003;
}

function average(ctx: CanvasRenderingContext2D, box: PaintedBox): string | null {
  const left = Math.max(0, Math.floor(box.left / SHRUNK));
  const top = Math.max(0, Math.floor(box.top / SHRUNK));
  const width = Math.min(ctx.canvas.width, Math.ceil(box.right / SHRUNK)) - left;
  const height = Math.min(ctx.canvas.height, Math.ceil(box.bottom / SHRUNK)) - top;
  if (width < 1 || height < 1) return null;
  const { data } = ctx.getImageData(left, top, width, height);
  const sums = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    for (const c of [0, 1, 2]) sums[c] += data[i + c];
  }
  return `#${sums
    .map((sum) =>
      Math.round((sum * 4) / data.length)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}
