import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 60_000;
const COLUMNS = 4;
const MAX_PICTURES = 24;
/** The long side of one picture in a sheet, and of a photo by itself. */
const TILE_PX = 400;
const PHOTO_PX = 1024;

export interface SheetRequest {
  source_url: string;
  /** The seconds to take a picture of. None for a photo. */
  at: number[];
}

/** Shows a clip as one image, row by row, for somebody who cannot play it. */
export async function drawSheet(
  { source_url, at }: SheetRequest,
  workDir: string,
  signal: AbortSignal
): Promise<string> {
  const source = path.join(workDir, "source");
  const target = path.join(workDir, "sheet.jpg");
  const resp = await fetch(source_url, { signal });
  if (!resp.ok || !resp.body) throw new Error(`could not fetch the clip: HTTP ${resp.status}`);
  await pipeline(Readable.fromWeb(resp.body as ReadableStream), createWriteStream(source));
  const ffmpeg = (...args: string[]) =>
    execFileAsync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], {
      signal,
      timeout: TIMEOUT_MS,
    });
  const within = (size: number) =>
    `scale=${size}:${size}:force_original_aspect_ratio=decrease:force_divisible_by=2`;
  if (at.length === 0) {
    await ffmpeg("-i", source, "-vf", within(PHOTO_PX), "-frames:v", "1", "-q:v", "4", target);
    return target;
  }
  const seconds = at.slice(0, MAX_PICTURES);
  for (const [i, second] of seconds.entries()) {
    const picture = path.join(workDir, `picture-${i}.png`);
    const look = ["-vf", within(TILE_PX), "-frames:v", "1", picture];
    await ffmpeg("-ss", String(Math.max(0, Number(second) || 0)), "-i", source, ...look);
  }
  const rows = Math.ceil(seconds.length / COLUMNS);
  await ffmpeg(
    ...["-framerate", "1", "-i", path.join(workDir, "picture-%d.png")],
    ...["-vf", `tile=${COLUMNS}x${rows}:padding=6:color=white`, "-frames:v", "1", "-q:v", "4"],
    target
  );
  return target;
}
