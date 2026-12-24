import { shotsOf } from "@motivebox/compositions";
import type { FootageCredit, FootageSource, ProductionResponse } from "./api.js";

export const LIBRARIES: Record<FootageSource, { name: string; url: string }> = {
  pexels: { name: "Pexels", url: "https://www.pexels.com" },
  pixabay: { name: "Pixabay", url: "https://pixabay.com" },
};

/** Credits for the filmed clips in the scenes, in the order they appear, each once. */
export function creditsInOrder(
  production: Pick<ProductionResponse, "scene_document" | "footage_credits">
): FootageCredit[] {
  const seen = new Set<string>();
  return (production.scene_document?.scenes ?? []).flatMap((scene) => {
    return shotsOf(scene).flatMap((shot) => {
      const credit = production.footage_credits[shot.asset_id];
      if (!credit || seen.has(credit.page_url)) return [];
      seen.add(credit.page_url);
      return [credit];
    });
  });
}

export const creditLines = (
  production: Pick<ProductionResponse, "scene_document" | "footage_credits">
) =>
  creditsInOrder(production).map(
    (credit) => `${credit.author}, ${LIBRARIES[credit.source].name}: ${credit.page_url}`
  );
