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
  continueRender,
  delayRender,
  useCurrentFrame,
  useCurrentScale,
  useVideoConfig,
} from "remotion";
import type { QuickJSWASMModule } from "quickjs-emscripten-core";
import type { CustomScene, SceneSpec, StyleTokens, WordCue, World } from "@motivebox/contracts";
import { factsOf } from "./facts.js";
import { inspectCustomScene } from "./inspect.js";
import { FOOTAGE_LOOKS, FootageLookContext } from "../footageLook.js";
import { shotsOf } from "../motion.js";
import { Films } from "./films.js";
import { isOpenScene } from "./open/isOpen.js";
import { OpenSceneLayer } from "./open/OpenSceneLayer.js";
import { paintScene, type FilmFrame, type Painted } from "./paint.js";
import { CustomSceneProgram, loadSandbox } from "./sandbox.js";

/** What the renderer looks for in the messages of the page. */
export const CHECK_MARK = "[motivebox-check]";

export const paintedOn = new WeakMap<HTMLCanvasElement, Painted>();

/** What a custom scene shows right now, to find out what somebody clicked. */
export function paintedShapes(canvas: HTMLCanvasElement): Painted | undefined {
  return paintedOn.get(canvas);
}

export interface CustomSceneProps {
  scene: SceneSpec;
  custom: CustomScene;
  styleTokens: StyleTokens;
  words: readonly WordCue[];
  assetUrls: Record<string, string>;
  /** What the scenes of the episode share. */
  world?: World | null;
  /** The scene that was seen before this one, for a change of scene that the code draws. */
  before?: SceneSpec;
  /** Gets every picture that is painted. */
  onPicture?: (picture: HTMLCanvasElement | ImageBitmap) => void;
  /** Reports what is wrong with the scene to the console, for the renderer. */
  check?: boolean;
  onError: () => void;
}

export const CustomSceneLayer: React.FC<CustomSceneProps> = (props) =>
  isOpenScene(props.custom, props.world) ? (
    <OpenSceneLayer {...props} />
  ) : (
    <ShapeSceneLayer {...props} />
  );

/** A scene that only returns shapes. */
const ShapeSceneLayer: React.FC<CustomSceneProps> = ({
  scene,
  custom,
  styleTokens,
  words,
  assetUrls,
  world,
  before,
  onPicture,
  check = false,
  onError,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const shared = world?.code ?? "";
  const engine = useEngine(custom, styleTokens, shared);
  // No more pixels than the screen shows: a page of thumbnails would fill the memory of a phone.
  const shown = useCurrentScale({ dontThrowIfOutsideOfRemotion: true }) * window.devicePixelRatio;
  const scale = shown > 0.5 ? 1 : shown > 0.25 ? 0.5 : 0.25;

  const facts = useMemo(
    () => factsOf(custom, scene, words, styleTokens, { width, height }),
    [custom, scene, words, styleTokens, width, height]
  );
  const program = useProgram(engine, shared, custom.code, JSON.stringify(facts), onError);
  const grade = useGrade(scene);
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
    void inspectCustomScene(custom, facts, styleTokens, { world })
      .then((problems) => console.log(`${CHECK_MARK}${JSON.stringify(problems)}`))
      .finally(() => continueRender(waiting));
  }, [check, engine, custom, facts, styleTokens, world]);

  return (
    <AbsoluteFill>
      <Films
        uses={program?.films ?? []}
        {...{ scene, before, styleTokens, words, assetUrls, world }}
        onFrame={show}
      />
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

/** The look of the footage of a scene, as a CSS filter. */
export function useGrade(scene: SceneSpec): string | undefined {
  const look = useContext(FootageLookContext);
  return look && shotsOf(scene).some((clip) => clip.filmed) ? FOOTAGE_LOOKS[look] : undefined;
}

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
