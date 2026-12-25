#!/usr/bin/env node
// Computes most of the sound effects in `assets/audio/sfx/`: no samples, so no license to track. Then
// gives every sound there the same loudness and copies them to the Studio. Needs ffmpeg.
//
//   node scripts/dev/make-sounds.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

const RATE = 44100;
const TAU = Math.PI * 2;
const ROOT = path.join(import.meta.dirname, "../..");
const SOUNDS_DIR = path.join(ROOT, "assets/audio/sfx");
const STUDIO_DIR = path.join(ROOT, "apps/studio/public/audio/sfx");
/** Of the loudest tenth of a second, in dB below full scale. */
const LOUDNESS = -15;

function random(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/** A sound of `seconds`, from what `play` adds to it. */
function sound(seconds, play) {
  const out = new Float32Array(Math.round(seconds * RATE));
  /** Adds `voice(t, i)`, where `t` counts from `at`. */
  const add = (at, length, voice) => {
    const from = Math.round(at * RATE);
    for (let i = 0; i < length * RATE && from + i < out.length; i += 1) out[from + i] += voice(i / RATE, i);
  };
  play(add);
  return out;
}

/** Noise between two frequencies, which may move with time. */
function band(seed, center, width) {
  const next = random(seed);
  let [low, mid] = [0, 0];
  return (t) => {
    const f = 2 * Math.sin((Math.PI * Math.min(9000, center(t))) / RATE);
    const high = next() - low - width * mid;
    mid += f * high;
    low += f * mid;
    return mid;
  };
}

/** A sine that glides, without clicks. */
function glide(hertz) {
  let phase = 0;
  return (t) => Math.sin((phase += (TAU * hertz(t)) / RATE));
}

const decay = (t, speed) => Math.exp(-t * speed) * Math.min(1, t * 900);
const bell = (add, at, note, level, speed) => {
  for (const [ratio, part] of [[1, 1], [2, 0.45], [3.01, 0.22], [4.2, 0.12]]) {
    add(at, 2, (t) => level * part * Math.sin(TAU * note * ratio * t) * decay(t, speed * Math.sqrt(ratio)));
  }
};

const whoosh = (seed, seconds, from, to) =>
  sound(seconds, (add) => {
    const air = band(seed, (t) => from * (to / from) ** (t / seconds), 0.5);
    add(0, seconds, (t) => air(t) * Math.sin((Math.PI * t) / seconds) ** 2);
  });

const SOUNDS = {
  "soft-whoosh": whoosh(51, 0.5, 2600, 500),
  "lift-whoosh": whoosh(52, 0.5, 450, 3200),
  // A deep hit for the moment something is revealed.
  impact: sound(1.8, (add) => {
    const drop = glide((t) => 38 + 95 * Math.exp(-t * 14));
    const air = band(3, () => 420, 0.9);
    add(0, 1.8, (t) => 0.9 * Math.tanh(1.8 * drop(t)) * decay(t, 3.2));
    add(0, 0.5, (t) => 0.5 * air(t) * decay(t, 13));
  }),
  // Builds up for two seconds and stops where the next thing starts.
  riser: sound(2, (add) => {
    const air = band(5, (t) => 300 * 2 ** (t * 2.1), 0.35);
    const tone = glide((t) => 110 * 2 ** (t * 0.9));
    add(0, 2, (t) => (0.5 * air(t) + 0.16 * tone(t)) * (t / 2) ** 2.2 * Math.min(1, (2 - t) * 60));
  }),
  bell: sound(1.8, (add) => bell(add, 0, 1046.5, 0.5, 3)),
  sparkle: sound(1.3, (add) => {
    [1568, 2093, 2637, 3136, 4186].forEach((note, i) => bell(add, i * 0.065, note, 0.22, 6));
  }),
  shutter: sound(0.28, (add) => {
    for (const [at, level, seed] of [[0, 0.9, 7], [0.085, 0.65, 8]]) {
      const click = band(seed, () => 3200, 0.5);
      const body = band(seed + 9, () => 850, 0.6);
      add(at, 0.12, (t) => level * (0.6 * click(t) * decay(t, 90) + 0.5 * body(t) * decay(t, 55)));
    }
  }),
  typing: sound(1.5, (add) => {
    const next = random(11);
    for (let at = 0.01, i = 0; at < 1.4; at += 0.095 + 0.045 * next(), i += 1) {
      const key = band(20 + i, () => 2100 + 500 * next(), 0.6);
      const level = 0.6 + 0.2 * next();
      add(at, 0.07, (t) => level * (key(t) * decay(t, 85) + 0.35 * Math.sin(TAU * 190 * t) * decay(t, 70)));
    }
  }),
  "page-turn": sound(0.6, (add) => {
    const paper = band(31, (t) => 1500 + 3800 * Math.sin((Math.PI * t) / 0.6), 0.8);
    const grain = random(32);
    let rough = 0;
    add(0, 0.6, (t) => {
      rough += 0.02 * (Math.abs(grain()) - rough);
      return 1.1 * paper(t) * Math.sin((Math.PI * t) / 0.6) ** 1.6 * (0.35 + rough);
    });
  }),
  heartbeat: sound(1.7, (add) => {
    for (const [at, level] of [[0, 0.95], [0.24, 0.65], [0.86, 0.95], [1.1, 0.65]]) {
      const beat = glide((t) => 46 + 38 * Math.exp(-t * 30));
      add(at, 0.35, (t) => level * Math.tanh(1.6 * beat(t)) * decay(t, 15));
    }
  }),
  glitch: sound(0.5, (add) => {
    const next = random(41);
    for (let at = 0; at < 0.46; at += 0.032) {
      const hertz = 180 * 2 ** Math.round(2 + 2.4 * next());
      if (next() < -0.35) continue;
      add(at, 0.026, (t) => 0.32 * Math.sign(Math.sin(TAU * hertz * t)) * Math.min(1, t * 900, (0.026 - t) * 900));
    }
  }),
};

function read(name) {
  const args = ["-loglevel", "error", "-i", path.join(SOUNDS_DIR, `${name}.wav`), "-f", "f32le", "-ar", String(RATE), "-ac", "1", "pipe:1"];
  const bytes = execFileSync("ffmpeg", args, { maxBuffer: 1 << 26 });
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

/** Loudness of the loudest tenth of a second, as an amplitude. */
function loudest(samples) {
  const span = Math.round(RATE / 10);
  let [sum, max] = [0, 0];
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] ** 2 - (i >= span ? samples[i - span] ** 2 : 0);
    max = Math.max(max, sum);
  }
  return Math.sqrt(max / span);
}

mkdirSync(STUDIO_DIR, { recursive: true });
const names = new Set([
  ...Object.keys(SOUNDS),
  ...readdirSync(SOUNDS_DIR).filter((f) => f.endsWith(".wav")).map((f) => path.parse(f).name),
]);
for (const name of names) {
  const samples = SOUNDS[name] ?? read(name);
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const gain = Math.min(10 ** (LOUDNESS / 20) / loudest(samples), 0.9 / peak);
  const pcm = Buffer.from(Int16Array.from(samples, (v) => v * gain * 32767).buffer);
  const file = path.join(SOUNDS_DIR, `${name}.wav`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "pipe:0", "-c:a", "pcm_s16le", file], { input: pcm });
  copyFileSync(file, path.join(STUDIO_DIR, `${name}.wav`));
  console.log(name, `${(samples.length / RATE).toFixed(2)} s, ${(20 * Math.log10(loudest(samples) * gain)).toFixed(1)} dB`);
}
