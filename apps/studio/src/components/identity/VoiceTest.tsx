import React, { useEffect, useRef, useState } from "react";
import { SpeakerHigh, Stop } from "@phosphor-icons/react";
import { studioApi } from "../../lib/api.js";
import { t } from "../../lib/i18n.js";

const LINES: Record<string, string> = {
  id: "Halo! Hari ini kita bahas kenapa otot justru paling sakit di hari kedua.",
  en: t("Hello! Today we look at why muscles hurt most on the second day."),
};

/** Speaks a line with the voice as it is typed, before anything is saved. */
export const VoiceTest: React.FC<{
  projectId: string;
  language: string;
  paid: boolean;
  onSpent: () => void;
  voice: Omit<Parameters<typeof studioApi.previewVoice>[1], "text">;
}> = ({ projectId, language, voice, paid, onSpent }) => {
  const [text, setText] = useState(LINES[language] ?? LINES.en);
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  /** The same line in the same voice is not bought twice. */
  const heard = useRef<{ key: string; url: string } | null>(null);

  useEffect(
    () => () => {
      audio.current?.pause();
      if (heard.current) URL.revokeObjectURL(heard.current.url);
    },
    []
  );

  const listen = async () => {
    if (state === "playing") {
      audio.current?.pause();
      return;
    }
    setState("loading");
    setError(null);
    try {
      const body = { ...voice, text: text.trim() };
      const key = JSON.stringify(body);
      if (heard.current?.key !== key) {
        const url = URL.createObjectURL(await studioApi.previewVoice(projectId, body));
        if (heard.current) URL.revokeObjectURL(heard.current.url);
        heard.current = { key, url };
        onSpent();
      }
      const player = new Audio(heard.current.url);
      audio.current = player;
      player.onpause = () => setState("idle");
      await player.play();
      setState("playing");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState("idle");
    }
  };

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
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="button"
          className="mb-btn"
          disabled={state === "loading" || !text.trim()}
          onClick={() => void listen()}
        >
          {state === "playing" ? (
            <Stop size={16} weight="fill" aria-hidden="true" />
          ) : (
            <SpeakerHigh size={16} weight="fill" aria-hidden="true" />
          )}
          {state === "loading" ? t("Speaking...") : state === "playing" ? t("Stop") : t("Listen")}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
    </div>
  );
};
