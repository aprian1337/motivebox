import type { MotionElement, SceneDocumentV1 } from "@motivebox/contracts";
import { LOOKS } from "./looks.js";

const DUMBBELL: MotionElement[] = [
  { id: "floor", kind: "line", x: 80, y: 760, x2: 920, y2: 760, stroke: "muted", stroke_width: 8, enter: "draw_stroke", duration_ms: 600 },
  { id: "bar", kind: "rect", x: 300, y: 535, width: 400, height: 50, radius: 8, fill: "text_primary", enter: "fade", delay_ms: 100, duration_ms: 250 },
  { id: "left_outer", kind: "rect", x: 160, y: 450, width: 70, height: 220, radius: 14, fill: "brand_accent", enter: "slide_up", delay_ms: 250, duration_ms: 400 },
  { id: "left_inner", kind: "rect", x: 240, y: 370, width: 90, height: 380, radius: 14, fill: "brand_accent", enter: "slide_up", delay_ms: 330, duration_ms: 400 },
  { id: "right_inner", kind: "rect", x: 670, y: 370, width: 90, height: 380, radius: 14, fill: "brand_accent", enter: "slide_up", delay_ms: 410, duration_ms: 400 },
  { id: "right_outer", kind: "rect", x: 770, y: 450, width: 70, height: 220, radius: 14, fill: "brand_accent", enter: "slide_up", delay_ms: 490, duration_ms: 400 },
];

const SORENESS_CURVE: MotionElement[] = [
  { id: "axis", kind: "line", x: 60, y: 820, x2: 940, y2: 820, stroke: "muted", stroke_width: 6, enter: "draw_stroke", duration_ms: 500 },
  { id: "curve", kind: "path", path_d: "M 60 800 C 260 800 340 260 500 260 C 660 260 720 780 940 800", stroke: "text_primary", fill: "none", stroke_width: 16, enter: "draw_stroke", delay_ms: 250, duration_ms: 1100 },
  { id: "peak", kind: "circle", x: 500, y: 260, radius: 34, fill: "brand_accent", enter: "pop", delay_ms: 850, duration_ms: 350 },
];

