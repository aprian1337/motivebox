use std::collections::HashSet;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::custom_scene::{CustomScene, SceneTools};
use crate::director::Direction;
use crate::domain::WordCue;

pub const SCENE_DOCUMENT_V1_SCHEMA_VERSION: &str = "1.0";
pub const MIN_SCENE_DURATION_MS: u32 = 500;
pub const MAX_SCENES_PER_DOCUMENT: usize = 240;
/// A photo has no length. The document needs a number.
pub const PHOTO_MS: u32 = 5_000;
pub const MAX_AUDIO_DURATION_DRIFT_MS: i64 = 250;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneDocumentV1 {
    #[schemars(regex(pattern = r"^1\.0$"))]
    pub schema_version: String,
    pub video_id: Uuid,
    pub identity_version_id: Uuid,
    pub canvas: CanvasSpec,
    pub style_tokens: StyleTokens,
    pub audio: AudioSpec,
    pub captions: CaptionTrack,
    /// How the scenes were directed. Absent in documents from before there was a choice.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub direction: Option<Direction>,
    /// The creator's own mark, on every scene.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logo: Option<Logo>,
    /// Gives clips and photos from different cameras the same colors.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub footage_look: Option<FootageLook>,
    /// A thin line that fills up while the episode plays.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub progress_bar: bool,
    /// What the scenes that AI drew have in common.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world: Option<World>,
    #[schemars(length(min = 1, max = 240))]
    pub scenes: Vec<SceneSpec>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CanvasSpec {
    #[schemars(range(min = 1))]
    pub width: u32,
    #[schemars(range(min = 1))]
    pub height: u32,
    #[schemars(range(min = 24, max = 60))]
    pub fps: u16,
}

pub const MAX_WORLD_BRIEF_CHARS: usize = 1500;
pub const MAX_WORLD_CODE_CHARS: usize = 40_000;

/// The place, the light and the subject that come back in every drawn scene of an episode, so that
/// they look like one film. The code never runs here, only in the sandbox of the scenes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct World {
    /// In words: what the film looks like and who or what is in it.
    #[schemars(length(max = 1500))]
    pub brief: String,
    /// JavaScript functions that the code of every scene can call. Empty until it is written.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    #[schemars(length(max = 40000))]
    pub code: String,
    /// The packages that the code imports.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tools: Option<SceneTools>,
}

/// What stands behind a layout.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Backdrop {
    Plain,
    Arc,
    Grid,
    Dots,
    Hills,
    Horizon,
    Rays,
    Waves,
    Blobs,
    Stripes,
    Stars,
    Rings,
    Checks,
    Beams,
}

impl Backdrop {
    pub const ALL: [Self; 14] = [
        Self::Plain,
        Self::Arc,
        Self::Grid,
        Self::Dots,
        Self::Hills,
        Self::Horizon,
        Self::Rays,
        Self::Waves,
        Self::Blobs,
        Self::Stripes,
        Self::Stars,
        Self::Rings,
        Self::Checks,
        Self::Beams,
    ];
}

/// What lies over the whole picture, as on film or on paper.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Texture {
    None,
    Grain,
    Paper,
    Halftone,
    Scanlines,
    Dust,
    Vignette,
}

impl Texture {
    pub const ALL: [Self; 7] = [
        Self::None,
        Self::Grain,
        Self::Paper,
        Self::Halftone,
        Self::Scanlines,
        Self::Dust,
        Self::Vignette,
    ];
}

pub const MAX_ART_CHARS: usize = 600;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum VisualStylePreset {
    #[serde(rename = "editorial_2d")]
    Editorial2d,
    CleanMotionGraphics,
    PaperCutout,
    CinematicIllustration,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct StyleTokens {
    pub preset: VisualStylePreset,
    pub surface_color: String,
    pub brand_accent: String,
    pub highlight_accent: String,
    pub text_primary: String,
    pub font_display: String,
    pub font_body: String,
    /// Absent means the one that belongs to the preset.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backdrop: Option<Backdrop>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub texture: Option<Texture>,
    /// How things are drawn in this look, in words, for whoever draws a scene.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(length(max = 600))]
    pub art: Option<String>,
}

impl StyleTokens {
    pub fn check(&self) -> Result<(), &'static str> {
        if self
            .art
            .as_ref()
            .is_some_and(|art| art.chars().count() > MAX_ART_CHARS)
        {
            return Err("describe how things are drawn in at most 600 characters");
        }
        Ok(())
    }
}

#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum LogoCorner {
    TopLeft,
    #[default]
    TopRight,
}

/// Both corners are at the top: apps cover the bottom of an upright video with their own buttons.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Logo {
    pub asset_id: Uuid,
    #[serde(default)]
    pub corner: LogoCorner,
    /// Its longest side, in percent of the short side of the video.
    #[schemars(range(min = 6, max = 30))]
    pub size_pct: u8,
    #[schemars(range(min = 20, max = 100))]
    pub opacity_pct: u8,
}

