/**
 * What a custom scene can call, evaluated inside the sandbox before the scene itself. It is plain
 * JavaScript in a string because it never runs outside. The functions only describe shapes:
 * `paint.ts` draws them. The guide for whoever writes a scene is `custom_scene_guide.md` in
 * `motivebox-core`, keep the two together.
 */
export const PRELUDE = `"use strict";
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, k) => a + (b - a) * k;
const map = (v, a, b, c, d) => (a === b ? d : c + (d - c) * clamp((v - a) / (b - a)));
const ease = {
  linear: (k) => clamp(k),
  in: (k) => clamp(k) ** 3,
  out: (k) => 1 - (1 - clamp(k)) ** 3,
  inOut: (k) => ((k = clamp(k)), k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  back: (k) => ((k = clamp(k)), 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2),
  elastic: (k) =>
    ((k = clamp(k)), k === 0 || k === 1 ? k : 2 ** (-9 * k) * Math.sin((k * 8 - 0.75) * (TAU / 3)) + 1),
};
/** 0 before start, 1 after start + length. */
const step = (t, start, length = 0.6, by = "out") => ease[by](length > 0 ? (t - start) / length : t >= start ? 1 : 0);
const rand = (seed) => {
  let h = Math.imul((seed * 1000) ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, seed = 0) => {
  const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f);
  return lerp(rand(i + seed * 57.13), rand(i + 1 + seed * 57.13), k) * 2 - 1;
};
const channels = (hex) => {
  const c = scene.color[hex] || hex;
  const s = c.length === 4 ? c.slice(1).split("").map((x) => x + x).join("") : c.slice(1, 7);
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
const mix = (a, b, k) => {
  const from = channels(a), to = channels(b);
  return "#" + from.map((v, i) => Math.round(lerp(v, to[i], clamp(k))).toString(16).padStart(2, "0")).join("");
};
const fade = (color, alpha) =>
  mix(color, color, 0) + Math.round(clamp(alpha) * 255).toString(16).padStart(2, "0");
const plain = (word) => word.toLowerCase().replace(/[^\\p{L}\\p{N}]/gu, "");
/** The second at which a word is said, or \`otherwise\` when it is not in this scene. */
const at = (word, otherwise = 0, nth = 1) => {
  const said = scene.words.filter((w) => plain(w.word) === plain(word))[nth - 1];
  return said ? said.start : otherwise;
};
const linear = (x1, y1, x2, y2, colors) => ({ linear: [x1, y1, x2, y2], colors });
const radial = (x, y, r, colors) => ({ radial: [x, y, r], colors });
const rect = (x, y, w, h, style) => ({ ...style, k: "rect", at: [x, y, w, h] });
const circle = (x, y, r, style) => ({ ...style, k: "ellipse", at: [x, y, r, r] });
const ellipse = (x, y, rx, ry, style) => ({ ...style, k: "ellipse", at: [x, y, rx, ry] });
const arc = (x, y, r, from, to, style) => ({ ...style, k: "arc", at: [x, y, r, from, to] });
const line = (x1, y1, x2, y2, style) => ({ ...style, k: "poly", points: [x1, y1, x2, y2] });
const poly = (points, style) => ({ ...style, k: "poly", points: points.flat() });
const path = (d, style) => ({ ...style, k: "path", d });
const dots = (points, style) => ({ ...style, k: "dots", points: points.flat() });
const text = (words, x, y, style) => ({ ...style, k: "text", words: String(words), at: [x, y] });
const group = (style, ...children) => ({ ...style, k: "group", children: children.flat(9) });
`;
