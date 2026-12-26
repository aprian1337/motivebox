//! How clever the AI is that does a piece of work, and what that does to the price.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::domain::JobStage;

/// Four models, from the cheapest to the best. The server says which model stands behind each.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Level {
    Saver,
    Balanced,
    Smart,
    Best,
}

impl Level {
    pub const ALL: [Self; 4] = [Self::Saver, Self::Balanced, Self::Smart, Self::Best];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Saver => "saver",
            Self::Balanced => "balanced",
            Self::Smart => "smart",
            Self::Best => "best",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|level| level.as_str() == raw)
    }
}

/// The kinds of work that a text model does. Each has a level of its own.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Work {
    Ideas,
    Research,
    Script,
    Scenes,
    Translation,
    /// Changes to the scenes that somebody asks for in words.
    Edits,
    /// What to look for in the libraries, and which find to use.
    Footage,
    /// Moving illustrations and scenes drawn from scratch.
    Drawing,
    /// Titles, descriptions and the parts that work as Shorts.
    Publishing,
    /// What Motivebox checks for itself: forbidden texts, and drawings of a host.
    Checks,
}

impl Work {
    pub const ALL: [Self; 10] = [
        Self::Ideas,
        Self::Research,
        Self::Script,
        Self::Scenes,
        Self::Translation,
        Self::Edits,
        Self::Footage,
        Self::Drawing,
        Self::Publishing,
        Self::Checks,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ideas => "ideas",
            Self::Research => "research",
            Self::Script => "script",
            Self::Scenes => "scenes",
            Self::Translation => "translation",
            Self::Edits => "edits",
            Self::Footage => "footage",
            Self::Drawing => "drawing",
            Self::Publishing => "publishing",
            Self::Checks => "checks",
        }
    }

    /// What people hear and see of a video. One choice of a model for a whole video is about these.
    pub const OF_A_VIDEO: [Self; 2] = [Self::Script, Self::Drawing];

    /// Whether creators choose its level. Nobody pays for the checks, so nobody chooses them.
    pub fn is_chosen(self) -> bool {
        self != Self::Checks
    }

    /// Enough for the work, and not more: a clever model only where people hear or see it.
    pub fn usual_level(self) -> Level {
        match self {
            Self::Research | Self::Edits | Self::Footage | Self::Checks => Level::Saver,
            Self::Ideas | Self::Scenes | Self::Translation | Self::Publishing => Level::Balanced,
            Self::Script | Self::Drawing => Level::Smart,
        }
    }

    /// The work of a step that a text model does. None for voices, pictures, clips and exports.
    pub fn of_stage(stage: JobStage) -> Option<Self> {
        match stage {
            JobStage::TopicIdeas => Some(Self::Ideas),
            JobStage::Research => Some(Self::Research),
            JobStage::Script => Some(Self::Script),
            JobStage::ScenePlan => Some(Self::Scenes),
            JobStage::Translate => Some(Self::Translation),
            JobStage::Footage => Some(Self::Footage),
            JobStage::SceneVisuals
            | JobStage::SceneRegen
            | JobStage::CustomScene
            | JobStage::Film
            | JobStage::Soundtrack => Some(Self::Drawing),
            JobStage::PublishKit | JobStage::ShortMoments => Some(Self::Publishing),
            JobStage::Voice
            | JobStage::Transcribe
            | JobStage::SceneVoice
            | JobStage::CharacterSheet
            | JobStage::SceneClip
            | JobStage::SceneFootage
            | JobStage::OwnClip
            | JobStage::Render
            | JobStage::YoutubeUpload
            | JobStage::Thumbnail
            | JobStage::Short => None,
        }
    }
}

/// The price at another level. `credits` is the price at the usual one, and the weights say how
/// dear the levels are compared with each other. Always at least one credit.
pub fn scaled(credits: i64, weight: u32, usual_weight: u32) -> i64 {
    if credits <= 0 || weight == usual_weight {
        return credits;
    }
    let (weight, usual) = (i64::from(weight), i64::from(usual_weight.max(1)));
    (credits * weight + usual - 1).div_euclid(usual).max(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_read_back() {
        for level in Level::ALL {
            assert_eq!(Level::parse(level.as_str()), Some(level));
            assert_eq!(serde_json::json!(level), level.as_str());
        }
        for work in Work::ALL {
            assert_eq!(serde_json::json!(work), work.as_str());
        }
        assert_eq!(Level::parse("genius"), None);
    }

    #[test]
    fn a_dearer_level_costs_more_and_the_usual_one_costs_the_same() {
        // A script of 8 credits, usually by a model of weight 100.
        assert_eq!([25, 75, 100, 200].map(|w| scaled(8, w, 100)), [2, 6, 8, 16]);
        // An edit of 1 credit, usually by a model of weight 25.
        assert_eq!([25, 75, 100, 200].map(|w| scaled(1, w, 25)), [1, 3, 4, 8]);
        assert_eq!(scaled(1, 25, 100), 1, "never for nothing");
        assert_eq!(scaled(0, 200, 25), 0, "what is free stays free");
    }
}
