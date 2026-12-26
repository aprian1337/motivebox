import type { QuickJSContext, QuickJSRuntime, QuickJSWASMModule } from "quickjs-emscripten-core";
import { CustomSceneError } from "./errors.js";
import { PRELUDE } from "./prelude.js";

/**
 * Runs the code of a custom scene that only uses our own shapes. AI writes that code, so it is treated as hostile: it lives in a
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
  /** `by` is the character who says it in a story, or null for a narrator. */
  words: Array<{ word: string; start: number; end: number; by: string | null }>;
  /** When the scene starts in the episode, so that what all scenes share moves on through a cut. */
  start: number;
  /** The footage of the scene, in order. */
  clips: Array<{ seconds: number; still: boolean }>;
  /** What the creator can change, by key. */
  set: Record<string, string | number>;
}

/** One use of a clip: which one, when it is seen, and from which second of it. */
export interface FilmUse {
  /** Counted from 1. Zero is the scene before this one. */
  n: number;
  from: number;
  until: number;
  start: number;
  rate: number;
  /** The second of the scene at which it stands still. */
  hold: number | null;
}
const MAX_FILMS = 12;

export { CustomSceneError };

/**
 * What all scenes share, in WebAssembly pages of 64 KB. The memory itself has this end, because the
 * limit that the engine offers per scene counts nothing in this build.
 */
const MEMORY_PAGES = { initial: 256, maximum: 1024 };
const STACK_BYTES = 256 * 1024;
/** The engine asks to go on after every ten thousand steps or so. */
const STEPS_TO_START = 2500;
const STEPS_PER_FRAME = 900;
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
  readonly films: FilmUse[];

  /** `world` is the code that all scenes of the episode share. */
  constructor(module: QuickJSWASMModule, code: string, facts: SceneFacts, world = "") {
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
      if (world) this.run(world, "world");
      // In a place of its own, so that its names may be the same as ours. The lines keep their numbers.
      this.run(
        `globalThis.__draw = (() => { ${code}
        ; return typeof draw === "function" ? draw : null; })(); 0`,
        "scene"
      );
      if (this.run("typeof __draw", "motivebox") !== "function") {
        throw new CustomSceneError("the scene has no function draw(t)");
      }
      this.films = readFilms(
        this.run("__drawing = true; JSON.stringify(__films)", "motivebox"),
        facts
      );
    } catch (err) {
      this.dispose();
      throw err;
    }
  }

  /** The shapes of the moment `t`, in seconds from the start of the scene. Nothing is checked yet. */
  frame(t: number): unknown {
    this.stepsLeft = STEPS_PER_FRAME;
    const json = this.run(`JSON.stringify(__draw(${Number(t.toFixed(4))}))`, "frame");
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
      const at = typeof error === "string" ? null : error.stack?.match(/(scene|world)\.js:(\d+)/);
      const known = message === "interrupted" ? "it takes too long" : message;
      throw new CustomSceneError(
        `${known}${at ? ` (line ${at[2]}${at[1] === "world" ? " of the world" : ""})` : ""}`.slice(
          0,
          300
        )
      );
    }
    const value: unknown = this.vm.dump(result.value);
    result.value.dispose();
    return value;
  }
}

/** Nothing from the sandbox is trusted, so every number gets a place it can be in. */
export function readFilms(json: unknown, facts: SceneFacts): FilmUse[] {
  const given = JSON.parse(typeof json === "string" ? json : "[]") as Array<
    Record<string, unknown>
  >;
  if (given.length > MAX_FILMS) throw new CustomSceneError(`at most ${MAX_FILMS} films in a scene`);
  const end = facts.dur + 1;
  const num = (value: unknown, otherwise: number, lo: number, hi: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(hi, Math.max(lo, value))
      : otherwise;
  return given.map((film) => {
    const n = film.n === 0 ? 0 : num(film.n, 1, 1, Math.max(1, facts.clips.length));
    const clip = n > 0 ? facts.clips[n - 1] : undefined;
    const from = num(film.from, 0, 0, end);
    const start = num(film.start, 0, 0, Math.max(0, (clip?.seconds ?? 0) - 0.2));
    const rate = num(film.rate, 1, 0.1, 4);
    // A clip that is over stands still instead of going black.
    const over = clip && !clip.still ? from + (clip.seconds - start - 0.12) / rate : end;
    const hold = Math.min(over, num(film.hold, end, from, end));
    return {
      n,
      from,
      until: num(film.until, end, from, end),
      start,
      rate,
      hold: hold < end ? hold : null,
    };
  });
}
