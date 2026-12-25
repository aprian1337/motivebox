import type { SceneSpec } from "@motivebox/contracts";

export interface PicturePlan {
  camera: SceneSpec[];
  /** Footage and drawings in one picture. */
  mixed: SceneSpec[];
  drawing: SceneSpec[];
}

/** The scenes that the AI still has to make, by what they were planned as. */
export function picturePlan(scenes: readonly SceneSpec[]): PicturePlan {
  const planned = (how: NonNullable<SceneSpec["shown_as"]>) =>
    scenes.filter((s) => s.shown_as === how && !s.custom && !s.character_layer);
  return { camera: planned("camera"), mixed: planned("mixed"), drawing: planned("drawing") };
}
