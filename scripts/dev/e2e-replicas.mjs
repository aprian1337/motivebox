#!/usr/bin/env node
// Runs two servers on one database with Valkey between them, and checks that it does not matter which
// of them answers, that no job runs twice, and that one can stop or Valkey can fail without anyone
// noticing. Needs `valkey-server` or `redis-server`, and otherwise the same as e2e-cloud.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import net from "node:net";
import { APP, Browser, finish, join, keepNoLogs, newEpisode, setUpOperator, sleep, start, startCloud, startServer, step, stopCloud, until } from "./lib/cloud.mjs";

const VALKEY_PORT = 4928;
const valkeyBinary = ["valkey-server", "redis-server"].find((name) => !spawnSync(name, ["--version"]).error);
assert.ok(valkeyBinary, "install valkey-server or redis-server");

/** Everything that Valkey says after one command. */
function ask(command) {
  const said = { text: "" };
  const socket = net.connect(VALKEY_PORT, "127.0.0.1", () => socket.write(`${command}\r\n`));
  socket.on("data", (chunk) => (said.text += chunk));
  socket.on("error", () => {});
  return said;
}

/** Keeps the live progress that a server sends to an open Studio. */
async function watchJobs(browser) {
  const seen = { events: [], over: false };
  const resp = await browser.raw("GET", "/api/v1/events/jobs");
  assert.equal(resp.status, 200);
  void (async () => {
    let rest = "";
    for await (const chunk of resp.body.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      for (const line of lines) if (line.startsWith("data: ")) seen.events.push(JSON.parse(line.slice(6)));
    }
  })().catch(() => {}).finally(() => (seen.over = true));
  return seen;
}
const succeeded = (seen, job) => until(`news of ${job.stage}`, async () => seen.events.some((e) => e.job_id === job.id && e.status === "succeeded"));

try {
  const valkey = start("valkey", valkeyBinary, ["--port", String(VALKEY_PORT), "--save", "", "--bind", "127.0.0.1"]);
  const shared = { VALKEY_URL: `redis://127.0.0.1:${VALKEY_PORT}` };
  const link = await startCloud(shared);
  const second = await startServer("second", 4929, shared);
  await until("both servers to listen", async () => {
    const said = ask("PUBSUB NUMSUB job_progress");
    await sleep(100);
    return said.text.includes(":2");
  });
  step("two servers share a database and Valkey");

  const { browser: ops } = await setUpOperator(link, "10.0.0.2");
  const alice = await join(ops, "alice@example.com", "managed", "10.0.1.1");
  const budi = await join(ops, "budi@example.com", "managed", "10.0.1.2");
  const there = Object.assign(new Browser(APP, "10.0.1.1"), { cookies: alice.cookies, server: second.url });
  assert.equal((await there.call("GET", "/auth/session")).user.email, "alice@example.com");
  step("someone who signed in at one server is signed in at the other");

  const { project, identity } = await newEpisode(alice, "Alice's channel");
  const episodes = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      [alice, there][i % 2].call("POST", "/videos", { project_id: project.id, identity_version_id: identity.id, title: `Episode ${i}`, topic_brief: "Why muscles ache", target_duration_sec: 30 })
    )
  );
  const [here, away] = [await watchJobs(alice), await watchJobs(there)];
  budi.server = second.url;
  const stranger = await watchJobs(budi);
  const announced = ask("SUBSCRIBE job_progress");
  const jobs = await Promise.all(episodes.map((v, i) => [alice, there][i % 2].call("POST", `/videos/${v.id}/stages/research`, { payload_json: {} })));
  for (const job of jobs) {
    await Promise.all([succeeded(here, job), succeeded(away, job)]);
    assert.equal((await finish(there, job)).attempt, 1, "a job runs once");
  }
  assert.deepEqual(stranger.events, [], "another workspace hears nothing");
  assert.match(announced.text, /"succeeded"/, "the news went through Valkey");
  step("six jobs ran once each, and both servers showed all of their progress");

  // An update: a server finishes what it is doing and lets go of open pages.
  const last = await there.call("POST", `/videos/${episodes[0].id}/stages/script`, { payload_json: {} });
  const stopped = new Promise((resolve) => second.child.once("exit", resolve));
  second.child.kill("SIGTERM");
  assert.equal(await Promise.race([stopped, sleep(30_000).then(() => "still running")]), 0);
  assert.ok(away.over, "its open pages connect again");
  assert.equal((await finish(alice, last)).status, "succeeded");
  step("one server stopped for an update, and its work went on");

  // Without Valkey, PostgreSQL carries the news.
  valkey.kill("SIGKILL");
  const later = await alice.call("POST", `/videos/${episodes[1].id}/stages/script`, { payload_json: {} });
  await succeeded(here, later);
  step("progress still arrives without Valkey");
  keepNoLogs();
} finally {
  await stopCloud();
}
