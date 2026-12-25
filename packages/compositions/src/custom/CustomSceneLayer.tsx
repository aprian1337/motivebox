import React, {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AbsoluteFill,
  Freeze,
  Img,
  OffthreadVideo,
  Sequence,
  continueRender,
  delayRender,
  useCurrentFrame,
  useCurrentScale,
  useVideoConfig,
} from "remotion";
import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import type { CustomScene, SceneSpec, StyleTokens, WordCue } from "@motivebox/contracts";
import { factsOf } from "./facts.js";
import { inspectCustomScene } from "./inspect.js";
import { FOOTAGE_LOOKS, FootageLookContext } from "../footageLook.js";
import { msToFrames, shotsOf } from "../motion.js";
import { paintScene, type FilmFrame, type Painted } from "./paint.js";
import { CustomSceneProgram, loadSandbox, type FilmUse } from "./sandbox.js";

/** What the renderer looks for in the messages of the page. */
export const CHECK_MARK = "[motivebox-check]";

const paintedOn = new WeakMap<HTMLCanvasElement, Painted>();

/** What a custom scene shows right now, to find out what somebody clicked. */
export function paintedShapes(canvas: HTMLCanvasElement): Painted | undefined {
  return paintedOn.get(canvas);
}

interface Props {
  scene: SceneSpec;
  custom: CustomScene;
  styleTokens: StyleTokens;
  words: readonly WordCue[];
  assetUrls: Record<string, string>;
  /** The code that the scenes of the episode share. */
  world?: string;
  /** The scene that was seen before this one, for a change of scene that the code draws. */
  before?: SceneSpec;
  /** Gets every picture that is painted. */
  onPicture?: (canvas: HTMLCanvasElement) => void;
  /** Reports what is wrong with the scene to the console, for the renderer. */
  check?: boolean;
  onError: () => void;
}

