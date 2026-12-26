import type { StyleTokens } from "@motivebox/contracts";
import type { Painted } from "../paint.js";
import type { SceneFacts } from "../sandbox.js";

export interface FontFile {
  family: string;
  weight: string;
  style: string;
  range: string;
  data: ArrayBuffer;
}

/** What the page of an open scene gets before it runs anything. It gets nothing else, ever. */
export interface OpenStart {
  facts: SceneFacts;
  style: StyleTokens;
  world: string;
  code: string;
  /** The packages that the code imports, as one script. */
  tools: string;
  fonts: FontFile[];
  /** Colors every film the same way, as a CSS filter. */
  grade?: string;
}

export interface OpenDraw {
  id: number;
  /** Seconds from the start of the scene. */
  t: number;
  /** New pictures of the films, by their number. */
  pictures: Record<number, ImageBitmap>;
  /** Also gives back the picture, at this share of its size. */
  snapshot?: number;
  withoutText?: boolean;
}

export interface OpenDrawn {
  id: number;
  problem?: string;
  painted?: Painted;
  picture?: ImageBitmap;
  /** The picture shows everything. Else there is something in the page that only a browser can draw. */
  whole?: boolean;
  /** What libraries complained about since the last picture, such as a shader that does not compile. */
  complaints?: string[];
}

export type FromPage =
  | { ready: true; films: string; complaints: string[] }
  | { ready: false; problem: string };
