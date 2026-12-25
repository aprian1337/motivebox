import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "./i18n.js";

const RATE = 44_100;
/** Longer than anybody should talk over one scene. */
const MAX_SECONDS = 120;

/** Sound as a WAV file, which every server and browser can read. */
function toWav(samples: Float32Array): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, word: string) =>
    [...word].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}

/** Browsers record in formats of their own, so the sound is unpacked and written again. */
async function unpack(recording: Blob): Promise<Blob> {
  const context = new OfflineAudioContext(1, 1, RATE);
  const sound = await context.decodeAudioData(await recording.arrayBuffer());
  const mixed = new Float32Array(sound.length);
  for (let c = 0; c < sound.numberOfChannels; c += 1) {
    sound.getChannelData(c).forEach((v, i) => {
      mixed[i] += v / sound.numberOfChannels;
    });
  }
  return toWav(mixed);
}

export interface Take {
  file: Blob;
  url: string;
}

/** One recording from the microphone, to listen to before it is used. */
export function useMicrophone() {
  const recorder = useRef<MediaRecorder | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const release = useCallback(() => {
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
    recorder.current = null;
  }, []);

  const recording = seconds !== null;
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => setSeconds((s) => (s === null ? s : s + 1)), 1000);
    return () => window.clearInterval(timer);
  }, [recording]);
  useEffect(() => {
    if (seconds !== null && seconds >= MAX_SECONDS) stop();
  }, [seconds, stop]);
  useEffect(() => release, [release]);
  useEffect(() => () => void (take && URL.revokeObjectURL(take.url)), [take]);

  const start = async () => {
    setError(null);
    setTake(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const next = new MediaRecorder(stream);
      recorder.current = next;
      next.ondataavailable = (e) => chunks.push(e.data);
      next.onstop = () => {
        // Left the scene while recording.
        if (recorder.current !== next) return;
        release();
        setSeconds(null);
        unpack(new Blob(chunks, { type: next.mimeType })).then(
          (file) => setTake({ file, url: URL.createObjectURL(file) }),
          () => setError(t("Nothing was recorded. Try again."))
        );
      };
      next.start();
      setSeconds(0);
    } catch {
      release();
      setError(t("The browser did not let Motivebox use the microphone."));
    }
  };

  return { start, stop, seconds, take, forget: () => setTake(null), error };
}
