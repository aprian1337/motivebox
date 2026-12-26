/**
 * What a custom scene can call, evaluated inside the sandbox before the scene itself. It is plain
 * JavaScript in a string because it never runs outside. The functions only describe shapes:
 * `paint.ts` draws them. The guide for whoever writes a scene is `custom_scene_guide.md` in
 * `motivebox-core`, keep the two together.
 */
export const PRELUDE = `"use strict";
const __films = [];
let __drawing = false;
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, k) => a + (b - a) * k;
const map = (v, a, b, c, d) => (a === b ? d : c + (d - c) * clamp((v - a) / (b - a)));
const ease = {
  linear: (k) => clamp(k),
  in: (k) => clamp(k) ** 3,
  out: (k) => 1 - (1 - clamp(k)) ** 3,
  inOut: (k) => ((k = clamp(k)), k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2),
  // Nothing at all before the start: the sum alone leaves a hair, which a line or a check still sees.
  back: (k) => ((k = clamp(k)), k === 0 ? 0 : 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2),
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
/** Not constants: a world that was written before these existed may use the names for its own things. */
globalThis.lines = (name) => {
  const found = [];
  for (const { word, start, end, by } of scene.words) {
    const last = found[found.length - 1];
    if (last && last.by === by && start - last.end < 0.45) {
      last.end = end;
      last.text += " " + word;
    } else found.push({ by, start, end, text: word });
  }
  return name === undefined ? found : found.filter((l) => l.by && plain(l.by) === plain(name));
};
/** How far the mouth of a character is open: once for every syllable, closed between the words. */
globalThis.talk = (name, t) => {
  const said = scene.words.find((w) => w.by && plain(w.by) === plain(name) && t >= w.start && t < w.end);
  if (!said) return 0;
  const beats = Math.max(1, (said.word.match(/[aeiouy\u00e0-\u00ff]+/gi) || []).length);
  const k = ((t - said.start) / Math.max(0.05, said.end - said.start)) * beats;
  const wide = 0.6 + 0.4 * rand(said.start + Math.floor(k) * 7.3);
  return Math.sin((k % 1) * Math.PI) ** 0.7 * wide;
};
const linear = (x1, y1, x2, y2, colors) => ({ linear: [x1, y1, x2, y2], colors });
const radial = (x, y, r, colors) => ({ radial: [x, y, r], colors });
const rect = (x, y, w, h, style) => ({ ...style, k: "rect", at: [x, y, w, h] });
const circle = (x, y, r, style) => ({ ...style, k: "ellipse", at: [x, y, r, r] });
const ellipse = (x, y, rx, ry, style) => ({ ...style, k: "ellipse", at: [x, y, rx, ry] });
const arc = (x, y, r, from, to, style) => ({ ...style, k: "arc", at: [x, y, r, from, to] });
const line = (x1, y1, x2, y2, style) => ({ ...style, k: "poly", points: [x1, y1, x2, y2] });
/** The points of limb() carry a direction too, which a line has no use for. */
const poly = (points, style) => ({ ...style, k: "poly", points: points.flatMap((p) => (Array.isArray(p) ? p.slice(0, 2) : p)) });
const path = (d, style) => ({ ...style, k: "path", d });
const dots = (points, style) => ({ ...style, k: "dots", points: points.flat() });
const text = (words, x, y, style) => ({ ...style, k: "text", words: String(words), at: [x, y] });
/** One use of a clip of the scene. It is prepared before the scene plays, so it is made outside draw(). */
const film = (n, { from = 0, until = scene.dur + 1, start = 0, rate = 1, hold = null } = {}) => {
  if (__drawing) throw new Error("call film() outside draw()");
  if (!scene.clips[n - 1]) throw new Error("there is no clip " + n + " in this scene");
  __films.push({ n, from, until, start, rate, hold });
  return { film: __films.length - 1 };
};
/** The picture of the scene before this one, which moves on, for a change of scene of one's own. */
const before = ({ length = 0.6 } = {}) => {
  if (__drawing) throw new Error("call before() outside draw()");
  __films.push({ n: 0, from: 0, until: Math.min(2, length), start: 0, rate: 1, hold: null });
  return { film: __films.length - 1 };
};
/** What a film shows, inside a box. \`focus\` is the point of the picture that goes to its middle. */
const shot = (used, { box = [0, 0, scene.w, scene.h], ...style } = {}) => ({ ...style, k: "film", film: used.film, at: box });
/** Shapes on a layer of their own, which can be blurred, faded and cut out as one. A shape
 *  as \`cut\` is what is taken out. */
const layer = ({ cut, mask, ...style }, ...children) =>
  ({ ...style, k: "layer", cut: Boolean(cut), mask: cut && cut !== true ? cut : mask, children: children.flat(9) });
/** Looks at (x, y) from as close as \`zoom\`. Everything inside moves together. */
const camera = ({ x = scene.w / 2, y = scene.h / 2, zoom = 1, rotate = 0 }, ...children) =>
  group({ x: scene.w / 2 - x, y: scene.h / 2 - y, around: [x, y], scale: zoom, rotate }, ...children);
const shake = (t, start, size = 14, length = 0.35) =>
  t < start || t > start + length ? 0 : Math.sin((t - start) * 150) * size * (1 - (t - start) / length);
/** 1 at every time in \`times\`, and dying away after it. */
const beat = (t, times, speed = 9) => times.reduce((v, b) => (t >= b ? Math.max(v, Math.exp(-(t - b) * speed)) : v), 0);
const every = (start, end, gap) => Array.from({ length: Math.max(0, Math.ceil((end - start) / gap)) }, (_, i) => start + i * gap);
/** A soft line through all points, as path data. */
const smooth = (points, closed = false) => {
  const n = points.length, r = (v) => Math.round(v * 10) / 10;
  if (n < 2) return "";
  const p = (i) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  let d = "M" + r(p(0)[0]) + " " + r(p(0)[1]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    d += "C" + [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(r).join(" ");
  }
  return d + (closed ? "Z" : "");
};
/**
 * The middle line of an arm, tail, root or neck that starts at (x, y). \`bend(u)\` says how much it turns
 * at u, from 0 at its root to 1 at its tip, in radians over the whole length.
 */
const limb = (x, y, length, angle, bend = () => 0, count = 32) => {
  const points = [[x, y, angle]];
  for (let i = 1; i <= count; i++) {
    angle += bend((i - 0.5) / count) / count;
    x += (Math.cos(angle) * length) / count;
    y += (Math.sin(angle) * length) / count;
    points.push([x, y, angle]);
  }
  return points;
};
/** Gives a middle line a body. \`width(u)\` is its half width at u. */
const tube = (spine, width, style) => {
  const last = spine.length - 1, half = (i) => (typeof width === "function" ? width(i / last) : width);
  const side = (s) => spine.map(([x, y], i) => {
    const [a, b] = [spine[Math.max(0, i - 1)], spine[Math.min(last, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - (s * half(i) * (b[1] - a[1])) / l, y + (s * half(i) * (b[0] - a[0])) / l];
  });
  return { ...style, k: "path", d: smooth([...side(1), ...side(-1).reverse()], true) };
};
/** The point at a share of a line of points, with the direction it goes there. */
const along = (points, k) => {
  const at = clamp(k) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(at)), f = at - i;
  const [a, b] = [points[i], points[i + 1]];
  return { x: lerp(a[0], b[0], f), y: lerp(a[1], b[1], f), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
};
/** A round thing that is not a circle: a cell, a stone, a cloud, a drop of ink. */
const blob = (x, y, r, { wobble = 0.12, lobes = 5, seed = 1, turn = 0, squash = 1, ...style } = {}) =>
  path(smooth(Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * TAU;
    const q = r * (1 + wobble * (0.65 * Math.sin(a * lobes + seed * 7 + turn) + 0.35 * Math.sin(a * (lobes - 2) - seed * 3 - turn * 0.7)));
    return [x + Math.cos(a) * q, y + Math.sin(a) * q * squash];
  }), true), style);
const group = (style, ...children) => ({ ...style, k: "group", children: children.flat(9) });
`;
