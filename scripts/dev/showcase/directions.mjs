// One narration, directed in each of the ten ways. Studio shows these where a person picks one.
const DARK = "#0B0D14";
const PAPER = "#FFFFFF";
const INK = "#19171C";
const FONT = {
  instrument: "'Instrument Sans Variable', 'Instrument Sans', sans-serif",
  bricolage: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif",
  space: "'Space Grotesk Variable', 'Space Grotesk', sans-serif",
  manrope: "'Manrope Variable', 'Manrope', sans-serif",
};

const LINE = "Space is full of stars. So why is the night still dark?".split(" ");
const LENGTH_MS = 6400;

/** Ids of the pictures, which the script swaps for files. */
export const PICTURES = {
  "00000000-0000-7000-8000-0000000000b1": "hubble.jpg",
  "00000000-0000-7000-8000-0000000000b2": "earth-night.jpg",
  "00000000-0000-7000-8000-0000000000c1": "raka-curious.svg",
  "00000000-0000-7000-8000-0000000000c2": "raka-surprised.svg",
  "00000000-0000-7000-8000-0000000000c3": "raka-explaining.svg",
};
const id = (name) => Object.keys(PICTURES).find((key) => PICTURES[key] === name);

const photo = (name) => ({ background_clip: { asset_id: id(name), duration_ms: 5000, filmed: true, still: true } });
const host = (expression) => ({
  template: "character_explain",
  character_layer: { character_id: id("raka-curious.svg"), sprite_asset_id: id(`raka-${expression}.svg`), expression, position: "bottom_center" },
});
const stars = [[180, 200], [420, 120], [700, 210], [860, 400], [300, 420], [560, 340], [140, 620], [780, 640], [470, 600]].map(([x, y], i) => ({
  id: `star${i}`, kind: "circle", x, y, radius: i % 3 ? 20 : 34, fill: i % 3 ? "text_primary" : "highlight_accent",
  enter: "pop", loop_motion: "pulse", delay_ms: 90 * i, duration_ms: 320,
}));
const rays = [
  { id: "sun", kind: "circle", x: 170, y: 250, radius: 90, fill: "highlight_accent", enter: "pop", duration_ms: 350 },
  { id: "eye", kind: "circle", x: 830, y: 720, radius: 70, fill: "text_primary", enter: "pop", delay_ms: 150, duration_ms: 350 },
  { id: "ray", kind: "path", path_d: "M 260 320 C 460 430 520 560 740 680", stroke: "text_primary", fill: "none", stroke_width: 18, enter: "draw_stroke", delay_ms: 350, duration_ms: 1500 },
  { id: "wave", kind: "path", path_d: "M 60 880 Q 160 800 260 880 T 460 880 T 660 880 T 860 880", stroke: "highlight_accent", fill: "none", stroke_width: 14, enter: "draw_stroke", delay_ms: 700, duration_ms: 1500 },
];
const board = [
  { id: "a", kind: "rect", x: 90, y: 140, width: 330, height: 250, radius: 12, fill: "text_primary", enter: "pop", duration_ms: 220 },
  { id: "b", kind: "rect", x: 600, y: 300, width: 310, height: 240, radius: 12, fill: "text_primary", enter: "pop", delay_ms: 160, duration_ms: 220 },
  { id: "c", kind: "rect", x: 200, y: 620, width: 340, height: 250, radius: 12, fill: "text_primary", enter: "pop", delay_ms: 320, duration_ms: 220 },
  { id: "ab", kind: "line", x: 255, y: 160, x2: 755, y2: 320, stroke: "brand_accent", stroke_width: 12, enter: "draw_stroke", delay_ms: 400, duration_ms: 320 },
  { id: "bc", kind: "line", x: 755, y: 320, x2: 370, y2: 640, stroke: "brand_accent", stroke_width: 12, enter: "draw_stroke", delay_ms: 600, duration_ms: 320 },
];
const bars = [140, 210, 330, 500, 760].map((h, i) => ({
  id: `bar${i}`, kind: "rect", x: 70 + i * 178, y: 880 - h, width: 138, height: h, radius: 18,
  fill: i === 4 ? "highlight_accent" : "text_primary", enter: "slide_up", delay_ms: 100 + i * 110, duration_ms: 420,
}));
const window_ = [
  { id: "frame", kind: "rect", x: 210, y: 120, width: 580, height: 760, radius: 40, fill: "text_primary", enter: "fade", duration_ms: 400 },
  { id: "sky", kind: "rect", x: 250, y: 160, width: 500, height: 680, radius: 20, fill: "surface_color", enter: "fade", duration_ms: 400 },
  { id: "moon", kind: "circle", x: 600, y: 330, radius: 80, fill: "highlight_accent", enter: "slide_up", delay_ms: 250, duration_ms: 1100, loop_motion: "float" },
  { id: "bar", kind: "rect", x: 485, y: 160, width: 30, height: 680, fill: "text_primary", enter: "fade", duration_ms: 400 },
];

