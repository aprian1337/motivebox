import { useEffect, useRef, useState } from "react";
import { letPitchMove, makeSound, soundCue, wavOf } from "@motivebox/compositions";
import type { SceneSound } from "@motivebox/contracts";
import { SOUNDS_URL } from "./audioCatalog.js";

/** Plays one sound at a time, the way it is heard in the episode. */
export function useHearing() {
  const playing = useRef<HTMLAudioElement | null>(null);
  const [heard, setHeard] = useState<string | null>(null);

  const stop = () => {
    playing.current?.pause();
    playing.current = null;
    setHeard(null);
  };
  useEffect(() => () => playing.current?.pause(), []);

  /** `key` says which of the buttons on screen it belongs to. */
  const hear = (sound: SceneSound, key: string = sound.sound) => {
    stop();
    const cue = soundCue(sound);
    if (!cue) return;
    const made = cue.file
      ? null
      : URL.createObjectURL(new Blob([wavOf(makeSound(cue.layers)).buffer as ArrayBuffer]));
    const audio = new Audio(made ?? `${SOUNDS_URL}/${cue.file}`);
    letPitchMove(audio);
    audio.playbackRate = cue.speed;
    audio.volume = 10 ** (cue.level_db / 20);
    audio.ontimeupdate = () => {
      if ((audio.currentTime / cue.speed) * 1000 >= cue.length_ms) audio.pause();
    };
    audio.onpause = () => {
      if (made) URL.revokeObjectURL(made);
      if (playing.current === audio) stop();
    };
    playing.current = audio;
    setHeard(key);
    void audio.play().catch(() => {
      if (playing.current === audio) stop();
    });
  };
  return { heard, hear, stop };
}
