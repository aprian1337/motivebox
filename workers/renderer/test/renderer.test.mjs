import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { checkFfmpegAvailable, masterVideoWithAudio } from "../dist/audio-master.js";
import { signWebhookHeader, verifyWebhookHeader } from "../dist/hmac.js";
import { splitIntoParts } from "../dist/parts.js";
import { isFreeLicense, packTools } from "../dist/tools.js";
import { Turns } from "../dist/turns.js";
import { checkScene } from "../dist/check.js";
import { createRendererServer, deliver } from "../dist/server.js";
import { spellNumbers } from "../dist/voice/indonesian.js";
import { piecesOf, spell } from "../dist/voice/text.js";
import { followText, wordSteps } from "../dist/voice/timing.js";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUDIO_ASSETS_DIR = path.resolve(__dirname, "../../../assets/audio");

test("HMAC sha256= header signing and verification rejects tampering and missing prefix", () => {
  const secret = "dev-local-renderer-hmac-secret-32c";
  const body = Buffer.from(JSON.stringify({ job_id: "job-1", status: "succeeded" }));
  const header = signWebhookHeader(body, secret);
  assert.ok(header.startsWith("sha256="));
  assert.equal(verifyWebhookHeader(body, header, secret), true);
  assert.equal(verifyWebhookHeader(body, header.slice("sha256=".length), secret), false);
  assert.equal(verifyWebhookHeader(Buffer.from("tampered"), header, secret), false);
});

