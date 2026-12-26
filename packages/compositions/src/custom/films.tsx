import React, { useCallback, useLayoutEffect } from "react";
import { Freeze, Img, OffthreadVideo, Sequence, useVideoConfig } from "remotion";
import type { SceneSpec } from "@motivebox/contracts";
import { msToFrames, shotsOf } from "../motion.js";
import { CustomSceneLayer, type CustomSceneProps } from "./CustomSceneLayer.js";
import type { FilmFrame } from "./paint.js";
import type { FilmUse } from "./sandbox.js";

/** Plays everything that the code of a scene shows of films, out of sight, and hands over the pictures. */
export const Films: React.FC<
  Pick<CustomSceneProps, "scene" | "styleTokens" | "words" | "assetUrls" | "world" | "before"> & {
    uses: readonly FilmUse[];
    onFrame: (index: number, frame: FilmFrame) => void;
  }
> = ({ uses, scene, before, onFrame, ...shared }) => {
  const clips = shotsOf(scene);
  return uses.map((use, i) => {
    if (use.n === 0) {
      return (
        <PictureBefore
          key={i}
          index={i}
          seconds={use.until}
          scene={before}
          {...shared}
          onFrame={onFrame}
        />
      );
    }
    const clip = clips[use.n - 1];
    const url = clip && shared.assetUrls[clip.asset_id];
    return url ? (
      <FilmSource
        key={i}
        index={i}
        use={use}
        url={url}
        still={Boolean(clip.still)}
        onFrame={onFrame}
      />
    ) : null;
  });
};

const nothing = () => {};

/** Paints the end of the scene before out of sight. What no code drew is a plain color. */
const PictureBefore: React.FC<
  Pick<CustomSceneProps, "styleTokens" | "words" | "assetUrls" | "world"> & {
    index: number;
    seconds: number;
    scene?: SceneSpec;
    onFrame: (index: number, frame: FilmFrame) => void;
  }
> = ({ index, seconds, scene, onFrame, ...shared }) => {
  const { fps, width, height } = useVideoConfig();
  const give = useCallback(
    (image: HTMLCanvasElement | ImageBitmap) =>
      onFrame(index, { image, width: image.width, height: image.height }),
    [index, onFrame]
  );
  const { custom } = scene ?? {};
  const { surface_color } = shared.styleTokens;
  useLayoutEffect(() => {
    if (custom) return;
    const plain = document.createElement("canvas");
    [plain.width, plain.height] = [Math.round(width / 40), Math.round(height / 40)];
    const ctx = plain.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = surface_color;
    ctx.fillRect(0, 0, plain.width, plain.height);
    give(plain);
  }, [custom, surface_color, width, height, give]);
  if (!scene || !custom) return null;
  const length = msToFrames(scene.duration_ms, fps);
  return (
    <Sequence from={-length} durationInFrames={length + Math.ceil(seconds * fps) + 1} layout="none">
      <div style={{ position: "absolute", inset: 0, opacity: 0 }}>
        <CustomSceneLayer
          {...shared}
          scene={scene}
          custom={custom}
          onPicture={give}
          onError={nothing}
        />
      </div>
    </Sequence>
  );
};

const UNSEEN: React.CSSProperties = { position: "absolute", width: 2, height: 2, opacity: 0 };

/** Plays one use of a clip out of sight, for the canvas to draw. */
const FilmSource: React.FC<{
  index: number;
  use: FilmUse;
  url: string;
  still: boolean;
  onFrame: (index: number, frame: FilmFrame) => void;
}> = ({ index, use, url, still, onFrame }) => {
  const { fps } = useVideoConfig();
  const at = (seconds: number) => Math.round(seconds * fps);
  const give = useCallback(
    (image: CanvasImageSource) => {
      const video = image instanceof HTMLVideoElement;
      if (video && image.readyState < 2) return;
      const [width, height] = video
        ? [image.videoWidth, image.videoHeight]
        : image instanceof HTMLImageElement
          ? [image.naturalWidth, image.naturalHeight]
          : image instanceof VideoFrame
            ? [image.displayWidth, image.displayHeight]
            : [Number(image.width), Number(image.height)];
      onFrame(index, { image, width, height });
    },
    [index, onFrame]
  );
  if (still) {
    return (
      <Img
        src={url}
        crossOrigin="anonymous"
        style={UNSEEN}
        onLoad={(e) => give(e.currentTarget)}
      />
    );
  }
  const holds = use.hold === null ? null : Math.max(0, at(use.hold) - at(use.from));
  return (
    <Sequence
      from={at(use.from)}
      durationInFrames={Math.max(1, at(use.until) - at(use.from))}
      premountFor={fps}
      style={{ pointerEvents: "none" }}
    >
      <Freeze frame={holds ?? 0} active={(frame) => holds !== null && frame >= holds}>
        <OffthreadVideo
          src={url}
          trimBefore={at(use.start)}
          playbackRate={use.rate}
          muted
          pauseWhenBuffering
          onVideoFrame={give}
          style={UNSEEN}
        />
      </Freeze>
    </Sequence>
  );
};
