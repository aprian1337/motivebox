import React, { useEffect, useRef, useState } from "react";
import { CircleNotch, Play, Plus, Stop } from "@phosphor-icons/react";
import type { Cast, Character, Voice } from "../../lib/api.js";
import {
  MAX_ABOUT,
  MAX_CHARACTERS,
  MAX_NAME,
  MAX_PITCH,
  PACES,
  linesOf,
  sameName,
} from "../../lib/story.js";
import type { useVoicePreview } from "../../lib/useVoicePreview.js";
import { BUILT_IN_VOICES, soundOf } from "../../lib/voices.js";
import { t } from "../../lib/i18n.js";
import { VoiceTiles } from "../identity/VoiceTiles.js";

/** The place of the narrator, who has no name. */
const NARRATOR = -1;

const pitchText = (pitch: number) =>
  pitch === 0
    ? t("As recorded")
    : pitch > 0
      ? t("{n} higher", { n: pitch })
      : t("{n} lower", { n: -pitch });
const paceText = (pace: number) =>
  pace === 100
    ? t("Normal")
    : pace > 100
      ? t("{n}% faster", { n: pace - 100 })
      : t("{n}% slower", { n: 100 - pace });

const describe = ({ voice, pitch = 0, pace = 100 }: Voice) =>
  [
    BUILT_IN_VOICES.find((v) => v.id === voice)?.name ?? voice,
    pitch > 0 ? t("higher") : pitch < 0 ? t("lower") : null,
    pace > 100 ? t("faster") : pace < 100 ? t("slower") : null,
  ]
    .filter(Boolean)
    .join(", ");

