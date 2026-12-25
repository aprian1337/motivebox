// Runs cloud mode on this computer with stand-ins for the AI provider, R2, Midtrans and Resend, for
// the end-to-end checks. Makes and drops a database and a database user of its own.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, openSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const pg = process.env.PG_ADMIN_URL;
assert.ok(pg, "set PG_ADMIN_URL to a database user that may create databases and users");
const work = mkdtempSync(path.join(os.tmpdir(), "motivebox-cloud-"));
const id = `motivebox_cloud_${process.pid}`;
const [mockPort, rendererPort, serverPort, s3Port, servicesPort] = [4921, 4922, 4923, 4924, 4927];
export const base = `http://127.0.0.1:${serverPort}`;
export const APP = "http://localhost:4925";
export const ADMIN = "http://localhost:4926";
const children = [];

const started = Date.now();
export const step = (text) => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)}s  ${text}`);
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const sql = (url, query) => execFileSync("psql", [url, "-Atqc", query], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// A plain database user, because that is what a hosted PostgreSQL gives you.
const dbUrl = new URL(pg);
dbUrl.username = id;
dbUrl.password = "cloud-test";
dbUrl.pathname = `/${id}`;
export const db = dbUrl.toString();
export const ownerDb = Object.assign(new URL(pg), { pathname: `/${id}` }).toString();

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
  VOICE_PROVIDER: "openrouter_tts",
  OPENROUTER_BASE_URL: `http://127.0.0.1:${mockPort}`,
  MOTIVEBOX_ALLOW_PRIVATE_PROVIDERS: "1",
  MOTIVEBOX_SIGNUP: "open",
  MIDTRANS_SERVER_KEY: "SB-Mid-server-mock",
  MIDTRANS_BASE_URL: `http://127.0.0.1:${servicesPort}`,
  DODO_API_KEY: "dodo_test_mock",
  DODO_WEBHOOK_SECRET: `whsec_${Buffer.from("the signing key of the stand-in").toString("base64")}`,
  DODO_PRODUCT_ID: "pdt_mock",
  DODO_BASE_URL: `http://127.0.0.1:${servicesPort}`,
  RESEND_API_KEY: "mock",
  RESEND_BASE_URL: `http://127.0.0.1:${servicesPort}`,
  GOOGLE_CLIENT_ID: "mock",
  GOOGLE_CLIENT_SECRET: "mock",
  GOOGLE_BASE_URL: `http://127.0.0.1:${servicesPort}`,
  TELEGRAM_BASE_URL: `http://127.0.0.1:${servicesPort}`,
  FOOTAGE_BASE_URL: `http://127.0.0.1:${servicesPort}`,
  EMAIL_FROM: "Motivebox <hello@example.com>",
};
const binary = "backend/target/debug/motivebox-server";

export function start(name, command, args, extra) {
  const log = openSync(path.join(work, `${name}.log`), "a");
  const child = spawn(command, args, { cwd: root, env: { ...process.env, ...extra }, stdio: ["ignore", log, log] });
  children.push(child);
  return child;
}

export async function until(what, check, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`timed out waiting for ${what}; logs are in ${work}`);
}

/** One more server on the same database. */
export async function startServer(name, port, extra) {
  const url = `http://127.0.0.1:${port}`;
  const child = start(name, binary, [], { ...env, MOTIVEBOX_BIND_ADDR: `127.0.0.1:${port}`, ...extra });
  await until(`${name} to start`, async () => (await fetch(`${url}/health`)).ok);
  return { child, url };
}

/** A browser of its own: it keeps cookies and sends its page's origin. */
export class Browser {
  /** The server that answers. */
  server = base;
  constructor(origin, address) {
    this.origin = origin;
    this.address = address;
    this.cookies = new Map();
  }
  async raw(method, route, body, headers = {}) {
    const resp = await fetch(this.server + route, {
      method,
      redirect: "manual",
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
export function totp(base32, at = Date.now()) {
  const bits = [...base32].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac.at(-1) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const objects = async () => {
  // psql blocks this process. A connection that closed meanwhile has to be noticed before it is used.
  await new Promise((resolve) => setTimeout(resolve, 50));
  return (await fetch(`http://127.0.0.1:${s3Port}/_objects`)).json();
};
/** Ask the stand-in for Midtrans, Resend and YouTube. */
export const services = async (route, options) => (await fetch(`http://127.0.0.1:${servicesPort}${route}`, options)).json();
export const calls = async () => (await fetch(`http://127.0.0.1:${mockPort}/calls`)).json();

export async function setUpOperator(link, address) {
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

export async function join(ops, email, aiAccess, address) {
  const { url } = await ops.call("POST", "/admin/invites", { email, ai_access: aiAccess });
  assert.ok(url.startsWith(`${APP}/welcome/`));
  const token = url.split("/welcome/")[1];
  const browser = new Browser(APP, address);
  assert.deepEqual(await browser.call("GET", `/auth/links/${token}`), { kind: "invite", email, workspace_name: null, has_account: false, google: true, plan: null, plan_days: null });
  const accept = { password: "a long password", name: email.split("@")[0], workspace_name: `${email} studio` };
  const session = await browser.call("POST", `/auth/links/${token}`, accept);
  await browser.call("POST", `/auth/links/${token}`, accept, 404);
  return Object.assign(browser, { email, session, org: session.workspace.id });
}

export async function finish(browser, job) {
  return until(`${job.stage} to finish`, async () => {
    const now = await browser.call("GET", `/jobs/${job.id}`);
    return ["queued", "running"].includes(now.status) ? undefined : now;
    // Small build machines need minutes for an export.
  }, 300_000);
}

export async function runStage(browser, video, stage, payload = {}) {
  const done = await finish(browser, await browser.call("POST", `/videos/${video}/stages/${stage}`, { payload_json: payload }));
  assert.equal(done.status, "succeeded", `${stage}: ${done.last_error}`);
  return done;
}

export async function newEpisode(browser, name, more = {}) {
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
    ...more,
  });
  return { project, identity, character, video };
}

/** Starts everything and returns the link that sets up the first operator. */
export async function startCloud(extra = {}) {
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
  start("services", "node", ["scripts/dev/mock-services.mjs"], { PORT: servicesPort, WEBHOOK_URL: `${base}/api/v1/webhooks/midtrans` });
  await startServer("server", serverPort, extra);
  step("cloud mode is up with a plain database user");
  return firstLink;
}

export async function stopCloud() {
  for (const child of children) child.kill("SIGKILL");
  await sleep(500);
  sql(pg, `DROP DATABASE IF EXISTS ${id} WITH (FORCE)`);
  sql(pg, `DROP ROLE IF EXISTS ${id}`);
}

export const keepNoLogs = () => rmSync(work, { recursive: true, force: true });
