import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import type { SceneDocumentV1 } from "@motivebox/contracts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let cachedServeUrl: string | null = null;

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
  if (cachedServeUrl) {
    return cachedServeUrl;
  }
  const entryPoint = path.resolve(
    __dirname,
    "../../../packages/compositions/src/remotion-entry.tsx"
  );
  cachedServeUrl = await bundle({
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
  return cachedServeUrl;
}

/**
 * Renders a silent H.264 MP4 from a validated `SceneDocumentV1` via `@remotion/renderer`.
 * Audio is mastered separately via FFmpeg (`audio-master.ts`) for deterministic -14 LUFS loudness.
 */
export async function renderSilentVideo(opts: {
  sceneDocument: SceneDocumentV1;
  assetUrls: Record<string, string>;
  outputPath: string;
}): Promise<void> {
  const serveUrl = await getServeUrl();
  const browserExecutable = detectBrowserExecutable();
  const inputProps = {
    document: opts.sceneDocument,
    assetUrls: opts.assetUrls,
    includeAudioPreview: false,
  };

  const composition = await selectComposition({
    serveUrl,
    id: "MotiveboxVideo",
    inputProps,
    browserExecutable,
  });

  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    muted: true,
    outputLocation: opts.outputPath,
    inputProps,
    browserExecutable,
    chromiumOptions: {
      disableWebSecurity: false,
    },
  });
}