impl Logo {
    pub fn check(&self) -> Result<(), &'static str> {
        if !(6..=30).contains(&self.size_pct) {
            return Err("a logo takes 6 to 30 percent of the video");
        }
        if !(20..=100).contains(&self.opacity_pct) {
            return Err("a logo is 20 to 100 percent visible");
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum FootageLook {
    Warm,
    Cool,
    Vivid,
    Film,
    Mono,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AudioSpec {
    pub narration_asset_id: Uuid,
    pub bgm_asset_id: Option<Uuid>,
    pub bgm_duck_db: i8,
    pub target_lufs: i8,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CaptionStyle {
    WordHighlightPill,
    CleanSubtitleBar,
    KineticPop,
    /// Words fill with the accent while they are said.
    KaraokeFill,
    /// Words appear one after the other.
    WordByWord,
    /// A marker stroke runs under the word that is said.
    MarkerSwipe,
    /// Large capitals with a hard shadow.
    BoldImpact,
    /// Quiet lines without a box, as in a film.
    SoftCinema,
}

#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum CaptionPosition {
    #[default]
    Bottom,
    Center,
    Top,
}

fn default_max_words_per_chunk() -> u8 {
    4
}

fn default_font_scale_pct() -> u8 {
    100
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CaptionTrack {
    pub style: CaptionStyle,
    pub safe_bottom_px: u16,
    #[serde(default = "default_max_words_per_chunk")]
    #[schemars(range(min = 1, max = 6))]
    pub max_words_per_chunk: u8,
    #[serde(default = "default_font_scale_pct")]
    #[schemars(range(min = 80, max = 130))]
    pub font_scale_pct: u8,
    #[serde(default)]
    pub position: CaptionPosition,
    pub words: Vec<WordCue>,
}

fn default_sound_level_db() -> i8 {
    -10
}

/// A sound that is heard once while a scene plays.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneSound {
    /// A sound of the library, or any name when it has `layers`.
    #[schemars(length(min = 1, max = 60))]
    pub sound: String,
    /// Counted from the start of the scene. A sound that starts after its end is not heard.
    #[serde(default)]
    pub at_ms: u32,
    /// At 0 it is as loud as the voice.
    #[serde(default = "default_sound_level_db")]
    #[schemars(range(min = -30, max = 0))]
    pub level_db: i8,
    /// Higher and shorter above 100, deeper and longer below.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(range(min = 25, max = 400))]
    pub speed_pct: Option<u16>,
    /// Fades out after this time instead of playing to its end.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(range(min = 50, max = 60000))]
    pub length_ms: Option<u32>,
    /// Computed from these instead of taken from the library.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    #[schemars(length(max = 12))]
    pub layers: Vec<SoundLayer>,
}

/// One voice of a computed sound. It rises for `attack_ms` and dies away until its end.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SoundLayer {
    pub wave: SoundWave,
    /// It glides from here to `to_hz`. For noise this is where most of it lies.
    #[schemars(range(min = 20, max = 12000))]
    pub from_hz: u16,
    #[schemars(range(min = 20, max = 12000))]
    pub to_hz: u16,
    #[serde(default)]
    #[schemars(range(max = 10000))]
    pub at_ms: u16,
    #[schemars(range(min = 5, max = 10000))]
    pub length_ms: u16,
    #[serde(default)]
    pub attack_ms: u16,
    #[serde(default = "hundred")]
    #[schemars(range(min = 0, max = 100))]
    pub level_pct: u8,
}

fn hundred() -> u8 {
    100
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SoundWave {
    Sine,
    Triangle,
    Square,
    Saw,
    Noise,
}

pub const MAX_SOUND_LAYERS: usize = 12;
/// Far more than anybody wants to hear. It only protects the exporter.
pub const MAX_SOUNDS_PER_SCENE: usize = 60;
pub const MAX_MOTION_ELEMENTS_PER_SCENE: usize = 24;
/// Shots a scene can have after its first one.
pub const MAX_MORE_SHOTS: usize = 4;

#[derive(Debug, Clone, Copy, PartialEq, Hash, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum SceneTemplate {
    HookTitleCard,
    CharacterExplain,
    SplitCompare,
    KineticStatCallout,
    IllustratedPan,
    OutroCta,
    MotionCanvas,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum MotionElementKind {
    Rect,
    Circle,
    Ellipse,
    Line,
    Path,
    Text,
    ProgressRing,
}

#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum MotionEnterKind {
    #[default]
    Fade,
    Pop,
    SlideUp,
    SlideLeft,
    DrawStroke,
    ScaleIn,
}

#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum MotionLoopKind {
    #[default]
    None,
    Float,
    Pulse,
    Breathe,
    Spin,
}

fn default_motion_duration_ms() -> u32 {
    600
}

/// Safe, LLM-authored declarative vector & motion graphic primitive evaluated deterministically
/// by Remotion (`useCurrentFrame()` / `spring()` / `interpolate()`) in a normalized 0..1000 stage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct MotionElement {
    pub id: String,
    pub kind: MotionElementKind,
    #[serde(default)]
    pub x: i32,
    #[serde(default)]
    pub y: i32,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub radius: Option<u32>,
    #[serde(default)]
    pub x2: Option<i32>,
    #[serde(default)]
    pub y2: Option<i32>,
    #[serde(default)]
    pub path_d: Option<String>,
    #[serde(default)]
    pub text: Option<String>,
    #[serde(default)]
    pub font_size: Option<u16>,
    #[serde(default)]
    pub progress_pct: Option<u8>,
    #[serde(default)]
    pub fill: Option<String>,
    #[serde(default)]
    pub stroke: Option<String>,
    #[serde(default)]
    pub stroke_width: Option<u16>,
    #[serde(default)]
    pub opacity_pct: Option<u8>,
    #[serde(default)]
    pub enter: MotionEnterKind,
    #[serde(default)]
    pub loop_motion: MotionLoopKind,
    #[serde(default)]
    pub delay_ms: u32,
    #[serde(default = "default_motion_duration_ms")]
    pub duration_ms: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CharacterPosition {
    BottomCenter,
    BottomLeft,
    BottomRight,
    CenterStage,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CharacterLayer {
    pub character_id: Uuid,
    pub sprite_asset_id: Uuid,
    pub expression: String,
    pub position: CharacterPosition,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneOverlay {
    pub headline: Option<String>,
    pub stat_value: Option<String>,
    pub badge: Option<String>,
}

/// A silent video clip or a photo that fills the frame behind a scene. A clip plays again when it is
/// shorter than its time.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BackgroundClip {
    pub asset_id: Uuid,
    #[schemars(range(min = 500, max = 60000))]
    pub duration_ms: u32,
    /// Where in the clip the scene starts.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub start_ms: u32,
    /// Filmed with a camera. Type on it is white over a dark shade, whatever colors the episode has.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub filmed: bool,
    /// A photo. It has no length of its own, so `duration_ms` and `start_ms` mean nothing.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub still: bool,
}

fn is_zero(ms: &u32) -> bool {
    *ms == 0
}

impl BackgroundClip {
    /// A clip needs something left to show after its start.
    fn check(&self) -> bool {
        self.start_ms == 0 || self.start_ms.saturating_add(500) <= self.duration_ms
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CameraMotion {
    Static,
    SlowPushIn,
    SlowPullOut,
    PanLeft,
    PanRight,
}

/// What the picture does on the word that matters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum MomentEffect {
    /// Stops dead and loses its color.
    Freeze,
    /// Goes on, without its color.
    Drain,
    /// Jumps closer.
    Punch,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneMoment {
    /// Which word of the scene, counted from 0. A new recording moves the moment along with it.
    #[schemars(range(max = 200))]
    pub word: u16,
    pub effect: MomentEffect,
    /// Without the sound that belongs to the effect.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub quiet: bool,
}

/// How the scene planner meant a scene to be seen, before anybody made it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ShownAs {
    /// Real footage.
    Camera,
    /// A drawing made for this scene alone.
    Drawing,
    /// Both in one picture: a drawing on or around the footage.
    Mixed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum TransitionKind {
    Cut,
    Crossfade,
    SoftWipeLeft,
    SoftWipeUp,
    /// Pushes the next scene in from the right.
    SlideLeft,
    /// Pushes the next scene in from below.
    SlideUp,
    /// Flies into the picture and comes out in the next one.
    ZoomThrough,
    /// A camera that is thrown around, too fast to see.
    Whip,
    /// A circle that closes on the old picture.
    Iris,
    /// A burst of light.
    Flash,
    /// Loses focus and finds it in the next scene.
    Defocus,
    /// The film burns through to the next scene.
    FilmBurn,
}

impl TransitionKind {
    pub const ALL: [Self; 12] = [
        Self::Cut,
        Self::Crossfade,
        Self::SoftWipeLeft,
        Self::SoftWipeUp,
        Self::SlideLeft,
        Self::SlideUp,
        Self::ZoomThrough,
        Self::Whip,
        Self::Iris,
        Self::Flash,
        Self::Defocus,
        Self::FilmBurn,
    ];
}

/// A stretch of a scene in which the music stops, for the word after it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Silence {
    /// Counted from the start of the scene.
    pub at_ms: u32,
    #[schemars(range(min = 100, max = 10000))]
    pub for_ms: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneSpec {
    pub scene_id: String,
    /// The title of the chapter that starts with this scene.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(length(min = 1, max = 80))]
    pub chapter: Option<String>,
    pub template: SceneTemplate,
    pub start_ms: u32,
    #[schemars(range(min = 500))]
    pub duration_ms: u32,
    pub narration_segment: String,
    pub visual_prompt: String,
    pub background_asset_id: Option<Uuid>,
    /// Takes the place of the drawing while it is set.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background_clip: Option<BackgroundClip>,
    /// Up to 4 shots after `background_clip`. All of them share the time of the scene evenly.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub more_shots: Vec<BackgroundClip>,
    pub character_layer: Option<CharacterLayer>,
    pub overlay: Option<SceneOverlay>,
    pub camera_motion: CameraMotion,
    pub transition_out: TransitionKind,
    #[serde(default)]
    pub hide_captions: bool,
    /// Swaps the background and the text color, for a scene that should stand out.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub inverted: bool,
    /// What is heard besides the voice and the music.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sounds: Vec<SceneSound>,
    /// Where the music holds its breath.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub silence: Option<Silence>,
    /// Leaves without the sound that belongs to `transition_out`.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub quiet_exit: bool,
    /// Shows the picture between the title and the captions, with more of its width, instead of
    /// filling an upright screen with its middle.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub framed: bool,
    #[serde(default)]
    #[schemars(length(max = 24))]
    pub motion_elements: Vec<MotionElement>,
    /// Drawn for this scene alone, in place of its template and its character.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom: Option<CustomScene>,
    /// The word on which the picture reacts.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub moment: Option<SceneMoment>,
    /// Absent when the layout with its words is enough.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shown_as: Option<ShownAs>,
}

impl SceneSpec {
    /// Everything that plays behind the scene, in order.
    pub fn shots(&self) -> impl Iterator<Item = &BackgroundClip> {
        self.background_clip.iter().chain(&self.more_shots)
    }
}

/// External context supplied by the caller/repository to validate ownership and audio alignment.
#[derive(Debug, Clone)]
pub struct SceneValidationContext {
    pub narration_duration_ms: u32,
    pub owned_asset_ids: HashSet<Uuid>,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum SceneValidationError {
    #[error("unsupported schema_version '{0}'; expected '1.0'")]
    InvalidSchemaVersion(String),

    #[error("scene count {0} out of bounds (allowed: 1..=240)")]
    InvalidSceneCount(usize),

    #[error("duplicate scene_id '{0}'")]
    DuplicateSceneId(String),

    #[error(
        "scene '{scene_id}' duration_ms {duration_ms} is below minimum {MIN_SCENE_DURATION_MS}ms"
    )]
    SceneTooShort { scene_id: String, duration_ms: u32 },

    #[error(
        "scene '{scene_id}' start_ms {start_ms} overlaps previous scene ending at {previous_end_ms}ms"
    )]
    SceneOverlap {
        scene_id: String,
        start_ms: u32,
        previous_end_ms: u64,
    },

    #[error("custom scene '{scene_id}': {reason}")]
    InvalidCustomScene { scene_id: String, reason: String },

    #[error("caption word '{word}' has invalid range {start_ms}ms..{end_ms}ms")]
    InvalidWordCue {
        word: String,
        start_ms: u32,
        end_ms: u32,
    },

    #[error("invalid caption setting: {0}")]
    InvalidCaptionSettings(String),

    #[error(
        "total scene duration ({total_scene_ms}ms) drifts from narration ({narration_ms}ms) by {drift_ms}ms (max ±{MAX_AUDIO_DURATION_DRIFT_MS}ms)"
    )]
    AudioDurationDrift {
        total_scene_ms: u64,
        narration_ms: u32,
        drift_ms: i64,
    },

    #[error(
        "referenced asset {asset_id} in '{field}' does not exist or is not owned by this organization"
    )]
    UnownedOrMissingAsset { field: String, asset_id: Uuid },

    #[error("scene '{scene_id}' starts its clip after the clip ends")]
    InvalidClipStart { scene_id: String },

    #[error("scene '{scene_id}' has more than {} shots", MAX_MORE_SHOTS + 1)]
    TooManyShots { scene_id: String },

    #[error("scene '{scene_id}' has a sound that cannot be played: {reason}")]
    InvalidSound { scene_id: String, reason: String },

    #[error("invalid logo: {0}")]
    InvalidLogo(String),

    #[error("{0}")]
    InvalidLook(&'static str),

    #[error("invalid canvas dimensions {width}x{height} @ {fps}fps")]
    InvalidCanvas { width: u32, height: u32, fps: u16 },

    #[error("scene '{scene_id}' has invalid motion element: {reason}")]
    InvalidMotionElement { scene_id: String, reason: String },
}

