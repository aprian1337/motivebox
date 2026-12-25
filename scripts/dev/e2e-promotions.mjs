#!/usr/bin/env node
// Gives gifts and offers to parts of the customers: promo credits next to bought ones, a gifted
// pass, discounts and bonuses at the till, codes, limits, and what is taken back. After every step
// the wallet must equal its ledger, and its promo credits the grants they came from.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-promotions.mjs
import assert from "node:assert/strict";
import { APP, Browser, base, finish, join, keepNoLogs, newEpisode, ownerDb, services, setUpOperator, sql, startCloud, step, stopCloud, until } from "./lib/cloud.mjs";

const db = (query) => sql(ownerDb, query);
const mails = (address) => services("/_emails").then((all) => all.filter((mail) => mail.to === address));
const mailTo = (address, subject) =>
  until(`"${subject}" to ${address}`, async () => (await mails(address)).find((mail) => mail.subject.includes(subject)), 150_000);

let guests = 0;
async function signUp(name) {
  guests += 1;
  const email = `${name.toLowerCase()}@example.com`;
  const browser = new Browser(APP, `10.0.3.${guests}`);
  await browser.call("POST", "/auth/signup", { email }, 202);
  const token = /\/welcome\/([\w-]+)/.exec((await mailTo(email, "Confirm your email")).text)[1];
  const session = await browser.call("POST", `/auth/links/${token}`, { password: "a long password", name, workspace_name: `${name}'s studio` });
  return Object.assign(browser, { email, session, org: session.workspace.id });
}

/** The wallet, checked against its ledger and its grants. */
async function wallet(browser) {
  const { wallet } = await browser.call("GET", "/billing");
  const promo = wallet.promo.reduce((sum, lot) => sum + lot.credits, 0);
  assert.equal(wallet.balance, wallet.bought + promo);
  const sums = db(`SELECT SUM(balance_change), SUM(promo_change), SUM(reserved_change) FROM credit_ledger_entries WHERE organization_id = '${browser.org}'`);
  assert.equal(`${wallet.bought}|${promo}|${wallet.reserved}`, sums, "the wallet equals its ledger");
  assert.equal(db(`SELECT promo FROM credit_wallets WHERE organization_id = '${browser.org}'`), String(promo), "promo credits equal their grants");
  return { ...wallet, promoCredits: promo };
}
const amounts = async (browser) => {
  const { bought, promoCredits, reserved } = await wallet(browser);
  return [bought, promoCredits, reserved];
};

const plan = (reward, more = {}) => ({
  name: "", headline: "A gift for you", message: "", reward, audience: { who: "everyone" }, delivery: "once", code: null,
  starts_at: null, ends_at: null, open_days: 14, max_people: null, quiet_days: 0, holdout_percent: 0, notify: false, ...more,
});
const chosen = (...people) => ({ who: "chosen", workspaces: people.map((person) => person.org) });
const credits = (count, valid_days = 30) => ({ kind: "credits", credits: count, valid_days });
const offers = (browser) => browser.call("GET", "/billing").then((billing) => billing.offers);
const pay = (order) => services(`/_orders/${order.id}/settlement`, { method: "POST" });
const buy = (browser, purchase, method = "qris") => browser.call("POST", "/billing/orders", { purchase, method }, 201);
const creator = { kind: "pack", pack: "creator" };

