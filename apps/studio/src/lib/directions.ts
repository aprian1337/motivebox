import type { Direction } from "@motivebox/contracts";

/** The ways to direct an episode, in the words Studio uses for them. */
export const DIRECTIONS: Record<Direction, { name: string; line: string }> = {
  explainer: {
    name: "Explainer",
    line: "One clear idea at a time. Host, diagrams and footage take turns.",
  },
  documentary: {
    name: "Documentary",
    line: "Footage leads. Long looks and almost no text on screen.",
  },
  case_file: {
    name: "Case file",
    line: "A question first, then evidence piece by piece. The answer comes late.",
  },
  quick_cuts: {
    name: "Quick cuts",
    line: "A new picture every two or three seconds, with big short words.",
  },
  story: {
    name: "Story",
    line: "One person or place to follow, from calm to trouble to the end.",
  },
  numbers: {
    name: "By the numbers",
    line: "Figures, comparisons and charts carry it.",
  },
};

export const DIRECTION_IDS = Object.keys(DIRECTIONS) as Direction[];