fn is_valid_motion_color(color: &str) -> bool {
    if matches!(
        color,
        "brand_accent" | "highlight_accent" | "text_primary" | "surface_color" | "muted" | "none"
    ) {
        return true;
    }
    is_hex_color(color)
}

/// `#RRGGBB`.
pub fn is_hex_color(color: &str) -> bool {
    let bytes = color.as_bytes();
    bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(|b| b.is_ascii_hexdigit())
}

fn is_safe_svg_path_d(path_d: &str) -> bool {
    !path_d.is_empty()
        && path_d.len() <= 2000
        && path_d.bytes().all(|b| {
            matches!(
                b,
                b'M' | b'm'
                    | b'L'
                    | b'l'
                    | b'H'
                    | b'h'
                    | b'V'
                    | b'v'
                    | b'C'
                    | b'c'
                    | b'S'
                    | b's'
                    | b'Q'
                    | b'q'
                    | b'T'
                    | b't'
                    | b'A'
                    | b'a'
                    | b'Z'
                    | b'z'
                    | b'0'
                    ..=b'9' | b'.' | b',' | b'+' | b'-' | b' ' | b'\t' | b'\n' | b'\r'
            )
        })
}

impl MotionElement {
    /// Everything that makes this element unsafe or unrenderable; empty when it is fine.
    pub fn problems(&self) -> Vec<String> {
        let mut problems = Vec::new();
        if let Some(fill) = self.fill.as_deref()
            && !is_valid_motion_color(fill)
        {
            problems.push(format!("element '{}' has invalid fill '{fill}'", self.id));
        }
        if let Some(stroke) = self.stroke.as_deref()
            && !is_valid_motion_color(stroke)
        {
            problems.push(format!(
                "element '{}' has invalid stroke '{stroke}'",
                self.id
            ));
        }
        if let Some(path_d) = self.path_d.as_deref()
            && !is_safe_svg_path_d(path_d)
        {
            problems.push(format!(
                "element '{}' has unsafe or empty SVG path_d",
                self.id
            ));
        }
        problems
    }
}

