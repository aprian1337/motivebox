import React from "react";
import { Thumbnail } from "@remotion/player";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import { STARTER_ASSET_URLS, STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";

export type StaticSceneVariant = "hook" | "compare" | "character" | "stat";

const FRAMES: Record<StaticSceneVariant, number> = {
  hook: 60,
  compare: 165,
  character: 235,
  stat: 320,
};

/** A still frame of the demo episode, drawn by the same templates that render the MP4. */
export const StaticSceneCard: React.FC<{ variant: StaticSceneVariant }> = ({ variant }) => (
  <div aria-hidden="true" className="aspect-[9/16] w-full overflow-hidden rounded-sm border border-line bg-stage">
    <Thumbnail
      component={MotiveboxComposition}
      inputProps={{
        document: STARTER_SCENE_DOCUMENT,
        assetUrls: STARTER_ASSET_URLS,
        includeAudioPreview: false,
      }}
      frameToDisplay={FRAMES[variant]}
      durationInFrames={calculateDurationInFrames(STARTER_SCENE_DOCUMENT)}
      fps={STARTER_SCENE_DOCUMENT.canvas.fps}
      compositionWidth={STARTER_SCENE_DOCUMENT.canvas.width}
      compositionHeight={STARTER_SCENE_DOCUMENT.canvas.height}
      style={{ width: "100%" }}
    />
  </div>
);
