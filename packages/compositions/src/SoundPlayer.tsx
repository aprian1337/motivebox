import React, { useEffect, useMemo, useState } from "react";
import { Audio, useVideoConfig } from "remotion";
import { makeSound, SOUND_LOUDNESS_DB, VOICE_LOUDNESS_DB, wavOf } from "./madeSound.js";
import type { SoundCue } from "./sounds.js";

/** Where a browser finds a sound: a file, or one that is computed here. */
export function useSoundUrl({ file, layers }: SoundCue, soundsUrl: string): string | null {
  const key = JSON.stringify(layers);
  const [made, setMade] = useState<string | null>(null);
  useEffect(() => {
    if (file) return;
    const wav = wavOf(makeSound(JSON.parse(key)));
    const url = URL.createObjectURL(new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }));
    setMade(url);
    return () => URL.revokeObjectURL(url);
  }, [file, key]);
  return file ? `${soundsUrl}/${file}` : made;
}

/** A browser keeps the pitch when it plays faster. A sound should get higher, as when it is exported. */
export const letPitchMove = (audio: HTMLAudioElement | null) => {
  if (audio) audio.preservesPitch = false;
};

/** One sound of an episode in the preview. */
export const SoundPlayer: React.FC<{ cue: SoundCue; soundsUrl: string }> = ({ cue, soundsUrl }) => {
  const { fps } = useVideoConfig();
  const url = useSoundUrl(cue, soundsUrl);
  const { level_db, length_ms, fade_ms, speed } = cue;
  const volume = useMemo(() => {
    const level = 10 ** ((level_db + VOICE_LOUDNESS_DB - SOUND_LOUDNESS_DB) / 20);
    if (!fade_ms) return level;
    return (frame: number) =>
      level * Math.max(0, Math.min(1, (length_ms - (frame / fps) * 1000) / fade_ms));
  }, [level_db, length_ms, fade_ms, fps]);
  if (!url) return null;
  return <Audio ref={letPitchMove} src={url} volume={volume} playbackRate={speed} />;
};
