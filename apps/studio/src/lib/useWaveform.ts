import { useEffect, useState } from "react";

const BARS_PER_SECOND = 14;

/** Loudness of a recording, 0 to 1, in even slices. Null until it is decoded, or if it cannot be. */
export function useWaveform(id: string | undefined, url: string | undefined): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    setPeaks(null);
    if (!id || !url) return;
    let active = true;
    void (async () => {
      try {
        const encoded = await (await fetch(url)).arrayBuffer();
        // 22 kHz is plenty for a picture and keeps the decoded copy small.
        const audio = await new OfflineAudioContext(1, 1, 22_050).decodeAudioData(encoded);
        const samples = audio.getChannelData(0);
        const count = Math.max(1, Math.round(audio.duration * BARS_PER_SECOND));
        const size = Math.floor(samples.length / count);
        const next = Array.from({ length: count }, (_, bar) => {
          let peak = 0;
          for (let i = bar * size; i < (bar + 1) * size; i += 8) {
            peak = Math.max(peak, Math.abs(samples[i]));
          }
          return peak;
        });
        const loudest = Math.max(0.01, ...next);
        if (active) setPeaks(next.map((peak) => peak / loudest));
      } catch {
        // The words still show where the voice is.
      }
    })();
    return () => {
      active = false;
    };
    // Signed URLs are renewed on every refresh; the recording behind an id never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return peaks;
}
