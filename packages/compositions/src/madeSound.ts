import type { SoundLayer } from "@motivebox/contracts";

const RATE = 44100;
const TAU = Math.PI * 2;

/** What every sound measures, so that a level means the same for all of them. */
export const SOUND_LOUDNESS_DB = -20;
/** What a voice usually measures. An export measures the one it has. */
export const VOICE_LOUDNESS_DB = -25;
/** The ear judges a short sound by about its loudest fifth of a second. */
const HEARD_SEC = 0.2;

type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number];
/** K-weighting of ITU-R BS.1770, for 48 kHz. Close enough at 44.1 kHz. */
const EAR: Biquad[] = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  [1, -2, 1, -1.99004745483398, 0.99007225036621],
];

/** How loud a sound is to an ear, in dB, at its loudest. */
export function loudnessOf(samples: Float32Array, rate = RATE): number {
  let heard = samples;
  for (const [b0, b1, b2, a1, a2] of EAR) {
    const out = new Float32Array(heard.length);
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let i = 0; i < heard.length; i += 1) {
      const x = heard[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      out[i] = y;
    }
    heard = out;
  }
  const span = Math.round(HEARD_SEC * rate);
  let [sum, max] = [0, 0];
  for (let i = 0; i < heard.length; i += 1) {
    sum += heard[i] ** 2 - (i >= span ? heard[i - span] ** 2 : 0);
    max = Math.max(max, sum);
  }
  return max > 0 ? 10 * Math.log10(max / span) - 0.691 : -Infinity;
}

const WAVES: Record<Exclude<SoundLayer["wave"], "noise">, (turn: number) => number> = {
  sine: (turn) => Math.sin(turn * TAU),
  triangle: (turn) => 1 - 4 * Math.abs(turn - 0.5),
  square: (turn) => (turn < 0.5 ? 0.6 : -0.6),
  saw: (turn) => (2 * turn - 1) * 0.7,
};

/** Computes a sound that AI described, always the same way: it is heard twice, here and exported. */
export function makeSound(layers: readonly SoundLayer[]): Float32Array {
  const end = Math.max(0, ...layers.map((l) => (l.at_ms ?? 0) + l.length_ms));
  const out = new Float32Array(Math.ceil((end / 1000) * RATE) + 1);
  layers.forEach((layer, which) => {
    const start = Math.round(((layer.at_ms ?? 0) / 1000) * RATE);
    const length = Math.max(1, Math.round((layer.length_ms / 1000) * RATE));
    const attack = Math.max(0.002, (layer.attack_ms ?? 0) / 1000) * RATE;
    const level = (layer.level_pct ?? 100) / 100;
    let seed = (which + 1) * 7919;
    let [turn, low, mid] = [0, 0, 0];
    for (let i = 0; i < length; i += 1) {
      const k = i / length;
      const hz = layer.from_hz * (layer.to_hz / layer.from_hz) ** k;
      let value: number;
      if (layer.wave === "noise") {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const f = 2 * Math.sin((Math.PI * Math.min(9000, hz)) / RATE);
        const high = seed / 2 ** 31 - 1 - low - 0.6 * mid;
        mid += f * high;
        low += f * mid;
        value = mid;
      } else {
        turn = (turn + hz / RATE) % 1;
        value = WAVES[layer.wave](turn);
      }
      // It comes in over the attack and dies away until its end.
      const shape = Math.min(1, i / attack) * (1 - k) ** 2;
      out[start + i] += value * shape * level;
    }
  });
  const peak = out.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  if (peak === 0) return out;
  const gain = Math.min(10 ** ((SOUND_LOUDNESS_DB - loudnessOf(out)) / 20), 0.9 / peak);
  return out.map((v) => v * gain);
}

/** A sound as a WAV file. */
export function wavOf(samples: Float32Array): Uint8Array {
  const file = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at: number, text: string) =>
    [...text].forEach((c, i) => file.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  file.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  file.setUint32(16, 16, true);
  file.setUint16(20, 1, true);
  file.setUint16(22, 1, true);
  file.setUint32(24, RATE, true);
  file.setUint32(28, RATE * 2, true);
  file.setUint16(32, 2, true);
  file.setUint16(34, 16, true);
  word(36, "data");
  file.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => file.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Uint8Array(file.buffer);
}
