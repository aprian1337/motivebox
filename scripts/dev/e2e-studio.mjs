#!/usr/bin/env node
// Checks the everyday Studio work around an episode: identity, cast, voice, publishing, deleting.
// Runs against `pnpm dev:mock`. The video itself is covered by e2e.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const base = process.env.MOTIVEBOX_URL ?? "http://127.0.0.1:8080";

async function send(method, path, body) {
  return fetch(base + path, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function call(method, path, body, expected) {
  const resp = await send(method, path, body);
  const text = await resp.text();
  if (expected ? resp.status !== expected : !resp.ok) {
    throw new Error(`${method} ${path}: HTTP ${resp.status} ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

const step = (text) => console.log(`ok  ${text}`);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function finish(job) {
  while (["queued", "running"].includes(job.status)) {
    await wait(300);
    job = await call("GET", `/api/v1/jobs/${job.id}`);
  }
  assert.equal(job.status, "succeeded", `${job.stage}: ${job.last_error}`);
}

const project = await call("POST", "/api/v1/projects", { name: "Studio check", language: "en" });
const other = await call("POST", "/api/v1/projects", { name: "Another channel", language: "en" });
const at = `/api/v1/projects/${project.id}`;

assert.equal((await call("PATCH", at, { name: " Renamed " })).name, "Renamed");
await call("PATCH", at, { name: " " }, 400);

const v1 = await call("GET", `${at}/identity/latest`);
const v2 = await call("POST", `${at}/identity`, {
  ...v1,
  style_bible_json: { ...v1.style_bible_json, brand_accent: "#FF6DA6" },
  content_rules_json: { avoid: "miracle cures", sign_off: "See you tomorrow." },
  locks_json: { enforce_palette: true },
}, 201);
await call("POST", `${at}/identity`, { ...v1, style_bible_json: {} }, 400);
assert.deepEqual((await call("GET", `${at}/identity`)).map((v) => v.version_num), [2, 1]);
step("project renamed, identity versions listed, an incomplete look refused");

const heard = await send("POST", `${at}/voice-preview`, { text: "This is how I sound." });
assert.equal(heard.headers.get("content-type"), "audio/mpeg");
assert.ok((await heard.arrayBuffer()).byteLength > 1000);
await call("POST", `${at}/voice-preview`, { text: "x".repeat(201) }, 400);
step("voice preview speaks");

const ideas = `${at}/ideas`;
assert.deepEqual(await call("GET", ideas), { ideas: [], search: null });
assert.equal((await call("PATCH", at, { about: " Everyday questions about the body " })).about, "Everyday questions about the body");
await call("PATCH", at, { about: "x".repeat(401) }, 400);
await call("POST", ideas, { wish: "x".repeat(301) }, 400);
const looking = await call("POST", ideas, { wish: "something to feel at home" }, 202);
await call("POST", ideas, {}, 409);
await finish(looking);
let board = await call("GET", ideas);
assert.deepEqual(board.search.looks.map((l) => l.kind), ["asked", "new", "covered"]);
assert.deepEqual([board.search.status, board.search.looked, board.search.sources], ["succeeded", 3, 9]);
assert.equal(board.ideas.length, 5);
const potentials = board.ideas.map((i) => i.idea.potential);
assert.deepEqual(potentials, [...potentials].sort((a, b) => b - a), "the best idea comes first");
const best = board.ideas.find((i) => i.idea.title === "Why your legs fall asleep");
assert.equal(best.idea.potential, 71, "22 + 9 + 11.25 + 15 + 2.5 + 11.25");
assert.equal(best.idea.facts.length, 3, "a fact without a source is left out");
assert.equal(best.idea.length_sec, 60);
const hunch = board.ideas.find((i) => i.idea.support === "none");
assert.equal(hunch.idea.factors.find((f) => f.kind === "room").rating, 2);
await call("PUT", `${ideas}/${hunch.id}`, { status: "dismissed" });
await call("PUT", `/api/v1/projects/${other.id}/ideas/${hunch.id}`, { status: "kept" }, 404);
const fromIdea = await call("POST", `${ideas}/${best.id}/episode`, undefined, 201);
await call("POST", `${ideas}/${best.id}/episode`, undefined, 409);
assert.deepEqual([fromIdea.title, fromIdea.current_stage, fromIdea.target_duration_sec], [best.idea.title, "research_ready", 60]);
const started = await call("GET", `/api/v1/videos/${fromIdea.id}/production`);
assert.equal(started.research.sources.length, 3);
await finish(await call("POST", `/api/v1/videos/${fromIdea.id}/stages/script`, {}));
await finish(await call("POST", ideas, {}, 202)).catch((err) => assert.match(err.message, /nothing new came up/));
board = await call("GET", ideas);
assert.equal(board.ideas.length, 5, "known topics do not come back");
assert.equal(board.ideas.find((i) => i.id === best.id).video_id, fromIdea.id);
await call("DELETE", `/api/v1/videos/${fromIdea.id}`);
assert.equal((await call("GET", ideas)).ideas.find((i) => i.id === best.id).video_id, null);
step("topics found from three searches, weighed, dismissed, and one made into an episode with its sources");

const sari = await call("POST", `${at}/characters`, { name: "Sari", role: "supporting", traits_json: { description: "Yellow raincoat, short curly hair" } }, 201);
const cast = async () => call("GET", `${at}/characters`);
const drawing = await call("POST", `${at}/characters/${sari.id}/drawings`, undefined, 202);
await call("POST", `${at}/characters/${sari.id}/drawings`, undefined, 409);
assert.ok((await cast()).find((c) => c.id === sari.id).drawing, "a running drawing is visible after a reload");
await finish(drawing);
let drawn = (await cast()).find((c) => c.id === sari.id);
assert.equal(Object.keys(drawn.draft_sprite_urls).length, 4);
assert.equal(Object.keys(drawn.sprite_urls).length, 0, "nothing is used before it is kept");
drawn = await call("PUT", `${at}/characters/${sari.id}/drawings`, { keep: ["neutral", "curious"] });
assert.deepEqual(Object.keys(drawn.sprite_urls).sort(), ["curious", "neutral"]);
assert.deepEqual(drawn.draft_sprite_urls, {});
await call("PATCH", `${at}/characters/${sari.id}`, { role: "host", name: "Sari Dewi" });
assert.deepEqual((await cast()).map((c) => [c.name, c.role]), [["Sari Dewi", "host"], ["Raka", "supporting"]]);
step("character drawn, two drawings kept, promoted to host");

const video = await call("POST", "/api/v1/videos", {
  project_id: project.id, identity_version_id: v1.id, title: "Check", topic_brief: "Why do muscles ache?", target_duration_sec: 30,
}, 201);
const on = `/api/v1/videos/${video.id}`;
for (const stage of ["script", "voice", "scene_plan"]) await finish(await call("POST", `${on}/stages/${stage}`, {}));
await call("PUT", `${on}/identity`, { identity_version_id: v2.id });
let made = await call("GET", `${on}/production`);
assert.equal(made.scene_document.style_tokens.brand_accent, "#FF6DA6");
assert.equal(made.scene_document.identity_version_id, v2.id);
await call("PUT", `${on}/identity`, { identity_version_id: (await call("GET", `/api/v1/projects/${other.id}/identity/latest`)).id }, 404);
step("episode moved to a newer identity, another project's identity refused");

const { direction } = made.scene_document;
assert.ok(direction, "a plan says how it was directed");
assert.equal(made.script_direction, direction, "the scenes follow the way the script was written");
const next = await call("POST", "/api/v1/videos", {
  project_id: project.id, identity_version_id: v2.id, title: "Next", topic_brief: "Why do muscles ache?", target_duration_sec: 30,
}, 201);
const onNext = `/api/v1/videos/${next.id}`;
for (const stage of ["script", "voice", "scene_plan"]) await finish(await call("POST", `${onNext}/stages/${stage}`, {}));
const chosenFor = (await call("GET", `${onNext}/production`)).scene_document;
assert.notEqual(chosenFor.direction, direction, "the next episode is directed another way");
const unknown = await fetch(base + onNext, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ direction: "vlog" }) });
assert.equal(unknown.status, 422);
assert.equal((await call("PATCH", onNext, { direction: "quick_cuts" })).direction, "quick_cuts");
assert.equal((await call("PATCH", onNext, { title: "Fast" })).direction, "quick_cuts", "other changes leave it alone");
await finish(await call("POST", `${onNext}/stages/scene_plan`, {}));
const fast = (await call("GET", `${onNext}/production`)).scene_document;
assert.equal(fast.direction, "quick_cuts");
assert.ok(new Set(fast.scenes.map((s) => s.transition_out)).size > 1, "the plan keeps the changes of scene that the AI chose");
assert.deepEqual([fast.captions.style, fast.captions.max_words_per_chunk], ["kinetic_pop", 2]);
assert.equal((await call("PATCH", onNext, { direction: null })).direction, null);
await call("DELETE", onNext);
step("directed one way by itself, another way for the next episode, and in quick cuts on request");

const [first] = made.scene_document.scenes;
const film = (prompt, expected) => call("POST", `${on}/stages/scene_clip`, { payload_json: { scene_id: first.scene_id, prompt, seconds: 1 } }, expected);
await film("  ", 400);
await call("POST", `${on}/stages/scene_clip`, { payload_json: { scene_id: "nope", prompt: "A river" } }, 400);
let refused = await film("FAIL THIS");
await wait(2500);
assert.ok(["queued", "running"].includes((await call("POST", `/api/v1/jobs/${refused.id}/cancel`)).status), "an ordered clip cannot be canceled");
const filming = await film("Slow waves of colour");
await finish(filming);
refused = await call("GET", `/api/v1/jobs/${refused.id}`);
assert.match(refused.last_error, /could not be made: the model refused/);
made = await call("GET", `${on}/production`);
const { background_clip } = made.scene_document.scenes[0];
assert.equal(background_clip.duration_ms, 4000, "the shortest length that covers the scene, whatever was asked");
const clip = await fetch(new URL(made.asset_urls[background_clip.asset_id], base), { headers: { range: "bytes=0-99" } });
assert.equal(clip.status, 206);
assert.equal(clip.headers.get("content-type"), "video/mp4");
assert.equal(made.scene_document.scenes[1].background_clip, undefined);
step("a video clip was ordered once, collected and put behind its scene, and a refused one says why");

const { video: abroad, job: translating } = await call("POST", `${on}/translations`, { language: "id" }, 202);
await call("POST", `${on}/translations`, { language: "id" }, 409);
await call("POST", `${on}/translations`, { language: "en" }, 400);
await finish(translating);
const inIndonesian = `/api/v1/videos/${abroad.id}`;
await call("POST", `${inIndonesian}/translations`, { language: "es" }, 400);
const draft = await call("GET", `${inIndonesian}/production`);
assert.match(draft.script_text, /^Ototmu tidak sakit/);
assert.equal(draft.narration, null);
assert.deepEqual(draft.scene_document.scenes.map((s) => s.duration_ms), made.scene_document.scenes.map((s) => s.duration_ms));
assert.match(draft.scene_document.scenes[0].overlay.headline, /^ID /);
await call("POST", `${inIndonesian}/stages/render`, {}, 400);
await finish(await call("POST", `${inIndonesian}/stages/voice`, {}));
const dubbed = await call("GET", `${inIndonesian}/production`);
const scenesOf = (p) => p.scene_document.scenes.map((s) => s.narration_segment);
assert.deepEqual(scenesOf(dubbed), scenesOf(draft), "every scene keeps its sentence");
assert.equal(dubbed.scene_document.audio.narration_asset_id, dubbed.narration.asset_id);
assert.equal(dubbed.scene_document.scenes.reduce((sum, s) => sum + s.duration_ms, 0), dubbed.narration.duration_ms);
assert.equal(dubbed.scene_document.scenes[0].background_clip.asset_id, background_clip.asset_id);
assert.equal(dubbed.video.current_stage, "timeline_ready");
step("translated over the same scenes, which followed the new narration");

const sketch = (body, expected) => call("POST", `${on}/stages/custom_scene`, { payload_json: { scene_id: first.scene_id, ...body } }, expected);
const versions = () => call("GET", `${on}/scenes/${first.scene_id}/drawings`);
const shownNow = async () => (await call("GET", `${on}/production`)).scene_document.scenes[0].custom;
assert.ok((await call("GET", `${on}/prices`)).custom_scene, "the price is known before the button is pressed");
await sketch({ request: "  " }, 400);
await sketch({ request: "x".repeat(601) }, 400);
await sketch({ request: "Water", scene_id: "nope" }, 400);
await finish(await sketch({ request: "A glass that fills with water" }));
const glass = await shownNow();
assert.match(glass.code, /draw/);
assert.ok(!glass.code.includes("Outside"), "the mistake of the first try was seen and fixed");
await finish(await sketch({ request: "Make it night", change: true }));
assert.equal((await versions()).length, 2, "the first drawing is kept");
assert.equal((await versions())[1].custom.code, glass.code);
const beforeFailure = await shownNow();
await finish(await sketch({ request: "FAIL THIS" })).then(
  () => assert.fail("a drawing with mistakes was accepted"),
  (err) => assert.match(err.message, /none of the drawings came out right/)
);
assert.deepEqual(await shownNow(), beforeFailure, "a failed try changes nothing");
step("a scene drawn from a request, corrected by looking at it, changed, and its first version kept");

await finish(await sketch({ request: "A box that turns in 3D" }));
const { scene_document: solid, asset_urls: files } = await call("GET", `${on}/production`);
const { tools } = solid.scenes[0].custom;
assert.deepEqual(tools.packages.map((p) => [p.name, p.license]), [["three", "MIT"]]);
assert.match(await (await fetch(base + files[tools.asset_id])).text(), /__tools/);
step("a scene in 3D brought its own library, after an import that does not exist was refused");

const looked = await call("GET", `${on}/footage?q=waves&scene_ms=4000`);
assert.deepEqual(looked.sources, ["pexels", "pixabay", "commons", "nasa"]);
assert.ok(looked.clips[0].height > looked.clips[0].width && looked.clips[0].duration_ms >= 4000, "a clip that fits comes first");
assert.equal(looked.clips[0].files, undefined, "download addresses stay on the server");
await call("GET", `${on}/footage?q=%20`, undefined, 400);
const place = (body, expected) => call("POST", `${on}/stages/scene_footage`, { payload_json: { scene_id: first.scene_id, ...body } }, expected);
const chosen = looked.clips[0];
await finish(await place({ source: chosen.source, source_id: chosen.source_id }));
await finish(await place({ source: "pexels", source_id: "../../etc" })).then(() => assert.fail("a made-up id was accepted"), (err) => assert.match(err.message, /no longer available/));
let filmed = await call("GET", `${on}/production`);
let background = filmed.scene_document.scenes.find((s) => s.scene_id === first.scene_id).background_clip;
assert.deepEqual([background.filmed, background.duration_ms <= chosen.duration_ms], [true, true]);
assert.equal(filmed.footage_credits[background.asset_id].page_url, chosen.page_url);
assert.equal((await fetch(base + filmed.asset_urls[background.asset_id])).headers.get("content-type"), "video/mp4");
const photos = await call("GET", `${on}/footage?q=waves&photos=true`);
assert.ok(photos.clips.length > 6 && photos.clips.every((c) => c.still && c.duration_ms === 0), "photos from the libraries");
assert.ok(!photos.clips.some((c) => c.source === "nasa"), "NASA is asked about space only");

// The archives need no key, and each of their files has terms of its own.
const open = looked.clips.filter((c) => c.source === "commons");
assert.deepEqual(open.map((c) => c.licence_name).sort(), ["CC BY 4.0", "CC0", "Public domain"], "only what may earn money and be changed");
assert.ok(open.every((c) => c.credit_needed === (c.licence_name === "CC BY 4.0") && c.licence_url.startsWith("https://")));
const third = filmed.scene_document.scenes.filter((s) => s.template !== "split_compare")[2];
const attributed = open.find((c) => c.credit_needed);
await finish(await place({ scene_id: third.scene_id, source: "commons", source_id: attributed.source_id }));
const converted = await call("GET", `${on}/production`);
const fromCommons = converted.scene_document.scenes.find((s) => s.scene_id === third.scene_id).background_clip;
assert.deepEqual([converted.footage_credits[fromCommons.asset_id].credit_needed, fromCommons.filmed], [true, true]);
const mp4 = await fetch(base + converted.asset_urls[fromCommons.asset_id]);
assert.equal(mp4.headers.get("content-type"), "video/mp4");
assert.equal(Buffer.from(await mp4.arrayBuffer()).toString("latin1", 4, 8), "ftyp", "WebM was turned into MP4");
await finish(await place({ scene_id: third.scene_id, source: "commons", source_id: "901" })).then(() => assert.fail("a BY-SA clip was accepted"), (err) => assert.match(err.message, /no longer available/));
const moon = await call("GET", `${on}/footage?q=the%20moon&photos=true`);
const fromNasa = moon.clips.filter((c) => c.source === "nasa");
assert.ok(fromNasa.length > 0 && fromNasa.every((c) => c.credit_needed && !/portrait/i.test(c.title)));
await finish(await place({ scene_id: third.scene_id, source: "nasa", source_id: fromNasa[0].source_id, photo: true }));
const second = filmed.scene_document.scenes.find((s) => s.scene_id !== first.scene_id && s.template !== "split_compare");
await finish(await place({ scene_id: second.scene_id, source: photos.clips[0].source, source_id: photos.clips[0].source_id, photo: true }));
filmed = await call("GET", `${on}/production`);
const pictured = filmed.scene_document.scenes.find((s) => s.scene_id === second.scene_id).background_clip;
assert.deepEqual([pictured.filmed, pictured.still], [true, true]);
assert.equal(filmed.footage_credits[pictured.asset_id].page_url, photos.clips[0].page_url);
assert.equal((await fetch(base + filmed.asset_urls[pictured.asset_id])).headers.get("content-type"), "image/jpeg");
await finish(await call("POST", `${on}/stages/footage`, {}));
filmed = await call("GET", `${on}/production`);
const withClips = filmed.scene_document.scenes.filter((s) => s.background_clip);
assert.ok(withClips.length >= 2 && withClips.length < filmed.scene_document.scenes.length, "a mix of footage and drawings");
assert.equal(filmed.scene_document.scenes.find((s) => s.scene_id === first.scene_id).background_clip.asset_id, background.asset_id, "a clip chosen by hand stays");
const pages = Object.values(filmed.footage_credits).map((c) => c.page_url);
const shots = withClips.flatMap((s) => [s.background_clip, ...(s.more_shots ?? [])]);
assert.equal(new Set(pages).size, shots.length, "no clip comes twice");
const count = (s) => 1 + (s.more_shots?.length ?? 0);
assert.ok(withClips.slice(1).every((s) => s.scene_id === third.scene_id || count(s) === (s.duration_ms >= 7000 ? 2 : 1)), "a long scene gets a second shot");
await finish(await sketch({ request: "A pulse on the real thing", over: true }));
assert.match((await shownNow()).code, /film\(/, "the drawing puts the footage where it wants it");
await finish(await sketch({ request: "Slower", change: true }));
assert.match((await shownNow()).code, /film\(/, "a change leaves it there");
await finish(await sketch({ request: "The photo on a box in 3D", over: true, scene_id: second.scene_id }));
const boxed = (await call("GET", `${on}/production`)).scene_document.scenes.find((s) => s.scene_id === second.scene_id).custom;
assert.match(boxed.code, /picture\(real/, "a scene with its own library uses the footage too");
assert.equal(made.scene_document.scenes[0].moment.effect, "punch", "the picture reacts on a planned word");
assert.ok(filmed.scene_document.scenes.some((s) => s.shown_as === "camera"), "the plan says what a camera shows");
step(`footage found, one clip placed by hand and ${shots.length - 1} by themselves, each with its licence, also without any key`);

// Own clips and photos. The clip is made here, the way a phone saves it: HEVC with sound.
const scratch = await mkdtemp(path.join(tmpdir(), "motivebox-media-"));
const file = path.join(scratch, "phone.mov");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=720x1280:r=30:d=3", "-f", "lavfi", "-i", "sine=d=3", "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=none", file]);
const picture = path.join(scratch, "photo.jpg");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:d=1", "-frames:v", "1", picture]);
const [movie, jpeg] = [await readFile(file), await readFile(picture)];
await rm(scratch, { recursive: true });
const addMedia = async (body, query, expected = 201) => {
  const resp = await fetch(`${base}${on}/media?${new URLSearchParams(query)}`, { method: "PUT", body });
  const text = await resp.text();
  assert.equal(resp.status, expected, text);
  return JSON.parse(text);
};
const library = `/api/v1/projects/${filmed.video.project_id}/media`;
await addMedia("<svg onload='alert(1)'/>", { name: "x.svg" }, 400);
await addMedia(jpeg.subarray(0, 40), { name: "broken.jpg" }, 400);
await finish((await addMedia(Buffer.concat([movie.subarray(0, 40), Buffer.alloc(5000)]), { name: "broken.mov" })).job).then(() => assert.fail("a broken clip was accepted"), (err) => assert.match(err.message, /cannot be read/));
assert.deepEqual(await call("GET", library), [], "what cannot be played is not offered");
const { media: photo } = await addMedia(jpeg, { name: "beach.jpg" });
assert.deepEqual([photo.name, photo.still], ["beach.jpg", true]);
const { job: preparing } = await addMedia(movie, { name: "phone.mov", scene_id: first.scene_id, shot: 1 });
await finish(preparing);
const [phone] = await call("GET", library);
assert.deepEqual([phone.name, phone.still, Math.abs(phone.duration_ms - 3000) < 200], ["phone.mov", false, true]);
assert.equal((await fetch(base + phone.url)).headers.get("content-type"), "video/mp4");
filmed = await call("GET", `${on}/production`);
const own1 = filmed.scene_document.scenes.find((s) => s.scene_id === first.scene_id);
assert.deepEqual([own1.background_clip.asset_id, own1.more_shots.map((s) => s.asset_id)], [background.asset_id, [phone.id]], "the clip became the second shot");
own1.more_shots.push({ asset_id: photo.id, duration_ms: photo.duration_ms, filmed: true, still: true });
await call("PUT", `${on}/scene-document`, { base_revision: filmed.scene_revision, scene_document: filmed.scene_document });
await call("DELETE", `${library}/${photo.id}`, undefined, 409);
own1.more_shots.push(own1.more_shots[0], own1.more_shots[0], own1.more_shots[0]);
await call("PUT", `${on}/scene-document`, { base_revision: filmed.scene_revision + 1, scene_document: filmed.scene_document }, 400);
const { media: spare } = await addMedia(jpeg, { name: "spare.jpg" });
await call("DELETE", `${library}/${spare.id}`, undefined, 204);
await call("DELETE", `${library}/${background.asset_id}`, undefined, 404);
assert.deepEqual((await call("GET", library)).map((m) => m.name), ["phone.mov", "beach.jpg"]);
step("a phone clip and a photo were uploaded, became shots of a scene and cannot be deleted while it shows them");

const own = await call("POST", "/api/v1/videos", {
  project_id: other.id, identity_version_id: (await call("GET", `/api/v1/projects/${other.id}/identity/latest`)).id, title: "My voice", topic_brief: "Sore legs",
}, 201);
const mine = `/api/v1/videos/${own.id}`;
const upload = async (body, expected) => {
  const resp = await fetch(`${base}${mine}/narration`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body });
  assert.equal(resp.status, expected);
  return resp.json();
};
await upload("not a recording", 400);
const said = "Sore legs are normal. Walk a little, drink water and sleep well.";
const spoken = Buffer.from(await (await send("POST", `${at}/voice-preview`, { text: said })).arrayBuffer());
await finish(await upload(spoken, 202));
let voiced = await call("GET", `${mine}/production`);
assert.equal(voiced.script_text, said, "without a script, what was said becomes it");
assert.equal(voiced.narration.matches_script, true);
await finish(await call("POST", `${mine}/stages/scene_plan`, {}));
const written = "Sore legs are NORMAL! Walk a little, drink water, and sleep well.";
await call("PUT", `${mine}/script`, { script_text: written }, 204);
await finish(await upload(spoken, 202));
voiced = await call("GET", `${mine}/production`);
assert.equal(voiced.script_text, written, "a script that was read out stays");
assert.equal(voiced.narration.words.map((w) => w.word).join(" "), written);
assert.equal(voiced.scene_document.audio.narration_asset_id, voiced.narration.asset_id);
step("an uploaded voice became the narration, with a script and without one");

// Two scenes are said again at the same time, one of them in the creator's voice.
const wordsOf = (p) => p.narration.words.map((w) => w.word).join(" ");
const lengthOf = (doc) => doc.scenes.reduce((sum, s) => sum + s.duration_ms, 0);
const [opening, middle] = voiced.scene_document.scenes;
await call("POST", `${mine}/stages/scene_voice`, { payload_json: { scene_id: "sc_99", text: "Hello" } }, 400);
await call("POST", `${mine}/stages/scene_voice`, { payload_json: { scene_id: middle.scene_id, text: " " } }, 400);
const longer = "This scene now says a few more words than it did before.";
const sayAgain = await call("POST", `${mine}/stages/scene_voice`, { payload_json: { scene_id: middle.scene_id, text: longer } });
const ownTake = await fetch(`${base}${mine}/narration?scene_id=${opening.scene_id}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: spoken });
assert.equal(ownTake.status, 202);
await Promise.all([finish(sayAgain), finish(await ownTake.json())]);
const retaken = await call("GET", `${mine}/production`);
const [firstNow, middleNow, ...restNow] = retaken.scene_document.scenes;
assert.equal(middleNow.narration_segment, longer);
assert.deepEqual(restNow.map((s) => s.narration_segment), voiced.scene_document.scenes.slice(2).map((s) => s.narration_segment));
assert.equal(wordsOf(retaken), retaken.scene_document.scenes.map((s) => s.narration_segment).join(" "));
assert.equal(retaken.script_text, wordsOf(retaken), "the script follows the voice");
assert.equal(retaken.narration.matches_script, true);
assert.notEqual(retaken.narration.asset_id, voiced.narration.asset_id);
assert.ok(firstNow.duration_ms !== opening.duration_ms && middleNow.duration_ms > middle.duration_ms);
assert.ok(Math.abs(lengthOf(retaken.scene_document) - retaken.narration.duration_ms) <= 250, `scenes ${lengthOf(retaken.scene_document)}, voice ${retaken.narration.duration_ms}`);
step("two scenes were said again inside the narration, by the project's voice and by the creator");

const proposal = await call("POST", `${on}/co-editor/propose`, {
  current_document: made.scene_document, instruction: "Shorter headline",
});
assert.ok(proposal.proposed_document.scenes.length > 0);

const live = await call("PUT", `${on}/publication`, { published: true, url: "https://youtube.com/shorts/abc" });
assert.ok(live.published_at);
const moved = await call("PUT", `${on}/publication`, { published: true, url: "https://youtu.be/abc" });
assert.equal(moved.published_at, live.published_at, "correcting the link keeps the date");
await call("PUT", `${on}/publication`, { published: true, url: "javascript:alert(1)" }, 400);
assert.ok((await call("GET", "/api/v1/reliability")).published_videos >= 1);
assert.equal((await call("PUT", `${on}/publication`, { published: false })).published_url, null);
step("published, link corrected, taken back");

// Creative Learning: the same edits in three episodes are offered to the identity, and nothing before that.
const learn = `/api/v1/projects/${other.id}`;
const inbox = () => call("GET", `${learn}/suggestions`);
const start = await call("GET", `${learn}/identity/latest`);
const episode = async (identity, title) => {
  const { id } = await call("POST", "/api/v1/videos", {
    project_id: other.id, identity_version_id: identity.id, title, topic_brief: "Why do muscles ache?", target_duration_sec: 30,
  }, 201);
  const url = `/api/v1/videos/${id}`;
  await finish(await call("POST", `${url}/stages/script`, {}));
  const written = (await call("GET", `${url}/production`)).script_text;
  await call("PUT", `${url}/script`, { script_text: `${written} Same time tomorrow?` });
  for (const stage of ["voice", "scene_plan"]) await finish(await call("POST", `${url}/stages/${stage}`, {}));
  const { scene_document: doc, scene_revision } = await call("GET", `${url}/production`);
  return { doc, save: (next) => call("PUT", `${url}/scene-document`, { base_revision: scene_revision, scene_document: next }) };
};
const restyle = (doc) => ({
  ...doc,
  style_tokens: { ...doc.style_tokens, brand_accent: "#4CC38A" },
  captions: { ...doc.captions, position: "center" },
  audio: { ...doc.audio, bgm_asset_id: null },
  scenes: doc.scenes.map((s) => ({ ...s, transition_out: s.transition_out === "crossfade" ? "cut" : s.transition_out })),
});
for (const title of ["Sore legs", "Cold water", "Warming up"]) {
  assert.deepEqual((await inbox()).open, [], "one or two episodes are not a habit");
  const { doc, save } = await episode(start, title);
  await save(restyle(doc));
}
const learned = (await inbox()).open;
const of = (kind) => learned.find((s) => s.kind === kind);
assert.equal(of("look").proposed, "#4CC38A");
assert.equal(of("captions").proposed, "center");
assert.equal(of("music").proposed, null);
assert.equal(of("sign_off").proposed, "Same time tomorrow?");
assert.deepEqual(of("look").evidence.map((e) => e.video_title), ["Warming up", "Cold water", "Sore legs"]);
assert.equal((await call("GET", `${learn}/identity/latest`)).version_num, 1, "nothing changes without an answer");
if (process.env.KEEP_LEARNING) process.exit(0);
await call("POST", `${learn}/suggestions/answers`, { accept: [{ key: "look:brand_accent:#000000" }] }, 409);
const taught = await call("POST", `${learn}/suggestions/answers`, {
  accept: [{ key: of("captions").key }, { key: of("music").key }, { key: of("sign_off").key, text: "See you tomorrow." }],
  dismiss: [of("look").key],
});
assert.equal(taught.version_num, 2);
assert.equal(taught.content_rules_json.sign_off, "See you tomorrow.");
assert.equal(taught.style_bible_json.brand_accent, start.style_bible_json.brand_accent);
const left = await inbox();
for (const kind of ["look", "captions", "music", "sign_off"]) assert.ok(!left.open.some((s) => s.kind === kind), kind);
assert.equal(left.answered.length, 4);
const { doc: planned } = await episode(taught, "Next one");
assert.equal(planned.captions.position, "center");
assert.equal(planned.audio.bgm_asset_id, null);
step("three equal edits were suggested, the answers made version 2, and the next episode starts with it");

const hands = await call("POST", "/api/v1/videos", { project_id: taught.project_id, identity_version_id: taught.id, title: "In one go", topic_brief: "Why?", target_duration_sec: 30 }, 201);
const runs = `/api/v1/videos/${hands.id}/runs`;
assert.equal(await call("GET", `${runs}/latest`), null);
await call("PUT", "/api/v1/labs/hands_off", { on: true }, 204);
assert.deepEqual(await call("GET", "/api/v1/labs"), ["hands_off"]);
await call("PUT", "/api/v1/labs/hands_off", { on: false }, 204);
await call("POST", runs, {}, 202);
let whole;
do {
  await wait(500);
  whole = await call("GET", `${runs}/latest`);
} while (whole.status === "running");
assert.equal(whole.status, "succeeded", whole.error);
assert.ok((await call("GET", `/api/v1/videos/${hands.id}/production`)).scene_document.scenes.length > 1);
await call("POST", runs, {}, 400);
step("one request made an episode up to its scenes");

const long = await call("POST", "/api/v1/videos", {
  project_id: project.id,
  identity_version_id: (await call("GET", `${at}/identity/latest`)).id,
  title: "Three minutes about muscles",
  topic_brief: "Why muscles ache two days later",
  aspect_ratio: "16:9",
  target_duration_sec: 180,
});
const onLong = `/api/v1/videos/${long.id}`;
const stage = (path, name) => call("POST", `${path}/stages/${name}`, {}).then(finish);
for (const name of ["script", "voice", "scene_plan"]) await stage(onLong, name);
let inChapters = await call("GET", `${onLong}/production`);
const titles = [...inChapters.script_text.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
assert.equal(titles.length, 2);
const chapters = (made) => made.scene_document.scenes.filter((scene) => scene.chapter);
assert.deepEqual(chapters(inChapters).map((scene) => scene.chapter), titles);
const heardWords = inChapters.narration.words.map((cue) => cue.word).join(" ");
assert.ok(!heardWords.includes("#") && !heardWords.includes(titles[0]), "a title was read aloud");
assert.equal(heardWords.split(" ").length, inChapters.script_text.replace(/^## .+$/gm, "").split(/\s+/).filter(Boolean).length);
for (const scene of chapters(inChapters)) {
  const before = inChapters.scene_document.scenes[inChapters.scene_document.scenes.indexOf(scene) - 1];
  assert.equal(before.transition_out, "cut");
  const text = inChapters.script_text.split(`## ${scene.chapter}\n\n`)[1];
  assert.ok(text.startsWith(scene.narration_segment.slice(0, 20)), "a chapter starts somewhere else");
}
await call("PUT", `${onLong}/script`, { script_text: inChapters.script_text.replace(titles[0], "A new title") });
inChapters = await call("GET", `${onLong}/production`);
assert.ok(inChapters.narration.matches_script, "a new title asks for a new recording");
const { video: longIndonesian } = await call("POST", `${onLong}/translations`, { language: "id" });
let longDub;
do {
  await wait(300);
  longDub = await call("GET", `/api/v1/videos/${longIndonesian.id}/production`);
} while (longDub.jobs.some((job) => ["queued", "running"].includes(job.status)));
assert.deepEqual(chapters(longDub).map((scene) => scene.chapter), titles);
assert.equal([...longDub.script_text.matchAll(/^## /gm)].length, titles.length);
step("a long episode was written, spoken, planned and translated in chapters");

const ready = () => call("GET", `${onLong}/publishing`);
let going = await ready();
assert.equal(going.can_make_shorts, true);
assert.equal(going.kit, null);
assert.ok(going.origins.length > 0 && going.origins.every((o) => o.origin !== "unknown" && o.sha256.length === 64));
const [doubt] = going.readiness.findings;
assert.ok(doubt && !doubt.accepted);
const judged = await call("PUT", `${onLong}/findings`, { key: doubt.key, accepted: true });
assert.equal(judged.findings.find((f) => f.key === doubt.key).accepted, true);
await call("PUT", `${onLong}/findings`, { key: "nothing", accepted: true }, 404);
await Promise.all(["publish_kit", "short_moments"].map((name) => stage(onLong, name)));
await call("PUT", `${onLong}/publishing`, { intro: "My own <words>.", tags: ["#legs", "Legs"] });
going = await ready();
assert.equal(going.kit.intro, "My own words.");
assert.deepEqual(going.kit.tags, ["legs"]);
assert.ok(going.kit.title_options.length > 1, "writing an own intro keeps the suggested titles");
const design = { scene_id: inChapters.scene_document.scenes[0].scene_id, at_ms: 500, text: "Two days later", accent_words: "Two", layout: "left" };
await call("POST", `${onLong}/stages/thumbnail`, { payload_json: { design: { ...design, scene_id: "gone" } } }, 400);
await finish(await call("POST", `${onLong}/stages/thumbnail`, { payload_json: { design } }));
const { thumbnail } = await ready();
assert.deepEqual(thumbnail.design, design);
const coverJpeg = Buffer.from(await (await send("GET", thumbnail.url)).arrayBuffer());
assert.deepEqual([...coverJpeg.subarray(0, 2)], [0xff, 0xd8]);
step("an episode was looked over and got its titles, its words and a thumbnail");

const [moment] = going.moments;
const order = { first_scene_id: moment.first_scene_id, last_scene_id: moment.last_scene_id, title: moment.title, hook: moment.hook };
await call("POST", `${onLong}/shorts`, { ...order, last_scene_id: order.first_scene_id }, 400);
const { video: short, job: shortJob } = await call("POST", `${onLong}/shorts`, order, 202);
await finish(shortJob);
const onShort = `/api/v1/videos/${short.id}`;
const upright = await call("GET", `${onShort}/production`);
const { scenes: shortScenes, canvas: shortCanvas, captions: shortWords } = upright.scene_document;
const shortMs = shortScenes.at(-1).start_ms + shortScenes.at(-1).duration_ms;
assert.deepEqual([shortCanvas.width, shortCanvas.height], [1080, 1920]);
assert.equal(shortScenes[0].start_ms, 0);
// An MP3 ends on a whole frame, a little after the cut.
assert.ok(Math.abs(shortMs - (moment.end_ms - moment.start_ms)) < 120);
assert.ok(upright.narration.matches_script && Math.abs(upright.narration.duration_ms - shortMs) < 80, "the voice is cut to the scenes");
assert.equal(shortWords.words.map((cue) => cue.word).join(" "), upright.script_text.split(/\s+/).join(" "));
const aboutShort = await call("GET", `${onShort}/publishing`);
assert.equal(aboutShort.short_of.id, long.id);
assert.equal(aboutShort.can_make_shorts, false);
assert.ok(aboutShort.readiness.findings.every((f) => f.other?.id !== long.id), "a Short is not held against its own episode");
assert.deepEqual((await ready()).shorts.map((s) => [s.id, s.status]), [[short.id, "succeeded"]]);
await call("POST", `${onShort}/shorts`, order, 400);
step("a part of the long episode became an upright Short with its own piece of the voice");

// Studio copies an example with these calls. Its voice comes with Motivebox and belongs to nobody.
const { voices } = JSON.parse(await readFile(new URL("../../assets/examples/catalog.json", import.meta.url), "utf8"));
const copy = await call("POST", "/api/v1/videos", {
  project_id: project.id, identity_version_id: long.identity_version_id, title: "A copy", topic_brief: "From an example",
});
for (const [revision, voice] of voices.entries()) {
  const document = { ...upright.scene_document, video_id: copy.id, audio: { ...upright.scene_document.audio, narration_asset_id: voice.asset_id } };
  await call("PUT", `/api/v1/videos/${copy.id}/scene-document`, { base_revision: revision, scene_document: document });
  const { asset_urls, narration } = await call("GET", `/api/v1/videos/${copy.id}/production`);
  assert.equal(narration, null, "the copy still needs a voice of its own");
  const heardVoice = await send("GET", asset_urls[voice.asset_id]);
  assert.ok((await heardVoice.arrayBuffer()).byteLength > 1000);
}
step(`${voices.length} voices of the examples can be heard in a copy`);

// The built-in voice speaks without a key and knows itself when it says each word.
const listed = await call("GET", `${at}/identity/latest`);
const free = await call("POST", `${at}/identity`, {
  ...listed,
  voice_bible_json: { provider: "motivebox_voice", model_id: null, voice_id: "f2", pronunciation_rules: [["QRIS", "kris"]] },
}, 201);
const spokenFree = await call("POST", "/api/v1/videos", {
  project_id: project.id, identity_version_id: free.id, title: "Bayar pakai QRIS", topic_brief: "QRIS",
});
const freeAt = `/api/v1/videos/${spokenFree.id}`;
const freeLine = "Bayar pakai QRIS, cuma 2 detik. Rp 5.000 juga bisa!";
await finish(await call("POST", `${freeAt}/stages/script`, {}));
await call("PUT", `${freeAt}/script`, { script_text: freeLine });
assert.equal((await call("GET", `${freeAt}/prices`)).voice.credits, 0);
await finish(await call("POST", `${freeAt}/stages/voice`, {}));
const freely = (await call("GET", `${freeAt}/production`)).narration;
assert.equal(freely.built_in_voice, true);
assert.equal(freely.words.map((w) => w.word).join(" "), freeLine, "the subtitles are spelled like the script");
assert.ok(freely.words.every((w, i) => w.end_ms > w.start_ms && w.start_ms >= (freely.words[i - 1]?.start_ms ?? 0)));
assert.ok(freely.words.at(-1).end_ms <= freely.duration_ms && freely.duration_ms > 3000 && freely.duration_ms < 9000, String(freely.duration_ms));
await finish(await call("POST", `${freeAt}/stages/scene_plan`, {}));
const [freeOpening] = (await call("GET", `${freeAt}/production`)).scene_document.scenes;
await finish(await call("POST", `${freeAt}/stages/scene_voice`, { payload_json: { scene_id: freeOpening.scene_id, text: "Bayarnya cukup sekali pindai." } }));
const freeRetake = await call("GET", `${freeAt}/production`);
assert.equal(freeRetake.scene_document.scenes[0].narration_segment, "Bayarnya cukup sekali pindai.");
assert.equal(freeRetake.narration.built_in_voice, true);
step("the free voice spoke an episode, timed its own words and said one scene again");

await call("PUT", `${freeAt}/script`, { script_text: `${freeLine} Jalan pelan itu cukup. Minum air juga.` }, 204);
await finish(await call("POST", `${freeAt}/stages/voice`, {}));
await finish(await call("POST", `${freeAt}/stages/scene_plan`, {}));
const unmadeFilm = (await call("GET", `${freeAt}/production`)).scene_document;
assert.equal(unmadeFilm.world.brief.startsWith("A pink muscle"), true, "the plan says what all scenes share");
assert.ok(unmadeFilm.audio.bgm_asset_id, "the plan picks the music");
await finish(await call("POST", `${freeAt}/stages/film`, {}));
const { scene_document: edited, asset_urls: editedUrls } = await call("GET", `${freeAt}/production`);
assert.match(edited.world.code, /const hill/);
assert.ok(edited.scenes.every((s) => s.character_layer || s.custom && !s.custom.over && s.sounds?.[0].sound === "thump" && s.sounds[1].layers.length === 1 && s.quiet_exit), "every scene without the host has its picture and its sounds");
assert.match(edited.scenes.at(-1).custom.code, /before\(/, "a scene draws how it takes over");
for (const { background_clip: clip } of edited.scenes) if (clip) assert.ok(editedUrls[clip.asset_id]);
await call("POST", `${freeAt}/stages/film`, {}, 400);
step("one press made every scene of an episode: a shared world, footage, drawings, sounds and changes of scene");

await finish(await call("POST", `${freeAt}/stages/soundtrack`, {}));
const { scene_document: heardAnew } = await call("GET", `${freeAt}/production`);
assert.ok(heardAnew.scenes.every((s) => s.quiet_exit && s.sounds.map((it) => it.sound).join() === "thump,own_beat"), "AI lays all sounds, also where a layout brought its own");
step("AI chose every sound of the episode anew, from the library and computed");

const night = { ...edited.style_tokens, surface_color: "#101820", backdrop: "stars", texture: "grain", art: "Thin silver lines" };
await call("POST", "/api/v1/looks", { name: " ", style: night }, 400);
await call("POST", "/api/v1/looks", { name: "Night", style: { ...night, surface_color: "red" } }, 400);
const { id: lookId } = await call("POST", "/api/v1/looks", { name: "Night", style: night }, 201);
assert.deepEqual((await call("GET", "/api/v1/looks")).map((l) => [l.name, l.style.art]), [["Night", "Thin silver lines"]]);
await call("DELETE", `/api/v1/looks/${lookId}`, undefined, 204);
await call("DELETE", `/api/v1/looks/${lookId}`, undefined, 404);
step("a look of one's own kept and deleted");

const narration = made.narration.url;
assert.equal((await send("GET", narration)).status, 200);
await call("DELETE", on, undefined, 204);
const orphan = await call("GET", `${inIndonesian}/production`);
const kept = await send("GET", orphan.asset_urls[background_clip.asset_id]);
assert.ok((await kept.arrayBuffer()).byteLength > 1000, "a translation keeps the clip it shows");
assert.equal(orphan.video.language, "id");
await call("GET", on, undefined, 404);
assert.equal((await send("GET", narration)).status, 404);
await call("DELETE", `${at}/characters/${sari.id}`, undefined, 204);
for (const { id } of [project, other]) await call("DELETE", `/api/v1/projects/${id}`, undefined, 204);
await call("GET", `${at}/identity/latest`, undefined, 404);
step("episode, character and projects deleted with their files");
