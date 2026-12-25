/* Auto-generated from Rust SceneDocumentV1 via schemars. Do not edit manually. */

export type CaptionPosition = "bottom" | "center" | "top";
export type CaptionStyle = "word_highlight_pill" | "clean_subtitle_bar" | "kinetic_pop";
export type Direction = "explainer" | "documentary" | "case_file" | "quick_cuts" | "story" | "numbers";
export type CameraMotion = "static" | "slow_push_in" | "slow_pull_out" | "pan_left" | "pan_right";
export type CharacterPosition = "bottom_center" | "bottom_left" | "bottom_right" | "center_stage";
export type ControlKind = ("text" | "number") | "color";
export type MotionEnterKind = "fade" | "pop" | "slide_up" | "slide_left" | "draw_stroke" | "scale_in";
export type MotionElementKind = "rect" | "circle" | "ellipse" | "line" | "path" | "text" | "progress_ring";
export type MotionLoopKind = "none" | "float" | "pulse" | "breathe" | "spin";
export type SceneTemplate =
  | "hook_title_card"
  | "character_explain"
  | "split_compare"
  | "kinetic_stat_callout"
  | "illustrated_pan"
  | "outro_cta"
  | "motion_canvas";
export type TransitionKind = "cut" | "crossfade" | "soft_wipe_left" | "soft_wipe_up";
export type VisualStylePreset = "editorial_2d" | "clean_motion_graphics" | "paper_cutout" | "cinematic_illustration";

export interface SceneDocumentV1 {
  audio: AudioSpec;
  canvas: CanvasSpec;
  captions: CaptionTrack;
  /**
   * How the scenes were directed. Absent in documents from before there was a choice.
   */
  direction?: Direction | null;
  identity_version_id: string;
  /**
   * @minItems 1
   * @maxItems 240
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
  /**
   * Takes the place of the drawing while it is set.
   */
  background_clip?: BackgroundClip | null;
  camera_motion: CameraMotion;
  /**
   * The title of the chapter that starts with this scene.
   */
  chapter?: string | null;
  character_layer?: CharacterLayer | null;
  /**
   * Drawn for this scene alone, in place of its template and its character.
   */
  custom?: CustomScene | null;
  duration_ms: number;
  /**
   * Shows the picture between the title and the captions, with more of its width, instead of filling an upright screen with its middle.
   */
  framed?: boolean;
  hide_captions?: boolean;
  /**
   * Up to 4 shots after `background_clip`. All of them share the time of the scene evenly.
   */
  more_shots?: BackgroundClip[];
  /**
   * @maxItems 24
   */
  motion_elements?: MotionElement[];
  narration_segment: string;
  overlay?: SceneOverlay | null;
  scene_id: string;
  start_ms: number;
  template: SceneTemplate;
  transition_out: TransitionKind;
  visual_prompt: string;
}
/**
 * A silent video clip or a photo that fills the frame behind a scene. A clip plays again when it is shorter than its time.
 */
export interface BackgroundClip {
  asset_id: string;
  duration_ms: number;
  /**
   * Filmed with a camera. Type on it is white over a dark shade, whatever colors the episode has.
   */
  filmed?: boolean;
  /**
   * Where in the clip the scene starts.
   */
  start_ms?: number;
  /**
   * A photo. It has no length of its own, so `duration_ms` and `start_ms` mean nothing.
   */
  still?: boolean;
}
export interface CharacterLayer {
  character_id: string;
  expression: string;
  position: CharacterPosition;
  sprite_asset_id: string;
}
/**
 * Takes the place of the layout of a scene while it is set.
 */
export interface CustomScene {
  /**
   * JavaScript with a function `draw(t)`.
   */
  code: string;
  /**
   * What the creator can change without asking anybody.
   */
  controls?: SceneControl[];
  /**
   * What the creator asked for.
   */
  request: string;
}
export interface SceneControl {
  /**
   * The name the code reads it by, as `scene.set.key`.
   */
  key: string;
  kind: ControlKind;
  label: string;
  value: string;
}
/**
 * Safe, LLM-authored declarative vector & motion graphic primitive evaluated deterministically by Remotion (`useCurrentFrame()` / `spring()` / `interpolate()`) in a normalized 0..1000 stage.
 */
export interface MotionElement {
  delay_ms?: number;
  duration_ms?: number;
  enter?: MotionEnterKind & string;
  fill?: string | null;
  font_size?: number | null;
  height?: number | null;
  id: string;
  kind: MotionElementKind;
  loop_motion?: MotionLoopKind & string;
  opacity_pct?: number | null;
  path_d?: string | null;
  progress_pct?: number | null;
  radius?: number | null;
  stroke?: string | null;
  stroke_width?: number | null;
  text?: string | null;
  width?: number | null;
  x?: number;
  x2?: number | null;
  y?: number;
  y2?: number | null;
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
