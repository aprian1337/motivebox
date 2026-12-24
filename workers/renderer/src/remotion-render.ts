import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, renderMedia, selectComposition } from "@remotion/renderer";
import type { SceneDocumentV1 } from "@motivebox/contracts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** On a small server: how many browser tabs draw at once, and how much memory video clips may take. */
const TABS = Number(process.env.RENDER_TABS) || null;
const CACHE_BYTES = Number(process.env.RENDER_CACHE_MB) * 1024 * 1024 || null;
let bundling: Promise<string> | null = null;

export function detectBrowserExecutable(): string | undefined {
  if (process.env.CHROME_EXECUTABLE_PATH && existsSync(process.env.CHROME_EXECUTABLE_PATH)) {
    return process.env.CHROME_EXECUTABLE_PATH;
  }
  for (const candidate of [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ]) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function getServeUrl(): Promise<string> {
  // Share one bundle between concurrent renders, but let a failed attempt be retried.
  bundling ??= bundleComposition().catch((err: unknown) => {
    bundling = null;
    throw err;
  });
  return bundling;
}

function bundleComposition(): Promise<string> {
  const entryPoint = path.resolve(
    __dirname,
    "../../../packages/compositions/src/remotion-entry.tsx"
  );
  return bundle({
    entryPoint,
    outDir: "/tmp/motivebox-remotion-bundle",
    webpackOverride: (config) => ({
      ...config,
      resolve: {
        ...config.resolve,
        extensionAlias: {
          ...config.resolve?.extensionAlias,
          ".js": [".ts", ".tsx", ".js"],
          ".mjs": [".mts", ".mjs"],
        },
      },
    }),
  });
}

/**
 * Renders a silent H.264 MP4 from a validated `SceneDocumentV1` via `@remotion/renderer`.
 * Audio is mastered separately via FFmpeg (`audio-master.ts`) for deterministic -14 LUFS loudness.
 */
export async function renderSilentVideo(opts: {
  sceneDocument: SceneDocumentV1;
  assetUrls: Record<string, string>;
  outputPath: string;
  /** A trial export: 720p with the Motivebox mark on it. */
  trial?: boolean;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}): Promise<void> {
  const serveUrl = await getServeUrl();
  const browserExecutable = detectBrowserExecutable();
  const inputProps = {
    document: opts.sceneDocument,
    assetUrls: opts.assetUrls,
    includeAudioPreview: false,
    watermark: opts.trial ?? false,
  };

  const { cancelSignal, cancel } = makeCancelSignal();
  opts.signal?.addEventListener("abort", cancel, { once: true });

  const composition = await selectComposition({
    serveUrl,
    id: "MotiveboxVideo",
    inputProps,
    browserExecutable,
  });

  opts.signal?.throwIfAborted();
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    // Both canvases are 1080 on their short side.
    scale: opts.trial ? 2 / 3 : 1,
    muted: true,
    concurrency: TABS,
    offthreadVideoCacheSizeInBytes: CACHE_BYTES,
    outputLocation: opts.outputPath,
    inputProps,
    browserExecutable,
    cancelSignal,
    onProgress: ({ progress }) => opts.onProgress?.(progress),
    chromiumOptions: {
      disableWebSecurity: false,
    },
  });
}