const drawn = (code) => ({ custom: { request: "", code, controls: [] } });

/** Out of the visor of somebody who falls through the stars and reaches for them. */
const VISOR = `
const far = Array.from({ length: 260 }, (_, i) => [rand(i) * TAU, 0.12 + rand(i + 500) * 0.9, rand(i + 900)]);
const glove = (side, up, open) => {
  const x = scene.w / 2 + side * lerp(470, 330, up), y = lerp(2100, 1260, up);
  const cloth = (x0) => linear(x0 - 150, 0, x0 + 150, 0, side < 0 ? ["#F4F1EA", "#8E93A8"] : ["#8E93A8", "#F4F1EA"]);
  const finger = (k, len) => {
    const a = -Math.PI / 2 + side * -0.12 + (k - 1.5) * lerp(0.06, 0.15, open), bx = x + (k - 1.5) * 70, end = along(limb(bx, y - 90, len, a, (u) => side * -0.5 * (1 - open) * u, 12), 1);
    const pts = limb(bx, y - 90, len, a, (u) => side * -0.5 * (1 - open) * u, 12);
    return [tube(pts, (u) => 42 - u * 5, { fill: cloth(bx), shadow: { color: "#05060F", size: 24, x: 0, y: 10 } }), circle(end.x, end.y, 37, { fill: cloth(bx) })];
  };
  const thumb = limb(x - side * 110, y + 20, 190, -Math.PI / 2 - side * lerp(0.4, 0.75, open), () => side * 0.3, 10), tip = along(thumb, 1);
  return group({ rotate: side * -10, around: [x, y] },
    path("M" + (x - 190) + " 2300 L" + (x - 130) + " " + (y + 90) + " L" + (x + 130) + " " + (y + 90) + " L" + (x + 190) + " 2300 Z", { fill: cloth(x) }),
    tube(thumb, (u) => 50 - u * 8, { fill: cloth(x - side * 110) }), circle(tip.x, tip.y, 42, { fill: cloth(x - side * 110) }),
    [0, 1, 2, 3].map((k) => finger(k, [190, 225, 215, 170][side < 0 ? 3 - k : k])),
    rect(x - 145, y - 120, 290, 240, { r: 90, fill: cloth(x) }),
    rect(x - 150, y + 96, 300, 54, { r: 27, fill: "#D6603A" }));
};
function draw(t) {
  const sway = [noise(t * 0.7, 3) * 26, noise(t * 0.6, 8) * 30], cx = scene.w / 2 + sway[0], cy = 760 + sway[1];
  const dark = step(t, at("dark?", 5.2) - 0.1, 0.9, "inOut"), reach = step(t, 1.2, 1.3, "inOut");
  const stars = far.map(([a, r, z]) => {
    const d = (z + t * 0.12) % 1, near = 1 / (1.05 - d), x = cx + Math.cos(a) * r * 330 * near, y = cy + Math.sin(a) * r * 330 * near;
    return [x, y, clamp(d * 1.6) * (1.2 + near * 0.9) * (1 - dark * 0.9)];
  });
  const breath = 0.5 + 0.5 * Math.sin(t * 2.1);
  return [
    rect(0, 0, scene.w, scene.h, { fill: radial(cx, cy, 1300, ["#2A2F63", "#10122E", "#06070F"]) }),
    circle(cx + 210, cy - 260, 430, { fill: radial(cx + 210, cy - 260, 430, [fade("#B65CC9", 0.42 * (1 - dark)), fade("#B65CC9", 0)]) }),
    circle(cx - 280, cy + 240, 460, { fill: radial(cx - 280, cy + 240, 460, [fade("#3F8BD8", 0.4 * (1 - dark)), fade("#3F8BD8", 0)]) }),
    dots(stars, { fill: "#FFF6DD" }),
    glove(-1, reach + noise(t, 1) * 0.03, step(t, 2, 0.9)), glove(1, clamp(reach * 0.94) + noise(t, 5) * 0.03, step(t, 2.2, 0.9)),
    ellipse(scene.w / 2, 1560, 420, 150, { fill: fade("#DDE8FF", 0.13 * breath), filter: { blur: 40 } }),
    layer({ cut: rect(46 + sway[0] * 0.3, 70 + sway[1] * 0.3, scene.w - 92, scene.h - 150, { r: 430, fill: "ink" }) }, rect(-20, -20, scene.w + 40, scene.h + 40, { fill: "#05060C" })),
    rect(46 + sway[0] * 0.3, 70 + sway[1] * 0.3, scene.w - 92, scene.h - 150, { r: 430, stroke: linear(0, 0, scene.w, scene.h, ["#C9CFE6", "#3B4060", "#8088A8"]), width: 16 }),
    path("M 150 620 Q 170 300 420 190", { stroke: fade("#FFFFFF", 0.32), width: 20 }),
  ];
}`;

