import type { SceneDocumentV1, StyleTokens } from "@motivebox/contracts";
import type { CharacterResponse, IdeaBoard, TopicIdea } from "./api.js";
import { STARTER_SCENE_DOCUMENT, STARTER_SPRITES } from "./sampleProject.js";
import { t } from "./i18n.js";

type Factor = TopicIdea["factors"][number]["kind"];

export const FACTORS: Record<Factor, string> = {
  curiosity: t("Curiosity"),
  feeling: t("Feeling"),
  usefulness: t("Useful"),
  demand: t("Demand"),
  timing: t("Timing"),
  room: t("Room left"),
};
export const MAX_RATING = 4;

export const LEVELS: Record<TopicIdea["level"], string> = {
  very_strong: t("Very strong"),
  strong: t("Strong"),
  fair: t("Fair"),
  long_shot: t("Long shot"),
};

export const AD_RISKS: Record<TopicIdea["ad_risk"], { label: string; tone: string }> = {
  low: { label: t("Safe for most advertisers"), tone: "text-ok" },
  medium: { label: t("Some advertisers may stay away"), tone: "text-warn" },
  high: { label: t("Many advertisers stay away"), tone: "text-err" },
};

export const LOOKS_AT: Record<NonNullable<IdeaBoard["search"]>["looks"][number]["kind"], string> = {
  asked: t("What people ask"),
  new: t("What is new"),
  covered: t("What others made"),
};

const COVER_MS = 3500;
const EXPRESSIONS = ["curious", "surprised", "explaining"] as const;

/** The opening of the episode, in the look and with the host of the project. */
export function ideaCover(
  idea: TopicIdea,
  style: StyleTokens,
  host: CharacterResponse | undefined,
  turn: number
): SceneDocumentV1 {
  const sprites = (host?.approved_sprite_ids_json ?? STARTER_SPRITES) as Record<string, string>;
  const expression = EXPRESSIONS[turn % EXPRESSIONS.length];
  const sprite = sprites[expression] ?? Object.values(sprites)[0];
  const words = idea.hook.split(/\s+/).filter(Boolean);
  const slot = (COVER_MS - 200) / words.length;
  const scene = STARTER_SCENE_DOCUMENT.scenes[0];
  return {
    ...STARTER_SCENE_DOCUMENT,
    style_tokens: style,
    captions: {
      ...STARTER_SCENE_DOCUMENT.captions,
      words: words.map((word, i) => ({
        word,
        start_ms: Math.round(100 + i * slot),
        end_ms: Math.round(100 + (i + 1) * slot - 20),
      })),
    },
    scenes: [
      {
        ...scene,
        template: sprite ? "character_explain" : "hook_title_card",
        duration_ms: COVER_MS,
        narration_segment: idea.hook,
        visual_prompt: idea.cover_line,
        motion_elements: undefined,
        character_layer: sprite
          ? {
              character_id: host?.id ?? "01950100-0000-7000-8000-000000000020",
              sprite_asset_id: sprite,
              expression,
              position: "bottom_center",
            }
          : null,
        overlay: { headline: idea.cover_line, stat_value: null, badge: null },
        transition_out: "cut",
      },
    ],
  };
}
