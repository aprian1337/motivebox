import type { ApiComponents } from "@motivebox/contracts";
import type { Level, Work } from "./api.js";
import { t } from "./i18n.js";

export type { Level, Work };

export type WorkLevels = ApiComponents["schemas"]["WorkLevels"];

/** How clever the AI is, from the cheapest to the best, in the words Studio uses. */
export const LEVELS: Record<Level, { name: string; line: string; bars: number }> = {
  saver: { name: t("Saver"), line: t("Quick and cheap, for simple work"), bars: 1 },
  balanced: { name: t("Balanced"), line: t("Good at most things"), bars: 2 },
  smart: { name: t("Smart"), line: t("Writes and draws with care"), bars: 3 },
  best: { name: t("Best"), line: t("Thinks the longest, for what has to be right"), bars: 4 },
};

/** Without the maker, which only matters to OpenRouter. */
export const modelName = (id: string) => id.slice(id.indexOf("/") + 1);
