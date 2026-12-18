import assert from "node:assert/strict";
import test from "node:test";
import { validateSceneDocumentV1 } from "../dist/src/index.js";

const validSceneDoc = {
  schema_version: "1.0",
  video_id: "01950100-0000-7000-8000-000000000001",
  identity_version_id: "01950100-0000-7000-8000-000000000002",
  canvas: { width: 1080, height: 1920, fps: 30 },
  style_tokens: {
    preset: "editorial_2d",
    surface_color: "#FAF9F6",
    brand_accent: "#2850E8",
    highlight_accent: "#E88B28",
    text_primary: "#141518",
    font_display: "Plus Jakarta Sans",
    font_body: "Inter"
  },
  audio: {
    narration_asset_id: "01950100-0000-7000-8000-000000000003",
    bgm_asset_id: null,
    bgm_duck_db: -18,
    target_lufs: -14
  },
  captions: {
    style: "word_highlight_pill",
    safe_bottom_px: 260,
    words: [
      { word: "Kenapa", start_ms: 0, end_ms: 420 },
      { word: "otot", start_ms: 450, end_ms: 880 }
    ]
  },
  scenes: [
    {
      scene_id: "scene_01",
      template: "hook_title_card",
      start_ms: 0,
      duration_ms: 2500,
      narration_segment: "Kenapa otot terasa pegal dua hari setelah latihan?",
      visual_prompt: "Clean editorial 2D illustration of muscle fibers with subtle cobalt accents",
      background_asset_id: "01950100-0000-7000-8000-000000000004",
      character_layer: null,
      overlay: { headline: "Kenapa otot pegal?", stat_value: null, badge: "FAKTA" },
      camera_motion: "slow_push_in",
      transition_out: "crossfade"
    }
  ]
};

test("validateSceneDocumentV1 accepts a conformant SceneDocumentV1 payload", () => {
  const result = validateSceneDocumentV1(validSceneDoc);
  assert.equal(result.valid, true, `unexpected errors: ${result.errors.join("; ")}`);
});

test("validateSceneDocumentV1 rejects unknown scene template names", () => {
  const broken = structuredClone(validSceneDoc);
  broken.scenes[0].template = "arbitrary_llm_tsx_code";
  const result = validateSceneDocumentV1(broken);
  assert.equal(result.valid, false);
});

test("validateSceneDocumentV1 rejects wrong schema_version, short duration_ms, duplicate scene_id, and unknown fields", () => {
  const badVer = structuredClone(validSceneDoc);
  badVer.schema_version = "2.0";
  assert.equal(validateSceneDocumentV1(badVer).valid, false);

  const shortScene = structuredClone(validSceneDoc);
  shortScene.scenes[0].duration_ms = 250;
  assert.equal(validateSceneDocumentV1(shortScene).valid, false);

  const dupScene = structuredClone(validSceneDoc);
  dupScene.scenes.push({ ...structuredClone(validSceneDoc.scenes[0]), start_ms: 2500 });
  assert.equal(validateSceneDocumentV1(dupScene).valid, false);

  const extraField = structuredClone(validSceneDoc);
  extraField.injected = true;
  assert.equal(validateSceneDocumentV1(extraField).valid, false);
});
