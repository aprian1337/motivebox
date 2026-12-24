import React from "react";
import { Thumbnail } from "@remotion/player";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import type { SceneDocumentV1 } from "@motivebox/contracts";

/** One frame of an episode, drawn by the same templates that render the MP4. */
export const SceneStill: React.FC<{
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  atMs: number;
}> = React.memo(({ document, assetUrls, atMs }) => {
  const frames = calculateDurationInFrames(document);
  return (
    <Thumbnail
      component={MotiveboxComposition}
      inputProps={{ document, assetUrls, includeAudioPreview: false }}
      frameToDisplay={Math.min(frames - 1, Math.round((atMs / 1000) * document.canvas.fps))}
      durationInFrames={frames}
      fps={document.canvas.fps}
      compositionWidth={document.canvas.width}
      compositionHeight={document.canvas.height}
      style={{ width: "100%", display: "block" }}
    />
  );
});
SceneStill.displayName = "SceneStill";
