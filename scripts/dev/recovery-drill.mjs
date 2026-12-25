#!/usr/bin/env node
// Kills the server in the middle of paid work and of an export, then restores a backup elsewhere.
// Checks that nothing is paid for twice and nothing is lost. Takes about a minute: the crashed job's
// lease is marked as run out. Pass --real-lease to wait the full 90 seconds for it instead.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/recovery-drill.mjs
//
// It makes and drops two databases of its own and never touches the one you work with.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, openSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const admin = process.env.PG_ADMIN_URL;
assert.ok(admin, "set PG_ADMIN_URL to a database user that may create databases");
const work = mkdtempSync(path.join(os.tmpdir(), "motivebox-drill-"));
const children = new Set();
const databases = [];
const [mockPort, rendererPort, serverPort] = [4911, 4912, 4913];
const base = `http://127.0.0.1:${serverPort}`;
const secret = "drill-renderer-secret-of-32-characters";

const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s  ${text}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function databaseUrl(name) {
  const url = new URL(admin);
  url.pathname = `/${name}`;
  return url.toString();
}

const sql = (url, query) => execFileSync("psql", [url, "-Atqc", query], { encoding: "utf8" }).trim();

function createDatabase(name) {
  sql(admin, `CREATE DATABASE ${name}`);
  databases.push(name);
  return databaseUrl(name);
}

function start(name, command, args, env) {
  const log = openSync(path.join(work, `${name}.log`), "a");
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", log, log] });
  children.add(child);
  child.on("exit", () => children.delete(child));
  return child;
}

async function until(what, check, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`timed out waiting for ${what}; logs are in ${work}`);
}

async function call(method, route, body) {
  const resp = await fetch(base + route, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  if (!resp.ok) throw new Error(`${method} ${route}: HTTP ${resp.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

async function startServer(dbUrl, media) {
  const server = start("server", "backend/target/debug/motivebox-server", [], {
    MOTIVEBOX_MODE: "local",
    MOTIVEBOX_RUN_MODE: "all",
    MOTIVEBOX_BIND_ADDR: `127.0.0.1:${serverPort}`,
    MOTIVEBOX_PUBLIC_BASE_URL: base,
    MOTIVEBOX_INTERNAL_BASE_URL: base,
    DATABASE_URL: dbUrl,
    LOCAL_MEDIA_DIR: media,
    MEDIA_SIGNING_SECRET: "drill-media-secret-of-at-least-32-chars",
    RENDERER_BASE_URL: `http://127.0.0.1:${rendererPort}`,
    RENDERER_HMAC_SECRET: secret,
    OPENROUTER_API_KEY: "mock",
    // The built-in voice costs nothing, and this is about paying once.
    VOICE_PROVIDER: "openrouter_tts",
    OPENROUTER_BASE_URL: `http://127.0.0.1:${mockPort}`,
  });
  await until("the server", async () => (await fetch(`${base}/health`)).ok);
  return server;
}

async function crash(server) {
  const gone = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGKILL");
  await gone;
}

const calls = async () => (await fetch(`http://127.0.0.1:${mockPort}/calls`)).json();
const enqueue = (video, stage) => call("POST", `/api/v1/videos/${video}/stages/${stage}`, { payload_json: {} });

async function finish(job, timeoutMs) {
  const done = await until(
    `${job.stage} to finish`,
    async () => {
      const now = await call("GET", `/api/v1/jobs/${job.id}`);
      return ["queued", "running"].includes(now.status) ? undefined : now;
    },
    timeoutMs
  );
  assert.equal(done.status, "succeeded", `${job.stage}: ${done.last_error}`);
  return done;
}

/** What must survive a restore: everything except links that are signed again on each request. */
const lasting = (production) =>
  JSON.parse(JSON.stringify(production, (key, value) => (/url/i.test(key) ? undefined : value)));

