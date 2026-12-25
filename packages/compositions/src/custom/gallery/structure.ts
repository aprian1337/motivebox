import type { GalleryScene } from "./index.js";

/** What something is made of, where it is, what lies under it. */
export const STRUCTURE: GalleryScene[] = [
  {
    id: "iceberg",
    name: "Iceberg",
    good_for: "What people see and what they miss",
    request:
      "An iceberg: the small tip first, then the camera sinks and shows the huge part under water",
    controls: [
      { key: "seen", label: "Above the water", kind: "text", value: "What you see" },
      { key: "hidden", label: "Under the water", kind: "text", value: "What it takes" },
      { key: "water", label: "Water", kind: "color", value: "accent" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H);
const sink = at(scene.set.hidden.split(" ").pop(), Math.min(scene.dur * 0.35, 1.6));
const bottom = S.y + S.h, line0 = S.y + S.h * (W > H ? 0.27 : 0.4);
const tip = [[-0.17, 0.03], [-0.17, 0], [-0.13, -0.1], [-0.07, -0.13], [-0.02, -0.24], [0.05, -0.17], [0.09, -0.19], [0.16, -0.06], [0.19, 0], [0.19, 0.03]];
const deep = [[0.19, 0], [0.33, 0.09], [0.36, 0.24], [0.26, 0.4], [0.2, 0.52], [0.06, 0.66], [-0.04, 0.6], [-0.18, 0.5], [-0.3, 0.33], [-0.34, 0.16], [-0.17, 0]];
const facets = [[[-0.02, -0.24], [0.05, -0.17], [0.02, 0], [-0.07, -0.13]], [[0.02, 0], [0.33, 0.09], [0.1, 0.3]], [[0.1, 0.3], [0.26, 0.4], [0.06, 0.66]], [[-0.34, 0.16], [0.02, 0], [-0.12, 0.34]]];
const bubbles = Array.from({ length: 40 }, (_, i) => ({ x: rand(i) * W, y: rand(i + 0.4), r: 2 + rand(i + 0.7) * 6 }));

function draw(t) {
  const k = step(t, sink - 0.2, 1.2, "inOut");
  // The camera sinks: the water line rises.
  const level = lerp(S.y + S.h * 0.66, line0, k) + Math.sin(t * 1.3) * U * 0.006;
  const size = Math.min(U * 0.86, (bottom - line0) / (W > H ? 0.72 : 0.9));
  const cx = W / 2 + (W > H ? S.w * 0.2 : 0), bob = Math.sin(t * 1.1) * U * 0.007;
  const put = (points) => points.map(([x, y]) => [cx + x * size, level + bob + y * size]);
  const C = scene.set.water;
  const surface = Array.from({ length: 41 }, (_, i) => [(W * i) / 40, level + Math.sin(i * 0.5 + t * 2) * U * 0.006]);
  const left = W > H, tx = left ? S.x : W / 2, align = left ? "left" : "center";
  return [
    rect(0, 0, W, H, { fill: linear(0, 0, 0, level, [mix("bg", C, 0.12), mix("bg", C, 0.34)]) }),
    poly(put(tip), { closed: true, fill: "#F4FAFF", name: "tip" }),
    poly(put(facets[0]), { closed: true, fill: "#C9DDEC" }),
    poly([...surface, [W, H], [0, H]], { closed: true, fill: linear(0, level, 0, H, [mix(C, "bg", 0.35), mix(C, "#000814", 0.88)]) }),
    [0, 1, 2, 3].map((i) => poly([[W * (0.1 + i * 0.24), level], [W * (0.18 + i * 0.24), level], [W * (0.05 + i * 0.26) + Math.sin(t * 0.6 + i) * 40, H], [W * (-0.12 + i * 0.26) + Math.sin(t * 0.6 + i) * 40, H]], { closed: true, fill: linear(0, level, 0, H, ["#FFFFFF18", "#FFFFFF00"]) })),
    poly(put(deep), { closed: true, fill: linear(0, level, 0, level + size * 0.66, [mix(C, "#FFFFFF", 0.62), mix(C, "#001428", 0.4)]), name: "hidden part" }),
    facets.slice(1).map((f, i) => poly(put(f), { closed: true, fill: i % 2 ? "#00142830" : "#FFFFFF26" })),
    bubbles.map((b, i) => {
      const y = lerp(H, level, (b.y + t * 0.07) % 1);
      return circle(b.x + Math.sin(t + i) * 8, y, b.r, { stroke: "#FFFFFF", width: 1.5, alpha: 0.3 });
    }),
    poly(surface, { stroke: "#FFFFFF", width: 3, alpha: 0.65 }),
    text(scene.set.seen, tx, S.y + U * 0.06, { size: U * 0.078, align, max: left ? S.w * 0.42 : S.w, lines: 1, reveal: lerp(0.6, 1, step(t, 0, 0.5)), name: "seen" }),
    text(scene.set.hidden, tx, left ? S.y + S.h * 0.62 : bottom - U * 0.07, {
      size: U * 0.115, weight: 700, align, fill: "#FFFFFF", max: left ? S.w * 0.4 : S.w, lines: left ? 2 : 1, reveal: step(t, sink + 0.45, 0.6), name: "hidden",
    }),
  ];
}`,
  },
  {
    id: "journey",
    name: "Journey",
    good_for: "A trip, a trade route, a spread",
    request: "A glowing point travels an arc over a dotted globe from one place to another",
    controls: [
      { key: "from", label: "From", kind: "text", value: "Jakarta" },
      { key: "to", label: "To", kind: "text", value: "Makkah" },
      { key: "distance", label: "Distance", kind: "number", value: "7900" },
      { key: "unit", label: "Unit", kind: "text", value: "km" },
      { key: "color", label: "Color", kind: "color", value: "accent" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H), tall = H > W;
const R = U * (tall ? 0.62 : 0.8), cx = W / 2, cy = S.y + S.h * (tall ? 0.42 : 0.5) + R;
// Dots spread evenly over a ball. Land and sea are invented.
const spots = [];
for (let i = 0; i < 2600; i++) {
  const y = 1 - (2 * (i + 0.5)) / 2600, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  const x = Math.cos(a) * r, z = Math.sin(a) * r;
  if (noise(x * 2.1 + 5, 3) + noise(y * 2.4 + z * 1.3 + 9, 5) + noise(z * 2.7 - x, 8) * 0.6 > 0.02) spots.push([x, y, z]);
}
const reach = tall ? 0.6 : 0.72;
const A = { x: cx - R * Math.sin(reach), y: cy - R * Math.cos(reach) }, B = { x: cx + R * Math.sin(reach), y: A.y };
const peak = { x: cx, y: cy - R * (tall ? 1.42 : 1.36) };
const along = (k) => {
  const q = 1 - k;
  return [q * q * A.x + 2 * q * k * peak.x + k * k * B.x, q * q * A.y + 2 * q * k * peak.y + k * k * B.y];
};
const route = Array.from({ length: 61 }, (_, i) => along(i / 60));
const start = 0.35, length = Math.max(0.8, scene.dur * 0.55);

function draw(t) {
  const k = step(t, start, length, "inOut"), C = scene.set.color;
  const turn = t * 0.05 + k * 0.35, cos = Math.cos(turn), sin = Math.sin(turn), land = [];
  for (const [x, y, z] of spots) {
    // Turned around its axis, which leans toward the viewer.
    const depth = z * cos - x * sin, up = y * 0.35 + depth * 0.94, front = depth * 0.35 - y * 0.94;
    if (front > 0.05) land.push([cx + R * (x * cos + z * sin), cy - R * up, U * 0.0068 * (0.4 + front * 0.6)]);
  }
  const [px, py] = along(k), arrived = step(t, start + length - 0.1, 0.5, "back");
  const place = (p, words, alpha, name, side) => [
    circle(p.x, p.y, U * 0.014, { fill: "ink", alpha: lerp(0.4, 1, alpha), name }),
    circle(p.x, p.y, U * 0.014 + U * 0.035 * ((t * 0.8 + (side < 0 ? 0 : 0.5)) % 1), { stroke: C, width: 3, alpha: alpha * (1 - ((t * 0.8 + (side < 0 ? 0 : 0.5)) % 1)) }),
    text(words, clamp(p.x, S.x + U * 0.13, S.x + S.w - U * 0.13), p.y + U * 0.065, { size: U * 0.056, align: "center", max: U * 0.3, lines: 1, alpha, name }),
  ];
  return [
    circle(cx, cy, R * 1.05, { fill: radial(cx, cy, R * 1.05, [[0.9, fade(C, 0.24)], [1, fade(C, 0)]]) }),
    circle(cx, cy, R, { fill: linear(0, cy - R, 0, cy, [mix("bg", C, 0.24), mix("bg", C, 0.06)]), name: "globe" }),
    dots(land, { fill: mix(C, "ink", 0.35), alpha: 0.55 }),
    poly(route, { stroke: mix("bg", "ink", 0.35), width: 3, dash: [2, 14] }),
    poly(route, { stroke: C, width: U * 0.009, trim: k, glow: { color: C, size: 24 }, name: "route" }),
    circle(px, py, U * 0.017, { fill: "#FFFFFF", glow: { color: C, size: 46 }, name: "traveler" }),
    place(A, scene.set.from, 1, "from", -1),
    place(B, scene.set.to, clamp(arrived), "to", 1),
    text(String(Math.round(scene.set.distance * k)).replace(/\B(?=(\d{3})+$)/g, " ") + " " + scene.set.unit, cx, S.y + U * 0.075, { size: U * 0.13, weight: 700, align: "center", max: S.w, lines: 1, name: "distance" }),
  ];
}`,
  },
  {
    id: "layers",
    name: "Layers",
    good_for: "What something is made of",
    request: "A ball opens like a cut fruit and shows its layers one by one with their names",
    controls: [
      { key: "a", label: "Outer layer", kind: "text", value: "Crust" },
      { key: "b", label: "Second layer", kind: "text", value: "Mantle" },
      { key: "c", label: "Third layer", kind: "text", value: "Outer core" },
      { key: "d", label: "Center", kind: "text", value: "Inner core" },
      { key: "color", label: "Color of the center", kind: "color", value: "highlight" },
    ],
    code: String.raw`const S = scene.safe, W = scene.w, H = scene.h, U = Math.min(W, H), tall = H > W;
const R = tall ? Math.min(S.w * 0.46, S.h * 0.3) : S.h * 0.48;
const cx = tall ? W / 2 : S.x + R, cy = tall ? S.y + R : S.y + S.h / 2;
const C = scene.set.color;
const layers = [
  { name: scene.set.a, r: 1, color: mix("accent", "bg", 0.25) },
  { name: scene.set.b, r: 0.88, color: mix("accent", C, 0.45) },
  { name: scene.set.c, r: 0.55, color: mix(C, "accent", 0.18) },
  { name: scene.set.d, r: 0.28, color: mix(C, "#FFFFFF", 0.55) },
];
const every = Math.min(0.75, (scene.dur * 0.6) / 4), open = 0.3;
const listX = tall ? S.x + S.w * 0.3 : S.x + R * 2 + S.w * 0.12;
const listY = (i) => (tall ? S.y + R * 2 + (S.h - R * 2) * (0.2 + i * 0.235) : S.y + S.h * (0.14 + i * 0.24));

function draw(t) {
  const wide = lerp(0.12, 0.5, step(t, open - 0.2, 0.9, "inOut")) * Math.PI;
  const shine = Math.sin(t * 0.8) * R * 0.05;
  // A slice is missing on the right and shows the inside.
  const slice = (r, a) => {
    const points = [[cx, cy]];
    for (let i = 0; i <= 40; i++) { const k = -a / 2 + (a * i) / 40; points.push([cx + Math.cos(k) * r, cy + Math.sin(k) * r]); }
    return points;
  };
  return [
    circle(cx, cy, R * 1.22, { fill: radial(cx, cy, R * 1.22, [[0.78, fade("accent", 0.22)], [1, fade("accent", 0)]]) }),
    circle(cx, cy, R, { fill: radial(cx - R * 0.35 + shine, cy - R * 0.4, R * 1.7, [mix("accent", "#FFFFFF", 0.25), mix("accent", "bg", 0.25), mix("accent", "bg", 0.75)]), name: "ball" }),
    layers.map((l, i) => {
      const k = step(t, open + every * i, 0.55, "back");
      const beat = i === 3 ? 1 + 0.03 * Math.sin(t * 4) : 1;
      return poly(slice(R * l.r * lerp(i ? 0.02 : 0.96, 1, k) * beat, wide), { closed: true, fill: radial(cx, cy, R * l.r, [mix(l.color, "#FFFFFF", 0.12), l.color]), glow: i === 3 ? { color: C, size: 50 * clamp(k) } : undefined, name: "layer" });
    }),
    layers.map((l, i) => {
      const k = step(t, open + 0.15 + every * i, 0.45);
      const ring = (l.r + (layers[i + 1] ? layers[i + 1].r : 0)) / 2, angle = (i - 1.5) * 0.3;
      const x = cx + Math.cos(angle) * R * ring, y = cy + Math.sin(angle) * R * ring, ly = listY(i);
      const now = clamp(1 - Math.abs(t - open - every * i - 0.5) * 1.2);
      return [
        // Lines to the list would cross each other on a tall screen, so colors tie them together.
        tall
          ? circle(listX - U * 0.07, ly, U * 0.026 * k, { fill: l.color })
          : [
              poly([[x, y], [listX - U * 0.13, ly], [listX - U * 0.03, ly]], { stroke: mix("ink", "bg", 0.35), width: 3, trim: k }),
              circle(x, y, U * 0.008, { fill: "ink", alpha: k }),
            ],
        text(l.name, listX, ly, { size: U * lerp(0.07, 0.08, now), weight: 650, max: tall ? S.w * 0.68 : S.x + S.w - listX, lines: 1, alpha: k, name: "layer name" }),
      ];
    }),
  ];
}`,
  },
];