test("Renderer HTTP server enforces HMAC signature and AJV SceneDocumentV1 validation", async () => {
  const secret = "test-renderer-secret-32-chars-min";
  const server = createRendererServer({
    port: 0,
    maxConcurrentRenders: 1,
    hmacSecret: secret,
    audioAssetsDir: AUDIO_ASSETS_DIR,
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const healthResp = await fetch(`${baseUrl}/health`);
    assert.equal(healthResp.status, 200);
    const health = await healthResp.json();
    assert.equal(health.status, "ok");

    // 1. Unsigned request -> 401
    const unauth = await fetch(`${baseUrl}/render`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ job_id: "1" }),
    });
    assert.equal(unauth.status, 401);

    // 2. Signed request with invalid SceneDocumentV1 -> 400
    const badBody = Buffer.from(
      JSON.stringify({
        job_id: "1",
        video_id: "2",
        output_asset_id: "3",
        scene_document: { schema_version: "9.9", scenes: [] },
        asset_urls: {},
        output_upload_url: "http://127.0.0.1:9999/put",
        callback_url: "http://127.0.0.1:9999/cb",
      })
    );
    const badResp = await fetch(`${baseUrl}/render`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-motivebox-signature": signWebhookHeader(badBody, secret),
      },
      body: badBody,
    });
    assert.equal(badResp.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Golden FFmpeg mastering smoke test produces valid H.264/AAC MP4 at -14 ± 1.5 LUFS", async () => {
  const hasFfmpeg = await checkFfmpegAvailable();
  assert.equal(hasFfmpeg, true, "ffmpeg must be installed for mastering smoke test");

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "motivebox-ffmpeg-smoke-"));
  try {
    const silentMp4 = path.join(tmpDir, "silent.mp4");
    const narrationWav = path.join(tmpDir, "narration.wav");
    const outputMp4 = path.join(tmpDir, "mastered.mp4");

    // Generate 3s silent H.264 test video (1080x1920 @ 30fps)
    await execFileAsync("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=#0E1015:s=1080x1920:r=30:d=3",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      silentMp4,
    ]);

    // Generate 3s speech-like narration fixture (modulated mid-band tone at -20 dBFS)
    await execFileAsync("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "aevalsrc='0.18*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*3.5*t))':s=44100:d=3",
      "-ac",
      "2",
      narrationWav,
    ]);

    const fixtureDoc = {
      schema_version: "1.0",
      video_id: "01950100-0000-7000-8000-000000000001",
      identity_version_id: "01950100-0000-7000-8000-000000000002",
      canvas: { width: 1080, height: 1920, fps: 30 },
      style_tokens: {
        preset: "editorial_2d",
        surface_color: "#0E1015",
        brand_accent: "#2850E8",
        highlight_accent: "#E88B28",
        text_primary: "#F4F5F7",
        font_display: "Plus Jakarta Sans",
        font_body: "Inter",
      },
      audio: {
        narration_asset_id: "01950100-0000-7000-8000-000000000003",
        bgm_asset_id: "01950100-0000-7000-8000-000000000004",
        bgm_duck_db: -22,
        target_lufs: -14,
      },
      captions: { style: "word_highlight_pill", safe_bottom_px: 300, words: [] },
      scenes: [
        {
          scene_id: "sc_01",
          template: "hook_title_card",
          start_ms: 0,
          duration_ms: 1500,
          narration_segment: "Kenapa otot pegal?",
          visual_prompt: "Backdrop",
          camera_motion: "slow_push_in",
          transition_out: "soft_wipe_left",
        },
        {
          scene_id: "sc_02",
          template: "outro_cta",
          start_ms: 1500,
          duration_ms: 1500,
          narration_segment: "Simak alasannya.",
          visual_prompt: "Outro",
          camera_motion: "static",
          transition_out: "cut",
          sounds: [
            { sound: "impact", at_ms: 700, level_db: 0 },
            { sound: "real_rain_1", at_ms: 100, level_db: -20, speed_pct: 80, length_ms: 900 },
            {
              sound: "glass_whale",
              at_ms: 300,
              level_db: -10,
              layers: [{ wave: "sine", from_hz: 880, to_hz: 440, length_ms: 400 }],
            },
          ],
        },
      ],
    };

    const result = await masterVideoWithAudio({
      videoParts: [silentMp4],
      narrationPath: narrationWav,
      bgmPath: path.join(AUDIO_ASSETS_DIR, "bgm/editorial-warm.mp3"),
      audioAssetsDir: AUDIO_ASSETS_DIR,
      sceneDocument: fixtureDoc,
      outputMp4Path: outputMp4,
    });

    const info = await stat(outputMp4);
    assert.ok(info.size > 10_000, "mastered MP4 should be non-empty");
    assert.equal(result.durationMs, 3000);
    assert.ok(
      result.integratedLufs >= -15.5 && result.integratedLufs <= -12.5,
      `expected integrated loudness within -14 ± 1.5 LUFS, got ${result.integratedLufs}`
    );

    // The hit of the second scene is heard where it was put.
    const loudness = async (from) => {
      const { stderr } = await execFileAsync("ffmpeg", [
        ...["-hide_banner", "-ss", String(from), "-t", "0.2", "-i", outputMp4],
        ...["-af", "lowpass=f=120,volumedetect", "-f", "null", "-"],
      ]);
      return Number(/mean_volume: ([-\d.]+)/.exec(stderr)[1]);
    };
    const [before, hit] = [await loudness(1.95), await loudness(2.2)];
    assert.ok(hit > before + 6, `the hit is at ${hit} dB after ${before} dB`);

    // Verify valid H.264 video + AAC audio streams via ffprobe
    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name",
      "-of",
      "json",
      outputMp4,
    ]);
    const probed = JSON.parse(stdout);
    const codecs = new Set(probed.streams.map((s) => `${s.codec_type}:${s.codec_name}`));
    assert.ok(codecs.has("video:h264"), `expected video:h264, got ${[...codecs].join(", ")}`);
    assert.ok(codecs.has("audio:aac"), `expected audio:aac, got ${[...codecs].join(", ")}`);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test("Deliveries wait out a restarting server but accept a refusal", async () => {
  const replies = [
    new Error("ECONNREFUSED"),
    new Response(null, { status: 503 }),
    new Response("ok"),
  ];
  const reply = async () => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  assert.equal((await deliver("callback", reply, [1, 1])).status, 200);

  let asked = 0;
  const refuse = async () => {
    asked += 1;
    return new Response(null, { status: 409 });
  };
  await assert.rejects(deliver("callback", refuse, [1, 1]), /HTTP 409/);
  assert.equal(asked, 1);

  const down = async () => new Response(null, { status: 502 });
  await assert.rejects(deliver("callback", down, [1]), /HTTP 502/);
});

