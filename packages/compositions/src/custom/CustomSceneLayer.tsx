import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AbsoluteFill,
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
import { paintScene, type Painted } from "./paint.js";
import { CustomSceneProgram, loadSandbox } from "./sandbox.js";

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
  /** Reports what is wrong with the scene to the console, for the renderer. */
  check?: boolean;
  onError: () => void;
}

export const CustomSceneLayer: React.FC<Props> = ({
  scene,
  custom,
  styleTokens,
  words,
  check = false,
  onError,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useEngine(custom, styleTokens);
  // No more pixels than the screen shows: a page of thumbnails would fill the memory of a phone.
  const shown = useCurrentScale({ dontThrowIfOutsideOfRemotion: true }) * window.devicePixelRatio;
  const scale = shown > 0.5 ? 1 : shown > 0.25 ? 0.5 : 0.25;

  const facts = useMemo(
    () => factsOf(custom, scene, words, styleTokens, { width, height }),
    [custom, scene, words, styleTokens, width, height]
  );
  const program = useProgram(engine, custom.code, JSON.stringify(facts), onError);

  useLayoutEffect(() => {
    const target = canvas.current;
    const ctx = target?.getContext("2d");
    if (!target || !ctx || !program) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    try {
      paintedOn.set(target, paintScene(ctx, program.frame(frame / fps), { style: styleTokens }));
    } catch (err) {
      console.warn(`[custom scene ${scene.scene_id}]`, err);
      onError();
    }
  }, [program, frame, fps, scale, styleTokens, scene.scene_id, onError]);

  useEffect(() => {
    if (!check || !engine) return;
    const waiting = delayRender("Checking the scene");
    void inspectCustomScene(custom, facts, styleTokens)
      .then((problems) => console.log(`${CHECK_MARK}${JSON.stringify(problems)}`))
      .finally(() => continueRender(waiting));
  }, [check, engine, custom, facts, styleTokens]);

  return (
    <AbsoluteFill>
      <canvas
        ref={canvas}
        data-custom-scene={scene.scene_id}
        width={Math.round(width * scale)}
        height={Math.round(height * scale)}
        style={{ width, height }}
      />
    </AbsoluteFill>
  );
};

/** The sandbox and the type, which a canvas does not wait for by itself. */
function useEngine(custom: CustomScene, style: StyleTokens): QuickJSWASMModule | null {
  const [engine, setEngine] = useState<QuickJSWASMModule | null>(null);
  const [waiting] = useState(() => delayRender("Loading the scene engine"));
  // Some letters live in a font file of their own.
  const letters = [...new Set(custom.code + JSON.stringify(custom.controls))].sort().join("");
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
  code: string,
  facts: string,
  onError: () => void
): CustomSceneProgram | null {
  const [program, setProgram] = useState<CustomSceneProgram | null>(null);
  useLayoutEffect(() => {
    if (!engine) return;
    let made: CustomSceneProgram;
    try {
      made = new CustomSceneProgram(engine, code, JSON.parse(facts));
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
  }, [engine, code, facts, onError]);
  return program;
}
