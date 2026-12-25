#!/usr/bin/env node
// Follows the money: signs up, spends the free credits, buys more and plans through a stand-in for
// Midtrans, and lets a plan run out. After every step the wallet must equal its ledger.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-commerce.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { APP, Browser, base, calls, finish, keepNoLogs, newEpisode, ownerDb, runStage, services, setUpOperator, sql, startCloud, step, stopCloud, until } from "./lib/cloud.mjs";

// Reminders wait for the housekeeping, which runs once a minute.
const mailTo = async (address, subject) =>
  until(`"${subject}" to ${address}`, async () => (await services("/_emails")).find((m) => m.to === address && m.subject.includes(subject)), 90_000);
const linkIn = (mail) => /\/welcome\/([\w-]+)/.exec(mail.text)[1];
const inTheDatabase = (query) => sql(ownerDb, query);

async function signUp(email, address, name = "Maya", affiliate_code = undefined) {
  const browser = new Browser(APP, address);
  await browser.call("POST", "/auth/signup", { email, affiliate_code }, 202);
  const token = linkIn(await mailTo(email, "Confirm your email"));
  assert.equal((await browser.call("GET", `/auth/links/${token}`)).kind, "signup");
  const session = await browser.call("POST", `/auth/links/${token}`, { password: "a long password", name, workspace_name: `${name}'s studio` });
  return Object.assign(browser, { email, session, org: session.workspace.id });
}

/** The wallet, checked against the sum of everything that ever happened to it. */
async function wallet(browser) {
  const { wallet } = await browser.call("GET", "/billing");
  const sums = inTheDatabase(`SELECT COALESCE(SUM(balance_change + promo_change), 0), COALESCE(SUM(reserved_change), 0) FROM credit_ledger_entries WHERE organization_id = '${browser.org}'`);
  assert.equal(`${wallet.balance}|${wallet.reserved}`, sums, "the wallet equals its ledger");
  return wallet;
}

async function buy(browser, purchase, method = "qris") {
  const order = await browser.call("POST", "/billing/orders", { purchase, method }, 201);
  assert.equal(order.status, "pending");
  return order;
}

const topUp = (amount) => ({ kind: "top_up", amount });
const pay = (order, query = "") => services(`/_orders/${order.id}/settlement${query}`, { method: "POST" });
/** Moves the end of a pass, and waits for the housekeeping that runs every minute. */
const endPass = (org, when) => inTheDatabase(`UPDATE studio_passes SET started_at = NOW() - INTERVAL '40 days', ends_at = NOW() ${when} WHERE organization_id = '${org}'`);

