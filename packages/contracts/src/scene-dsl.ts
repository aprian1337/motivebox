/* Auto-generated from Rust SceneDocumentV1 via schemars. Do not edit manually. */

export type CaptionPosition = "bottom" | "center" | "top";
export type CaptionStyle = "word_highlight_pill" | "clean_subtitle_bar" | "kinetic_pop";
export type CameraMotion = "static" | "slow_push_in" | "slow_pull_out" | "pan_left" | "pan_right";
export type CharacterPosition = "bottom_center" | "bottom_left" | "bottom_right" | "center_stage";
export type SceneTemplate =
  "hook_title_card" | "character_explain" | "split_compare" | "kinetic_stat_callout" | "illustrated_pan" | "outro_cta";
export type TransitionKind = "cut" | "crossfade" | "soft_wipe_left" | "soft_wipe_up";
export type VisualStylePreset = "editorial_2d" | "clean_motion_graphics" | "paper_cutout" | "cinematic_illustration";

export interface SceneDocumentV1 {
  audio: AudioSpec;
  canvas: CanvasSpec;
  captions: CaptionTrack;
  identity_version_id: string;
  /**
   * @minItems 1
   * @maxItems 40
   */
  scenes: [SceneSpec, ...SceneSpec[]];
  schema_version: string;
  style_tokens: StyleTokens;
  video_id: string;
}
export interface AudioSpec {
  bgm_asset_id?: string | null;
  bgm_duck_db: number;
  narration_asset_id: string;
  target_lufs: number;
}
export interface CanvasSpec {
  fps: number;
  height: number;
  width: number;
}
export interface CaptionTrack {
  font_scale_pct?: number;
  max_words_per_chunk?: number;
  position?: CaptionPosition & string;
  safe_bottom_px: number;
  style: CaptionStyle;
  words: WordCue[];
}
export interface WordCue {
  emphasis?: boolean;
  end_ms: number;
  start_ms: number;
  word: string;
}
export interface SceneSpec {
  background_asset_id?: string | null;
  camera_motion: CameraMotion;
  character_layer?: CharacterLayer | null;
  duration_ms: number;
  hide_captions?: boolean;
  narration_segment: string;
  overlay?: SceneOverlay | null;
  scene_id: string;
  start_ms: number;
  template: SceneTemplate;
  transition_out: TransitionKind;
  visual_prompt: string;
}
export interface CharacterLayer {
  character_id: string;
  expression: string;
  position: CharacterPosition;
  sprite_asset_id: string;
}
export interface SceneOverlay {
  badge?: string | null;
  headline?: string | null;
  stat_value?: string | null;
}
export interface StyleTokens {
  brand_accent: string;
  font_body: string;
  font_display: string;
  highlight_accent: string;
  preset: VisualStylePreset;
  surface_color: string;
  text_primary: string;
}
