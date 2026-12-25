import type { CSSProperties } from "react";
import type { TransitionKind } from "@motivebox/contracts";

const pct = (share: number) => `${(share * 100).toFixed(2)}%`;
/** 0 until `from`, 1 from `to` on. */
const part = (k: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (k - from) / (to - from)));

/** The scene that leaves, on top of the next one. `k` goes from 0 to 1. */
export function leaving(kind: TransitionKind, k: number, width: number): CSSProperties {
  if (k <= 0) return {};
  switch (kind) {
    case "cut":
      return {};
    case "crossfade":
      return { opacity: 1 - k };
    case "soft_wipe_left":
      return { clipPath: `inset(0 ${pct(k)} 0 0)` };
    case "soft_wipe_up":
      return { clipPath: `inset(0 0 ${pct(k)} 0)` };
    case "slide_left":
      return { transform: `translateX(${pct(-k)})` };
    case "slide_up":
      return { transform: `translateY(${pct(-k)})` };
    case "zoom_through":
      return {
        transform: `scale(${(1 + 2.4 * k * k).toFixed(4)})`,
        opacity: 1 - part(k, 0.35, 0.9),
      };
    case "whip":
      return { transform: `translateX(${pct(-1.1 * k)})`, filter: blurred(k, width) };
    case "iris":
      return { clipPath: `circle(${pct(0.75 * (1 - k))} at 50% 50%)` };
    case "flash":
      return { filter: `brightness(${(1 + 7 * k).toFixed(2)})`, opacity: 1 - part(k, 0.4, 0.8) };
    case "defocus":
      return { filter: `blur(${(width * 0.03 * k).toFixed(1)}px)`, opacity: 1 - part(k, 0.3, 1) };
    case "film_burn": {
      const hole = `radial-gradient(circle at 78% 22%, transparent ${pct(k * 1.4 - 0.12)}, #000 ${pct(k * 1.4 + 0.02)})`;
      return { maskImage: hole, WebkitMaskImage: hole };
    }
  }
}

/** The scene that comes, under the one that leaves. */
export function entering(kind: TransitionKind, k: number, width: number): CSSProperties {
  if (k >= 1) return {};
  switch (kind) {
    case "slide_left":
      return { transform: `translateX(${pct(1 - k)})` };
    case "slide_up":
      return { transform: `translateY(${pct(1 - k)})` };
    case "zoom_through":
      return { transform: `scale(${(0.7 + 0.3 * k).toFixed(4)})` };
    case "whip":
      return { transform: `translateX(${pct(1.1 * (1 - k))})`, filter: blurred(1 - k, width) };
    case "flash":
      return { filter: `brightness(${(1 + 4 * (1 - k)).toFixed(2)})` };
    case "defocus":
      return { filter: `blur(${(width * 0.03 * (1 - k)).toFixed(1)}px)` };
    default:
      return {};
  }
}

const blurred = (k: number, width: number) =>
  `blur(${(width * 0.016 * Math.sin(Math.PI * Math.min(1, Math.max(0, k)))).toFixed(1)}px)`;

/** The glowing edge of a film that burns through. */
export const burningEdge = (k: number): string => {
  const at = k * 1.4;
  return `radial-gradient(circle at 78% 22%, transparent ${pct(at - 0.1)}, #FFE9B0 ${pct(at)}, #FF8A2A ${pct(at + 0.05)}, #B3260099 ${pct(at + 0.12)}, transparent ${pct(at + 0.26)})`;
};
