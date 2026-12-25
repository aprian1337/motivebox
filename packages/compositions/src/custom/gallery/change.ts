import type { GalleryScene } from "./index.js";

/** One thing becomes another, or sets it off. */
export const CHANGE: GalleryScene[] = [
  {
    id: "forest_to_stars",
    name: "Forest to stars",
    good_for: "A comparison between two worlds",
    request: "A forest at night whose trees turn into stars that stay where the treetops were",
    controls: [
      { key: "first", label: "First words", kind: "text", value: "Every tree" },
      { key: "second", label: "Words after the change", kind: "text", value: "is a star" },
      { key: "sky", label: "Night sky", kind: "color", value: "#0B1730" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H);
const ground = H * 0.96, change = Math.min(scene.dur * 0.42, 2.4);
const trees = [0, 1, 2].flatMap((row) =>
  Array.from({ length: 8 + row * 2 }, (_, i) => {
    const seed = row * 40 + i;
    return {
      row, seed,
      x: W * ((i + 0.5 + (rand(seed) - 0.5) * 0.8) / (8 + row * 2)),
      tall: H * (0.62 - row * 0.13) * (0.75 + 0.4 * rand(seed + 0.3)),
      wide: U * (0.085 - row * 0.012) * (0.8 + 0.5 * rand(seed + 0.6)),
    };
  }));
const far = Array.from({ length: 160 }, (_, i) => [rand(i + 300) * W, rand(i + 300.5) * H, 0.8 + rand(i + 300.2) * 2.2]);

function fir(x, top, bottom, wide, lean) {
  const points = [[x + lean, top]], floors = 4;
  for (let i = 1; i <= floors; i++) {
    const y = lerp(top, bottom, (i / floors) * 0.88), half = (wide * i) / floors, l = lean * (1 - i / floors);
    points.push([x + half + l, y], [x + half * 0.5 + l, y - (bottom - top) * 0.03]);
  }
  points.push([x + wide * 0.12, bottom], [x - wide * 0.12, bottom]);
  for (let i = floors; i >= 1; i--) {
    const y = lerp(top, bottom, (i / floors) * 0.88), half = (wide * i) / floors, l = lean * (1 - i / floors);
    points.push([x - half * 0.5 + l, y - (bottom - top) * 0.03], [x - half + l, y]);
  }
  return points;
}

function draw(t) {
  const night = step(t, change, 1.2, "inOut");
  const glide = t * U * 0.012;
  const sky = scene.set.sky;
  return [
    rect(0, 0, W, H, { fill: linear(0, 0, 0, H, [mix(sky, "#000000", 0.15 + 0.3 * night), mix(mix(sky, "#4F86C6", 0.4), sky, night)]) }),
    dots(far.map(([x, y, r], i) => [x, y, r * (0.8 + 0.4 * Math.sin(t * 2 + i))]), { fill: "#FFFFFF", alpha: 0.1 + 0.6 * night }),
    trees.map((tree) => {
      const k = step(t, change + rand(tree.seed + 0.8) * 0.7, 0.8, "inOut");
      const x = tree.x - glide * (tree.row + 1), top = ground - tree.tall;
      const tone = mix(mix(sky, "#4F86C6", 0.3 - tree.row * 0.08), "#000000", tree.row * 0.22);
      const twinkle = 1 + 0.16 * Math.sin(t * 3 + tree.seed);
      return [
        // The tree is drawn up into its own top.
        k < 1 ? poly(fir(x, top, lerp(ground + 40, top + 6, k), tree.wide * (1 - k * 0.9), Math.sin(t * 1.1 + tree.seed) * 5), { closed: true, fill: mix(tone, "#FFFFFF", k), name: "tree" }) : [],
        k > 0 ? circle(x, top, U * (0.004 + 0.0045 * rand(tree.seed + 0.1)) * k * twinkle, { fill: "#FFFFFF", glow: { color: "#FFE9B0", size: 26 * k }, name: "star" }) : [],
      ];
    }),
    text(scene.set.first, W / 2, S.y + U * 0.09, { fill: "#FFFFFF",
      size: U * 0.105, weight: 700, align: "center", max: S.w, lines: 1, alpha: 1 - step(t, change - 0.1, 0.4), reveal: lerp(0.5, 1, step(t, 0, 0.6)), name: "first words",
    }),
    text(scene.set.second, W / 2, S.y + U * 0.09, { fill: "#FFFFFF",
      size: U * 0.105, weight: 700, align: "center", max: S.w, lines: 1, reveal: step(t, change + 0.5, 0.7), name: "second words",
    }),
  ];
}`,
  },
  {
    id: "day_and_night",
    name: "Day into night",
    good_for: "Hours or days that pass",
    request: "The sun crosses the sky over a city, night falls, windows light up and a clock runs",
    controls: [
      { key: "from", label: "Starts at hour", kind: "number", value: "9" },
      { key: "hours", label: "Hours that pass", kind: "number", value: "14" },
      { key: "label", label: "Words", kind: "text", value: "One day without sleep" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H);
const horizon = Math.min(H * 0.86, S.y + S.h + U * 0.12), orbit = horizon - S.y - U * 0.38;
const blocks = [];
for (let x = -U * 0.02, i = 0; x < W; i++) {
  const w = U * (0.09 + 0.09 * rand(i)), h = U * (0.1 + 0.24 * rand(i + 0.4));
  blocks.push({ x, w, h, i });
  x += w + U * 0.006;
}
const windows = blocks.flatMap((b) => {
  const all = [], gap = U * 0.028;
  for (let y = horizon - b.h + gap; y < horizon - gap; y += gap * 1.35)
    for (let x = b.x + gap * 0.7; x < b.x + b.w - gap * 0.8; x += gap)
      all.push({ x, y, on: rand(x * 0.7 + y * 0.3) });
  return all;
});
const stars = Array.from({ length: 110 }, (_, i) => [rand(i) * W, rand(i + 0.5) * horizon * 0.8, 1 + rand(i + 0.2) * 2]);

function draw(t) {
  const k = step(t, 0.1, scene.dur - 0.6, "inOut");
  const hour = (scene.set.from + scene.set.hours * k + t * 0.02) % 24;
  // 1 at noon, -1 at midnight.
  const height = Math.cos(((hour - 12) / 24) * TAU);
  const dark = clamp(0.5 - height * 1.6);
  const turn = ((hour - 12) / 24) * TAU;
  const body = (angle) => [W / 2 + Math.sin(angle) * W * 0.4, horizon - Math.cos(angle) * orbit];
  const [sx, sy] = body(turn), [mx, my] = body(turn + Math.PI);
  const dusk = clamp(1 - Math.abs(height) * 2.4);
  const top = mix(mix("#5DB4F0", "#0A1230", dark), "#7C4B8F", dusk * 0.5);
  const low = mix(mix("#D9F0FF", "#1B2A57", dark), "#FF9A5C", dusk * 0.85);
  const clock = String(Math.floor(hour)).padStart(2, "0") + ":" + String(Math.floor(((hour % 1) * 60) / 5) * 5).padStart(2, "0");
  const ink = dark > 0.45 || dusk > 0.6 ? "#FFFFFF" : "#0B1730";
  return [
    rect(0, 0, W, H, { fill: linear(0, 0, 0, horizon, [top, low]) }),
    dots(stars, { fill: "#FFFFFF", alpha: 0.85 * clamp(dark * 1.5 - 0.5) }),
    circle(sx, sy, U * 0.075, { fill: mix("#FFE27A", "#FF8A4C", dusk), glow: { color: "#FFD36B", size: 90 }, name: "sun" }),
    group({ alpha: clamp(dark * 1.4 - 0.2), name: "moon" },
      circle(mx, my, U * 0.055, { fill: "#F2F0E4", glow: { color: "#BFD0FF", size: 50 }, name: "moon" }),
      circle(mx + U * 0.018, my - U * 0.012, U * 0.012, { fill: "#D9D6C4" })),
    blocks.map((b) => rect(b.x, horizon - b.h, b.w, b.h + H, { fill: mix(mix("#3F5C86", "#0C1430", dark), "#6B3F63", dusk * 0.4), name: "building" })),
    windows.map((p) => p.on * 0.9 < dark - 0.15 && p.on > 0.12
      ? rect(p.x, p.y, U * 0.013, U * 0.018, { fill: "#FFD98A" }) : []),
    text(clock, W / 2, S.y + U * 0.1, { size: U * 0.19, weight: 700, align: "center", fill: ink, name: "clock" }),
    text(scene.set.label, W / 2, S.y + U * 0.235, { size: U * 0.055, align: "center", max: S.w, lines: 1, fill: ink, reveal: step(t, 0.3, 0.8), name: "words" }),
  ];
}`,
  },
  {
    id: "domino",
    name: "Domino effect",
    good_for: "One cause with many results",
    request: "A row of dominoes, each bigger than the last, falls and the last one carries a word",
    controls: [
      { key: "cause", label: "The first push", kind: "text", value: "One late night" },
      { key: "result", label: "What it ends in", kind: "text", value: "A lost week" },
      { key: "color", label: "Color of the last one", kind: "color", value: "highlight" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H);
const count = 8, floor = S.y + S.h * 0.96, start = Math.min(0.9, scene.dur * 0.25);
const grow = 1.24, last = Math.min(S.h * 0.6, S.w * 0.34);
const tiles = Array.from({ length: count }, (_, i) => {
  const h = last / grow ** (count - 1 - i);
  return { h, w: h * 0.17 };
});
// The last one has room to lie down.
let x = S.x + S.w - last - tiles[count - 1].w;
for (let i = count - 1; i >= 0; i--) {
  tiles[i].x = x;
  if (i > 0) x -= tiles[i - 1].w + tiles[i - 1].h * 0.52;
}
const beat = Math.min(0.2, (scene.dur * 0.35) / count);
const flat = Math.PI / 2;
const lean = tiles.map((tile, i) => {
  const next = tiles[i + 1];
  return next ? Math.asin(clamp((next.x - tile.x - tile.w) / tile.h)) + 0.12 : flat;
});

function draw(t) {
  const landed = start + beat * (count - 1) + 0.5;
  const shake = Math.exp(-Math.max(0, t - landed) * 7) * (t > landed ? 1 : 0) * Math.sin(t * 70) * U * 0.008;
  const push = step(t, start - 0.35, 0.35, "in");
  return [
    rect(0, floor, W, H - floor, { fill: mix("bg", "ink", 0.06) }),
    group({ y: shake },
      tiles.map((tile, i) => {
        const end = i === count - 1;
        const k = step(t, start + beat * i, end ? 0.5 : 0.34, "in");
        const angle = ((k * lean[i]) * 180) / Math.PI + Math.sin(t * 1.5 + i) * 0.15 * (1 - k);
        const color = end ? scene.set.color : mix(mix("bg", "ink", 0.3), "accent", (i / count) * 0.9);
        return group({ around: [tile.x + tile.w, floor], rotate: angle, name: "domino" },
          rect(tile.x, floor - tile.h, tile.w, tile.h, { r: tile.w * 0.22, fill: linear(tile.x, 0, tile.x + tile.w, 0, [mix(color, "#FFFFFF", 0.18), color]), name: end ? "last domino" : "domino" }));
      }),
      Array.from({ length: 16 }, (_, i) => {
        const k = clamp((t - landed) / 0.9);
        return k > 0 && k < 1 ? circle(tiles[count - 1].x + last * rand(i) * 1.1, floor - ease.out(k) * U * 0.12 * rand(i + 0.5), U * 0.012 * (1 - k), { fill: "ink", alpha: 0.5 * (1 - k) }) : [];
      })),
    circle(lerp(tiles[0].x - U * 0.12, tiles[0].x - U * 0.018, push) - step(t, start, 0.5) * U * 0.03, floor - tiles[0].h * 0.8, U * 0.018, { fill: "accent", glow: { color: "accent", size: 24 }, name: "push" }),
    text(scene.set.cause, S.x, S.y + U * 0.07, { size: U * 0.075, max: S.w, lines: 1, alpha: 1 - 0.55 * step(t, landed, 0.5), name: "cause" }),
    text(scene.set.result, S.x, S.y + U * 0.2, { size: U * 0.13, weight: 700, max: S.w, lines: 1, fill: scene.set.color, reveal: step(t, landed - 0.1, 0.5), name: "result" }),
  ];
}`,
  },
  {
    id: "curve_takes_off",
    name: "Curve takes off",
    good_for: "Growth, prices, temperature",
    request:
      "A curve draws itself over a landscape of years and ends in a glowing point with its value",
    controls: [
      { key: "start_value", label: "First value", kind: "number", value: "12" },
      { key: "end_value", label: "Last value", kind: "number", value: "86" },
      { key: "unit", label: "Unit", kind: "text", value: "million" },
      { key: "start_year", label: "First year", kind: "number", value: "2015" },
      { key: "end_year", label: "Last year", kind: "number", value: "2026" },
      { key: "color", label: "Color", kind: "color", value: "accent" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H);
const { start_value: a, end_value: b } = scene.set;
const box = { x: S.x, y: S.y + U * 0.3, w: S.w * 0.96, h: S.h - U * 0.4 };
const hi = Math.max(a, b, 0.0001), lo = Math.min(0, a, b);
const N = 90;
const curve = Array.from({ length: N + 1 }, (_, i) => {
  const k = i / N, bend = b >= a ? k ** 2.6 : 1 - (1 - k) ** 2.6;
  const value = lerp(a, b, bend) + noise(k * 9, 4) * (hi - lo) * 0.025 * Math.sin(Math.PI * k);
  return { value, x: box.x + box.w * k, y: box.y + box.h * (1 - (value - lo) / (hi - lo)) };
});
const shown = (v) => (Math.abs(b) < 20 && b % 1 !== 0 ? v.toFixed(1) : String(Math.round(v)));

function draw(t) {
  const k = lerp(0.06, 1, step(t, 0.1, Math.max(0.8, scene.dur * 0.62), "inOut"));
  const last = Math.floor(k * N), rest = k * N - last;
  const from = curve[last], to = curve[Math.min(N, last + 1)];
  const tip = { x: lerp(from.x, to.x, rest), y: lerp(from.y, to.y, rest), value: lerp(from.value, to.value, rest) };
  const points = [...curve.slice(0, last + 1).map((p) => [p.x, p.y]), [tip.x, tip.y]];
  const C = scene.set.color, floor = box.y + box.h, beat = 1 + 0.12 * Math.sin(t * 5);
  return [
    [0, 1, 2, 3].map((i) => line(box.x, floor - (box.h * i) / 3, box.x + box.w, floor - (box.h * i) / 3, { stroke: mix("bg", "ink", i ? 0.09 : 0.3), width: 2 })),
    poly([...points, [tip.x, floor], [box.x, floor]], { closed: true, fill: linear(0, box.y, 0, floor, [fade(C, 0.42), fade(C, 0)]) }),
    poly(points, { stroke: C, width: U * 0.011, name: "curve" }),
    line(tip.x, tip.y, tip.x, floor, { stroke: C, width: 2, dash: [8, 10], alpha: 0.5 }),
    circle(tip.x, tip.y, U * 0.034 * beat, { fill: C, alpha: 0.25 }),
    circle(tip.x, tip.y, U * 0.016, { fill: "ink", glow: { color: C, size: 40 }, name: "point" }),
    text(shown(tip.value), S.x, S.y + U * 0.085, { size: U * 0.2, weight: 700, fill: "ink", name: "value" }),
    text(scene.set.unit, S.x, S.y + U * 0.23, { size: U * 0.058, max: S.w * 0.7, lines: 1, fill: C, name: "unit" }),
    text(Math.round(scene.set.start_year), box.x, floor + U * 0.05, { size: U * 0.042, font: "body", fill: mix("bg", "ink", 0.7) }),
    text(Math.round(scene.set.end_year), box.x + box.w, floor + U * 0.05, { size: U * 0.042, font: "body", align: "right", fill: mix("bg", "ink", 0.7) }),
  ];
}`,
  },
];