export const CustomSceneLayer: React.FC<Props> = ({
  scene,
  custom,
  styleTokens,
  words,
  assetUrls,
  world = "",
  before,
  onPicture,
  check = false,
  onError,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useEngine(custom, styleTokens, world);
  // No more pixels than the screen shows: a page of thumbnails would fill the memory of a phone.
  const shown = useCurrentScale({ dontThrowIfOutsideOfRemotion: true }) * window.devicePixelRatio;
  const scale = shown > 0.5 ? 1 : shown > 0.25 ? 0.5 : 0.25;

  const facts = useMemo(
    () => factsOf(custom, scene, words, styleTokens, { width, height }),
    [custom, scene, words, styleTokens, width, height]
  );
  const program = useProgram(engine, world, custom.code, JSON.stringify(facts), onError);
  const clips = shotsOf(scene);
  const look = useContext(FootageLookContext);
  const filmed = clips.some((clip) => clip.filmed);
  const grade = filmed && look ? FOOTAGE_LOOKS[look] : undefined;
  const frames = useRef<Array<FilmFrame | undefined>>([]);

  const paint = useCallback(() => {
    const target = canvas.current;
    const ctx = target?.getContext("2d");
    if (!target || !ctx || !program) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    try {
      const film = (i: number) => {
        const use = program.films[i];
        return use && frame / fps >= use.from - 0.02 ? frames.current[i] : undefined;
      };
      paintedOn.set(
        target,
        paintScene(ctx, program.frame(frame / fps), { style: styleTokens, film, grade })
      );
      onPicture?.(target);
    } catch (err) {
      console.warn(`[custom scene ${scene.scene_id}]`, err);
      onError();
    }
  }, [program, frame, fps, scale, styleTokens, grade, scene.scene_id, onError, onPicture]);
  useLayoutEffect(paint, [paint]);
  // A film hands over its picture when it has loaded, which is after the first try to paint.
  const latest = useRef(paint);
  latest.current = paint;
  const show = useCallback((i: number, picture: FilmFrame) => {
    frames.current[i] = picture;
    latest.current();
  }, []);

  useEffect(() => {
    if (!check || !engine) return;
    const waiting = delayRender("Checking the scene");
    void inspectCustomScene(custom, facts, styleTokens, world)
      .then((problems) => console.log(`${CHECK_MARK}${JSON.stringify(problems)}`))
      .finally(() => continueRender(waiting));
  }, [check, engine, custom, facts, styleTokens, world]);

  return (
    <AbsoluteFill>
      {(program?.films ?? []).map((use, i) => {
        if (use.n === 0) {
          return (
            <PictureBefore
              key={i}
              index={i}
              seconds={use.until}
              scene={before}
              {...{ styleTokens, words, assetUrls, world }}
              onFrame={show}
            />
          );
        }
        const clip = clips[use.n - 1];
        const url = clip && assetUrls[clip.asset_id];
        return url ? (
          <FilmSource
            key={i}
            index={i}
            use={use}
            url={url}
            still={Boolean(clip.still)}
            onFrame={show}
          />
        ) : null;
      })}
      <canvas
        ref={canvas}
        data-custom-scene={scene.scene_id}
        width={Math.round(width * scale)}
        height={Math.round(height * scale)}
        style={{ width, height, position: "absolute" }}
      />
    </AbsoluteFill>
  );
};

const nothing = () => {};

/** Paints the end of the scene before out of sight. What no code drew is a plain color. */
const PictureBefore: React.FC<
  Pick<Props, "styleTokens" | "words" | "assetUrls" | "world"> & {
    index: number;
    seconds: number;
    scene?: SceneSpec;
    onFrame: (index: number, frame: FilmFrame) => void;
  }
> = ({ index, seconds, scene, onFrame, ...shared }) => {
  const { fps, width, height } = useVideoConfig();
  const give = useCallback(
    (image: HTMLCanvasElement) =>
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
  if (still) return <Img src={url} style={UNSEEN} onLoad={(e) => give(e.currentTarget)} />;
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

/** The sandbox and the type, which a canvas does not wait for by itself. */
function useEngine(
  custom: CustomScene,
  style: StyleTokens,
  world: string
): QuickJSWASMModule | null {
  const [engine, setEngine] = useState<QuickJSWASMModule | null>(null);
  const [waiting] = useState(() => delayRender("Loading the scene engine"));
  // Some letters live in a font file of their own.
  const letters = [...new Set(world + custom.code + JSON.stringify(custom.controls))]
    .sort()
    .join("");
  const { font_display, font_body } = style;
  useEffect(() => {
    let gone = false;
    const faces = [font_display, font_body].map((face) =>
      document.fonts.load(`600 48px ${face}`, letters)
    );
    void Promise.all([loadSandbox(), Promise.allSettled(faces)]).then(
      ([loaded]) => {
        if (!gone) setEngine(loaded);
      },
      (err: unknown) => {
        console.error("[custom scene] the engine did not load", err);
        continueRender(waiting);
      }
    );
    return () => {
      gone = true;
    };
  }, [letters, font_display, font_body, waiting]);
  // After the first picture, not before it.
  useEffect(() => {
    if (engine) continueRender(waiting);
  }, [engine, waiting]);
  useEffect(() => () => continueRender(waiting), [waiting]);
  return engine;
}

function useProgram(
  engine: QuickJSWASMModule | null,
  world: string,
  code: string,
  facts: string,
  onError: () => void
): CustomSceneProgram | null {
  const [program, setProgram] = useState<CustomSceneProgram | null>(null);
  useLayoutEffect(() => {
    if (!engine) return;
    let made: CustomSceneProgram;
    try {
      made = new CustomSceneProgram(engine, code, JSON.parse(facts), world);
    } catch (err) {
      console.warn("[custom scene]", err);
      onError();
      return;
    }
    setProgram(made);
    return () => {
      setProgram(null);
      made.dispose();
    };
  }, [engine, world, code, facts, onError]);
  return program;
}
