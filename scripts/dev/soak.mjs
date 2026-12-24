#!/usr/bin/env node
// Makes many episodes at once and measures how many steps fail. The roadmap allows less than 5%.
//   MOCK_FAIL_RATE=0.1 pnpm dev:mock     a provider that refuses one request in ten
//   node scripts/dev/soak.mjs [episodes]
// Exports are left out: they depend on this computer, not on a provider, and e2e.mjs covers them.
import assert from "node:assert/strict";

const base = process.env.MOTIVEBOX_URL ?? "http://127.0.0.1:8080";
const count = Number(process.argv[2] ?? 30);

async function call(method, path, body) {
  const resp = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await resp.text();
  if (!resp.ok) throw new Error(`${method} ${path}: HTTP ${resp.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const project = await call("POST", "/projects", { name: "Soak", language: "en" });
const identity = await call("GET", `/projects/${project.id}/identity/latest`);
const started = Date.now();
const jobs = [];

async function episode(n) {
  const video = await call("POST", "/videos", {
    project_id: project.id,
    identity_version_id: identity.id,
    title: `Soak ${n}`,
    topic_brief: "Why do muscles ache?",
    target_duration_sec: 30,
  });
  for (const stage of ["research", "script", "voice", "scene_plan"]) {
    let job = await call("POST", `/videos/${video.id}/stages/${stage}`, {});
    while (["queued", "running"].includes(job.status)) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      job = await call("GET", `/jobs/${job.id}`);
    }
    jobs.push(job);
    if (job.status !== "succeeded") return;
  }
}

try {
  await Promise.all(Array.from({ length: count }, (_, n) => episode(n)));
  const failed = jobs.filter((job) => job.status !== "succeeded");
  const retried = jobs.filter((job) => job.attempt > 1).length;
  const rate = (failed.length / jobs.length) * 100;
  for (const job of failed) console.log(`${job.stage}: ${job.last_error}`);
  console.log(
    `${count} episodes, ${jobs.length} steps in ${((Date.now() - started) / 1000).toFixed(0)}s: ` +
      `${failed.length} failed (${rate.toFixed(1)}%), ${retried} needed another try`
  );
  assert.ok(rate < 5, "more than 5% of steps failed");
} finally {
  await call("DELETE", `/projects/${project.id}`);
}
