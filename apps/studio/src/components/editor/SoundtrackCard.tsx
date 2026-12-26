import React from "react";
import { MagicWand } from "@phosphor-icons/react";
import type { SceneSpec } from "@motivebox/contracts";
import type { Price } from "../../lib/api.js";
import { t } from "../../lib/i18n.js";
import { Cost } from "../billing/Cost.js";

/** Has the AI choose every sound of the episode in one go, as a sound designer would. */
export const SoundtrackCard: React.FC<{
  scenes: SceneSpec[];
  price?: Price;
  /** How far it is, in percent, or null when nothing is being chosen. */
  progress: number | null;
  disabled: boolean;
  problem: string | null;
  onMake: () => void;
}> = ({ scenes, price, progress, disabled, problem, onMake }) => {
  const sounds = scenes.flatMap((scene) => scene.sounds ?? []);
  const kinds = new Set(sounds.map(({ sound }) => sound)).size;
  return (
    <section className="mt-8 border-t border-line pt-6" aria-labelledby="soundtrack">
      <h3 id="soundtrack" className="text-[17px] font-bold">
        {t("Sound effects")}
      </h3>
      <p className="mt-1 text-[15px] leading-relaxed text-ink-secondary">
        {sounds.length > 0
          ? t("{count} sounds in this episode, {kinds} different ones.", {
              count: sounds.length,
              kinds,
            })
          : t("No scene has a sound of its own yet.")}{" "}
        {t(
          "The AI goes through the whole episode, picks from over a thousand sounds or makes its own, and keeps them below the voice. It replaces the sounds you have now."
        )}
      </p>
      {progress === null ? (
        <button type="button" className="mb-btn mt-4 w-full" disabled={disabled} onClick={onMake}>
          <MagicWand size={16} aria-hidden="true" />
          {t("Let the AI choose the sounds")}
          <Cost price={price ?? null} />
        </button>
      ) : (
        <progress
          className="mb-progress mt-4"
          max={100}
          value={progress}
          aria-label={t("Choosing the sounds")}
        />
      )}
      {problem && progress === null ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {problem}
        </p>
      ) : null}
    </section>
  );
};
