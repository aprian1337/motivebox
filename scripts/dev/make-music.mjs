#!/usr/bin/env node
// Composes the background music in assets/audio/bgm. Every note is calculated here, so the tracks
// belong to nobody and stay CC0. The same code always gives the same music.
//
//   node scripts/dev/make-music.mjs            all tracks
//   node scripts/dev/make-music.mjs calm-horizon
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44_100;
const LOUDNESS = -21.7;
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../assets/audio/bgm");

/**
 * `chords` are semitones above `root`, two bars each. `form` lists what plays in every eight bars:
 * p pad, b bass, a plucked chords, m melody, k kick, h hats. It starts and ends quietly, so the
 * music can start again without a jump.
 */
const TRACKS = {
  "editorial-warm": {
    bpm: 84,
    root: 48,
    scale: [0, 2, 4, 7, 9],
    seed: 11,
    bright: 0.5,
    chords: [
      [0, 4, 7, 11],
      [9, 12, 16, 19],
      [5, 9, 12, 16],
      [7, 11, 14, 16],
    ],
    form: ["pa", "pab", "pabmk", "pabmkh", "pm", "pabmkh"],
  },
  "curious-pulse": {
    bpm: 104,
    root: 45,
    scale: [0, 3, 5, 7, 10],
    seed: 23,
    bright: 0.65,
    chords: [
      [0, 7, 10, 15],
      [5, 8, 12, 15],
      [3, 7, 10, 14],
      [10, 14, 17, 21],
    ],
    form: ["pa", "pab", "pabkh", "pabmkh", "pam", "pabkh", "pabmkh"],
  },
  "midnight-focus": {
    bpm: 72,
    root: 43,
    scale: [0, 2, 3, 7, 10],
    seed: 37,
    bright: 0.25,
    chords: [
      [0, 7, 10, 14],
      [8, 12, 15, 19],
      [3, 7, 10, 14],
      [5, 8, 12, 15],
    ],
    form: ["p", "pb", "pbm", "pabk", "pm"],
  },
  "bright-clarity": {
    bpm: 96,
    root: 50,
    scale: [0, 2, 4, 7, 9],
    seed: 41,
    bright: 0.8,
    chords: [
      [0, 4, 7, 14],
      [5, 9, 12, 16],
      [9, 12, 16, 19],
      [7, 11, 14, 19],
    ],
    form: ["pa", "pabh", "pabmkh", "pam", "pabkh", "pabmkh"],
  },
  "calm-horizon": {
    bpm: 66,
    root: 46,
    scale: [0, 2, 4, 7, 9],
    seed: 53,
    bright: 0.35,
    chords: [
      [0, 7, 11, 16],
      [5, 9, 12, 19],
      [2, 9, 12, 17],
      [5, 9, 14, 16],
    ],
    form: ["p", "pa", "pabm", "pam"],
  },
  "subtle-tension": {
    bpm: 78,
    root: 41,
    scale: [0, 1, 5, 7, 8],
    seed: 67,
    bright: 0.2,
    chords: [
      [0, 7, 12, 15],
      [1, 8, 12, 17],
      [0, 7, 12, 15],
      [8, 12, 15, 20],
    ],
    form: ["p", "pbk", "pbak", "pbm", "pbakh"],
  },
};

