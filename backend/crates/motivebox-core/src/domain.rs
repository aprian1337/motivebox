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

/// Languages an episode can be spoken in: those the voices speak and every caption font can draw.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Language {
    Id,
    En,
    Ms,
    Fil,
    Es,
    Pt,
    Fr,
    De,
    It,
    Nl,
    Tr,
    Pl,
}

impl Language {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Id => "id",
            Self::En => "en",
            Self::Ms => "ms",
            Self::Fil => "fil",
            Self::Es => "es",
            Self::Pt => "pt",
            Self::Fr => "fr",
            Self::De => "de",
            Self::It => "it",
            Self::Nl => "nl",
            Self::Tr => "tr",
            Self::Pl => "pl",
        }
    }

    /// How a prompt names it.
    pub fn name(&self) -> &'static str {
        match self {
            Self::Id => "Bahasa Indonesia",
            Self::En => "English",
            Self::Ms => "Malay (Bahasa Melayu)",
            Self::Fil => "Filipino",
            Self::Es => "Spanish",
            Self::Pt => "Brazilian Portuguese",
            Self::Fr => "French",
            Self::De => "German",
            Self::It => "Italian",
            Self::Nl => "Dutch",
            Self::Tr => "Turkish",
            Self::Pl => "Polish",
        }
    }

    pub fn parse(code: &str) -> Option<Self> {
        serde_json::from_value(serde_json::Value::String(code.to_string())).ok()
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
    Thumbnail,
    SceneTools,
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
            Self::Thumbnail => "thumbnail",
            Self::SceneTools => "scene_tools",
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
    /// Turns a recording the creator uploaded into the narration.
    Transcribe,
    ScenePlan,
    /// Records the words of one scene again, inside the narration.
    SceneVoice,
    /// Every scene of an episode, edited in code.
    Film,
    /// Lays the sounds of a whole episode.
    Soundtrack,
    /// Puts the words of another episode into this one's language.
    Translate,
    CharacterSheet,
    SceneVisuals,
    SceneRegen,
    /// A short video behind one scene.
    SceneClip,
    /// Draws one scene from scratch, in code that AI writes and corrects.
    CustomScene,
    /// Puts one chosen clip from a stock library behind a scene.
    SceneFootage,
    /// Looks for camera footage for every scene of an episode that it suits.
    Footage,
    /// Makes a clip the creator uploaded playable everywhere.
    OwnClip,
    Render,
    YoutubeUpload,
    /// Looks for topics a project could make next. Belongs to no episode.
    TopicIdeas,
    /// Writes titles, a description, tags and lines for the thumbnail.
    PublishKit,
    /// Draws the picture people see before they click.
    Thumbnail,
    /// Finds the parts of a long episode that stand on their own.
    ShortMoments,
    /// Makes such a part into an upright episode.
    Short,
}

impl JobStage {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Research => "research",
            Self::Script => "script",
            Self::Voice => "voice",
            Self::SceneVoice => "scene_voice",
            Self::Film => "film",
            Self::Soundtrack => "soundtrack",
            Self::Transcribe => "transcribe",
            Self::ScenePlan => "scene_plan",
            Self::Translate => "translate",
            Self::CharacterSheet => "character_sheet",
            Self::SceneVisuals => "scene_visuals",
            Self::SceneRegen => "scene_regen",
            Self::SceneClip => "scene_clip",
            Self::CustomScene => "custom_scene",
            Self::SceneFootage => "scene_footage",
            Self::Footage => "footage",
            Self::OwnClip => "own_clip",
            Self::Render => "render",
            Self::YoutubeUpload => "youtube_upload",
            Self::TopicIdeas => "topic_ideas",
            Self::PublishKit => "publish_kit",
            Self::Thumbnail => "thumbnail",
            Self::ShortMoments => "short_moments",
            Self::Short => "short",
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

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WordCue {
    pub word: String,
    pub start_ms: u32,
    pub end_ms: u32,
    #[serde(default)]
    pub emphasis: bool,
    /// The character who says it in a story. Absent for the narrator.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speaker: Option<String>,
}