try {
  const { browser: ops } = await setUpOperator(await startCloud(), "10.0.0.2");
  const launch = async (body) => {
    const { id } = await ops.call("POST", "/admin/promotions", body, 201);
    return ops.call("POST", `/admin/promotions/${id}/change`, { step: "launch" });
  };
  const change = (promotion, step, more = {}) => ops.call("POST", `/admin/promotions/${promotion.id}/change`, { step, ...more });
  const see = (promotion) => ops.call("GET", `/admin/promotions/${promotion.id}`);
  /** The housekeeping hands things out once a minute. */
  const delivered = (promotion) => until(`${promotion.headline} to go out`, async () => db(`SELECT delivered_at FROM promotions WHERE id = '${promotion.id}'`), 150_000);

  const [maya, nia, budi] = [await signUp("Maya"), await signUp("Nia"), await signUp("Budi")];
  const invited = await join(ops, "guest@example.com", "managed", "10.0.3.90");
  db(`UPDATE users SET last_seen_at = NOW() - INTERVAL '200 days' WHERE email = '${budi.email}'`);

  // Planning: who, and what it can cost.
  const segments = await ops.call("GET", "/admin/promotions/segments");
  const gone = segments.find((one) => one.id === "gone_6_months");
  assert.equal(gone.matching, 1);
  const preview = (body) => ops.call("POST", "/admin/promotions/preview", { quiet_days: 0, max_people: null, holdout_percent: 0, reward: null, ...body });
  const planned = await preview({ audience: gone.audience, reward: credits(100) });
  assert.deepEqual([planned.people, planned.by_email, planned.sample[0].email, planned.cost_idr, planned.worth_each_idr, planned.is_cost_measured], [1, 1, budi.email, 7800, 20000, false]);
  assert.equal((await preview({ audience: { who: "everyone" } })).people, 3, "invited workspaces pay nothing, so they get nothing");
  const { margins } = await preview({ audience: { who: "everyone" }, reward: { kind: "discount", percent: 70, items: [], every_purchase: false } });
  assert.ok(margins.length === 9 && margins.some((row) => row.margin_percent < 0), "a deep discount shows a loss");
  for (const wrong of [plan(credits(0)), plan(credits(10), { headline: " " }), plan(credits(10), { audience: { who: "segment", tiers: [], rules: [] } }), plan(credits(10), { ends_at: "2020-01-01T00:00:00Z" }), plan(credits(10), { delivery: "code", code: "?" })])
    await ops.call("POST", "/admin/promotions", wrong, 400);
  step("a plan shows who it reaches and what it costs");

  // Only money people may give things away.
  const link = await ops.call("POST", "/admin/operators", { email: "help@example.com", name: "Help", role: "support" });
  const { browser: support } = await setUpOperator(link.url, "10.0.0.3");
  await support.call("GET", "/admin/promotions");
  await support.call("POST", "/admin/promotions", plan(credits(10)), 403);
  await maya.call("GET", "/admin/promotions", undefined, 401);
  step("support can look, but gives nothing away");

  // Promo credits, by email, to one segment.
  const comeBack = await launch(plan(credits(100), { headline: "We miss you", message: "Your channel waits.", audience: gone.audience, notify: true }));
  await delivered(comeBack);
  const mail = await mailTo(budi.email, "We miss you");
  assert.match(mail.text, /100 credits for you/);
  assert.match(mail.headers["List-Unsubscribe"], /\/api\/v1\/unsubscribe\//);
  assert.deepEqual(await offers(maya), []);
  const [gift] = await offers(budi);
  assert.ok(gift.is_gift);
  assert.deepEqual(await amounts(budi), [75, 0, 0], "a gift counts from the day it is opened");
  await maya.call("POST", `/billing/gifts/${gift.id}/open`, {}, 404);
  const giftsIn = async () => (await budi.call("GET", "/auth/session")).gifts_in;
  assert.deepEqual(await giftsIn(), [budi.org], "the banner finds it from any workspace");
  const opened = await Promise.all([1, 2, 3].map(() => budi.raw("POST", `/api/v1/billing/gifts/${gift.id}/open`)));
  assert.deepEqual(opened.map((resp) => resp.status).sort(), [200, 404, 404]);
  assert.deepEqual(await amounts(budi), [75, 100, 0]);
  assert.equal((await budi.call("GET", "/billing")).trial, true, "a gift is not a payment");
  assert.deepEqual(await giftsIn(), []);
  step("a gift goes to one segment and opens once");

  // Promo credits go first, and come back to where they were.
  const b = await newEpisode(budi, "Budi's channel");
  const research = await budi.call("POST", `/videos/${b.video.id}/stages/research`, { payload_json: {} });
  assert.deepEqual((await amounts(budi))[0], 75);
  await finish(budi, research);
  assert.deepEqual(await amounts(budi), [75, 97, 0]);
  await budi.call("PATCH", `/videos/${b.video.id}`, { topic_brief: "REFUSE THIS" });
  assert.equal((await finish(budi, await budi.call("POST", `/videos/${b.video.id}/stages/script`, { payload_json: {} }))).status, "failed");
  assert.deepEqual(await amounts(budi), [75, 97, 0], "a failed step gives promo credits back");
  await budi.call("PATCH", `/videos/${b.video.id}`, { topic_brief: "Why muscles ache" });
  db(`UPDATE promo_grants SET credits = credits - 94, remaining = 3 WHERE organization_id = '${budi.org}';
      UPDATE credit_wallets SET promo = 3 WHERE organization_id = '${budi.org}';
      INSERT INTO credit_ledger_entries (organization_id, kind, balance_change, balance_after, promo_change, item, idempotency_key) VALUES ('${budi.org}', 'adjustment', 0, 75, -94, 'test', 'test:1')`);
  await finish(budi, await budi.call("POST", `/videos/${b.video.id}/stages/script`, { payload_json: {} }));
  assert.deepEqual(await amounts(budi), [70, 0, 0], "bought credits pay the rest");
  const history = await budi.call("GET", "/billing/history");
  assert.ok(history.some((entry) => entry.kind === "promo" && entry.credits === 100 && entry.note === "We miss you"));
  assert.deepEqual([(await see(comeBack)).opened, (await see(comeBack)).credits_left], [1, 0]);
  step("promo credits are used first and returned to their gift");

  // A discount at the till, for one purchase.
  const sale = await launch(plan({ kind: "discount", percent: 20, items: ["creator_pack"], every_purchase: false }, { headline: "20% off", audience: chosen(maya) }));
  await delivered(sale);
  const shop = await maya.call("GET", "/billing/shop");
  const pack = (all, name) => all.packs.find((one) => one.pack === name);
  assert.deepEqual([pack(shop, "creator").price_idr, pack(shop, "creator").list_idr, pack(shop, "creator").offer.headline], [79200, 99000, "20% off"]);
  assert.equal(pack(shop, "starter").offer, null);
  assert.equal(pack(await nia.call("GET", "/billing/shop"), "creator").price_idr, 99000);
  const first = await buy(maya, creator);
  assert.deepEqual([first.amount_idr, first.list_idr], [79200, 99000]);
  await pay(first);
  assert.deepEqual(await amounts(maya), [595, 0, 0]);
  assert.equal(pack(await maya.call("GET", "/billing/shop"), "creator").price_idr, 99000, "one purchase only");
  assert.equal((await buy(maya, creator)).amount_idr, 99000);
  const sold = await see(sale);
  assert.deepEqual([sold.used, sold.orders, sold.revenue_idr, sold.discount_idr, sold.bought, sold.state], [1, 1, 79200, 19800, 1, sold.state]);
  step("a discount lowers the price once");

  // The best offer counts, a bonus brings promo credits, and a refund takes them along.
  const bonus = await launch(plan({ kind: "pack_bonus", percent: 50, valid_days: 30, items: [], every_purchase: true }, { headline: "Half more", audience: chosen(maya) }));
  const small = await launch(plan({ kind: "discount", percent: 10, items: [], every_purchase: true }, { headline: "10% off", audience: chosen(maya) }));
  await delivered(small);
  await delivered(bonus);
  const both = await maya.call("GET", "/billing/shop");
  assert.deepEqual([pack(both, "creator").offer.headline, pack(both, "creator").promo_credits, both.passes[0].offer.headline], ["Half more", 260, "10% off"]);
  const withBonus = await buy(maya, creator);
  assert.deepEqual([withBonus.amount_idr, withBonus.credits, withBonus.promo_credits], [99000, 520, 260]);
  await change(bonus, "pause");
  assert.equal(pack(await maya.call("GET", "/billing/shop"), "creator").offer.headline, "10% off");
  await Promise.all([pay(withBonus), pay(withBonus)]);
  assert.deepEqual(await amounts(maya), [1115, 260, 0], "an opened payment keeps its promise");
  assert.match((await mailTo(maya.email, "Receipt for Creator Pack")).text, /credits/);
  const card = await buy(maya, { kind: "pass", plan: "editor", term: "month" }, "card");
  assert.equal(card.amount_usd_cents, both.passes[0].month_usd_cents);
  await ops.call("POST", `/admin/payments/${withBonus.id}/resolve`, { note: "sent back", refunded: true });
  assert.deepEqual(await amounts(maya), [595, 0, 0]);
  await change(small, "end");
  assert.equal(pack(await maya.call("GET", "/billing/shop"), "creator").offer, null);
  step("the best offer counts and a refund takes its promo credits");

  // Codes: who may use them, how many, and once per person.
  const code = await launch(plan(credits(40, 10), { headline: "Launch week", delivery: "code", code: "launch-week", max_people: 1 }));
  assert.equal(code.code, "LAUNCH-WEEK");
  await ops.call("POST", "/admin/promotions", plan(credits(10), { delivery: "code", code: "Launch-Week" }), 409);
  await nia.call("POST", "/billing/codes", { code: "nothing" }, 404);
  assert.equal((await nia.call("POST", "/billing/codes", { code: " launch-week " })).headline, "Launch week");
  assert.deepEqual(await amounts(nia), [75, 40, 0]);
  await maya.call("POST", "/billing/codes", { code: "launch-week" }, 409);
  await nia.call("POST", "/billing/codes", { code: "launch-week" }, 409);
  await launch(plan(credits(10), { delivery: "code", code: "ONLYMAYA", audience: chosen(maya) }));
  await nia.call("POST", "/billing/codes", { code: "onlymaya" }, 409);
  await invited.call("POST", "/billing/codes", { code: "onlymaya" }, 409);
  step("a code works for the right people, up to its limit");

  // A gifted pass lifts the trial and gets no second month from the same promotion.
  const pass = await launch(plan({ kind: "pass_days", plan: "pro", days: 30 }, { headline: "A month of Pro", audience: chosen(nia) }));
  await delivered(pass);
  await nia.call("POST", `/billing/gifts/${(await offers(nia))[0].id}/open`);
  const now = await nia.call("GET", "/billing");
  assert.deepEqual([now.pass.plan, now.pass.state, now.trial], ["pro", "active", false]);
  assert.ok(Math.abs(new Date(now.pass.ends_at) - Date.now() - 30 * 86_400_000) < 600_000);
  step("a gifted pass runs from the day it is opened");

  // Everybody except a share, not the ones who had something, at most so many.
  const quiet = await launch(plan(credits(5), { headline: "Quiet", quiet_days: 30 }));
  const all = await launch(plan(credits(5), { headline: "For two", max_people: 2 }));
  const nobody = await launch(plan(credits(5), { headline: "Compared", holdout_percent: 50 }));
  for (const one of [quiet, all, nobody]) await delivered(one);
  assert.equal((await see(quiet)).given, 0);
  assert.equal((await see(all)).given, 2);
  const compared = await see(nobody);
  assert.equal(compared.given + compared.control, 3);
  assert.equal((await ops.call("GET", `/admin/promotions/${nobody.id}/people`)).length, 3);
  step("limits, quiet days and the comparison group hold");

  // What runs out leaves the wallet, and a mistake can be taken back.
  db(`UPDATE promo_grants SET expires_at = NOW() - INTERVAL '1 minute' WHERE organization_id = '${nia.org}'`);
  assert.equal((await nia.call("GET", "/billing")).wallet.balance, 75, "gone the moment it ends");
  await until("the promo credits to leave the ledger", async () => db(`SELECT 1 FROM credit_ledger_entries WHERE organization_id = '${nia.org}' AND kind = 'promo_expiry'`), 90_000);
  assert.deepEqual(await amounts(nia), [75, 0, 0]);
  const mistake = await launch(plan(credits(9000), { headline: "Oops", audience: chosen(maya) }));
  await delivered(mistake);
  await maya.call("POST", `/billing/gifts/${(await offers(maya)).find((one) => one.headline === "Oops").id}/open`);
  assert.deepEqual((await amounts(maya))[1], 9000);
  const ended = await change(mistake, "end", { take_back: true });
  assert.deepEqual([ended.state, ended.credits_left, ended.credits_expired], ["ended", 0, 9000]);
  assert.deepEqual(await amounts(maya), [595, 0, 0]);
  step("promo credits end, and a mistake is taken back");

  // Whoever wants no offers gets no email, but still finds the gift in Studio.
  const stop = /\/unsubscribe\/([\w-]+)/.exec(mail.text)[1];
  assert.equal((await fetch(`${base}/api/v1/unsubscribe/${stop}`, { method: "POST", body: "List-Unsubscribe=One-Click", headers: { "content-type": "application/x-www-form-urlencoded" } })).status, 204);
  assert.equal((await fetch(`${base}/api/v1/unsubscribe/${budi.org}`, { method: "POST" })).status, 404);
  const last = await launch(plan(credits(7), { headline: "Silent gift", audience: chosen(budi, nia), notify: true }));
  await delivered(last);
  await mailTo(nia.email, "Silent gift");
  assert.ok((await offers(budi)).some((one) => one.headline === "Silent gift"));
  assert.ok(!(await mails(budi.email)).some((one) => one.subject.includes("Silent gift")));
  step("no offers by email after a click");

  const audit = await ops.call("GET", "/admin/audit-logs");
  assert.ok(audit.some((row) => row.action === "promotion.launch") && audit.some((row) => row.action === "promotion.end"));
  await ops.call("DELETE", `/admin/promotions/${last.id}`, undefined, 409);
  const draft = await ops.call("POST", "/admin/promotions", plan(credits(1)), 201);
  await ops.call("PUT", `/admin/promotions/${draft.id}`, plan(credits(2)));
  await ops.call("DELETE", `/admin/promotions/${draft.id}`, undefined, 204);
  step("every change is written down, and only drafts change or go away");
  keepNoLogs();
} finally {
  await stopCloud();
}
