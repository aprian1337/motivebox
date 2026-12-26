#!/usr/bin/env node
// Makes a story: AI writes the dialogue, a character gets another name and voice in Studio, a line is
// written by hand, everybody speaks, and the editor shows who says what. Runs against
// `VOICE_PROVIDER=motivebox_voice pnpm dev:mock`, because characters only speak with the built-in voices.
//
//   npm i -g playwright && NODE_PATH=$(npm root -g) node scripts/dev/e2e-story.mjs [folder for pictures]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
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
async function finish(job) {
  while (["queued", "running"].includes(job.status)) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    job = await call("GET", `/jobs/${job.id}`);
  }
  assert.equal(job.status, "succeeded", `${job.stage}: ${job.last_error}`);
}
const run = async (video, stage) => finish(await call("POST", `/videos/${video}/stages/${stage}`, {}));
const step = (text) => console.log(`ok  ${text}`);

const project = await call("POST", "/projects", { name: "Story check", language: "en" });
const identity = await call("GET", `/projects/${project.id}/identity/latest`);
const episode = (title, seconds) =>
  call("POST", "/videos", {
    project_id: project.id, identity_version_id: identity.id, title, topic_brief: "A cat and a heron in a blackout.", target_duration_sec: seconds,
  });
const video = await episode("The spoon", 30);
await call("PATCH", `/videos/${video.id}`, { direction: "story" });
const production = () => call("GET", `/videos/${video.id}/production`);

await run(video.id, "script");
let now = await production();
assert.match(now.script_text, /^@Mina: Who is there/m);
assert.match(now.script_text, /^> A shadow/m);
assert.deepEqual(now.video.cast.characters.map((c) => c.name), ["Mina", "Otto"]);
step("the AI writes who speaks and what happens");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "en-US" });
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  const picture = async (name, target = page) => pictures && target.screenshot({ path: path.join(pictures, `${name}.png`) });
  const saved = async (test, what) => {
    for (let i = 0; i < 40; i += 1) {
      now = await production();
      if (test()) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.fail(what);
  };

  await page.goto(`${studio}/studio?video=${video.id}`);
  await page.getByRole("heading", { name: "Characters" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "Sources" }).count(), 0);
  await page.locator("#script").scrollIntoViewIfNeeded();
  await picture("script");

  await page.getByRole("button", { name: "Change Mina" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Kiki");
  await page.getByLabel("Name", { exact: true }).press("Enter");
  await page.locator(".cast-form").getByText("Woman 4").click();
  await page.getByLabel("Pitch").fill("5");
  await picture("cast");
  await saved(() => {
    const kiki = now.video.cast.characters[0];
    return kiki.name === "Kiki" && kiki.voice === "f4" && kiki.pitch === 5 && !now.script_text.includes("Mina:");
  }, "the new name and voice were not stored");
  assert.match(now.script_text, /^@Kiki: Who is there/m);
  assert.equal(now.video.cast.characters.length, 2);
  await page.getByRole("button", { name: "Close Kiki" }).click();
  step("a character gets another name and voice, also in the script");

  const lines = page.locator(".story-line textarea");
  const count = await lines.count();
  await lines.nth(count - 1).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The soup is cold.");
  assert.equal(await page.locator(".story-line select").nth(count).inputValue(), "Otto");
  await saved(() => now.script_text.endsWith("@Otto: The soup is cold."), "the written line was not stored");
  step("Enter hands the next line to the other character");

  await page.keyboard.press("Enter");
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text", "Kiki: Cold?\n(Otto looks away)\nOtto: Ice cold.");
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await saved(() => now.script_text.endsWith("@Kiki: Cold?\n\n> Otto looks away\n\n@Otto: Ice cold."), "pasted dialogue was not understood");
  step("pasted dialogue finds its characters");

  await page.getByRole("button", { name: "Hear line 3" }).click();
  await page.getByRole("button", { name: "Stop" }).first().waitFor();
  assert.equal(await page.getByRole("alert").count(), 0);
  step("a line can be heard");

  await page.getByRole("button", { name: /Record narration/ }).click();
  await page.getByRole("button", { name: /Record again/ }).waitFor({ timeout: 120_000 });
  await run(video.id, "scene_plan");
  now = await production();
  const words = now.scene_document.captions.words;
  const said = (name) => words.filter((w) => w.speaker === name).map((w) => w.word).join(" ");
  assert.match(said("Kiki"), /^Who is there\?/);
  assert.match(said("Otto"), /Ice cold\.$/);
  assert.ok(words.every((w) => !w.word.includes("@") && w.word !== ">"));
  assert.equal(now.scene_document.direction, "story");
  // "Cold?" and "Ice cold." have what Otto does between them.
  const cold = words.findIndex((w) => w.word === "Cold?");
  assert.ok(words[cold + 1].start_ms - words[cold].end_ms > 1000, "the action has no room");
  step("everybody speaks, and actions have their time");

  await page.reload();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.locator(".ed-speaker", { hasText: "Kiki" }).first().waitFor();
  await picture("editor");
  await page.getByRole("button", { name: "Say this again" }).first().click();
  await page.locator(".ed-panel .story-lines").waitFor();
  await picture("say-again");
  await page.getByRole("button", { name: /Record with their voices/ }).click();
  await page.getByText("Recording this scene.").waitFor();
  await page.getByText("Recording this scene.").waitFor({ state: "detached", timeout: 60_000 });
  now = await production();
  assert.ok(now.scene_document.captions.words.some((w) => w.speaker === "Kiki"));
  step("one scene can be said again");

  for (const [name, width] of [["phone", 390], ["tablet", 768]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${studio}/studio?video=${video.id}`);
    await page.getByRole("button", { name: "Write", exact: true }).click();
    await page.getByRole("heading", { name: "Characters" }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: too wide`);
    if (pictures) await page.screenshot({ path: path.join(pictures, `${name}.png`), fullPage: true });
  }
  assert.deepEqual(problems, []);
  step("it fits a phone and a tablet");
} finally {
  await browser.close();
}

const next = await episode("The spoon returns", 180);
assert.deepEqual((await call("GET", `/videos/${next.id}/production`)).channel_cast.characters.map((c) => c.name), ["Kiki", "Otto"]);
await call("PATCH", `/videos/${next.id}`, { direction: "story" });
await run(next.id, "script");
const long = await call("GET", `/videos/${next.id}/production`);
assert.ok([...long.script_text.matchAll(/^## /gm)].length >= 2);
step("the next episode knows the characters, and a long story has chapters");

const plain = await episode("Why do muscles ache?", 30);
await run(plain.id, "script");
assert.equal((await call("GET", `/videos/${plain.id}/production`)).video.cast ?? null, null);
step("an explaining video has no cast");
