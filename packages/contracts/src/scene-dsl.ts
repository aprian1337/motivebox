/* Auto-generated from Rust SceneDocumentV1 via schemars. Do not edit manually. */

export type CaptionPosition = "bottom" | "center" | "top";
export type CaptionStyle =
  | ("word_highlight_pill" | "clean_subtitle_bar" | "kinetic_pop")
  | "karaoke_fill"
  | "word_by_word"
  | "marker_swipe"
  | "bold_impact"
  | "soft_cinema";
export type Direction =
  | "explainer"
  | "documentary"
  | "case_file"
  | "quick_cuts"
  | "story"
  | "numbers"
  | "first_person"
  | "versus"
  | "through_time"
  | "countdown";
export type FootageLook = "warm" | "cool" | "vivid" | "film" | "mono";
export type LogoCorner = "top_left" | "top_right";
export type CameraMotion = "static" | "slow_push_in" | "slow_pull_out" | "pan_left" | "pan_right";
export type CharacterPosition = "bottom_center" | "bottom_left" | "bottom_right" | "center_stage";
export type ControlKind = ("text" | "number") | "color";
/**
 * What the picture does on the word that matters.
 */
export type MomentEffect = "freeze" | "drain" | "punch";
export type MotionEnterKind = "fade" | "pop" | "slide_up" | "slide_left" | "draw_stroke" | "scale_in";
export type MotionElementKind = "rect" | "circle" | "ellipse" | "line" | "path" | "text" | "progress_ring";
export type MotionLoopKind = "none" | "float" | "pulse" | "breathe" | "spin";
/**
 * How the scene planner meant a scene to be seen, before anybody made it.
 */
export type ShownAs = "camera" | "drawing" | "mixed";
export type SoundWave = "sine" | "triangle" | "square" | "saw" | "noise";
export type SceneTemplate =
  | "hook_title_card"
  | "character_explain"
  | "split_compare"
  | "kinetic_stat_callout"
  | "illustrated_pan"
  | "outro_cta"
  | "motion_canvas";
export type TransitionKind =
  | ("cut" | "crossfade" | "soft_wipe_left" | "soft_wipe_up")
  | "slide_left"
  | "slide_up"
  | "zoom_through"
  | "whip"
  | "iris"
  | "flash"
  | "defocus"
  | "film_burn";
/**
 * What stands behind a layout.
 */
export type Backdrop =
  | "plain"
  | "arc"
  | "grid"
  | "dots"
  | "hills"
  | "horizon"
  | "rays"
  | "waves"
  | "blobs"
  | "stripes"
  | "stars"
  | "rings"
  | "checks"
  | "beams";
export type VisualStylePreset = "editorial_2d" | "clean_motion_graphics" | "paper_cutout" | "cinematic_illustration";
/**
 * What lies over the whole picture, as on film or on paper.
 */
export type Texture = "none" | "grain" | "paper" | "halftone" | "scanlines" | "dust" | "vignette";

export interface SceneDocumentV1 {
  audio: AudioSpec;
  canvas: CanvasSpec;
  captions: CaptionTrack;
  /**
   * How the scenes were directed. Absent in documents from before there was a choice.
   */
  direction?: Direction | null;
  /**
   * Gives clips and photos from different cameras the same colors.
   */
  footage_look?: FootageLook | null;
  identity_version_id: string;
  /**
   * The creator's own mark, on every scene.
   */
  logo?: Logo | null;
  /**
   * A thin line that fills up while the episode plays.
   */
  progress_bar?: boolean;
  /**
   * @minItems 1
   * @maxItems 240
   */
  scenes: [SceneSpec, ...SceneSpec[]];
  schema_version: string;
  style_tokens: StyleTokens;
  video_id: string;
  /**
   * What the scenes that AI drew have in common.
   */
  world?: World | null;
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
  /**
   * The character who says it in a story. Absent for the narrator.
   */
  speaker?: string | null;
  start_ms: number;
  word: string;
}
/**
 * Both corners are at the top: apps cover the bottom of an upright video with their own buttons.
 */
