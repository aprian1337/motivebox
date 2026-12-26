import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Sequence, useVideoConfig } from "remotion";
import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import { CaptionOverlay } from "./CaptionOverlay.js";
import { FootageLookContext } from "./footageLook.js";
import { LogoLayer } from "./LogoLayer.js";
import {
  bgmDuckDbToPreviewVolume,
  msToFrames,
  msToStartFrame,
  playedScenes,
  transitionFrames,
} from "./motion.js";
import { isOpenScene } from "./custom/open/isOpen.js";
import { StillContext } from "./custom/open/OpenSceneLayer.js";
import { ProgressBar } from "./ProgressBar.js";
import { SoundPlayer } from "./SoundPlayer.js";
import { musicAt, silencesOf, soundCues } from "./sounds.js";
import { SceneTemplateRenderer } from "./templates/index.js";
import { TextureLayer } from "./TextureLayer.js";
import { Watermark } from "./Watermark.js";

/** A player needs a free audio tag for every sound that is still going. */
export const AUDIO_TAGS = 24;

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
  /** What comes before the first scene, when `document` is one scene out of a film. */
  sceneBefore?: SceneSpec;
  /** Shows one moment and not a film. */
  still?: boolean;
}

/** A scene with its own tools needs a moment to set them up, so a player begins before its cut. */
const HEAD_START_SEC = 4;

export const MotiveboxComposition: React.FC<MotiveboxCompositionProps> = ({
  document,
  assetUrls,
  includeAudioPreview = false,
  soundsUrl,
  watermark = false,
  checkCustom = false,
  sceneBefore,
  still = false,
}) => {
  const { fps } = useVideoConfig();
  const narrationUrl = assetUrls[document.audio.narration_asset_id];
  const bgmUrl = document.audio.bgm_asset_id ? assetUrls[document.audio.bgm_asset_id] : undefined;
  const bgmVolume = bgmDuckDbToPreviewVolume(document.audio.bgm_duck_db);

  const [firstBefore, scenes] = useMemo(() => {
    const played = playedScenes(sceneBefore ? [sceneBefore, ...document.scenes] : document.scenes);
    return sceneBefore ? [played[0], played.slice(1)] : [undefined, played];
  }, [document.scenes, sceneBefore]);
  const silences = useMemo(() => silencesOf(document), [document]);
  const logoUrl = document.logo ? assetUrls[document.logo.asset_id] : undefined;
  const cues = useMemo(
    () => (includeAudioPreview && soundsUrl ? soundCues(document) : []),
    [document, includeAudioPreview, soundsUrl]
  );

  return (
    <AbsoluteFill style={{ backgroundColor: document.style_tokens.surface_color }}>
      {scenes.map((scene, index) => {
        const from = msToStartFrame(scene.start_ms, fps);
        // Up to where the next one starts. Rounding both lengths would leave a frame with nothing.
        const next = scenes[index + 1];
        const durationInFrames = next
          ? Math.max(1, msToStartFrame(next.start_ms, fps) - from) + transitionFrames(scene, fps)
          : msToFrames(scene.duration_ms, fps);
        return (
          <Sequence
            key={scene.scene_id}
            name={scene.scene_id}
            from={from}
            durationInFrames={durationInFrames}
            premountFor={
              scene.custom && !still && isOpenScene(scene.custom, document.world)
                ? HEAD_START_SEC * fps
                : undefined
            }
            // Outgoing scenes leave on top of the one they reveal.
            style={{ zIndex: document.scenes.length - index }}
          >
            <StillContext value={still}>
              <FootageLookContext value={document.footage_look}>
                <SceneTemplateRenderer
                  scene={scene}
                  styleTokens={document.style_tokens}
                  assetUrls={assetUrls}
                  words={document.captions.words}
                  world={document.world}
                  before={scenes[index - 1] ?? firstBefore}
                  checkCustom={checkCustom}
                />
              </FootageLookContext>
            </StillContext>
          </Sequence>
        );
      })}

      <AbsoluteFill style={{ zIndex: document.scenes.length + 1 }}>
        <TextureLayer styleTokens={document.style_tokens} />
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
      {includeAudioPreview && bgmUrl ? (
        <Audio
          src={bgmUrl}
          loop
          loopVolumeCurveBehavior="extend"
          volume={(frame) => bgmVolume * musicAt(silences, (frame / fps) * 1000)}
        />
      ) : null}
      {cues.map((cue, i) => (
        <Sequence
          key={i}
          from={msToStartFrame(cue.at_ms, fps)}
          durationInFrames={Math.max(1, Math.ceil((cue.length_ms / 1000) * fps))}
          layout="none"
        >
          <SoundPlayer cue={cue} soundsUrl={soundsUrl ?? ""} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
