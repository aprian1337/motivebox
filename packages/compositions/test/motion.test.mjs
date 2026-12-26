import assert from "node:assert/strict";
import test from "node:test";
import {
  bgmDuckDbToPreviewVolume,
  calculateDurationInFrames,
  calculateWcagContrast,
  formatAnimatedStat,
  getReadableInk,
  isCaptionsHiddenAtMs,
  mixHex,
  parseStatValue,
  playedScenes,
  resolveActiveCaptionWindow,
  resolveCameraTransform,
  shotStart,
  shotsOf,
  sceneTokens,
  splitComparisonPair,
} from "../dist/motion.js";
import { existsSync } from "node:fs";
import { loudnessOf, makeSound, SOUND_LOUDNESS_DB, wavOf } from "../dist/madeSound.js";
import { SOUND_LIBRARY } from "../dist/soundLibrary.js";
import { librarySound, silencesOf, soundCue, soundCues } from "../dist/sounds.js";
import { momentLook, momentMs } from "../dist/moments.js";
import { fitFontSize } from "../dist/layout.js";

test("calculateDurationInFrames matches exact fps and furthest scene end", () => {
  const frames = calculateDurationInFrames({
    schema_version: "1.0",
    video_id: "01950100-0000-7000-8000-000000000001",
    identity_version_id: "01950100-0000-7000-8000-000000000002",
    canvas: { width: 1080, height: 1920, fps: 30 },
    style_tokens: {
      preset: "editorial_2d",
      surface_color: "#0C0E12",
      brand_accent: "#3DA9F4",
      highlight_accent: "#3DC2E6",
      text_primary: "#EEF2F6",
      font_display: "Instrument Sans",
      font_body: "Geist",
    },
    audio: {
      narration_asset_id: "01950100-0000-7000-8000-000000000003",
      bgm_asset_id: null,
      bgm_duck_db: -22,
      target_lufs: -14,
    },
    captions: { style: "word_highlight_pill", safe_bottom_px: 300, words: [] },
    scenes: [
      {
        scene_id: "sc_01",
        template: "hook_title_card",
        start_ms: 0,
        duration_ms: 2500,
        narration_segment: "Hook",
        visual_prompt: "Backdrop",
        camera_motion: "slow_push_in",
        transition_out: "crossfade",
      },
      {
        scene_id: "sc_02",
        template: "outro_cta",
        start_ms: 2500,
        duration_ms: 3500,
        narration_segment: "Outro",
        visual_prompt: "Outro",
        camera_motion: "static",
        transition_out: "cut",
      },
    ],
  });

  assert.equal(frames, 180); // 6000ms @ 30fps
});

test("resolveActiveCaptionWindow highlights Bahasa Indonesia word cue within 4-word line", () => {
  const words = [
    { word: "Kenapa", start_ms: 100, end_ms: 400 },
    { word: "otot", start_ms: 450, end_ms: 750 },
    { word: "terasa", start_ms: 800, end_ms: 1150 },
    { word: "pegal", start_ms: 1200, end_ms: 1550 },
    { word: "setelah", start_ms: 1650, end_ms: 2050 },
    { word: "latihan?", start_ms: 2100, end_ms: 2500 },
  ];

  const firstLine = resolveActiveCaptionWindow(words, 900, 4);
  assert.ok(firstLine);
  assert.equal(firstLine.words.length, 4);
  assert.equal(firstLine.activeIndex, 2);
  assert.equal(firstLine.words[2].word, "terasa");

  const secondLine = resolveActiveCaptionWindow(words, 2200, 4);
  assert.ok(secondLine);
  assert.equal(secondLine.words.length, 2);
  assert.equal(secondLine.activeIndex, 1);
  assert.equal(secondLine.words[1].word, "latihan?");

  assert.equal(resolveActiveCaptionWindow(words, 5000, 4), null);
});

test("parseStatValue and formatAnimatedStat handle percentages, multipliers, and Indonesian Rupiah", () => {
  const pct = parseStatValue("85%");
  assert.equal(pct.targetNumber, 85);
  assert.equal(formatAnimatedStat(pct, 1), "85%");

  const mult = parseStatValue("3.5x");
  assert.equal(mult.decimals, 1);
  assert.equal(formatAnimatedStat(mult, 1), "3.5x");

  const idr = parseStatValue("Rp 18.000");
  assert.equal(idr.targetNumber, 18000);
  assert.equal(idr.prefix, "Rp ");
});

test("resolveCameraTransform and splitComparisonPair behave deterministically", () => {
  assert.equal(resolveCameraTransform("slow_push_in", 0), "scale(1.0000) translate(0%, 0%)");
  assert.equal(resolveCameraTransform("slow_push_in", 1), "scale(1.0800) translate(0%, 0%)");

  // A 3D transform would give every still its own full-size GPU layers and crash phones.
  for (const motion of ["static", "slow_push_in", "slow_pull_out", "pan_left", "pan_right"]) {
    assert.doesNotMatch(resolveCameraTransform(motion, 0.5), /3d|translateZ/i);
  }

  const pair = splitComparisonPair({
    scene_id: "sc_cmp",
    template: "split_compare",
    start_ms: 0,
    duration_ms: 3000,
    narration_segment: "Compare",
    visual_prompt: "Split",
    camera_motion: "static",
    transition_out: "cut",
    overlay: { headline: "Asam Laktat vs Micro-Tear Otot" },
  });
  assert.deepEqual(pair, { left: "Asam Laktat", right: "Micro-Tear Otot" });
});

