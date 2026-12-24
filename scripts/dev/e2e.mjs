#!/usr/bin/env node
// Drives the running stack from an idea to a mastered MP4 and checks the result.
// Needs motivebox-server, the renderer and (to avoid spend) scripts/dev/mock-openrouter.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const base = process.env.MOTIVEBOX_URL ?? "http://127.0.0.1:8080";
const out = process.env.OUT ?? "/tmp/motivebox-e2e.mp4";

async function call(method, path, body, expected) {
  const resp = await fetch(base + path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  if (expected ? resp.status !== expected : !resp.ok) {
    throw new Error(`${method} ${path}: HTTP ${resp.status} ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s  ${text}`);

const project = await call("POST", "/api/v1/projects", { name: `E2E ${new Date().toISOString()}`, language: "en" });
const identity = await call("GET", `/api/v1/projects/${project.id}/identity/latest`);
const cast = await call("GET", `/api/v1/projects/${project.id}/characters`);
assert.equal(Object.keys(cast[0].approved_sprite_ids_json).length, 4, "host has four sprites");
const video = await call("POST", "/api/v1/videos", {
  project_id: project.id,
  identity_version_id: identity.id,
  title: "Why muscles ache",
  topic_brief: "Why do muscles feel sore two days after a workout?",
  target_duration_sec: 30,
});
const production = () => call("GET", `/api/v1/videos/${video.id}/production`);

async function stage(name, payload = {}) {
  let job = await call("POST", `/api/v1/videos/${video.id}/stages/${name}`, { payload_json: payload });
  const seen = new Set();
  while (["queued", "running"].includes(job.status)) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    job = await call("GET", `/api/v1/jobs/${job.id}`);
    seen.add(job.progress_pct);
  }
  assert.equal(job.status, "succeeded", `${name}: ${job.last_error}`);
  step(`${name} (progress ${[...seen].join(", ")})`);
  return job;
}

await stage("research");
await stage("script");
await stage("voice");
await stage("scene_plan");

let state = await production();
assert.ok(state.research.sources.length > 0);
assert.equal(state.hook_options.length, 3);
assert.ok(state.narration.duration_ms > 5000);
const scenes = state.scene_document.scenes;
assert.ok(scenes.length >= 4);
const missing = state.scene_document.captions.words.length !== state.narration.words.length;
assert.equal(missing, false, "every narrated word is captioned");

const target = scenes.find((s) => s.template === "motion_canvas") ?? scenes[0];
await stage("scene_regen", { scene_id: target.scene_id, prompt: target.visual_prompt });
state = await production();
const narration = state.narration.words;
for (let again = 0; again < 4; again += 1) await stage("scene_regen", { scene_id: target.scene_id, prompt: target.visual_prompt });
state = await production();
assert.deepEqual(state.narration.words, narration, "drawing a scene leaves the narration alone");
const drawn = state.scene_document.scenes.find((s) => s.scene_id === target.scene_id);
assert.equal(drawn.motion_elements.length, 4, "the invalid shape was dropped, the rest kept");
for (const scene of state.scene_document.scenes) {
  if (scene.scene_id !== target.scene_id) assert.deepEqual(scene, scenes.find((s) => s.scene_id === scene.scene_id));
}

const edited = structuredClone(state.scene_document);
edited.scenes[0].overlay.headline = "Not lactic acid";
await call("PUT", `/api/v1/videos/${video.id}/scene-document`, { base_revision: state.scene_revision, scene_document: edited });
await call("PUT", `/api/v1/videos/${video.id}/scene-document`, { base_revision: state.scene_revision, scene_document: edited }, 409);
step("scene edits saved, stale save refused");

let unwanted = await call("POST", `/api/v1/videos/${video.id}/stages/render`, { payload_json: {} });
const refresh = async () => (unwanted = await call("GET", `/api/v1/jobs/${unwanted.id}`));
while ((await refresh()).progress_pct < 25) await new Promise((resolve) => setTimeout(resolve, 300));
await call("POST", `/api/v1/jobs/${unwanted.id}/cancel`);
assert.equal((await refresh()).status, "canceled");
step("export canceled half way");

await stage("render");
state = await production();
assert.equal(state.exports.length, 1);
const [exported] = state.exports;
const file = await fetch(base + exported.download_url);
assert.match(file.headers.get("content-disposition"), /attachment/);
writeFileSync(out, Buffer.from(await file.arrayBuffer()));
const partial = await fetch(base + exported.url, { headers: { range: "bytes=0-99" } });
assert.equal(partial.status, 206);
assert.equal((await partial.arrayBuffer()).byteLength, 100);

const probe = JSON.parse(
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate:format=duration", "-of", "json", out], { encoding: "utf8" })
);
const picture = probe.streams.find((s) => s.width);
assert.deepEqual([picture.codec_name, picture.width, picture.height], ["h264", 1080, 1920]);
assert.ok(probe.streams.some((s) => s.codec_name === "aac"));
assert.ok(Math.abs(Number(probe.format.duration) * 1000 - state.narration.duration_ms) < 250);
step(`MP4 ${(exported.bytes / 1e6).toFixed(1)} MB, ${probe.format.duration}s, rendered in ${(exported.render_duration_ms / 1000).toFixed(1)}s, provider cost $${state.total_usd_cost}`);
step(`saved to ${out}`);
