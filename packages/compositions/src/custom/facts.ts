import type { CustomScene, SceneSpec, StyleTokens, WordCue } from "@motivebox/contracts";
import { resolveStage } from "../layout.js";
import { shotsOf } from "../motion.js";
import type { SceneFacts } from "./sandbox.js";

/** What the code of a custom scene may know about its scene. */
export function factsOf(
  custom: CustomScene,
  scene: Pick<SceneSpec, "start_ms" | "duration_ms" | "background_clip" | "more_shots">,
  words: readonly WordCue[],
  style: StyleTokens,
  canvas: { width: number; height: number }
): SceneFacts {
  const { safe } = resolveStage(canvas.width, canvas.height);
  const end = scene.start_ms + scene.duration_ms;
  const seconds = (ms: number) => Number(((ms - scene.start_ms) / 1000).toFixed(3));
  return {
    w: canvas.width,
    h: canvas.height,
    dur: scene.duration_ms / 1000,
    start: scene.start_ms / 1000,
    clips: shotsOf(scene).map(({ duration_ms, still }) => ({
      seconds: duration_ms / 1000,
      still: Boolean(still),
    })),
    safe: { x: safe.left, y: safe.top, w: safe.width, h: safe.height },
    color: {
      bg: style.surface_color,
      ink: style.text_primary,
      accent: style.brand_accent,
      highlight: style.highlight_accent,
    },
    words: words
      .filter((cue) => cue.start_ms >= scene.start_ms && cue.start_ms < end)
      .map((cue) => ({
        word: cue.word,
        start: seconds(cue.start_ms),
        end: seconds(cue.end_ms),
        by: cue.speaker ?? null,
      })),
    set: Object.fromEntries(
      (custom.controls ?? []).map(({ key, kind, value }) => [
        key,
        kind === "number" ? Number(value) || 0 : value,
      ])
    ),
  };
}