test("An uploaded phone clip becomes a silent, upright H.264 file, and other files are refused", async () => {
  const secret = "test-renderer-secret-32-chars-min";
  const dir = await mkdtemp(path.join(os.tmpdir(), "motivebox-clip-test-"));
  const ffmpeg = (...args) => execFileAsync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
  // Lying on its side with a note to turn it, in HDR and with sound, as phones save it.
  await ffmpeg(
    ...["-f", "lavfi", "-i", "testsrc2=s=2560x1440:r=60:d=2", "-f", "lavfi", "-i", "sine=d=2"],
    ...[
      "-vf",
      "format=yuv420p10le",
      "-c:v",
      "libx265",
      "-preset",
      "ultrafast",
      "-x265-params",
      "log-level=none",
    ],
    ...["-color_trc", "arib-std-b67", "-color_primaries", "bt2020", "-colorspace", "bt2020nc"],
    path.join(dir, "flat.mov")
  );
  await ffmpeg(
    "-display_rotation",
    "90",
    "-i",
    path.join(dir, "flat.mov"),
    "-c",
    "copy",
    path.join(dir, "phone.mov")
  );
  const files = {
    "/phone": await readFile(path.join(dir, "phone.mov")),
    "/list": Buffer.from(`#EXTM3U\n#EXTINF:1,\nfile://${dir}/flat.mov\n`),
  };
  const source = http.createServer((req, res) => res.end(files[req.url]));
  const server = createRendererServer({
    port: 0,
    maxConcurrentRenders: 1,
    hmacSecret: secret,
    audioAssetsDir: AUDIO_ASSETS_DIR,
  });
  for (const s of [source, server])
    await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  const convert = (file, key = secret) => {
    const body = Buffer.from(
      JSON.stringify({
        source_url: `http://127.0.0.1:${source.address().port}${file}`,
        container: "mov",
      })
    );
    return fetch(`http://127.0.0.1:${server.address().port}/clip`, {
      method: "POST",
      headers: { "x-motivebox-signature": signWebhookHeader(body, key) },
      body,
    });
  };
  try {
    assert.equal((await convert("/phone", "another-secret-of-32-characters-")).status, 401);
    // One at a time, and a few may wait for their turn.
    const asked = [];
    for (let i = 0; i < 4; i += 1) asked.push(convert("/phone"));
    const statuses = (await Promise.all(asked)).map((reply) => reply.status);
    assert.deepEqual(statuses.sort(), [200, 200, 200, 429]);
    const made = await convert("/phone");
    assert.equal(made.status, 200);
    const out = path.join(dir, "out.mp4");
    await writeFile(out, Buffer.from(await made.arrayBuffer()));
    const { stdout } = await execFileAsync("ffprobe", [
      ...["-v", "error", "-of", "json", "-show_entries"],
      "stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,color_transfer:format=duration",
      out,
    ]);
    const { streams, format } = JSON.parse(stdout);
    assert.equal(streams.length, 1, "no sound");
    assert.deepEqual(
      [
        streams[0].codec_name,
        streams[0].width,
        streams[0].height,
        streams[0].r_frame_rate,
        streams[0].pix_fmt,
      ],
      ["h264", 1080, 1920, "30/1", "yuv420p"]
    );
    assert.equal(streams[0].color_transfer, "bt709");
    assert.ok(Math.abs(Number(format.duration) - 2) < 0.2);
    assert.equal((await convert("/list")).status, 422);
  } finally {
    source.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("A change in one scene leaves the other parts as they were", () => {
  const scenes = Array.from({ length: 24 }, (_, i) => ({
    scene_id: `sc_${i}`,
    template: "motion_canvas",
    start_ms: i * 5000,
    duration_ms: 5000,
    narration_segment: `Sentence ${i}.`,
    visual_prompt: "",
    camera_motion: "static",
    transition_out: "crossfade",
  }));
  const words = scenes.flatMap((s, i) => [
    { word: "Sentence", start_ms: s.start_ms + 100, end_ms: s.start_ms + 2000 },
    { word: `${i}.`, start_ms: s.start_ms + 2100, end_ms: s.start_ms + 4500 },
  ]);
  const doc = {
    canvas: { width: 1920, height: 1080, fps: 30 },
    style_tokens: {},
    captions: { style: "kinetic_pop", max_words_per_chunk: 4, words },
    scenes,
  };
  const keys = (d) => splitIntoParts(d, 3600, "v1").map((part) => part.key);
  const parts = splitIntoParts(doc, 3600, "v1");
  assert.equal(parts.length, 8);
  assert.equal(parts[0].from, 0);
  assert.equal(parts.at(-1).to, 3600);
  parts.slice(1).forEach((part, i) => assert.equal(part.from, parts[i].to));
  assert.equal(new Set(keys(doc)).size, 8);

  const changed = (index, patch) => {
    const next = scenes.map((s, i) => (i === index ? { ...s, ...patch } : s));
    const now = keys({ ...doc, scenes: next });
    return now.flatMap((key, i) => (key === parts[i].key ? [] : [i]));
  };
  assert.deepEqual(changed(10, { overlay: { headline: "New" } }), [3]);
  // The code of a drawn scene hears its own words, and only those.
  const drawnScene = { custom: { request: "x", code: "x", controls: [] } };
  const withDrawing = (said) =>
    keys({
      ...doc,
      scenes: scenes.map((s, i) => (i === 10 ? { ...s, ...drawnScene } : s)),
      captions: {
        ...doc.captions,
        words: words.map((w) => (w.start_ms === said ? { ...w, end_ms: w.end_ms - 1 } : w)),
      },
    });
  const before = withDrawing(-1);
  assert.deepEqual(
    withDrawing(50_100).flatMap((key, i) => (key === before[i] ? [] : [i])),
    [3]
  );
  // The last scene of a part is still leaving when the next part starts.
  assert.deepEqual(changed(11, { overlay: { headline: "New" } }), [3, 4]);
  assert.deepEqual(changed(10, { visual_prompt: "not on screen" }), []);
  const said = words.map((w, i) => (i === 20 ? { ...w, emphasis: true } : w));
  const now = keys({ ...doc, captions: { ...doc.captions, words: said } });
  assert.deepEqual(
    now.flatMap((key, i) => (key === parts[i].key ? [] : [i])),
    [3]
  );
  // Sounds are mixed in later. The progress bar makes every part its own.
  assert.deepEqual(
    changed(10, {
      sounds: [{ sound: "pop" }],
      silence: { at_ms: 0, for_ms: 500 },
      quiet_exit: true,
    }),
    []
  );
  const logo = { asset_id: "x" };
  assert.ok(keys({ ...doc, logo }).every((key, i) => key !== parts[i].key));
  const bars = { ...doc, progress_bar: true };
  assert.notEqual(splitIntoParts(bars, 3600, "v1")[0].key, splitIntoParts(bars, 3601, "v1")[0].key);
  assert.notEqual(splitIntoParts(doc, 3600, "v2")[0].key, parts[0].key);
});

test("A short export gets its turn between the parts of a long one", async () => {
  const turns = new Turns(1);
  const order = [];
  const work = async (name, parts) => {
    for (let i = 0; i < parts; i += 1) {
      await turns.take(async () => {
        order.push(name);
        await new Promise((resolve) => setTimeout(resolve, 2));
      });
    }
  };
  await Promise.all([work("long", 4), work("short", 1)]);
  assert.deepEqual(order, ["long", "short", "long", "long", "long"]);

  const gone = AbortSignal.abort();
  await assert.rejects(turns.take(async () => "never", gone));
  assert.equal(await turns.take(async () => "next"), "next");
});

/** A scene of three seconds, drawn by this code. */
const drawnBy = (code, controls = []) => ({
  schema_version: "1.0",
  video_id: "01950100-0000-7000-8000-000000000001",
  identity_version_id: "01950100-0000-7000-8000-000000000002",
  canvas: { width: 1080, height: 1920, fps: 30 },
  style_tokens: {
    preset: "editorial_2d",
    surface_color: "#0E1015",
    brand_accent: "#3DA9F4",
    highlight_accent: "#E88B28",
    text_primary: "#F4F5F7",
    font_display: "'Instrument Sans Variable', sans-serif",
    font_body: "'Geist Variable', sans-serif",
  },
  audio: {
    narration_asset_id: "01950100-0000-7000-8000-000000000003",
    bgm_asset_id: null,
    bgm_duck_db: -22,
    target_lufs: -14,
  },
  captions: {
    style: "word_highlight_pill",
    safe_bottom_px: 300,
    words: [{ word: "Water", start_ms: 1000, end_ms: 1600 }],
  },
  scenes: [
    {
      scene_id: "sc_01",
      template: "motion_canvas",
      start_ms: 0,
      duration_ms: 3000,
      narration_segment: "Water",
      visual_prompt: "",
      camera_motion: "static",
      transition_out: "cut",
      custom: { request: "Water", code, controls },
    },
  ],
});

test("A part of a recording is cut to the millisecond, and a thumbnail has the size of its episode", async () => {
  const secret = "test-renderer-secret-32-chars-min";
  const server = createRendererServer({
    port: 0,
    maxConcurrentRenders: 1,
    hmacSecret: secret,
    audioAssetsDir: AUDIO_ASSETS_DIR,
  });
  const dir = await mkdtemp(path.join(os.tmpdir(), "mb-publish-"));
  const recording = path.join(dir, "voice.wav");
  // Silence, then a second of tone from 2 s on.
  await execFileAsync("ffmpeg", [
    ...["-y", "-loglevel", "error", "-f", "lavfi"],
    ...["-i", "aevalsrc=if(between(t\\,2\\,3)\\,0.5*sin(2764*t)\\,0):d=5:s=24000", recording],
  ]);
  const files = http.createServer(async (_, res) => res.end(await readFile(recording)));
  await Promise.all(
    [server, files].map((s) => new Promise((resolve) => s.listen(0, "127.0.0.1", resolve)))
  );
  const ask = async (route, content, key = secret) => {
    const body = Buffer.from(JSON.stringify(content));
    return fetch(`http://127.0.0.1:${server.address().port}${route}`, {
      method: "POST",
      headers: { "x-motivebox-signature": signWebhookHeader(body, key) },
      body,
    });
  };
  const probe = async (file, entries) =>
    (
      await execFileAsync("ffprobe", [
        ...["-v", "error", "-show_entries", entries, "-of", "csv=p=0:nk=1", file],
      ])
    ).stdout.trim();
  try {
    const source_url = `http://127.0.0.1:${files.address().port}/`;
    const cut = { source_url, from_ms: 2000, to_ms: 3000 };
    assert.equal((await ask("/cut", cut, "another-secret-of-32-characters-")).status, 401);
    const part = path.join(dir, "part.mp3");
    const reply = await ask("/cut", cut);
    assert.equal(reply.status, 200);
    await writeFile(part, Buffer.from(await reply.arrayBuffer()));
    assert.ok(Math.abs(Number(await probe(part, "format=duration")) - 1) < 0.06);
    const { stderr } = await execFileAsync("ffmpeg", [
      ...["-hide_banner", "-i", part, "-af", "silencedetect=noise=-30dB:d=0.1", "-f", "null", "-"],
    ]);
    assert.ok(!stderr.includes("silence_start"), "the cut starts and ends with the tone");

    // The first half second of the tone, said again quietly from the same file, takes 1.5 s.
    const joined = path.join(dir, "joined.mp3");
    const spliced = await ask("/splice", {
      ...{ source_url, from_ms: 2000, to_ms: 3000 },
      ...{ take_url: source_url, take_from_ms: 2000, take_to_ms: 2500, take_length_ms: 1500 },
    });
    assert.equal(spliced.status, 200);
    await writeFile(joined, Buffer.from(await spliced.arrayBuffer()));
    assert.ok(Math.abs(Number(await probe(joined, "format=duration")) - 5.5) < 0.06);
    const { stderr: pauses } = await execFileAsync("ffmpeg", [
      ...["-hide_banner", "-i", joined, "-af", "silencedetect=noise=-30dB:d=0.3", "-f", "null", "-"],
    ]);
    const [toneFrom, toneTo] = ["end", "start"].map((edge) =>
      [...pauses.matchAll(new RegExp(`silence_${edge}: ([\\d.]+)`, "g"))].map((m) => Number(m[1]))
    );
    assert.ok(Math.abs(toneFrom[0] - 2) < 0.06, pauses);
    assert.ok(Math.abs(toneTo[1] - 2.5) < 0.06, pauses);
    const atStart = await ask("/splice", {
      ...{ source_url, from_ms: 0, to_ms: 3000 },
      ...{ take_url: source_url, take_from_ms: 2000, take_to_ms: 3000, take_length_ms: 1000 },
    });
    await writeFile(joined, Buffer.from(await atStart.arrayBuffer()));
    assert.ok(Math.abs(Number(await probe(joined, "format=duration")) - 3) < 0.06);

    const scene_document = drawnBy(
      "function draw(t) { return [rect(0, 0, scene.w, scene.h, { fill: 'accent' })]; }"
    );
    const design = {
      scene_id: scene_document.scenes[0].scene_id,
      at_ms: 500,
      text: "Two days later",
      accent_words: "Two",
      layout: "bottom",
    };
    const still = await ask("/still", { scene_document, asset_urls: {}, design });
    assert.equal(
      still.status,
      200,
      await still
        .clone()
        .text()
        .then((t) => t.slice(0, 200))
    );
    const picture = path.join(dir, "still.jpeg");
    await writeFile(picture, Buffer.from(await still.arrayBuffer()));
    const { width, height } = scene_document.canvas;
    assert.equal(await probe(picture, "stream=width,height"), `${width},${height}`);
  } finally {
    server.close();
    files.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("A drawn scene is played, looked at and photographed", async () => {
  const secret = "test-renderer-secret-32-chars-min";
  const server = createRendererServer({
    port: 0,
    maxConcurrentRenders: 1,
    hmacSecret: secret,
    audioAssetsDir: AUDIO_ASSETS_DIR,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const check = async (scene_document, key = secret) => {
    const body = Buffer.from(JSON.stringify({ scene_document, asset_urls: {} }));
    const reply = await fetch(`http://127.0.0.1:${server.address().port}/check`, {
      method: "POST",
      headers: { "x-motivebox-signature": signWebhookHeader(body, key) },
      body,
    });
    return { status: reply.status, ...(await reply.json()) };
  };
  const water =
    'const s = scene.safe; function draw(t) { const k = step(t, 0.2, 2.6); return [rect(0, scene.h * (1 - k * 0.5), scene.w, scene.h, { fill: "accent" }), text(scene.set.a, s.x + s.w / 2, s.y + 200, { size: 90, align: "center", fill: "ink", max: s.w }), ';
  const label = [{ key: "a", label: "Words", kind: "text", value: "Rising water" }];
  try {
    assert.equal((await check(drawnBy("x"), "another-secret-of-32-characters-")).status, 401);
    assert.equal((await check({})).status, 400);
    const good = await check(drawnBy(`${water}]; }`, label));
    assert.deepEqual(good.problems, []);
    assert.equal(good.pictures.length, 6);
    assert.equal(new Set(good.pictures).size, 6, "the scene moves");
    assert.deepEqual([...Buffer.from(good.pictures[0], "base64").subarray(0, 2)], [0xff, 0xd8]);

    const wrong = await check(
      drawnBy(`${water} text("Hidden", 20, scene.h - 60, { size: 20, fill: "bg" })]; }`, label)
    );
    const said = wrong.problems.join("\n");
    for (const expected of [/safe area|captions/, /too small/, /text control/]) {
      assert.match(said, expected);
    }
    const broken = await check(drawnBy("function draw(t) { return [nothing(t)]; }"));
    assert.match(broken.problems.join(), /nothing/);
  } finally {
    server.close();
  }
});

test("A package may be used when its licence allows a film that is sold", () => {
  for (const free of ["MIT", "ISC", "Apache-2.0", "BSD-3-Clause", "(MIT OR GPL-3.0)", "MIT AND ISC"]) {
    assert.equal(isFreeLicense(free), true, free);
  }
  for (const closed of ["GPL-3.0", "CC-BY-NC-4.0", "none given", "MIT AND AGPL-3.0", "SEE LICENSE IN x"]) {
    assert.equal(isFreeLicense(closed), false, closed);
  }
});

const inDir = async (work) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "motivebox-test-"));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test("A scene brings its own tools, and mistakes in it are told with their line", async () => {
  const code = `import { geoPath, geoOrthographic } from "d3-geo";
export default ({ stage }) => {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [scene.w, scene.h];
  stage.append(canvas);
  const ctx = canvas.getContext("2d"), gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) throw new Error("no WebGL");
  return (t) => {
    ctx.fillStyle = "#123";
    ctx.fillRect(0, 0, scene.w, scene.h);
    ctx.fillStyle = "#fa0";
    ctx.beginPath();
    geoPath(geoOrthographic().translate([200 + t * 150, 900]), ctx)({ type: "Sphere" });
    ctx.fill();
    return [disc(t)];
  };
};`;
  const world = "const disc = (t) => circle(500, 300 + t * 60, 90, { fill: \"accent\" });";
  const tools = await inDir((dir) => packTools({ code, world, versions: { "d3-geo": "3.1.0" } }, dir));
  assert.deepEqual(tools.problems, []);
  assert.deepEqual(
    tools.packages.find(({ name }) => name === "d3-geo"),
    { name: "d3-geo", version: "3.1.0", license: "ISC" },
    "a package that is used already keeps its version"
  );
  const asset_id = "0197e6a0-0000-7000-8000-000000000009";
  const play = (code, packed) => {
    const scene_document = drawnBy(code);
    scene_document.world = { brief: "", code: world };
    if (packed) scene_document.scenes[0].custom.tools = { asset_id, packages: [] };
    const link = `data:text/plain;base64,${Buffer.from(packed ?? "").toString("base64")}`;
    return inDir((dir) => checkScene({ scene_document, asset_urls: { [asset_id]: link } }, dir));
  };
  const good = await play(code, tools.code);
  assert.deepEqual(good.problems, []);
  assert.equal(new Set(good.pictures).size, 6, "the scene moves");
  const added = await play(
    'let x = 0;\nexport default () => () => [rect(0, 0, 900, 900, { fill: "ink" }), circle((x += 90), 900, 200, { fill: "accent" })];'
  );
  assert.match(added.problems.join(), /different picture for the same t/);
  const broken = await play("export default () => {\n  return () => nothing();\n};");
  assert.match(broken.problems.join(), /nothing is not defined \(line 2\)/);

  const refused = async (code) => (await inDir((dir) => packTools({ code, world: "", versions: {} }, dir))).problems.join();
  assert.match(await refused("const a = 1;\nexport default ("), /line 2/);
  assert.match(await refused('import x from "https://example.com/x.js";'), /cannot be imported/);
  assert.match(await refused('import x from "../../../etc/passwd";'), /cannot be imported/);
});

test("A scene with its own tools reaches neither the page around it nor the network", async () => {
  const reached = [];
  const outside = http.createServer((req, res) => {
    reached.push(req.url);
    res.setHeader("access-control-allow-origin", "*");
    res.end("{}");
  });
  await new Promise((resolve) => outside.listen(0, "127.0.0.1", resolve));
  const at = `http://127.0.0.1:${outside.address().port}`;
  const tries = {
    page: "parent.document.title",
    storage: "localStorage.length",
    cookie: "document.cookie",
    fetch: `await fetch("${at}/fetch")`,
    picture: `await new Promise((ok, no) => { const i = new Image(); i.onload = i.onerror = (e) => (e.type === "load" ? ok() : no()); i.src = "${at}/picture"; })`,
    module: `await import(["${at}/module.js"][0])`,
    call: 'new RTCPeerConnection()',
  };
  const code = `export default async ({ stage }) => {
    const open = [];
    ${Object.entries(tries).map(([name, code]) => `try { ${code}; open.push("${name}"); } catch {}`).join("\n")}
    navigator.sendBeacon("${at}/beacon");
    const frame = document.createElement("iframe");
    frame.src = "${at}/frame";
    stage.append(frame);
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (open.length > 0) throw new Error("open: " + open);
    location.href = "${at}/away";
    await new Promise(() => {});
  };`;
  try {
    const { problems } = await inDir((dir) =>
      checkScene({ scene_document: drawnBy(code), asset_urls: {} }, dir)
    );
    assert.match(problems.join(), /it left its own page/);
    assert.deepEqual(reached, []);
  } finally {
    outside.close();
  }
});

test("Numbers are written out in Indonesian without moving a word", () => {
  const said = (text) => {
    const words = spellNumbers(text.split(" "));
    assert.equal(words.length, text.split(" ").length);
    return words.filter(Boolean).join(" ");
  };
  assert.equal(said("Rp 1.250.000, naik 12,5%"), "satu juta dua ratus lima puluh ribu rupiah, naik dua belas koma lima persen");
  assert.equal(said("Rp5 juta di 2024."), "lima juta rupiah di dua ribu dua puluh empat.");
  assert.equal(said("Suhunya -3°C selama 5-10 menit"), "Suhunya minus tiga derajat celsius selama lima sampai sepuluh menit");
  assert.equal(said("11 dari 1.001, telepon 0812"), "sebelas dari seribu satu, telepon nol delapan satu dua");
  assert.equal(said("G20 dan 4K"), "G20 dan 4K");
});

test("A long text is cut into sentences, and a word that cannot be said keeps its place", () => {
  const words = `${"kata ".repeat(70)}akhir. Lalu selesai.`.split(" ");
  const pieces = piecesOf(words);
  assert.deepEqual(pieces.flat(), words);
  assert.ok(pieces.every((piece) => piece.join(" ").length <= 230));
  const index = new Int32Array(65536).fill(-1);
  for (let i = 32; i < 127; i += 1) index[i] = i;
  const { ids, starts } = spell(["Halo", "😱", "dunia"], "id", index);
  assert.equal(String.fromCharCode(...[...ids].map(Number)), "<id>Halo dunia.</id>");
  assert.deepEqual(starts, [4, 8, 9]);
});

test("Words are found where the voice looks at them", () => {
  // Five letters, each looked at for two steps, with a glance ahead that has to be ignored.
  const weights = new Float32Array(10 * 5).fill(0.01);
  for (let step = 0; step < 10; step += 1) weights[step * 5 + Math.floor(step / 2)] = 0.9;
  weights[1 * 5 + 4] = 0.95;
  const path = followText(weights, 10, 5);
  assert.deepEqual(path, [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.deepEqual(wordSteps(path, [0, 2, 4]), [0, 4, 8]);
});

test("The built-in voice speaks over HTTP and says when each word is spoken", async () => {
  const secret = "speech-secret-of-at-least-32-characters";
  const server = createRendererServer({ port: 0, maxConcurrentRenders: 1, hmacSecret: secret, audioAssetsDir: "" });
  await new Promise((resolve) => server.listen(0, resolve));
  const say = (request) => {
    const body = Buffer.from(JSON.stringify(request));
    return fetch(`http://127.0.0.1:${server.address().port}/speak`, {
      method: "POST",
      headers: { "x-motivebox-signature": signWebhookHeader(body, secret) },
      body,
    });
  };
  try {
    const resp = await say({ text: "Halo, ini suara gratis.", language: "id", voice: "m1" });
    assert.equal(resp.status, 200);
    const { audio_base64, duration_ms, words } = await resp.json();
    assert.ok(Buffer.from(audio_base64, "base64").length > 10_000);
    assert.ok(duration_ms > 1000 && duration_ms < 5000, String(duration_ms));
    assert.deepEqual(words.map((w) => w.word), ["Halo,", "ini", "suara", "gratis."]);
    assert.ok(words.every((w) => w.end_ms > w.start_ms && w.end_ms <= duration_ms));
    // Two characters and what happens between them, in one recording.
    const talk = await say({
      language: "id",
      text: "",
      voice: "",
      lines: [
        { text: "Halo Bimo.", voice: "f2", speed: 1.05, pitch: 3, pause_ms: 0 },
        { text: "Halo juga.", voice: "m2", speed: 1.05, pitch: -3, pause_ms: 1500 },
      ],
    });
    assert.equal(talk.status, 200);
    const spoken = await talk.json();
    assert.deepEqual(spoken.words.map((w) => w.word), ["Halo", "Bimo.", "Halo", "juga."]);
    assert.ok(spoken.words[2].start_ms - spoken.words[1].end_ms >= 1500);
    assert.equal((await say({ text: "... !", language: "id", voice: "m1" })).status, 422);
  } finally {
    server.close();
  }
});
