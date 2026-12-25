import type { GalleryScene } from "./index.js";

/** How much, how many, how big. */
export const SCALE: GalleryScene[] = [
  {
    id: "one_in_many",
    name: "One in many",
    good_for: "A share of people or things",
    request:
      "A crowd of dots where a few of them light up, to show how rare or common something is",
    controls: [
      { key: "lit", label: "How many light up", kind: "number", value: "3" },
      { key: "total", label: "Out of how many", kind: "number", value: "100" },
      { key: "caption", label: "What they are", kind: "text", value: "people sleep badly" },
      { key: "color", label: "Color", kind: "color", value: "accent" },
    ],
    code: String.raw`const S = scene.safe, tall = scene.h > scene.w, U = Math.min(scene.w, scene.h);
const total = clamp(Math.round(scene.set.total), 2, 600), lit = clamp(Math.round(scene.set.lit), 0, total);
// The crowd stands beside the number, or under it on a tall screen.
const box = tall
  ? { x: S.x, y: S.y + S.h * 0.36, w: S.w, h: S.h * 0.64 }
  : { x: S.x + S.w * 0.44, y: S.y, w: S.w * 0.56, h: S.h };
const cols = Math.ceil(Math.sqrt((total * box.w) / box.h)), rows = Math.ceil(total / cols);
const cell = Math.min(box.w / cols, box.h / rows);
const left = box.x + (box.w - cell * cols) / 2, top = box.y + (box.h - cell * rows) / 2;
const order = Array.from({ length: total }, (_, i) => i).sort((a, b) => rand(a + 9) - rand(b + 9));
const chosen = new Map(order.slice(0, lit).map((i, n) => [i, n]));
const people = Array.from({ length: total }, (_, i) => ({
  x: left + cell * ((i % cols) + 0.5),
  y: top + cell * (Math.floor(i / cols) + 0.5),
  wait: rand(i) * 0.5,
}));
const turn = Math.min(1.1, scene.dur * 0.3);

function draw(t) {
  const quiet = step(t, turn - 0.1, 0.6);
  const grey = [], shapes = [];
  people.forEach((p, i) => {
    const sway = noise(t * 0.7 + i * 0.31, i) * cell * 0.05;
    const r = cell * 0.3 * (0.55 + 0.45 * step(t, p.wait - 0.45, 0.6, "back"));
    if (!chosen.has(i)) { grey.push([p.x + sway, p.y, r * lerp(1, 0.8, quiet)]); return; }
    const k = step(t, turn + (chosen.get(i) / Math.max(1, lit)) * 0.6, 0.5, "back");
    shapes.push(circle(p.x + sway, p.y, r * (1 + 0.35 * k + 0.05 * k * Math.sin(t * 4 + i)), {
      fill: mix(mix("bg", "ink", 0.32), scene.set.color, clamp(k)),
      glow: k > 0.1 ? { color: scene.set.color, size: cell * 0.5 * k } : undefined,
    }));
  });
  const size = tall ? U * 0.24 : U * 0.27;
  const count = Math.round(lit * step(t, turn, 0.8));
  const y = tall ? S.y + size * 0.5 : S.y + S.h * 0.4;
  return [
    dots(grey, { fill: mix("bg", "ink", lerp(0.32, 0.16, quiet)) }),
    shapes,
    group({ name: "number" },
      text(count + " / " + total, S.x, y, { size, weight: 700, fill: scene.set.color, max: tall ? S.w : S.w * 0.42, lines: 1 })),
    text(scene.set.caption, S.x, y + size * 0.55, {
      size: U * 0.062, valign: "top", max: tall ? S.w * 0.8 : S.w * 0.38, lines: 2,
      reveal: step(t, turn + 0.3, 0.7), name: "caption",
    }),
  ];
}`,
  },
  {
    id: "size_against_size",
    name: "Size against size",
    good_for: "Two amounts that are far apart",
    request: "Two circles whose areas match two numbers, the camera pulls back to fit the big one",
    controls: [
      { key: "small", label: "Small amount", kind: "number", value: "1" },
      { key: "big", label: "Big amount", kind: "number", value: "109" },
      { key: "small_name", label: "Name of the small one", kind: "text", value: "Earth" },
      { key: "big_name", label: "Name of the big one", kind: "text", value: "The Sun" },
      { key: "color", label: "Color of the big one", kind: "color", value: "highlight" },
    ],
    code: String.raw`const S = scene.safe, U = Math.min(scene.w, scene.h);
const small = Math.max(0.0001, scene.set.small), big = Math.max(small, scene.set.big);
const ratio = clamp(Math.sqrt(big / small), 1.15, 60);
const R = U * 0.33, near = U * 0.15;
const back = at(scene.set.big_name, Math.min(1.3, scene.dur * 0.35));
const cy = S.y + S.h * 0.5, floor = cy + R;
const specks = Array.from({ length: 90 }, (_, i) => [rand(i) * scene.w, rand(i + 0.5) * scene.h, 1 + rand(i + 0.2) * 2.5]);

function draw(t) {
  const k = step(t, back, 1.1, "inOut");
  // The small one shrinks because the camera moves away.
  const r = Math.max(U * 0.007, lerp(near, R / ratio, k));
  const sx = lerp(scene.w / 2, S.x + S.w * 0.16, k);
  const sy = lerp(cy, floor - r, k) + Math.sin(t * 1.4) * U * 0.006;
  const bx = lerp(scene.w * 1.6, S.x + S.w * 0.16 + U * 0.09 + R, k);
  const by = floor - R;
  const x = Math.min(bx, S.x + S.w - R);
  return [
    rect(0, 0, scene.w, scene.h, { fill: radial(lerp(sx, x, k), cy, U, [mix("bg", scene.set.color, 0.16), "bg"]) }),
    dots(specks.map(([a, b, c], i) => [a - k * c * 30, b, c * (0.8 + 0.3 * Math.sin(t * 2 + i))]), { fill: "ink", alpha: 0.28 }),
    circle(lerp(scene.w * 1.6, x, k), by, R, {
      fill: radial(lerp(scene.w * 1.6, x, k) - R * 0.3, by - R * 0.35, R * 1.6, [mix(scene.set.color, "#FFFFFF", 0.35), scene.set.color, mix(scene.set.color, "bg", 0.45)]),
      glow: { color: scene.set.color, size: 60 }, name: "big",
    }),
    circle(sx, sy, r, { fill: radial(sx - r * 0.3, sy - r * 0.4, r * 1.7, [mix("accent", "#FFFFFF", 0.4), "accent", mix("accent", "bg", 0.5)]), name: "small" }),
    text(scene.set.small_name, sx, sy - r - U * 0.075, {
      size: lerp(U * 0.075, U * 0.05, k), align: "center", max: lerp(S.w, S.w * 0.3, k), lines: 1, name: "small name",
    }),
    text(scene.set.big_name, x, by, {
      size: U * 0.095, weight: 700, align: "center", max: R * 1.6, lines: 2, fill: "bg",
      alpha: step(t, back + 0.6, 0.5), name: "big name",
    }),
  ];
}`,
  },
  {
    id: "fills_up",
    name: "Fills up",
    good_for: "A percentage people can feel",
    request: "A glass that fills with waves up to a percentage while the number counts",
    controls: [
      { key: "percent", label: "Percent", kind: "number", value: "71" },
      { key: "label", label: "What it is", kind: "text", value: "of the Earth is water" },
      { key: "color", label: "Color of the water", kind: "color", value: "accent" },
    ],
    code: String.raw`const S = scene.safe, tall = scene.h > scene.w, U = Math.min(scene.w, scene.h);
const goal = clamp(scene.set.percent / 100);
const H = tall ? S.h * 0.62 : S.h * 0.94, W = tall ? S.w * 0.62 : H * 0.72;
const X = tall ? S.x + (S.w - W) / 2 : S.x + S.w - W - S.w * 0.04, Y = S.y + S.h - H;
const start = Math.min(0.5, scene.dur * 0.15), length = Math.min(2.2, scene.dur * 0.55);
const bubbles = Array.from({ length: 22 }, (_, i) => ({ x: rand(i), v: 0.12 + rand(i + 0.3) * 0.22, r: 3 + rand(i + 0.6) * 9 }));

function wave(t, level, shift, height) {
  const y = Y + H * (1 - level), points = [];
  for (let i = 0; i <= 36; i++) {
    const x = X + (W * i) / 36;
    points.push([x, y + Math.sin(i * 0.38 + t * 3 + shift) * height + Math.sin(i * 0.17 - t * 2) * height * 0.6]);
  }
  return [...points, [X + W, Y + H + 40], [X, Y + H + 40]];
}

function draw(t) {
  const k = step(t, start, length, "inOut");
  const level = lerp(0.06, Math.max(0.03, goal), k);
  const rough = U * (0.007 + 0.017 * Math.sin(Math.PI * k));
  const C = scene.set.color, size = tall ? U * 0.27 : U * 0.33;
  const x = tall ? scene.w / 2 : S.x, y = tall ? S.y + size * 0.42 : S.y + S.h * 0.4;
  return [
    rect(X, Y, W, H, { r: U * 0.06, fill: mix("bg", "ink", 0.07), name: "glass" }),
    group({ clip: [X, Y, W, H, U * 0.06] },
      poly(wave(t, level, 1.7, rough * 1.3), { closed: true, fill: mix("bg", C, 0.5) }),
      poly(wave(t, level - 0.02, 0, rough), { closed: true, fill: linear(0, Y + H * (1 - level), 0, Y + H, [C, mix(C, "bg", 0.45)]), name: "water" }),
      bubbles.map((b, i) => {
        const up = (t * b.v + rand(i + 0.9)) % 1;
        return circle(X + W * (0.08 + 0.84 * b.x) + Math.sin(t * 2 + i) * 6, Y + H - up * H * level * 0.94, b.r, { fill: "#FFFFFF", alpha: 0.2 * (1 - up) });
      })),
    rect(X, Y, W, H, { r: U * 0.06, stroke: mix("bg", "ink", 0.55), width: U * 0.007 }),
    text(Math.round(goal * 100 * k) + "%", x, y, { size, weight: 700, align: tall ? "center" : "left", name: "percent" }),
    text(scene.set.label, x, y + size * 0.52, {
      size: U * 0.062, valign: "top", align: tall ? "center" : "left", max: tall ? S.w * 0.9 : S.w * 0.42, lines: 2,
      reveal: step(t, start + 0.3, 0.8), name: "label",
    }),
  ];
}`,
  },
];
