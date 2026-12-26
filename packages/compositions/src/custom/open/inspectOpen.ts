import { difference, flat, hardToRead, SHRUNK, standIn, textProblems } from "../inspect.js";
import type { Painted } from "../paint.js";
import { OpenProgram, type OpenSceneOptions } from "./OpenProgram.js";

/** Fewer than for shapes: a picture in 3D takes a server without a graphics card half a second. */
const MOMENTS = 12;
/** An episode has some two thousand pictures, so one that takes longer holds up the export for hours. */
const SLOW_MS = 700;

interface Moment {
  painted: Painted;
  picture?: ImageBitmap;
  whole: boolean;
}
type DrawMoment = (t: number, options?: { withoutText?: boolean }) => Promise<Moment>;

/** Plays an open scene out of sight, with something in place of its footage. */
export async function playOpenScene<T>(
  options: OpenSceneOptions,
  watch: (draw: DrawMoment, complaints: Set<string>) => Promise<T>,
  snapshot?: number
): Promise<T> {
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;";
  document.body.append(holder);
  let program: OpenProgram | null = null;
  try {
    program = await OpenProgram.start(holder, options);
    const { films } = program;
    const complaints = new Set(program.complaints);
    const film = standIn();
    const draw: DrawMoment = async (t, { withoutText } = {}) => {
      const pictures: Record<number, ImageBitmap> = {};
      for (const i of films.keys()) {
        pictures[i] = await createImageBitmap(film(t).image as ImageBitmapSource);
      }
      const drawn = await program!.draw({ t, pictures, withoutText, snapshot });
      drawn.complaints?.forEach((words) => complaints.add(words));
      return {
        painted: drawn.painted ?? { texts: [], named: [], nodes: 0 },
        picture: drawn.picture,
        whole: Boolean(drawn.whole),
      };
    };
    return await watch(draw, complaints);
  } finally {
    program?.dispose();
    holder.remove();
  }
}

/** The same as `inspectCustomScene`, for a scene that brings its own tools. */
export async function inspectOpenScene(options: OpenSceneOptions): Promise<string[]> {
  const { custom, facts, style } = options;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(facts.w / SHRUNK);
  canvas.height = Math.round(facts.h / SHRUNK);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  const pixels = ({ picture }: Moment) => {
    ctx.fillStyle = style.surface_color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (picture) ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };
  const times = Array.from({ length: MOMENTS }, (_, i) => ((facts.dur + 0.4) * i) / (MOMENTS - 1));

  const watch = async (draw: DrawMoment, complaints: Set<string>) => {
    const problems = new Set<string>();
    const seen: Painted[] = [];
    let still = 0;
    let measured = true;
    const took: number[] = [];
    let before: Uint8ClampedArray | null = null;
    let third: Uint8ClampedArray | null = null;
    for (const [i, t] of times.entries()) {
      const since = performance.now();
      const moment = await draw(t);
      took.push(performance.now() - since);
      seen.push(moment.painted);
      // Something that only a browser can draw is seen in the pictures, not measured here.
      measured &&= moment.whole;
      if (!measured) continue;
      const now = pixels(moment);
      if (before && difference(before, now) < 0.0002 && t <= facts.dur) still += 1;
      if (i === 0 && flat(now)) {
        problems.add(
          "The first frame is empty. Start with a composed picture that begins to move."
        );
      }
      if (i === MOMENTS / 2 && flat(now)) problems.add("The scene is empty halfway through.");
      if (i === 3) third = now;
      before = now;
    }
    const usual = took.sort((a, b) => a - b)[MOMENTS / 2];
    if (usual > SLOW_MS) {
      problems.add(
        `One picture takes ${(usual / 1000).toFixed(1)} s to draw, and it has to be under ${SLOW_MS / 1000} s without a graphics card. Draw 3D on a canvas of two thirds of the size and let CSS enlarge it, leave out antialiasing when there are passes after it, and use fewer passes, lights with shadows and vertices.`
      );
    }
    if (measured && still > MOMENTS * 0.6) {
      problems.add("Almost nothing moves. Keep something alive during the whole scene.");
    }
    if (measured && third && difference(third, pixels(await draw(times[3]))) > 0.004) {
      problems.add(
        "draw(t) gives a different picture for the same t after other moments were drawn. Work out every position from t alone: no steps that add up from call to call. Run a simulation to its end once, before draw, and keep its states."
      );
    }
    for (const problem of textProblems(seen, times[1], custom, facts)) problems.add(problem);
    if (measured) {
      for (const share of [0.15, 0.5, 0.8]) {
        const i = Math.floor(MOMENTS * share);
        const texts = seen[i].texts.filter((text) => text.alpha > 0.8);
        if (texts.length === 0) continue;
        pixels(await draw(times[i], { withoutText: true }));
        for (const problem of hardToRead(ctx, texts)) problems.add(problem);
      }
    }
    for (const words of complaints) problems.add(`The browser complains: ${words}`);
    return [...problems].slice(0, 12);
  };
  try {
    return await playOpenScene(options, watch, 1 / SHRUNK);
  } catch (err) {
    return [`The program fails: ${err instanceof Error ? err.message : String(err)}`];
  }
}