try {
  const firstLink = await startCloud();
  const { browser: ops } = await setUpOperator(firstLink, "10.0.0.2");

  // Free credits for one account of each mailbox.
  const maya = await signUp("maya@example.com", "10.0.2.1");
  assert.equal(maya.session.workspace.ai_access, "credits");
  assert.equal((await wallet(maya)).balance, 60);
  const twin = await signUp("ma.ya.x+two@gmail.com", "10.0.2.2", "Twin");
  assert.equal((await wallet(twin)).balance, 60);
  const again = await signUp("mayax@gmail.com", "10.0.2.3", "Again");
  assert.equal((await wallet(again)).balance, 0, "no free credits twice for the same mailbox");
  await new Browser(APP, "10.0.2.4").call("POST", "/auth/signup", { email: maya.email }, 202);
  await mailTo(maya.email, "already have");
  await new Browser(APP, "10.0.2.4").call("POST", "/auth/forgot-password", { email: "nobody@example.com" }, 202);
  assert.equal(inTheDatabase("SELECT COUNT(*) FROM email_outbox WHERE status = 'sent' AND (html <> '' OR body_text <> '')"), "0", "sent links are not kept");
  step("people sign up by themselves and get free credits once for each mailbox");

  // Prices, holds and returns.
  const m = await newEpisode(maya, "Maya's channel");
  const prices = await maya.call("GET", `/videos/${m.video.id}/prices`);
  assert.deepEqual([prices.research.credits, prices.script.credits, prices.voice, prices.scene_visual.credits], [3, 2, null, 2]);
  assert.deepEqual(prices.scene_clips.map((c) => [c.seconds, c.price.credits]), [[4, 28], [6, 42], [8, 56]]);
  assert.equal(prices.recording_minute.credits, 2);
  // A cheaper AI costs fewer credits, a cleverer one more. Without a plan or bought credits it is the
  // cheapest, whatever was chosen.
  assert.deepEqual(prices.levels.find((one) => one.work === "script").options.map((one) => [one.price.credits, one.is_locked]), [[2, false], [6, true], [8, true], [16, true]]);
  const choose = (level) => maya.call("PATCH", `/videos/${m.video.id}`, { ai_levels: { script: level } });
  await choose("best");
  assert.equal((await maya.call("GET", `/videos/${m.video.id}/prices`)).script.credits, 2);
  await choose("smart");
  const research = await maya.call("POST", `/videos/${m.video.id}/stages/research`, { payload_json: {} });
  assert.equal(research.credits, 3);
  await finish(maya, research);
  assert.deepEqual(await wallet(maya).then((w) => [w.balance, w.reserved]), [57, 0]);
  const refused = await newEpisode(twin, "Refused");
  await twin.call("PATCH", `/videos/${refused.video.id}`, { topic_brief: "REFUSE THIS" });
  const stopped = await finish(twin, await twin.call("POST", `/videos/${refused.video.id}/stages/script`, { payload_json: {} }));
  assert.equal(stopped.status, "failed");
  assert.match(stopped.last_error, /content rules/);
  assert.deepEqual(await wallet(twin).then((w) => [w.balance, w.reserved]), [60, 0], "a failed job costs nothing");
  assert.equal((await twin.call("GET", "/billing/history"))[0].kind, "refund_failure");
  for (const stage of ["script", "voice", "scene_plan"]) await runStage(maya, m.video.id, stage);
  // Research 3, script 2, 247 characters of a studio voice 10, scene plan 3.
  assert.equal((await wallet(maya)).balance, 42);
  const production = await maya.call("GET", `/videos/${m.video.id}/production`);
  const edit = { current_document: production.scene_document, instruction: "Make the first headline shorter" };
  await maya.call("POST", `/videos/${m.video.id}/co-editor/propose`, edit);
  assert.equal((await wallet(maya)).balance, 41);
  const nia = await signUp("nia@example.com", "10.0.2.5");
  const n = await newEpisode(nia, "Nia's channel");
  const ideas = (await nia.call("GET", "/billing")).topic_ideas;
  assert.deepEqual([ideas.level, ideas.options.map((one) => one.price.credits)], ["saver", [8, 24, 32, 64]]);
  assert.equal((await finish(nia, await nia.call("POST", `/projects/${n.project.id}/ideas`, {}))).status, "succeeded");
  assert.deepEqual(await wallet(nia).then((w) => [w.balance, w.reserved]), [52, 0]);
  step("every step costs its price and a refused one gives it back");

  // An export without a plan.
  assert.equal((await maya.call("GET", `/videos/${m.video.id}/prices`)).export.credits, 2);
  const freeExport = await maya.call("POST", `/videos/${m.video.id}/stages/render`, { payload_json: { preset: "1080p_mp4" } });
  assert.equal((await wallet(maya)).reserved, 2);
  assert.equal((await finish(maya, freeExport)).status, "succeeded");
  const [exported] = (await maya.call("GET", `/videos/${m.video.id}/production`)).exports;
  assert.equal(exported.resolution, "720p_watermark");
  writeFileSync("/tmp/motivebox-free.mp4", Buffer.from(await (await fetch(base + exported.url)).arrayBuffer()));
  const size = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", "/tmp/motivebox-free.mp4"], { encoding: "utf8" });
  assert.match(size, /^720,1280\b/);
  assert.equal((await wallet(maya)).balance, 39);
  step("a free export is in 720p with a mark");

  // Two people spend the last credits at the same moment.
  inTheDatabase(`UPDATE credit_wallets SET promo = 3 WHERE organization_id = '${maya.org}'; UPDATE promo_grants SET remaining = 3 WHERE organization_id = '${maya.org}'; INSERT INTO credit_ledger_entries (organization_id, kind, balance_change, balance_after, promo_change, promo_after, item, idempotency_key) VALUES ('${maya.org}', 'promo', 0, 0, -36, 3, 'test', 'test:1')`);
  const race = await Promise.all(Array.from({ length: 6 }, () => maya.raw("POST", `/api/v1/videos/${m.video.id}/stages/script`, { payload_json: {} })));
  assert.deepEqual(race.map((r) => r.status).sort(), [202, 402, 402, 402, 402, 402]);
  await finish(maya, await race.find((r) => r.status === 202).json());
  assert.equal((await wallet(maya)).balance, 1);
  step("credits cannot be spent twice");

  // Buying credits.
  const shop = await maya.call("GET", "/billing/shop");
  assert.ok(shop.idr_open && shop.usd_open);
  assert.deepEqual(shop.passes.map((one) => one.credits_per_month), [0, 700, 1500, 3200]);
  for (const amount of [19_999, 10_000_001]) await maya.call("POST", "/billing/orders", { purchase: topUp(amount), method: "qris" }, 400);
  const order = await buy(maya, topUp(99_000));
  assert.deepEqual([order.amount_idr, order.credits], [99_000, 495]);
  assert.equal((await buy(maya, topUp(99_000))).id, order.id, "asking twice opens one payment");
  assert.match((await maya.raw("GET", order.qr_url)).headers.get("content-type"), /svg/);
  const starter = await buy(maya, topUp(50_000));
  assert.match((await maya.raw("GET", starter.qr_url)).headers.get("content-type"), /png/);
  const forged = { order_id: order.id, status_code: "200", gross_amount: "99000.00", transaction_status: "settlement", transaction_id: "x", signature_key: "0".repeat(128) };
  assert.equal((await fetch(`${base}/api/v1/webhooks/midtrans`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(forged) })).status, 401);
  assert.equal((await wallet(maya)).balance, 1, "a forged notification changes nothing");
  await Promise.all([pay(order), pay(order), pay(order)]);
  assert.equal((await wallet(maya)).balance, 496);
  await services(`/_orders/${order.id}/expire`, { method: "POST" });
  assert.equal((await maya.call("GET", `/billing/orders/${order.id}`)).status, "paid", "late news does not undo a payment");
  await mailTo(maya.email, "Receipt for Credit top-up");
  assert.equal((await maya.call("GET", "/billing")).is_free, false);
  // Paid with the wrong amount.
  await pay(starter, "?amount=1");
  assert.equal((await wallet(maya)).balance, 496);
  assert.match(inTheDatabase(`SELECT review_note FROM payment_orders WHERE id = '${starter.id}'`), /different amount/);
  // The notification never arrives, but the page asks.
  const transfer = await buy(maya, topUp(50_000), "permata");
  assert.match(transfer.va_number, /^\d+$/);
  await pay(transfer, "?silent");
  await until("the page to notice", async () => (await maya.call("GET", `/billing/orders/${transfer.id}`)).status === "paid");
  assert.equal((await wallet(maya)).balance, 746);
  // It expired here first and was paid all the same.
  const late = await buy(maya, topUp(50_000), "bca");
  inTheDatabase(`UPDATE payment_orders SET status = 'expired' WHERE id = '${late.id}'`);
  await pay(late);
  assert.equal((await wallet(maya)).balance, 996);
  // In dollars, by card. A declined card can be tried again, and the tax comes on top.
  const card = await buy(maya, topUp(300), "card");
  assert.deepEqual([card.amount_usd_cents, card.amount_idr, card.status], [300, 55_500, "pending"]);
  assert.notEqual((await buy(maya, topUp(300), "card")).id, card.id, "its page opens once");
  const swipe = (to) => services(`/pay/${card.id}/${to}`, { method: "POST" });
  assert.equal((await swipe("failed")).answered, 200);
  assert.equal((await maya.call("GET", `/billing/orders/${card.id}`)).status, "pending");
  const before = (await wallet(maya)).balance;
  assert.equal((await swipe("succeeded?tax=55")).answered, 200);
  await swipe("succeeded?tax=55");
  assert.equal((await wallet(maya)).balance, before + 252);
  await until("the receipt in dollars", async () => (await services("/_emails")).some((m) => m.to === maya.email && m.html.includes("$3.00")));
  const fake = await fetch(`${base}/api/v1/webhooks/dodo`, { method: "POST", headers: { "webhook-id": "1", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,AAAA" }, body: "{}" });
  assert.equal(fake.status, 401);
  assert.equal((await swipe("refunded")).answered, 200);
  assert.match(inTheDatabase(`SELECT review_note FROM payment_orders WHERE id = '${card.id}'`), /full refund/);
  const short = await buy(maya, topUp(300), "card");
  await services(`/pay/${short.id}/succeeded?amount=100`, { method: "POST" });
  assert.match(inTheDatabase(`SELECT review_note FROM payment_orders WHERE id = '${short.id}'`), /different amount/);
  inTheDatabase(`UPDATE payment_orders SET review_note = NULL WHERE amount_usd_cents IS NOT NULL`);
  step("payments count once, whether news comes twice, late, forged or not at all");

  // A plan.
  const pass = await buy(maya, { kind: "pass", plan: "editor", term: "month" });
  await maya.call("PUT", "/provider-keys/openrouter", { api_key: "sk-or-maya-0123456789abcd" });
  await maya.call("POST", "/projects", { name: "Second", language: "en" }, 402);
  await maya.call("POST", "/members", { email: "tim@example.com", role: "editor" }, 402);
  await pay(pass);
  let billing = await maya.call("GET", "/billing");
  assert.deepEqual([billing.pass.plan, billing.pass.state, billing.limits.projects], ["editor", "active", 3]);
  const second = await maya.call("POST", "/projects", { name: "Second", language: "en" });
  const passPrices = await maya.call("GET", `/videos/${m.video.id}/prices`);
  assert.equal(passPrices.script.credits, 0, "own keys work with a pass");
  assert.deepEqual([passPrices.export.credits, passPrices.export.pass_seconds], [2, 0]);
  assert.deepEqual(await wallet(maya).then((w) => [w.bought, w.balance]), [1247, 1948], "a month of the plan brings its credits");
  assert.equal((await runStage(maya, m.video.id, "script")).billing_mode, "byok");
  assert.ok((await calls()).byKey["sk-or-maya-0123456789abcd"] > 0);
  await maya.call("DELETE", "/provider-keys/openrouter");
  await maya.call("POST", `/videos/${m.video.id}/co-editor/propose`, edit);
  assert.deepEqual(await wallet(maya).then((w) => [w.bought, w.balance]), [1247, 1947], "credits that end first go first");
  step("a plan brings credits every month, projects and own keys");

  // The plan for people with their own accounts: no credits, but export minutes.
  const kiki = await signUp("kiki@example.com", "10.0.2.6", "Kiki");
  await pay(await buy(kiki, { kind: "pass", plan: "own_key", term: "month" }));
  assert.equal((await wallet(kiki)).balance, 0);
  await kiki.call("PUT", "/provider-keys/openrouter", { api_key: "sk-or-maya-0123456789abcd" });
  const k = await newEpisode(kiki, "Kiki's channel");
  for (const stage of ["script", "voice", "scene_plan"]) await runStage(kiki, k.video.id, stage);
  assert.equal((await wallet(kiki)).balance, 0);
  const canceled = await kiki.call("POST", `/videos/${k.video.id}/stages/render`, { payload_json: {} });
  await until("the minutes to be taken", async () => (await kiki.call("GET", "/billing")).allowance.render_seconds_left < 1800);
  await kiki.call("POST", `/jobs/${canceled.id}/cancel`);
  await until("the minutes to come back", async () => (await kiki.call("GET", "/billing")).allowance.render_seconds_left === 1800);
  step("with an own key a plan takes no credits, and has export minutes");

  // Upgrading and seats.
  await pay(await buy(maya, { kind: "pass", plan: "studio", term: "month" }));
  billing = await maya.call("GET", "/billing");
  assert.equal(billing.pass.plan, "studio");
  assert.ok(new Date(billing.pass.ends_at) - Date.now() < 32 * 86_400_000, "a month whose credits were given does not count again");
  assert.equal((await wallet(maya)).balance, 1947 + 3200);
  const { url } = await maya.call("POST", "/members", { email: "tim@example.com", role: "editor" }, 201);
  const tim = new Browser(APP, "10.0.3.1");
  const joined = await tim.call("POST", `/auth/links/${url.split("/welcome/")[1]}`, { password: "a long password", name: "Tim" });
  assert.equal(joined.workspace.id, maya.org);
  assert.equal(joined.role, "editor");
  await tim.call("GET", `/videos/${m.video.id}`);
  await tim.call("POST", "/billing/orders", { purchase: topUp(50_000), method: "qris" }, 403);
  // Someone who has an account already.
  const { url: forTwin } = await maya.call("POST", "/members", { email: twin.email, role: "viewer" }, 201);
  const token = forTwin.split("/welcome/")[1];
  assert.equal((await twin.call("GET", `/auth/links/${token}`)).has_account, true);
  await twin.call("POST", `/auth/links/${token}`, { password: "not the password" }, 401);
  const visiting = await twin.call("POST", `/auth/links/${token}`, { password: "a long password" });
  assert.equal(visiting.workspaces.length, 2);
  assert.equal((await twin.call("POST", "/auth/workspace", { workspace_id: twin.org })).workspace.id, twin.org);
  await twin.call("POST", "/auth/workspace", { workspace_id: again.org }, 404);
  await maya.call("DELETE", `/members/${joined.user.id}`);
  await tim.call("GET", "/projects", undefined, 401);
  step("a team shares a workspace, and leaving ends the session");

  // The end of a plan.
  await maya.call("PUT", "/provider-keys/openrouter", { api_key: "sk-or-maya-0123456789abcd" });
  const pastEnd = async (when, subject) => {
    endPass(maya.org, when);
    return mailTo(maya.email, subject);
  };
  await until("housekeeping", async () => {
    await pastEnd("+ INTERVAL '4 days 12 hours'", "Studio plan ends on");
    return true;
  }, 90_000);
  endPass(maya.org, "- INTERVAL '1 day'");
  billing = await maya.call("GET", "/billing");
  assert.deepEqual([billing.pass.state, billing.pass.own_keys_active, billing.limits.seats], ["grace", true, 5]);
  endPass(maya.org, "- INTERVAL '3 days 1 hour'");
  assert.equal((await maya.call("GET", "/billing")).pass.own_keys_active, false);
  assert.equal((await maya.call("GET", `/videos/${m.video.id}/prices`)).script.credits, 8);
  endPass(maya.org, "- INTERVAL '7 days 1 hour'");
  assert.equal((await maya.call("GET", "/billing")).limits.projects, 1);
  await mailTo(maya.email, "is over, your work is not");
  const projects = await maya.call("GET", "/projects");
  const active = projects.filter((p) => !p.archived_at);
  const archived = projects.filter((p) => p.archived_at);
  assert.deepEqual([active.length, archived.length], [1, 1]);
  assert.equal(active[0].id, m.project.id, "the project worked on last stays open");
  await maya.call("PATCH", `/projects/${second.id}`, { name: "Changed" }, 402);
  await maya.call("GET", `/projects/${second.id}/videos`);
  await maya.call("PUT", `/projects/${second.id}/archive`, { archived: false }, 402);
  await maya.call("PUT", `/projects/${m.project.id}/archive`, { archived: true });
  await maya.call("PUT", `/projects/${second.id}/archive`, { archived: false });
  await maya.call("POST", `/videos/${m.video.id}/stages/script`, { payload_json: {} }, 402);
  await maya.call("POST", "/videos", { project_id: m.project.id, identity_version_id: m.identity.id, title: "x", topic_brief: "x" }, 402);
  assert.equal((await maya.call("GET", `/videos/${m.video.id}/production`)).exports.length, 1, "exports stay available");
  assert.equal((await wallet(maya)).bought, 1247);
  step("a plan ends in steps and nothing is deleted");

  // Credits run out of time.
  await ops.call("POST", `/admin/organizations/${twin.org}/credits`, { request_id: crypto.randomUUID(), credits: 5, reason: "Test" });
  inTheDatabase(`UPDATE credit_wallets SET expires_at = NOW() - INTERVAL '1 minute' WHERE organization_id = '${twin.org}'; UPDATE promo_grants SET expires_at = NOW() - INTERVAL '1 minute' WHERE organization_id = '${twin.org}'`);
  await twin.call("POST", `/videos/${refused.video.id}/stages/script`, { payload_json: {} }, 402);
  await twin.call("POST", `/videos/${refused.video.id}/runs`, {}, 402);
  await until("the credits to expire", async () => (await wallet(twin)).balance === 0, 90_000);
  assert.throws(() => inTheDatabase("DELETE FROM credit_ledger_entries"), /append-only/);
  assert.equal(inTheDatabase("SELECT COUNT(*) FROM credit_wallets w JOIN (SELECT organization_id, SUM(balance_change) b, SUM(reserved_change) r FROM credit_ledger_entries GROUP BY 1) l USING (organization_id) WHERE (balance, reserved) IS DISTINCT FROM (b, r)"), "0");
  step("expired credits leave the wallet, and every wallet equals its ledger");

  // An affiliate earns from the people who came through the link.
  const { link } = await nia.call("GET", "/billing/earnings");
  const code = new URL(link).searchParams.get("ref");
  assert.match(code, /^[0-9a-f]{10}$/);
  assert.equal((await nia.call("GET", "/billing/earnings")).link, link, "the link stays the same");
  const eka = await signUp("eka@example.com", "10.0.4.1", "Eka", code);
  await signUp("ni.a@example.com", "10.0.4.2", "Nobody", "0000000000");
  await signUp("mayax+3@gmail.com", "10.0.4.3", "Third", code);
  const earned = async () => {
    const a = await nia.call("GET", "/billing/earnings");
    return [a.signed_up, a.paying, a.waiting_idr, a.available_idr, a.paid_out_idr];
  };
  assert.deepEqual(await earned(), [1, 0, 0, 0, 0], "a mailbox that had free credits is nobody new");
  const holdOver = () => inTheDatabase("UPDATE affiliate_commissions SET available_at = NOW() - INTERVAL '1 minute'");
  const ekas = await buy(eka, topUp(99_000));
  await Promise.all([pay(ekas), pay(ekas)]);
  assert.deepEqual(await earned(), [1, 1, 19_800, 0, 0], "a fifth, once");
  await nia.call("POST", "/billing/earnings/payouts", { kind: "credits" }, 409);
  holdOver();
  const toBank = { kind: "bank", bank: "BCA", account_number: "123 456-7890", account_name: "Nia" };
  await nia.call("POST", "/billing/earnings/payouts", toBank, 409);
  const taken = await Promise.all([1, 2, 3].map(() => nia.raw("POST", "/api/v1/billing/earnings/payouts", { kind: "credits" })));
  assert.deepEqual(taken.map((r) => r.status).sort(), [201, 409, 409], "earnings are taken once");
  assert.equal((await wallet(nia)).balance, 52 + 132);
  assert.equal((await nia.call("GET", "/billing/history"))[0].kind, "affiliate");
  const channel = await buy(eka, topUp(1_749_000));
  await pay(channel);
  holdOver();
  assert.equal((await nia.call("POST", "/billing/earnings/payouts", { ...toBank, account_number: "12ab" }, 400)).message, "Enter the account number in digits");
  const asked = await nia.call("POST", "/billing/earnings/payouts", toBank, 201);
  assert.deepEqual([asked.available_idr, asked.payouts[0].status], [0, "requested"]);
  assert.equal((await ops.call("GET", "/admin/overview")).totals.payouts_to_send, 1);
  const [open] = await ops.call("GET", "/admin/payouts");
  assert.deepEqual([open.amount_idr, open.account_number, open.status], [349_800, "1234567890", "requested"]);
  await ops.call("POST", `/admin/payouts/${open.id}/settle`, { paid: false, note: "Wrong number" }, 204);
  await mailTo(nia.email, "did not go through");
  assert.equal((await earned())[3], 349_800, "a refused transfer comes back");
  await nia.call("POST", "/billing/earnings/payouts", toBank, 201);
  const [sent] = await ops.call("GET", "/admin/payouts");
  await ops.call("POST", `/admin/payouts/${sent.id}/settle`, { paid: true, note: "TRX 881" }, 204);
  await ops.call("POST", `/admin/payouts/${sent.id}/settle`, { paid: true, note: "TRX 881" }, 409);
  await mailTo(nia.email, "on their way");
  assert.equal((await ops.call("GET", "/admin/payouts")).find((p) => p.id === sent.id).account_number, "7890", "only the last digits stay");
  const regretted = await buy(eka, topUp(50_000));
  await pay(regretted);
  assert.equal((await earned())[2], 10_000);
  await ops.call("POST", `/admin/payments/${regretted.id}/resolve`, { note: "Changed their mind", refunded: true });
  assert.deepEqual(await earned(), [1, 1, 0, 0, 19_800 + 349_800], "a refund takes the share back");
  inTheDatabase(`UPDATE referrals SET created_at = NOW() - INTERVAL '13 months'`);
  await pay(await buy(eka, topUp(50_000)));
  assert.equal((await earned())[2], 0, "nothing after the first year");
  step("an affiliate earns a fifth of what new customers pay, once, and gets it as credits or money");

  // What operators can do about money.
  const requestId = crypto.randomUUID();
  const gift = { request_id: requestId, credits: 30, reason: "Slow export on Friday" };
  await ops.call("POST", `/admin/organizations/${twin.org}/credits`, gift);
  const account = await ops.call("POST", `/admin/organizations/${twin.org}/credits`, gift);
  assert.equal(account.wallet.balance, 30, "pressing twice adjusts once");
  assert.equal(account.entries[0].note, gift.reason);
  await ops.call("POST", `/admin/organizations/${twin.org}/credits`, { ...gift, request_id: crypto.randomUUID(), credits: -31 }, 409);
  // The content check was wrong, says a person.
  const [text] = await ops.call("GET", "/admin/refused-texts");
  assert.deepEqual([text.organization_id, text.stage, text.tries, text.decision], [twin.org, "script", 1, null]);
  assert.match(text.content, /REFUSE THIS/);
  await ops.call("POST", `/admin/refused-texts/${text.id}`, { allow: true }, 204);
  assert.deepEqual(await ops.call("GET", "/admin/refused-texts"), []);
  assert.equal((await ops.call("GET", "/admin/refused-texts?decided=true"))[0].decision, "allowed");
  assert.equal(inTheDatabase("SELECT string_agg(allowed::text, ',') FROM moderation_checks WHERE reason IS NOT NULL"), "true");
  step("an operator let a refused text through");

  // A bot tells what is wrong: a payment that nobody looked at, and a database without a copy.
  await ops.call("PUT", "/admin/telegram", { token: "hello" }, 400);
  await ops.call("PUT", "/admin/telegram", { token: "123456789:abcdefghijklmnopqrstuvwx-bad" }, 400);
  await ops.call("POST", "/admin/telegram/test", undefined, 400);
  const bot = await ops.call("PUT", "/admin/telegram", { token: "123456789:abcdefghijklmnopqrstuvwx-good" });
  assert.deepEqual([bot.username, bot.chat_name], ["motivebox_ops_bot", null]);
  assert.ok(!JSON.stringify(bot).includes("abcdef"));
  await services("/_telegram/start/somebody-else");
  assert.equal((await ops.call("GET", "/admin/telegram")).chat_name, null, "only our own link connects");
  await services(`/_telegram/start/${bot.start_url.split("start=")[1]}`);
  assert.equal((await ops.call("GET", "/admin/telegram")).chat_name, "Rani");
  await ops.call("POST", "/admin/telegram/test", undefined, 204);
  const { problems } = await ops.call("GET", "/admin/overview");
  assert.ok(problems.some((p) => p.page === "/payments/review" && /^1 payment does not match/.test(p.message)), JSON.stringify(problems));
  inTheDatabase("UPDATE operator_alerts SET told_at = NULL");
  const heard = (what) => until(`Telegram says ${what}`, async () => (await services("/_telegram")).filter((m) => m.chat_id === 77 && m.text.includes(what)).at(-1), 90_000);
  await heard("payment does not match");
  await heard("no copy outside this server");
  const told = (await services("/_telegram")).length;
  await mailTo("boss@example.com", "Motivebox needs you");

  const review = await ops.call("GET", "/admin/payments?status=review");
  assert.deepEqual(review.map((p) => p.id), [starter.id]);
  await ops.call("POST", `/admin/payments/${starter.id}/resolve`, { note: "Money returned by the bank", refunded: false });
  assert.deepEqual(await ops.call("GET", "/admin/payments?status=review"), []);
  inTheDatabase("UPDATE operator_alerts SET seen_at = NOW() - INTERVAL '1 hour' WHERE problem = 'payments'");
  await heard("Over: 1 payment");
  assert.equal((await services("/_telegram")).length, told + 1, "a problem is told once");
  step("a bot told an operator what is wrong, and when it was over");
  const refund = await ops.call("POST", `/admin/payments/${order.id}/resolve`, { note: "Bought twice", refunded: true });
  assert.equal(refund.status, "refunded");
  assert.equal((await wallet(maya)).bought, 752, "a refund takes the credits back");
  await ops.call("POST", `/admin/payments/${order.id}/resolve`, { note: "again", refunded: true }, 409);
  const ends_at = new Date(Date.now() + 10 * 86_400_000).toISOString();
  const passed = await ops.call("PUT", `/admin/organizations/${twin.org}/pass`, { plan: "pro", ends_at, reason: "Beta thank you" });
  assert.equal(passed.pass.state, "active");
  assert.equal((await twin.call("GET", "/billing")).limits.projects, 10);
  assert.equal((await wallet(twin)).balance - 30, inTheDatabase(`SELECT credits FROM promo_grants WHERE organization_id = '${twin.org}' AND plan = 'pro'`) * 1);
  await ops.call("PUT", `/admin/organizations/${twin.org}/pass`, { plan: "pro", ends_at: new Date().toISOString(), reason: "Too long" });
  assert.equal((await wallet(twin)).balance, 30, "a plan that is ended takes its credits along");
  // An invitation with a plan in it.
  const invite = { email: "guest@example.com", ai_access: "credits", send_email: true };
  await ops.call("POST", "/admin/invites", { ...invite, ai_access: "managed", plan: { plan: "pro", days: 14 } }, 400);
  await ops.call("POST", "/admin/invites", { ...invite, plan: { plan: "pro", days: 14 } }, 201);
  const invited = await mailTo(invite.email, "You are invited");
  assert.match(invited.text, /Pro plan for 14 days, with 1500 credits a month/);
  const guest = new Browser(APP, "10.0.5.1");
  assert.deepEqual(await guest.call("GET", `/auth/links/${linkIn(invited)}`).then((l) => [l.plan, l.plan_days]), ["pro", 14]);
  const { workspace } = await guest.call("POST", `/auth/links/${linkIn(invited)}`, { password: "a long password", name: "Gita", workspace_name: "Gita's studio" });
  const given = await wallet(Object.assign(guest, { org: workspace.id }));
  assert.ok(given.balance >= 677 && given.balance <= 750, `the credits of 14 days: ${given.balance}`);
  step("an invitation brings a plan, and a plan that an operator ends takes its credits along");
  const money = await ops.call("GET", "/admin/money");
  const month = money.months.at(-1);
  assert.equal(money.months.length, 6);
  assert.equal(month.affiliates_idr, 19_800 + 349_800);
  assert.equal(month.revenue_idr, 99_000 + 1_749_000 + 50_000 + 50_000 + 50_000 + 55_500 + 99_000 + 49_000 + 399_000);
  assert.equal(month.fees_idr, 693 + 12_243 + 350 + 4000 + 4000 + 10_453 + 693 + 343 + 2793);
  assert.deepEqual(money.passes, { monthly_idr: 49_000, paid: 1, started: 2, ended: 1 });
  endPass(maya.org, "+ INTERVAL '5 days'");
  assert.deepEqual((await ops.call("GET", "/admin/money")).passes, { monthly_idr: 448_000, paid: 2, started: 2, ended: 0 });
  assert.equal(money.tiers.reduce((sum, t) => sum + t.revenue_idr, 0), month.revenue_idr);
  assert.ok((await ops.call("GET", "/admin/services")).models.length > 0);
  const actions = (await ops.call("GET", "/admin/audit-logs")).map((row) => row.action);
  for (const action of ["credits.adjust", "payment.resolve", "pass.set", "payout.settle"]) assert.ok(actions.includes(action), action);
  step("operators adjust, refund and give plans, and all of it is written down");
  keepNoLogs();
} finally {
  await stopCloud();
}
