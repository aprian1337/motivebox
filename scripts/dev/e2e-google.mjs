#!/usr/bin/env node
// Signing in with Google, against a stand-in for Google.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-google.mjs
//
// It makes and drops a database and a database user of its own.
import assert from "node:assert/strict";
import { ADMIN, APP, Browser, join, keepNoLogs, ownerDb, services, setUpOperator, sql, startCloud, startServer, step, stopCloud } from "./lib/cloud.mjs";

const unescape = (text) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
/** Presses a button on Google's page and returns the way back to Motivebox. */
const answer = async (url, id = "allow") => unescape(new RegExp(`id="${id}" href="([^"]+)"`).exec(await (await fetch(url)).text())[1]).slice(APP.length);
const start = async (browser, link, affiliate_code) => (await browser.call("POST", "/auth/google", { link, affiliate_code })).url;
const land = async (browser, route) => (await browser.raw("GET", route)).headers.get("location")?.slice(APP.length);
const signIn = async (browser, email, link, affiliate_code) => {
  await services(`/_google/${encodeURIComponent(email)}`);
  return land(browser, await answer(await start(browser, link, affiliate_code)));
};
const who = (browser) => browser.call("GET", "/auth/session");
const count = (table) => Number(sql(ownerDb, `SELECT COUNT(*) FROM ${table}`));

