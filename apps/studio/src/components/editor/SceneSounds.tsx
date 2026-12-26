import React, { useState } from "react";
import { CaretDown, Play, Plus, Trash } from "@phosphor-icons/react";
import { SOUND_LEVEL_DB } from "@motivebox/compositions";
import type { SceneSound, SceneSpec } from "@motivebox/contracts";
import { t, tx } from "../../lib/i18n.js";
import { soundName } from "../../lib/sounds.js";
import { useHearing } from "../../lib/useHearing.js";
import { SoundPicker } from "./SoundPicker.js";

const MAX_SOUNDS = 60;

export const SceneSounds: React.FC<{
  scene: SceneSpec;
  last: boolean;
  soundAt: () => number;
  onHear: () => void;
  onChange: (patch: Partial<SceneSpec>) => void;
}> = ({ scene, last, soundAt, onHear, onChange }) => {
  const sounds = scene.sounds ?? [];
  const { hear } = useHearing();
  /** The sound that is being chosen again. One past the last is a new one. */
  const [choosing, setChoosing] = useState<number | null>(null);

  const listen = (sound: SceneSound) => {
    onHear();
    hear(sound);
  };
  const change = (index: number, patch: Partial<SceneSound>) => {
    const next = { ...sounds[index], ...patch };
    onChange({ sounds: sounds.map((s, i) => (i === index ? next : s)) });
    return next;
  };
  const pick = (id: string) => {
    if (choosing === null) return;
    // A sound of the library needs no recipe, and its length is its own.
    const fresh = { sound: id, layers: undefined, length_ms: undefined };
    if (choosing < sounds.length) {
      listen(change(choosing, fresh));
    } else {
      const added: SceneSound = { sound: id, at_ms: soundAt(), level_db: SOUND_LEVEL_DB };
      onChange({ sounds: [...sounds, added] });
      listen(added);
    }
    setChoosing(null);
  };

  return (
    <div className="mb-field">
      <span className="mb-label">{t("Sounds")}</span>
      <ul className="grid gap-4">
        {sounds.map((sound, i) => {
          const at = sound.at_ms ?? 0;
          const name = soundName(sound.sound);
          return (
            <li key={i}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="mb-btn min-w-0 flex-1 !justify-between"
                  aria-label={t("Change {name}", { name })}
                  onClick={() => setChoosing(i)}
                >
                  <span className="truncate">{name}</span>
                  <CaretDown size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mb-icon-btn"
                  aria-label={t("Hear {title}", { title: name })}
                  onClick={() => listen(sound)}
                >
                  <Play size={16} weight="fill" />
                </button>
                <button
                  type="button"
                  className="mb-icon-btn"
                  aria-label={t("Remove {name}", { name })}
                  onClick={() => onChange({ sounds: sounds.filter((_, at) => at !== i) })}
                >
                  <Trash size={16} />
                </button>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-x-4">
                <div className="col-span-2">
                  <label className="mb-label" htmlFor={`sound-at-${i}`}>
                    <span>{t("Starts at")}</span>
                    <span className="mb-mono">{(at / 1000).toFixed(1)} s</span>
                  </label>
                  <input
                    id={`sound-at-${i}`}
                    type="range"
                    min={0}
                    max={Math.max(0, scene.duration_ms - 100)}
                    step={100}
                    value={at}
                    onChange={(e) => change(i, { at_ms: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="mb-label" htmlFor={`sound-level-${i}`}>
                    <span>{t("Level")}</span>
                    <span className="mb-mono">
                      {tx("{db} dB", { db: sound.level_db ?? SOUND_LEVEL_DB })}
                    </span>
                  </label>
                  <input
                    id={`sound-level-${i}`}
                    type="range"
                    min={-30}
                    max={0}
                    value={sound.level_db ?? SOUND_LEVEL_DB}
                    onChange={(e) => change(i, { level_db: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className="mb-label" htmlFor={`sound-speed-${i}`}>
                    <span>{t("Pitch")}</span>
                    <span className="mb-mono">{sound.speed_pct ?? 100}%</span>
                  </label>
                  <input
                    id={`sound-speed-${i}`}
                    type="range"
                    min={50}
                    max={200}
                    step={5}
                    value={sound.speed_pct ?? 100}
                    onChange={(e) => {
                      const speed = Number(e.target.value);
                      change(i, { speed_pct: speed === 100 ? undefined : speed });
                    }}
                  />
                </div>
              </div>
              {at >= scene.duration_ms ? (
                <p className="text-sm text-warn">{t("This starts after the scene ends.")}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      {sounds.length < MAX_SOUNDS ? (
        <button
          type="button"
          className={`mb-btn w-full ${sounds.length > 0 ? "mt-3" : ""}`}
          onClick={() => setChoosing(sounds.length)}
        >
          <Plus size={16} aria-hidden="true" />
          {t("Add a sound here")}
        </button>
      ) : null}
      {scene.transition_out !== "cut" && !last ? (
        <label className="mb-check mt-1">
          <input
            type="checkbox"
            checked={!scene.quiet_exit}
            onChange={(e) => onChange({ quiet_exit: !e.target.checked || undefined })}
          />
          {t("Sound with the transition")}
        </label>
      ) : null}
      {choosing !== null ? (
        <SoundPicker
          value={sounds[choosing]?.sound ?? null}
          onPick={pick}
          onClose={() => setChoosing(null)}
        />
      ) : null}
    </div>
  );
};
