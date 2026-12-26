import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  AUDIO_TAGS,
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import { SOUNDS_URL } from "../../lib/audioCatalog.js";
import type { Studio } from "../../lib/useStudio.js";
import { t } from "../../lib/i18n.js";
import { ErrorBoundary } from "../ErrorBoundary.js";
import { PlayerControls } from "../PlayerControls.js";

/** The video as it is now, to watch. */
export const VideoPreview: React.FC<{
  studio: Studio;
  /** Starts at this scene, past its entrance. */
  sceneId?: string | null;
}> = ({ studio, sceneId }) => {
  const { assetUrls } = studio;
  const { document } = studio.history;
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const { fps, width, height } = document.canvas;
  const frames = calculateDurationInFrames(document);
  const inputProps = useMemo(
    () => ({
      document,
      assetUrls,
      includeAudioPreview: true,
      soundsUrl: SOUNDS_URL,
    }),
    [assetUrls, document]
  );
  const seek = useCallback(
    (ms: number) => player?.seekTo(Math.round((ms / 1000) * fps)),
    [fps, player]
  );
  const scene = document.scenes.find((one) => one.scene_id === sceneId);
  const at = scene ? scene.start_ms + Math.min(1500, scene.duration_ms * 0.6) : null;
  useEffect(() => {
    if (at !== null) seek(at);
  }, [at, seek]);
  // A phone closes a background page sooner while it still plays.
  useEffect(() => {
    const pause = () => window.document.hidden && player?.pause();
    window.document.addEventListener("visibilitychange", pause);
    return () => window.document.removeEventListener("visibilitychange", pause);
  }, [player]);

  return (
    <>
      <div className="ed-viewport !m-0">
        <div className="ed-frame" data-aspect={width > height ? "16:9" : "9:16"}>
          <ErrorBoundary title={t("The preview could not be shown.")}>
            <Player
              ref={setPlayer}
              component={MotiveboxComposition}
              inputProps={inputProps}
              numberOfSharedAudioTags={AUDIO_TAGS}
              initialFrame={45}
              durationInFrames={frames}
              fps={fps}
              compositionWidth={width}
              compositionHeight={height}
              acknowledgeRemotionLicense
              clickToPlay
              style={{ width: "100%", height: "100%" }}
            />
          </ErrorBoundary>
        </div>
      </div>
      <PlayerControls player={player} fps={fps} frames={frames} onSeek={seek} />
    </>
  );
};
