import React from "react";
import { AbsoluteFill, Audio, Sequence, useVideoConfig } from "remotion";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { CaptionOverlay } from "./CaptionOverlay.js";
import {
  bgmDuckDbToPreviewVolume,
  msToFrames,
  msToStartFrame,
  transitionFrames,
} from "./motion.js";
import { SceneTemplateRenderer } from "./templates/index.js";
import { Watermark } from "./Watermark.js";

export interface MotiveboxCompositionProps {
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  /**
   * True in Studio `@remotion/player` preview so creators hear narration & BGM live.
   * False during silent Remotion video export (audio is mastered via FFmpeg -14 LUFS).
   */
  includeAudioPreview?: boolean;
  /** Marks a trial export. */
  watermark?: boolean;
  /** Has custom scenes report their problems to the console, for the renderer. */
  checkCustom?: boolean;
}

export const MotiveboxComposition: React.FC<MotiveboxCompositionProps> = ({
  document,
  assetUrls,
  includeAudioPreview = false,
  watermark = false,
  checkCustom = false,
}) => {
  const { fps } = useVideoConfig();
  const narrationUrl = assetUrls[document.audio.narration_asset_id];
  const bgmUrl = document.audio.bgm_asset_id ? assetUrls[document.audio.bgm_asset_id] : undefined;
  const bgmVolume = bgmDuckDbToPreviewVolume(document.audio.bgm_duck_db);

  return (
    <AbsoluteFill style={{ backgroundColor: document.style_tokens.surface_color }}>
      {document.scenes.map((scene, index) => {
        const from = msToStartFrame(scene.start_ms, fps);
        const isLast = index === document.scenes.length - 1;
        const durationInFrames =
          msToFrames(scene.duration_ms, fps) + (isLast ? 0 : transitionFrames(scene, fps));
        return (
          <Sequence
            key={scene.scene_id}
            name={scene.scene_id}
            from={from}
            durationInFrames={durationInFrames}
            // Outgoing scenes leave on top of the one they reveal.
            style={{ zIndex: document.scenes.length - index }}
          >
            <SceneTemplateRenderer
              scene={scene}
              styleTokens={document.style_tokens}
              assetUrls={assetUrls}
              words={document.captions.words}
              checkCustom={checkCustom}
            />
          </Sequence>
        );
      })}

      <AbsoluteFill style={{ zIndex: document.scenes.length + 1 }}>
        <CaptionOverlay
          captions={document.captions}
          styleTokens={document.style_tokens}
          scenes={document.scenes}
        />
      </AbsoluteFill>

      {watermark ? (
        <AbsoluteFill style={{ zIndex: document.scenes.length + 2 }}>
          <Watermark />
        </AbsoluteFill>
      ) : null}

      {includeAudioPreview && narrationUrl ? <Audio src={narrationUrl} /> : null}
      {includeAudioPreview && bgmUrl ? <Audio src={bgmUrl} loop volume={bgmVolume} /> : null}
    </AbsoluteFill>
  );
};
