import type { Money } from "../lib/currency.js";
import { t } from "../lib/i18n.js";
import prices from "./prices.json";

/** What Motivebox charges. A test in motivebox-core keeps the file equal to the server's prices. */
export const PRICES = prices;

export const IDR_PER_USD = 18_500;

type Step = keyof (typeof prices.episodes)[number]["steps"];

/** The steps of a video that take credits, in the order they happen. */
export const STEPS: Array<[Step, string]> = [
  ["research", t("Research")],
  ["script", t("Script")],
  ["scenes", t("Scene plan")],
  ["footage", t("Camera footage")],
  ["titles", t("Titles and description")],
  ["export", t("Export")],
];

export const PASS_TEXTS: Record<string, { name: string; audience: string }> = {
  editor: { name: t("Editor"), audience: t("One person, a few channels") },
  pro: { name: t("Pro"), audience: t("Several series every week") },
  studio: { name: t("Studio"), audience: t("A small team") },
};

export const fromUsd = (usdCents: number): Money => ({
  usdCents,
  idr: (usdCents / 100) * IDR_PER_USD,
});

/**
 * The cheapest paid plan of each, paid by the month, read from their own price pages on
 * RIVALS_CHECKED. `videos` is how many videos of one minute it makes: Fliki says 60, Pictory gives
 * 30 minutes, Golpo takes 60 of 1,200 credits a minute, and Revid 40 to 80 of 2,000 for half a
 * minute. Look at the pages again before changing the date.
 */
export const RIVALS_CHECKED = "2026-12-25";
export const RIVALS: Array<{
  name: string;
  url: string;
  usdCents: number;
  videos: [number] | [number, number];
}> = [
  { name: "Fliki Standard", url: "https://fliki.ai/pricing", usdCents: 2800, videos: [60] },
  { name: "Pictory Starter", url: "https://pictory.ai/pricing", usdCents: 2900, videos: [30] },
  { name: "Golpo Starter", url: "https://video.golpoai.com/pricing", usdCents: 3999, videos: [20] },
  { name: "Revid Growth", url: "https://www.revid.ai/pricing", usdCents: 3900, videos: [12.5, 25] },
];
