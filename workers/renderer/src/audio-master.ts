import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { SceneDocumentV1, TransitionKind } from "@motivebox/contracts";

const execFileAsync = promisify(execFile);

export interface AudioMasterOptions {
  /** Silent files with the picture, in order. */
  videoParts: string[];
  narrationPath: string;
  bgmPath?: string;
  audioAssetsDir?: string;
  sceneDocument: SceneDocumentV1;
  outputMp4Path: string;
}

export interface LoudnessMeasurement {
  input_i: number;
  input_tp: number;
  input_lra: number;
  input_thresh: number;
  target_offset: number;
}

const TRANSITION_SFX_MAP: Partial<Record<TransitionKind, string>> = {
  soft_wipe_left: "sfx/soft-whoosh.wav",
  soft_wipe_up: "sfx/lift-whoosh.wav",
  crossfade: "sfx/gentle-crossfade.wav",
};

/**
 * Checks whether the `ffmpeg` binary is reachable on PATH.
 */
export async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves transition SFX cues `(timestampMs, filePath)` from bundled CC0 audio assets.
 */
export function resolveTransitionSfxCues(
  doc: SceneDocumentV1,
  audioAssetsDir?: string
): Array<{ delayMs: number; filePath: string }> {
  if (!audioAssetsDir) {
    return [];
  }
  const cues: Array<{ delayMs: number; filePath: string }> = [];
  for (let i = 0; i < doc.scenes.length - 1; i += 1) {
    const scene = doc.scenes[i];
    const rel = TRANSITION_SFX_MAP[scene.transition_out];
    if (!rel) continue;
    const full = path.join(audioAssetsDir, rel);
    if (existsSync(full)) {
      const endMs = Math.max(0, scene.start_ms + scene.duration_ms - 180);
      cues.push({ delayMs: endMs, filePath: full });
    }
  }
  return cues;
}

/**
 * Measures integrated loudness (LUFS) of any audio/video file via FFmpeg `loudnorm` pass 1.
 */
export async function measureLoudness(
  filePath: string,
  targetI = -14,
  targetTp = -1.5,
  targetLra = 11,
  timeout = 60_000
): Promise<LoudnessMeasurement> {
  const { stderr } = await execFileAsync(
    "ffmpeg",
    [
      "-hide_banner",
      "-i",
      filePath,
      "-af",
      `loudnorm=I=${targetI}:TP=${targetTp}:LRA=${targetLra}:print_format=json`,
      "-f",
      "null",
      "-",
    ],
    { timeout, maxBuffer: 10 * 1024 * 1024 }
  );

  const jsonMatch = stderr.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  if (!jsonMatch) {
    throw new Error("FFmpeg loudnorm measurement did not emit JSON summary");
  }
  const raw = JSON.parse(jsonMatch[0]) as Record<string, string>;
  return {
    input_i: Number.parseFloat(raw.input_i),
    input_tp: Number.parseFloat(raw.input_tp),
    input_lra: Number.parseFloat(raw.input_lra),
    input_thresh: Number.parseFloat(raw.input_thresh),
    target_offset: Number.parseFloat(raw.target_offset),
  };
}

/** How loud a finished file is. It only listens, which is much faster than planning a correction. */
async function integratedLoudness(filePath: string, timeout: number): Promise<number> {
  const { stderr } = await execFileAsync(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", filePath].concat([
      "-map",
      "0:a",
      "-af",
      "ebur128=framelog=verbose",
      "-f",
      "null",
      "-",
    ]),
    { timeout, maxBuffer: 10 * 1024 * 1024 }
  );
  const lufs = stderr.match(/Summary:[\s\S]*?I:\s+(-?[\d.]+) LUFS/);
  if (!lufs) throw new Error("Failed to measure the loudness of the finished video");
  return Number(lufs[1]);
}

/**
 * Mixes narration (0 dB), sidechain-ducked loopable BGM (e.g. -22 dB), and transition SFX,
 * then applies 2-pass EBU R128 loudness normalization (`I=-14:TP=-1.5:LRA=11`) and muxes
 * with the silent H.264 parts from Remotion into the final publish-ready MP4.
 */
