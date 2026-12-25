//! Ways to direct an episode. One decides how long pictures stay, what they are and how they change,
//! so that two episodes on the same subject do not look like the same template.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::scene_dsl::{CameraMotion, CaptionStyle};

#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    #[default]
    Explainer,
    Documentary,
    CaseFile,
    QuickCuts,
    Story,
    Numbers,
}

impl Direction {
    pub const ALL: [Self; 6] = [
        Self::Explainer,
        Self::Documentary,
        Self::CaseFile,
        Self::QuickCuts,
        Self::Story,
        Self::Numbers,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Explainer => "explainer",
            Self::Documentary => "documentary",
            Self::CaseFile => "case_file",
            Self::QuickCuts => "quick_cuts",
            Self::Story => "story",
            Self::Numbers => "numbers",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|d| d.as_str() == name)
    }

    /// About how long one scene lasts.
    pub fn scene_ms(self) -> u32 {
        match self {
            Self::Documentary | Self::Story => 6_500,
            Self::Explainer => 5_000,
            Self::CaseFile | Self::Numbers => 4_500,
            Self::QuickCuts => 2_700,
        }
    }

    /// About how long one piece of footage stays before the next one.
    pub fn shot_ms(self) -> u32 {
        match self {
            Self::Documentary => 4_500,
            Self::Story => 4_000,
            Self::Explainer | Self::Numbers => 3_500,
            Self::CaseFile => 2_800,
            Self::QuickCuts => 1_800,
        }
    }

    /// How the scenes are directed, for the scene planner.
    pub fn brief(self) -> &'static str {
        match self {
            Self::Explainer => {
                "one clear idea per scene, and each picture answers the sentence it is under. About \
                 half of it is footage, and the cut goes from the real thing to a drawing of what \
                 happens inside it."
            }
            Self::Documentary => {
                "a calm film about the real world. Nearly every scene is camera or mixed: wide \
                 places, natural light, patient close ups, a person at work. Hold each picture. \
                 Drawings only for what no camera can show."
            }
            Self::CaseFile => {
                "an investigation. Open on the question, then show evidence one piece at a time: a \
                 document, a map, an object, a trace, a figure. Each scene answers one thing and \
                 raises the next, and the answer comes late. Hard cuts, close details, light from \
                 one side."
            }
            Self::QuickCuts => {
                "speed. A new picture on every short phrase, also in the middle of a sentence. \
                 Change the kind of picture, its distance and its side every time. Large type may be \
                 the picture. Nothing stays to be explained."
            }
            Self::Story => {
                "a story with one person, animal or place that the viewer follows from the first \
                 scene to the last through calm, trouble, turn and outcome. The subject of the world \
                 is that hero, mostly drawn, and it stays the same in every scene. Footage only for \
                 places and weather."
            }
            Self::Numbers => {
                "figures carry it. Each figure becomes a thing people can feel: a pile, a distance, a \
                 crowd, a speed next to something familiar in size, and it grows or falls while it is \
                 said. Footage for a quarter of the scenes, where the real thing is worth seeing."
            }
        }
    }

    pub fn camera(self, wanted: CameraMotion) -> CameraMotion {
        match (self, wanted) {
            // A long look that stands still looks like a frozen video.
            (Self::Documentary, CameraMotion::Static) => CameraMotion::SlowPushIn,
            _ => wanted,
        }
    }

    /// The captions an episode gets when nobody chose any, and how many words they show at once.
    pub fn captions(self) -> (CaptionStyle, u8) {
        match self {
            Self::Documentary => (CaptionStyle::CleanSubtitleBar, 6),
            Self::CaseFile => (CaptionStyle::CleanSubtitleBar, 4),
            Self::QuickCuts => (CaptionStyle::KineticPop, 2),
            Self::Explainer | Self::Story | Self::Numbers => (CaptionStyle::WordHighlightPill, 4),
        }
    }
}

/// How many scenes suit a narration of this length.
fn scene_count(direction: Direction, narration_ms: u32) -> u32 {
    let least = (narration_ms / 5_000).clamp(1, 3);
    (narration_ms / direction.scene_ms()).max(least)
}

/// What the scene planner reads about directing. Without a choice it makes one that suits the
/// script, and `recent`, the project's last episodes with the newest first, keeps it from
/// repeating itself.
pub fn directing_rules(
    chosen: Option<Direction>,
    recent: &[Direction],
    narration_ms: u32,
) -> String {
    let line = |d: Direction| {
        format!(
            "{}, about {} scenes: {}",
            d.as_str(),
            scene_count(d, narration_ms),
            d.brief()
        )
    };
    if let Some(direction) = chosen {
        return format!("Direct it as {}", line(direction));
    }
    let list: String = Direction::ALL
        .into_iter()
        .map(|d| format!("- {}\n", line(d)))
        .collect();
    let used: Vec<&str> = recent.iter().take(2).map(|d| d.as_str()).collect();
    let avoid = if used.is_empty() {
        String::new()
    } else {
        format!(
            " The last episodes of this channel were {}. Choose another one unless this script \
             clearly needs the same.",
            used.join(" and ")
        )
    };
    format!(
        "Choose the direction that this script gains the most from, and follow it in every \
         scene.{avoid}\n{list}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_match_what_is_stored() {
        for d in Direction::ALL {
            assert_eq!(serde_json::to_value(d).unwrap(), d.as_str());
            assert_eq!(Direction::parse(d.as_str()), Some(d));
        }
        assert_eq!(Direction::parse("vlog"), None);
    }

    #[test]
    fn a_choice_is_followed_and_no_choice_avoids_the_last_ones() {
        let fixed = directing_rules(Some(Direction::QuickCuts), &[Direction::QuickCuts], 60_000);
        assert!(fixed.starts_with("Direct it as quick_cuts, about 22 scenes"));
        assert!(!fixed.contains("documentary,"));

        let open = directing_rules(
            None,
            &[Direction::Story, Direction::Numbers, Direction::CaseFile],
            60_000,
        );
        assert!(open.contains("were story and numbers."));
        assert_eq!(open.matches("\n- ").count(), 6);
        assert!(!directing_rules(None, &[], 60_000).contains("last episodes"));
    }

    #[test]
    fn a_long_narration_stays_within_what_a_document_holds() {
        for d in Direction::ALL {
            let most = scene_count(d, 600_000) as usize;
            assert!(most < crate::scene_dsl::MAX_SCENES_PER_DOCUMENT);
        }
    }
}
