import React from "react";
import { CircleNotch, Play, Stop } from "@phosphor-icons/react";
import { BUILT_IN_VOICES } from "../../lib/voices.js";
import type { useVoicePreview } from "../../lib/useVoicePreview.js";
import { t } from "../../lib/i18n.js";

/** The ten voices on our own server to pick one from. */
export const VoiceTiles: React.FC<{
  /** Of the radio buttons, one for each group on a page. */
  name: string;
  value: string;
  preview: ReturnType<typeof useVoicePreview>;
  onChange: (voice: string) => void;
  onHear: (voice: string) => void;
}> = ({ name: group, value, preview, onChange, onHear }) => (
  <div className="mb-voices">
    {BUILT_IN_VOICES.map(({ id, name }) => {
      const state = preview.active?.name === id ? preview.active.state : null;
      return (
        <div key={id} className="mb-voice" data-chosen={id === value || undefined}>
          <button
            type="button"
            aria-label={state ? t("Stop {name}", { name }) : t("Listen to {name}", { name })}
            onClick={() => (state ? preview.stop() : onHear(id))}
          >
            {state === "loading" ? (
              <CircleNotch size={16} weight="bold" className="animate-spin" aria-hidden="true" />
            ) : state === "playing" ? (
              <Stop size={16} weight="fill" aria-hidden="true" />
            ) : (
              <Play size={16} weight="fill" aria-hidden="true" />
            )}
          </button>
          <label>
            <input
              type="radio"
              name={group}
              className="sr-only"
              checked={id === value}
              onChange={() => onChange(id)}
            />
            {name}
          </label>
        </div>
      );
    })}
  </div>
);