export interface Logo {
  asset_id: string;
  corner?: LogoCorner & string;
  opacity_pct: number;
  /**
   * Its longest side, in percent of the short side of the video.
   */
  size_pct: number;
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
   * Swaps the background and the text color, for a scene that should stand out.
   */
  inverted?: boolean;
  /**
   * The word on which the picture reacts.
   */
  moment?: SceneMoment | null;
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
  /**
   * Leaves without the sound that belongs to `transition_out`.
   */
  quiet_exit?: boolean;
  scene_id: string;
  /**
   * Absent when the layout with its words is enough.
   */
  shown_as?: ShownAs | null;
  /**
   * Where the music holds its breath.
   */
  silence?: Silence | null;
  /**
   * What is heard besides the voice and the music.
   */
  sounds?: SceneSound[];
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
   * JavaScript with a function `draw(t)`, or a module that exports a function which returns it.
   */
  code: string;
  /**
   * What the creator can change without asking anybody.
   */
  controls?: SceneControl[];
  /**
   * What can be heard in it, for whoever lays the sounds.
   */
  happens?: Happening[];
  /**
   * Drawn on top of the footage of the scene, which stays visible behind it.
   */
  over?: boolean;
  /**
   * What the creator asked for.
   */
  request: string;
  /**
   * The packages that the code imports, together with those of the world.
   */
  tools?: SceneTools | null;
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
 * Something that the picture does at one instant.
 */
export interface Happening {
  at_ms: number;
  what: string;
}
/**
 * npm packages in one file, exactly as they were when the scene was made.
 */
export interface SceneTools {
  asset_id: string;
  /**
   * @maxItems 200
   */
  packages: ToolPackage[];
}
export interface ToolPackage {
  /**
   * As the package states it, such as `MIT`.
   */
  license: string;
  name: string;
  version: string;
}
export interface SceneMoment {
  effect: MomentEffect;
  /**
   * Without the sound that belongs to the effect.
   */
  quiet?: boolean;
  /**
   * Which word of the scene, counted from 0. A new recording moves the moment along with it.
   */
  word: number;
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
/**
 * A stretch of a scene in which the music stops, for the word after it.
 */
export interface Silence {
  /**
   * Counted from the start of the scene.
   */
  at_ms: number;
  for_ms: number;
}
/**
 * A sound that is heard once while a scene plays.
 */
export interface SceneSound {
  /**
   * Counted from the start of the scene. A sound that starts after its end is not heard.
   */
  at_ms?: number;
  /**
   * Computed from these instead of taken from the library.
   *
   * @maxItems 12
   */
  layers?:
    | []
    | [SoundLayer]
    | [SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer]
    | [SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer, SoundLayer]
    | [
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer
      ]
    | [
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer
      ]
    | [
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer,
        SoundLayer
      ];
  /**
   * Fades out after this time instead of playing to its end.
   */
  length_ms?: number | null;
  /**
   * At 0 it is as loud as the voice.
   */
  level_db?: number;
  /**
   * A sound of the library, or any name when it has `layers`.
   */
  sound: string;
  /**
   * Higher and shorter above 100, deeper and longer below.
   */
  speed_pct?: number | null;
}
/**
 * One voice of a computed sound. It rises for `attack_ms` and dies away until its end.
 */
export interface SoundLayer {
  at_ms?: number;
  attack_ms?: number;
  /**
   * It glides from here to `to_hz`. For noise this is where most of it lies.
   */
  from_hz: number;
  length_ms: number;
  level_pct?: number;
  to_hz: number;
  wave: SoundWave;
}
export interface StyleTokens {
  /**
   * How things are drawn in this look, in words, for whoever draws a scene.
   */
  art?: string | null;
  /**
   * Absent means the one that belongs to the preset.
   */
  backdrop?: Backdrop | null;
  brand_accent: string;
  font_body: string;
  font_display: string;
  highlight_accent: string;
  preset: VisualStylePreset;
  surface_color: string;
  text_primary: string;
  texture?: Texture | null;
}
/**
 * The place, the light and the subject that come back in every drawn scene of an episode, so that they look like one film. The code never runs here, only in the sandbox of the scenes.
 */
export interface World {
  /**
   * In words: what the film looks like and who or what is in it.
   */
  brief: string;
  /**
   * JavaScript functions that the code of every scene can call. Empty until it is written.
   */
  code?: string;
  /**
   * The packages that the code imports.
   */
  tools?: SceneTools | null;
}