/** One near star above, all the far ones below, and the line between them gives way. */
const DUEL = `
const many = Array.from({ length: 420 }, (_, i) => [rand(i) * 1240 - 80, rand(i + 700) * 1500, 1.5 + rand(i + 300) * 5, rand(i + 40)]);
function draw(t) {
  const win = step(t, at("still", 4) - 0.1, 0.8, "back"), y = lerp(860, 560, step(t, 1.7, 0.7, "inOut")) + (win ? lerp(0, 620, win) : 0);
  const tilt = 90 - win * 40, sunY = Math.min(y - 330, 520), glow = 1 + 0.03 * Math.sin(t * 5);
  const night = path("M 0 " + (y + tilt) + " L " + scene.w + " " + (y - tilt) + " L " + scene.w + " " + scene.h + " L 0 " + scene.h + " Z", { fill: linear(0, y, 0, scene.h, ["#241C63", "#0C0A2A"]) });
  return [
    rect(0, 0, scene.w, scene.h, { fill: linear(0, 0, 0, 1500, ["#FFB02E", "#FF7A3D"]) }),
    [0, 1, 2, 3].map((i) => circle(540, sunY, (330 + i * 170 + t * 26) * glow, { fill: fade("#FFF3C4", 0.17 - i * 0.03) })),
    Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU + t * 0.18, l = i % 2 ? 420 : 500; return poly([[540 + Math.cos(a - 0.07) * 330, sunY + Math.sin(a - 0.07) * 330], [540 + Math.cos(a) * l, sunY + Math.sin(a) * l], [540 + Math.cos(a + 0.07) * 330, sunY + Math.sin(a + 0.07) * 330]], { closed: true, fill: "#FFF3C4" }); }),
    circle(540, sunY, 290, { fill: radial(450, sunY - 100, 420, ["#FFFFFF", "#FFE98A", "#FFC02E"]) }),
    night,
    layer({ mask: night }, dots(many.map(([x, sy, r, p]) => [x + t * 6, y - 60 + sy, r * (0.6 + 0.6 * Math.abs(Math.sin(t * 2 + p * 9))) * step(t, 0.3 + p * 1.6, 0.4, "back")]), { fill: "#DCE4FF" })),
    line(-20, y + tilt, scene.w + 20, y - tilt, { stroke: "#FFFFFF", width: 20 }),
    text("1", 540, sunY + 10, { size: 300, weight: 900, align: "center", font: "display", fill: "#7A2400" }),
    text("100 billion", 540, y + 230, { size: 150, weight: 900, align: "center", font: "display", fill: "#FFFFFF", max: 940, lines: 1 }),
  ];
}`;

