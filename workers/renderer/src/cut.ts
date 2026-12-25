import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 2 * 60 * 1000;
/** Long enough to hide the click of a cut, too short to hear. */
const FADE_SECONDS = 0.012;

export interface CutRequest {
  source_url: string;
  from_ms: number;
  to_ms: number;
}

export interface SpliceRequest extends CutRequest {
  take_url: string;
  take_from_ms: number;
  take_to_ms: number;
  /** How long the take is in the result. Silence follows when it is shorter. */
  take_length_ms: number;
}

async function download(url: string, target: string, signal: AbortSignal): Promise<void> {
  const resp = await fetch(url, { signal });
  if (!resp.ok || !resp.body) throw new Error(`could not fetch the recording: ${resp.status}`);
  await pipeline(Readable.fromWeb(resp.body as ReadableStream), createWriteStream(target));
}

const seconds = (ms: number) => (ms / 1000).toFixed(3);
const fades = (length: number) =>
  length > 2 * FADE_SECONDS
    ? `,afade=t=in:d=${FADE_SECONDS},afade=t=out:st=${length - FADE_SECONDS}:d=${FADE_SECONDS}`
    : "";

/** How loud the speech in a file is, without its pauses. Null for silence. */
async function speechLevel(file: string, cut: string, signal: AbortSignal): Promise<number | null> {
  const { stderr } = await execFileAsync(
    "ffmpeg",
    [
      ...["-hide_banner", "-nostats", "-protocol_whitelist", "file", "-i", file],
      "-af",
      `${cut}silenceremove=stop_periods=-1:stop_duration=0.2:stop_threshold=-45dB,volumedetect`,
      ...["-f", "null", "-"],
    ],
    { signal, timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }
  );
  const level = Number(/mean_volume: (-?[\d.]+) dB/.exec(stderr)?.[1]);
  return Number.isFinite(level) && level > -60 ? level : null;
}

/** A recording with a new take in place of a part of it, as loud as the rest. */
export async function spliceRecording(
  request: SpliceRequest,
  workDir: string,
  signal: AbortSignal
): Promise<string> {
  const { from_ms, to_ms, take_from_ms, take_to_ms, take_length_ms } = request;
  const takeLength = (take_to_ms - take_from_ms) / 1000;
  if (!(from_ms >= 0 && to_ms >= from_ms && take_from_ms >= 0 && takeLength > 0)) {
    throw new Error("nothing to put in");
  }
  const [source, take] = ["recording", "take"].map((name) => path.join(workDir, name));
  const target = path.join(workDir, "joined.mp3");
  await Promise.all([
    download(request.source_url, source, signal),
    download(request.take_url, take, signal),
  ]);
  const takeCut = `atrim=start=${seconds(take_from_ms)}:end=${seconds(take_to_ms)},asetpts=PTS-STARTPTS`;
  const [was, is] = await Promise.all([
    speechLevel(source, "", signal),
    speechLevel(take, `${takeCut},`, signal),
  ]);
  const gain = was !== null && is !== null ? Math.max(-12, Math.min(12, was - is)) : 0;
  const format = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono";
  const total = `apad=whole_dur=${take_length_ms / 1000}`;
  const parts = [
    // An empty part would stop the whole graph.
    ...(from_ms > 0
      ? [`[0:a]${format},atrim=end=${seconds(from_ms)}${fades(from_ms / 1000)}[head]`]
      : []),
    `[1:a]${takeCut},${format},volume=${gain.toFixed(1)}dB,alimiter=limit=0.95:level=0${fades(takeLength)},${total}[take]`,
    `[0:a]${format},atrim=start=${seconds(to_ms)},asetpts=PTS-STARTPTS,afade=t=in:d=${FADE_SECONDS}[tail]`,
  ];
  const labels = `${from_ms > 0 ? "[head]" : ""}[take][tail]`;
  await execFileAsync(
    "ffmpeg",
    [
      ...["-y", "-hide_banner", "-loglevel", "error"],
      ...["-protocol_whitelist", "file", "-i", source, "-protocol_whitelist", "file", "-i", take],
      "-filter_complex",
      `${parts.join(";")};${labels}concat=n=${from_ms > 0 ? 3 : 2}:v=0:a=1[out]`,
      ...["-map", "[out]", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "192k", target],
    ],
    { signal, timeout: TIMEOUT_MS }
  );
  return target;
}

/** A part of a recording as an MP3 of its own. */
export async function cutRecording(
  { source_url, from_ms, to_ms }: CutRequest,
  workDir: string,
  signal: AbortSignal
): Promise<string> {
  const length = (to_ms - from_ms) / 1000;
  if (!(from_ms >= 0 && length > 0)) throw new Error("nothing to cut");
  const source = path.join(workDir, "recording");
  const target = path.join(workDir, "part.mp3");
  await download(source_url, source, signal);
  await execFileAsync(
    "ffmpeg",
    [
      ...["-y", "-hide_banner", "-loglevel", "error"],
      ...["-protocol_whitelist", "file", "-i", source, "-map", "0:a:0", "-map_metadata", "-1"],
      // Cutting the decoded sound is exact, seeking in the file is not.
      "-af",
      [
        `atrim=start=${from_ms / 1000}:duration=${length}`,
        "asetpts=PTS-STARTPTS",
        // The last scene can end where the recording already has.
        "apad",
        `atrim=duration=${length}`,
        `afade=t=in:d=${FADE_SECONDS}`,
        `afade=t=out:st=${length - FADE_SECONDS}:d=${FADE_SECONDS}`,
      ].join(","),
      ...["-c:a", "libmp3lame", "-b:a", "192k", target],
    ],
    { signal, timeout: TIMEOUT_MS }
  );
  return target;
}
