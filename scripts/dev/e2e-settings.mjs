#!/usr/bin/env node
// Setting up AI, payments, email, footage and sign-up in the console, against stand-ins.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-settings.mjs
//
// It makes and drops a database and a database user of its own.
import assert from "node:assert/strict";
import { ADMIN, APP, Browser, calls, join, keepNoLogs, newEpisode, ownerDb, runStage, services, setUpOperator, sql, totp, startCloud, startServer, step, stopCloud, until } from "./lib/cloud.mjs";

// Put together here, so that the check for leaked keys does not take them for real ones.
const madeUp = (start) => `${start}0123456789`;
const KEY = "sk-or-v1-from-the-console-0123";
const OFF = Object.fromEntries(
  ["OPENROUTER_API_KEY", "MIDTRANS_SERVER_KEY", "DODO_API_KEY", "DODO_WEBHOOK_SECRET", "DODO_PRODUCT_ID", "RESEND_API_KEY", "EMAIL_FROM"].map((name) => [name, ""])
);
OFF.MOTIVEBOX_SIGNUP = "invite";

try {
  // A server that knows nothing but where its database and its bucket are.
  const firstLink = await startCloud(OFF);
  const second = await startServer("second", 4929, OFF);
  const { browser: ops, secret: bossSecret } = await setUpOperator(firstLink, "10.2.0.1");
  const all = async (browser = ops) => Object.fromEntries((await browser.call("GET", "/admin/settings")).map((s) => [s.service, s]));
  const field = (settings, name) => settings.fields.find((f) => f.name === name);
  const save = (service, values, expected) => ops.call("PUT", `/admin/settings/${service}`, { values }, expected);
  const refuse = async (service, values, why) => assert.match((await save(service, values, 400)).message, why);

  const fresh = await all();
  assert.deepEqual(Object.values(fresh).filter((s) => s.on).map((s) => s.service), ["models"]);
  assert.ok(Object.values(fresh).every((s) => s.updated_by === null && !s.unreadable));
  const { url: helper } = await ops.call("POST", "/admin/operators", { email: "help@example.com", name: "Help", role: "ops" });
  const help = (await setUpOperator(helper, "10.2.0.2")).browser;
  await help.call("GET", "/admin/settings", undefined, 403);
  await help.call("PUT", "/admin/settings/openrouter", { values: { api_key: KEY } }, 403);
  await help.call("DELETE", "/admin/settings/openrouter", undefined, 403);
  await help.call("POST", "/admin/test-email", undefined, 403);
  await help.call("GET", "/admin/model-choices", undefined, 403);
  step("nothing is set up, and only a super admin gets near it");

  // AI.
  const alice = await join(ops, "alice@example.com", "managed", "10.2.1.1");
  const { video } = await newEpisode(alice, "Before the key");
  await alice.call("POST", `/videos/${video.id}/stages/research`, { payload_json: {} }, 400);
  await refuse("openrouter", {}, /missing/);
  await refuse("openrouter", { api_key: madeUp("sk-or-wrong-") }, /did not accept/);
  await refuse("openrouter", { api_key: KEY, colour: "red" }, /no setting/);
  assert.equal(sql(ownerDb, "SELECT COUNT(*) FROM service_settings"), "0", "what is refused is not stored");
  const saved = await save("openrouter", { api_key: ` ${KEY} ` });
  assert.deepEqual([saved.on, saved.updated_by, field(saved, "api_key").ending, field(saved, "api_key").value], [true, "boss@example.com", "0123", null]);
  await runStage(alice, video.id, "research");
  assert.ok((await calls()).byKey[KEY] > 0, "the key works at once");
  assert.ok((await ops.call("GET", "/admin/services")).providers.includes("openrouter"));
  step("the OpenRouter key works without a restart");

  // Models.
  const choices = await ops.call("GET", "/admin/model-choices");
  assert.deepEqual(choices.find((m) => m.id === "deepseek/deepseek-v4.1-flash-1214"), {
    id: "deepseek/deepseek-v4.1-flash-1214", name: "DeepSeek: DeepSeek V4.1 Flash", usd_in: 0.15, usd_out: 0.6, sees: true, efforts: ["max", "high", "low", "none"],
  });
  assert.equal(choices.find((m) => m.id === "mock/no-eyes").sees, false);
  assert.ok(!choices.some((m) => m.id === "mock/only-prose" || m.id === "openrouter/auto"), "only models that fit");
  await refuse("models", { smart_model: "mock/only-prose" }, /pick one from the list/);
  await refuse("models", { saver_effort: "medium" }, /cannot think at 'medium'/);
  await refuse("models", { script: "genius" }, /./);
  const uses = async (stage, model) => {
    const before = (await calls()).byModel[model] ?? 0;
    await runStage(alice, video.id, stage);
    assert.ok((await calls()).byModel[model] > before, `${stage} is done by ${model}`);
  };
  await uses("research", "deepseek/deepseek-v4.1-flash-1214");
  await uses("script", "anthropic/claude-sonnet-5.6");
  step("each step has its own model");

  const other = "google/gemini-4-neon";
  const models = await save("models", { smart_model: other });
  assert.equal(field(models, "smart_model").value, other);
  assert.equal(field(models, "best_model").value, field(fresh.models, "best_model").value, "the others stay");
  await uses("script", other);
  await save("models", { smart_model: field(fresh.models, "smart_model").value, script: "best" });
  await uses("script", "anthropic/claude-opus-5.6");
  const levelsOf = async (work) => (await alice.call("GET", `/videos/${video.id}/prices`)).levels.find((one) => one.work === work);
  assert.deepEqual([(await levelsOf("script")).level, (await levelsOf("script")).usual], ["best", "best"]);
  assert.equal((await save("models", { script: "smart" })).updated_by, null, "back to the standard is no choice");
  step("operators pick the model of a level, and the level of each step");

  // Creators choose for their own episode.
  await alice.call("PATCH", `/videos/${video.id}`, { ai_levels: { script: "saver" } });
  assert.deepEqual([(await levelsOf("script")).level, (await levelsOf("script")).usual], ["saver", "smart"]);
  assert.equal((await levelsOf("research")).level, "saver", "the other steps stay as they were");
  await uses("script", "deepseek/deepseek-v4.1-flash-1214");
  await alice.call("PATCH", `/videos/${video.id}`, { ai_levels: { script: "smart" } });
  await uses("script", "anthropic/claude-sonnet-5.6");
  step("creators pick a level for one step of one episode");

  const { detail_json } = (await ops.call("GET", "/admin/audit-logs?page=0")).find((row) => row.target === "models" && row.action === "settings.save");
  assert.deepEqual(detail_json, { smart_model: "anthropic/claude-sonnet-5.6", script: "best" }, "the audit log names only what changed");

  // Email, and who may come in.
  await refuse("signup", { open: "true" }, /needs Resend/);
  await refuse("signup", { open: "maybe" }, /true or false/);
  await refuse("resend", { api_key: madeUp("re_right_"), from: "Motivebox" }, /sender looks like/);
  await refuse("resend", { api_key: madeUp("re_wrong_"), from: "Motivebox <hi@example.com>" }, /does not accept/);
  await refuse("resend", { api_key: madeUp("re_right_"), from: "Motivebox <hi@new.example.com>" }, /not verified/);
  await ops.call("POST", "/admin/test-email", undefined, 400);
  const locked = new Browser(ADMIN, "10.2.0.3");
  const forgot = (email, expected = 202) => locked.call("POST", "/admin/auth/forgot-password", { email }, expected);
  assert.match((await forgot("boss@example.com", 400)).message, /not set up/);
  const byEmail = { ai_access: "byok", send_email: true };
  assert.match((await ops.call("POST", "/admin/invites", { email: "dewi@example.com", ...byEmail }, 400)).message, /not set up/);
  assert.deepEqual(await ops.call("GET", "/admin/invites").then((all) => all.filter((i) => i.email === "dewi@example.com")), [], "nobody is invited by an email that cannot go out");
  await save("resend", { api_key: madeUp("re_sending_"), from: "Motivebox <hi@example.com>" });
  await ops.call("POST", "/admin/test-email", undefined, 204);
  const test = (await services("/_emails")).find((m) => m.to === "boss@example.com" && /test/i.test(m.subject));
  assert.equal(test.from, "Motivebox <hi@example.com>");

  // Invitations by email, or passed on by hand.
  const invitation = async (email) => (await ops.call("GET", "/admin/invites")).find((i) => i.email === email);
  const invited = await ops.call("POST", "/admin/invites", { email: "dewi@example.com", ...byEmail });
  const mail = await until("the invitation", async () => (await services("/_emails")).find((m) => m.to === "dewi@example.com"), 30_000);
  assert.ok(mail.text.includes(invited.url) && mail.html.includes(invited.url), "the email holds the link the operator sees");
  await until("the console to say so", async () => (await invitation("dewi@example.com")).email_status === "sent", 10_000);
  await ops.call("POST", "/admin/invites", { email: "eka@example.com", ai_access: "byok" });
  assert.equal((await invitation("eka@example.com")).email_status, null);
  await services("/_fail_emails/1");
  await ops.call("POST", "/admin/invites", { email: "eka@example.com", ...byEmail });
  await until("the first try to fail", async () => (await invitation("eka@example.com")).email_error, 30_000);
  assert.equal((await invitation("eka@example.com")).email_status, "queued", "it is tried again");
  const waiting = async () => (await ops.call("GET", "/admin/services")).emails_waiting;
  assert.equal(await waiting(), 1);
  await ops.call("DELETE", `/admin/invites/${(await invitation("eka@example.com")).id}`, undefined, 204);
  assert.equal(await waiting(), 0, "a withdrawn invitation is not emailed");
  step("invitations go out by email, and a withdrawn one does not");

  // An operator who forgot the password.
  const resets = async (email) => (await services("/_emails")).filter((m) => m.to === email.toLowerCase() && /new password/.test(m.subject));
  const reset = async (email, count) => {
    await forgot(email);
    const mails = await until("the reset email", async () => { const all = await resets(email); return all.length >= count && all; }, 30_000);
    assert.equal(mails.length, count);
    return mails.map((m) => m.text.match(/\/reset\/([\w-]+)/)[1]);
  };
  const choose = (token, expected) => locked.call("POST", "/admin/auth/setup", { token, password: "a newer operator password" }, expected);
  await ops.call("POST", "/admin/operators", { email: "new@example.com", name: "New", role: "ops" });
  await forgot("nobody@example.com");
  await forgot("new@example.com");
  const [first] = await reset("Boss@example.com", 1);
  const tokens = await reset("boss@example.com", 2);
  assert.deepEqual([(await resets("nobody@example.com")).length, (await resets("new@example.com")).length], [0, 0], "no link for a stranger, or without an authenticator");
  await choose(first, 404);
  const token = tokens.find((one) => one !== first);
  await locked.call("POST", "/admin/auth/setup", { token, password: "short" }, 400);
  assert.equal((await choose(token)).step, "code", "the authenticator stays");
  await choose(token, 404);
  await locked.call("GET", "/admin/overview", undefined, 401);
  await locked.call("POST", "/admin/auth/enroll", undefined, 409);
  await ops.call("GET", "/admin/overview", undefined, 401);
  await locked.call("POST", "/admin/auth/login", { email: "boss@example.com", password: "operator password" }, 401);
  // A code works once, and the first sign-ins may have used the current one.
  sql(ownerDb, "UPDATE platform_admins SET totp_last_step = 0");
  await locked.call("POST", "/admin/auth/verify", { code: totp(bossSecret) });
  ops.cookies = locked.cookies;
  assert.ok((await ops.call("GET", "/admin/audit-logs?page=0")).some((row) => row.action === "admin.password_reset" && row.actor === "boss@example.com"));
  // A setup link ends what was emailed before it, and a disabled operator gets nothing.
  const helpToken = (await reset("help@example.com", 1))[0];
  const { url: again } = await ops.call("POST", "/admin/operators", { email: "help@example.com", name: "Help", role: "ops" });
  const { browser: helpAgain } = await setUpOperator(again, "10.2.0.4");
  await choose(helpToken, 404);
  await helpAgain.call("GET", "/admin/overview");
  const { id: helpId } = (await ops.call("GET", "/admin/operators")).find((o) => o.email === "help@example.com");
  await ops.call("PATCH", `/admin/operators/${helpId}`, { disabled: true }, 204);
  await forgot("help@example.com");
  assert.equal(sql(ownerDb, "SELECT COUNT(*) FROM account_links WHERE kind = 'admin_reset' AND used_at IS NULL"), "0");
  step("a forgotten password is replaced by email, and the authenticator still counts");

  const visitor = new Browser(APP, "10.2.1.2");
  const signUp = (email, expected) => visitor.call("POST", "/auth/signup", { email }, expected);
  assert.equal((await visitor.call("GET", "/auth/session")).open_signup, false);
  await signUp("rani@example.com", 403);
  await save("signup", { open: "true" });
  assert.equal((await visitor.call("GET", "/auth/session")).open_signup, true);
  await signUp("rani@example.com");
  await until("the email with the link", async () => (await services("/_emails")).some((m) => m.to === "rani@example.com"), 30_000);
  assert.match((await ops.call("DELETE", "/admin/settings/resend", undefined, 400)).message, /needs Resend/);
  step("email goes out, and sign-up opens only with it");

  // The other server follows.
  const there = Object.assign(new Browser(APP, "10.2.1.3"), { server: second.url });
  await until("the second server to follow", async () => (await there.call("GET", "/auth/session")).open_signup, 15_000);
  step("a second server follows within seconds");

  // Payments.
  const shop = () => alice.call("GET", "/billing/shop");
  await refuse("midtrans", { server_key: "SB-Mid-server-wrong", live: "false" }, /in test mode/);
  const midtrans = await save("midtrans", { server_key: "SB-Mid-server-mock", live: "false" });
  assert.equal(midtrans.webhook_url, `${APP}/api/v1/webhooks/midtrans`);
  const live = await save("midtrans", { live: "true" });
  assert.deepEqual([field(live, "live").value, field(live, "server_key").ending], ["true", field(midtrans, "server_key").ending], "a key that is left out stays");
  const dodo = { api_key: madeUp("dodo_right_"), webhook_secret: `whsec_${Buffer.from("the signing key of the stand-in").toString("base64")}`, product_id: "pdt_mock", live: "false" };
  await refuse("dodo", { ...dodo, api_key: madeUp("dodo_wrong_") }, /API key in test mode/);
  await refuse("dodo", { ...dodo, product_id: "pdt_other" }, /no such product/);
  await refuse("dodo", { ...dodo, product_id: "pdt_mock_fixed" }, /Pay what you want/);
  await refuse("dodo", { ...dodo, webhook_secret: "" }, /webhook secret is missing/);
  await save("dodo", dodo);
  const state = await ops.call("GET", "/admin/services");
  assert.deepEqual([state.payments, state.payments_sandbox, state.dollars, state.dollars_sandbox], [true, false, true, true]);
  assert.ok(JSON.stringify(await shop()).includes('"usd_open":true'));
  step("both payment services are set up, each in its own mode");

  // Footage.
  await refuse("footage", { pexels_key: "", pixabay_key: "", contact: "" }, /Nothing was entered/);
  await refuse("footage", { pexels_key: madeUp("pexels-wrong-") }, /Pexels does not accept/);
  await save("footage", { pexels_key: madeUp("pexels-right-") });
  assert.equal((await ops.call("GET", "/admin/services")).stock_footage, true);
  step("a stock library is on");

  // Nothing leaks: not in answers, not in the audit log, not in the database.
  const told = JSON.stringify([await all(), await ops.call("GET", "/admin/audit-logs?page=0"), await ops.call("GET", "/admin/services")]);
  const stored = sql(ownerDb, "SELECT string_agg(encode(ciphertext, 'escape'), ' ') || (SELECT string_agg(detail_json::text, ' ') FROM audit_logs) FROM service_settings");
  for (const secret of [KEY, madeUp("re_sending_"), "SB-Mid-server-mock", dodo.api_key, dodo.webhook_secret, madeUp("pexels-right-")]) {
    assert.ok(!told.includes(secret), `the console never shows ${secret}`);
    assert.ok(!stored.includes(secret), `${secret} is encrypted at rest`);
  }
  assert.match(told, /"api_key":"replaced"/);
  assert.equal(sql(ownerDb, "SELECT has_table_privilege('motivebox_tenant', 'service_settings', 'SELECT')"), "f");

  // A row that was moved or damaged is not used, and does not stop the rest.
  sql(ownerDb, "UPDATE service_settings a SET nonce = b.nonce, ciphertext = b.ciphertext, updated_at = clock_timestamp() FROM service_settings b WHERE a.service = 'elevenlabs' OR (a.service = 'midtrans' AND b.service = 'dodo')");
  await until("the damage to be noticed", async () => (await all()).midtrans.unreadable, 15_000);
  const hurt = await all();
  assert.deepEqual([hurt.midtrans.on, hurt.dodo.on, hurt.openrouter.on], [false, true, true]);
  assert.equal((await save("midtrans", { server_key: "SB-Mid-server-mock", live: "false" })).unreadable, false);
  step("secrets stay secret, and a damaged one stops nothing else");

  // Taking it back.
  const gone = await ops.call("DELETE", "/admin/settings/openrouter");
  assert.deepEqual([gone.on, gone.updated_by, field(gone, "api_key").ending], [false, null, null]);
  await alice.call("POST", `/videos/${video.id}/stages/research`, { payload_json: {} }, 400);
  step("a service that was removed is off at once");
  keepNoLogs();
} finally {
  await stopCloud();
}
