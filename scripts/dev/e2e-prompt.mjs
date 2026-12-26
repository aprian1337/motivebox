#!/usr/bin/env node
// Makes a video from a prompt in Studio: the summary with the model and the look, one scene to agree
// on, another look for it, the rest, and changes that are asked for afterwards. Then the same summary
// for an episode that was made by hand. Runs against `pnpm dev:mock`.
//
//   npm i -g playwright && NODE_PATH=$(npm root -g) node scripts/dev/e2e-prompt.mjs [folder for pictures]
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const studio = process.env.STUDIO_URL ?? "http://localhost:5173";
const api = `${process.env.MOTIVEBOX_URL ?? "http://127.0.0.1:8080"}/api/v1`;
const pictures = process.argv[2];

async function call(method, at, body, expected) {
  const resp = await fetch(api + at, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  assert.ok(expected ? resp.status === expected : resp.ok, `${method} ${at}: HTTP ${resp.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
const step = (text) => console.log(`ok  ${text}`);
const drawn = ({ scene_document: { scenes } }) => scenes.filter((scene) => scene.custom);

const project = await call("POST", "/projects", { name: "Prompt check", language: "en" });
const box = `/projects/${project.id}/prompt-videos`;
await call("POST", box, { prompt: "  " }, 400);
const short = await call("GET", `${box}/prices?target_duration_sec=30`);
assert.deepEqual(short.options.map((option) => option.level), ["saver", "balanced", "smart", "best"]);
assert.ok(short.options.every((option) => option.model));
step("the four models of a video are known before there is one");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "en-US" });
  const problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  const picture = (name) => pictures && page.screenshot({ path: path.join(pictures, `${name}.png`) });
  const button = (name) => page.getByRole("button", { name });

  await page.goto(`${studio}/studio`);
  await page.getByLabel("Project", { exact: true }).selectOption({ label: "Prompt check" });
  const prompt = page.getByRole("textbox", { name: /What should your first video/ });
  await prompt.waitFor();
  await picture("1-box");
  await button("An animal with a trick").click();
  assert.match(await prompt.inputValue(), /octopus/);
  await prompt.fill("Why muscles hurt two days later, in 30 seconds, for YouTube Shorts");
  await prompt.press("Enter");

  const summary = page.getByRole("dialog");
  await summary.getByRole("radio").first().waitFor();
  assert.equal(await summary.getByLabel("Length").inputValue(), "30");
  assert.equal(await button("9:16").getAttribute("aria-pressed"), "true");
  await summary.getByRole("radio", { name: /Balanced/ }).check({ force: true });
  await button("Change").click();
  await summary.getByRole("button", { name: "Comic" }).first().click();
  await button("Done").click();
  await summary.getByRole("switch", { name: "Show me one scene first" }).click();
  await picture("2-summary");
  await button(/Make the first scene/).click();
  step("the summary takes the length and the format from the prompt, and the model and the look from a click");

  await page.getByText("What AI is doing").or(page.getByLabel("What AI is doing")).first().waitFor();
  await picture("3-steps");
  await page.getByText("Do you like it?").waitFor({ timeout: 120_000 });
  const id = new URL(page.url()).searchParams.get("video");
  const production = () => call("GET", `/videos/${id}/production`);
  let now = await production();
  assert.equal(now.video.title, "Your muscles are not full of acid");
  assert.equal(now.video.target_duration_sec, 30);
  assert.deepEqual(now.video.ai_levels, { script: "balanced", drawing: "balanced" });
  assert.equal(now.scene_document.style_tokens.surface_color, now.video.look.surface_color);
  assert.deepEqual(drawn(now).map((scene) => scene.scene_id), [now.sample_scene_id]);
  await page.waitForTimeout(800);
  await picture("4-sample");
  step("one scene shows the look and the rest waits");

  await button("Edit").click();
  await page.getByText("One scene is ready, do you like the look?").waitFor();
  await picture("5-edit-sample");
  await button("Ask for another look").click();

  const before = drawn(now)[0].custom;
  await page.getByLabel("What should look different?").fill("Darker, like a night at sea");
  await button("Send").click();
  await page.getByText("Making the scene again").waitFor();
  await page.getByText("Do you like it?").waitFor({ timeout: 60_000 });
  now = await production();
  assert.equal(drawn(now).length, 1);
  assert.ok(before);
  step("a wish makes that scene again and nothing else");

  await button(/Yes, make the rest/).click();
  await page.getByText("Your video is ready").waitFor({ timeout: 120_000 });
  now = await production();
  assert.equal(now.sample_scene_id ?? null, null);
  assert.ok(drawn(now).length > 1);
  await picture("6-ready");
  step("one yes makes the rest");

  await page.getByLabel("What should change?").fill("A shorter first headline");
  await page.getByLabel("What should change?").press("Enter");
  await page.getByText("Made the first headline shorter.").waitFor();
  const headline = async () => (await production()).scene_document.scenes[0].overlay.headline;
  const until = async (test, what) => {
    for (let i = 0; i < 40; i += 1) {
      if (await test()) return;
      await page.waitForTimeout(250);
    }
    assert.fail(what);
  };
  await until(async () => (await headline()) === "Not lactic acid", "the change was not stored");
  await button("Undo this change").click();
  await until(async () => (await headline()) !== "Not lactic acid", "the change was not taken back");
  step("a small change is made at once and can be taken back");

  await page.getByLabel("What should change?").fill("Show a map in scene 2");
  await button("Send").click();
  await page.getByText("Change scene 2").waitFor();
  await picture("7-offer");
  await button(/Yes, do it/).click();
  await page.locator(".chat-ai", { hasText: "Drawing a new scene" }).waitFor();
  await page.locator(".chat-ai", { hasText: "Drawing a new scene" }).waitFor({ state: "detached", timeout: 60_000 });
  assert.equal((await production()).jobs.find((job) => job.stage === "custom_scene").status, "succeeded");
  await page.reload();
  await page.getByText("Show a map in scene 2").waitFor();
  step("a big change says what it does and waits for a yes, and the conversation stays");

  const identity = await call("GET", `/projects/${project.id}/identity/latest`);
  const hand = await call("POST", "/videos", {
    project_id: project.id, identity_version_id: identity.id, title: "Made by hand", topic_brief: "Why?", target_duration_sec: 30,
  });
  await page.goto(`${studio}/studio?video=${hand.id}`);
  await page.getByText("Rather let AI do all of this?").waitFor();
  await picture("8-write");
  await call("POST", `/videos/${hand.id}/runs`, {});
  await page.reload();
  let run;
  do {
    await page.waitForTimeout(400);
    run = await call("GET", `/videos/${hand.id}/runs/latest`);
  } while (run.status === "running");
  assert.equal(run.status, "succeeded", run.error);
  await page.reload();
  await page.getByText("This is not your video yet").waitFor();
  await picture("9-draft");
  await button(/Export/).click();
  await page.getByText("The video is not made yet.").waitFor();
  await page.keyboard.press("Escape");
  await page.getByLabel("This is not your video yet").getByRole("button", { name: /Make the video/ }).click();
  assert.equal(await summary.getByRole("switch").getAttribute("aria-checked"), "true");
  await summary.getByRole("switch").click();
  await picture("10-finish");
  await summary.getByRole("button", { name: /Make the video/ }).click();
  await page.getByText("Finished scenes appear here one by one.").waitFor();
  await page.locator(".make-draft").waitFor({ state: "detached", timeout: 120_000 });
  assert.equal(await page.getByText("This is not your video yet").count(), 0);
  assert.ok(drawn(await call("GET", `/videos/${hand.id}/production`)).length > 1);
  step("in Edit it is plain that the video is not made yet, and the same summary finishes it");

  assert.deepEqual(problems, []);
} finally {
  await browser.close();
}