impl SceneDocumentV1 {
    /// Recomputes contiguous `start_ms` values across scenes after duration or order edits.
    pub fn normalize_contiguous_starts(&mut self) {
        let mut cursor: u32 = 0;
        for scene in &mut self.scenes {
            scene.start_ms = cursor;
            cursor = cursor.saturating_add(scene.duration_ms);
        }
    }

    /// An episode of just this scene, starting at 0, without the pictures and clips behind it.
    pub fn only_scene(self, scene_id: &str) -> Option<Self> {
        let mut alone = self.scene_alone(scene_id)?;
        for scene in &mut alone.scenes {
            scene.background_asset_id = None;
            scene.background_clip = None;
            scene.more_shots.clear();
            scene.character_layer = None;
        }
        Some(alone)
    }

    /// One scene as an episode of its own that starts at zero.
    pub fn scene_alone(mut self, scene_id: &str) -> Option<Self> {
        let mut scene = self
            .scenes
            .into_iter()
            .find(|scene| scene.scene_id == scene_id)?;
        let (start, end) = (scene.start_ms, scene.start_ms + scene.duration_ms);
        self.captions
            .words
            .retain(|cue| (start..end).contains(&cue.start_ms));
        for cue in &mut self.captions.words {
            cue.start_ms -= start;
            cue.end_ms = cue.end_ms.saturating_sub(start);
        }
        scene.start_ms = 0;
        self.scenes = vec![scene];
        Some(self)
    }

