#!/usr/bin/env node
// Builds and runs everything Motivebox needs: the server, the renderer and Studio.
//   pnpm dev         uses the provider keys in .env
//   pnpm dev:mock    uses a stand-in provider on this computer; nothing is paid
//   pnpm dev:cloud   the same with accounts, workspaces and the operations console, as in production
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cloud = process.argv.includes("--cloud");
const mock = cloud || process.argv.includes("--mock");
const envFile = path.join(root, ".env");
const MOCK_PORT = "4010";
const S3_PORT = "4020";
const SERVICES_PORT = "4030";

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

if (!existsSync(envFile)) {
  const template = readFileSync(path.join(root, ".env.example"), "utf8");
  const filled = template.replace(/replace-with-\S+/g, () => randomBytes(32).toString("hex"));
  writeFileSync(envFile, filled, { mode: 0o600 });
  console.log("Created .env with fresh local secrets.");
}

const env = { ...parseEnv(readFileSync(envFile, "utf8")), ...process.env };
if (!env.CHROME_EXECUTABLE_PATH) delete env.CHROME_EXECUTABLE_PATH;
if (mock) {
  env.OPENROUTER_API_KEY = "mock";
  // Quicker than the built-in voice, and it takes the paid way that needs more testing.
  env.VOICE_PROVIDER ??= "openrouter_tts";
  env.OPENROUTER_BASE_URL = `http://127.0.0.1:${MOCK_PORT}`;
  env.GOOGLE_CLIENT_ID = env.GOOGLE_CLIENT_SECRET = "mock";
  env.GOOGLE_BASE_URL = `http://127.0.0.1:${SERVICES_PORT}`;
  env.TELEGRAM_BASE_URL = `http://127.0.0.1:${SERVICES_PORT}`;
  env.PEXELS_API_KEY = env.PIXABAY_API_KEY = "mock";
  env.FOOTAGE_BASE_URL = `http://127.0.0.1:${SERVICES_PORT}`;
  env.MOTIVEBOX_PUBLIC_BASE_URL = "http://localhost:5173";
  env.MOTIVEBOX_INTERNAL_BASE_URL ||= "http://127.0.0.1:8080";
} else if (!env.OPENROUTER_API_KEY) {
  fail("Add your OPENROUTER_API_KEY to .env, or run `pnpm dev:mock` to try Motivebox without one.");
}

if (cloud) {
  Object.assign(env, {
    MOTIVEBOX_MODE: "cloud",
    MOTIVEBOX_PUBLIC_BASE_URL: "http://localhost:5173",
    MOTIVEBOX_ADMIN_BASE_URL: "http://localhost:5174",
    MOTIVEBOX_INTERNAL_BASE_URL: "http://127.0.0.1:8080",
    MOTIVEBOX_ALLOW_PRIVATE_PROVIDERS: "1",
    R2_ENDPOINT: `http://127.0.0.1:${S3_PORT}`,
    R2_BUCKET: "motivebox",
    R2_ACCESS_KEY_ID: "local",
    R2_SECRET_ACCESS_KEY: "local",
    MOTIVEBOX_SIGNUP: "open",
    MIDTRANS_SERVER_KEY: "SB-Mid-server-mock",
    MIDTRANS_BASE_URL: `http://127.0.0.1:${SERVICES_PORT}`,
    DODO_API_KEY: "mock",
    DODO_WEBHOOK_SECRET: `whsec_${Buffer.from("the signing key of the stand-in").toString("base64")}`,
    DODO_PRODUCT_ID: "mock",
    DODO_BASE_URL: `http://127.0.0.1:${SERVICES_PORT}`,
    RESEND_API_KEY: "mock",
    RESEND_BASE_URL: `http://127.0.0.1:${SERVICES_PORT}`,
    EMAIL_FROM: "Motivebox <hello@localhost>",
  });
}
env.VAULT_KEY ||= Buffer.from(env.MEDIA_SIGNING_SECRET.padEnd(32)).subarray(0, 32).toString("base64");

if (spawnSync("ffmpeg", ["-version"]).error) fail("FFmpeg is not installed. Exports need it.");

function build(what, command, args) {
  console.log(`Building ${what}...`);
  const { status, error } = spawnSync(command, args, { cwd: root, stdio: "inherit", env });
  if (status !== 0) fail(error ? `${command} is not installed.` : `Could not build ${what}. See the output above.`);
}

for (const name of ["contracts", "compositions", "renderer"]) {
  build(name, "pnpm", ["--silent", "--filter", `@motivebox/${name}`, "run", "build"]);
}
build("the server", "cargo", ["build", "--quiet", "--manifest-path", "backend/Cargo.toml"]);

const running = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of running) child.kill("SIGTERM");
  process.exitCode = code;
}

function run(name, command, args, extra = {}, cwd = root) {
  const child = spawn(command, args, { cwd, env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (data) => {
      for (const line of data.toString().split("\n")) if (line.trim()) console.log(`${name.padEnd(8)} | ${line}`);
    });
  }
  child.on("exit", (code) => {
    if (!stopping) console.error(`\n${name} stopped (exit ${code}). Closing the others.`);
    stop(1);
  });
  running.push(child);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

if (mock) run("mock", "node", ["scripts/dev/mock-openrouter.mjs"], { PORT: MOCK_PORT });
run("renderer", "node", ["workers/renderer/dist/server.js"], { PORT: "4001" });
if (cloud) run("storage", "node", ["scripts/dev/mock-s3.mjs"], { PORT: S3_PORT, S3_DIR: path.join(root, "data/mock-r2") });
if (mock) {
  run("services", "node", ["scripts/dev/mock-services.mjs"], {
    PORT: SERVICES_PORT,
    WEBHOOK_URL: "http://127.0.0.1:8080/api/v1/webhooks/midtrans",
  });
}
run("server", "backend/target/debug/motivebox-server", []);
run("studio", "node", ["node_modules/vite/bin/vite.js", "--port", "5173", "--strictPort"], {}, path.join(root, "apps/studio"));
if (cloud) run("admin", "node", ["node_modules/vite/bin/vite.js", "--port", "5174", "--strictPort"], {}, path.join(root, "apps/admin"));

const deadline = Date.now() + 60_000;
while (!stopping) {
  const up = await fetch("http://127.0.0.1:8080/health")
    .then((resp) => resp.ok)
    .catch(() => false);
  if (up) {
    console.log(`\nMotivebox is running at http://localhost:5173${mock ? " with a stand-in AI provider" : ""}\n`);
    if (cloud) {
      const args = ["admin-link", "--email", "you@example.com", "--name", "You"];
      const link = spawnSync("backend/target/debug/motivebox-server", args, { cwd: root, env: { ...env, RUST_LOG: "error" }, encoding: "utf8" });
      console.log(`Read emails and pay orders at http://127.0.0.1:${SERVICES_PORT}`);
      console.log(`Set up your operator account at ${link.stdout}`);
    }
    break;
  }
  if (Date.now() > deadline) {
    console.error("\nThe server did not start. Is PostgreSQL running? Try `docker compose up -d postgres`.");
    stop(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
