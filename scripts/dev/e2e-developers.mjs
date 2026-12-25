#!/usr/bin/env node
// Works with Motivebox the way another program does: an API key, one request for a whole episode, and
// signed webhooks that arrive even when the other side was down for a moment.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-developers.mjs
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  EXAMPLES,
  RECEIVER,
  RUN_SCRIPT,
  SCRIPT,
  setUp,
} from "../../apps/studio/src/content/apiExamples.ts";
import {
  base,
  join,
  keepNoLogs,
  ownerDb,
  setUpOperator,
  sql,
  startCloud,
  step,
  stopCloud,
  until,
} from "./lib/cloud.mjs";

const received = [];
let down = 0;
const listener = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (down > 0) {
    down -= 1;
    return res.writeHead(503).end();
  }
  received.push({ headers: req.headers, body, ...JSON.parse(body) });
  res.end("ok");
});
await new Promise((resolve) => listener.listen(4930, "127.0.0.1", resolve));

/** Another program: no cookies, no origin, only the key. */
const program = (key) => async (method, path, body, expected) => {
  const resp = await fetch(`${base}/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const text = await resp.text();
  assert.ok(
    expected ? resp.status === expected : resp.ok,
    `${method} ${path}: ${resp.status} ${text.slice(0, 300)}`
  );
  return text ? JSON.parse(text) : null;
};

try {
  const { browser: ops } = await setUpOperator(await startCloud(), "10.0.0.2");
  const dewi = await join(ops, "dewi@example.com", "managed", "10.0.3.1");
  const eko = await join(ops, "eko@example.com", "managed", "10.0.3.2");

  const {
    secret: key,
    prefix,
    id: keyId,
  } = await dewi.call("POST", "/api-keys", { name: "Weekly job" }, 201);
  assert.ok(key.startsWith(prefix) && key.length > 40);
  assert.ok(
    !JSON.stringify(await dewi.call("GET", "/api-keys")).includes(key),
    "a key is shown once"
  );
  assert.ok(
    !sql(ownerDb, "SELECT string_agg(k::text, '') FROM api_keys k").includes(key),
    "only its hash is kept"
  );
  const api = program(key);
  assert.deepEqual(await api("GET", "/projects"), []);
  await program(`${key}x`)("GET", "/projects", undefined, 401);
  for (const [method, path] of [
    ["GET", "/api-keys"],
    ["GET", "/members"],
    ["GET", "/provider-keys"],
    ["PATCH", "/workspace"],
    ["POST", "/billing/orders"],
    ["PUT", "/labs/hands_off"],
  ]) {
    await api(method, path, method === "GET" ? undefined : {}, 403);
  }
  await api("GET", "/admin/overview", undefined, 403);
  await api("GET", "/billing");
  step("a key opens projects and episodes, and nothing about money, people or keys");

  const spec = await (await fetch(`${base}/api/v1/openapi.json`)).json();
  assert.ok(spec.paths["/api/v1/videos/{video_id}/runs"].post);
  assert.ok(
    !Object.keys(spec.paths).some((path) => /admin|auth|members|api-keys|orders/.test(path))
  );
  step(`the public description of the API has ${Object.keys(spec.paths).length} addresses`);

  await dewi.call("POST", "/webhook-endpoints", { url: "ftp://example.com" }, 400);
  const { endpoint, secret } = await dewi.call(
    "POST",
    "/webhook-endpoints",
    { url: "http://127.0.0.1:4930/news" },
    201
  );
  down = 1;
  await dewi.call("POST", `/webhook-endpoints/${endpoint.id}/test`, undefined, 202);
  const deliveries = async () => (await dewi.call("GET", "/webhook-endpoints"))[0].deliveries;
  await until("the first attempt", async () => (await deliveries())[0].answer === "HTTP 503");
  assert.deepEqual([(await deliveries())[0].status, received.length], ["waiting", 0]);
  sql(ownerDb, "UPDATE webhook_deliveries SET next_attempt_at = NOW()");
  await until("the second attempt", async () => received.length === 1);
  const genuine = ({ headers, body }) => {
    const signed = `${headers["webhook-id"]}.${headers["webhook-timestamp"]}.${body}`;
    return (
      headers["webhook-signature"] ===
      `v1,${createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
        .update(signed)
        .digest("base64")}`
    );
  };
  assert.ok(genuine(received[0]));
  assert.equal(received[0].type, "test");
  await until(
    "the delivery to be noted",
    async () => (await deliveries())[0].status === "delivered"
  );
  step("a signed webhook arrived on the second try");

  const project = await api(
    "POST",
    "/projects",
    { name: "Made by a program", language: "en" },
    201
  );
  const identity = await api("GET", `/projects/${project.id}/identity/latest`);
  const video = await api(
    "POST",
    "/videos",
    {
      project_id: project.id,
      identity_version_id: identity.id,
      title: "Sore legs",
      topic_brief: "Why do muscles ache?",
      target_duration_sec: 30,
    },
    201
  );
  const run = await api("POST", `/videos/${video.id}/runs`, { until: "export" }, 202);
  assert.deepEqual(run.stages, ["research", "script", "voice", "scene_plan", "render"]);
  await api("POST", `/videos/${video.id}/runs`, {}, 409);
  const over = await until(
    "the whole episode",
    async () => {
      const now = await api("GET", `/videos/${video.id}/runs/latest`);
      return now.status !== "running" && now;
    },
    120_000
  );
  assert.deepEqual([over.status, over.stages, over.error], ["succeeded", [], null]);
  assert.equal(
    sql(
      ownerDb,
      `SELECT string_agg(stage, ',' ORDER BY created_at) FROM jobs WHERE video_id = '${video.id}'`
    ),
    "research,script,voice,scene_plan,render"
  );
  const done = await until("the news of the run", async () =>
    received.find((news) => news.type === "run.succeeded")
  );
  assert.equal(done.data.video_id, video.id);
  const exported = await until("the news of the export", async () =>
    received.find((news) => news.data.stage === "render")
  );
  assert.ok(received.every(genuine));
  const file = await fetch(
    base +
      new URL(exported.data.export.download_url).pathname +
      new URL(exported.data.export.download_url).search
  );
  assert.equal(file.headers.get("content-type"), "video/mp4");
  assert.ok((await file.arrayBuffer()).byteLength > 10_000);
  step("one request made a whole episode, and the webhook brought the MP4");

  const second = await api(
    "POST",
    "/videos",
    {
      project_id: project.id,
      identity_version_id: identity.id,
      title: "Refused",
      topic_brief: "REFUSE THIS",
      target_duration_sec: 30,
    },
    201
  );
  await api("POST", `/videos/${second.id}/runs`, {}, 202);
  const failed = await until("the run to fail", async () => {
    const now = await api("GET", `/videos/${second.id}/runs/latest`);
    return now.status !== "running" && now;
  });
  assert.equal(failed.status, "failed");
  assert.match(failed.error, /content rules/);
  const third = await api(
    "POST",
    "/videos",
    {
      project_id: project.id,
      identity_version_id: identity.id,
      title: "Stopped",
      topic_brief: "Why?",
      target_duration_sec: 30,
    },
    201
  );
  await api("POST", `/videos/${third.id}/runs`, {}, 202);
  await api("DELETE", `/videos/${third.id}/runs/latest`, undefined, 204);
  assert.equal((await api("GET", `/videos/${third.id}/runs/latest`)).status, "canceled");
  step("a step that fails ends the run with its reason, and a run can be stopped");

  assert.equal(
    received.some(
      (news) => news.data.video_id && ![video.id, second.id, third.id].includes(news.data.video_id)
    ),
    false
  );
  await eko.call("DELETE", `/api-keys/${keyId}`, undefined, 404);
  await eko.call("DELETE", `/webhook-endpoints/${endpoint.id}`, undefined, 404);
  assert.deepEqual(await eko.call("GET", "/webhook-endpoints"), []);

  assert.deepEqual(await dewi.call("GET", "/labs"), []);
  await dewi.call("PUT", "/labs/hands_off", { on: true }, 204);
  assert.deepEqual(await dewi.call("GET", "/labs"), ["hands_off"]);
  assert.deepEqual(await eko.call("GET", "/labs"), []);
  await dewi.call("PUT", "/labs/hands_off", { on: false }, 204);
  assert.deepEqual(await dewi.call("GET", "/labs"), []);

  // The developer guide, word for word: every example in one shell, then its two programs.
  const { secret: guideKey } = await dewi.call("POST", "/api-keys", { name: "Guide" }, 201);
  const { endpoint: listening, secret: guideSecret } = await dewi.call(
    "POST",
    "/webhook-endpoints",
    { url: "http://127.0.0.1:4931/" },
    201
  );
  const folder = mkdtempSync(path.join(os.tmpdir(), "motivebox-guide-"));
  writeFileSync(path.join(folder, "receive.mjs"), RECEIVER.text);
  writeFileSync(path.join(folder, SCRIPT.title), SCRIPT.text);
  const receiver = spawn("node", ["receive.mjs"], {
    cwd: folder,
    env: { ...process.env, MOTIVEBOX_WEBHOOK_SECRET: guideSecret, PORT: "4931" },
  });
  let heard = "";
  receiver.stdout.on("data", (part) => (heard += part));
  const start = setUp(base).text.replace("mbx_...", guideKey);
  const shell = async (text) =>
    (
      await promisify(execFile)("bash", ["-euo", "pipefail", "-c", `${start}\n${text}`], {
        cwd: folder,
        timeout: 300_000,
      })
    ).stdout;
  try {
    // `curl` answers 0 to a refused request unless told otherwise.
    writeFileSync(path.join(folder, ".curlrc"), "fail\nsilent\nshow-error\n");
    const home = `export HOME=${JSON.stringify(folder)}\n`;
    const { createProject, stop, ...rest } = EXAMPLES;
    const examples = [createProject, ...Object.values(rest)].map(({ text }) => text);
    // A run can only be stopped while there is one, so that comes last, on the translation.
    const again = EXAMPLES.run.text.replaceAll("$VIDEO_ID", "$SPANISH_ID");
    const jobOver = `until [ "$(curl "$MOTIVEBOX_URL/api/v1/videos/$SPANISH_ID/production" -H "Authorization: Bearer $MOTIVEBOX_KEY" | jq -r .script_text)" != null ]; do sleep 0.5; done`;
    const out = await shell(
      [home, ...examples, jobOver, again, stop.text.replaceAll("$VIDEO_ID", "$SPANISH_ID")].join(
        "\n\n"
      )
    );
    assert.match(out, /succeeded/);
    const isVideo = () =>
      readFileSync(path.join(folder, "episode.mp4")).subarray(4, 8).toString() === "ftyp";
    assert.ok(isVideo(), "the example downloads an MP4");
    rmSync(path.join(folder, "episode.mp4"));
    assert.match(await shell(RUN_SCRIPT.text), /Saved episode\.mp4/);
    assert.ok(isVideo(), "the program downloads an MP4");
    await until("the receiver to hear of an export", async () =>
      /job\.succeeded http.*download=1/.test(heard)
    );
    const forged = await fetch("http://127.0.0.1:4931/", { method: "POST", body: "{}" });
    assert.equal(forged.status, 400);
  } finally {
    receiver.kill();
    rmSync(folder, { recursive: true, force: true });
  }
  await dewi.call("DELETE", `/webhook-endpoints/${listening.id}`, undefined, 204);
  step("every example in the developer guide works as written");

  let last = 200;
  for (let i = 0; i < 130 && last === 200; i += 1) {
    last = (await fetch(`${base}/api/v1/projects`, { headers: { authorization: `Bearer ${key}` } }))
      .status;
  }
  assert.equal(last, 429, "a program that runs wild is slowed down");
  await dewi.call("DELETE", `/webhook-endpoints/${endpoint.id}`, undefined, 204);
  await dewi.call("DELETE", `/api-keys/${keyId}`, undefined, 204);
  await api("GET", "/projects", undefined, 401);
  step("experiments, keys and addresses belong to one workspace, and a deleted key stops at once");
  keepNoLogs();
} finally {
  listener.close();
  await stopCloud();
}