    /// Collect all asset UUIDs referenced anywhere in this Scene Document.
    pub fn referenced_assets(&self) -> Vec<(String, Uuid)> {
        let mut refs = vec![(
            "audio.narration_asset_id".to_string(),
            self.audio.narration_asset_id,
        )];
        if let Some(bgm_id) = self.audio.bgm_asset_id {
            refs.push(("audio.bgm_asset_id".to_string(), bgm_id));
        }
        if let Some(logo) = &self.logo {
            refs.push(("logo.asset_id".to_string(), logo.asset_id));
        }
        if let Some(tools) = self.world.as_ref().and_then(|world| world.tools.as_ref()) {
            refs.push(("world.tools.asset_id".to_string(), tools.asset_id));
        }
        for scene in &self.scenes {
            if let Some(tools) = scene.custom.as_ref().and_then(|c| c.tools.as_ref()) {
                refs.push((
                    format!("scenes.{}.custom.tools.asset_id", scene.scene_id),
                    tools.asset_id,
                ));
            }
            if let Some(bg_id) = scene.background_asset_id {
                refs.push((
                    format!("scenes.{}.background_asset_id", scene.scene_id),
                    bg_id,
                ));
            }
            if let Some(clip) = &scene.background_clip {
                refs.push((
                    format!("scenes.{}.background_clip.asset_id", scene.scene_id),
                    clip.asset_id,
                ));
            }
            for (i, shot) in scene.more_shots.iter().enumerate() {
                refs.push((
                    format!("scenes.{}.more_shots.{i}.asset_id", scene.scene_id),
                    shot.asset_id,
                ));
            }
            if let Some(ch) = &scene.character_layer {
                refs.push((
                    format!("scenes.{}.character_layer.sprite_asset_id", scene.scene_id),
                    ch.sprite_asset_id,
                ));
            }
        }
        refs
    }

