import React, { useRef, useState } from "react";
import { formatCredits } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { t, tx } from "../lib/i18n.js";

/** Takes the creator's own voice from a file. */
export const RecordingUpload: React.FC<{ studio: Studio; busy: boolean }> = ({ studio, busy }) => {
  const input = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const listening = studio.activeJobs.some((job) => job.stage === "transcribe");
  const perMinute = studio.prices?.recording_minute.credits;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav"
        aria-label={t("Your recording")}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setSending(true);
          void studio.uploadNarration(file).finally(() => setSending(false));
        }}
      />
      <button
        type="button"
        className="mb-btn mb-btn-lg"
        disabled={studio.readOnly || busy || sending || listening}
        onClick={() => input.current?.click()}
      >
        {sending ? t("Uploading...") : listening ? t("Listening to it...") : t("Upload your voice")}
      </button>
      <span className="text-sm text-ink-secondary">
        {tx("MP3, M4A or WAV up to 10 minutes{v}", {
          v: perMinute ? t(", {perMinute} a minute", { perMinute: formatCredits(perMinute) }) : "",
        })}
      </span>
    </>
  );
};
