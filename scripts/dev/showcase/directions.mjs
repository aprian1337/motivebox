// One narration, directed in each of the six ways. Studio shows these where a person picks one.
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
