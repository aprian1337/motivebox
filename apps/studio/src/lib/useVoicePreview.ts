import { useCallback, useEffect, useRef, useState } from "react";
import { studioApi } from "./api.js";

export type VoiceLine = Parameters<typeof studioApi.previewVoice>[1];

const KEPT = 12;

/** Speaks lines one at a time. The same line in the same voice is made once. */
export function useVoicePreview(projectId: string, onMade?: () => void) {
  /** Which line is on: a name the caller gave it. */
  const [active, setActive] = useState<{ name: string; state: "loading" | "playing" } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const made = useRef(new Map<string, string>());
  const turn = useRef(0);

  const stop = useCallback(() => {
    turn.current += 1;
    audio.current?.pause();
    audio.current = null;
    setActive(null);
  }, []);

  useEffect(() => {
    const files = made.current;
    return () => {
      turn.current += 1;
      audio.current?.pause();
      files.forEach((url) => URL.revokeObjectURL(url));
      files.clear();
    };
  }, []);

  const play = async (name: string, line: VoiceLine) => {
    stop();
    const mine = turn.current;
    setError(null);
    setActive({ name, state: "loading" });
    try {
      const key = JSON.stringify(line);
      let url = made.current.get(key);
      if (!url) {
        url = URL.createObjectURL(await studioApi.previewVoice(projectId, line));
        if (made.current.size >= KEPT) {
          const [oldest, file] = [...made.current][0];
          URL.revokeObjectURL(file);
          made.current.delete(oldest);
        }
        made.current.set(key, url);
        onMade?.();
      }
      if (turn.current !== mine) return;
      const player = new Audio(url);
      audio.current = player;
      player.onended = () => {
        if (turn.current === mine) setActive(null);
      };
      await player.play();
      if (turn.current === mine) setActive({ name, state: "playing" });
    } catch (err) {
      if (turn.current !== mine) return;
      setError(err instanceof Error ? err.message : String(err));
      setActive(null);
    }
  };

  return { active, error, play, stop };
}
