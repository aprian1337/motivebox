import React from "react";
import { BUILT_IN_VOICES, DEFAULT_BUILT_IN_VOICE } from "../../lib/voices.js";
import type { useVoicePreview } from "../../lib/useVoicePreview.js";
import { t } from "../../lib/i18n.js";
import { VoiceTiles } from "./VoiceTiles.js";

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
      <VoiceTiles
        name="built-in-voice"
        value={chosen}
        preview={preview}
        onChange={onChange}
        onHear={onHear}
      />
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
