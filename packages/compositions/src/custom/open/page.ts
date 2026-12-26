/**
 * Runs inside the page of an open scene, before the code of the scene. `scripts/page.mjs` packs this
 * file into a string. The page has no address, no network and no way to the page around it, so the
 * code may use whatever a browser and the packages it brings can do.
 */
import { paintScene, type Painted, type PaintedText } from "../paint.js";
import { PRELUDE } from "../prelude.js";
import type { FromPage, OpenDraw, OpenDrawn, OpenStart } from "./messages.js";

type Draw = (t: number) => unknown;

const EPOCH = Date.UTC(2025, 0, 1);
const RESERVED =
  /^(?:arguments|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|eval|export|extends|false|finally|for|function|if|implements|import|in|instanceof|interface|let|new|null|package|private|protected|public|return|static|super|switch|this|throw|true|try|typeof|var|void|while|with|yield)$/;
const MAX_COMPLAINTS = 4;

let now = 0;
let seed = 1;
let waiting = new Map<number, FrameRequestCallback>();
let asked = 0;
let settingUp = true;
const complaints: string[] = [];
/** The files that the code came from, by the address the browser knows them by. */
const files = new Map<string, string>();

/** The time of a page is the time of the scene, so that a library with a clock of its own keeps to it. */
function ownTime(): void {
  const RealDate = Date;
  performance.now = () => now;
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args: unknown[]) =>
      Reflect.construct(target, args.length > 0 ? args : [EPOCH + now]) as Date,
    apply: () => new RealDate(EPOCH + now).toString(),
    get: (target, key) =>
      key === "now" ? () => EPOCH + now : (Reflect.get(target, key) as unknown),
  });
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let h = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    h = (h + Math.imul(h ^ (h >>> 7), 61 | h)) ^ h;
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
  window.requestAnimationFrame = (callback) => {
    asked += 1;
    waiting.set(asked, callback);
    // Some libraries wait for a frame before they are ready.
    if (settingUp) setTimeout(nextFrame);
    return asked;
  };
  window.cancelAnimationFrame = (id) => void waiting.delete(id);
  Object.defineProperty(window, "devicePixelRatio", { get: () => 1 });
}

function nextFrame(): void {
  const due = waiting;
  waiting = new Map();
  for (const callback of due.values()) callback(now);
}

/** The one way out that the policy of the page does not close. */
function closeCalls(): void {
  for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel"]) {
    Object.defineProperty(window, name, { value: undefined });
  }
}

/** A picture of a WebGL canvas can be taken after it was drawn. */
function keepDrawings(): void {
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const original = HTMLCanvasElement.prototype.getContext as (
    this: HTMLCanvasElement,
    kind: string,
    options?: object
  ) => RenderingContext | null;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    kind: string,
    options?: object
  ) {
    const kept = kind.includes("webgl") ? { ...options, preserveDrawingBuffer: true } : options;
    return original.call(this, kind, kept);
  } as typeof HTMLCanvasElement.prototype.getContext;
}

function listenForComplaints(): void {
  const complain = (...parts: unknown[]) => {
    if (complaints.length >= MAX_COMPLAINTS) return;
    const words = parts.map((part) => (part instanceof Error ? part.message : String(part)));
    complaints.push(words.join(" ").replace(/\s+/g, " ").slice(0, 400));
  };
  console.error = complain;
  window.addEventListener("error", (e) => complain(e.message));
  window.addEventListener("unhandledrejection", (e) => {
    complain(e.reason);
    e.preventDefault();
  });
}

/** The words of an error, with the line of the code it is about. */
function wordsOf(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? (err.stack ?? "") : "";
  for (const [address, name] of files) {
    const line = stack.split(`${address}:`)[1]?.match(/^\d+/)?.[0];
    if (line) return `${message} (line ${line}${name === "world" ? " of the world" : ""})`;
  }
  return message;
}

function script(code: string): void {
  const element = document.createElement("script");
  element.textContent = code;
  document.head.append(element);
  element.remove();
}

/** Lets `import` find the packages, which came along as one script. */
function offerTools(tools: string): void {
  if (!tools) return;
  script(tools);
  const found = (globalThis as { __tools?: Record<string, Record<string, unknown>> }).__tools ?? {};
  const imports: Record<string, string> = {};
  for (const [name, all] of Object.entries(found)) {
    const names = Object.keys(all).filter((key) => /^[\w$]+$/.test(key) && !/^\d/.test(key));
    const lines = names
      .filter((key) => !RESERVED.test(key))
      .map((key) => `export const ${key} = all.${key};`);
    const source = `const all = globalThis.__tools[${JSON.stringify(name)}];\n${lines.join("\n")}\nexport default "default" in all ? all.default : all;`;
    imports[name] = addressOf(source);
  }
  const map = document.createElement("script");
  map.type = "importmap";
  map.textContent = JSON.stringify({ imports });
  document.head.append(map);
}

