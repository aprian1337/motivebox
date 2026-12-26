import React, { useRef } from "react";
import { Thumbnail } from "@remotion/player";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { useNearScreen } from "../lib/useNearScreen.js";
import { ErrorBoundary } from "./ErrorBoundary.js";

/**
 * One frame of an episode, drawn by the same templates that render the MP4. A still is a whole
 * scene at full size, so only the ones near the screen exist, however many a page lists.
 */
export const SceneStill: React.FC<{
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  atMs: number;
}> = React.memo(({ document, assetUrls, atMs }) => {
  const box = useRef<HTMLDivElement>(null);
  const near = useNearScreen(box);
  const { width, height, fps } = document.canvas;
  const frames = calculateDurationInFrames(document);
  return (
    <div
      ref={box}
      className="scene-still"
      style={{
        aspectRatio: `${width} / ${height}`,
        background: document.style_tokens.surface_color,
      }}
    >
      {near ? (
        // One scene that cannot be drawn leaves its colour, not a broken page.
        <ErrorBoundary fallback={null}>
          <Thumbnail
            component={MotiveboxComposition}
            inputProps={{ document, assetUrls, includeAudioPreview: false, still: true }}
            frameToDisplay={Math.min(frames - 1, Math.round((atMs / 1000) * fps))}
            durationInFrames={frames}
            fps={fps}
            compositionWidth={width}
            compositionHeight={height}
            style={{ width: "100%", display: "block" }}
          />
        </ErrorBoundary>
      ) : null}
    </div>
  );
});
SceneStill.displayName = "SceneStill";
