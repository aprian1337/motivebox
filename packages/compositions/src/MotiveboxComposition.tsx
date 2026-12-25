import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Sequence, useVideoConfig } from "remotion";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { CaptionOverlay } from "./CaptionOverlay.js";
import { FootageLookContext } from "./footageLook.js";
import { LogoLayer } from "./LogoLayer.js";
import {
  bgmDuckDbToPreviewVolume,
  msToFrames,
  msToStartFrame,
  transitionFrames,
} from "./motion.js";
import { ProgressBar } from "./ProgressBar.js";
import { soundCues } from "./sounds.js";
import { SceneTemplateRenderer } from "./templates/index.js";
import { Watermark } from "./Watermark.js";

/** A player needs a free audio tag for every sound that is still going. */
export const AUDIO_TAGS = 24;
const LONGEST_SOUND_SEC = 2;

export interface MotiveboxCompositionProps {
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  /**
   * True in Studio `@remotion/player` preview so creators hear narration & BGM live.
   * False during silent Remotion video export (audio is mastered via FFmpeg -14 LUFS).
   */
  includeAudioPreview?: boolean;
  /** Where the files of the sound effects are, for a preview with sound. */
  soundsUrl?: string;
  /** Marks a trial export. */
  watermark?: boolean;
  /** Has custom scenes report their problems to the console, for the renderer. */
  checkCustom?: boolean;
}

export const MotiveboxComposition: React.FC<MotiveboxCompositionProps> = ({
  document,
  assetUrls,
  includeAudioPreview = false,
  soundsUrl,
  watermark = false,
  checkCustom = false,
}) => {
  const { fps } = useVideoConfig();
  const narrationUrl = assetUrls[document.audio.narration_asset_id];
  const bgmUrl = document.audio.bgm_asset_id ? assetUrls[document.audio.bgm_asset_id] : undefined;
  const bgmVolume = bgmDuckDbToPreviewVolume(document.audio.bgm_duck_db);

  const logoUrl = document.logo ? assetUrls[document.logo.asset_id] : undefined;
  const cues = useMemo(
    () => (includeAudioPreview && soundsUrl ? soundCues(document) : []),
    [document, includeAudioPreview, soundsUrl]
  );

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
            <FootageLookContext value={document.footage_look}>
              <SceneTemplateRenderer
                scene={scene}
                styleTokens={document.style_tokens}
                assetUrls={assetUrls}
                words={document.captions.words}
                checkCustom={checkCustom}
              />
            </FootageLookContext>
          </Sequence>
        );
      })}

      <AbsoluteFill style={{ zIndex: document.scenes.length + 1 }}>
        <CaptionOverlay
          captions={document.captions}
          styleTokens={document.style_tokens}
          scenes={document.scenes}
          hasLogo={Boolean(logoUrl)}
        />
      </AbsoluteFill>

      <AbsoluteFill style={{ zIndex: document.scenes.length + 2 }}>
        {document.progress_bar ? <ProgressBar styleTokens={document.style_tokens} /> : null}
        {/* Two marks at the top would read as one. */}
        {watermark ? (
          <Watermark />
        ) : document.logo && logoUrl ? (
          <LogoLayer logo={document.logo} url={logoUrl} />
        ) : null}
      </AbsoluteFill>

      {includeAudioPreview && narrationUrl ? <Audio src={narrationUrl} /> : null}
      {includeAudioPreview && bgmUrl ? <Audio src={bgmUrl} loop volume={bgmVolume} /> : null}
      {cues.map((cue, i) => (
        <Sequence
          key={i}
          from={msToStartFrame(cue.at_ms, fps)}
          durationInFrames={Math.ceil(fps * LONGEST_SOUND_SEC)}
          layout="none"
        >
          <Audio src={`${soundsUrl}/${cue.file}`} volume={10 ** (cue.level_db / 20)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
