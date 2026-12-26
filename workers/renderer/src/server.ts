import { createReadStream, openAsBlob } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { validateSceneDocumentV1, type SceneDocumentV1 } from "@motivebox/contracts";
import { checkScene, type SceneCheckRequest } from "./check.js";
import { convertClip, UnreadableClip, type ClipRequest } from "./clip.js";
import { cutRecording, spliceRecording, type CutRequest, type SpliceRequest } from "./cut.js";
import { drawThumbnail, type StillRequest } from "./still.js";
import { checkFfmpegAvailable, masterVideoWithAudio } from "./audio-master.js";
import { drawSheet, type SheetRequest } from "./sheet.js";
import { speakText, Unspeakable, type SpeakRequest } from "./speak.js";
import { packTools, type ToolsRequest } from "./tools.js";
import { Turns } from "./turns.js";
import { signWebhookHeader, verifyWebhookHeader } from "./hmac.js";
import { clearAbandonedWork, tidyParts, WORK_ROOT } from "./parts.js";
import { detectBrowserExecutable, renderSilentParts } from "./remotion-render.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Exports that take turns, for each one that can run at once. */
const SHARED_BY = 3;
const PROGRESS_INTERVAL_MS = 5000;
/** No part, mastering or upload takes this long. An export that stands still for it is broken. */
const STUCK_MS = 20 * 60 * 1000;
/** Ten minutes of scenes with their drawings, every word and a link to every file. */
const MAX_BODY_BYTES = 16 * 1024 * 1024;

const ROUTES = ["/render", "/clip", "/cut", "/splice", "/check", "/still", "/speak", "/sheet", "/tools"];
const RENDER_PRESETS = ["1080p_mp4", "720p_watermark"] as const;
type RenderPreset = (typeof RENDER_PRESETS)[number];

export interface RenderJobPayload {
  job_id: string;
  video_id: string;
  video_version_id?: string | null;
  output_asset_id: string;
  preset?: RenderPreset;
  scene_document: SceneDocumentV1;
  asset_urls: Record<string, string>;
  output_upload_url: string;
  callback_url: string;
  /** Heartbeat endpoint. Its reply says whether the job still wants this render. */
  progress_url?: string;
}

export interface RendererServerConfig {
  port: number;
  maxConcurrentRenders: number;
  hmacSecret: string;
  audioAssetsDir: string;
}

export function createRendererServer(config: RendererServerConfig) {
  let activeRenders = 0;
  const turns = new Turns(config.maxConcurrentRenders);

  const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (req.method === "GET" && req.url === "/health") {
        const ffmpegAvailable = await checkFfmpegAvailable();
        const chromiumAvailable = Boolean(detectBrowserExecutable());
        sendJson(res, 200, {
          status: "ok",
          ffmpeg_available: ffmpegAvailable,
          chromium_available: chromiumAvailable,
          active_renders: activeRenders,
          max_concurrent_renders: config.maxConcurrentRenders,
        });
        return;
      }

      if (req.method === "POST" && ROUTES.includes(req.url ?? "")) {
        const rawBody = await readRequestBody(req, MAX_BODY_BYTES);
        const signature = req.headers["x-motivebox-signature"];
        const sigHeader = Array.isArray(signature) ? signature[0] : signature;

        if (!verifyWebhookHeader(rawBody, sigHeader, config.hmacSecret)) {
          sendJson(res, 401, { code: "unauthorized", message: "invalid x-motivebox-signature" });
          return;
        }

        if (activeRenders >= config.maxConcurrentRenders * SHARED_BY) {
          sendJson(res, 429, {
            code: "busy",
            message: "renderer at max concurrency; retry shortly",
          });
          return;
        }

        if (req.url === "/clip" || req.url === "/cut" || req.url === "/splice") {
          activeRenders += 1;
          try {
            await (req.url === "/clip" ? answerClip : answerCut)(rawBody, res, turns, req.url);
          } finally {
            activeRenders = Math.max(0, activeRenders - 1);
          }
          return;
        }

        if (req.url === "/tools") {
          activeRenders += 1;
          try {
            await answerTools(rawBody, res, turns);
          } finally {
            activeRenders = Math.max(0, activeRenders - 1);
          }
          return;
        }

        if (req.url === "/speak" || req.url === "/sheet") {
          activeRenders += 1;
          try {
            await (req.url === "/speak" ? answerSpeech : answerSheet)(rawBody, res, turns);
          } finally {
            activeRenders = Math.max(0, activeRenders - 1);
          }
          return;
        }

        let payload: RenderJobPayload | SceneCheckRequest | StillRequest;
        try {
          payload = JSON.parse(rawBody.toString("utf8")) as typeof payload;
        } catch {
          sendJson(res, 400, { code: "validation_error", message: "invalid JSON body" });
          return;
        }

        const validation = validateSceneDocumentV1(payload.scene_document);
        if (!validation.valid) {
          sendJson(res, 400, {
            code: "validation_error",
            message: `invalid SceneDocumentV1: ${validation.errors.join("; ")}`,
          });
          return;
        }

        if (req.url === "/check") {
          activeRenders += 1;
          try {
            await answerCheck(payload, res, turns);
          } finally {
            activeRenders = Math.max(0, activeRenders - 1);
          }
          return;
        }
        if (req.url === "/still" && "design" in payload) {
          activeRenders += 1;
          try {
            await answerStill(payload, res, turns);
          } finally {
            activeRenders = Math.max(0, activeRenders - 1);
          }
          return;
        }
        if (!("job_id" in payload)) {
          sendJson(res, 400, { code: "validation_error", message: "job_id is missing" });
          return;
        }

        if (payload.preset && !RENDER_PRESETS.includes(payload.preset)) {
          sendJson(res, 400, { code: "validation_error", message: "unknown preset" });
          return;
        }

        activeRenders += 1;
        sendJson(res, 202, { status: "accepted", job_id: payload.job_id });

        void executeRenderPipeline(payload, config, turns)
          .catch((err: unknown) => {
            console.error("[renderer] unhandled pipeline error:", err);
          })
          .finally(() => {
            activeRenders = Math.max(0, activeRenders - 1);
          });
        return;
      }

      sendJson(res, 404, { code: "not_found", message: "route not found" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "internal error";
      sendJson(res, 500, { code: "internal_error", message: msg });
    }
  });

  return server;
}

