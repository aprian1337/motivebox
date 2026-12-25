import React from "react";
import { type PlayerRef } from "@remotion/player";
import { Pause, Play } from "@phosphor-icons/react";
import type { ReviewNote } from "../lib/api.js";
import { usePlayerFrame, usePlaying } from "../lib/usePlayer.js";
import { moment } from "../lib/useReview.js";
import { t } from "../lib/i18n.js";

/** Play, scrub, and a dot for every note at its moment. */
export const PlayerControls: React.FC<{
  player: PlayerRef | null;
  fps: number;
  frames: number;
  notes?: ReviewNote[];
  onSeek: (ms: number) => void;
}> = ({ player, fps, frames, notes = [], onSeek }) => {
  const frame = usePlayerFrame(player);
  const playing = usePlaying(player);
  const total = (frames / fps) * 1000;
  const ms = (frame / fps) * 1000;
  return (
    <div className="flex w-full items-center gap-4">
      <button
        type="button"
        className="tl-play shrink-0"
        aria-label={playing ? t("Pause") : t("Play")}
        onClick={() => player?.toggle()}
      >
        {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
      </button>
      <div className="review-line">
        <input
          type="range"
          aria-label={t("Position")}
          aria-valuetext={moment(ms)}
          min={0}
          max={Math.round(total)}
          step={100}
          value={Math.min(ms, total)}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
        {notes.map((note) =>
          note.at_ms !== null && note.at_ms !== undefined && note.at_ms < total ? (
            <i key={note.id} style={{ left: `${(note.at_ms / total) * 100}%` }} />
          ) : null
        )}
      </div>
      <span className="mb-mono text-sm whitespace-nowrap text-ink-secondary">
        <span className="text-ink">{moment(ms)}</span> / {moment(total)}
      </span>
    </div>
  );
};