/** One hill, one tree, and the nights of a thousand years. */
const AGES = `
const sky = Array.from({ length: 170 }, (_, i) => [rand(i) * 1080, rand(i + 200) * 1050, 1.5 + rand(i + 50) * 4]);
const homes = Array.from({ length: 13 }, (_, i) => ({ x: -30 + i * 88, w: 78 + rand(i) * 26, h: 150 + rand(i + 9) * 430, from: 0.42 + rand(i + 30) * 0.32 }));
function draw(t) {
  const age = step(t, 0.2, at("So", 3) - 0.1, "inOut"), stop = step(t, at("So", 3) - 0.1, 0.4), turn = age * 5.5 * TAU + Math.PI;
  const day = clamp(0.5 + 0.5 * Math.cos(turn)) * (1 - stop), sun = turn - Math.PI / 2, ground = 1240, year = Math.round(lerp(1000, 2027, age));
  const tree = lerp(0.25, 1, step(age, 0, 0.8));
  return [
    rect(0, 0, scene.w, scene.h, { fill: linear(0, 0, 0, ground, [mix("#0B1030", "#4C9BE0", day), mix("#3A2C66", "#FFD9A0", day)]) }),
    dots(sky.map(([x, y, r]) => [x, y, r * (1 - day)]), { fill: "#FFF4D6" }),
    circle(540 + Math.cos(sun) * 640, 1050 + Math.sin(sun) * 760, 92, { fill: "#FFD75A", alpha: day }),
    circle(540 - Math.cos(sun) * 640, 1050 - Math.sin(sun) * 760, 70, { fill: "#F1EBD8", alpha: 1 - day }),
    homes.map((h) => { const up = step(age, h.from, 0.16, "back") * h.h, x = h.x, y = ground + 60 - up; return up > 1 && group({}, rect(x, y, h.w, up + 60, { fill: mix("#1B1A3E", "#7D7FA8", day) }),
      Array.from({ length: Math.floor(up / 52) }, (_, k) => [0, 1].map((c) => rect(x + 14 + c * (h.w / 2 - 4), y + 18 + k * 52, 18, 24, { r: 4, fill: "#FFCF5C", alpha: (rand(k * 7 + c + x) > 0.35 ? 1 : 0.1) * (1 - day * 0.8) })))); }),
    path("M -20 1300 Q 300 1130 640 1215 T 1100 1180 L 1100 1940 L -20 1940 Z", { fill: linear(0, 1150, 0, 1920, [mix("#16283B", "#5FA35A", day), mix("#0A121F", "#2F6A45", day)]) }),
    group({ scale: tree, around: [270, 1215], x: noise(t, 2) * 3 }, tube(limb(270, 1222, 230, -Math.PI / 2, (u) => 0.12 * Math.sin(t + u), 12), (u) => 24 - u * 12, { fill: mix("#23182A", "#6B4630", day) }),
      [[0, -270, 130], [-90, -200, 96], [92, -205, 100], [10, -370, 92]].map(([x, y, r], i) => blob(270 + x, 1215 + y, r, { wobble: 0.1, seed: i, turn: t * 0.1, fill: mix("#1C3A44", ["#4E9A4C", "#63B05A"][i % 2], day) }))),
    text(String(year), 540, 330, { size: 300, weight: 900, align: "center", font: "display", fill: "#FFFFFF", track: -0.03, shadow: { color: fade("#0B1030", 0.5), size: 30, x: 0, y: 8 } }),
  ];
}`;

