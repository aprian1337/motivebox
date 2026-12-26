import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, openBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import { isOpenScene } from "@motivebox/compositions";
import type { SceneDocumentV1, SceneSpec, World } from "@motivebox/contracts";
import { keepPart, splitIntoParts, takePart } from "./parts.js";
import type { Turns } from "./turns.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** On a small server: how many browser tabs draw at once, and how much memory video clips may take. */
const TABS = Number(process.env.RENDER_TABS) || null;
const CACHE_BYTES = Number(process.env.RENDER_CACHE_MB) * 1024 * 1024 || null;
let bundling: Promise<Bundle> | null = null;

interface Bundle {
  serveUrl: string;
  /** Changes with the code that draws the scenes. */
  version: string;
}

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

export async function getBundle(): Promise<Bundle> {
  // Share one bundle between concurrent renders, but let a failed attempt be retried.
  bundling ??= bundleComposition().catch((err: unknown) => {
    bundling = null;
    throw err;
  });
  return bundling;
}

async function bundleComposition(): Promise<Bundle> {
  const entryPoint = path.resolve(
    __dirname,
    "../../../packages/compositions/src/remotion-entry.tsx"
  );
  const serveUrl = await bundle({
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
  await closeFrames(path.join(serveUrl, "index.html"));
  const hash = createHash("sha256");
  for (const name of (await readdir(serveUrl)).sort()) {
    if (name.endsWith(".js")) hash.update(await readFile(path.join(serveUrl, name)));
  }
  return { serveUrl, version: hash.digest("hex") };
}

/**
 * The page of an open scene has no address and may load nothing, but a browser would still let it
 * go to another address. This page forbids that, so nothing can be asked of the network it is in.
 */
async function closeFrames(file: string): Promise<void> {
  const page = await readFile(file, "utf8");
  const policy = `<meta http-equiv="Content-Security-Policy" content="frame-src 'none'">`;
  const closed = page.replace(/<head[^>]*>/i, (head) => head + policy);
  if (closed === page) throw new Error("the page that draws the scenes has no head");
  await writeFile(file, closed);
}

/** How long one frame may take. A scene in 3D is slow without a graphics card. */
export const FRAME_MS = 120_000;

/** What the browser draws with. Only 3D needs a graphics card, and software stands in for it. */
export const browserOptions = (scenes: readonly SceneSpec[], world?: World | null) => ({
  disableWebSecurity: false,
  gl: scenes.some(({ custom }) => custom && isOpenScene(custom, world)) ? ("swangle" as const) : null,
});

/**
 * Renders the picture of a validated `SceneDocumentV1` as silent H.264 files that follow each other.
 * Parts that were rendered before are used again, so a small change or a second attempt after a
 * failure costs only what is new. Audio is mastered separately (`audio-master.ts`).
 */
export async function renderSilentParts(opts: {
  sceneDocument: SceneDocumentV1;
  assetUrls: Record<string, string>;
  outputDir: string;
  /** A trial export: 720p with the Motivebox mark on it. */
  trial?: boolean;
  signal?: AbortSignal;
  /** Other work may go between two parts. */
  turns: Turns;
  onProgress?: (fraction: number) => void;
}): Promise<string[]> {
  const { serveUrl, version } = await getBundle();
  const browserExecutable = detectBrowserExecutable();
  const { scenes, world } = opts.sceneDocument;
  const chromiumOptions = browserOptions(scenes, world);
  const inputProps = {
    document: opts.sceneDocument,
    assetUrls: opts.assetUrls,
    includeAudioPreview: false,
    watermark: opts.trial ?? false,
  };

  const { cancelSignal, cancel } = makeCancelSignal();
  opts.signal?.addEventListener("abort", cancel, { once: true });
  /** A browser for one turn, so that a waiting export takes no memory. */
  const turn = <T>(work: (browser: Awaited<ReturnType<typeof openBrowser>>) => Promise<T>) =>
    opts.turns.take(async () => {
      const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions });
      try {
        return await work(browser);
      } finally {
        await browser.close({ silent: true });
      }
    }, opts.signal);
  try {
    const composition = await turn((browser) =>
      selectComposition({
        serveUrl,
        id: "MotiveboxVideo",
        inputProps,
        browserExecutable,
        puppeteerInstance: browser,
      })
    );
    const total = composition.durationInFrames;
    const parts = splitIntoParts(opts.sceneDocument, total, [version, opts.trial ?? false]);
    const files = parts.map((_, i) => path.join(opts.outputDir, `part-${i}.mp4`));
    const reused = await Promise.all(parts.map((part, i) => takePart(part.key, files[i])));
    let done = parts.reduce((sum, part, i) => sum + (reused[i] ? part.to - part.from : 0), 0);
    console.log(
      `[renderer] ${parts.length} parts, ${reused.filter(Boolean).length} of them already rendered`
    );
    for (const [i, part] of parts.entries()) {
      if (reused[i]) continue;
      const frames = part.to - part.from;
      await turn((browser) =>
        renderMedia({
          composition,
          serveUrl,
          codec: "h264",
          frameRange: [part.from, part.to - 1],
          // Both canvases are 1080 on their short side.
          scale: opts.trial ? 2 / 3 : 1,
          muted: true,
          concurrency: TABS,
          timeoutInMilliseconds: FRAME_MS,
          offthreadVideoCacheSizeInBytes: CACHE_BYTES,
          outputLocation: files[i],
          inputProps,
          browserExecutable,
          puppeteerInstance: browser,
          cancelSignal,
          onProgress: ({ progress }) => opts.onProgress?.((done + frames * progress) / total),
          chromiumOptions,
        })
      );
      done += frames;
      await keepPart(part.key, files[i]);
    }
    return files;
  } finally {
    opts.signal?.removeEventListener("abort", cancel);
  }
}
