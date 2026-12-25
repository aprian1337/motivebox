import type { QuickJSContext, QuickJSRuntime, QuickJSWASMModule } from "quickjs-emscripten-core";
import { PRELUDE } from "./prelude.js";

/**
 * Runs the code of a custom scene. AI writes that code, so it is treated as hostile: it lives in a
 * JavaScript engine of its own inside WebAssembly, which has no page, network, clock or files, and
 * only a string comes out. Memory and steps are counted, never timed, so every machine agrees on
 * whether a scene works.
 */

/** What a scene knows. Everything is a copy. */
export interface SceneFacts {
  w: number;
  h: number;
  /** Seconds. */
  dur: number;
  safe: { x: number; y: number; w: number; h: number };
  color: { bg: string; ink: string; accent: string; highlight: string };
  words: Array<{ word: string; start: number; end: number }>;
  /** What the creator can change, by key. */
  set: Record<string, string | number>;
}

export class CustomSceneError extends Error {}

/**
 * What all scenes share, in WebAssembly pages of 64 KB. The memory itself has this end, because the
 * limit that the engine offers per scene counts nothing in this build.
 */
const MEMORY_PAGES = { initial: 256, maximum: 1024 };
const STACK_BYTES = 256 * 1024;
/** The engine asks to go on after every ten thousand steps or so. */
const STEPS_TO_START = 1500;
const STEPS_PER_FRAME = 400;
const MAX_FRAME_CHARS = 1_500_000;

let engine: Promise<QuickJSWASMModule> | null = null;

/** Three quarters of a megabyte, so only an episode with a custom scene loads it. */
export function loadSandbox(): Promise<QuickJSWASMModule> {
  engine ??= Promise.all([
    import("quickjs-emscripten-core"),
    import("@jitl/quickjs-singlefile-browser-release-sync"),
  ])
    .then(([core, variant]) =>
      core.newQuickJSWASMModuleFromVariant(
        core.newVariant(variant.default, { wasmMemory: new WebAssembly.Memory(MEMORY_PAGES) })
      )
    )
    .catch((err: unknown) => {
      engine = null;
      throw err;
    });
  return engine;
}

export class CustomSceneProgram {
  private runtime: QuickJSRuntime;
  private vm: QuickJSContext;
  private stepsLeft = STEPS_TO_START;

  constructor(module: QuickJSWASMModule, code: string, facts: SceneFacts) {
    this.runtime = module.newRuntime();
    this.runtime.setMaxStackSize(STACK_BYTES);
    this.runtime.setInterruptHandler(() => --this.stepsLeft < 0);
    this.vm = this.runtime.newContext();
    try {
      this.run(
        `const scene = JSON.parse(${JSON.stringify(JSON.stringify(facts))});
         (function freeze(o) { Object.values(o).forEach((v) => v && typeof v === "object" && freeze(v)); Object.freeze(o); })(scene);
         Math.random = () => { throw new Error("use rand(seed) instead of Math.random()"); };
         Date = undefined;
         ${PRELUDE}`,
        "motivebox"
      );
      this.run(code, "scene");
      if (this.run("typeof draw", "motivebox") !== "function") {
        throw new CustomSceneError("the scene has no function draw(t)");
      }
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  /** The shapes of the moment `t`, in seconds from the start of the scene. Nothing is checked yet. */
  frame(t: number): unknown {
    this.stepsLeft = STEPS_PER_FRAME;
    const json = this.run(`JSON.stringify(draw(${Number(t.toFixed(4))}))`, "frame");
    if (typeof json !== "string") throw new CustomSceneError("draw(t) returned nothing");
    if (json.length > MAX_FRAME_CHARS) throw new CustomSceneError("draw(t) returned too much");
    return JSON.parse(json);
  }

  dispose(): void {
    if (this.vm.alive) this.vm.dispose();
    if (this.runtime.alive) this.runtime.dispose();
  }

  private run(code: string, file: string): unknown {
    const result = this.vm.evalCode(code, `${file}.js`);
    if (result.error) {
      const error = this.vm.dump(result.error) as { message?: string; stack?: string } | string;
      result.error.dispose();
      const message = typeof error === "string" ? error : (error.message ?? "it stopped");
      const line = typeof error === "string" ? null : error.stack?.match(/scene\.js:(\d+)/)?.[1];
      const known = message === "interrupted" ? "it takes too long" : message;
      throw new CustomSceneError(`${known}${line ? ` (line ${line})` : ""}`.slice(0, 300));
    }
    const value: unknown = this.vm.dump(result.value);
    result.value.dispose();
    return value;
  }
}
