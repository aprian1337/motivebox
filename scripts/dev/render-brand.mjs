#!/usr/bin/env node
// Draws the pictures of the brand that cannot be SVG: favicon.ico and the home screen icon for both
// apps, and the headers of the emails (mail apps show no SVG).
//
//   npm i -g playwright && NODE_PATH=$(npm root -g) node scripts/dev/render-brand.mjs
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const svg = (name) =>
  `data:image/svg+xml;base64,${readFileSync(path.join(root, "assets", name)).toString("base64")}`;
const studio = path.join(root, "apps/studio/public");
const admin = path.join(root, "apps/admin/public");

const INK = "#19171c";
const YELLOW = "#fcc24c";
const PINK = "#ff6da6";
const GREEN = "#4cc38a";
const VIOLET = "#b593ff";
const BLUE = "#2f6fff";

const browser = await chromium.launch();

async function draw(html, width, height, scale = 1, transparent = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{overflow:hidden}img{display:block}</style>${html}`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  const png = await page.screenshot({ omitBackground: transparent });
  await page.close();
  return png;
}

/** An .ico that holds PNGs, which every browser since Internet Explorer 11 reads. */
function ico(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pictures.map(({ png }) => png)]);
}

const sizes = [16, 32, 48];
const pictures = [];
for (const size of sizes) {
  const icon = `<img src="${svg("brand/favicon.svg")}" width="${size}" height="${size}">`;
  pictures.push({ size, png: await draw(icon, size, size, 1, true) });
}
for (const folder of [studio, admin]) {
  writeFileSync(path.join(folder, "favicon.ico"), ico(pictures));
  copyFileSync(path.join(root, "assets/brand/favicon.svg"), path.join(folder, "favicon.svg"));
}
// iOS rounds the corners itself, so the yellow fills the square.
const touch = await draw(
  `<body style="background:${YELLOW}"><img src="${svg("brand/motivebox-app-icon.svg")}" width="180" height="180">`,
  180, 180,
);
for (const folder of [studio, admin]) writeFileSync(path.join(folder, "apple-touch-icon.png"), touch);

// 560 wide in the email, drawn at twice that. The logo is part of the picture, so a mail app that
// turns colors around for dark mode leaves it as it is.
const logo = (left, top, width) =>
  `<img src="${svg("brand/motivebox-wordmark-light.svg")}" width="${width}" style="position:absolute;left:${left}px;top:${top}px">`;
const host = (pose) =>
  `<img src="${svg(`cast/raka-${pose}.svg`)}" height="300" style="position:absolute;right:16px;top:14px">`;
const at = (style, inner = "") => `<div style="position:absolute;${style}">${inner}</div>`;
const line = (left, top, width, color) => at(`left:${left}px;top:${top}px;width:${width}px;height:8px;border-radius:4px;background:${color}`);

const scenes = {
  // The box on its way: the hop of the logo as frames of a clip.
  welcome: [YELLOW, "explaining", [[40, 168, 0], [92, 136, 24], [144, 124, 52], [196, 140, 78], [246, 168, 102]].map(([x, y, turn], i) =>
    at(`left:${x}px;top:${y}px;width:28px;height:28px;border-radius:4px;background:${i === 4 ? BLUE : `rgba(255,255,255,${[0.25, 0.4, 0.6, 0.85][i]})`};transform:rotate(${turn}deg)`)).join("")],
  // Two notes on a scene, the newest in front.
  notes: [VIOLET, "curious",
    at("left:88px;top:112px;width:196px;height:60px;border-radius:14px;background:#fff;opacity:.55") +
    at("left:40px;top:132px;width:212px;height:68px;border-radius:14px;background:#fff",
      at(`left:16px;top:20px;width:28px;height:28px;border-radius:50%;background:${PINK}`) + line(58, 21, 124, VIOLET) + line(58, 39, 84, VIOLET))],
  // A finished clip with its tick.
  approved: [GREEN, "surprised",
    at("left:40px;top:116px;width:212px;height:84px;border-radius:14px;background:#fff",
      at(`left:18px;top:18px;width:48px;height:48px;border-radius:50%;background:${INK}`,
        `<svg width="48" height="48" viewBox="0 0 48 48" fill="none"><path d="M15 25l6.5 6.5L34 18" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>`) +
      line(84, 28, 104, GREEN) + line(84, 48, 68, GREEN))],
};
const emails = path.join(studio, "email");
mkdirSync(emails, { recursive: true });
for (const [name, [color, pose, props]] of Object.entries(scenes)) {
  const html = `<body style="background:${color}">${logo(40, 36, 196)}${props}${host(pose)}`;
  writeFileSync(path.join(emails, `${name}.png`), await draw(html, 560, 232, 2));
}
writeFileSync(path.join(emails, "plain.png"), await draw(`<body style="background:${YELLOW}">${logo(40, 30, 196)}`, 560, 94, 2));
await browser.close();