async function sendFile(res: ServerResponse, type: string, file: string): Promise<void> {
  const { size } = await stat(file);
  res.writeHead(200, { "content-type": type, "content-length": size });
  await pipeline(createReadStream(file), res);
}

/** Answers with part of a recording. Stops working when the server hangs up. */
async function answerCut(
  rawBody: Buffer,
  res: ServerResponse,
  turns: Turns,
  route: string
): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-cut-"));
  try {
    const request = JSON.parse(rawBody.toString("utf8")) as CutRequest | SpliceRequest;
    const part = await turns.take(
      () =>
        route === "/splice"
          ? spliceRecording(request as SpliceRequest, workDir, gone.signal)
          : cutRecording(request, workDir, gone.signal),
      gone.signal
    );
    await sendFile(res, "audio/mpeg", part);
  } catch (err) {
    if (!gone.signal.aborted) throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Answers with a spoken text. Stops working when the server hangs up. */
async function answerSpeech(rawBody: Buffer, res: ServerResponse, turns: Turns): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-speech-"));
  try {
    const request = JSON.parse(rawBody.toString("utf8")) as SpeakRequest;
    sendJson(
      res,
      200,
      await turns.take(() => speakText(request, workDir, gone.signal), gone.signal)
    );
  } catch (err) {
    if (gone.signal.aborted) return;
    if (!(err instanceof Unspeakable)) throw err;
    sendJson(res, 422, { code: "unspeakable", message: err.message });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Answers with the packages that a scene imports, as one script. */
async function answerTools(rawBody: Buffer, res: ServerResponse, turns: Turns): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-tools-"));
  try {
    const request = JSON.parse(rawBody.toString("utf8")) as ToolsRequest;
    sendJson(
      res,
      200,
      await turns.take(() => packTools(request, workDir, gone.signal), gone.signal)
    );
  } catch (err) {
    if (!gone.signal.aborted) throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Answers with pictures of a clip. Stops working when the server hangs up. */
async function answerSheet(rawBody: Buffer, res: ServerResponse, turns: Turns): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-sheet-"));
  try {
    const request = JSON.parse(rawBody.toString("utf8")) as SheetRequest;
    const sheet = await turns.take(() => drawSheet(request, workDir, gone.signal), gone.signal);
    await sendFile(res, "image/jpeg", sheet);
  } catch (err) {
    if (!gone.signal.aborted) throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

async function answerStill(
  request: StillRequest,
  res: ServerResponse,
  turns: Turns
): Promise<void> {
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-still-"));
  try {
    const picture = await turns.take(() => drawThumbnail(request, workDir));
    await sendFile(res, "image/jpeg", picture);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** Answers with the converted file. Stops working when the server hangs up. */
async function answerClip(rawBody: Buffer, res: ServerResponse, turns: Turns): Promise<void> {
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-clip-"));
  try {
    const request = JSON.parse(rawBody.toString("utf8")) as ClipRequest;
    const clip = await turns.take(() => convertClip(request, workDir, gone.signal), gone.signal);
    await sendFile(res, "video/mp4", clip);
  } catch (err) {
    if (gone.signal.aborted) return;
    if (!(err instanceof UnreadableClip)) throw err;
    sendJson(res, 422, { code: "unreadable_clip", message: err.message });
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

async function answerCheck(
  request: SceneCheckRequest,
  res: ServerResponse,
  turns: Turns
): Promise<void> {
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-check-"));
  try {
    sendJson(res, 200, await turns.take(() => checkScene(request, workDir)));
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

async function executeRenderPipeline(
  payload: RenderJobPayload,
  config: RendererServerConfig,
  turns: Turns
): Promise<void> {
  const startedAt = Date.now();
  const workDir = await mkdtemp(path.join(WORK_ROOT, "motivebox-render-"));
  const heartbeat = startHeartbeat(payload, config.hmacSecret);

  try {
    const doc = payload.scene_document;
    const narrationUrl = payload.asset_urls[doc.audio.narration_asset_id];
    if (!narrationUrl) {
      throw new Error(`missing signed URL for narration asset ${doc.audio.narration_asset_id}`);
    }

    const narrationPath = path.join(workDir, "narration.mp3");
    await downloadToFile(narrationUrl, narrationPath);

    let bgmPath: string | undefined;
    if (doc.audio.bgm_asset_id && payload.asset_urls[doc.audio.bgm_asset_id]) {
      bgmPath = path.join(workDir, "bgm.mp3");
      await downloadToFile(payload.asset_urls[doc.audio.bgm_asset_id], bgmPath);
    }

    const finalMp4Path = path.join(workDir, "final.mp4");

    const videoParts = await renderSilentParts({
      sceneDocument: doc,
      assetUrls: payload.asset_urls,
      outputDir: workDir,
      trial: payload.preset === "720p_watermark",
      signal: heartbeat.signal,
      turns,
      // Mastering and upload take the last stretch.
      onProgress: (fraction) => heartbeat.report(fraction * 90),
    });
    heartbeat.report(92);

    const master = () =>
      masterVideoWithAudio({
        videoParts,
        narrationPath,
        bgmPath,
        audioAssetsDir: config.audioAssetsDir,
        sceneDocument: doc,
        outputMp4Path: finalMp4Path,
      });
    const mastered = await turns.take(master, heartbeat.signal);

    heartbeat.signal.throwIfAborted();
    heartbeat.report(97);

    // Read from disk while it is sent, because a long episode does not fit in memory.
    const finalFile = await openAsBlob(finalMp4Path, { type: "video/mp4" });

    await deliver("upload of the final MP4", () =>
      fetch(payload.output_upload_url, {
        method: "PUT",
        headers: { "content-type": "video/mp4" },
        body: finalFile,
      })
    );

    await postSigned(
      payload.callback_url,
      {
        job_id: payload.job_id,
        video_id: payload.video_id,
        video_version_id: payload.video_version_id ?? null,
        output_asset_id: payload.output_asset_id,
        status: "succeeded",
        resolution: payload.preset ?? "1080p_mp4",
        duration_ms: mastered.durationMs,
        render_duration_ms: Date.now() - startedAt,
        bytes: finalFile.size,
      },
      config.hmacSecret
    );
  } catch (err) {
    if (heartbeat.signal.aborted && !(heartbeat.signal.reason instanceof StuckExport)) {
      console.log(`[renderer] job ${payload.job_id} is no longer wanted; stopped`);
      return;
    }
    const problem = heartbeat.signal.aborted ? heartbeat.signal.reason : err;
    const errorMessage = problem instanceof Error ? problem.message : String(problem);
    await postSigned(
      payload.callback_url,
      {
        job_id: payload.job_id,
        video_id: payload.video_id,
        video_version_id: payload.video_version_id ?? null,
        output_asset_id: payload.output_asset_id,
        status: "failed",
        resolution: payload.preset ?? "1080p_mp4",
        duration_ms: 0,
        render_duration_ms: Date.now() - startedAt,
        bytes: 0,
        error_message: errorMessage,
      },
      config.hmacSecret
    ).catch((cbErr) => console.error("[renderer] failed to send failure callback:", cbErr));
  } finally {
    heartbeat.stop();
    await rm(workDir, { recursive: true, force: true });
    await tidyParts();
  }
}

/**
 * Reports progress every few seconds, which also keeps the job's lease alive during long renders.
 * Aborts `signal` once the server says the job was canceled or taken over.
 */
function startHeartbeat(payload: RenderJobPayload, secret: string) {
  const controller = new AbortController();
  let pct = 0;
  let movedAt = Date.now();
  const beat = async () => {
    // Without this a browser that hangs would keep the job alive for ever.
    if (Date.now() - movedAt > STUCK_MS) {
      controller.abort(new StuckExport());
      return;
    }
    if (!payload.progress_url) return;
    try {
      const resp = await postSigned(
        payload.progress_url,
        { job_id: payload.job_id, progress_pct: Math.round(pct) },
        secret,
        []
      );
      const body = (await resp.json()) as { active?: boolean };
      if (body.active === false) controller.abort();
    } catch (err) {
      // One missed heartbeat is harmless; the next one catches up.
      console.warn("[renderer] progress report failed:", err);
    }
  };
  const timer = setInterval(() => void beat(), PROGRESS_INTERVAL_MS);
  return {
    signal: controller.signal,
    report: (next: number) => {
      movedAt = Date.now();
      pct = Math.max(pct, Math.min(100, next));
    },
    stop: () => clearInterval(timer),
  };
}

async function downloadToFile(url: string, destPath: string): Promise<void> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`failed to download asset '${url}': HTTP ${resp.status}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  await writeFile(destPath, buf);
}

async function postSigned(
  url: string,
  body: Record<string, unknown>,
  secret: string,
  retryDelaysMs?: number[]
): Promise<Response> {
  const raw = Buffer.from(JSON.stringify(body), "utf8");
  const sig = signWebhookHeader(raw, secret);
  const send = () =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-motivebox-signature": sig },
      body: raw,
    });
  return deliver("callback", send, retryDelaysMs);
}

/** Waits out a server restart, so a finished render is not lost because nobody was listening. */
const DELIVERY_RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];

export async function deliver(
  what: string,
  send: () => Promise<Response>,
  retryDelaysMs: number[] = DELIVERY_RETRY_MS
): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    let problem: string;
    try {
      const resp = await send();
      if (resp.ok) return resp;
      problem = `HTTP ${resp.status}`;
      // The server understood and refused. Asking again changes nothing.
      if (resp.status < 500) throw new DeliveryRefused(`${what} failed: ${problem}`);
    } catch (err) {
      if (err instanceof DeliveryRefused) throw err;
      problem = err instanceof Error ? err.message : String(err);
    }
    const delay = retryDelaysMs[attempt];
    if (delay === undefined) throw new Error(`${what} failed: ${problem}`);
    console.warn(`[renderer] ${what} failed (${problem}); trying again in ${delay / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

class DeliveryRefused extends Error {}

class StuckExport extends Error {
  constructor() {
    super("the export stood still for 20 minutes and was ended");
  }
}

function readRequestBody(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

// Direct CLI entrypoint when executed via `node dist/server.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number.parseInt(process.env.PORT ?? "4001", 10);
  const maxConcurrentRenders = Math.max(
    1,
    Number.parseInt(process.env.MAX_CONCURRENT_RENDERS ?? "1", 10)
  );
  const hmacSecret = process.env.RENDERER_HMAC_SECRET ?? "";
  if (!hmacSecret) {
    console.error("RENDERER_HMAC_SECRET is required");
    process.exit(1);
  }
  const audioAssetsDir =
    process.env.AUDIO_ASSETS_DIR ?? path.resolve(__dirname, "../../../assets/audio");

  await mkdir(WORK_ROOT, { recursive: true });
  await clearAbandonedWork();

  const server = createRendererServer({
    port,
    maxConcurrentRenders,
    hmacSecret,
    audioAssetsDir,
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(
      `[motivebox-renderer] listening on :${port} (max_concurrent_renders=${maxConcurrentRenders})`
    );
  });
}
