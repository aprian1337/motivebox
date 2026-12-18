import React from "react";
import { AbsoluteFill, Audio, Sequence, useVideoConfig } from "remotion";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { CaptionOverlay } from "./CaptionOverlay.js";
import { msToFrames, msToStartFrame } from "./motion.js";
import { SceneTemplateRenderer } from "./templates/index.js";

export interface MotiveboxCompositionProps {
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  /**
   * True in Studio `@remotion/player` preview so creators hear narration live.
   * False during silent Remotion video export (audio is mastered via FFmpeg -14 LUFS).
   */
  includeAudioPreview?: boolean;
}

export const MotiveboxComposition: React.FC<MotiveboxCompositionProps> = ({
  document,
  assetUrls,
  includeAudioPreview = false,
}) => {
  const { fps } = useVideoConfig();
  const narrationUrl = assetUrls[document.audio.narration_asset_id];

  return (
    <AbsoluteFill style={{ backgroundColor: document.style_tokens.surface_color }}>
      {document.scenes.map((scene) => {
        const from = msToStartFrame(scene.start_ms, fps);
        const durationInFrames = msToFrames(scene.duration_ms, fps);
        return (
          <Sequence
            key={scene.scene_id}
            name={scene.scene_id}
            from={from}
            durationInFrames={durationInFrames}
          >
            <SceneTemplateRenderer
              scene={scene}
              styleTokens={document.style_tokens}
              assetUrls={assetUrls}
            />
          </Sequence>
        );
      })}

      <CaptionOverlay captions={document.captions} styleTokens={document.style_tokens} />

      {includeAudioPreview && narrationUrl ? <Audio src={narrationUrl} /> : null}
    </AbsoluteFill>
  );
};
