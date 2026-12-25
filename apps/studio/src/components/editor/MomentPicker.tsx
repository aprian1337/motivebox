import React, { useId } from "react";
import { Lightning, Prohibit, Snowflake, SunDim } from "@phosphor-icons/react";
import { wordsOfScene, type MomentEffect } from "@motivebox/compositions";
import type { SceneSpec, WordCue } from "@motivebox/contracts";
import { t } from "../../lib/i18n.js";

const EFFECTS = [
  { effect: null, label: t("Nothing"), icon: Prohibit, hint: t("The picture just goes on.") },
  {
    effect: "punch",
    label: t("Jump closer"),
    icon: Lightning,
    hint: t("For a surprise. The picture jumps closer on the word."),
  },
  {
    effect: "freeze",
    label: t("Freeze"),
    icon: Snowflake,
    hint: t("For what stops or ends. The picture stands still and loses its color."),
  },
  {
    effect: "drain",
    label: t("Lose color"),
    icon: SunDim,
    hint: t("For a loss or a doubt. The color fades while the picture goes on."),
  },
] as const satisfies ReadonlyArray<{
  effect: MomentEffect | null;
  label: string;
  icon: React.ElementType;
  hint: string;
}>;

/** Long enough before the word to see the change. */
const RUN_UP_MS = 900;

/** Picks what the picture does, and on which spoken word. */
export const MomentPicker: React.FC<{
  scene: SceneSpec;
  words: readonly WordCue[];
  readOnly: boolean;
  onChange: (patch: Partial<SceneSpec>) => void;
  /** Goes to a moment of the episode and plays from there. */
  onTry: (ms: number) => void;
}> = ({ scene, words, readOnly, onChange, onTry }) => {
  const id = useId();
  const said = wordsOfScene(scene, words);
  if (said.length === 0) return null;
  const { moment } = scene;
  const chosen = moment ? Math.min(moment.word, said.length - 1) : -1;
  const current = EFFECTS.find(({ effect }) => effect === (moment?.effect ?? null)) ?? EFFECTS[0];

  const set = (effect: MomentEffect | null, word: number) => {
    onChange({ moment: effect ? { ...moment, word, effect } : undefined });
    if (effect) onTry(Math.max(scene.start_ms, said[word].start_ms - RUN_UP_MS));
  };
  // Sentences put their point at the end, and the change has to be seen before the cut.
  const usual = () => {
    const last = scene.start_ms + scene.duration_ms - 700;
    return Math.max(0, said.filter((cue) => cue.start_ms <= last).length - 1);
  };

  return (
    <div className="mb-field" role="group" aria-labelledby={id}>
      <p className="mb-label" id={id}>
        {t("What the picture does on a word")}
      </p>
      <div className="mb-moments">
        {EFFECTS.map(({ effect, label, icon: Icon }) => (
          <button
            key={label}
            type="button"
            disabled={readOnly}
            aria-pressed={current.effect === effect}
            onClick={() => set(effect, chosen >= 0 ? chosen : usual())}
          >
            <Icon size={20} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{current.hint}</p>
      {moment ? (
        <div className="mb-moment-words" role="group" aria-label={t("On which word")}>
          {said.map((cue, i) => (
            <button
              key={`${cue.start_ms}-${i}`}
              type="button"
              disabled={readOnly}
              aria-pressed={i === chosen}
              onClick={() => set(moment.effect, i)}
            >
              {cue.word}
            </button>
          ))}
        </div>
      ) : null}
      {moment && moment.effect !== "drain" ? (
        <label className="mb-check mt-2">
          <input
            type="checkbox"
            checked={!moment.quiet}
            disabled={readOnly}
            onChange={(e) =>
              onChange({ moment: { ...moment, quiet: e.target.checked ? undefined : true } })
            }
          />
          {t("With a deep hit")}
        </label>
      ) : null}
    </div>
  );
};
