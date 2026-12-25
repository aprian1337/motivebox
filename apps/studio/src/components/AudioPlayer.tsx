import React, { useRef, useState } from "react";
import { Pause, Play } from "@phosphor-icons/react";
import { formatTimecode } from "../lib/api.js";
import { t } from "../lib/i18n.js";

export const AudioPlayer: React.FC<{ src: string; durationMs: number }> = ({ src, durationMs }) => {
  const audio = useRef<HTMLAudioElement>(null);
  // Signed URLs are renewed on every refresh; keep the first so playback is not interrupted.
  const [stableSrc] = useState(src);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);

  const toggle = () => {
    if (!audio.current) return;
    if (audio.current.paused) void audio.current.play();
    else audio.current.pause();
  };

  return (
    <div className="mb-audio">
      <audio
        ref={audio}
        src={stableSrc}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setPositionMs(e.currentTarget.currentTime * 1000)}
      />
      <button
        type="button"
        className="tl-play shrink-0"
        aria-label={playing ? t("Pause narration") : t("Play narration")}
        onClick={toggle}
      >
        {playing ? (
          <Pause size={18} weight="fill" aria-hidden="true" />
        ) : (
          <Play size={18} weight="fill" aria-hidden="true" />
        )}
      </button>
      <input
        type="range"
        aria-label={t("Narration position")}
        min={0}
        max={durationMs}
        step={100}
        value={Math.min(positionMs, durationMs)}
        aria-valuetext={formatTimecode(positionMs)}
        onChange={(e) => {
          const next = Number(e.target.value);
          setPositionMs(next);
          if (audio.current) audio.current.currentTime = next / 1000;
        }}
      />
      <span className="mb-mono text-[13px] whitespace-nowrap text-ink-secondary">
        {formatTimecode(positionMs)} / {formatTimecode(durationMs)}
      </span>
    </div>
  );
};