/** Three, two, one: each number stands in the sky, larger and brighter than the last. */
const RANKS = `
const cuts = [0, at("stars.", 1.9) + 0.35, at("night", 4)], deep = ["#13386B", "#4A1D6E", "#090A14"], lit = ["#8FD0FF", "#FF9AD2", "#FFD15A"];
const sky = Array.from({ length: 200 }, (_, i) => [rand(i) * 1080, rand(i + 300) * 1920, 1.5 + rand(i + 90) * 4.5]);
function draw(t) {
  const n = t >= cuts[2] ? 2 : t >= cuts[1] ? 1 : 0, k = t - cuts[n], land = step(k, 0, 0.45, "back"), size = [820, 1010, 1240][n];
  const [dx, dy] = [noise(k * 30, 1), noise(k * 30, 7)].map((v) => v * 34 * (1 - step(k, 0.18, 0.35)) * (k > 0.18 ? 1 : 0));
  const c = lit[n], y = 800, out = n < 2 ? step(t, cuts[n + 1] - 0.22, 0.22, "in") : 0;
  return [
    rect(0, 0, scene.w, scene.h, { fill: radial(540, y, 1300, [mix(deep[n], c, 0.32), deep[n], mix(deep[n], "#000000", 0.5)]) }),
    dots(sky.map(([x, sy, r]) => [x, (sy + t * 40) % 1920, r]), { fill: fade("#FFFFFF", 0.8) }),
    Array.from({ length: n * 9 + 9 }, (_, i) => { const a = i / (n * 9 + 9) * TAU + t * 0.2; return line(540 + Math.cos(a) * 430, y + Math.sin(a) * 430, 540 + Math.cos(a) * lerp(430, 760 + n * 160, land), y + Math.sin(a) * lerp(430, 760 + n * 160, land), { stroke: fade(c, 0.45), width: 14 }); }),
    group({ x: dx, y: dy + out * 1500, scale: lerp(1.9, 1, land), around: [540, y], rotate: (1 - land) * -9 + out * 18 },
      Array.from({ length: 9 }, (_, i) => text(String(3 - n), 540 + (8 - i) * 5, y + (8 - i) * 7, { size, weight: 900, align: "center", font: "display", fill: mix(c, "#000000", 0.55) })),
      text(String(3 - n), 540, y, { size, weight: 900, align: "center", font: "display", fill: linear(0, y - 400, 0, y + 400, ["#FFFFFF", c]) })),
    k > 0.16 && ellipse(540, y + 470, lerp(100, 700, step(k, 0.16, 0.5)), lerp(20, 90, step(k, 0.16, 0.5)), { stroke: fade(c, 1 - step(k, 0.16, 0.6)), width: 16 }),
  ];
}`;

/** Every scene as [length in ms, template, headline, extras]. */
const FILMS = {
  explainer: {
    poster: 2.4,
    surface: "#3A7BFF", ink: PAPER, accent: "#FCC24C", font: FONT.bricolage, captions: ["word_highlight_pill", 4],
    scenes: [
      [3000, null, "Why is night dark?", { ...host("explaining"), transition_out: "soft_wipe_left" }],
      [3400, "motion_canvas", "Some light is still on its way", { motion_elements: rays }],
    ],
  },
  documentary: {
    poster: 5,
    surface: DARK, ink: PAPER, accent: "#FCC24C", font: FONT.manrope, captions: ["clean_subtitle_bar", 6],
    scenes: [
      [3400, "illustrated_pan", null, { ...photo("hubble.jpg"), camera_motion: "slow_push_in", transition_out: "crossfade" }],
      [3000, "illustrated_pan", null, { ...photo("earth-night.jpg"), camera_motion: "pan_right" }],
    ],
  },
  case_file: {
    poster: 1,
    surface: "#E9E2D0", ink: INK, accent: "#D6392F", font: FONT.space, captions: ["clean_subtitle_bar", 4],
    scenes: [
      [1500, "hook_title_card", "Who took the light?", {}],
      [1600, "illustrated_pan", "Billions of suns", { ...photo("hubble.jpg"), overlay: { headline: "Billions of suns", stat_value: null, badge: "Exhibit A" }, camera_motion: "slow_push_in" }],
      [1700, "motion_canvas", "Three clues", { motion_elements: board }],
      [1600, "illustrated_pan", "Still dark", { ...photo("earth-night.jpg"), camera_motion: "slow_pull_out" }],
    ],
  },
  quick_cuts: {
    poster: 1.95,
    surface: "#FF6DA6", ink: INK, accent: PAPER, font: FONT.bricolage, captions: ["kinetic_pop", 2],
    scenes: [
      [700, "illustrated_pan", "Stars.", photo("hubble.jpg")],
      [700, "hook_title_card", "Everywhere.", {}],
      [800, null, "Look up", host("surprised")],
      [700, "motion_canvas", null, { motion_elements: stars.map((s) => ({ ...s, delay_ms: s.delay_ms / 4 })) }],
      [900, "hook_title_card", "So why", {}],
      [800, "illustrated_pan", "is it", photo("earth-night.jpg")],
      [900, "hook_title_card", "DARK?", {}],
      [900, null, null, host("curious")],
    ],
  },
  story: {
    poster: 2,
    surface: "#2B2350", ink: "#FFF4E0", accent: "#FCC24C", font: FONT.instrument, preset: "paper_cutout", captions: ["word_highlight_pill", 4],
    scenes: [
      [3200, null, null, { ...host("curious"), motion_elements: stars.slice(0, 6), transition_out: "crossfade" }],
      [3200, "motion_canvas", "Raka could not sleep", { motion_elements: window_ }],
    ],
  },
  numbers: {
    poster: 1.5,
    surface: "#0F6B4F", ink: PAPER, accent: "#FCC24C", font: FONT.space, captions: ["word_highlight_pill", 4],
    scenes: [
      [2100, "kinetic_stat_callout", "stars in our galaxy", { overlay: { headline: "stars in our galaxy", stat_value: "100 billion", badge: null }, transition_out: "soft_wipe_up" }],
      [2200, "motion_canvas", "Space keeps growing", { motion_elements: bars, transition_out: "soft_wipe_up" }],
      [2100, "split_compare", "Day: One near star vs Night: All the far ones", {}],
    ],
  },
};

