use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

/// Deterministic Organization UUID used in local single-user deployment mode.
pub const LOCAL_ORGANIZATION_ID: Uuid = Uuid::from_u128(0x00000000_0000_0000_0000_000000000001);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AspectRatio {
    #[serde(rename = "9:16")]
    Vertical9x16,
    #[serde(rename = "16:9")]
    Horizontal16x9,
}

impl AspectRatio {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Vertical9x16 => "9:16",
            Self::Horizontal16x9 => "16:9",
        }
    }

    pub fn dimensions(&self) -> (u32, u32) {
        match self {
            Self::Vertical9x16 => (1080, 1920),
            Self::Horizontal16x9 => (1920, 1080),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AssetKind {
    CharacterSheet,
    Sprite,
    Background,
    Illustration,
    Narration,
    Bgm,
    Sfx,
    Export,
    SceneClip,
}

impl AssetKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::CharacterSheet => "character_sheet",
            Self::Sprite => "sprite",
            Self::Background => "background",
            Self::Illustration => "illustration",
            Self::Narration => "narration",
            Self::Bgm => "bgm",
            Self::Sfx => "sfx",
            Self::Export => "export",
            Self::SceneClip => "scene_clip",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum VideoStage {
    Draft,
    ResearchReady,
    ScriptReady,
    VoiceReady,
    TimelineReady,
    Exported,
    Failed,
}

impl VideoStage {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::ResearchReady => "research_ready",
            Self::ScriptReady => "script_ready",
            Self::VoiceReady => "voice_ready",
            Self::TimelineReady => "timeline_ready",
            Self::Exported => "exported",
            Self::Failed => "failed",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum JobStage {
    Research,
    Script,
    Voice,
    ScenePlan,
    CharacterSheet,
    SceneVisuals,
    SceneRegen,
    /// A short video behind one scene.
    SceneClip,
    Render,
    YoutubeUpload,
}

impl JobStage {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Research => "research",
            Self::Script => "script",
            Self::Voice => "voice",
            Self::ScenePlan => "scene_plan",
            Self::CharacterSheet => "character_sheet",
            Self::SceneVisuals => "scene_visuals",
            Self::SceneRegen => "scene_regen",
            Self::SceneClip => "scene_clip",
            Self::Render => "render",
            Self::YoutubeUpload => "youtube_upload",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Queued,
    Running,
    Succeeded,
    Failed,
    Canceled,
    DeadLetter,
}

impl JobStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Running => "running",
            Self::Succeeded => "succeeded",
            Self::Failed => "failed",
            Self::Canceled => "canceled",
            Self::DeadLetter => "dead_letter",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum BillingMode {
    PersonalDev,
    Local,
    Managed,
    Byok,
}

impl BillingMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::PersonalDev => "personal_dev",
            Self::Local => "local",
            Self::Managed => "managed",
            Self::Byok => "byok",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CapabilityKind {
    Research,
    TextLlm,
    CoEditorPatch,
    ImageGen,
    ImageVision,
    VoiceTts,
    SttAlign,
    Render,
    VideoGen,
}

impl CapabilityKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Research => "research",
            Self::TextLlm => "text_llm",
            Self::CoEditorPatch => "co_editor_patch",
            Self::ImageGen => "image_gen",
            Self::ImageVision => "image_vision",
            Self::VoiceTts => "voice_tts",
            Self::SttAlign => "stt_align",
            Self::Render => "render",
            Self::VideoGen => "video_gen",
        }
    }
}

/// Provider-scoped voice reference stored in Voice Bible (never a bare provider-specific string).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
pub struct ProviderVoiceRef {
    pub provider: String,
    pub model_id: String,
    pub voice_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WordCue {
    pub word: String,
    pub start_ms: u32,
    pub end_ms: u32,
    #[serde(default)]
    pub emphasis: bool,
}
