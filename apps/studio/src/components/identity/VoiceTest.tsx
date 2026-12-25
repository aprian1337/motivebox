import React from "react";
import { SpeakerHigh, Stop } from "@phosphor-icons/react";
import type { useVoicePreview } from "../../lib/useVoicePreview.js";
import { t } from "../../lib/i18n.js";

/** The name of the line in the preview, so it is not taken for one of the voices. */
export const TEST = "test";

/** Speaks a line with the voice as it is typed, before anything is saved. */
export const VoiceTest: React.FC<{
  text: string;
  onText: (text: string) => void;
  paid: boolean;
  preview: ReturnType<typeof useVoicePreview>;
  onHear: () => void;
}> = ({ text, onText, paid, preview, onHear }) => {
  const state = preview.active?.name === TEST ? preview.active.state : null;
  return (
    <div className="mb-field">
      <label className="mb-label" htmlFor="voice-test">
        {t("Hear it say")}
        {paid ? <span>{t("A new line or voice takes 2 to 4 credits")}</span> : null}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="voice-test"
          className="mb-input"
          maxLength={200}
          value={text}
          onChange={(e) => onText(e.target.value)}
        />
        <button
          type="button"
          className="mb-btn"
          disabled={state === "loading" || !text.trim()}
          onClick={() => (state === "playing" ? preview.stop() : onHear())}
        >
          {state === "playing" ? (
            <Stop size={16} weight="fill" aria-hidden="true" />
          ) : (
            <SpeakerHigh size={16} weight="fill" aria-hidden="true" />
          )}
          {state === "loading" ? t("Speaking...") : state === "playing" ? t("Stop") : t("Listen")}
        </button>
      </div>
      {preview.error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {preview.error}
        </p>
      ) : null}
    </div>
  );
};
