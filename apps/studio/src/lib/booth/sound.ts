/** Works on recordings in the browser: hears whether they are any good, cuts and joins them. */

export const RATE = 44_100;
const FRAME = 882;
/** Speech in every take is brought to this level, so that takes from two days fit together. */
const SPEECH_LEVEL = 0.1;
const HIGHEST_PEAK = 0.89;
const MOST_GAIN = 8;
const FADE = 350;
const BARS_PER_SECOND = 12;

export type Verdict = "good" | "quiet" | "clipped" | "noisy";

export interface Measured {
  /** Where the speech is, in seconds, with a little air around it. */
  from: number;
  to: number;
  /** How long somebody really speaks in it. */
  spokenSec: number;
  gain: number;
  verdict: Verdict;
  /** Loudness from 0 to 1 in even slices of the speech, for a picture. */
  bars: number[];
}

/** Browsers record in formats of their own. This is the sound in them, in one channel. */
export async function unpack(recording: Blob): Promise<Float32Array<ArrayBuffer>> {
  const context = new OfflineAudioContext(1, 1, RATE);
  const sound = await context.decodeAudioData(await recording.arrayBuffer());
  const mixed = sound.getChannelData(0);
  for (let c = 1; c < sound.numberOfChannels; c += 1) {
    const channel = sound.getChannelData(c);
    for (let i = 0; i < mixed.length; i += 1) mixed[i] += channel[i];
  }
  if (sound.numberOfChannels > 1) {
    for (let i = 0; i < mixed.length; i += 1) mixed[i] /= sound.numberOfChannels;
  }
  return mixed;
}

export function loudness(samples: Float32Array, from = 0, to = samples.length): number {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** Null when nobody speaks in it. */
export function measure(samples: Float32Array): Measured | null {
  const frames = Array.from({ length: Math.floor(samples.length / FRAME) }, (_, i) =>
    loudness(samples, i * FRAME, (i + 1) * FRAME)
  );
  const sorted = [...frames].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))] ?? 0;
  const noise = at(0.05);
  const loud = at(0.95);
  if (loud < 0.003 || loud < noise * 2) return null;
  const threshold = Math.max(Math.min(noise * 3, loud * 0.3), loud * 0.06);
  // One loud frame alone is a key or a chair.
  const speaks = frames.map(
    (v, i) => v > threshold && (frames[i - 1] ?? 0) > threshold && (frames[i + 1] ?? 0) > threshold
  );
  const first = speaks.indexOf(true);
  const last = speaks.lastIndexOf(true);
  if (first < 0) return null;

  const length = samples.length / RATE;
  const from = Math.max(0, (first * FRAME) / RATE - 0.14);
  const to = Math.min(length, ((last + 1) * FRAME) / RATE + 0.24);
  const spoken = frames.filter((_, i) => speaks[i]);
  const speech = Math.sqrt(spoken.reduce((sum, v) => sum + v * v, 0) / spoken.length);
  let peak = 0;
  let clipped = 0;
  for (let i = Math.floor(from * RATE); i < to * RATE; i += 1) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
    if (v > 0.985) clipped += 1;
  }
  const count = Math.max(1, Math.round((to - from) * BARS_PER_SECOND));
  const size = ((to - from) * RATE) / count;
  const bars = Array.from({ length: count }, (_, bar) => {
    const start = Math.floor(from * RATE + bar * size);
    return loudness(samples, start, Math.min(samples.length, Math.floor(start + size)));
  });
  const loudest = Math.max(...bars);
  return {
    from,
    to,
    spokenSec: (spoken.length * FRAME) / RATE,
    gain: Math.min(SPEECH_LEVEL / speech, HIGHEST_PEAK / peak, MOST_GAIN),
    verdict:
      clipped > 40
        ? "clipped"
        : speech < 0.012
          ? "quiet"
          : noise > speech * 0.12
            ? "noisy"
            : "good",
    bars: bars.map((v) => Math.round((v / loudest) * 100) / 100),
  };
}

/** Only the speech, at the level of all the others. */
export function trimmed(
  samples: Float32Array,
  { from, to, gain }: Pick<Measured, "from" | "to" | "gain">
): Float32Array<ArrayBuffer> {
  const cut = samples.slice(Math.floor(from * RATE), Math.floor(to * RATE));
  for (let i = 0; i < cut.length; i += 1) {
    const edge = Math.min(1, i / FADE, (cut.length - 1 - i) / FADE);
    cut[i] *= gain * edge;
  }
  return cut as Float32Array<ArrayBuffer>;
}

export interface Piece extends Pick<Measured, "from" | "to" | "gain"> {
  recording: Blob;
  pauseSec: number;
}

/**
 * One MP3 with all takes in a row. They are opened one at a time, because a phone has no room for
 * ten minutes of open sound.
 */
export async function joinTakes(pieces: Piece[], onProgress: (share: number) => void) {
  const { createMp3Encoder } = await import("wasm-media-encoders");
  const encoder = await createMp3Encoder();
  encoder.configure({ sampleRate: RATE, channels: 1, bitrate: 128 });
  const file: Uint8Array<ArrayBuffer>[] = [];
  const write = async (samples: Float32Array) => {
    const step = RATE * 4;
    for (let i = 0; i < samples.length; i += step) {
      // The encoder keeps what it returns, so this is a copy.
      file.push(new Uint8Array(encoder.encode([samples.subarray(i, i + step)])));
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  for (const [i, piece] of pieces.entries()) {
    if (piece.pauseSec > 0) await write(new Float32Array(Math.round(piece.pauseSec * RATE)));
    await write(trimmed(await unpack(piece.recording), piece));
    onProgress((i + 1) / pieces.length);
  }
  file.push(new Uint8Array(encoder.finalize()));
  return new Blob(file, { type: "audio/mpeg" });
}