/** Demo episode shown when motivebox-server is not running. It uses every kind of layout. */
export const STARTER_SCENE_DOCUMENT: SceneDocumentV1 = {
  schema_version: "1.0",
  video_id: "01950100-0000-7000-8000-000000000001",
  identity_version_id: "01950100-0000-7000-8000-000000000002",
  canvas: { width: 1080, height: 1920, fps: 30 },
  style_tokens: LOOKS[1].tokens,
  audio: {
    narration_asset_id: "01950100-0000-7000-8000-000000000010",
    bgm_asset_id: "01950100-0000-7000-8000-000000000011",
    bgm_duck_db: -22,
    target_lufs: -14,
  },
  captions: {
    style: "word_highlight_pill",
    safe_bottom_px: 380,
    words: [
      { word: "Why", start_ms: 120, end_ms: 480 },
      { word: "do", start_ms: 520, end_ms: 820 },
      { word: "muscles", start_ms: 860, end_ms: 1240 },
      { word: "feel", start_ms: 1280, end_ms: 1680 },
      { word: "sore", start_ms: 1740, end_ms: 2020 },
      { word: "two", start_ms: 2060, end_ms: 2380 },
      { word: "days", start_ms: 2420, end_ms: 2820 },
      { word: "later?", start_ms: 2860, end_ms: 3360 },
      { word: "Not", start_ms: 3650, end_ms: 4020 },
      { word: "lactic", start_ms: 4060, end_ms: 4440 },
      { word: "acid,", start_ms: 4480, end_ms: 4960 },
      { word: "but", start_ms: 5040, end_ms: 5360 },
      { word: "tiny", start_ms: 5400, end_ms: 5920 },
      { word: "tears", start_ms: 5960, end_ms: 6380 },
      { word: "that", start_ms: 6420, end_ms: 6680 },
      { word: "strengthen", start_ms: 6720, end_ms: 7340 },
      { word: "your", start_ms: 7380, end_ms: 7780 },
      { word: "muscles.", start_ms: 7820, end_ms: 8400 },
      { word: "It", start_ms: 8700, end_ms: 9280 },
      { word: "peaks", start_ms: 9320, end_ms: 9800 },
      { word: "about", start_ms: 9840, end_ms: 10040 },
      { word: "48", start_ms: 10080, end_ms: 10520 },
      { word: "hours", start_ms: 10560, end_ms: 10940 },
      { word: "in.", start_ms: 10980, end_ms: 11600 },
      { word: "Save", start_ms: 12100, end_ms: 12520 },
      { word: "this", start_ms: 12560, end_ms: 13040 },
      { word: "for", start_ms: 13080, end_ms: 13360 },
      { word: "your", start_ms: 13400, end_ms: 13780 },
      { word: "next", start_ms: 13820, end_ms: 14320 },
      { word: "workout.", start_ms: 14360, end_ms: 15000 },
    ],
  },
  scenes: [
    {
      scene_id: "sc_01",
      template: "hook_title_card",
      start_ms: 0,
      duration_ms: 3500,
      narration_segment: "Why do muscles feel sore two days later?",
      visual_prompt: "A dumbbell resting on the floor, tilted, with two day marks beside it",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "Why are you sore two days later?", stat_value: null, badge: null },
      camera_motion: "slow_push_in",
      transition_out: "soft_wipe_left",
      motion_elements: DUMBBELL,
    },
    {
      scene_id: "sc_02",
      template: "split_compare",
      start_ms: 3500,
      duration_ms: 2460,
      narration_segment: "Not lactic acid, but tiny",
      visual_prompt: "Two claims side by side",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "Myth: Lactic acid vs Fact: Tiny tears", stat_value: null, badge: null },
      camera_motion: "static",
      transition_out: "crossfade",
    },
    {
      scene_id: "sc_03",
      template: "character_explain",
      start_ms: 5960,
      duration_ms: 2640,
      narration_segment: "tears that strengthen your muscles.",
      visual_prompt: "Muscle fibres closing a small gap",
      background_asset_id: null,
      character_layer: {
        character_id: "01950100-0000-7000-8000-000000000020",
        sprite_asset_id: "01950100-0000-7000-8000-000000000021",
        expression: "explaining",
        position: "bottom_center",
      },
      overlay: { headline: "Repair makes the fibre stronger", stat_value: null, badge: null },
      camera_motion: "slow_push_in",
      transition_out: "soft_wipe_up",
    },
    {
      scene_id: "sc_04",
      template: "kinetic_stat_callout",
      start_ms: 8600,
      duration_ms: 3200,
      narration_segment: "It peaks about 48 hours in.",
      visual_prompt: "A soreness curve that rises, peaks at 48 hours and falls",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "is when it peaks", stat_value: "48 hours", badge: null },
      camera_motion: "static",
      transition_out: "crossfade",
      motion_elements: SORENESS_CURVE,
    },
    {
      scene_id: "sc_05",
      template: "outro_cta",
      start_ms: 11800,
      duration_ms: 3400,
      narration_segment: "Save this for your next workout.",
      visual_prompt: "Closing card",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "Save this for your next workout", stat_value: null, badge: null },
      camera_motion: "static",
      transition_out: "cut",
    },
  ],
};

/** Raka's expressions, keyed by the ids the server registers them under. */
export const STARTER_SPRITES: Record<string, string> = {
  explaining: "01950100-0000-7000-8000-000000000021",
  neutral: "01950100-0000-7000-8000-000000000022",
  curious: "01950100-0000-7000-8000-000000000023",
  surprised: "01950100-0000-7000-8000-000000000024",
};

export const STARTER_ASSET_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(STARTER_SPRITES).map(([name, id]) => [id, `/cast/raka-${name}.svg`])
);