    /// Enforce all Phase 0 specification invariants before persistence or rendering.
    pub fn validate(&self, ctx: &SceneValidationContext) -> Result<(), Vec<SceneValidationError>> {
        let mut errors = Vec::new();

        if self.schema_version != SCENE_DOCUMENT_V1_SCHEMA_VERSION {
            errors.push(SceneValidationError::InvalidSchemaVersion(
                self.schema_version.clone(),
            ));
        }

        if self.canvas.width == 0
            || self.canvas.height == 0
            || !(24..=60).contains(&self.canvas.fps)
        {
            errors.push(SceneValidationError::InvalidCanvas {
                width: self.canvas.width,
                height: self.canvas.height,
                fps: self.canvas.fps,
            });
        }

        if self.scenes.is_empty() || self.scenes.len() > MAX_SCENES_PER_DOCUMENT {
            errors.push(SceneValidationError::InvalidSceneCount(self.scenes.len()));
        }

        if !(1..=6).contains(&self.captions.max_words_per_chunk) {
            errors.push(SceneValidationError::InvalidCaptionSettings(format!(
                "max_words_per_chunk {} out of bounds (allowed: 1..=6)",
                self.captions.max_words_per_chunk
            )));
        }

        if !(80..=130).contains(&self.captions.font_scale_pct) {
            errors.push(SceneValidationError::InvalidCaptionSettings(format!(
                "font_scale_pct {} out of bounds (allowed: 80..=130)",
                self.captions.font_scale_pct
            )));
        }

        if let Some(Err(reason)) = self.logo.as_ref().map(Logo::check) {
            errors.push(SceneValidationError::InvalidLogo(reason.to_string()));
        }

        if let Err(reason) = self.style_tokens.check() {
            errors.push(SceneValidationError::InvalidLook(reason));
        }

        if self.world.as_ref().is_some_and(|world| {
            world.brief.chars().count() > MAX_WORLD_BRIEF_CHARS
                || world.code.chars().count() > MAX_WORLD_CODE_CHARS
        }) {
            errors.push(SceneValidationError::InvalidLook(
                "what the drawings share is too long",
            ));
        }

        for word in &self.captions.words {
            if word.end_ms < word.start_ms {
                errors.push(SceneValidationError::InvalidWordCue {
                    word: word.word.clone(),
                    start_ms: word.start_ms,
                    end_ms: word.end_ms,
                });
            }
        }

        let mut seen_ids = HashSet::with_capacity(self.scenes.len());
        let mut total_scene_ms: u64 = 0;
        let mut prev_end_ms: u64 = 0;

        for scene in &self.scenes {
            if !seen_ids.insert(scene.scene_id.as_str()) {
                errors.push(SceneValidationError::DuplicateSceneId(
                    scene.scene_id.clone(),
                ));
            }
            if scene.duration_ms < MIN_SCENE_DURATION_MS {
                errors.push(SceneValidationError::SceneTooShort {
                    scene_id: scene.scene_id.clone(),
                    duration_ms: scene.duration_ms,
                });
            }
            if u64::from(scene.start_ms) < prev_end_ms {
                errors.push(SceneValidationError::SceneOverlap {
                    scene_id: scene.scene_id.clone(),
                    start_ms: scene.start_ms,
                    previous_end_ms: prev_end_ms,
                });
            }
            if scene.motion_elements.len() > MAX_MOTION_ELEMENTS_PER_SCENE {
                errors.push(SceneValidationError::InvalidMotionElement {
                    scene_id: scene.scene_id.clone(),
                    reason: format!(
                        "motion_elements count {} exceeds max {}",
                        scene.motion_elements.len(),
                        MAX_MOTION_ELEMENTS_PER_SCENE
                    ),
                });
            }
            if scene.more_shots.len() > MAX_MORE_SHOTS {
                errors.push(SceneValidationError::TooManyShots {
                    scene_id: scene.scene_id.clone(),
                });
            }
            let sound_problem = if scene.sounds.len() > MAX_SOUNDS_PER_SCENE {
                Some(format!("a scene has at most {MAX_SOUNDS_PER_SCENE} sounds"))
            } else {
                scene.sounds.iter().find_map(crate::sounds::problem)
            };
            if let Some(reason) = sound_problem {
                errors.push(SceneValidationError::InvalidSound {
                    scene_id: scene.scene_id.clone(),
                    reason,
                });
            }
            if scene.shots().any(|c| !c.check()) {
                errors.push(SceneValidationError::InvalidClipStart {
                    scene_id: scene.scene_id.clone(),
                });
            }
            if let Some(reason) = scene.custom.as_ref().and_then(CustomScene::problem) {
                errors.push(SceneValidationError::InvalidCustomScene {
                    scene_id: scene.scene_id.clone(),
                    reason,
                });
            }
            for el in &scene.motion_elements {
                for reason in el.problems() {
                    errors.push(SceneValidationError::InvalidMotionElement {
                        scene_id: scene.scene_id.clone(),
                        reason,
                    });
                }
            }
            prev_end_ms = u64::from(scene.start_ms) + u64::from(scene.duration_ms);
            total_scene_ms += u64::from(scene.duration_ms);
        }

        let drift_ms = (total_scene_ms as i64) - i64::from(ctx.narration_duration_ms);
        if drift_ms.abs() > MAX_AUDIO_DURATION_DRIFT_MS {
            errors.push(SceneValidationError::AudioDurationDrift {
                total_scene_ms,
                narration_ms: ctx.narration_duration_ms,
                drift_ms,
            });
        }

        for (field, asset_id) in self.referenced_assets() {
            if !ctx.owned_asset_ids.contains(&asset_id) {
                errors.push(SceneValidationError::UnownedOrMissingAsset { field, asset_id });
            }
        }

        if errors.is_empty() {
            Ok(())
        } else {
            Err(errors)
        }
    }

    pub fn json_schema() -> schemars::schema::RootSchema {
        schemars::schema_for!(SceneDocumentV1)
    }

    /// Returns a JSON Schema normalized for OpenAI/OpenRouter `"strict": true` Structured Outputs:
    /// every object lists all properties in `required`, sets `additionalProperties: false`, and strips
    /// Rust integer/uuid `format` keywords that strict LLM schema validators reject.
    pub fn llm_strict_json_schema() -> serde_json::Value {
        let mut val = serde_json::to_value(Self::json_schema())
            .expect("SceneDocumentV1 schema is always serializable");
        normalize_for_llm_strict(&mut val);
        val
    }
}

