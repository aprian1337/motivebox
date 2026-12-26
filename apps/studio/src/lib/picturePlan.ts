import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import type { Studio } from "./useStudio.js";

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
  return {
    camera: planned("camera"),
    mixed: planned("mixed"),
    drawing: planned("drawing"),
  };
}

export type VideoState =
  /** No scenes yet. */
  | "nothing"
  /** The AI is at work on the video. */
  | "making"
  /** One scene shows the look, and the others wait for a yes. */
  | "sample"
  /** Scenes with words, and no pictures yet. */
  | "draft"
  /** Some scenes are still without their pictures. */
  | "partly"
  | "made";

const unmade = ({ scenes }: SceneDocumentV1) =>
  Object.values(picturePlan(scenes)).reduce((sum, list: SceneSpec[]) => sum + list.length, 0);

const hasPicture = (scene: SceneSpec) =>
  Boolean(
    scene.custom ||
    scene.background_clip ||
    scene.background_asset_id ||
    scene.motion_elements?.length
  );

/** How far the open video is. Copies and the demo have nothing left to make. */
export function videoState(studio: Studio): VideoState {
  const { production, history, activeJobs, wholeRun } = studio;
  if (studio.demo) return "made";
  if (wholeRun?.status === "running" || activeJobs.some((job) => job.stage === "film")) {
    return "making";
  }
  if (!studio.hasScenes) return "nothing";
  if (production?.sample_scene_id) return "sample";
  const open = unmade(history.document);
  if (open === 0) return "made";
  return history.document.scenes.some(hasPicture) ? "partly" : "draft";
}
