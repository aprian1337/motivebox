#!/usr/bin/env node
// Builds and runs everything Motivebox needs: the server, the renderer and Studio.
//   pnpm dev         uses the provider keys in .env
//   pnpm dev:mock    uses a stand-in provider on this computer; nothing is paid
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const mock = process.argv.includes("--mock");
const envFile = path.join(root, ".env");
const MOCK_PORT = "4010";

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
  env.OPENROUTER_BASE_URL = `http://127.0.0.1:${MOCK_PORT}`;
} else if (!env.OPENROUTER_API_KEY) {
  fail("Add your OPENROUTER_API_KEY to .env, or run `pnpm dev:mock` to try Motivebox without one.");
}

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
run("server", "backend/target/debug/motivebox-server", []);
run("studio", "node", ["node_modules/vite/bin/vite.js", "--port", "5173", "--strictPort"], {}, path.join(root, "apps/studio"));

const deadline = Date.now() + 60_000;
while (!stopping) {
  const up = await fetch(new URL("/health", env.MOTIVEBOX_PUBLIC_BASE_URL ?? "http://127.0.0.1:8080"))
    .then((resp) => resp.ok)
    .catch(() => false);
  if (up) {
    console.log(`\nMotivebox is running at http://localhost:5173${mock ? " with a stand-in AI provider" : ""}\n`);
    break;
  }
  if (Date.now() > deadline) {
    console.error("\nThe server did not start. Is PostgreSQL running? Try `docker compose up -d postgres`.");
    stop(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
