#!/usr/bin/env node
// Draws one picture for each look in Studio, with the renderer that makes the videos, so that a look
// shows how things are drawn in it and not only its colors. It also checks that text can be read.
//
//   pnpm -r build && node scripts/dev/render-looks.mjs [--sheet] [look-id ...]
//
// `--sheet` also puts them on contact sheets in the folder for temporary files, to compare them.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const from = (place) => createRequire(path.join(root, place, "package.json"));
const { bundle } = await import(from("workers/renderer").resolve("@remotion/bundler"));
const { openBrowser, renderStill, selectComposition } = await import(from("workers/renderer").resolve("@remotion/renderer"));
const { build } = createRequire(from("apps/studio").resolve("vite"))("esbuild");

const out = path.join(root, "apps/studio/public/looks");
const work = mkdtempSync(path.join(os.tmpdir(), "looks-"));
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [path.join(root, "apps/studio/src/lib/looks.ts")],
  outfile: path.join(work, "looks.mjs"), bundle: true, format: "esm", logLevel: "error",
  external: ["react"], banner: { js: "" },
  plugins: [{ name: "words", setup: (b) => b.onLoad({ filter: /i18n\.ts$/ }, () => ({ contents: "export const t = (s) => s;" })) }],
});
const { LOOKS } = await import(pathToFileURL(path.join(work, "looks.mjs")).href);
const GROUPS = ["drawn", "painted", "print", "craft", "film", "screen", "charts", "heritage"];
const pictures = Object.assign({}, ...(await Promise.all(GROUPS.map((g) => import(`./looks/${g}.mjs`)))).map((m) => m.default));
const kit = readFileSync(path.join(root, "scripts/dev/looks/kit.js"), "utf8");

const light = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const wrong = [];
const ids = new Set(LOOKS.map((l) => l.id));
if (ids.size !== LOOKS.length || new Set(LOOKS.map((l) => l.name)).size !== LOOKS.length) wrong.push("two looks have the same id or name");
for (const id of Object.keys(pictures)) if (!ids.has(id)) wrong.push(`${id}: a picture without a look`);
for (const { id, tokens } of LOOKS) {
  if (!pictures[id]) wrong.push(`${id}: no picture`);
  if ((tokens.art ?? "").length > 600) wrong.push(`${id}: the words are too long`);
  const [text, accent] = [tokens.text_primary, tokens.brand_accent].map((c) => contrast(c, tokens.surface_color));
  if (text < 4.5) wrong.push(`${id}: text has a contrast of ${text.toFixed(1)}`);
  if (accent < 2.5) wrong.push(`${id}: the accent has a contrast of ${accent.toFixed(1)}`);
}

const ID = "00000000-0000-7000-8000-0000000000a1";
const documentFor = (look) => ({
  schema_version: "1.0", video_id: ID, identity_version_id: ID,
  canvas: { width: 960, height: 720, fps: 30 }, style_tokens: look.tokens,
  audio: { narration_asset_id: ID, bgm_asset_id: null, bgm_duck_db: -22, target_lufs: -14 },
  captions: { style: "word_highlight_pill", safe_bottom_px: 90, words: [] },
  world: { brief: "", code: kit },
  scenes: [{
    scene_id: look.id, template: "hook_title_card", start_ms: 0, duration_ms: 3000, narration_segment: "", visual_prompt: "",
    background_asset_id: null, character_layer: null, overlay: { headline: null, stat_value: null, badge: null },
    camera_motion: "static", transition_out: "cut", motion_elements: [],
    custom: { code: `const picture = ${pictures[look.id]};\nfunction draw(t) { return picture(t); }`, controls: [] },
  }],
});

const args = process.argv.slice(2);
const wanted = args.filter((a) => a !== "--sheet");
const chosen = LOOKS.filter((l) => pictures[l.id] && (wanted.length === 0 || wanted.includes(l.id) || wanted.includes(l.group)));
const browserExecutable = process.env.CHROMIUM_PATH ?? null;
const serveUrl = await bundle({
  entryPoint: path.join(root, "packages/compositions/src/remotion-entry.tsx"),
  outDir: path.join(work, "bundle"),
  webpackOverride: (config) => ({
    ...config, resolve: { ...config.resolve, extensionAlias: { ".js": [".ts", ".tsx", ".js"] } },
  }),
});
const puppeteerInstance = await openBrowser("chrome", { browserExecutable });
const queue = [...chosen];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let look; (look = queue.shift()); ) {
    const inputProps = { document: documentFor(look), assetUrls: {} };
    const failed = [];
    const shared = {
      serveUrl, inputProps, browserExecutable, puppeteerInstance,
      onBrowserLog: ({ text }) => text.startsWith("[custom scene") && failed.push(text),
    };
    const composition = await selectComposition({ ...shared, id: "MotiveboxVideo" });
    const raw = path.join(work, `${look.id}.png`);
    await renderStill({ ...shared, composition, frame: 60, output: raw });
    if (failed.length) wrong.push(`${look.id}: ${failed[0].slice(0, 400)}`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-vf", "scale=480:-1:flags=lanczos", "-quality", "74", path.join(out, `${look.id}.webp`)]);
  }
}));
await puppeteerInstance.close({ silent: true });
if (args.includes("--sheet")) {
  for (let i = 0; i < chosen.length; i += 16) {
    const part = chosen.slice(i, i + 16);
    const sheet = path.join(os.tmpdir(), `looks-${i / 16 + 1}.jpg`);
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", ...part.flatMap((l) => ["-i", path.join(work, `${l.id}.png`)]),
      "-filter_complex",
      part.length === 1 ? "scale=480:360" : `${part.map((_, j) => `[${j}]scale=480:360[s${j}]`).join(";")};${part.map((_, j) => `[s${j}]`).join("")}xstack=inputs=${part.length}:fill=white:layout=${part.map((_, j) => `${(j % 4) * 488}_${Math.floor(j / 4) * 368}`).join("|")}`,
      "-frames:v", "1", "-q:v", "3", sheet,
    ]);
    console.log(sheet, part.map((l) => l.id).join(" "));
  }
}
const bytes = chosen.reduce((sum, l) => sum + statSync(path.join(out, `${l.id}.webp`)).size, 0);
rmSync(work, { recursive: true });
console.log(`${chosen.length} of ${LOOKS.length} looks, ${Math.round(bytes / 1024)} KB`);
if (wrong.length) {
  console.error(wrong.join("\n"));
  process.exit(1);
}
