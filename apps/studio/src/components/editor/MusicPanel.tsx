import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "@phosphor-icons/react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { CC0_BGM_TRACKS } from "../../lib/audioCatalog.js";
import { t, tx } from "../../lib/i18n.js";

type Audio = SceneDocumentV1["audio"];

export const MusicPanel: React.FC<{
  audio: Audio;
  onChange: (patch: Partial<Audio>) => void;
  onListen: () => void;
}> = ({ audio, onChange, onListen }) => {
  const player = useRef<HTMLAudioElement>(null);
  const [heard, setHeard] = useState<string | null>(null);

  useEffect(() => {
    const el = player.current;
    if (!el) return;
    if (heard) void el.play().catch(() => setHeard(null));
    else el.pause();
  }, [heard]);

  const tracks = [
    { assetId: null, title: t("No music"), mood: t("Voice only"), url: "" },
    ...CC0_BGM_TRACKS,
  ];

  return (
    <div>
      <audio
        ref={player}
        src={CC0_BGM_TRACKS.find((one) => one.assetId === heard)?.url}
        onEnded={() => setHeard(null)}
      />
      <div role="radiogroup" aria-label={t("Music")} className="-mx-2 grid gap-1">
        {tracks.map((track) => {
          const picked = (audio.bgm_asset_id ?? null) === track.assetId;
          return (
            <div
              key={track.title}
              className={`flex items-center rounded-md pr-2 ${picked ? "bg-muted" : ""}`}
            >
              <label className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-3">
                <input
                  type="radio"
                  name="music"
                  className="h-[18px] w-[18px] shrink-0 accent-accent"
                  checked={picked}
                  onChange={() => onChange({ bgm_asset_id: track.assetId })}
                />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold">{track.title}</span>
                  <span className="block text-[13px] text-ink-secondary">{t(track.mood)}</span>
                </span>
              </label>
              {track.assetId ? (
                <button
                  type="button"
                  className="mb-icon-btn"
                  aria-label={
                    heard === track.assetId
                      ? t("Stop {title}", { title: track.title })
                      : t("Hear {title}", { title: track.title })
                  }
                  onClick={() => {
                    onListen();
                    setHeard(heard === track.assetId ? null : track.assetId);
                  }}
                >
                  {heard === track.assetId ? (
                    <Pause size={16} weight="fill" />
                  ) : (
                    <Play size={16} weight="fill" />
                  )}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>

      {audio.bgm_asset_id ? (
        <div className="mt-6">
          <label className="mb-label" htmlFor="bgm-duck">
            <span>{t("Level under the voice")}</span>
            <span className="mb-mono">
              {tx("{bgmduckdb} dB", { bgmduckdb: audio.bgm_duck_db })}
            </span>
          </label>
          <input
            id="bgm-duck"
            type="range"
            min={-30}
            max={-12}
            value={audio.bgm_duck_db}
            onChange={(e) => onChange({ bgm_duck_db: Number(e.target.value) })}
          />
        </div>
      ) : null}
    </div>
  );
};
