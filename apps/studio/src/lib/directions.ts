import type { Direction } from "@motivebox/contracts";
import { t } from "./i18n.js";

/** The ways to direct an episode, in the words Studio uses for them. */
export const DIRECTIONS: Record<Direction, { name: string; line: string }> = {
  explainer: {
    name: t("Explainer"),
    line: t("One clear idea at a time. Host, diagrams and footage take turns."),
  },
  documentary: {
    name: t("Documentary"),
    line: t("Footage leads. Long looks and almost no text on screen."),
  },
  case_file: {
    name: t("Case file"),
    line: t("A question first, then evidence piece by piece. The answer comes late."),
  },
  quick_cuts: {
    name: t("Quick cuts"),
    line: t("A new picture every two or three seconds, with big short words."),
  },
  story: {
    name: t("Story"),
    line: t("One person or place to follow, from calm to trouble to the end."),
  },
  numbers: {
    name: t("By the numbers"),
    line: t("Figures, comparisons and charts carry it."),
  },
};

export const DIRECTION_IDS = Object.keys(DIRECTIONS) as Direction[];
