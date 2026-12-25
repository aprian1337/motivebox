import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 10 * 60 * 1000;
const MAX_CHARS = 8000;
const SAMPLE_RATE = 44_100;
const SAY = fileURLToPath(new URL("./voice/say.js", import.meta.url));

export interface SpeakRequest {
  text: string;
  language: string;
  voice: string;
  speed?: number | null;
}

export interface Speech {
  audio_base64: string;
  duration_ms: number;
  words: Array<{ word: string; start_ms: number; end_ms: number }>;
}

/** Nothing in the text can be said. */
export class Unspeakable extends Error {}

/** Says a text with the built-in voice, on this machine. */
export async function speakText(
  request: SpeakRequest,
  workDir: string,
  signal: AbortSignal
): Promise<Speech> {
  const text = String(request.text ?? "");
  if (!/[\p{L}\p{N}]/u.test(text)) throw new Unspeakable("there is nothing to say");
  if (text.length > MAX_CHARS) throw new Unspeakable("this is too long to say at once");
  const speed = Math.min(1.5, Math.max(0.7, Number(request.speed) || 1));
  const raw = path.join(workDir, "speech.f32");
  const target = path.join(workDir, "speech.mp3");

  const saying = execFileAsync(process.execPath, [SAY, raw], {
    signal,
    timeout: TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
    // It needs none of the secrets of this process.
    env: { PATH: process.env.PATH, VOICE_MODEL_DIR: process.env.VOICE_MODEL_DIR },
  });
  saying.child.stdin?.on("error", () => undefined);
  saying.child.stdin?.end(
    JSON.stringify({ text, language: request.language, voice: request.voice, speed })
  );
  const words = JSON.parse((await saying).stdout) as Speech["words"];

  await execFileAsync(
    "ffmpeg",
    [
      ...["-y", "-hide_banner", "-loglevel", "error"],
      ...["-f", "f32le", "-ar", String(SAMPLE_RATE), "-ac", "1", "-i", raw],
      ...["-c:a", "libmp3lame", "-b:a", "192k", target],
    ],
    { signal, timeout: TIMEOUT_MS }
  );
  const [samples, audio] = await Promise.all([readFile(raw), readFile(target)]);
  return {
    audio_base64: audio.toString("base64"),
    duration_ms: Math.round((samples.length / 4 / SAMPLE_RATE) * 1000),
    words,
  };
}