test("getReadableInk enforces WCAG AA/AAA ink contrast on dark and light Motive Cerulean fills", () => {
  assert.equal(getReadableInk("#3DA9F4"), "#07121C");
  assert.equal(getReadableInk("#3DC2E6"), "#07121C");
  assert.equal(getReadableInk("#0B6BB0"), "#FFFFFF");
  assert.equal(getReadableInk("#0A7592"), "#FFFFFF");
  assert.equal(getReadableInk("#0C0E12"), "#FFFFFF");
  assert.equal(getReadableInk("#EEF2F6"), "#07121C");
  assert.equal(getReadableInk("invalid"), "#FFFFFF");
});

test("calculateWcagContrast, isCaptionsHiddenAtMs, and bgmDuckDbToPreviewVolume work deterministically", () => {
  assert.ok(calculateWcagContrast("#EEF2F6", "#0C0E12") > 15);
  assert.ok(calculateWcagContrast("#07121C", "#3DA9F4") > 7.0);

  const scenes = [
    {
      scene_id: "sc_01",
      template: "hook_title_card",
      start_ms: 0,
      duration_ms: 2000,
      narration_segment: "Hook",
      visual_prompt: "Bg",
      camera_motion: "static",
      transition_out: "cut",
      hide_captions: true,
    },
    {
      scene_id: "sc_02",
      template: "character_explain",
      start_ms: 2000,
      duration_ms: 2000,
      narration_segment: "Body",
      visual_prompt: "Bg",
      camera_motion: "static",
      transition_out: "cut",
      hide_captions: false,
    },
  ];
  assert.equal(isCaptionsHiddenAtMs(scenes, 500), true);
  assert.equal(isCaptionsHiddenAtMs(scenes, 2500), false);

  const vol = bgmDuckDbToPreviewVolume(-22);
  assert.ok(vol > 0.05 && vol < 0.1);
  assert.equal(bgmDuckDbToPreviewVolume(-60), 0.03);
});

test("caption lines restart at sentence ends", () => {
  const words = ["It", "heals.", "Then", "it", "grows"].map((word, i) => ({
    word,
    start_ms: i * 100,
    end_ms: i * 100 + 90,
  }));
  const line = (ms) => resolveActiveCaptionWindow(words, ms, 4);
  assert.deepEqual(
    line(50).words.map((w) => w.word),
    ["It", "heals."]
  );
  assert.deepEqual(
    line(250).words.map((w) => w.word),
    ["Then", "it", "grows"]
  );
  assert.equal(line(350).activeIndex, 1);
});

test("two characters never share a caption", () => {
  const words = ["Come", "here", "Not", "me"].map((word, i) => ({
    word,
    start_ms: i * 300,
    end_ms: i * 300 + 280,
    speaker: i < 2 ? "Kiki" : "Bimo",
  }));
  const shown = (ms) => resolveActiveCaptionWindow(words, ms, 4).words.map((w) => w.word);
  assert.deepEqual(shown(100), ["Come", "here"]);
  assert.deepEqual(shown(1000), ["Not", "me"]);
});

test("fitFontSize shrinks long text to its box and respects the minimum", () => {
  const box = { width: 900, height: 400 };
  const short = fitFontSize("Short line", box, { min: 40, max: 160 });
  const long = fitFontSize("A much longer headline that has to wrap over several lines", box, {
    min: 40,
    max: 160,
  });
  assert.ok(short > long && long >= 40);
  assert.equal(fitFontSize("x".repeat(400), box, { min: 40, max: 160 }), 40);
});