/** Everybody who can be heard in a story, each with a voice of their own. */
export const CastPanel: React.FC<{
  cast: Cast;
  script: string;
  readOnly: boolean;
  preview: ReturnType<typeof useVoicePreview>;
  onHear: (name: string, voice: Voice, said?: string) => void;
  onChange: (cast: Cast) => void;
  onRename: (index: number, name: string) => void;
}> = ({ cast, script, readOnly, preview, onHear, onChange, onRename }) => {
  const [open, setOpen] = useState<number | null>(null);
  const { characters, narrator } = cast;
  const patch = (index: number, change: Partial<Character>) =>
    onChange(
      index === NARRATOR
        ? { ...cast, narrator: { ...narrator, ...change } }
        : {
            ...cast,
            characters: characters.map((c, i) => (i === index ? { ...c, ...change } : c)),
          }
    );
  const add = () => {
    const used = new Set([narrator.voice, ...characters.map((c) => c.voice)]);
    const voice = BUILT_IN_VOICES.find((v) => !used.has(v.id))?.id ?? "m1";
    let n = characters.length + 1;
    const nameOf = () => t("Character {n}", { n });
    while (characters.some((c) => sameName(c.name, nameOf()))) n += 1;
    onChange({
      ...cast,
      characters: [...characters, { name: nameOf(), about: "", voice, pitch: 0, pace: 100 }],
    });
    setOpen(characters.length);
  };

  const row = (index: number, name: string, voice: Voice, about: string) => {
    const player = `cast-${index}`;
    const state = preview.active?.name === player ? preview.active.state : null;
    const lines = index === NARRATOR ? [] : linesOf(script, name);
    return (
      <li key={index} className="cast-one" data-open={open === index}>
        <div className="cast-head">
          <button
            type="button"
            className="cast-hear"
            aria-label={state ? t("Stop {name}", { name }) : t("Listen to {name}", { name })}
            onClick={() => (state ? preview.stop() : onHear(player, voice, lines[0]))}
          >
            {state === "loading" ? (
              <CircleNotch size={16} weight="bold" className="animate-spin" aria-hidden="true" />
            ) : state ? (
              <Stop size={16} weight="fill" aria-hidden="true" />
            ) : (
              <Play size={16} weight="fill" aria-hidden="true" />
            )}
          </button>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <strong>{name}</strong>
              <span className="text-sm text-ink-secondary">{describe(voice)}</span>
            </p>
            {open !== index && about ? <p className="cast-about">{about}</p> : null}
          </div>
          {readOnly ? null : (
            <button
              type="button"
              className="mb-text-btn text-sm"
              aria-expanded={open === index}
              aria-label={
                open === index ? t("Close {name}", { name }) : t("Change {name}", { name })
              }
              onClick={() => setOpen(open === index ? null : index)}
            >
              {open === index ? t("Done") : t("Change")}
            </button>
          )}
        </div>
        {open === index && !readOnly ? (
          <div className="cast-form">
            {index === NARRATOR ? null : (
              <>
                <NameField
                  name={name}
                  taken={characters.filter((_, i) => i !== index).map((c) => c.name)}
                  onSave={(next) => onRename(index, next)}
                />
                <div className="mb-field">
                  <label className="mb-label" htmlFor={`about-${index}`}>
                    {t("Looks and character")}
                  </label>
                  <textarea
                    id={`about-${index}`}
                    className="mb-textarea"
                    maxLength={MAX_ABOUT}
                    placeholder={t("A small round cat in a yellow raincoat. Afraid of everything.")}
                    value={about}
                    onChange={(e) => patch(index, { about: e.target.value })}
                  />
                </div>
              </>
            )}
            <VoiceTiles
              name={`voice-${index}`}
              value={voice.voice}
              preview={preview}
              onChange={(id) => patch(index, { voice: id })}
              onHear={(id) => onHear(id, { ...voice, voice: id }, lines[0])}
            />
            <p className="mt-2 text-sm text-ink-secondary">{soundOf(voice.voice)}</p>
            <div className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <div>
                <label className="mb-label" htmlFor={`pitch-${index}`}>
                  <span>{t("Pitch")}</span>
                  <span>{pitchText(voice.pitch ?? 0)}</span>
                </label>
                <input
                  id={`pitch-${index}`}
                  type="range"
                  min={-MAX_PITCH}
                  max={MAX_PITCH}
                  value={voice.pitch ?? 0}
                  aria-valuetext={pitchText(voice.pitch ?? 0)}
                  onChange={(e) => patch(index, { pitch: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="mb-label" htmlFor={`pace-${index}`}>
                  <span>{t("Pace")}</span>
                  <span>{paceText(voice.pace ?? 100)}</span>
                </label>
                <input
                  id={`pace-${index}`}
                  type="range"
                  min={PACES.min}
                  max={PACES.max}
                  step={2}
                  value={voice.pace ?? 100}
                  aria-valuetext={paceText(voice.pace ?? 100)}
                  onChange={(e) => patch(index, { pace: Number(e.target.value) })}
                />
              </div>
            </div>
            {index === NARRATOR ? null : lines.length ? (
              <p className="mt-4 text-sm text-ink-secondary">
                {t("Lines in this script: {n}", { n: lines.length })}
              </p>
            ) : (
              <button
                type="button"
                className="mb-text-btn mt-2 text-sm"
                onClick={() => {
                  setOpen(null);
                  onChange({
                    ...cast,
                    characters: characters.filter((_, i) => i !== index),
                  });
                }}
              >
                {t("Remove {name}", { name })}
              </button>
            )}
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <section className="cast" aria-label={t("Characters")}>
      <h3>{t("Characters")}</h3>
      <ul>
        {characters.map((c, i) => row(i, c.name, c, c.about ?? ""))}
        {row(
          NARRATOR,
          t("Narrator"),
          narrator,
          t("Only speaks in scenes that need a storyteller.")
        )}
      </ul>
      {readOnly || characters.length >= MAX_CHARACTERS ? null : (
        <button type="button" className="mb-chapter-add" onClick={add}>
          <Plus size={14} weight="bold" aria-hidden="true" />
          {t("Add a character")}
        </button>
      )}
      {preview.error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {preview.error}
        </p>
      ) : null}
    </section>
  );
};

/** A name counts when it is finished, because it also changes in the script. */
const NameField: React.FC<{
  name: string;
  taken: string[];
  onSave: (name: string) => void;
}> = ({ name, taken, onSave }) => {
  const [draft, setDraft] = useState(name);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(name), [name]);
  useEffect(() => box.current?.select(), []);
  const clean = draft.trim();
  const problem = !clean
    ? t("A character needs a name.")
    : taken.some((one) => sameName(one, clean))
      ? t("Somebody else has this name.")
      : null;
  const save = () => {
    if (!problem && clean !== name) onSave(clean);
  };
  return (
    <div className="mb-field max-w-[280px]">
      <label className="mb-label" htmlFor="character-name">
        {t("Name")}
      </label>
      <input
        ref={box}
        id="character-name"
        className="mb-input"
        value={draft}
        maxLength={MAX_NAME}
        autoFocus
        aria-invalid={Boolean(problem)}
        aria-describedby={problem ? "character-name-problem" : undefined}
        onChange={(e) => setDraft(e.target.value.replace(/[:@#>\n]/g, ""))}
        onBlur={save}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      {problem ? (
        <p id="character-name-problem" role="alert" className="mt-1 text-sm text-err">
          {problem}
        </p>
      ) : null}
    </div>
  );
};
