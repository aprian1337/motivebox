//! Ways to direct an episode. One decides how long pictures stay, what they are and how they change,
//! so that two episodes on the same subject do not look like the same template.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::scene_dsl::{CameraMotion, CaptionStyle, TransitionKind};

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
                "one clear idea per scene. Alternate the host, diagrams, comparisons and \
                 illustrated metaphors, and let each picture answer the sentence it is under."
            }
            Self::Documentary => {
                "a calm film about the real world. Most scenes are illustrated_pan, with a place, \
                 a person at work or an object that a camera could film. Hold each picture. Give a \
                 headline to at most one scene in three and leave the others null. Avoid \
                 split_compare and the host."
            }
            Self::CaseFile => {
                "an investigation. Open on the question, then show evidence one piece at a time: a \
                 document, a map, an object, a trace, a figure. Each scene answers one thing and \
                 raises the next, and the answer comes late. Headlines read like notes on a board, \
                 at most 4 words. A badge may name the exhibit."
            }
            Self::QuickCuts => {
                "speed. A new picture on every short phrase, also in the middle of a sentence. \
                 Headlines have 1 to 4 words and hit the strongest word. Change the kind of \
                 picture, its distance and its side every time. Nothing stays to be explained."
            }
            Self::Story => {
                "a story with one person, animal or place that the viewer follows from the first \
                 scene to the last. Keep naming the same subject in visual_prompt, so it stays \
                 recognisable, and move it through situations: calm, trouble, turn, outcome. The \
                 host may tell it. Few headlines, no badges."
            }
            Self::Numbers => {
                "figures carry it. Use kinetic_stat_callout for every figure the narration says, \
                 split_compare for a contrast, and motion_canvas for charts and diagrams that grow. \
                 Put each figure next to something familiar in size. Avoid illustrated_pan."
            }
        }
    }

    /// How much of the episode a camera shows, for the search that places footage.
    pub fn footage_rule(self) -> &'static str {
        match self {
            Self::Explainer => {
                "Usually half to two thirds of the scenes suit footage. Keep a mix, and leave \
                 scenes with a host alone unless the footage says much more."
            }
            Self::Documentary => {
                "This is a documentary: choose footage for nearly every scene, and leave out only \
                 what no camera can show. Prefer wide places, natural light and patient close ups."
            }
            Self::CaseFile => {
                "This is an investigation: choose footage or photographs for about two thirds of \
                 the scenes. Prefer objects, papers, hands, empty rooms and places seen from a \
                 distance."
            }
            Self::QuickCuts => {
                "This episode is cut fast: choose footage for about two thirds of the scenes. \
                 Prefer clear movement that reads in a second, and alternate close ups with wide \
                 views."
            }
            Self::Story => {
                "This is a story: choose footage only for places, weather and moments without a \
                 face, usually a third of the scenes. The drawn subject has to stay the same."
            }
            Self::Numbers => {
                "Figures and diagrams carry this episode: choose footage for a quarter to a third \
                 of the scenes, where the real thing behind a figure is worth seeing."
            }
        }
    }

    /// The nearest way to change scenes that belongs to this direction.
    pub fn transition(self, wanted: TransitionKind) -> TransitionKind {
        use TransitionKind::{Crossfade, Cut, SoftWipeLeft, SoftWipeUp};
        match (self, wanted) {
            (Self::QuickCuts | Self::CaseFile, _) => Cut,
            (Self::Documentary, SoftWipeLeft | SoftWipeUp) => Crossfade,
            (Self::Numbers, Crossfade) => SoftWipeUp,
            _ => wanted,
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
