import React from "react";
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
    scene.background_clip ? assetUrls[scene.background_clip.asset_id] : null,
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
  (prev, next) => signature(prev) === signature(next)
);
SceneThumb.displayName = "SceneThumb";
