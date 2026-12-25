import type { CustomScene } from "@motivebox/contracts";
import { CHANGE } from "./change.js";
import { SCALE } from "./scale.js";
import { STRUCTURE } from "./structure.js";

export interface GalleryScene extends CustomScene {
  id: string;
  name: string;
  /** When to use it, in a few words. */
  good_for: string;
}

/** Scenes that are ready to use. Their words, numbers and colors are controls. */
export const SCENE_GALLERY: GalleryScene[] = [...SCALE, ...CHANGE, ...STRUCTURE];
