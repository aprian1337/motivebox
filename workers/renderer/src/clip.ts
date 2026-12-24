import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_SECONDS = 60;
const TIMEOUT_MS = 9 * 60 * 1000;
const CONTAINERS = ["mov", "matroska"] as const;

export interface ClipRequest {
  source_url: string;
  container: (typeof CONTAINERS)[number];
}

/** The file is broken or holds no video. Trying again changes nothing. */
export class UnreadableClip extends Error {}

/** Phones film in HDR. Shown without this, the picture is grey. */
const HDR_TRANSFERS = ["arib-std-b67", "smpte2084"];
const TO_SDR =
  "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv";

/**
 * Turns whatever a phone or an editor saved into a silent H.264 file that every browser and the
 * export play: upright, at most 1080 pixels on the short side, a minute long and quick to seek.
 */
export async function convertClip(
  request: ClipRequest,
  workDir: string,
  signal: AbortSignal
): Promise<string> {
  if (!CONTAINERS.includes(request.container)) throw new UnreadableClip("unknown container");
  const source = path.join(workDir, "source");
  const target = path.join(workDir, "clip.mp4");
  const resp = await fetch(request.source_url, { signal });
  if (!resp.ok || !resp.body) throw new Error(`could not fetch the clip: HTTP ${resp.status}`);
  await pipeline(Readable.fromWeb(resp.body as ReadableStream), createWriteStream(source));

  // The container is fixed, so that a file cannot be a playlist that names other files.
  const input = ["-f", request.container, "-protocol_whitelist", "file", "-i", source];
  const run = async (command: string, args: string[]) => {
    try {
      const { stdout } = await execFileAsync(command, args, { signal, timeout: TIMEOUT_MS });
      return stdout;
    } catch (err) {
      const failure = err as { code?: unknown; killed?: boolean; stderr?: string };
      if (signal.aborted || failure.killed || typeof failure.code !== "number") throw err;
      throw new UnreadableClip(failure.stderr?.trim().split("\n").at(-1) ?? "unreadable");
    }
  };
  const transfer = await run("ffprobe", [
    ...["-v", "error", "-select_streams", "v:0"],
    ...["-show_entries", "stream=color_transfer", "-of", "csv=p=0"],
    ...input,
  ]);
  const hdr = HDR_TRANSFERS.some((name) => transfer.includes(name));
  const filters = [
    "scale=w='if(gt(iw,ih),-2,2*trunc(min(1080,iw)/2))':h='if(gt(iw,ih),2*trunc(min(1080,ih)/2),-2)'",
    ...(hdr ? [TO_SDR] : []),
    "format=yuv420p",
  ];
  await run("ffmpeg", [
    ...["-y", "-hide_banner", "-loglevel", "error"],
    ...input,
    ...["-t", String(MAX_SECONDS), "-map", "0:v:0", "-an", "-map_metadata", "-1"],
    ...["-vf", filters.join(","), "-fpsmax", "30"],
    ...["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-g", "60"],
    ...["-movflags", "+faststart", target],
  ]);
  return target;
}
