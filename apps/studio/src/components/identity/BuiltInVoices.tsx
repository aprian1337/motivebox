import React from "react";
import { CircleNotch, Play, Stop } from "@phosphor-icons/react";
import { BUILT_IN_VOICES, DEFAULT_BUILT_IN_VOICE } from "../../lib/voices.js";
import type { useVoicePreview } from "../../lib/useVoicePreview.js";
import { t } from "../../lib/i18n.js";

/** The voices on our own server, each to listen to before it is chosen. */
export const BuiltInVoices: React.FC<{
  value: string;
  onChange: (voice: string) => void;
  preview: ReturnType<typeof useVoicePreview>;
  onHear: (voice: string) => void;
}> = ({ value, onChange, preview, onHear }) => {
  const chosen = BUILT_IN_VOICES.some((v) => v.id === value) ? value : DEFAULT_BUILT_IN_VOICE;
  return (
    <fieldset className="mb-field">
      <legend className="mb-label">{t("Choose a voice")}</legend>
      <div className="mb-voices">
        {BUILT_IN_VOICES.map(({ id, name }) => {
          const state = preview.active?.name === id ? preview.active.state : null;
          return (
            <div key={id} className="mb-voice" data-chosen={id === chosen || undefined}>
              <button
                type="button"
                aria-label={state ? t("Stop {name}", { name }) : t("Listen to {name}", { name })}
                onClick={() => (state ? preview.stop() : onHear(id))}
              >
                {state === "loading" ? (
                  <CircleNotch
                    size={16}
                    weight="bold"
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : state === "playing" ? (
                  <Stop size={16} weight="fill" aria-hidden="true" />
                ) : (
                  <Play size={16} weight="fill" aria-hidden="true" />
                )}
              </button>
              <label>
                <input
                  type="radio"
                  name="built-in-voice"
                  className="sr-only"
                  checked={id === chosen}
                  onChange={() => onChange(id)}
                />
                {name}
              </label>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        {t(
          "Free, without a key. It reads 31 languages. The description for YouTube says that the voice is AI, and it may not be used for medical advice or to pretend to be a real person."
        )}{" "}
        <a
          href="https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-ink"
        >
          {t("License of Supertonic 3")}
        </a>
      </p>
    </fieldset>
  );
};
