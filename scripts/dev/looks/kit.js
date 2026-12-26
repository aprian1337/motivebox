// What the sample pictures of the looks share. It runs in the sandbox of the scenes, as their world,
// so it can use everything in `packages/compositions/src/custom/prelude.ts`. The pictures are 960 by 720.
const W = 960, H = 720;
const N = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const R = (a, b, seed) => lerp(a, b, rand(seed));
/** The whole picture in one color or gradient. */
const all = (fill, style) => rect(-40, -40, W + 80, H + 80, { fill, ...style });
/** Points of a ridge from left to right, closed at the bottom. */
const ridge = (y, size, seed, count = 12, sharp = false, bottom = H + 40) => {
  const top = N(count + 1, (i) => [-40 + (i * (W + 80)) / count, y + (rand(seed + i * 1.7) - 0.5) * 2 * size]);
  return sharp
    ? poly([...top, [W + 40, bottom], [-40, bottom]], { closed: true })
    : { k: "path", d: `${smooth(top)}L${W + 40} ${bottom}L-40 ${bottom}Z` };
};
const as = (shape, style) => ({ ...shape, ...style });
/** Shapes that are seen only inside another shape. */
const inside = (shape, ...children) => layer({ mask: as(shape, { fill: "#000000" }) }, ...children);
/** Parallel lines as one path. \`wave\` makes them unsteady, \`skip\` leaves gaps. */
const hatch = ([x, y, w, h], angle, gap, style, { wave = 0, skip = 0, seed = 1 } = {}) => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)], half = Math.hypot(w, h) / 2, [mx, my] = [x + w / 2, y + h / 2];
  let d = "";
  for (let o = -half, i = 0; o < half; o += gap, i++) {
    const parts = skip ? 5 : wave ? 8 : 1;
    let pen = false;
    for (let j = 0; j <= parts; j++) {
      const a = -half + (2 * half * j) / parts + (skip ? R(-30, 30, seed + i * 3 + j) : 0);
      const b = o + (wave ? noise(j * 0.9 + i * 0.31, seed) * wave : 0);
      pen = pen && !(skip && rand(seed + i * 7.1 + j * 3.3) < skip);
      d += `${pen ? "L" : "M"}${(mx + a * c - b * s).toFixed(1)} ${(my + a * s + b * c).toFixed(1)}`;
      pen = true;
    }
  }
  return path(d, { fill: undefined, cap: "butt", width: 2, stroke: "ink", ...style });
};
/** Points spread at random, kept with the chance that \`dense(x, y)\` gives. */
const specks = (n, [x, y, w, h], dense, size, style, seed = 1) => {
  const kept = [];
  for (let i = 0; i < n; i++) {
    const [px, py] = [x + rand(seed + i * 1.37) * w, y + rand(seed + 500 + i * 2.11) * h];
    if (rand(seed + 900 + i * 3.3) < dense(px, py)) kept.push([+px.toFixed(1), +py.toFixed(1), +(typeof size === "function" ? size(i) : size).toFixed(2)]);
  }
  return dots(kept, style);
};
const star = (x, y, outer, inner, n, style, turn = -TAU / 4) =>
  poly(N(n * 2, (i) => [x + Math.cos(turn + (i * TAU) / n / 2) * (i % 2 ? inner : outer), y + Math.sin(turn + (i * TAU) / n / 2) * (i % 2 ? inner : outer)]), { closed: true, ...style });
/** Wedges of light or color around a point. */
const sunrays = (x, y, r, n, style, turn = 0, share = 0.5, from = 0) =>
  path(N(n, (i) => {
    const [a, b] = [turn + (i * TAU) / n, turn + ((i + share) * TAU) / n];
    const p = (q, s) => `${(x + Math.cos(q) * s).toFixed(1)} ${(y + Math.sin(q) * s).toFixed(1)}`;
    return `M${p(a, from)}L${p(a, r)}L${p(b, r)}L${p(b, from)}Z`;
  }).join(""), style);