const addressOf = (source: string) =>
  URL.createObjectURL(new Blob([source], { type: "text/javascript" }));

function load(source: string, name: string): Promise<Record<string, unknown>> {
  const address = addressOf(source);
  files.set(address, name);
  return import(/* webpackIgnore: true */ /* @vite-ignore */ address) as Promise<
    Record<string, unknown>
  >;
}

/** What the world defines on its outermost level, which is what its scenes may call. */
const definedIn = (code: string) => [
  ...new Set(
    [...code.matchAll(/^(?:export\s+)?(?:async\s+)?(?:function\*?|const|let|var|class)\s+([\w$]+)/gm)].map(
      ([, name]) => name
    )
  ),
];

const inPage = <T>(expression: string) => new Function(`return (${expression});`)() as T;

async function start(given: OpenStart): Promise<{ films: string; draw: DrawPicture }> {
  const { facts, style, grade } = given;
  ownTime();
  keepDrawings();
  closeCalls();
  listenForComplaints();
  await Promise.allSettled(
    given.fonts.map(({ family, weight, style: slant, range, data }) => {
      const face = new FontFace(family, data, {
        weight,
        style: slant,
        ...(range ? { unicodeRange: range } : {}),
      });
      document.fonts.add(face);
      return face.load();
    })
  );

  const size = `position:absolute;left:0;top:0;width:${facts.w}px;height:${facts.h}px;overflow:hidden;`;
  const stage = document.createElement("div");
  stage.style.cssText = `${size}color:${style.text_primary};font-family:${style.font_body};`;
  const front = document.createElement("canvas");
  [front.width, front.height] = [facts.w, facts.h];
  front.style.cssText = `${size}pointer-events:none;`;
  document.body.append(stage, front);

  const pictures: HTMLCanvasElement[] = [];
  const latest: ImageBitmap[] = [];
  const paint = (target: unknown, shapes: unknown) => {
    const ctx =
      target instanceof HTMLCanvasElement || target instanceof OffscreenCanvas
        ? (target.getContext("2d") as CanvasRenderingContext2D | null)
        : (target as CanvasRenderingContext2D);
    if (!ctx) throw new Error("paint() needs a canvas for 2D");
    return paintScene(ctx, shapes, { style, film: filmNow, grade, withoutText: hideText });
  };
  let hideText = false;
  const filmNow = (i: number) => {
    const use = uses[i];
    const image = latest[i];
    return image && use && now / 1000 >= use.from - 0.02
      ? { image, width: image.width, height: image.height }
      : undefined;
  };
  /** A canvas that always shows a film as it is now, for a texture. */
  const picture = ({ film }: { film: number }, width = 1280, height = 720) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [width, height];
    pictures[film] = canvas;
    return canvas;
  };
  Object.assign(globalThis, { paint, picture });

  script(`const scene = JSON.parse(${JSON.stringify(JSON.stringify(facts))});
    (function freeze(o) { Object.values(o).forEach((v) => v && typeof v === "object" && freeze(v)); Object.freeze(o); })(scene);
    ${PRELUDE}`);
  offerTools(given.tools);
  if (given.world) {
    const names = definedIn(given.world);
    await load(`${given.world}\n;Object.assign(globalThis, { ${names.join(", ")} });`, "world");
  }
  const made = await load(
    `${given.code}\n;export const __draw = typeof draw === "function" ? draw : null;`,
    "scene"
  );
  let draw = made.__draw as Draw | null;
  if (typeof made.default === "function") {
    const setup = made.default as (given: object) => unknown;
    const answer = await setup({ stage, scene: inPage("scene"), paint, picture });
    const found =
      typeof answer === "function" ? answer : (answer as { draw?: unknown } | undefined)?.draw;
    if (typeof found !== "function") {
      throw new Error("the function that is exported has to return the function draw(t)");
    }
    draw = found as Draw;
  }
  if (!draw) throw new Error("export default a function that returns draw(t)");
  const uses = inPage<Array<{ from: number }>>("(__drawing = true, __films)");
  settingUp = false;
  const play = draw;

  return {
    films: JSON.stringify(uses),
    draw: async (wanted) => {
      now = Math.max(0, wanted.t) * 1000;
      seed = Math.round(now * 7) + 1;
      hideText = Boolean(wanted.withoutText);
      for (const [i, image] of Object.entries(wanted.pictures)) latest[Number(i)] = image;
      pictures.forEach((canvas, i) => cover(canvas, filmNow(i)?.image, grade));
      nextFrame();
      const shapes = await play(Number(wanted.t.toFixed(4)));
      const ctx = front.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, front.width, front.height);
      const painted: Painted = Array.isArray(shapes)
        ? paint(ctx, shapes)
        : { texts: [], named: [], nodes: 0 };
      for (const animation of document.getAnimations()) {
        animation.pause();
        animation.currentTime = now;
      }
      painted.texts.push(...textsIn(stage, style.text_primary));
      return {
        painted,
        ...(wanted.snapshot
          ? { picture: snapshot(stage, front, facts, wanted.snapshot), whole: onlyCanvases(stage) }
          : {}),
      };
    },
  };
}