try {
  const id = `motivebox_drill_${process.pid}`;
  const media = path.join(work, "media");
  const db = createDatabase(id);
  start("mock", "node", ["scripts/dev/mock-openrouter.mjs"], { PORT: mockPort, MOCK_DELAY_MS: 1500 });
  start("renderer", "node", ["workers/renderer/dist/server.js"], { PORT: rendererPort, RENDERER_HMAC_SECRET: secret });
  let server = await startServer(db, media);

  const project = await call("POST", "/api/v1/projects", { name: "Recovery drill", language: "en" });
  const identity = await call("GET", `/api/v1/projects/${project.id}/identity/latest`);
  const video = await call("POST", "/api/v1/videos", {
    project_id: project.id,
    identity_version_id: identity.id,
    title: "Recovery drill",
    topic_brief: "Why do muscles feel sore two days after a workout?",
    target_duration_sec: 30,
  });
  await finish(await enqueue(video.id, "research"));
  await finish(await enqueue(video.id, "script"));

  const voice = await enqueue(video.id, "voice");
  await until("the speech to be paid for and saved", async () =>
    Number(sql(db, `SELECT count(*) FROM jobs WHERE id = '${voice.id}' AND checkpoint_json <> '{}'`))
  );
  await crash(server);
  step("killed the server right after the narration was paid for");
  if (!process.argv.includes("--real-lease")) {
    sql(db, `UPDATE jobs SET lease_until = NOW() - INTERVAL '1 second' WHERE id = '${voice.id}'`);
  }
  server = await startServer(db, media);
  const recovered = await finish(voice, 150_000);
  assert.equal((await calls()).speech, 1, "the narration was bought once");
  assert.equal(recovered.attempt, 2);
  assert.equal(
    sql(db, `SELECT count(*) FROM usage_cost_events WHERE job_id = '${voice.id}' AND capability = 'voice_tts'`),
    "1",
    "its cost was recorded once"
  );
  step("narration finished on the second attempt, paid once");

  await finish(await enqueue(video.id, "scene_plan"));
  const render = await enqueue(video.id, "render");
  await until("the export to be under way", async () => (await call("GET", `/api/v1/jobs/${render.id}`)).progress_pct > 25);
  await crash(server);
  await sleep(3000);
  server = await startServer(db, media);
  step("killed the server during the export and started it again");
  assert.equal((await finish(render, 240_000)).attempt, 1, "the export was not started twice");
  const before = await call("GET", `/api/v1/videos/${video.id}/production`);
  assert.equal(before.exports.length, 1);
  const download = async (production) =>
    Buffer.from(await (await fetch(base + production.exports[0].download_url)).arrayBuffer());
  const mp4 = await download(before);
  step(`export finished on the first attempt, ${(mp4.length / 1e6).toFixed(1)} MB`);

  const backup = path.join(work, "backup");
  const script = (name, env) =>
    execFileSync("bash", [`scripts/${name}-local.sh`, backup], { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] });
  script("backup", { DATABASE_URL: db, LOCAL_MEDIA_DIR: media });
  await crash(server);
  const restoredDb = createDatabase(`${id}_restored`);
  const restoredMedia = path.join(work, "restored");
  script("restore", { DATABASE_URL: restoredDb, LOCAL_MEDIA_DIR: restoredMedia });
  server = await startServer(restoredDb, restoredMedia);
  const after = await call("GET", `/api/v1/videos/${video.id}/production`);
  assert.deepEqual(lasting(after), lasting(before));
  assert.ok(mp4.equals(await download(after)), "the restored MP4 is identical");
  step("backup restored into an empty database, episode and MP4 identical");
} finally {
  await Promise.all([...children].map((child) => new Promise((resolve) => {
    child.once("exit", resolve);
    child.kill("SIGKILL");
  })));
  for (const name of databases) sql(admin, `DROP DATABASE IF EXISTS ${name}`);
}
rmSync(work, { recursive: true, force: true });
step("all recovery checks passed");