const petals = (x, y, r, n, wide, style, turn = 0) =>
  N(n, (i) => ellipse(x, y - r * 0.55, r * wide, r * 0.5, { ...style, around: [x, y], rotate: turn + (i * 360) / n }));
/** A picture from letters: one square for each, colors by letter. Runs of one color are one shape. */
const pixels = (rows, colors, x, y, size, gap = 0) =>
  rows.flatMap((row, j) => {
    const made = [];
    for (let i = 0; i < row.length; ) {
      let n = 1;
      while (!gap && row[i + n] === row[i]) n++;
      if (colors[row[i]]) made.push(rect(x + i * size, y + j * size, size * n - gap + (gap ? 0 : 0.6), size - gap + (gap ? 0 : 0.6), { fill: colors[row[i]] }));
      i += n;
    }
    return made;
  });
/** A line through points as a hand would draw it: twice, and not quite the same. */
const sketch = (points, style, { off = 4, times = 2, closed = false, seed = 1 } = {}) =>
  N(times, (k) => path(smooth(points.map(([x, y], i) => [x + (rand(seed + k * 31 + i * 1.9) - 0.5) * off * 2, y + (rand(seed + k * 47 + i * 2.7) - 0.5) * off * 2]), closed), { stroke: "ink", width: 3, ...style }));
const box = (x, y, w, h) => [[x, y], [x + w / 2, y], [x + w, y], [x + w, y + h / 2], [x + w, y + h], [x + w / 2, y + h], [x, y + h], [x, y + h / 2]];
const ring = (x, y, rx, ry = rx, n = 14) => N(n, (i) => [x + Math.cos((i / n) * TAU) * rx, y + Math.sin((i / n) * TAU) * ry]);
const cloud = (x, y, s, style) => path([[-62, 0, 34], [-24, -22, 46], [30, -14, 40], [70, 4, 28]].map(([a, b, r]) => `M${x + (a - r) * s} ${y + b * s}a${r * s} ${r * s} 0 1 1 ${2 * r * s} 0a${r * s} ${r * s} 0 1 1 ${-2 * r * s} 0Z`).join("") + `M${x - 70 * s} ${y}h${146 * s}v${32 * s}h${-146 * s}Z`, style);
const drop = { color: "#00000055", size: 16, x: 0, y: 8 };
/** The three sides of a block that is seen from above at an angle. */
const iso = (gx, gy, gz, w, d, h, [top, left, right], o = [480, 330], u = 44) => {
  const p = (x, y, z) => [o[0] + (x - y) * u * 0.866, o[1] + (x + y) * u * 0.5 - z * u];
  const [a, b, c, e] = [p(gx, gy, gz + h), p(gx + w, gy, gz + h), p(gx + w, gy + d, gz + h), p(gx, gy + d, gz + h)];
  const [f, g, i] = [p(gx, gy + d, gz), p(gx + w, gy + d, gz), p(gx + w, gy, gz)];
  return [poly([a, b, c, e], { closed: true, fill: top }), poly([e, c, g, f], { closed: true, fill: left }), poly([b, c, g, i], { closed: true, fill: right })];
};
/** Outlines of a few bodies, as points around (0, 0), about 400 wide. */
const FISH = [[-190, 0], [-120, -70], [-20, -96], [80, -60], [130, -20], [205, -84], [186, 0], [205, 84], [130, 20], [80, 60], [-20, 92], [-120, 66]];
const BIRD = [[-170, -40], [-120, -78], [-70, -60], [-20, -20], [60, -10], [190, 50], [90, 60], [10, 80], [-70, 50], [-120, 0]];
const PROFILE = [[60, 300], [54, 210], [110, 190], [126, 150], [118, 120], [140, 104], [130, 84], [146, 66], [136, 40], [172, 14], [140, -50], [138, -110], [110, -180], [30, -232], [-70, -230], [-150, -170], [-180, -70], [-160, 40], [-110, 120], [-100, 210], [-150, 300]];
const move = (points, x, y, s = 1, flip = 1) => points.map(([a, b]) => [x + a * s * flip, y + b * s]);