/** Mulberry32: random numbers that are the same every time. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hertz = (note) => 440 * 2 ** ((note - 69) / 12);
const TAU = Math.PI * 2;

function compose({ bpm, root, scale, seed, bright, chords, form }) {
  const rand = random(seed);
  const beat = 60 / bpm;
  const bar = beat * 4;
  const length = Math.round(form.length * 8 * bar * RATE);
  // Whatever rings past the end is added to the start, which is what a loop sounds like.
  const make = () => [new Float32Array(length), new Float32Array(length)];
  const dry = make();
  const wet = make();
  const put = (bus, i, left, right) => {
    bus[0][i % length] += left;
    bus[1][i % length] += right;
  };

  /** Slightly detuned soft saws behind a slow filter. */
  const pad = (note, at, seconds, level) => {
    const start = Math.round(at * RATE);
    const total = Math.round((seconds + 2.5) * RATE);
    for (const [detune, side] of [
      [0.997, 0.75],
      [1.003, 0.25],
    ]) {
      const step = (hertz(note) * detune) / RATE;
      let phase = rand();
      let low = 0;
      let lower = 0;
      const drift = rand() * TAU;
      for (let i = 0; i < total; i += 1) {
        const t = i / RATE;
        const rise = Math.min(1, t / 1.4);
        const fall = t > seconds ? Math.max(0, 1 - (t - seconds) / 2.5) : 1;
        phase = (phase + step) % 1;
        const cutoff = 0.02 + bright * 0.05 * (1 + 0.5 * Math.sin(t * 0.7 + drift));
        low += (phase * 2 - 1 - low) * cutoff;
        lower += (low - lower) * cutoff;
        const v = lower * rise * rise * fall * fall * level;
        put(dry, start + i, v * side, v * (1 - side));
        put(wet, start + i, v * 0.6 * (1 - side), v * 0.6 * side);
      }
    }
  };

  /** A struck, bell-like tone that darkens while it rings. */
  const pluck = (note, at, level, pan, ring = 1.6) => {
    const start = Math.round(at * RATE);
    const step = (TAU * hertz(note)) / RATE;
    const total = Math.round(ring * 2 * RATE);
    for (let i = 0; i < total; i += 1) {
      const t = i / RATE;
      const env = Math.min(1, t / 0.006) * Math.exp((-t * 3.2) / ring) * (1 - i / total);
      const colour = (0.6 + bright * 1.6) * Math.exp(-t * 7);
      const v = Math.sin(step * i + colour * Math.sin(step * i * 2)) * env * level;
      put(dry, start + i, v * (1 - pan), v * pan);
      put(wet, start + i, v * 0.5 * pan, v * 0.5 * (1 - pan));
    }
  };

  const bass = (note, at, seconds, level) => {
    const start = Math.round(at * RATE);
    const step = (TAU * hertz(note)) / RATE;
    const total = Math.round((seconds + 0.12) * RATE);
    for (let i = 0; i < total; i += 1) {
      const t = i / RATE;
      const env =
        Math.min(1, t / 0.02) * Math.min(1, (total - i) / (0.12 * RATE)) * Math.exp(-t * 0.5);
      const v =
        (Math.sin(step * i) + 0.25 * Math.sin(step * i * 2) + 0.08 * Math.sin(step * i * 3)) *
        env *
        level;
      put(dry, start + i, v * 0.5, v * 0.5);
    }
  };

  const kick = (at, level) => {
    const start = Math.round(at * RATE);
    let phase = 0;
    for (let i = 0; i < 0.32 * RATE; i += 1) {
      const t = i / RATE;
      phase += (TAU * (46 + 70 * Math.exp(-t * 34))) / RATE;
      const v = Math.sin(phase) * Math.exp(-t * 13) * Math.min(1, t / 0.003) * level;
      put(dry, start + i, v * 0.5, v * 0.5);
    }
  };

  const hat = (at, level, pan) => {
    const start = Math.round(at * RATE);
    let before = 0;
    let smooth = 0;
    for (let i = 0; i < 0.09 * RATE; i += 1) {
      const noise = rand() * 2 - 1;
      smooth += (noise - before - smooth) * 0.55;
      before = noise;
      const v = smooth * Math.exp((-i / RATE) * 60) * level;
      put(dry, start + i, v * (1 - pan), v * pan);
    }
  };

  // A tune of two bars that comes back with small changes, like something you could hum.
  const tune = () => {
    const notes = [];
    let degree = 5 + Math.floor(rand() * 3);
    for (let at = 0; at < 8;) {
      const long = [1, 1, 1.5, 2, 0.5][Math.floor(rand() * 5)];
      if (rand() > 0.22) notes.push({ at, degree });
      degree = Math.max(3, Math.min(10, degree + Math.round(rand() * 4 - 2)));
      at += long;
    }
    return notes;
  };
  const tunes = [tune(), tune()];
  const pattern = Array.from({ length: 8 }, (_, i) =>
    i === 0 || rand() > 0.3 ? Math.floor(rand() * 4) : -1
  );

  form.forEach((parts, section) => {
    const has = (part) => parts.includes(part);
    for (let b = 0; b < 8; b += 1) {
      const at = (section * 8 + b) * bar;
      const chord = chords[Math.floor(b / 2) % chords.length];
      if (has("p") && b % 2 === 0) {
        for (const tone of chord) pad(root + 12 + tone, at, bar * 2 - 0.2, 0.15);
      }
      if (has("b")) {
        bass(root - 12 + chord[0], at, beat * 1.4, 0.34);
        if (b % 2 === 1 || has("k")) bass(root - 12 + chord[0], at + beat * 2.5, beat * 1.2, 0.26);
        if (b % 4 === 3)
          bass(root - 12 + chord[2] - 12 * (chord[2] > 9), at + beat * 3.5, beat * 0.45, 0.22);
      }
      if (has("a")) {
        pattern.forEach((tone, step) => {
          if (tone < 0 || (b % 4 === 3 && step > 5)) return;
          const late = step % 2 ? beat * 0.03 : 0;
          pluck(
            root + 24 + chord[tone],
            at + step * beat * 0.5 + late,
            0.075 + rand() * 0.02,
            0.25 + 0.5 * (step % 3) * 0.5,
            0.9
          );
        });
      }
      if (has("m") && b % 2 === 0) {
        const second = b === 2 || b === 6;
        for (const note of tunes[second ? 1 : 0]) {
          const degree = b >= 4 && note.at > 5 ? note.degree - 1 : note.degree;
          const pitch =
            root + 12 + scale[degree % scale.length] + 12 * Math.floor(degree / scale.length);
          pluck(pitch, at + note.at * beat + rand() * 0.012, 0.13, 0.42, 2.2);
        }
      }
      if (has("k")) {
        kick(at, 0.5);
        kick(at + beat * 2, 0.42);
        if (b % 4 === 3) kick(at + beat * 3.5, 0.28);
      }
      if (has("h")) {
        for (let step = 0; step < 8; step += 1) {
          hat(at + step * beat * 0.5, step % 2 ? 0.07 : 0.035, step % 4 === 1 ? 0.62 : 0.4);
        }
      }
    }
  });

  // A room: comb filters of different sizes and two all-pass filters, run twice round the loop.
  const out = make();
  for (const side of [0, 1]) {
    const input = wet[side];
    const room = new Float32Array(length);
    for (const size of [1557, 1617, 1491, 1422, 1277, 1356].map((n) =>
      Math.round((n + side * 23) * 1.9)
    )) {
      const line = new Float32Array(size);
      let dull = 0;
      for (let i = 0; i < length * 2; i += 1) {
        const k = i % size;
        const back = line[k];
        dull += (back - dull) * 0.45;
        line[k] = input[i % length] + dull * 0.83;
        if (i >= length) room[i - length] += back / 6;
      }
    }
    for (const size of [225 + side * 23, 556 + side * 23]) {
      const line = new Float32Array(size);
      for (let i = 0; i < length * 2; i += 1) {
        const k = i % size;
        const back = line[k];
        const x = room[i % length];
        line[k] = x + back * 0.5;
        if (i >= length) room[i - length] = back - x * 0.5;
      }
    }
    for (let i = 0; i < length; i += 1) out[side][i] = dry[side][i] + room[i] * 0.55;
  }
  return out;
}

