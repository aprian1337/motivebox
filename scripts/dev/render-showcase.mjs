#!/usr/bin/env node
// Renders the short clips on the home page, and one for each way to direct an episode, with the same
// templates and renderer Studio uses.
//
//   pnpm -r build && node scripts/dev/render-showcase.mjs [clip-id ...]
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIRECTIONS, directionDocument, PICTURES } from "./showcase/directions.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "workers/renderer/package.json"));
const { bundle } = await import(require.resolve("@remotion/bundler"));
const { renderMedia, selectComposition } = await import(require.resolve("@remotion/renderer"));

const INK = "#19171C";
const PAPER = "#FFFFFF";
const FONT = {
  instrument: "'Instrument Sans Variable', 'Instrument Sans', sans-serif",
  bricolage: "'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif",
  space: "'Space Grotesk Variable', 'Space Grotesk', sans-serif",
  manrope: "'Manrope Variable', 'Manrope', sans-serif",
};
const ART = "00000000-0000-7000-8000-0000000000a1";
const HOST = "00000000-0000-7000-8000-0000000000a2";

const file = (name, mime) =>
  `data:${mime};base64,${readFileSync(path.join(root, name)).toString("base64")}`;
const photo = (name) => file(`scripts/dev/showcase/${name}`, "image/jpeg");
const raka = (name) => file(`assets/cast/raka-${name}.svg`, "image/svg+xml");

const bars = [180, 230, 300, 390, 510, 660].map((h, i) => ({
  id: `bar${i}`, kind: "rect", x: 80 + i * 145, y: 860 - h, width: 112, height: h, radius: 18,
  fill: i === 5 ? "brand_accent" : "text_primary", enter: "slide_up", delay_ms: 150 + i * 130, duration_ms: 520,
}));

const beans = [[210, 300], [500, 210], [790, 300], [300, 560], [690, 560], [500, 760]].map(([x, y], i) => ({
  id: `dot${i}`, kind: "circle", x, y, radius: 84, fill: i % 2 ? "brand_accent" : "text_primary",
  enter: "pop", loop_motion: "float", delay_ms: 120 * i, duration_ms: 420,
}));

const clips = {
  earth: {
    template: "illustrated_pan", headline: "Europe never really sleeps", surface: "#05070D", ink: PAPER,
    accent: "#FCC24C", font: FONT.manrope, photo: "earth-night.jpg", camera: "slow_push_in",
    words: ["Each", "light", "is", "a", "city."],
  },
  heart: {
    template: "kinetic_stat_callout", headline: "beats every single day", stat: "100,000", surface: "#FF6DA6",
    ink: INK, accent: INK, font: FONT.bricolage, preset: "paper_cutout",
    art: [
      { id: "line", kind: "path", path_d: "M 40 520 H 300 L 370 520 L 430 250 L 520 800 L 590 430 L 640 520 H 960", stroke: "text_primary", fill: "none", stroke_width: 30, enter: "draw_stroke", duration_ms: 1500 },
      { id: "dot", kind: "circle", x: 960, y: 520, radius: 44, fill: "text_primary", enter: "pop", loop_motion: "pulse", delay_ms: 1300 },
    ],
    words: ["Without", "you", "ever", "asking."],
  },
  host: {
    template: "character_explain", headline: "Your brain guesses first", surface: "#FCC24C", ink: INK, accent: INK,
    font: FONT.bricolage, host: "surprised", words: ["Then", "it", "checks", "later."],
  },
  coffee: {
    wide: true, template: "illustrated_pan", headline: "Coffee does not give you energy", surface: "#1B0F08",
    ink: PAPER, accent: "#FCC24C", font: FONT.instrument, photo: "coffee.jpg", camera: "slow_push_in",
    words: ["It", "hides", "the", "tired."],
  },
  interest: {
    template: "hook_title_card", headline: "Slow, then all at once", surface: "#B593FF", ink: INK, accent: PAPER,
    font: FONT.space, preset: "clean_motion_graphics", art: bars, words: ["That", "is", "compound", "interest."],
  },
  galaxy: {
    template: "hook_title_card", headline: "None of these are stars", surface: "#04050A", ink: PAPER, accent: "#4CC38A",
    font: FONT.space, photo: "hubble.jpg", camera: "slow_pull_out", words: ["Each", "one", "is", "a", "galaxy."],
  },
  bacteria: {
    template: "hook_title_card", headline: "You are half bacteria", surface: "#4CC38A", ink: INK, accent: PAPER,
    font: FONT.manrope, art: beans, words: ["By", "cell", "count,", "roughly."],
  },
  sleep: {
    wide: true, template: "split_compare", headline: "Myth: Catch up on sleep vs Fact: Keep one bedtime",
    surface: "#3A7BFF", ink: PAPER, accent: "#FCC24C", font: FONT.bricolage, words: [],
  },
};