fn normalize_for_llm_strict(node: &mut serde_json::Value) {
    if let Some(obj) = node.as_object_mut() {
        obj.remove("format");
        if let Some(props) = obj.get("properties").and_then(|p| p.as_object()) {
            let all_keys: Vec<serde_json::Value> = props
                .keys()
                .map(|k| serde_json::Value::String(k.clone()))
                .collect();
            obj.insert("required".to_string(), serde_json::Value::Array(all_keys));
            obj.insert(
                "additionalProperties".to_string(),
                serde_json::Value::Bool(false),
            );
        }
        for v in obj.values_mut() {
            normalize_for_llm_strict(v);
        }
    } else if let Some(arr) = node.as_array_mut() {
        for item in arr.iter_mut() {
            normalize_for_llm_strict(item);
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) fn sample_doc_and_ctx() -> (SceneDocumentV1, SceneValidationContext) {
        let narration_id = Uuid::now_v7();
        let bgm_id = Uuid::now_v7();
        let bg_id = Uuid::now_v7();
        let sprite_id = Uuid::now_v7();

        let doc = SceneDocumentV1 {
            schema_version: "1.0".to_string(),
            video_id: Uuid::now_v7(),
            identity_version_id: Uuid::now_v7(),
            canvas: CanvasSpec {
                width: 1080,
                height: 1920,
                fps: 30,
            },
            style_tokens: StyleTokens {
                preset: VisualStylePreset::Editorial2d,
                surface_color: "#0C0E12".to_string(),
                brand_accent: "#3DA9F4".to_string(),
                highlight_accent: "#3DC2E6".to_string(),
                text_primary: "#EEF2F6".to_string(),
                font_display: "Instrument Sans".to_string(),
                font_body: "Geist".to_string(),
                backdrop: None,
                texture: None,
                art: None,
            },
            audio: AudioSpec {
                narration_asset_id: narration_id,
                bgm_asset_id: Some(bgm_id),
                bgm_duck_db: -22,
                target_lufs: -14,
            },
            captions: CaptionTrack {
                style: CaptionStyle::WordHighlightPill,
                safe_bottom_px: 320,
                max_words_per_chunk: 4,
                font_scale_pct: 100,
                position: CaptionPosition::Bottom,
                words: vec![WordCue {
                    word: "Kenapa".to_string(),
                    start_ms: 110,
                    end_ms: 460,
                    emphasis: false,
                    speaker: None,
                }],
            },
            direction: None,
            logo: None,
            footage_look: None,
            progress_bar: false,
            world: None,
            scenes: vec![
                SceneSpec {
                    scene_id: "sc_01".to_string(),
                    chapter: None,
                    template: SceneTemplate::HookTitleCard,
                    start_ms: 0,
                    duration_ms: 3000,
                    narration_segment: "Kenapa otot pegal?".to_string(),
                    visual_prompt: "Warm editorial gym interior".to_string(),
                    background_asset_id: Some(bg_id),
                    background_clip: None,
                    more_shots: vec![],
                    character_layer: Some(CharacterLayer {
                        character_id: Uuid::now_v7(),
                        sprite_asset_id: sprite_id,
                        expression: "curious".to_string(),
                        position: CharacterPosition::BottomCenter,
                    }),
                    overlay: Some(SceneOverlay {
                        headline: Some("Kenapa Otot Pegal?".to_string()),
                        stat_value: None,
                        badge: Some("DOMS".to_string()),
                    }),
                    camera_motion: CameraMotion::SlowPushIn,
                    transition_out: TransitionKind::SoftWipeLeft,
                    hide_captions: false,
                    inverted: false,
                    sounds: vec![],
                    silence: None,
                    quiet_exit: false,
                    framed: false,
                    motion_elements: vec![MotionElement {
                        id: "el_ring".to_string(),
                        kind: MotionElementKind::ProgressRing,
                        x: 500,
                        y: 420,
                        width: None,
                        height: None,
                        radius: Some(120),
                        x2: None,
                        y2: None,
                        path_d: None,
                        text: None,
                        font_size: None,
                        progress_pct: Some(85),
                        fill: Some("none".to_string()),
                        stroke: Some("brand_accent".to_string()),
                        stroke_width: Some(10),
                        opacity_pct: Some(90),
                        enter: MotionEnterKind::DrawStroke,
                        loop_motion: MotionLoopKind::Pulse,
                        delay_ms: 150,
                        duration_ms: 700,
                    }],
                    custom: None,
                    moment: None,
                    shown_as: None,
                },
                SceneSpec {
                    scene_id: "sc_02".to_string(),
                    chapter: None,
                    template: SceneTemplate::OutroCta,
                    start_ms: 3000,
                    duration_ms: 2100,
                    narration_segment: "Simak penjelasannya.".to_string(),
                    visual_prompt: "Clean studio outro".to_string(),
                    background_asset_id: Some(bg_id),
                    background_clip: None,
                    more_shots: vec![],
                    character_layer: None,
                    overlay: None,
                    camera_motion: CameraMotion::Static,
                    transition_out: TransitionKind::Crossfade,
                    hide_captions: false,
                    inverted: false,
                    sounds: vec![],
                    silence: None,
                    quiet_exit: false,
                    framed: false,
                    motion_elements: vec![],
                    custom: None,
                    moment: None,
                    shown_as: None,
                },
            ],
        };

        let ctx = SceneValidationContext {
            narration_duration_ms: 5000, // 5100ms total -> +100ms drift (within ±250ms)
            owned_asset_ids: HashSet::from([narration_id, bgm_id, bg_id, sprite_id]),
        };

        (doc, ctx)
    }

    #[test]
    fn accepts_valid_scene_document_within_audio_drift_tolerance() {
        let (doc, ctx) = sample_doc_and_ctx();
        assert_eq!(doc.validate(&ctx), Ok(()));
    }

    #[test]
    fn rejects_audio_drift_exceeding_250ms() {
        let (doc, mut ctx) = sample_doc_and_ctx();
        ctx.narration_duration_ms = 4800; // 5100 - 4800 = +300ms drift
        let errs = doc.validate(&ctx).unwrap_err();
        assert!(errs.iter().any(|e| matches!(
            e,
            SceneValidationError::AudioDurationDrift { drift_ms: 300, .. }
        )));
    }

    #[test]
    fn checks_the_logo_and_the_sounds() {
        let (mut doc, mut ctx) = sample_doc_and_ctx();
        let logo = Logo {
            asset_id: Uuid::now_v7(),
            corner: LogoCorner::default(),
            size_pct: 14,
            opacity_pct: 100,
        };
        doc.logo = Some(logo.clone());
        doc.scenes[0].sounds = vec![SceneSound {
            sound: "impact".to_string(),
            at_ms: 200,
            level_db: -10,
            speed_pct: None,
            length_ms: None,
            layers: vec![],
        }];
        assert!(doc.validate(&ctx).is_err(), "nobody owns this logo");
        ctx.owned_asset_ids.insert(logo.asset_id);
        assert_eq!(doc.validate(&ctx), Ok(()));

        doc.logo = Some(Logo {
            size_pct: 80,
            ..logo
        });
        doc.scenes[0].sounds[0].level_db = 6;
        assert_eq!(doc.validate(&ctx).unwrap_err().len(), 2);
    }

    #[test]
    fn rejects_unowned_asset_reference() {
        let (doc, mut ctx) = sample_doc_and_ctx();
        let bg_id = doc.scenes[0].background_asset_id.unwrap();
        ctx.owned_asset_ids.remove(&bg_id);
        let errs = doc.validate(&ctx).unwrap_err();
        assert!(errs.iter().any(|e| matches!(
            e,
            SceneValidationError::UnownedOrMissingAsset { asset_id, .. } if *asset_id == bg_id
        )));
    }

    #[test]
    fn rejects_duplicate_scene_ids_short_scenes_and_bad_schema_version() {
        let (mut doc, ctx) = sample_doc_and_ctx();
        doc.schema_version = "2.0".to_string();
        doc.scenes[1].scene_id = "sc_01".to_string();
        doc.scenes[1].duration_ms = 300;
        let errs = doc.validate(&ctx).unwrap_err();
        assert!(
            errs.iter()
                .any(|e| matches!(e, SceneValidationError::InvalidSchemaVersion(_)))
        );
        assert!(
            errs.iter()
                .any(|e| matches!(e, SceneValidationError::DuplicateSceneId(id) if id == "sc_01"))
        );
        assert!(errs.iter().any(|e| matches!(
            e,
            SceneValidationError::SceneTooShort {
                duration_ms: 300,
                ..
            }
        )));
    }

    #[test]
    fn exports_json_schema_with_scene_document_title_and_strict_llm_variant() {
        let schema = SceneDocumentV1::json_schema();
        let json = serde_json::to_value(&schema).expect("valid schema json");
        assert_eq!(json["title"], "SceneDocumentV1");
        assert_eq!(json["additionalProperties"], false);

        let strict = SceneDocumentV1::llm_strict_json_schema();
        assert_eq!(strict["additionalProperties"], false);
        assert!(
            strict["definitions"]["AudioSpec"]["required"]
                .as_array()
                .unwrap()
                .iter()
                .any(|v| v == "bgm_asset_id")
        );
        assert!(
            strict["definitions"]["CanvasSpec"]["properties"]["fps"]
                .get("format")
                .is_none()
        );
    }

    #[test]
    fn rejects_overlapping_scenes_and_inverted_word_cues() {
        let (mut doc, ctx) = sample_doc_and_ctx();
        doc.scenes[1].start_ms = 2500; // sc_01 ends at 3000ms
        doc.captions.words.push(WordCue {
            word: "terbalik".to_string(),
            start_ms: 900,
            end_ms: 700,
            emphasis: false,
            speaker: None,
        });
        let errs = doc.validate(&ctx).unwrap_err();
        assert!(errs.iter().any(|e| matches!(
            e,
            SceneValidationError::SceneOverlap {
                start_ms: 2500,
                previous_end_ms: 3000,
                ..
            }
        )));
        assert!(errs.iter().any(|e| matches!(
            e,
            SceneValidationError::InvalidWordCue { word, .. } if word == "terbalik"
        )));
    }

    #[test]
    fn rejects_unsafe_motion_element_svg_path_and_invalid_color() {
        let (mut doc, ctx) = sample_doc_and_ctx();
        doc.scenes[0].motion_elements.push(MotionElement {
            id: "bad_el".to_string(),
            kind: MotionElementKind::Path,
            x: 0,
            y: 0,
            width: None,
            height: None,
            radius: None,
            x2: None,
            y2: None,
            path_d: Some("M0 0 <script>alert(1)</script>".to_string()),
            text: None,
            font_size: None,
            progress_pct: None,
            fill: Some("url(javascript:alert(1))".to_string()),
            stroke: None,
            stroke_width: None,
            opacity_pct: None,
            enter: MotionEnterKind::DrawStroke,
            loop_motion: MotionLoopKind::None,
            delay_ms: 0,
            duration_ms: 500,
        });
        let errs = doc.validate(&ctx).unwrap_err();
        assert!(
            errs.iter()
                .filter(|e| matches!(e, SceneValidationError::InvalidMotionElement { .. }))
                .count()
                >= 2
        );
    }
}
