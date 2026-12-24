import React from "react";
import { shotsOf } from "@motivebox/compositions";
import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import { SceneStill } from "../SceneStill.js";

interface SceneThumbProps {
  document: SceneDocumentV1;
  scene: SceneSpec;
  assetUrls: Record<string, string>;
}

const signature = ({ document, scene, assetUrls }: SceneThumbProps) =>
  JSON.stringify([
    { ...scene, start_ms: 0 },
    document.style_tokens,
    document.canvas,
    scene.background_asset_id ? assetUrls[scene.background_asset_id] : null,
    shotsOf(scene).map((shot) => assetUrls[shot.asset_id]),
    scene.character_layer ? assetUrls[scene.character_layer.sprite_asset_id] : null,
  ]);

/** A scene on its own, so that editing one scene redraws one picture. */
export const SceneThumb: React.FC<SceneThumbProps> = React.memo(
  ({ document, scene, assetUrls }) => (
    <SceneStill
      document={{
        ...document,
        captions: { ...document.captions, words: [] },
        scenes: [{ ...scene, start_ms: 0, transition_out: "cut" }],
      }}
      assetUrls={assetUrls}
      atMs={Math.min(2200, scene.duration_ms * 0.7)}
    />
  ),
  (prev, next) =>
    (prev.scene === next.scene &&
      prev.assetUrls === next.assetUrls &&
      prev.document.style_tokens === next.document.style_tokens &&
      prev.document.canvas === next.document.canvas) ||
    signature(prev) === signature(next)
);
SceneThumb.displayName = "SceneThumb";
