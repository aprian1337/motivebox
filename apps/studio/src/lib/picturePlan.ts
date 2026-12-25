import type { SceneSpec } from "@motivebox/contracts";
import { templateUsesArt } from "@motivebox/compositions";

export interface PicturePlan {
  /** Scenes planned as real footage that have none yet. */
  camera: SceneSpec[];
  /** Scenes planned as a drawing of their own that have none yet. */
  drawing: SceneSpec[];
  /** Other scenes whose layout waits for an illustration. */
  layout: SceneSpec[];
}

const bare = (scene: SceneSpec) => !scene.custom && !scene.background_clip;

/** What an episode still needs, the way it was planned. */
export function picturePlan(scenes: readonly SceneSpec[]): PicturePlan {
  const open = scenes.filter(bare);
  return {
    camera: open.filter((s) => s.shown_as === "camera"),
    drawing: open.filter((s) => s.shown_as === "drawing" && s.visual_prompt.trim() !== ""),
    layout: open.filter(
      (s) =>
        !s.shown_as &&
        templateUsesArt(s.template) &&
        !s.motion_elements?.length &&
        !s.background_asset_id
    ),
  };
}
