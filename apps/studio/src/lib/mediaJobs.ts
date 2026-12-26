import type { SceneDocumentV1 } from "@motivebox/contracts";
import type { DeferredMediaAction, JobStage, Price, VideoPrices } from "./api.js";
import { t } from "./i18n.js";

export interface MediaOrder {
  stage: JobStage;
  payload: Record<string, unknown>;
  price: Price | undefined;
  /** What it does, with the number of the scene. */
  name: string;
}

/** What an edit still needs from a job of its own. Null when its scene is gone. */
export function orderOf(
  job: DeferredMediaAction,
  document: SceneDocumentV1,
  prices: VideoPrices | null
): MediaOrder | null {
  const index = document.scenes.findIndex((scene) => scene.scene_id === job.scene_id);
  if (index < 0) return null;
  const { scene_id, custom } = document.scenes[index];
  const number = index + 1;
  switch (job.kind) {
    case "scene_edit":
      return {
        stage: "custom_scene",
        payload: {
          scene_id,
          request: job.proposed_prompt,
          change: Boolean(custom),
        },
        price: prices?.custom_scene,
        name: t("Change scene {number}", { number }),
      };
    case "voice_regen":
      return {
        stage: "scene_voice",
        payload: { scene_id, text: job.proposed_prompt },
        price: prices?.scene_voice,
        name: t("Record scene {number} again", { number }),
      };
    case "scene_regen":
      return {
        stage: "scene_regen",
        payload: { scene_id, prompt: job.proposed_prompt },
        price: prices?.scene_visual,
        name: t("Draw scene {number} again", { number }),
      };
  }
}
