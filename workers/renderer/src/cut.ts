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
  const resp = await fetch(source_url, { signal });
  if (!resp.ok || !resp.body) throw new Error(`could not fetch the recording: ${resp.status}`);
  await pipeline(Readable.fromWeb(resp.body as ReadableStream), createWriteStream(source));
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
