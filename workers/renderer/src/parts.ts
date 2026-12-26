import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, stat, utimes, link } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { entersByItself } from "@motivebox/compositions";
import type { SceneDocumentV1 } from "@motivebox/contracts";

/** Holds unfinished and finished pieces of video. In a container this should be a disk, not memory. */
export const WORK_ROOT = process.env.RENDER_WORK_DIR || os.tmpdir();
const PARTS_DIR = path.join(WORK_ROOT, "motivebox-parts");
/** How much room finished parts may take. 0 keeps none. */
const PARTS_BYTES = Number(process.env.RENDER_PARTS_MB || 1024) * 1024 * 1024;
/** Short enough that a changed sentence costs little, long enough that starting up does not. */
const PART_SECONDS = 15;
/** The longest a caption stays after its last word. */
const CAPTION_HOLD_MS = 350;

/** A run of whole scenes, as frames of the episode. */
export interface Part {
  from: number;
  /** The first frame that is not in it. */
  to: number;
  /** Equal for two parts that look the same, wherever they are in the episode. */
  key: string;
}

/** The same rounding as `msToStartFrame` of the composition. */
const frameAt = (ms: number, fps: number) => Math.round((ms / 1000) * fps);

const endsSentence = (word: string) => /[.!?\u2026]["')\]]?$/.test(word.trim());

/** Cuts the episode where scenes start. `look` stands for everything else that decides the picture. */
export function splitIntoParts(doc: SceneDocumentV1, frames: number, look: unknown): Part[] {
  const { fps } = doc.canvas;
  const starts = [{ at: 0, ms: 0 }];
  for (const scene of doc.scenes) {
    const at = frameAt(scene.start_ms, fps);
    const enough = PART_SECONDS * fps;
    if (at - (starts.at(-1)?.at ?? 0) >= enough && frames - at >= enough / 2) {
      starts.push({ at, ms: scene.start_ms });
    }
  }
  return starts.map(({ at, ms }, i) => {
    const next = starts[i + 1];
    const to = next?.at ?? frames;
    const endMs = next?.ms ?? Number.POSITIVE_INFINITY;
    // The progress bar shows where in the episode a part is.
    const place = doc.progress_bar ? [at, frames] : null;
    return { from: at, to, key: partKey(doc, ms, endMs, to - at, [look, place]) };
  });
}

function partKey(
  doc: SceneDocumentV1,
  startMs: number,
  endMs: number,
  frames: number,
  look: unknown
): string {
  const last = doc.scenes.length - 1;
  // The scene before this part can still be on its way out.
  const scenes = doc.scenes.flatMap((scene, i) => {
    const leaves = scene.start_ms + scene.duration_ms + (scene.transition_out === "cut" ? 0 : 1000);
    // The one after it may draw how it takes over from this one.
    const goesOn =
      scene.start_ms + scene.duration_ms === startMs && entersByItself(doc.scenes[i + 1]);
    if ((leaves <= startMs && !goesOn) || scene.start_ms >= endMs) return [];
    const { start_ms, visual_prompt: _drawn, chapter: _title, ...looks } = scene;
    const { sounds: _sounds, quiet_exit: _quiet, silence: _still, custom, ...rest } = looks;
    const { happens: _happens, ...drawn } = custom ?? {};
    const moment = scene.moment && { ...scene.moment, quiet: undefined };
    const seen = { ...rest, moment, custom: custom && drawn };
    // The code of a scene may follow every word in it, also of a scene that is on its way out.
    const heard = scene.custom
      ? doc.captions.words
          .filter((w) => w.start_ms >= start_ms && w.start_ms < start_ms + scene.duration_ms)
          .map((w) => [w.word, w.start_ms - start_ms, w.end_ms - start_ms])
      : undefined;
    return [{ ...seen, at: start_ms - startMs, last: i === last, heard }];
  });
  const { words, ...captions } = doc.captions;
  let first = words.findIndex((word) => word.end_ms + CAPTION_HOLD_MS >= startMs);
  if (first < 0) first = words.length;
  // Captions are grouped from the start of the sentence.
  while (first > 0 && !endsSentence(words[first - 1].word)) first -= 1;
  let end = words.findIndex((word) => word.start_ms >= endMs);
  if (end < 0) end = words.length;
  while (end < words.length && !endsSentence(words[end - 1]?.word ?? ".")) end += 1;
  const spoken = words
    .slice(first, end)
    .map((word) => [word.word, word.start_ms - startMs, word.end_ms - startMs, word.emphasis]);
  const all = [doc.canvas, doc.style_tokens, doc.logo, doc.footage_look, doc.world?.code, doc.world?.tools?.asset_id];
  const seen = [look, all, captions, spoken, scenes, frames];
  return createHash("sha256").update(JSON.stringify(seen)).digest("hex");
}

/** Puts a finished part at `target` when there is one. */
export async function takePart(key: string, target: string): Promise<boolean> {
  const kept = path.join(PARTS_DIR, `${key}.mp4`);
  try {
    // A second name for the same file, so that tidying up cannot take it away from this render.
    await link(kept, target);
    const now = new Date();
    await utimes(kept, now, now);
    return true;
  } catch {
    return false;
  }
}

export async function keepPart(key: string, file: string): Promise<void> {
  if (!(PARTS_BYTES > 0)) return;
  const draft = path.join(PARTS_DIR, `${randomUUID()}.new`);
  try {
    await mkdir(PARTS_DIR, { recursive: true });
    await link(file, draft);
    await rename(draft, path.join(PARTS_DIR, `${key}.mp4`));
  } catch (err) {
    console.warn("[renderer] could not keep a finished part:", err);
  }
}

/** Removes the parts that nobody used for the longest time, until the rest fits. */
export async function tidyParts(limit = PARTS_BYTES): Promise<void> {
  const names = await readdir(PARTS_DIR).catch(() => []);
  const files = await Promise.all(
    names.map(async (name) => {
      const file = path.join(PARTS_DIR, name);
      const info = await stat(file).catch(() => null);
      return info && { file, size: info.size, used: info.mtimeMs };
    })
  );
  let total = 0;
  for (const kept of files.filter((f) => f !== null).sort((a, b) => b.used - a.used)) {
    total += kept.size;
    if (total > limit) await rm(kept.file, { force: true });
  }
}

/** Clears what a renderer left behind when it was stopped in the middle of an export. */
export async function clearAbandonedWork(olderThanMs = 12 * 3600 * 1000): Promise<void> {
  for (const name of await readdir(WORK_ROOT).catch(() => [])) {
    if (!/^motivebox-(render|clip|cut|check|still|tools)-/.test(name)) continue;
    const dir = path.join(WORK_ROOT, name);
    const info = await stat(dir).catch(() => null);
    if (info && Date.now() - info.mtimeMs > olderThanMs) {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