Object.assign(FILMS, {
  first_person: { poster: 3.4, surface: "#10122E", ink: PAPER, accent: "#FCC24C", font: FONT.manrope, captions: ["clean_subtitle_bar", 4], scenes: [[6400, "motion_canvas", null, drawn(VISOR)]] },
  versus: { poster: 2.9, surface: "#241C63", ink: PAPER, accent: "#FFB02E", font: FONT.bricolage, captions: ["word_highlight_pill", 4], scenes: [[6400, "motion_canvas", null, drawn(DUEL)]] },
  through_time: { poster: 5.4, surface: "#0B1030", ink: PAPER, accent: "#FFCF5C", font: FONT.instrument, captions: ["clean_subtitle_bar", 4], scenes: [[6400, "motion_canvas", null, drawn(AGES)]] },
  countdown: { poster: 3.2, surface: "#13386B", ink: PAPER, accent: "#FFD15A", font: FONT.bricolage, captions: ["word_highlight_pill", 4], scenes: [[6400, "motion_canvas", null, drawn(RANKS)]] },
});

/** Words spread over the film by their length. */
function words() {
  const weight = LINE.map((w) => w.length + 2);
  const total = weight.reduce((a, b) => a + b, 0);
  let at = 150;
  return LINE.map((word, i) => {
    const slot = (weight[i] / total) * (LENGTH_MS - 500);
    const cue = { word, start_ms: Math.round(at), end_ms: Math.round(at + slot * 0.9), emphasis: word === "dark?" };
    at += slot;
    return cue;
  });
}

export function directionDocument(name) {
  const film = FILMS[name];
  let start = 0;
  const scenes = film.scenes.map(([duration_ms, template, headline, extras], i) => {
    const scene = {
      scene_id: `${name}_${i}`, template, start_ms: start, duration_ms, narration_segment: headline ?? "", visual_prompt: "",
      background_asset_id: null, character_layer: null, overlay: { headline, stat_value: null, badge: null },
      camera_motion: "static", transition_out: "cut", ...extras,
    };
    start += duration_ms;
    return scene;
  });
  if (start !== LENGTH_MS) throw new Error(`${name} lasts ${start} ms`);
  const owner = id("raka-curious.svg");
  return {
    schema_version: "1.0", video_id: owner, identity_version_id: owner, canvas: { width: 1080, height: 1920, fps: 30 },
    style_tokens: {
      preset: film.preset ?? "editorial_2d", surface_color: film.surface, brand_accent: film.accent,
      highlight_accent: film.accent, text_primary: film.ink, font_display: film.font, font_body: film.font,
    },
    audio: { narration_asset_id: owner, bgm_asset_id: null, bgm_duck_db: -22, target_lufs: -14 },
    captions: { style: film.captions[0], max_words_per_chunk: film.captions[1], safe_bottom_px: 300, words: words() },
    scenes,
  };
}

/** Every direction and the second of its poster. */
export const DIRECTIONS = Object.entries(FILMS).map(([name, film]) => [name, film.poster]);
