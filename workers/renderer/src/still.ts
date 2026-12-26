import path from "node:path";
import { renderStill, selectComposition } from "@remotion/renderer";
import { msToStartFrame, type ThumbnailDesign } from "@motivebox/compositions";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { browserOptions, detectBrowserExecutable, FRAME_MS, getBundle } from "./remotion-render.js";

export interface StillRequest {
  /** An episode with the one scene that the thumbnail shows. */
  scene_document: SceneDocumentV1;
  asset_urls: Record<string, string>;
  design: ThumbnailDesign;
}

/** Draws a thumbnail as a JPEG in the size of the episode. */
export async function drawThumbnail(request: StillRequest, workDir: string): Promise<string> {
  const { serveUrl } = await getBundle();
  const shared = {
    serveUrl,
    browserExecutable: detectBrowserExecutable(),
    chromiumOptions: browserOptions(request.scene_document.scenes, request.scene_document.world),
    timeoutInMilliseconds: FRAME_MS,
    inputProps: {
      document: request.scene_document,
      assetUrls: request.asset_urls,
      design: request.design,
    },
  };
  const composition = await selectComposition({ ...shared, id: "MotiveboxThumbnail" });
  const output = path.join(workDir, "thumbnail.jpeg");
  await renderStill({
    ...shared,
    composition,
    output,
    frame: Math.min(
      composition.durationInFrames - 1,
      msToStartFrame(request.design.at_ms, composition.fps)
    ),
    imageFormat: "jpeg",
    jpegQuality: 92,
  });
  return output;
}