const folder = mkdtempSync(path.join(os.tmpdir(), "motivebox-music-"));
const wanted = process.argv.slice(2);
try {
  for (const [name, track] of Object.entries(TRACKS)) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    const [left, right] = compose(track);
    const samples = new Float32Array(left.length * 2);
    left.forEach((v, i) => {
      samples[i * 2] = v;
      samples[i * 2 + 1] = right[i];
    });
    const raw = path.join(folder, `${name}.f32`);
    writeFileSync(raw, new Uint8Array(samples.buffer));
    const input = ["-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", raw];
    const run = (args) =>
      execFileSync("sh", [
        "-c",
        'exec ffmpeg "$@" 2>&1',
        "ffmpeg",
        "-hide_banner",
        "-y",
        ...input,
        ...args,
      ]).toString();
    const loudness = (filters) =>
      Number(
        run(["-af", `${filters}ebur128`, "-f", "null", "-"]).match(/[\s\S]*I:\s+(-?[\d.]+) LUFS/)[1]
      );
    // Quiet and full parts come closer together, because a voice speaks over both.
    const even = `volume=${(-18 - loudness("")).toFixed(2)}dB,acompressor=threshold=-26dB:ratio=3:attack=60:release=900,`;
    const gain = `volume=${(LOUDNESS - loudness(even)).toFixed(2)}dB`;
    run([
      "-af",
      `${even}${gain},alimiter=limit=0.89`,
      "-c:a",
      "libmp3lame",
      "-b:a",
      "112k",
      path.join(target, `${name}.mp3`),
    ]);
    console.log(`${name}: ${(left.length / RATE).toFixed(1)} seconds`);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
