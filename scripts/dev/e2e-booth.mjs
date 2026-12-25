#!/usr/bin/env node
// Reads a script in the recording booth with a voice from a file, uses it, and checks that it becomes
// the narration. Runs against `pnpm dev:mock` and needs an FFmpeg with flite.
//
//   npm i -g playwright && NODE_PATH=$(npm root -g) node scripts/dev/e2e-booth.mjs [folder for pictures]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const studio = process.env.STUDIO_URL ?? "http://localhost:5173";
const api = `${process.env.MOTIVEBOX_URL ?? "http://127.0.0.1:8080"}/api/v1`;
const pictures = process.argv[2];

async function call(method, at, body) {
  const resp = await fetch(api + at, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  assert.ok(resp.ok, `${method} ${at}: HTTP ${resp.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
async function run(video, stage) {
  let job = await call("POST", `/videos/${video}/stages/${stage}`, {});
  while (["queued", "running"].includes(job.status)) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    job = await call("GET", `/jobs/${job.id}`);
  }
  assert.equal(job.status, "succeeded", `${stage}: ${job.last_error}`);
}
const step = (text) => console.log(`ok  ${text}`);

const dir = await mkdtemp(path.join(tmpdir(), "booth-"));
const voice = path.join(dir, "voice.wav");
const words = "Two days after training your legs hurt more than on the first day and nobody told you why";
execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", `flite=text='${words}':voice=rms`, "-ar", "48000", voice]);

const project = await call("POST", "/projects", { name: "Booth check", language: "en" });
const identity = await call("GET", `/projects/${project.id}/identity/latest`);
const video = await call("POST", "/videos", {
  project_id: project.id, identity_version_id: identity.id, title: "Read aloud", topic_brief: "Why do muscles ache?", target_duration_sec: 30,
});
// The stand-in hears the words that were spoken last, so the generated voice comes first.
for (const stage of ["script", "voice"]) await run(video.id, stage);
const before = (await call("GET", `/videos/${video.id}/production`)).narration;

const browser = await chromium.launch({
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${voice}`],
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, locale: "en-US" });
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  const picture = (name) => pictures && page.screenshot({ path: path.join(pictures, `${name}.png`) });
  const door = page.locator(".own-voice .booth-main");
  const pill = page.locator(".booth-right .booth-main");
  const blocks = page.locator(".booth-strip button");
  const done = (state) => page.locator(`.booth-strip button[data-state="${state}"]`).count();

  await page.goto(`${studio}/studio?video=${video.id}`);
  await door.click();
  await page.locator(".booth-check .booth-main").click();
  await page.getByText("That sounds good.").waitFor();
  await picture("check");
  await page.locator(".booth-check .booth-main").click();
  const parts = await blocks.count();
  assert.ok(parts >= 3, "the script is read in parts");
  await page.locator('.booth[data-activity="still"]').press("Space");
  await page.locator('.booth[data-activity="recording"]').waitFor();
  await page.waitForTimeout(3000);
  assert.ok((await page.locator('.booth-words [data-state="said"]').count()) >= 3, "the words follow the voice");
  await picture("reading");
  await pill.click();
  await page.locator(".booth-strip li:nth-child(1) [data-state=done]").waitFor();
  assert.match(await page.locator(".booth-where").innerText(), /Part 2/);
  step("the first part is read, and the next one starts by itself");

  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByText(`1 of ${parts} parts are recorded`).waitFor();
  await door.click();
  await page.locator(".booth-strip li:nth-child(1) [data-state=done]").waitFor();
  assert.equal(await done("done"), 1);
  step("a take survives a page that was closed");

  await page.locator(".booth-record").click();
  for (let i = 1; i < parts; i += 1) {
    await page.locator(`.booth-strip li:nth-child(${i + 1}) [data-state=live]`).waitFor();
    await page.waitForTimeout(2500);
    await pill.click();
  }
  await pill.getByText("Use it").waitFor();
  assert.equal(await done("done"), parts);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await picture("done");
  await pill.click();
  await page.locator(".booth").waitFor({ state: "detached" });

  let narration = before;
  for (let i = 0; i < 40 && narration.asset_id === before.asset_id; i += 1) {
    await page.waitForTimeout(500);
    narration = (await call("GET", `/videos/${video.id}/production`)).narration;
  }
  assert.notEqual(narration.asset_id, before.asset_id, "the recording is the narration");
  assert.ok(narration.matches_script);
  const heard = path.join(dir, "narration.mp3");
  await writeFile(heard, Buffer.from(await (await fetch(new URL(narration.url, api))).arrayBuffer()));
  const file = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,channels:format=duration", "-of", "default=nw=1:nk=1", heard]).toString().trim().split("\n");
  assert.deepEqual(file.slice(0, 2), ["mp3", "1"]);
  assert.ok(Math.abs(narration.duration_ms - Number(file[2]) * 1000) < 200);
  assert.deepEqual(problems, []);
  step(`${parts} parts joined into a narration of ${(narration.duration_ms / 1000).toFixed(1)} s`);
} finally {
  await browser.close();
  await call("DELETE", `/projects/${project.id}`).catch(() => undefined);
  await rm(dir, { recursive: true, force: true });
}
