import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 10 * 60 * 1000;
const MAX_CHARS = 8000;
const MAX_LINES = 400;
const SAMPLE_RATE = 44_100;
/** A voice that is moved further than this sounds like a machine. */
const MAX_SEMITONES = 7;
const MAX_PAUSE_MS = 5000;
const SAY = fileURLToPath(new URL("./voice/say.js", import.meta.url));

interface Tone {
  voice: string;
  speed?: number | null;
  /** Semitones up or down. The length stays. */
  pitch?: number | null;
}

export interface SpeakRequest extends Tone {
  text: string;
  language: string;
  /** Lines with a voice each, said one after the other instead of `text`. */
  lines?: Array<Tone & { text: string; /** Silence before it. */ pause_ms?: number | null }>;
}

export interface Speech {
  audio_base64: string;
  duration_ms: number;
  words: Array<{ word: string; start_ms: number; end_ms: number }>;
}

/** Nothing in the text can be said. */
export class Unspeakable extends Error {}

const within = (value: unknown, lo: number, hi: number, otherwise: number) => {
  const number = Number(value ?? otherwise);
  return Number.isFinite(number) ? Math.min(hi, Math.max(lo, number)) : otherwise;
};
const sayable = (text: string) => /[\p{L}\p{N}]/u.test(text);

/** Says a text, or the lines of several voices, on this machine. */
export async function speakText(
  request: SpeakRequest,
  workDir: string,
  signal: AbortSignal
): Promise<Speech> {
  const asked = request.lines?.length ? request.lines : [{ ...request, pause_ms: 0 }];
  const lines = asked.map((line) => ({
    text: String(line.text ?? ""),
    voice: line.voice,
    speed: within(line.speed, 0.7, 1.5, 1) || 1,
    pitch: within(line.pitch, -MAX_SEMITONES, MAX_SEMITONES, 0),
    pause: within(line.pause_ms, 0, MAX_PAUSE_MS, 0),
  }));
  if (!lines.some(({ text }) => sayable(text))) throw new Unspeakable("there is nothing to say");
  const letters = lines.reduce((sum, { text }) => sum + text.length, 0);
  if (letters > MAX_CHARS || lines.length > MAX_LINES) {
    throw new Unspeakable("this is too long to say at once");
  }
  const raw = path.join(workDir, "speech.f32");
  const target = path.join(workDir, "speech.mp3");

  const saying = execFileAsync(process.execPath, [SAY, raw], {
    signal,
    timeout: TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
    // It needs none of the secrets of this process.
    env: {
      PATH: process.env.PATH,
      VOICE_MODEL_DIR: process.env.VOICE_MODEL_DIR,
    },
  });
  saying.child.stdin?.on("error", () => undefined);
  saying.child.stdin?.end(
    JSON.stringify({
      language: request.language,
      lines: lines.map(({ text, voice, speed }) => ({
        text: sayable(text) ? text : "",
        voice,
        speed,
      })),
    })
  );
  const said = JSON.parse((await saying).stdout) as Array<Speech["words"]>;

  const words: Speech["words"] = [];
  const sounds: Float32Array[] = [];
  let length = 0;
  const add = (sound: Float32Array) => {
    sounds.push(sound);
    length += sound.length;
  };
  for (const [i, line] of lines.entries()) {
    add(new Float32Array(Math.round((line.pause / 1000) * SAMPLE_RATE)));
    let samples = await floatsOf(`${raw}.${i}`);
    const last = said[i].at(-1);
    if (request.lines?.length && last) {
      // The pause of the next line comes after the sound itself.
      const heard = Math.ceil((last.end_ms / 1000) * SAMPLE_RATE);
      samples = samples.subarray(0, Math.min(samples.length, heard));
    }
    const starts = Math.round((length / SAMPLE_RATE) * 1000);
    for (const { word, start_ms, end_ms } of said[i]) {
      words.push({
        word,
        start_ms: start_ms + starts,
        end_ms: end_ms + starts,
      });
    }
    add(line.pitch ? await tuned(samples, line.pitch, `${raw}.${i}`, signal) : samples);
  }
  const whole = new Float32Array(length);
  let at = 0;
  for (const sound of sounds) {
    whole.set(sound, at);
    at += sound.length;
  }
  await writeFile(raw, new Uint8Array(whole.buffer));

  await execFileAsync(
    "ffmpeg",
    [
      ...["-y", "-hide_banner", "-loglevel", "error"],
      ...["-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", raw],
      ...["-c:a", "libmp3lame", "-b:a", "192k", target],
    ],
    { signal, timeout: TIMEOUT_MS }
  );
  return {
    audio_base64: (await readFile(target)).toString("base64"),
    duration_ms: Math.round((length / SAMPLE_RATE) * 1000),
    words,
  };
}

async function floatsOf(file: string): Promise<Float32Array> {
  const bytes = await readFile(file);
  // Node hands out pieces of a shared buffer, which need not start where a float may.
  return new Float32Array(new Uint8Array(bytes).buffer);
}

/**
 * Makes a voice higher or lower, and its throat smaller or bigger with it: a child, a mouse, a giant.
 * It says everything in the same time, so the times of its words hold.
 */
async function tuned(
  samples: Float32Array,
  semitones: number,
  name: string,
  signal: AbortSignal
): Promise<Float32Array> {
  const by = 2 ** (semitones / 12);
  const [from, to] = [`${name}.in`, `${name}.out`];
  await writeFile(from, new Uint8Array(samples.slice().buffer));
  const plain = ["-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "1"];
  await execFileAsync(
    "ffmpeg",
    [
      ...["-y", "-hide_banner", "-loglevel", "error", ...plain, "-i", from],
      "-af",
      `asetrate=${Math.round(SAMPLE_RATE * by)},aresample=${SAMPLE_RATE},atempo=${(1 / by).toFixed(6)}`,
      ...[...plain, to],
    ],
    { signal, timeout: TIMEOUT_MS }
  );
  const made = new Float32Array(samples.length);
  made.set((await floatsOf(to)).subarray(0, samples.length));
  return made;
}
