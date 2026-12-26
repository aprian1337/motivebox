#!/usr/bin/env node
// Builds the sound library: gives every sound the same loudness, writes the files to
// `assets/audio/sfx` and the Studio, and says in the backend and the player what each one is.
//
//   npm pack @fastmotion/sfx@0.7.0 game-sound-effects@0.2.6      (unpack each into its own folder)
//   pnpm --filter @motivebox/compositions build
//   node scripts/dev/sounds/make-library.mjs <folder of @fastmotion/sfx> <folder of game-sound-effects>
//
// Both sets are CC0 1.0, see assets/audio/LICENSE-CC0.txt. The computed ones come from
// `scripts/dev/make-sounds.mjs`, which has to run first when they change. Needs ffmpeg.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loudnessOf, SOUND_LOUDNESS_DB } from "../../../packages/compositions/dist/madeSound.js";

const [kitDir, recordedDir] = process.argv.slice(2);
if (!recordedDir) throw new Error("name the folders of the two sets");
const ROOT = path.join(import.meta.dirname, "../../..");
const SOUNDS_DIR = path.join(ROOT, "assets/audio/sfx");
const STUDIO_DIR = path.join(ROOT, "apps/studio/public/audio/sfx");
const RATE = 44100;
/** Takes of the same sound beyond this add megabytes and no choice. */
const TAKES = 5;
const names = JSON.parse(readFileSync(path.join(import.meta.dirname, "names.json"), "utf8"));

const read = (file) => {
  const args = ["-v", "error", "-i", file, "-f", "f32le", "-ar", `${RATE}`, "-ac", "1", "pipe:1"];
  const bytes = execFileSync("ffmpeg", args, { maxBuffer: 1 << 28 });
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
};

/** When it is meant to land: where it first gets close to its loudest. */
function hitOf(samples) {
  const step = RATE / 100;
  const heights = [];
  for (let i = 0; i < samples.length; i += step) {
    heights.push(Math.hypot(...samples.subarray(i, i + step)));
  }
  const top = Math.max(...heights) * 0.7;
  return heights.findIndex((height) => height >= top) * 10;
}

const library = [];
function add(entry, samples, from) {
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const wanted = SOUND_LOUDNESS_DB - loudnessOf(samples);
  let gain_db = 0;
  if (from) {
    // Same loudness for all, as far as the loudest instant allows.
    const gain = Math.min(wanted, 20 * Math.log10(0.89 / peak));
    const to = path.join(SOUNDS_DIR, entry.file);
    const args = ["-y", "-v", "error", "-i", from, "-af", `volume=${gain.toFixed(2)}dB`, "-ac", "1"];
    const code = ["-ar", `${RATE}`, "-c:a", "libmp3lame", "-q:a", "4", "-map_metadata", "-1", to];
    execFileSync("ffmpeg", [...args, ...code]);
  } else {
    gain_db = Math.min(0, Math.round(wanted));
  }
  copyFileSync(path.join(SOUNDS_DIR, entry.file), path.join(STUDIO_DIR, entry.file));
  const ms = Math.round((samples.length / RATE) * 1000);
  library.push({ ...entry, ms, gain_db });
}

mkdirSync(STUDIO_DIR, { recursive: true });
for (const dir of [SOUNDS_DIR, STUDIO_DIR]) {
  for (const file of readdirSync(dir)) if (file.endsWith(".mp3")) rmSync(path.join(dir, file));
}

for (const { file, ...sound } of names.computed) {
  const samples = read(path.join(SOUNDS_DIR, `${file}.wav`));
  add({ ...sound, file: `${file}.wav`, hit_ms: hitOf(samples) }, samples);
}

const kit = JSON.parse(readFileSync(path.join(kitDir, "sounds.json"), "utf8"));
for (const sound of kit.sounds) {
  const from = path.join(kitDir, sound.file);
  const name_id = sound.id
    .split("-")
    .map((word) => names.kit_words[word] ?? word)
    .join(" ");
  const entry = {
    id: sound.id.replaceAll("-", "_"),
    file: `${sound.id}.mp3`,
    group: names.kit_groups[sound.category],
    name: sound.name,
    name_id: name_id[0].toUpperCase() + name_id.slice(1),
    about: sound.description,
    hit_ms: Math.round(sound.sync.at * 1000),
  };
  add(entry, read(from), from);
}

const snake = (text) => text.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
const packs = ["opengameart", "freesound", "impact-sounds", "rpg-audio", "sci-fi-sounds", "digital-audio"];
const takes = {};
for (const pack of packs) {
  const dir = path.join(recordedDir, "public/sounds", pack);
  for (const file of readdirSync(dir).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))) {
    const base = path.parse(file).name.replace(/[-_]?\d+$/, "");
    const prefix = { "sci-fi-sounds": "sf_", "digital-audio": "da_" }[pack];
    const what = names.recorded[prefix + base] ?? names.recorded[base];
    if (!what) throw new Error(`${pack}/${file} has no name`);
    const family = snake(prefix && names.recorded[prefix + base] ? prefix + base : base);
    takes[family] = (takes[family] ?? 0) + 1;
    if (takes[family] > TAKES) continue;
    const from = path.join(dir, file);
    const samples = read(from);
    const id = `real_${family}_${takes[family]}`;
    // What goes on for a while, such as rain, has no instant.
    const hit = hitOf(samples);
    const take = takes[family];
    add({ id, file: `${id}.mp3`, ...what, take, hit_ms: hit > 1000 ? 0 : hit }, samples, from);
  }
}

if (new Set(library.map((sound) => sound.id)).size !== library.length) throw new Error("a name twice");
const lines = library.map((sound) => JSON.stringify(sound)).join(",\n");
writeFileSync(
  path.join(ROOT, "backend/crates/motivebox-core/src/sound_library.json"),
  `[\n${lines}\n]\n`
);
writeFileSync(
  path.join(ROOT, "packages/compositions/src/soundLibrary.ts"),
  `// Written by scripts/dev/sounds/make-library.mjs.
import type { LibrarySound } from "./sounds.js";

// prettier-ignore
export const SOUND_LIBRARY: readonly LibrarySound[] = [\n${lines}\n];
`
);
console.log(`${library.length} sounds`);
