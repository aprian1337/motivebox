#!/usr/bin/env node
// Runs cloud mode on this computer with stand-ins for the AI provider and R2, then checks that
// workspaces cannot reach each other and that the operations console guards its doors.
//
//   cargo build --manifest-path backend/Cargo.toml && pnpm --filter @motivebox/renderer build
//   PG_ADMIN_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/dev/e2e-cloud.mjs
//
// It makes and drops a database and a database user of its own.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { services, ADMIN, APP, Browser, base, calls, db, finish, join, keepNoLogs, newEpisode, objects, ownerDb, root, runStage, setUpOperator, sql, startCloud, step, stopCloud, until } from "./lib/cloud.mjs";

try {
  const firstLink = await startCloud();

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
  const open = (route) => route === "/health" || /^\/api\/v1\/((admin\/)?auth|review|unsubscribe)\//.test(route);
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
  const a = await newEpisode(alice, "Alice's channel", { aspect_ratio: "16:9" });
  const failed = await finish(alice, await alice.call("POST", `/videos/${a.video.id}/stages/research`, { payload_json: {} }));
  assert.equal(failed.status, "failed");
  assert.match(failed.last_error, /no key is set up/);
  assert.equal((await calls()).byKey, undefined, "Motivebox's own key never steps in");
  await alice.call("PUT", "/provider-keys/openrouter", { api_key: "sk-or-wrong-0123456789" }, 400);
  // "Connect with OpenRouter": the code only works with the secret of the tab that asked for it.
  const verifier = "a-secret-that-stays-in-the-tab-of-alice-1234";
  const code = `code-${createHash("sha256").update(verifier).digest("base64url")}`;
  await alice.call("POST", "/provider-keys/openrouter/test", undefined, 404);
  await alice.call("POST", "/provider-keys/openrouter/connect", { code, code_verifier: "somebody else's" }, 400);
  const connected = await alice.call("POST", "/provider-keys/openrouter/connect", { code, code_verifier: verifier });
  assert.deepEqual([connected.status, connected.last_four], ["active", "6789"]);
  assert.deepEqual(await alice.call("POST", "/provider-keys/openrouter/test"), { limit_usd: 5, left_usd: 4.25 });
  await budi.call("POST", "/provider-keys/openrouter/test", undefined, 404);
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
  // The content check and the research itself.
  assert.equal((await calls()).byKey["managed-key"], 2);
  await rendering;
  step("a managed workspace worked while Alice's export rendered");

  // The export goes to Alice's own YouTube channel.
  const channelOf = `/projects/${a.project.id}/youtube`;
  assert.deepEqual(await alice.call("GET", channelOf), { available: true, channel: null });
  const [made] = (await alice.call("GET", `/videos/${a.video.id}/production`)).exports;
  const details = { asset_id: made.asset_id, title: "Why legs ache", description: "Sources below.", tags: ["fitness"], privacy: "unlisted", publish_at: null, made_for_kids: false, synthetic_media: true };
  await alice.call("POST", `/videos/${a.video.id}/youtube`, details, 400);
  const consent = async (answer) => {
    const { url } = await alice.call("POST", `${channelOf}/connect`, { video_id: a.video.id });
    const page = await (await fetch(url)).text();
    const back = new RegExp(`id="${answer}" href="([^"]+)"`).exec(page)[1].replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
    assert.ok(back.startsWith(`${APP}/api/v1/youtube/callback?`), back);
    return back.slice(APP.length);
  };
  const arrive = (browser, route) => browser.raw("GET", route);
  assert.match((await arrive(alice, await consent("cancel"))).headers.get("location"), /youtube=declined$/);
  const allowed = await consent("allow");
  assert.equal((await arrive(citra, allowed)).status, 400, "a link made for Alice does not connect her channel for Citra");
  assert.equal((await arrive(alice, allowed)).headers.get("location"), `${APP}/studio?video=${a.video.id}&youtube=connected`);
  assert.equal((await arrive(alice, allowed)).status, 400, "the link works once");
  assert.equal((await alice.call("GET", channelOf)).channel.title, "Motion Lab");
  assert.ok(!execFileSync("pg_dump", [ownerDb, "--data-only"], { encoding: "utf8", maxBuffer: 1 << 28 }).includes(Buffer.from("refresh-").toString("hex")), "the token is encrypted at rest");
  await alice.call("POST", `/videos/${a.video.id}/youtube`, { ...details, title: "<b>" }, 400);
  const { scene_document: planned } = await alice.call("GET", `/videos/${a.video.id}/production`);
  const drawnFrom = { scene_id: planned.scenes[1].scene_id, at_ms: 900, text: "Not lactic acid", accent_words: "Not", layout: "left" };
  const picture = await finish(alice, await alice.call("POST", `/videos/${a.video.id}/stages/thumbnail`, { payload_json: { design: drawnFrom } }));
  assert.equal(picture.status, "succeeded", picture.last_error);
  const { url: fromConnections } = await alice.call("POST", `${channelOf}/connect`, {});
  const declined = /id="cancel" href="([^"]+)"/.exec(await (await fetch(fromConnections)).text())[1].replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c));
  assert.equal((await arrive(alice, declined.slice(APP.length))).headers.get("location"), `${APP}/studio?page=connections&youtube=declined`);
  await services("/_youtube/drop/1");
  const sending = await alice.call("POST", `/videos/${a.video.id}/youtube`, { ...details, thumbnail: true });
  await alice.call("POST", `/videos/${a.video.id}/youtube`, details, 409);
  const sent = await finish(alice, sending);
  assert.equal(sent.status, "succeeded", sent.last_error);
  assert.equal(sent.attempt, 2, "the broken upload was picked up again");
  const onYoutube = await services("/_youtube");
  assert.equal(onYoutube.length, 1, "in the same session");
  assert.equal(onYoutube[0].sha256, sql(ownerDb, `SELECT sha256 FROM assets WHERE id = '${made.asset_id}'`), "every byte arrived");
  assert.equal(onYoutube[0].thumbnail.type, "image/jpeg");
  assert.equal(onYoutube[0].thumbnail.sha256, sql(ownerDb, `SELECT sha256 FROM assets WHERE kind = 'thumbnail' AND organization_id = '${alice.org}'`), "the thumbnail went along");
  assert.deepEqual(onYoutube[0].status, { privacyStatus: "unlisted", selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
  const state = await alice.call("GET", `/videos/${a.video.id}/production`);
  assert.equal(state.youtube.watch_url, `https://youtu.be/${onYoutube[0].id}`);
  assert.equal(state.video.published_at, null, "only a public video counts as published");
  await finish(alice, await alice.call("POST", `/videos/${a.video.id}/youtube`, { ...details, privacy: "public" }));
  assert.ok((await alice.call("GET", `/videos/${a.video.id}`)).published_at);
  assert.equal((await alice.call("GET", `/videos/${a.video.id}/production`)).youtube.channel_title, "Motion Lab");
  // The housekeeping runs every minute.
  const aged = (days, more = "") => sql(ownerDb, `UPDATE youtube_channels SET checked_at = NOW() - INTERVAL '${days} days', tried_at = NOW() - INTERVAL '2 days'${more} WHERE project_id = '${a.project.id}'`);
  aged(8, ", title = 'Old name'");
  await until("the channel's name to be asked again", async () => (await alice.call("GET", channelOf)).channel.title === "Motion Lab", 90_000);
  await services("/_youtube/revoke");
  const late = await finish(alice, await alice.call("POST", `/videos/${a.video.id}/youtube`, details));
  assert.match(late.last_error, /connect the channel again/);
  assert.equal((await alice.call("GET", channelOf)).channel.needs_reconnect, true);
  aged(30);
  await until("the old channel to be forgotten", async () => (await alice.call("GET", channelOf)).channel === null, 90_000);
  assert.equal((await alice.call("GET", `/videos/${a.video.id}/production`)).youtube.channel_title, null, "its name is gone from the upload too");
  step("an export reached YouTube in one piece after a broken connection, and a withdrawn permission is noticed");

  // A client without an account watches the episode and says something about it.
  const reviewOf = `/videos/${a.video.id}/review`;
  const { link: shared } = await alice.call("PUT", `${reviewOf}/link`);
  assert.equal((await alice.call("PUT", `${reviewOf}/link`)).link.url, shared.url, "an episode has one link");
  const token = shared.url.split("/review/")[1];
  const client = new Browser(APP, "10.0.4.1");
  const seen = await client.call("GET", `/review/${token}`);
  assert.equal(seen.workspace_name, alice.session.workspace.name);
  assert.ok(seen.scene_document.scenes.length > 0 && seen.scene_document.scenes.every((s) => s.visual_prompt === ""), "prompts stay in the workspace");
  assert.doesNotMatch(JSON.stringify(seen), /research|topic_brief/);
  assert.equal((await fetch(base + Object.values(seen.asset_urls)[0])).status, 200);
  const say = (body, expected = 201) => client.call("POST", `/review/${token}/notes`, { author: "Dewi", kind: "note", body, at_ms: 4200, scene_revision: seen.scene_revision }, expected);
  await say(" ", 400);
  await say("The logo is missing here");
  await say("And the music is loud");
  assert.equal((await client.raw("POST", `/api/v1/review/${token}/notes`, {}, { origin: "https://evil.example" })).status, 403);
  const { notes } = await alice.call("GET", reviewOf);
  assert.deepEqual(notes.map((n) => [n.author, n.from_team, n.at_ms, n.outdated]), [["Dewi", false, 4200, false], ["Dewi", false, 4200, false]]);
  await alice.call("PUT", `${reviewOf}/notes/${notes[0].id}`, { resolved: true });
  await alice.call("POST", `${reviewOf}/notes`, { body: "Softer now", at_ms: null });
  const scenes = await alice.call("GET", `/videos/${a.video.id}/production`);
  await alice.call("PUT", `/videos/${a.video.id}/scene-document`, { base_revision: scenes.scene_revision, scene_document: scenes.scene_document });
  await client.call("POST", `/review/${token}/notes`, { author: "Dewi", kind: "approved", body: "", at_ms: null, scene_revision: 9999 }, 201);
  const now = (await client.call("GET", `/review/${token}`)).notes;
  assert.deepEqual(now.map((n) => [n.kind, n.from_team, n.outdated, Boolean(n.resolved_at)]), [["note", false, true, true], ["note", false, true, false], ["note", true, true, false], ["approved", false, false, false]]);
  await until("the news by email", async () => (await services("/_emails")).some((m) => m.to === alice.email && /Dewi approved/.test(m.subject)));
  assert.equal((await services("/_emails")).filter((m) => m.to === alice.email && /New notes/.test(m.subject)).length, 1, "many notes, one email");
  await client.call("GET", `/review/${token.slice(0, -1)}${token.endsWith("0") ? 1 : 0}`, undefined, 404);
  await budi.call("GET", reviewOf, undefined, 404);
  await alice.call("DELETE", `${reviewOf}/link`);
  await client.call("GET", `/review/${token}`, undefined, 404);
  await say("Hello?", 404);
  assert.notEqual((await alice.call("PUT", `${reviewOf}/link`)).link.url, shared.url, "a closed address never opens again");
  step("a client without an account watched, left notes and approved, until the link was closed");

  // Topic ideas are on Alice's key too, and stay hers.
  assert.equal((await finish(alice, await alice.call("POST", `/projects/${a.project.id}/ideas`, {}))).status, "succeeded");
  const { ideas } = await alice.call("GET", `/projects/${a.project.id}/ideas`);
  assert.ok(ideas.length > 0);

  // Alice's own clip, large enough to reach R2 in several parts. Only the playable copy stays.
  const heavy = path.join(mkdtempSync(path.join(tmpdir(), "motivebox-cloud-clip-")), "heavy.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "nullsrc=s=640x360:r=25:d=2,geq=random(1)*255:128:128", "-c:v", "libx264", "-preset", "ultrafast", "-qp", "4", heavy]);
  const movie = readFileSync(heavy);
  rmSync(path.dirname(heavy), { recursive: true });
  assert.ok(movie.length > 11 * 1024 * 1024, `${movie.length} bytes do not need parts`);
  const added = await alice.upload(`/api/v1/videos/${a.video.id}/media?name=heavy.mp4`, movie);
  assert.equal(added.status, 201);
  assert.equal((await finish(alice, (await added.json()).job)).status, "succeeded");
  const [heavyClip] = await alice.call("GET", `/projects/${a.project.id}/media`);
  assert.deepEqual([heavyClip.name, heavyClip.duration_ms], ["heavy.mp4", 2000]);
  assert.deepEqual((await objects()).filter((key) => key.includes(heavyClip.id)), [`${alice.org}/clips/${heavyClip.id}.mp4`]);
  step("an own clip went to storage in parts and came back playable");

  // A logo for the project, which the identity then puts on episodes.
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const logos = `/api/v1/projects/${a.project.id}/logos`;
  assert.equal((await alice.upload(logos, Buffer.from("<svg/>"))).status, 400);
  const logoSent = await alice.upload(logos, pixel);
  assert.equal(logoSent.status, 201);
  const logo = { asset_id: (await logoSent.json()).id, corner: "top_left", size_pct: 12, opacity_pct: 80 };
  const branded = (story) => ({
    style_bible_json: a.identity.style_bible_json,
    voice_bible_json: a.identity.voice_bible_json,
    storytelling_bible_json: { ...a.identity.storytelling_bible_json, episode_defaults: story },
  });
  await alice.call("POST", `/projects/${a.project.id}/identity`, branded({ logo: { ...logo, asset_id: a.video.id } }), 400);
  const withLogo = await alice.call("POST", `/projects/${a.project.id}/identity`, branded({ logo, footage_look: "film" }), 201);
  await alice.call("PUT", `/videos/${a.video.id}/identity`, { identity_version_id: withLogo.id });
  const { scene_document: marked, asset_urls } = await alice.call("GET", `/videos/${a.video.id}/production`);
  assert.deepEqual([marked.logo, marked.footage_look], [logo, "film"]);
  assert.ok(asset_urls[logo.asset_id]);
  assert.equal((await alice.call("GET", `/projects/${a.project.id}/media`)).length, 1, "a logo is no footage");
  step("a logo went from the project's identity onto its episode");

  // Every route with somebody else's ids.
  const b = await newEpisode(budi, "Budi's channel");
  const production = await alice.call("GET", `/videos/${a.video.id}/production`);
  const theirs = {
    project_id: a.project.id,
    video_id: a.video.id,
    job_id: production.jobs[0].id,
    character_id: a.character.id,
    organization_id: alice.org,
    user_id: alice.session.user.id,
    note_id: now[0].id,
    idea_id: ideas[0].id,
    asset_id: heavyClip.id,
    key_id: (await alice.call("POST", "/api-keys", { name: "Hers" }, 201)).id,
    endpoint_id: (await alice.call("POST", "/webhook-endpoints", { url: "https://example.com/hers" }, 201)).endpoint.id,
    order_id: "01900000-0000-7000-8000-00000000000a",
    gift_id: "01900000-0000-7000-8000-00000000000b",
  };
  sql(ownerDb, `WITH p AS (INSERT INTO promotions (id, name, headline, reward, audience, delivery, starts_at, open_days, status, created_by) VALUES (gen_random_uuid(), 'Hers', 'Hers', '{"kind":"credits","credits":10,"valid_days":30}', '{"who":"everyone"}', 'once', NOW(), 14, 'ended', 'test') RETURNING id) INSERT INTO promotion_gifts (id, promotion_id, organization_id, mailbox_hash, status, ends_at) SELECT '${theirs.gift_id}', p.id, '${alice.org}', 'x', 'waiting', NOW() + INTERVAL '1 day' FROM p`);
  sql(ownerDb, `INSERT INTO payment_orders (id, organization_id, kind, item, amount_idr, method, qr_string, expires_at) VALUES ('${theirs.order_id}', '${alice.org}', 'pack', 'starter', 50000, 'qris', 'x', NOW() + INTERVAL '1 hour')`);
  await alice.call("GET", `/billing/orders/${theirs.order_id}`);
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
    "POST /api/v1/videos/{video_id}/youtube": details,
    "PUT /api/v1/videos/{video_id}/publishing": { intro: "taken", tags: [] },
    "PUT /api/v1/videos/{video_id}/findings": { key: "x", accepted: true },
    "POST /api/v1/videos/{video_id}/shorts": { first_scene_id: "sc_01", last_scene_id: "sc_03", title: "taken", hook: "" },
    "POST /api/v1/videos/{video_id}/translations": { language: "es" },
    "POST /api/v1/videos/{video_id}/review/notes": { body: "hello" },
    "PUT /api/v1/videos/{video_id}/review/notes/{note_id}": { resolved: true },
    "POST /api/v1/projects/{project_id}/prompt-videos": { prompt: "taken" },
    "PUT /api/v1/projects/{project_id}/ideas/{idea_id}": { status: "dismissed" },
    "PATCH /api/v1/members/{user_id}": { role: "viewer" },
    "PUT /api/v1/projects/{project_id}/archive": { archived: true },
    "PUT /api/v1/videos/{video_id}/identity": { identity_version_id: b.identity.id },
    "PUT /api/v1/videos/{video_id}/script": { script_text: "taken" },
    "PUT /api/v1/videos/{video_id}/cast": { narrator: { voice: "m1" }, characters: [] },
    "PUT /api/v1/videos/{video_id}/scene-document": { base_revision: production.scene_revision, scene_document: production.scene_document },
  };
  let tried = 0;
  for (const [method, route] of routes.filter(([, r]) => !open(r) && !r.includes("/admin/") && /\{(?!provider|experiment)/.test(r))) {
    const target = `/api/v1${fill(route, theirs)}${route.endsWith("/footage") ? "?q=waves" : route.endsWith("/media") ? "?name=x" : ""}`;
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
  assert.equal(sql(ownerDb, `SELECT status FROM promotion_gifts WHERE id = '${theirs.gift_id}'`), "waiting", "her gift is still closed");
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
    if (["sessions", "organization_members", "audit_logs", "account_links", "trial_claims", "email_outbox", "referrals", "refused_texts", "promotion_gifts", "promo_uses"].includes(table)) {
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
  refused(budi.org, `INSERT INTO credit_wallets (organization_id, balance) VALUES ('${budi.org}', 1000)`);
  refused(budi.org, `INSERT INTO studio_passes VALUES ('${budi.org}', 'studio', NOW(), NOW() + INTERVAL '1 year')`);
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
  await citra.call("POST", "/provider-keys/openrouter/connect", { code, code_verifier: verifier }, 403);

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
  const day = 86_400_000;
  const log = await ops.raw("GET", `/api/v1/admin/audit-logs/export?from=${new Date(Date.now() - day).toISOString()}&to=${new Date(Date.now() + day).toISOString()}`);
  const lines = (await log.text()).trim().split("\n");
  assert.equal(lines[0], "when,who,what,workspace,target,details");
  assert.equal(lines.length - 1, Number(sql(ownerDb, "SELECT COUNT(*) FROM audit_logs")));
  await support.call("GET", "/admin/telegram", undefined, 403);
  assert.equal((await support.raw("GET", "/api/v1/admin/audit-logs/export?from=2026-01-01T00:00:00Z&to=2027-01-01T00:00:00Z")).status, 403);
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

  // An account is for one person.
  const devices = [];
  for (let i = 0; i < 6; i += 1) {
    devices.push(new Browser(APP, `10.0.9.${i}`));
    await devices[i].call("POST", "/auth/login", { email: citra.email, password: "a long password" });
  }
  await devices[5].call("GET", "/projects");
  await devices[1].call("GET", "/projects");
  await devices[0].call("GET", "/projects", undefined, 401);
  step("the sixth device signs out the one that was quiet the longest");
  keepNoLogs();
} finally {
  await stopCloud();
}
