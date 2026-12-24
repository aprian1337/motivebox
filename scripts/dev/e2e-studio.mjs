#!/usr/bin/env node
// Checks the everyday Studio work around an episode: identity, cast, voice, publishing, deleting.
// Runs against `pnpm dev:mock`. The video itself is covered by e2e.mjs.
import assert from "node:assert/strict";

const base = process.env.MOTIVEBOX_URL ?? "http://127.0.0.1:8080";

async function send(method, path, body) {
  return fetch(base + path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function call(method, path, body, expected) {
  const resp = await send(method, path, body);
  const text = await resp.text();
  if (expected ? resp.status !== expected : !resp.ok) {
    throw new Error(`${method} ${path}: HTTP ${resp.status} ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

const step = (text) => console.log(`ok  ${text}`);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function finish(job) {
  while (["queued", "running"].includes(job.status)) {
    await wait(300);
    job = await call("GET", `/api/v1/jobs/${job.id}`);
  }
  assert.equal(job.status, "succeeded", `${job.stage}: ${job.last_error}`);
}

const project = await call("POST", "/api/v1/projects", { name: "Studio check", language: "en" });
const other = await call("POST", "/api/v1/projects", { name: "Another channel", language: "en" });
const at = `/api/v1/projects/${project.id}`;

assert.equal((await call("PATCH", at, { name: " Renamed " })).name, "Renamed");
await call("PATCH", at, { name: " " }, 400);

const v1 = await call("GET", `${at}/identity/latest`);
const v2 = await call("POST", `${at}/identity`, {
  ...v1,
  style_bible_json: { ...v1.style_bible_json, brand_accent: "#FF6DA6" },
  content_rules_json: { avoid: "miracle cures", sign_off: "See you tomorrow." },
  locks_json: { enforce_palette: true },
}, 201);
await call("POST", `${at}/identity`, { ...v1, style_bible_json: {} }, 400);
assert.deepEqual((await call("GET", `${at}/identity`)).map((v) => v.version_num), [2, 1]);
step("project renamed, identity versions listed, an incomplete look refused");

const heard = await send("POST", `${at}/voice-preview`, { text: "This is how I sound." });
assert.equal(heard.headers.get("content-type"), "audio/mpeg");
assert.ok((await heard.arrayBuffer()).byteLength > 1000);
await call("POST", `${at}/voice-preview`, { text: "x".repeat(201) }, 400);
step("voice preview speaks");

const sari = await call("POST", `${at}/characters`, { name: "Sari", role: "supporting", traits_json: { description: "Yellow raincoat, short curly hair" } }, 201);
const cast = async () => call("GET", `${at}/characters`);
const drawing = await call("POST", `${at}/characters/${sari.id}/drawings`, undefined, 202);
await call("POST", `${at}/characters/${sari.id}/drawings`, undefined, 409);
assert.ok((await cast()).find((c) => c.id === sari.id).drawing, "a running drawing is visible after a reload");
await finish(drawing);
let drawn = (await cast()).find((c) => c.id === sari.id);
assert.equal(Object.keys(drawn.draft_sprite_urls).length, 4);
assert.equal(Object.keys(drawn.sprite_urls).length, 0, "nothing is used before it is kept");
drawn = await call("PUT", `${at}/characters/${sari.id}/drawings`, { keep: ["neutral", "curious"] });
assert.deepEqual(Object.keys(drawn.sprite_urls).sort(), ["curious", "neutral"]);
assert.deepEqual(drawn.draft_sprite_urls, {});
await call("PATCH", `${at}/characters/${sari.id}`, { role: "host", name: "Sari Dewi" });
assert.deepEqual((await cast()).map((c) => [c.name, c.role]), [["Sari Dewi", "host"], ["Raka", "supporting"]]);
step("character drawn, two drawings kept, promoted to host");

const video = await call("POST", "/api/v1/videos", {
  project_id: project.id, identity_version_id: v1.id, title: "Check", topic_brief: "Why do muscles ache?", target_duration_sec: 30,
}, 201);
const on = `/api/v1/videos/${video.id}`;
for (const stage of ["script", "voice", "scene_plan"]) await finish(await call("POST", `${on}/stages/${stage}`, {}));
await call("PUT", `${on}/identity`, { identity_version_id: v2.id });
let made = await call("GET", `${on}/production`);
assert.equal(made.scene_document.style_tokens.brand_accent, "#FF6DA6");
assert.equal(made.scene_document.identity_version_id, v2.id);
await call("PUT", `${on}/identity`, { identity_version_id: (await call("GET", `/api/v1/projects/${other.id}/identity/latest`)).id }, 404);
step("episode moved to a newer identity, another project's identity refused");

const proposal = await call("POST", `${on}/co-editor/propose`, {
  current_document: made.scene_document, instruction: "Shorter headline",
});
assert.ok(proposal.proposed_document.scenes.length > 0);

const live = await call("PUT", `${on}/publication`, { published: true, url: "https://youtube.com/shorts/abc" });
assert.ok(live.published_at);
const moved = await call("PUT", `${on}/publication`, { published: true, url: "https://youtu.be/abc" });
assert.equal(moved.published_at, live.published_at, "correcting the link keeps the date");
await call("PUT", `${on}/publication`, { published: true, url: "javascript:alert(1)" }, 400);
assert.ok((await call("GET", "/api/v1/reliability")).published_videos >= 1);
assert.equal((await call("PUT", `${on}/publication`, { published: false })).published_url, null);
step("published, link corrected, taken back");

const narration = made.narration.url;
assert.equal((await send("GET", narration)).status, 200);
await call("DELETE", on, undefined, 204);
await call("GET", on, undefined, 404);
assert.equal((await send("GET", narration)).status, 404);
await call("DELETE", `${at}/characters/${sari.id}`, undefined, 204);
for (const { id } of [project, other]) await call("DELETE", `/api/v1/projects/${id}`, undefined, 204);
await call("GET", `${at}/identity/latest`, undefined, 404);
step("episode, character and projects deleted with their files");
