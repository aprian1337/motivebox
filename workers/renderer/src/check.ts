import { readFile } from "node:fs/promises";
import path from "node:path";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import { detectBrowserExecutable, getBundle } from "./remotion-render.js";

/** The start of the message in which `CustomSceneLayer` lists what is wrong. */
const CHECK_MARK = "[motivebox-check]";
/** Parts of the scene that somebody gets to see. */
const MOMENTS = [0.02, 0.2, 0.4, 0.6, 0.8, 0.98];
/** The long side of the pictures, in pixels. */
const PICTURE_SIZE = 720;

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
  const chromiumOptions = { disableWebSecurity: false };
  const inputProps = {
    document: request.scene_document,
    assetUrls: request.asset_urls,
    checkCustom: true,
    sceneBefore: request.before,
  };
  let problems: string[] | null = null;
  const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions });
  try {
    const shared = { serveUrl, inputProps, browserExecutable, puppeteerInstance: browser };
    const composition = await selectComposition({ ...shared, id: "MotiveboxVideo" });
    const { width, height, durationInFrames } = composition;
    const pictures: string[] = [];
    for (const [i, moment] of MOMENTS.entries()) {
      const output = path.join(workDir, `still-${i}.jpeg`);
      await renderStill({
        ...shared,
        composition,
        chromiumOptions,
        output,
        // One look is enough.
        inputProps: { ...inputProps, checkCustom: i === 0 },
        frame: Math.min(durationInFrames - 1, Math.round(durationInFrames * moment)),
        imageFormat: "jpeg",
        jpegQuality: 80,
        scale: PICTURE_SIZE / Math.max(width, height),
        onBrowserLog: ({ text }) => {
          if (text.startsWith(CHECK_MARK)) problems = JSON.parse(text.slice(CHECK_MARK.length));
        },
      });
      pictures.push((await readFile(output)).toString("base64"));
    }
    if (!problems) throw new Error("the scene was drawn but not checked");
    return { problems, pictures };
  } finally {
    await browser.close({ silent: true });
  }
}
