#!/usr/bin/env node
// Runs cloud mode on this computer with stand-ins for the AI provider and R2, then checks that
// workspaces cannot reach each other and that the operations console guards its doors.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-cloud.mjs
//
// It makes and drops a database and a database user of its own.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pg = process.env.PG_ADMIN_URL;
assert.ok(pg, "set PG_ADMIN_URL to a database user that may create databases and users");
const work = mkdtempSync(path.join(os.tmpdir(), "motivebox-cloud-"));
const id = `motivebox_cloud_${process.pid}`;
const [mockPort, rendererPort, serverPort, s3Port] = [4921, 4922, 4923, 4924];
const base = `http://127.0.0.1:${serverPort}`;
const APP = "http://localhost:4925";
const ADMIN = "http://localhost:4926";
const children = [];

const started = Date.now();
const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s  ${text}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sql = (url, query) => execFileSync("psql", [url, "-Atqc", query], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// A plain database user, because that is what a hosted PostgreSQL gives you.
const dbUrl = new URL(pg);
dbUrl.username = id;
dbUrl.password = "cloud-test";
dbUrl.pathname = `/${id}`;
const db = dbUrl.toString();
const ownerDb = Object.assign(new URL(pg), { pathname: `/${id}` }).toString();

const env = {
  MOTIVEBOX_MODE: "cloud",
  MOTIVEBOX_RUN_MODE: "all",
  MOTIVEBOX_BIND_ADDR: `127.0.0.1:${serverPort}`,
  MOTIVEBOX_PUBLIC_BASE_URL: APP,
  MOTIVEBOX_ADMIN_BASE_URL: ADMIN,
  MOTIVEBOX_INTERNAL_BASE_URL: base,
  DATABASE_URL: db,
  MEDIA_SIGNING_SECRET: "cloud-media-secret-of-at-least-32-chars",
  RENDERER_HMAC_SECRET: "cloud-renderer-secret-of-32-characters",
  RENDERER_BASE_URL: `http://127.0.0.1:${rendererPort}`,
  VAULT_KEY: Buffer.alloc(32, 7).toString("base64"),
  R2_ENDPOINT: `http://127.0.0.1:${s3Port}`,
  R2_BUCKET: "motivebox",
  R2_ACCESS_KEY_ID: "test",
  R2_SECRET_ACCESS_KEY: "test",
  OPENROUTER_API_KEY: "managed-key",
  OPENROUTER_BASE_URL: `http://127.0.0.1:${mockPort}`,
  MOTIVEBOX_ALLOW_PRIVATE_PROVIDERS: "1",
};
const binary = "backend/target/debug/motivebox-server";

function start(name, command, args, extra) {
  const log = openSync(path.join(work, `${name}.log`), "a");
  children.push(spawn(command, args, { cwd: root, env: { ...process.env, ...extra }, stdio: ["ignore", log, log] }));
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

/** A browser of its own: it keeps cookies and sends its page's origin. */
class Browser {
  constructor(origin, address) {
    this.origin = origin;
    this.address = address;
    this.cookies = new Map();
  }
  async raw(method, route, body, headers = {}) {
    const resp = await fetch(base + route, {
      method,
      headers: {
        ...(method === "GET" ? {} : { origin: this.origin }),
        "x-forwarded-for": this.address,
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of resp.headers.getSetCookie()) {
      assert.match(line, /^__Host-.*Path=\/; .*HttpOnly; Secure; SameSite=Lax$/);
      const [name, value] = line.split(";")[0].split(/=(.*)/);
      this.cookies.set(name, value);
    }
    return resp;
  }
  upload(route, bytes) {
    const cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    return fetch(base + route, { method: "PUT", headers: { origin: this.origin, cookie, "content-type": "image/png" }, body: bytes });
  }
  async call(method, route, body, expected) {
    const resp = await this.raw(method, `/api/v1${route}`, body);
    const text = await resp.text();
    const ok = expected ? resp.status === expected : resp.ok;
    assert.ok(ok, `${method} ${route}: HTTP ${resp.status}${expected ? `, expected ${expected}` : ""} ${text}`);
    return text && resp.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
  }
}

/** The six digits an authenticator app shows. */
function totp(base32, at = Date.now()) {
  const bits = [...base32].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac.at(-1) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const objects = async () => (await fetch(`http://127.0.0.1:${s3Port}/_objects`)).json();
const calls = async () => (await fetch(`http://127.0.0.1:${mockPort}/calls`)).json();

async function setUpOperator(link, address) {
  const browser = new Browser(ADMIN, address);
  const token = link.split("/setup/")[1];
  const session = await browser.call("POST", "/admin/auth/setup", { token, password: "operator password" });
  assert.equal(session.step, "enroll");
  await browser.call("GET", "/admin/overview", undefined, 401);
  const { secret, qr_svg } = await browser.call("POST", "/admin/auth/enroll");
  assert.match(qr_svg, /<svg/);
  const code = totp(secret);
  await browser.call("POST", "/admin/auth/verify", { code: code === "000000" ? "111111" : "000000" }, 401);
  assert.equal((await browser.call("POST", "/admin/auth/verify", { code })).step, "ready");
  return { browser, secret, code };
}

async function join(ops, email, aiAccess, address) {
  const { url } = await ops.call("POST", "/admin/invites", { email, ai_access: aiAccess });
  assert.ok(url.startsWith(`${APP}/welcome/`));
  const token = url.split("/welcome/")[1];
  const browser = new Browser(APP, address);
  assert.deepEqual(await browser.call("GET", `/auth/links/${token}`), { kind: "invite", email });
  const accept = { password: "a long password", name: email.split("@")[0], workspace_name: `${email} studio` };
  const session = await browser.call("POST", `/auth/links/${token}`, accept);
  await browser.call("POST", `/auth/links/${token}`, accept, 404);
  return Object.assign(browser, { email, session, org: session.workspace.id });
}

async function finish(browser, job) {
  return until(`${job.stage} to finish`, async () => {
    const now = await browser.call("GET", `/jobs/${job.id}`);
    return ["queued", "running"].includes(now.status) ? undefined : now;
  });
}

async function runStage(browser, video, stage, payload = {}) {
  const done = await finish(browser, await browser.call("POST", `/videos/${video}/stages/${stage}`, { payload_json: payload }));
  assert.equal(done.status, "succeeded", `${stage}: ${done.last_error}`);
  return done;
}

async function newEpisode(browser, name) {
  const project = await browser.call("POST", "/projects", { name, language: "en" });
  const identity = await browser.call("GET", `/projects/${project.id}/identity/latest`);
  const [character] = await browser.call("GET", `/projects/${project.id}/characters`);
  assert.equal(character.name, "Raka", "a new workspace gets the bundled host");
  const video = await browser.call("POST", "/videos", {
    project_id: project.id,
    identity_version_id: identity.id,
    title: name,
    topic_brief: "Why muscles ache two days after exercise",
    target_duration_sec: 30,
  });
  return { project, identity, character, video };
}

try {
  sql(pg, `CREATE ROLE ${id} LOGIN CREATEROLE PASSWORD 'cloud-test'`);
  sql(pg, `CREATE DATABASE ${id} OWNER ${id}`);
  // The role is shared by all databases of a server, and another one may have made it.
  if (sql(pg, "SELECT 1 FROM pg_roles WHERE rolname = 'motivebox_tenant'")) sql(pg, `GRANT motivebox_tenant TO ${id}`);
  const adminLink = (email, role) =>
    execFileSync(path.join(root, binary), ["admin-link", "--email", email, "--name", role, "--role", role], {
      cwd: work,
      env: { ...process.env, ...env, RUST_LOG: "error" },
      encoding: "utf8",
    }).split("\n")[0];
  const firstLink = adminLink("Boss@Example.com", "super_admin");
  start("mock", "node", ["scripts/dev/mock-openrouter.mjs"], { PORT: mockPort });
  start("s3", "node", ["scripts/dev/mock-s3.mjs"], { PORT: s3Port });
  start("renderer", "node", ["workers/renderer/dist/server.js"], { PORT: rendererPort, RENDERER_HMAC_SECRET: env.RENDERER_HMAC_SECRET });
  await until("the stand-ins", async () => (await objects()) && (await calls()));
  start("server", binary, [], env);
  await until("the server", async () => (await fetch(`${base}/health`)).ok);
  step("cloud mode is up with a plain database user");

  // Nobody gets in without signing in.
  const nobody = new Browser(APP, "10.0.0.1");
  const spec = readFileSync(path.join(root, "packages/contracts/generated/openapi.yaml"), "utf8");
  const routes = [];
  let route;
  for (const line of spec.split("\n")) {
    const at = /^  (\/\S+):$/.exec(line);
    if (at) route = at[1].replace(/^"|"$/g, "");
    const method = /^    (get|post|put|patch|delete):$/.exec(line);
    if (route && method) routes.push([method[1].toUpperCase(), route]);
    if (/^\S/.test(line)) route = undefined;
  }
  assert.ok(routes.length > 50, `found ${routes.length} routes`);
  const nil = "01900000-0000-7000-8000-000000000000";
  const fill = (route, ids = {}) =>
    route
      .replace(/^\/api\/v1/, "")
      .replace("{stage}", "script")
      .replace("{provider}", "openrouter")
      .replace("{action}", "cancel")
      .replace("{expression}", "neutral")
      .replace(/\{(\w+)\}/g, (_, name) => ids[name] ?? nil);
  const open = (route) => route === "/health" || /^\/api\/v1\/(admin\/)?auth\//.test(route);
  const admins = new Browser(ADMIN, "10.0.0.1");
  for (const [method, route] of routes.filter(([, r]) => !open(r))) {
    const browser = route.startsWith("/api/v1/admin/") ? admins : nobody;
    await browser.call(method, fill(route), method === "GET" ? undefined : {}, 401);
  }
  step(`all ${routes.filter(([, r]) => !open(r)).length} private routes refuse a visitor`);

  const boss = await setUpOperator(firstLink, "10.0.0.2");
  await boss.browser.call("POST", "/admin/auth/setup", { token: firstLink.split("/setup/")[1], password: "operator password" }, 404);
  const again = new Browser(ADMIN, "10.0.0.2");
  await again.call("POST", "/admin/auth/login", { email: "boss@example.com", password: "not the password" }, 401);
  assert.equal((await again.call("POST", "/admin/auth/login", { email: "boss@example.com", password: "operator password" })).step, "code");
  await again.call("GET", "/admin/organizations", undefined, 401);
  await again.call("POST", "/admin/auth/enroll", undefined, 409);
  await again.call("POST", "/admin/auth/verify", { code: boss.code }, 401);
  step("operators need password and authenticator, and a code works once");

  const ops = boss.browser;
  const alice = await join(ops, "alice@example.com", "byok", "10.0.1.1");
  const budi = await join(ops, "budi@example.com", "byok", "10.0.1.2");
  const citra = await join(ops, "citra@example.com", "managed", "10.0.1.3");
  await ops.call("POST", "/admin/invites", { email: "Alice@example.com", ai_access: "byok" }, 409);
  const evil = await alice.raw("POST", "/api/v1/projects", { name: "x" }, { origin: "https://evil.example" });
  assert.equal(evil.status, 403, "a request from another site is refused");
  await alice.call("GET", "/admin/overview", undefined, 401);
  step("three creators joined by invitation");

  // Own keys only.
  const a = await newEpisode(alice, "Alice's channel");
  const failed = await finish(alice, await alice.call("POST", `/videos/${a.video.id}/stages/research`, { payload_json: {} }));
  assert.equal(failed.status, "failed");
  assert.match(failed.last_error, /no key is set up/);
  assert.equal((await calls()).byKey, undefined, "Motivebox's own key never steps in");
  await alice.call("PUT", "/provider-keys/openrouter", { api_key: "sk-or-wrong-0123456789" }, 400);
  const aliceKey = "sk-or-alice-0123456789wxyz";
  const saved = await alice.call("PUT", "/provider-keys/openrouter", { api_key: aliceKey });
  assert.equal(saved.last_four, "wxyz");
  assert.ok(!JSON.stringify(await alice.call("GET", "/provider-keys")).includes("alice"));
  assert.deepEqual(await budi.call("GET", "/provider-keys"), []);
  const dump = execFileSync("pg_dump", [ownerDb, "--data-only"], { encoding: "utf8", maxBuffer: 1 << 28 });
  assert.ok(!dump.includes(aliceKey) && !dump.includes(Buffer.from(aliceKey).toString("hex")), "the key is encrypted at rest");
  for (const stage of ["research", "script", "voice", "scene_plan"]) await runStage(alice, a.video.id, stage);
  assert.deepEqual(Object.keys((await calls()).byKey), [aliceKey]);
  step("an episode was planned on Alice's own key");

  const c = await newEpisode(citra, "Citra's channel");
  const rendering = runStage(alice, a.video.id, "render");
  await runStage(citra, c.video.id, "research");
  assert.equal((await calls()).byKey["managed-key"], 1);
  await rendering;
  step("a managed workspace worked while Alice's export rendered");

  // Every route with somebody else's ids.
  const b = await newEpisode(budi, "Budi's channel");
  const production = await alice.call("GET", `/videos/${a.video.id}/production`);
  const theirs = {
    project_id: a.project.id,
    video_id: a.video.id,
    job_id: production.jobs[0].id,
    character_id: a.character.id,
    organization_id: alice.org,
  };
  const before = sql(ownerDb, "SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM videos t") + sql(ownerDb, "SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM projects t") + sql(ownerDb, "SELECT COUNT(*) FROM jobs");
  const bodies = {
    "PATCH /api/v1/projects/{project_id}": { name: "taken" },
    "POST /api/v1/projects/{project_id}/identity": {
      style_bible_json: a.identity.style_bible_json,
      voice_bible_json: {},
      storytelling_bible_json: {},
    },
    "POST /api/v1/projects/{project_id}/characters": { name: "taken", traits_json: {} },
    "PATCH /api/v1/projects/{project_id}/characters/{character_id}": { name: "taken" },
    "POST /api/v1/projects/{project_id}/voice-preview": { text: "hello", pronunciation_rules: [] },
    "PATCH /api/v1/videos/{video_id}": { title: "taken" },
    "PUT /api/v1/videos/{video_id}/publication": { published: true },
    "PUT /api/v1/projects/{project_id}/characters/{character_id}/drawings": { keep: [] },
    "POST /api/v1/videos/{video_id}/co-editor/propose": { current_document: production.scene_document, instruction: "Make it red" },
    "POST /api/v1/videos/{video_id}/estimate": {
      include_research: true,
      include_script: true,
      include_scene_plan: true,
      narration_chars: 10,
      image_generations: 1,
      include_payg_export: true,
      duration_sec: 60,
    },
    "PUT /api/v1/videos/{video_id}/identity": { identity_version_id: b.identity.id },
    "PUT /api/v1/videos/{video_id}/script": { script_text: "taken" },
    "PUT /api/v1/videos/{video_id}/scene-document": { base_revision: production.scene_revision, scene_document: production.scene_document },
  };
  let tried = 0;
  for (const [method, route] of routes.filter(([, r]) => !open(r) && !r.includes("/admin/") && /\{(?!provider)/.test(r))) {
    const target = `/api/v1${fill(route, theirs)}`;
    const resp = route.endsWith("/sprites/{expression}")
      ? await budi.upload(target, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))
      : await budi.raw(method, target, method === "GET" ? undefined : (bodies[`${method} ${route}`] ?? {}));
    const text = await resp.text();
    // Lists of a foreign project are simply empty.
    const empty = resp.status === 200 && text === "[]";
    assert.ok(empty || resp.status === 404, `${method} ${route} answered ${resp.status}: ${text.slice(0, 300)}`);
    tried += 1;
  }
  const after = sql(ownerDb, "SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM videos t") + sql(ownerDb, "SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM projects t") + sql(ownerDb, "SELECT COUNT(*) FROM jobs");
  assert.equal(after, before, "nothing of Alice's changed");
  await budi.call("POST", "/videos", { project_id: a.project.id, identity_version_id: a.identity.id, title: "x", topic_brief: "x" }, 404);
  const [exported] = production.exports;
  assert.equal((await fetch(base + exported.url)).status, 200);
  assert.equal((await fetch(base + exported.url.replace(alice.org, budi.org))).status, 401, "a signed link is bound to its workspace");
  step(`${tried} routes refused Budi with Alice's ids`);

  // The same, one layer down: even a query without any filter.
  const tables = sql(ownerDb, "SELECT string_agg(DISTINCT table_name, ' ') FROM information_schema.columns WHERE column_name = 'organization_id' AND table_schema = 'public'").split(" ");
  const asTenant = (org, query) => sql(db, `SELECT set_config('role','motivebox_tenant',false); SELECT set_config('app.current_org_id','${org}',false); ${query}`).split("\n").at(-1);
  const refused = (org, query) => assert.throws(() => asTenant(org, query), /row-level security|permission denied/);
  for (const table of tables) {
    if (["sessions", "organization_members", "audit_logs"].includes(table)) {
      refused(budi.org, `SELECT * FROM ${table}`);
      continue;
    }
    const shared = table === "assets" ? "AND NOT bundled" : "";
    assert.equal(asTenant(budi.org, `SELECT COUNT(*) FROM ${table} WHERE organization_id <> '${budi.org}' ${shared}`), "0", table);
    assert.equal(asTenant("", `SELECT COUNT(*) FROM ${table} WHERE TRUE ${shared}`), "0", `${table} without a workspace`);
    assert.notEqual(sql(db, `SELECT COUNT(*) FROM ${table}`), "", table);
  }
  refused(budi.org, `INSERT INTO projects (id, organization_id, name) VALUES ('${nil}', '${alice.org}', 'x')`);
  refused(budi.org, "SELECT password_hash FROM users");
  refused(budi.org, `UPDATE organizations SET ai_access = 'managed' WHERE id = '${budi.org}'`);
  assert.equal(asTenant(budi.org, "WITH d AS (DELETE FROM assets WHERE bundled RETURNING 1) SELECT COUNT(*) FROM d"), "0");
  step(`${tables.length} tables stay closed to another workspace inside the database`);

  // Files live under the workspace that made them, and go when it deletes them.
  const mine = (await objects()).filter((key) => key.startsWith(alice.org));
  assert.ok(mine.length >= 2, mine.join());
  await alice.call("DELETE", `/projects/${a.project.id}`);
  assert.deepEqual((await objects()).filter((key) => key.startsWith(alice.org)), []);

  // A member who may only look.
  sql(ownerDb, `UPDATE organization_members SET role = 'viewer' WHERE organization_id = '${citra.org}'`);
  await citra.call("GET", "/projects");
  await citra.call("POST", "/projects", { name: "x" }, 403);
  sql(ownerDb, `UPDATE organization_members SET role = 'editor' WHERE organization_id = '${citra.org}'`);
  await citra.call("POST", "/projects", { name: "x" });
  await citra.call("PUT", "/provider-keys/openrouter", { api_key: aliceKey }, 403);

  // Operators.
  const { url: supportLink } = await ops.call("POST", "/admin/operators", { email: "help@example.com", name: "Help", role: "support" });
  const support = (await setUpOperator(supportLink, "10.0.0.3")).browser;
  await support.call("PATCH", `/admin/organizations/${budi.org}`, { change: "suspend", reason: "x" }, 403);
  await support.call("GET", "/admin/operators", undefined, 403);
  await ops.call("PATCH", `/admin/organizations/${budi.org}`, { change: "suspend", reason: "Reported by a rights holder" });
  await budi.call("GET", "/projects", undefined, 401);
  await budi.call("POST", "/auth/login", { email: budi.email, password: "a long password" });
  await budi.call("GET", "/projects", undefined, 403);
  await ops.call("PATCH", `/admin/organizations/${budi.org}`, { change: "reactivate" });
  await budi.call("GET", "/projects");
  const deadJob = (await ops.call("GET", "/admin/jobs?status=failed")).find((j) => j.id === failed.id);
  assert.equal(deadJob, undefined, "Alice's project is gone, and its jobs with it");
  const overview = await ops.call("GET", "/admin/overview");
  assert.equal(overview.days.length, 14);
  assert.equal(overview.totals.organizations, 3);
  const actions = (await ops.call("GET", "/admin/audit-logs")).map((row) => row.action);
  for (const action of ["organization.suspend", "organization.reactivate", "invite.create", "operator.invite", "admin.sign_in"]) assert.ok(actions.includes(action), action);
  assert.throws(() => sql(ownerDb, "DELETE FROM audit_logs"), /append-only/);
  step("roles, suspension and the audit log hold");

  // Lost and guessed passwords.
  const { user } = await budi.call("GET", "/auth/session");
  const { url: reset } = await support.call("POST", `/admin/users/${user.id}/password-reset`);
  const fresh = new Browser(APP, "10.0.1.2");
  await fresh.call("POST", `/auth/links/${reset.split("/welcome/")[1]}`, { password: "an even longer password" });
  await budi.call("GET", "/projects", undefined, 401);
  await fresh.call("POST", "/auth/password", { current_password: "nope nope nope", new_password: "a third password" }, 400);
  await fresh.call("POST", "/auth/logout");
  await fresh.call("GET", "/projects", undefined, 401);
  const guesser = new Browser(APP, "10.0.6.6");
  const statuses = [];
  for (let n = 0; n < 12; n += 1) statuses.push((await guesser.raw("POST", "/api/v1/auth/login", { email: "citra@example.com", password: `guess number ${n}` })).status);
  assert.deepEqual([statuses[0], statuses.at(-1)], [401, 429]);
  await citra.call("POST", "/auth/login", { email: citra.email, password: "a long password" });
  step("a reset signs out old devices, and guessing is stopped without locking the owner out");
  rmSync(work, { recursive: true, force: true });
} finally {
  for (const child of children) child.kill("SIGTERM");
  await sleep(500);
  sql(pg, `DROP DATABASE IF EXISTS ${id} WITH (FORCE)`);
  sql(pg, `DROP ROLE IF EXISTS ${id}`);
}
