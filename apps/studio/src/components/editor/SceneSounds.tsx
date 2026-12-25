import React, { useEffect, useRef } from "react";
import { Play, Plus, Trash } from "@phosphor-icons/react";
import { SOUND_FILES, SOUND_LEVEL_DB } from "@motivebox/compositions";
import type { SceneSound, SceneSpec, SoundEffect } from "@motivebox/contracts";
import { SOUNDS_URL } from "../../lib/audioCatalog.js";
import { t, tx } from "../../lib/i18n.js";

const MAX_SOUNDS = 12;

/** Grouped by what they are for, because the names alone say little. */
const GROUPS: Array<{ label: string; sounds: Array<[SoundEffect, string]> }> = [
  {
    label: t("Movement"),
    sounds: [
      ["whoosh", t("Whoosh")],
      ["lift", t("Whoosh up")],
      ["swell", t("Soft swell")],
      ["riser", t("Build up")],
      ["page_turn", t("Page turn")],
      ["swish", t("Swish")],
      ["wind", t("Wind")],
      ["rewind", t("Rewind")],
    ],
  },
  {
    label: t("Something appears"),
    sounds: [
      ["pop", t("Pop")],
      ["snap", t("Snap")],
      ["tick", t("Tick")],
      ["impact", t("Deep hit")],
      ["shutter", t("Camera")],
      ["thump", t("Thump")],
      ["blip", t("Blip")],
    ],
  },
  {
    label: t("Good moments"),
    sounds: [
      ["chime", t("Chime")],
      ["bell", t("Bell")],
      ["sparkle", t("Sparkle")],
    ],
  },
  {
    label: t("Mood"),
    sounds: [
      ["typing", t("Typing")],
      ["heartbeat", t("Heartbeat")],
      ["glitch", t("Glitch")],
      ["flatline", t("Flat line")],
      ["drop", t("Everything drops")],
      ["rumble", t("Rumble")],
      ["bubbles", t("Bubbles")],
      ["zap", t("Zap")],
      ["buzz", t("Buzz")],
      ["clock", t("Clock")],
    ],
  },
];

export const soundName = (sound: SoundEffect) =>
  GROUPS.flatMap(({ sounds }) => sounds).find(([id]) => id === sound)?.[1] ?? sound;

export const SceneSounds: React.FC<{
  scene: SceneSpec;
  last: boolean;
  soundAt: () => number;
  onHear: () => void;
  onChange: (patch: Partial<SceneSpec>) => void;
}> = ({ scene, last, soundAt, onHear, onChange }) => {
  const sounds = scene.sounds ?? [];
  const heard = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => heard.current?.pause(), []);

  const hear = ({ sound, level_db = SOUND_LEVEL_DB }: SceneSound) => {
    onHear();
    heard.current?.pause();
    heard.current = new Audio(`${SOUNDS_URL}/${SOUND_FILES[sound]}`);
    heard.current.volume = 10 ** (level_db / 20);
    void heard.current.play().catch(() => undefined);
  };
  const change = (index: number, patch: Partial<SceneSound>) => {
    const next = { ...sounds[index], ...patch };
    onChange({ sounds: sounds.map((s, i) => (i === index ? next : s)) });
    return next;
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
                <select
                  aria-label={t("Sound {number}", { number: i + 1 })}
                  className="mb-select min-w-0 flex-1"
                  value={sound.sound}
                  onChange={(e) => hear(change(i, { sound: e.target.value as SoundEffect }))}
                >
                  {GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.sounds.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button
                  type="button"
                  className="mb-icon-btn"
                  aria-label={t("Hear {title}", { title: name })}
                  onClick={() => hear(sound)}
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
                <div>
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
          onClick={() => {
            const added: SceneSound = { sound: "pop", at_ms: soundAt(), level_db: SOUND_LEVEL_DB };
            onChange({ sounds: [...sounds, added] });
            hear(added);
          }}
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
    </div>
  );
};
