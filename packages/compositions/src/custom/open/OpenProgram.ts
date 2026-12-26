import type { CustomScene, StyleTokens, World } from "@motivebox/contracts";
import { CustomSceneError } from "../errors.js";
import { readFilms, type FilmUse, type SceneFacts } from "../sandbox.js";
import { fontFilesFor } from "./fontFiles.js";
import { toolsOf } from "./isOpen.js";
import type { FromPage, OpenDraw, OpenDrawn, OpenStart } from "./messages.js";
import { PAGE_CODE } from "./page.generated.js";

/**
 * What the page may do: run what it was given. It has no address of its own (`sandbox` without
 * `allow-same-origin`), so it cannot read cookies, storage or the page around it, and this policy
 * leaves it nothing to load from or send to.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' blob: data:",
  "style-src 'unsafe-inline'",
  "img-src blob: data:",
  "media-src blob: data:",
  "font-src blob: data:",
  "connect-src blob: data:",
  "worker-src blob: data:",
  "form-action 'none'",
].join("; ");
const PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>html,body{margin:0;overflow:hidden;background:transparent}</style><body><script>${PAGE_CODE}</script>`;

/** A graphics card in software needs its time. */
const START_MS = 90_000;
const DRAW_MS = 60_000;

/** What is said about a page that was taken away before it answered. */
export const CLOSED = "closed";
let count = 0;

const packages = new Map<string, Promise<string>>();

/** The packages of a scene, which many scenes of an episode share. */
function loadTools(id: string, url: string): Promise<string> {
  const known = packages.get(id);
  if (known) return known;
  const loading = fetch(url).then((answer) => {
    if (!answer.ok) throw new CustomSceneError("the packages of the scene did not load");
    return answer.text();
  });
  packages.set(id, loading);
  loading.catch(() => packages.delete(id));
  return loading;
}

export interface OpenSceneOptions {
  custom: CustomScene;
  facts: SceneFacts;
  style: StyleTokens;
  world?: World | null;
  assetUrls: Record<string, string>;
  grade?: string;
}

/** The code of an open scene, running in a page of its own inside `holder`. */
export class OpenProgram {
  readonly id = (count += 1);
  private last = 0;
  private answers = new Map<
    number,
    { resolve: (drawn: OpenDrawn) => void; reject: (err: Error) => void }
  >();
  private gone = false;

  private constructor(
    readonly page: HTMLIFrameElement,
    private port: MessagePort,
    readonly films: FilmUse[],
    /** What libraries complained about while they were set up. */
    readonly complaints: string[]
  ) {
    port.onmessage = ({ data }: MessageEvent<OpenDrawn>) => {
      const waiting = this.answers.get(data.id);
      this.answers.delete(data.id);
      if (data.problem !== undefined) {
        waiting?.reject(new CustomSceneError(String(data.problem).slice(0, 600)));
      } else {
        waiting?.resolve(data);
      }
    };
  }

  static async start(holder: HTMLElement, options: OpenSceneOptions): Promise<OpenProgram> {
    const { custom, facts, style, world, assetUrls, grade } = options;
    const used = toolsOf(custom, world);
    const url = used && assetUrls[used.asset_id];
    if (used && !url) throw new CustomSceneError("the packages of the scene are missing");
    const code = custom.code;
    const words = code + (world?.code ?? "") + JSON.stringify(facts);
    const [tools, fonts] = await Promise.all([
      used && url ? loadTools(used.asset_id, url) : "",
      fontFilesFor([style.font_display, style.font_body], words),
    ]);

    const page = document.createElement("iframe");
    page.sandbox.add("allow-scripts");
    page.tabIndex = -1;
    page.setAttribute("aria-hidden", "true");
    page.style.cssText = `position:absolute;left:0;top:0;width:${facts.w}px;height:${facts.h}px;border:0;opacity:0;pointer-events:none;color-scheme:normal;`;
    page.srcdoc = PAGE;
    const loaded = new Promise((resolve) => page.addEventListener("load", resolve, { once: true }));
    holder.append(page);
    try {
      await inTime(loaded, START_MS);
      const { port1, port2 } = new MessageChannel();
      const answer = new Promise<FromPage>((resolve) => {
        port1.onmessage = ({ data }: MessageEvent<FromPage>) => resolve(data);
      });
      const given: OpenStart = { facts, style, world: world?.code ?? "", code, tools, fonts, grade };
      // It was sent somewhere else, where there is nothing to answer.
      const left = new Promise<never>((_, reject) =>
        page.addEventListener("load", () => reject(new CustomSceneError("it left its own page")))
      );
      left.catch(() => {});
      if (!page.contentWindow) throw new CustomSceneError("the scene was taken away");
      page.contentWindow.postMessage(given, "*", [port2]);
      const ready = await inTime(Promise.race([answer, left]), START_MS);
      if (!ready.ready) throw new CustomSceneError(String(ready.problem).slice(0, 600));
      return new OpenProgram(page, port1, readFilms(ready.films, facts), ready.complaints);
    } catch (err) {
      page.remove();
      throw err;
    }
  }

  /** Shows the moment `t`, in seconds from the start of the scene. */
  draw(wanted: Omit<OpenDraw, "id">): Promise<OpenDrawn> {
    if (this.gone) return Promise.reject(new CustomSceneError(CLOSED));
    const id = (this.last += 1);
    const answer = new Promise<OpenDrawn>((resolve, reject) => {
      this.answers.set(id, { resolve, reject });
    });
    this.port.postMessage({ ...wanted, id } satisfies OpenDraw);
    return inTime(answer, DRAW_MS);
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.port.close();
    this.page.remove();
    for (const { reject } of this.answers.values()) reject(new CustomSceneError(CLOSED));
    this.answers.clear();
  }
}

function inTime<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new CustomSceneError("it takes too long")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