test("mixHex blends colours and leaves invalid input alone", () => {
  assert.equal(mixHex("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mixHex("red", "#ffffff", 0.5), "red");
});

test("shots share a scene evenly and leave no gap", () => {
  const clip = (id) => ({ asset_id: id, duration_ms: 5000 });
  assert.deepEqual(shotsOf({ more_shots: [clip("b")] }), [], "further shots need a first one");
  const shots = shotsOf({ background_clip: clip("a"), more_shots: [clip("b"), clip("c")] });
  assert.deepEqual(
    shots.map((s) => s.asset_id),
    ["a", "b", "c"]
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => shotStart(100, 3, i)),
    [0, 33, 67, 100]
  );
});

test("sounds play where the scene is, and a transition can be silent", () => {
  const scene = (start_ms, more) => ({
    start_ms,
    duration_ms: 2000,
    transition_out: "crossfade",
    ...more,
  });
  const scenes = [
    scene(0, {
      sounds: [
        { sound: "bell", at_ms: 500, level_db: -4 },
        { sound: "pop", at_ms: 2500 },
      ],
    }),
    scene(2000, { quiet_exit: true, sounds: [{ sound: "impact" }] }),
    scene(4000),
  ];
  const heard = (words) =>
    soundCues({ scenes, captions: { words } }).map(({ sound, at_ms, level_db }) => [
      sound,
      at_ms,
      level_db - librarySound(sound).gain_db,
    ]);
  const alone = [
    ["bell", 500, -4],
    ["swell", 1820, -10],
    ["impact", 2000, -10],
  ];
  assert.deepEqual(heard([]), alone);
  // It makes room for a word.
  alone[0][2] = -7;
  assert.deepEqual(heard([{ word: "one", start_ms: 600, end_ms: 900 }]), alone);
  assert.ok(SOUND_LIBRARY.length > 1000);
  for (const { file } of SOUND_LIBRARY) {
    for (const dir of ["assets/audio/sfx", "apps/studio/public/audio/sfx"]) {
      assert.ok(existsSync(new URL(`../../../${dir}/${file}`, import.meta.url)), `${dir}/${file}`);
    }
  }
});

test("a sound can be shifted, cut and computed", () => {
  const whole = librarySound("real_rain_1").ms;
  assert.equal(soundCue({ sound: "real_rain_1", speed_pct: 200 }).length_ms, whole / 2);
  const bed = soundCue({ sound: "real_rain_1", length_ms: 3000 });
  assert.deepEqual([bed.length_ms, bed.fade_ms], [3000, 400]);
  assert.equal(soundCue({ sound: "nobody_has_this" }), null);

  const layers = [
    { wave: "sine", from_hz: 880, to_hz: 440, length_ms: 400 },
    { wave: "noise", from_hz: 2000, to_hz: 500, at_ms: 100, length_ms: 500, level_pct: 40 },
  ];
  const cue = soundCue({ sound: "glass_whale", layers });
  assert.deepEqual([cue.file, cue.length_ms], [undefined, 600]);
  const made = makeSound(layers);
  assert.ok(Math.abs(loudnessOf(made) - SOUND_LOUDNESS_DB) < 0.5, "as loud as the library");
  assert.deepEqual(made, makeSound(layers));
  assert.equal(wavOf(made).length, 44 + made.length * 2);
});

test("a scene with swapped colors stays readable", () => {
  const tokens = {
    surface_color: "#0C0E12",
    text_primary: "#EEF2F6",
    brand_accent: "#FFE94A",
    highlight_accent: "#0B6BB0",
  };
  const swapped = sceneTokens({ inverted: true }, tokens);
  assert.equal(swapped.surface_color, "#EEF2F6");
  assert.equal(swapped.text_primary, "#0C0E12");
  assert.equal(swapped.highlight_accent, "#0B6BB0", "a readable accent stays");
  assert.ok(calculateWcagContrast(swapped.brand_accent, swapped.surface_color) >= 3);
});

test("a moment follows its word, sounds once and settles", () => {
  const words = ["Its", "heart", "stops.", "Then", "it", "runs."].map((word, i) => ({
    word,
    start_ms: i * 500,
    end_ms: i * 500 + 400,
  }));
  const scene = { start_ms: 1500, duration_ms: 1500, moment: { word: 1, effect: "freeze" } };
  assert.equal(momentMs(scene, words), 500);
  assert.equal(momentMs({ ...scene, moment: { word: 40, effect: "punch" } }, words), 1000);
  assert.equal(momentMs({ ...scene, start_ms: 9000 }, words), null);
  const heard = (extra) =>
    soundCues({
      captions: { words },
      scenes: [{ transition_out: "cut", ...scene, ...extra }],
    }).map(({ sound, at_ms }) => [sound, at_ms]);
  assert.deepEqual(heard({}), [["impact", 2000]]);
  assert.deepEqual(heard({ moment: { word: 1, effect: "freeze", quiet: true } }), []);
  assert.deepEqual(heard({ sounds: [{ sound: "bell", at_ms: 400 }] }), [["bell", 1900]]);

  assert.deepEqual(momentLook("freeze", 15, 14, 30, 1080), {});
  const stopped = momentLook("freeze", 15, 40, 30, 1080);
  assert.equal(stopped.freezeAt, 15);
  assert.match(stopped.filter, /grayscale\(1\.000\)/);
  const closer = momentLook("punch", 15, 40, 30, 1080);
  assert.equal(closer.transform, "translate(0.00px, 0) scale(1.1600)");
  assert.equal(closer.filter, undefined);
});

test("A scene that draws its own start needs no transition before it", () => {
  const scenes = [
    { scene_id: "a", transition_out: "whip" },
    {
      scene_id: "b",
      transition_out: "iris",
      custom: { code: "const old = before({ length: 1 });" },
    },
    { scene_id: "c", transition_out: "cut", custom: { code: "const beforehand = 1;" } },
  ];
  assert.deepEqual(
    playedScenes(scenes).map((s) => s.transition_out),
    ["cut", "iris", "cut"]
  );
});