const DURATION_MS = 3600;

function documentFor(id, clip) {
  return {
    schema_version: "1.0", video_id: HOST, identity_version_id: HOST,
    canvas: clip.wide ? { width: 1920, height: 1080, fps: 30 } : { width: 1080, height: 1920, fps: 30 },
    style_tokens: {
      preset: clip.preset ?? "editorial_2d", surface_color: clip.surface, brand_accent: clip.accent,
      highlight_accent: clip.accent, text_primary: clip.ink, font_display: clip.font, font_body: clip.font,
    },
    audio: { narration_asset_id: HOST, bgm_asset_id: null, bgm_duck_db: -22, target_lufs: -14 },
    captions: {
      style: "word_highlight_pill", safe_bottom_px: clip.wide ? 96 : 300, max_words_per_chunk: 5,
      words: clip.words.map((word, i) => ({ word, start_ms: 900 + i * 420, end_ms: 1300 + i * 420 })),
    },
    scenes: [{
      scene_id: id, template: clip.template, start_ms: 0, duration_ms: DURATION_MS, narration_segment: clip.headline,
      visual_prompt: "", background_asset_id: clip.photo ? ART : null,
      character_layer: clip.host ? { character_id: HOST, sprite_asset_id: HOST, expression: clip.host, position: "bottom_center" } : null,
      overlay: { headline: clip.headline, stat_value: clip.stat ?? null, badge: null },
      camera_motion: clip.camera ?? "static", transition_out: "cut", motion_elements: clip.art ?? [],
    }],
  };
}

const wanted = process.argv.slice(2);
const work = mkdtempSync(path.join(os.tmpdir(), "showcase-"));
const browserExecutable = process.env.CHROMIUM_PATH ?? null;
const serveUrl = await bundle({
  entryPoint: path.join(root, "packages/compositions/src/remotion-entry.tsx"),
  outDir: path.join(work, "bundle"),
  webpackOverride: (config) => ({
    ...config,
    resolve: { ...config.resolve, extensionAlias: { ".js": [".ts", ".tsx", ".js"] } },
  }),
});

async function render(id, folder, inputProps, { scale, crf, still }) {
  const composition = await selectComposition({ serveUrl, id: "MotiveboxVideo", inputProps, browserExecutable });
  const raw = path.join(work, `${id}.mp4`);
  const out = path.join(root, "apps/studio/public", folder, id);
  await renderMedia({
    composition, serveUrl, inputProps, codec: "h264", crf: 14, muted: true, outputLocation: raw,
    scale, browserExecutable,
  });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-c:v", "libx264", "-preset", "slow", "-crf", `${crf}`, "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${out}.mp4`]);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", `${still}`, "-i", raw, "-frames:v", "1", "-quality", "80", `${out}.webp`]);
  console.log(id);
}

const isWanted = (id) => wanted.length === 0 || wanted.includes(id);
for (const [id, clip] of Object.entries(clips).filter(([id]) => isWanted(id))) {
  const assetUrls = {};
  if (clip.photo) assetUrls[ART] = photo(clip.photo);
  if (clip.host) assetUrls[HOST] = raka(clip.host);
  await render(id, "showcase", { document: documentFor(id, clip), assetUrls }, { scale: 0.5, crf: 27, still: 2.4 });
}
const pictures = Object.fromEntries(
  Object.entries(PICTURES).map(([id, name]) => [
    id, name.endsWith(".svg") ? file(`assets/cast/${name}`, "image/svg+xml") : photo(name),
  ])
);
for (const [id, still] of DIRECTIONS.filter(([id]) => isWanted(id))) {
  await render(id, "directions", { document: directionDocument(id), assetUrls: pictures }, { scale: 1 / 3, crf: 29, still });
}
rmSync(work, { recursive: true });