try {
  // Without a client from the server's settings, and by invitation only.
  const firstLink = await startCloud({ GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", MOTIVEBOX_SIGNUP: "invite" });
  const { browser: ops } = await setUpOperator(firstLink, "10.1.0.1");
  const nobody = new Browser(APP, "10.1.0.2");
  assert.equal((await who(nobody)).google, false);
  await nobody.call("POST", "/auth/google", {}, 400);

  // The console.
  const empty = await ops.call("GET", "/admin/google");
  assert.deepEqual([empty.client_id, empty.from_server], [null, false]);
  assert.deepEqual([empty.sign_in_redirect, empty.youtube_redirect], [`${APP}/api/v1/auth/google/callback`, `${APP}/api/v1/youtube/callback`]);
  const client_id = "123-abc.apps.googleusercontent.com";
  await ops.call("PUT", "/admin/google", { client_id: "123", client_secret: "GOCSPX-right-secret" }, 400);
  await ops.call("PUT", "/admin/google", { client_id, client_secret: "GOCSPX-wrong-secret" }, 400);
  assert.equal(count("google_client"), 0);
  const saved = await ops.call("PUT", "/admin/google", { client_id: ` ${client_id} `, client_secret: "GOCSPX-right-secret" });
  assert.equal(saved.client_id, client_id);
  assert.ok(!JSON.stringify(saved).includes("GOCSPX"));
  assert.ok(!sql(ownerDb, "SELECT ciphertext::text FROM google_client").includes(Buffer.from("GOCSPX").toString("hex")), "the secret is encrypted at rest");
  const { url: helper } = await ops.call("POST", "/admin/operators", { email: "help@example.com", name: "Help", role: "ops" });
  const help = (await setUpOperator(helper, "10.1.0.3")).browser;
  await help.call("GET", "/admin/google", undefined, 403);
  await help.call("PUT", "/admin/google", { client_id, client_secret: "GOCSPX-right-secret" }, 403);
  step("an operator turned Google on, and it works without a restart");

  // An invitation.
  const invite = async (email) => (await ops.call("POST", "/admin/invites", { email, ai_access: "byok" })).url.split("/welcome/")[1];
  const forRani = await invite("rani@example.com");
  const rani = new Browser(APP, "10.1.0.4");
  assert.equal((await rani.call("GET", `/auth/links/${forRani}`)).google, true);
  assert.equal(await land(rani, await answer(await start(rani, forRani), "cancel")), `/welcome/${forRani}?google=declined`);
  const asked = new URL(await start(rani, forRani));
  assert.equal(asked.searchParams.get("login_hint"), "rani@example.com");
  asked.searchParams.set("login_hint", "somebody@example.com");
  assert.equal(await land(rani, await answer(asked)), `/welcome/${forRani}?google=other_account`);
  assert.equal(count("users"), 0);
  assert.equal(await signIn(rani, "", forRani), "/studio");
  const me = await who(rani);
  assert.deepEqual([me.user.email, me.user.name, me.user.has_password, me.workspace.name, me.workspace.ai_access, me.role], ["rani@example.com", "Rani Putri", false, "Rani Putri's studio", "byok", "owner"]);
  await rani.call("POST", "/auth/password", { current_password: "", new_password: "a brand new one" }, 400);
  await nobody.call("POST", "/auth/login", { email: "rani@example.com", password: "" }, 401);
  step("an invited creator joined with Google and has no password");

  // Coming back, and tricks.
  const later = new Browser(APP, "10.1.0.5");
  assert.equal(await signIn(later, "rani@example.com"), "/studio");
  assert.equal((await who(later)).user.id, me.user.id);
  assert.equal(await signIn(new Browser(APP, "10.1.0.6"), "stranger@example.com"), "/studio?google=no_account");
  const thief = new Browser(APP, "10.1.0.7");
  const stolen = await answer(await start(rani));
  assert.equal(await land(thief, stolen), "/studio?google=expired", "an answer only counts in the browser that asked");
  await start(thief);
  assert.equal(await land(thief, stolen), "/studio?google=expired");
  assert.equal((await who(thief)).user, null);
  await services("/_google/rani%40example.com");
  const once = await answer(await start(later));
  const cookies = new Map(later.cookies);
  assert.equal(await land(later, once), "/studio");
  later.cookies = cookies;
  assert.equal(await land(later, once), "/studio?google=failed", "a code works once");
  step("Google signs her in again, and nobody else");

  // An account with a password keeps its owner.
  const budi = await join(ops, "budi@example.com", "byok", "10.1.0.8");
  const laptop = new Browser(APP, "10.1.0.9");
  assert.equal(await signIn(laptop, "budi@example.com"), "/studio?google=confirm");
  const asks = await who(laptop);
  assert.deepEqual([asks.user, asks.google_confirm], [null, "budi@example.com"]);
  await laptop.call("POST", "/auth/google/confirm", { password: "not the password" }, 401);
  await nobody.call("POST", "/auth/google/confirm", { password: "a long password" }, 400);
  assert.equal((await laptop.call("POST", "/auth/google/confirm", { password: "a long password" })).user.id, budi.session.user.id);
  const phone = new Browser(APP, "10.1.0.10");
  assert.equal(await signIn(phone, "budi@example.com"), "/studio");
  await phone.call("POST", "/auth/login", { email: "budi@example.com", password: "a long password" });
  step("an existing account asked for its password once");

  // Joining a workspace.
  sql(ownerDb, `UPDATE organizations SET ai_access = 'managed' WHERE id = '${budi.org}'`);
  const member = async (email) => (await budi.call("POST", "/members", { email, role: "editor" })).url.split("/welcome/")[1];
  assert.equal(await signIn(new Browser(APP, "10.1.0.11"), "", await member("rani@example.com")), "/studio");
  const sari = new Browser(APP, "10.1.0.12");
  assert.equal(await signIn(sari, "", await member("sari@example.com")), "/studio");
  const joined = await who(sari);
  assert.deepEqual([joined.workspace.id, joined.role, joined.workspaces.length], [budi.org, "editor", 1]);
  await join(ops, "tono@example.com", "byok", "10.1.0.13");
  const forTono = await member("tono@example.com");
  assert.equal(await signIn(new Browser(APP, "10.1.0.14"), "", forTono), `/welcome/${forTono}?google=use_password`);
  assert.equal((await new Browser(APP, "10.1.0.15").call("POST", `/auth/links/${forTono}`, { password: "a long password" })).workspace.id, budi.org);
  step("people joined a workspace with Google");

  // Open sign-up, with the free credits.
  const open = await startServer("open", 4931, { GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", MOTIVEBOX_SIGNUP: "open" });
  const nia = new Browser(APP, "10.1.0.16");
  nia.server = open.url;
  assert.equal(await signIn(nia, "nia@example.com"), "/studio");
  assert.equal((await nia.call("GET", "/billing")).wallet.balance, 60);
  const from = sql(ownerDb, "INSERT INTO affiliate_links (organization_id, code) SELECT organization_id, 'friend' FROM credit_wallets LIMIT 1 RETURNING organization_id").split("\n")[0];
  const brought = new Browser(APP, "10.1.0.17");
  brought.server = open.url;
  await signIn(brought, "brought@example.com", undefined, "friend");
  assert.equal(sql(ownerDb, "SELECT affiliate_id FROM referrals"), from, "Google brings the affiliate's code along");
  open.child.kill();
  step("with open sign-up a Google account is enough, and brings the free credits");

  await ops.call("DELETE", "/admin/google", undefined, 204);
  assert.equal((await who(nobody)).google, false);
  const audit = await ops.call("GET", "/admin/audit-logs");
  assert.deepEqual(audit.map((a) => a.action).filter((a) => a.startsWith("google.")), ["google.remove", "google.save"]);
  step("turned off again, and written down");
  keepNoLogs();
} finally {
  await stopCloud();
}
