import React, { useRef, useState } from "react";
import { formatCredits } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";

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
        aria-label="Your recording"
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
        {sending ? "Uploading..." : listening ? "Listening to it..." : "Upload your voice"}
      </button>
      <span className="text-sm text-ink-secondary">
        MP3, M4A or WAV up to 10 minutes
        {perMinute ? `, ${formatCredits(perMinute)} a minute` : ""}
      </span>
    </>
  );
};
