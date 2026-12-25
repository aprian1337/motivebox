import type { SceneSpec, WordCue } from "@motivebox/contracts";
import { msToFrames } from "./motion.js";

export type MomentEffect = NonNullable<SceneSpec["moment"]>["effect"];

/** The words a scene says, in order. */
export function wordsOfScene(
  scene: Pick<SceneSpec, "start_ms" | "duration_ms">,
  words: readonly WordCue[]
): WordCue[] {
  const end = scene.start_ms + scene.duration_ms;
  return words.filter((cue) => cue.start_ms >= scene.start_ms && cue.start_ms < end);
}

/**
 * When the picture reacts, in milliseconds from the start of its scene. A new recording with fewer
 * words moves it to the last one. Null when the scene has no moment or says nothing.
 */
export function momentMs(scene: SceneSpec, words: readonly WordCue[]): number | null {
  if (!scene.moment) return null;
  const said = wordsOfScene(scene, words);
  const cue = said[Math.min(scene.moment.word, said.length - 1)];
  return cue ? cue.start_ms - scene.start_ms : null;
}

export interface MomentLook {
  /** The frame of the scene at which its clips stand still. */
  freezeAt?: number;
  filter?: string;
  transform?: string;
}

/** What the picture of a scene looks like at a frame, given the frame of its moment. */
export function momentLook(
  effect: MomentEffect,
  at: number,
  frame: number,
  fps: number,
  width: number
): MomentLook {
  const since = frame - at;
  if (since < 0) return {};
  const share = (ms: number) => Math.min(1, (since + 1) / msToFrames(ms, fps));
  const settled = 1 - (1 - share(180)) ** 3;
  // A knock that dies out within a quarter of a second. It moves less than a hundredth of the width.
  const knock =
    effect === "drain" || share(260) >= 1
      ? 0
      : Math.sin(since * 2.4 + 1) * width * 0.009 * (1 - share(260));
  const gray = effect === "punch" ? 0 : effect === "freeze" ? share(130) : share(700);
  const scale =
    effect === "punch" ? 1 + 0.16 * settled : effect === "freeze" ? 1 + 0.03 * settled : 1;
  return {
    freezeAt: effect === "freeze" ? at : undefined,
    filter:
      gray > 0
        ? `grayscale(${gray.toFixed(3)}) contrast(${(1 + 0.1 * gray).toFixed(3)})`
        : undefined,
    transform:
      scale !== 1 || knock !== 0
        ? `translate(${knock.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`
        : undefined,
  };
}
