import type { ShopResponse } from "../lib/api.js";
import { t } from "../lib/i18n.js";
import prices from "./prices.json";

/** What Motivebox charges. A test in motivebox-core keeps the file equal to the server's prices. */
export const PRICES = prices;

/** A minute with camera footage by the saver models, which do all the work on the free plan. */
export const SAVER_MINUTE = 20;

export const PLAN_NAMES: Record<string, string> = {
  editor: t("Editor"),
  pro: t("Pro"),
  studio: t("Studio"),
};

const steps = (pairs: number[][]) => pairs.map(([from, rate]) => ({ from, rate }));

/** The top-ups the way the shop describes them, without an offer. */
export const TOP_UP: ShopResponse["top_up"] = {
  min_idr: prices.topUp.min.idr,
  max_idr: prices.topUp.max.idr,
  min_usd_cents: prices.topUp.min.usdCents,
  max_usd_cents: prices.topUp.max.usdCents,
  steps_idr: steps(prices.topUp.stepsIdr),
  steps_usd: steps(prices.topUp.stepsUsd),
  discount_percent: 0,
  bonus_percent: 0,
};

const [minute] = prices.episodes;
export const ONE_MINUTE: ShopResponse["episode_sizes"][number] = {
  minutes: minute.minutes,
  footage_credits: minute.footage,
  film_credits: minute.film,
};
