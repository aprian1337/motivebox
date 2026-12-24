import type { SceneDocumentV1, StyleTokens } from "@motivebox/contracts";
import type { CaptionLook } from "../components/editor/CaptionLook.js";
import type { IdentityVersionResponse } from "./api.js";
import { STARTER_SCENE_DOCUMENT } from "./sampleProject.js";

type Defaults = CaptionLook & Pick<SceneDocumentV1["audio"], "bgm_asset_id">;

/** What the scene planner uses when an identity says nothing. */
const USUAL: Defaults = {
  style: "word_highlight_pill",
  position: "bottom",
  font_scale_pct: 100,
  max_words_per_chunk: 4,
  bgm_asset_id: STARTER_SCENE_DOCUMENT.audio.bgm_asset_id,
};

/** Captions and music that a new episode of this project starts with. */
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

export const identityStyle = (identity: IdentityVersionResponse | null): StyleTokens => ({
  ...STARTER_SCENE_DOCUMENT.style_tokens,
  ...(identity?.style_bible_json as Partial<StyleTokens> | undefined),
});
