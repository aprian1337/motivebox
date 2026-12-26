import { readFile } from "node:fs/promises";
import path from "node:path";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import { browserOptions, detectBrowserExecutable, FRAME_MS, getBundle } from "./remotion-render.js";

/** The start of the message in which `CustomSceneLayer` lists what is wrong. */
const CHECK_MARK = "[motivebox-check]";
/** Parts of the scene that somebody gets to see. */
const MOMENTS = [0.02, 0.2, 0.4, 0.6, 0.8, 0.98];
/** The long side of the pictures, in pixels. */
const PICTURE_SIZE = 720;
/** Code with a loop that never ends would stop the page for good. */
const STUCK_MS = 170_000;
const STUCK: SceneCheck = {
  problems: ["The program fails: it takes too long. Look for a loop that does not end."],
  pictures: [],
};

export interface SceneCheckRequest {
  /** An episode with one scene, which has code of its own. */
  scene_document: SceneDocumentV1;
  asset_urls: Record<string, string>;
  /** The scene that is seen before it, for a change of scene that its code draws. */
  before?: SceneSpec;
}

export interface SceneCheck {
  /** What to fix, for whoever wrote the scene. Empty when it can be shown. */
  problems: string[];
  /** JPEG pictures of the scene from start to end, in base64. */
  pictures: string[];
}

/** Plays one custom scene in the browser that exports use, looks for mistakes and takes pictures. */
export async function checkScene(request: SceneCheckRequest, workDir: string): Promise<SceneCheck> {
  const { serveUrl } = await getBundle();
  const browserExecutable = detectBrowserExecutable();
  const { scenes, world } = request.scene_document;
  const all = request.before ? [request.before, ...scenes] : scenes;
  const chromiumOptions = browserOptions(all, world);
  const inputProps = {
    document: request.scene_document,
    assetUrls: request.asset_urls,
    checkCustom: true,
    sceneBefore: request.before,
  };
  let problems: string[] | null = null;
  const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions });
  const play = async (): Promise<SceneCheck> => {
    const shared = { serveUrl, inputProps, browserExecutable, puppeteerInstance: browser };
    const composition = await selectComposition({ ...shared, id: "MotiveboxVideo" });
    const { width, height, durationInFrames } = composition;
    const pictures: string[] = [];
    for (const [i, moment] of MOMENTS.entries()) {
      const output = path.join(workDir, `still-${i}.jpeg`);
      await renderStill({
        ...shared,
        // One look is enough. What the composition was chosen with wins over `inputProps`.
        composition: { ...composition, props: { ...composition.props, checkCustom: i === 0 } },
        chromiumOptions,
        output,
        frame: Math.min(durationInFrames - 1, Math.round(durationInFrames * moment)),
        imageFormat: "jpeg",
        jpegQuality: 80,
        timeoutInMilliseconds: FRAME_MS,
        scale: PICTURE_SIZE / Math.max(width, height),
        onBrowserLog: ({ text }) => {
          if (text.startsWith(CHECK_MARK)) problems = JSON.parse(text.slice(CHECK_MARK.length));
        },
      });
      pictures.push((await readFile(output)).toString("base64"));
    }
    if (!problems) throw new Error("the scene was drawn but not checked");
    return { problems, pictures };
  };
  let timer: NodeJS.Timeout | undefined;
  const stuck = new Promise<SceneCheck>((resolve) => {
    timer = setTimeout(() => resolve(STUCK), STUCK_MS);
  });
  try {
    const playing = play().catch((error: Error) => {
      // A picture that never came, after `FRAME_MS`.
      if (error.name === "TimeoutError") return STUCK;
      throw error;
    });
    // Once the browser is gone nobody waits for it any more.
    playing.catch(() => {});
    return await Promise.race([playing, stuck]);
  } finally {
    clearTimeout(timer);
    await browser.close({ silent: true });
  }
}
