import { shotsOf } from "@motivebox/compositions";
import type { FootageCredit, FootageSource, ProductionResponse } from "./api.js";
import { t } from "./i18n.js";

export const LIBRARIES: Record<FootageSource, { name: string; url: string }> = {
  pexels: { name: "Pexels", url: "https://www.pexels.com" },
  pixabay: { name: "Pixabay", url: "https://pixabay.com" },
  commons: { name: "Wikimedia Commons", url: "https://commons.wikimedia.org" },
  nasa: { name: "NASA", url: "https://images.nasa.gov" },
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

/** Proof from before the names were kept is always from a stock library. */
export const licenceName = (credit: FootageCredit) =>
  credit.licence_name || LIBRARIES[credit.source].name;

/** With everything that a licence such as CC BY asks for: who, where, which terms, what changed. */
export const creditLine = (credit: FootageCredit) => {
  const from = `${credit.author}, ${LIBRARIES[credit.source].name}`;
  return credit.credit_needed
    ? t("{from}, {credit}, edited: {pageurl} {licenceurl}", {
        from,
        credit: licenceName(credit),
        pageurl: credit.page_url,
        licenceurl: credit.licence_url,
      })
    : `${from}: ${credit.page_url}`;
};

export const creditLines = (
  production: Pick<ProductionResponse, "scene_document" | "footage_credits">
) => creditsInOrder(production).map(creditLine);
