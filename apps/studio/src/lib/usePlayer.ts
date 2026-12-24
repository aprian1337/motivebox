import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { PlayerRef } from "@remotion/player";

/**
 * The frame on screen. Only small components should read it: it changes on every frame, and the
 * rest of the editor must not render that often.
 */
export function usePlayerFrame(player: PlayerRef | null, initialFrame = 0): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!player) return () => undefined;
      player.addEventListener("frameupdate", onChange);
      player.addEventListener("seeked", onChange);
      return () => {
        player.removeEventListener("frameupdate", onChange);
        player.removeEventListener("seeked", onChange);
      };
    },
    [player]
  );
  return useSyncExternalStore(subscribe, () => player?.getCurrentFrame() ?? initialFrame);
}

export function usePlaying(player: PlayerRef | null): boolean {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!player) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    return () => {
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
    };
  }, [player]);
  return playing;
}
