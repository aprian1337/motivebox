import type { SceneDocumentV1, StyleTokens } from "@motivebox/contracts";
import type { CaptionLook } from "../components/editor/CaptionLook.js";
import type { IdentityVersionResponse } from "./api.js";
import { STARTER_SCENE_DOCUMENT } from "./sampleProject.js";

/** What lies over or on the picture of a whole episode, besides captions. */
export type Finish = Pick<SceneDocumentV1, "logo" | "footage_look" | "progress_bar">;

type Defaults = CaptionLook & Finish & Pick<SceneDocumentV1["audio"], "bgm_asset_id">;

/** What the scene planner uses when an identity says nothing. */
const USUAL: Defaults = {
  style: "word_highlight_pill",
  position: "bottom",
  font_scale_pct: 100,
  max_words_per_chunk: 4,
  logo: null,
  footage_look: null,
  progress_bar: false,
  bgm_asset_id: STARTER_SCENE_DOCUMENT.audio.bgm_asset_id,
};

/** Captions, music and finish that a new episode of this project starts with. */
export function episodeDefaults(identity: IdentityVersionResponse | null): Defaults {
  const story = identity?.storytelling_bible_json as
    { episode_defaults?: Partial<Defaults> } | undefined;
  const own = Object.entries(story?.episode_defaults ?? {}).filter(
    // No music is a choice, an empty caption setting is not.
    ([key, value]) => value !== null || key === "bgm_asset_id"
  );
  return { ...USUAL, ...(Object.fromEntries(own) as Partial<Defaults>) };
}

export const asCaptionLook = ({
  style,
  position,
  font_scale_pct,
  max_words_per_chunk,
}: Defaults): CaptionLook => ({ style, position, font_scale_pct, max_words_per_chunk });

export const finishOf = ({ logo, footage_look, progress_bar }: Finish): Finish => ({
  logo: logo ?? null,
  footage_look: footage_look ?? null,
  progress_bar: progress_bar ?? false,
});

export const sameFinish = (a: Finish, b: Finish): boolean => {
  const parts = ({ logo, footage_look, progress_bar }: Finish) =>
    JSON.stringify([
      logo && [
        logo.asset_id,
        logo.corner ?? "top_right",
        logo.size_pct ?? 14,
        logo.opacity_pct ?? 100,
      ],
      footage_look ?? null,
      progress_bar ?? false,
    ]);
  return parts(a) === parts(b);
};

export const identityStyle = (identity: IdentityVersionResponse | null): StyleTokens => ({
  ...STARTER_SCENE_DOCUMENT.style_tokens,
  ...(identity?.style_bible_json as Partial<StyleTokens> | undefined),
});