type DrawPicture = (wanted: OpenDraw) => Promise<Omit<OpenDrawn, "id">>;

/** Fills a canvas with a picture and keeps its proportions. */
function cover(canvas: HTMLCanvasElement, image?: ImageBitmap, grade?: string): void {
  const ctx = canvas.getContext("2d");
  if (!ctx || !image) return;
  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  const [w, h] = [image.width * scale, image.height * scale];
  ctx.filter = grade ?? "none";
  ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
}

function eachText(root: Element, visit: (element: Element, words: string, box: DOMRect) => void) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = node.textContent?.trim();
    const element = node.parentElement;
    if (!words || !element || element.closest("style,script,title,defs")) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) visit(element, words, box);
  }
}

/** The type that the code put into the page itself, in the form of the type that we paint. */
function textsIn(stage: Element, ink: string): PaintedText[] {
  const texts: PaintedText[] = [];
  eachText(stage, (element, words, { left, top, right, bottom }) => {
    let alpha = 1;
    for (let at: Element | null = element; at && at !== stage; at = at.parentElement) {
      const { opacity, visibility } = getComputedStyle(at);
      alpha *= visibility === "hidden" ? 0 : Number(opacity);
    }
    const { fontSize } = getComputedStyle(element);
    texts.push({ words, left, top, right, bottom, alpha, size: parseFloat(fontSize), color: ink });
  });
  return texts;
}

const PLAIN = new Set(["rgba(0, 0, 0, 0)", "transparent"]);

function onlyCanvases(stage: Element): boolean {
  return [...stage.querySelectorAll("*")].every((element) => {
    if (element instanceof HTMLCanvasElement) return true;
    if (!(element instanceof HTMLElement) || element.matches("img,video,iframe")) {
      return element.matches("style,script");
    }
    if ([...element.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) return false;
    const { backgroundColor, backgroundImage } = getComputedStyle(element);
    return PLAIN.has(backgroundColor) && backgroundImage === "none";
  });
}

function snapshot(
  stage: HTMLElement,
  front: HTMLCanvasElement,
  { w, h }: { w: number; h: number },
  scale: number
): ImageBitmap {
  const canvas = new OffscreenCanvas(Math.round(w * scale), Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.scale(canvas.width / w, canvas.height / h);
  const behind = getComputedStyle(stage).backgroundColor;
  if (!PLAIN.has(behind)) {
    ctx.fillStyle = behind;
    ctx.fillRect(0, 0, w, h);
  }
  for (const each of [...stage.querySelectorAll("canvas"), front]) {
    const { left, top, width, height } = each.getBoundingClientRect();
    if (each.width === 0 || each.height === 0) continue;
    const { opacity, filter, mixBlendMode } = getComputedStyle(each);
    ctx.globalAlpha = Number(opacity);
    ctx.filter = filter;
    ctx.globalCompositeOperation =
      mixBlendMode === "normal" ? "source-over" : (mixBlendMode as GlobalCompositeOperation);
    ctx.drawImage(each, left, top, width, height);
  }
  return canvas.transferToImageBitmap();
}

window.addEventListener(
  "message",
  ({ data, ports: [port] }: MessageEvent<OpenStart>) => {
    const say = (message: FromPage | OpenDrawn, moved: Transferable[] = []) =>
      port.postMessage(message, moved);
    start(data).then(
      ({ films, draw }) => {
        port.onmessage = ({ data: wanted }: MessageEvent<OpenDraw>) => {
          draw(wanted).then(
            (drawn) =>
              say(
                { id: wanted.id, ...drawn, complaints: complaints.splice(0) },
                drawn.picture ? [drawn.picture] : []
              ),
            (err: unknown) => say({ id: wanted.id, problem: wordsOf(err) })
          );
        };
        say({ ready: true, films, complaints: complaints.splice(0) });
      },
      (err: unknown) => {
        const more = complaints.length > 0 ? ` (${complaints.join("; ")})` : "";
        say({ ready: false, problem: wordsOf(err) + more });
      }
    );
  },
  { once: true }
);