export async function masterVideoWithAudio(opts: AudioMasterOptions): Promise<{
  integratedLufs: number;
  durationMs: number;
}> {
  const targetLufs = opts.sceneDocument.audio.target_lufs || -14;
  const bgmDuckDb = Math.min(-6, Math.max(-36, opts.sceneDocument.audio.bgm_duck_db || -22));
  const durationSec = Math.max(
    0.5,
    opts.sceneDocument.scenes.reduce(
      (max, s) => Math.max(max, (s.start_ms + s.duration_ms) / 1000),
      0
    )
  );

  const allowed = 120_000 + durationSec * 1000;
  const sfxCues = resolveTransitionSfxCues(opts.sceneDocument, opts.audioAssetsDir);
  const premixWavPath = `${opts.outputMp4Path}.premix.wav`;

  // Stage 1: Mix narration + sidechain-ducked BGM + delayed transition SFX into a stereo WAV premix.
  const mixInputs: string[] = ["-i", opts.narrationPath];
  const filterParts: string[] = [];

  // Normalize narration sample rate/layout and split for sidechain key if BGM is present.
  let nextInputIdx = 1;
  const mixLabels: string[] = [];

  if (opts.bgmPath && existsSync(opts.bgmPath)) {
    mixInputs.push("-stream_loop", "-1", "-i", opts.bgmPath);
    const bgmIdx = nextInputIdx++;
    filterParts.push(
      "[0:a]aformat=sample_rates=44100:channel_layouts=stereo,asplit=2[narr][narr_sc]"
    );
    filterParts.push(
      `[${bgmIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,atrim=0:${durationSec.toFixed(3)},volume=${bgmDuckDb}dB[bgm_lvl]`
    );
    filterParts.push(
      "[bgm_lvl][narr_sc]sidechaincompress=threshold=0.02:ratio=6:attack=25:release=250[bgm_ducked]"
    );
    mixLabels.push("[narr]", "[bgm_ducked]");
  } else {
    filterParts.push("[0:a]aformat=sample_rates=44100:channel_layouts=stereo[narr]");
    mixLabels.push("[narr]");
  }

  // A long episode has a sound at a hundred places, but only from a few files.
  for (const filePath of new Set(sfxCues.map((cue) => cue.filePath))) {
    const cues = sfxCues.filter((cue) => cue.filePath === filePath);
    mixInputs.push("-i", filePath);
    const sfxIdx = nextInputIdx++;
    const copies = cues.map((_, i) => `[sfx_${sfxIdx}_${i}]`);
    filterParts.push(
      `[${sfxIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=-10dB,asplit=${cues.length}${copies.join("")}`
    );
    for (const [i, { delayMs }] of cues.entries()) {
      const label = `[cue_${sfxIdx}_${i}]`;
      filterParts.push(`${copies[i]}adelay=${delayMs}|${delayMs}${label}`);
      mixLabels.push(label);
    }
  }

  if (mixLabels.length === 1) {
    filterParts.push(
      `${mixLabels[0]}apad=whole_dur=${durationSec.toFixed(3)},atrim=0:${durationSec.toFixed(3)}[premix]`
    );
  } else {
    filterParts.push(
      `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:normalize=0,apad=whole_dur=${durationSec.toFixed(3)},atrim=0:${durationSec.toFixed(3)}[premix]`
    );
  }

  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      ...mixInputs,
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      "[premix]",
      "-c:a",
      "pcm_s16le",
      premixWavPath,
    ],
    { timeout: allowed }
  );

  // Stage 2: Pass-1 EBU R128 measurement + Pass-2 linear loudnorm muxed with silent H.264 video.
  const measured = await measureLoudness(premixWavPath, targetLufs, -1.5, 11, allowed);
  const loudnormFilter =
    Number.isFinite(measured.input_i) && measured.input_i > -60
      ? `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}:linear=true`
      : `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11`;

  const listPath = `${opts.outputMp4Path}.parts.txt`;
  await writeFile(
    listPath,
    opts.videoParts.map((file) => `file '${file.replaceAll("'", "'\\''")}'\n`).join("")
  );
  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listPath,
      "-i",
      premixWavPath,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "44100",
      "-af",
      loudnormFilter,
      "-movflags",
      "+faststart",
      "-shortest",
      opts.outputMp4Path,
    ],
    { timeout: allowed }
  );

  return {
    integratedLufs: await integratedLoudness(opts.outputMp4Path, allowed),
    durationMs: Math.round(durationSec * 1000),
  };
}
