import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { StyleTokens } from "@motivebox/contracts";

/** How far the episode is, along the top edge. Players put their own bar at the bottom. */
export const ProgressBar: React.FC<{ styleTokens: StyleTokens }> = ({ styleTokens }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const done = Math.min(1, (frame + 1) / durationInFrames);
  return (
    <div
      style={{
        position: "absolute",
        inset: "0 0 auto",
        height: Math.round(Math.min(width, height) * 0.011),
        backgroundColor: `${styleTokens.surface_color}99`,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: styleTokens.brand_accent,
          transform: `scaleX(${done.toFixed(5)})`,
          transformOrigin: "0 50%",
        }}
      />
    </div>
  );
};
