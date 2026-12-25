import React from "react";
import { shotsOf } from "@motivebox/compositions";
import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import { SceneStill } from "../SceneStill.js";

interface SceneThumbProps {
  document: SceneDocumentV1;
  scene: SceneSpec;
  assetUrls: Record<string, string>;
  /** The moment to show, from the start of the scene. */
  atMs?: number;
}

/** What a scene of its own hears, counted from its start. */
const wordsOf = ({ document, scene }: Pick<SceneThumbProps, "document" | "scene">) =>
  scene.custom
    ? document.captions.words
        .filter(
          ({ start_ms }) =>
            start_ms >= scene.start_ms && start_ms < scene.start_ms + scene.duration_ms
        )
        .map((cue) => ({
          ...cue,
          start_ms: cue.start_ms - scene.start_ms,
          end_ms: cue.end_ms - scene.start_ms,
        }))
    : [];

const signature = (props: SceneThumbProps) => {
  const { document, scene, assetUrls } = props;
  return JSON.stringify([
    { ...scene, start_ms: 0 },
    document.style_tokens,
    document.canvas,
    scene.custom ? document.world?.code : null,
    scene.background_asset_id ? assetUrls[scene.background_asset_id] : null,
    shotsOf(scene).map((shot) => assetUrls[shot.asset_id]),
    scene.character_layer ? assetUrls[scene.character_layer.sprite_asset_id] : null,
    wordsOf(props),
  ]);
};

/** An episode with only this scene, without captions. */
export const sceneAlone = (document: SceneDocumentV1, scene: SceneSpec): SceneDocumentV1 => ({
  ...document,
  captions: { ...document.captions, words: wordsOf({ document, scene }) },
  scenes: [{ ...scene, start_ms: 0, transition_out: "cut", hide_captions: true }],
});

/** A scene on its own, so that editing one scene redraws one picture. */
export const SceneThumb: React.FC<SceneThumbProps> = React.memo(
  ({ document, scene, assetUrls, atMs }) => (
    <SceneStill
      document={sceneAlone(document, scene)}
      assetUrls={assetUrls}
      atMs={atMs ?? Math.min(2200, scene.duration_ms * 0.7)}
    />
  ),
  (prev, next) =>
    prev.atMs === next.atMs &&
    ((prev.scene === next.scene &&
      prev.assetUrls === next.assetUrls &&
      prev.document.style_tokens === next.document.style_tokens &&
      prev.document.canvas === next.document.canvas &&
      prev.document.world === next.document.world &&
      prev.document.captions.words === next.document.captions.words) ||
      signature(prev) === signature(next))
);
SceneThumb.displayName = "SceneThumb";
