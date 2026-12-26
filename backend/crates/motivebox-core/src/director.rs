//! Ways to direct an episode. One decides how long pictures stay, what they are and how they change,
//! so that two episodes on the same subject do not look like the same template. What each step of the
//! AI has to know about a direction is in `modes/`, and it reads only its own part of the chosen one.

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
    FirstPerson,
    Versus,
    ThroughTime,
    Countdown,
}

/// The parts of a guide in `modes/`, one for each step of the AI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Part {
    /// For the words, before anything is seen.
    Script,
    /// For cutting the narration into scenes.
    Plan,
    /// For what the scenes share.
    World,
    /// For making one scene.
    Scene,
    /// For looking at a scene that was made.
    Check,
}

/// How things move and what makes a scene look like a slide, in every direction.
pub const CRAFT_GUIDE: &str = include_str!("modes/craft.md");

impl Direction {
    pub const ALL: [Self; 10] = [
        Self::Explainer,
        Self::Documentary,
        Self::CaseFile,
        Self::QuickCuts,
        Self::Story,
        Self::Numbers,
        Self::FirstPerson,
        Self::Versus,
        Self::ThroughTime,
        Self::Countdown,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Explainer => "explainer",
            Self::Documentary => "documentary",
            Self::CaseFile => "case_file",
            Self::QuickCuts => "quick_cuts",
            Self::Story => "story",
            Self::Numbers => "numbers",
            Self::FirstPerson => "first_person",
            Self::Versus => "versus",
            Self::ThroughTime => "through_time",
            Self::Countdown => "countdown",
        }
    }

    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|d| d.as_str() == name)
    }

    /// About how long one scene lasts.
    pub fn scene_ms(self) -> u32 {
        match self {
            Self::Documentary | Self::Story => 6_500,
            Self::FirstPerson | Self::ThroughTime => 5_500,
            Self::Explainer | Self::Countdown => 5_000,
            Self::CaseFile | Self::Numbers | Self::Versus => 4_500,
            Self::QuickCuts => 2_700,
        }
    }

    /// About how long one piece of footage stays before the next one.
    pub fn shot_ms(self) -> u32 {
        match self {
            Self::Documentary => 4_500,
            Self::Story => 4_000,
            Self::Explainer | Self::Numbers | Self::FirstPerson | Self::ThroughTime => 3_500,
            Self::CaseFile | Self::Versus | Self::Countdown => 2_800,
            Self::QuickCuts => 1_800,
        }
    }

    fn skill(self) -> &'static str {
        match self {
            Self::Explainer => include_str!("modes/explainer.md"),
            Self::Documentary => include_str!("modes/documentary.md"),
            Self::CaseFile => include_str!("modes/case_file.md"),
            Self::QuickCuts => include_str!("modes/quick_cuts.md"),
            Self::Story => include_str!("modes/story.md"),
            Self::Numbers => include_str!("modes/numbers.md"),
            Self::FirstPerson => include_str!("modes/first_person.md"),
            Self::Versus => include_str!("modes/versus.md"),
            Self::ThroughTime => include_str!("modes/through_time.md"),
            Self::Countdown => include_str!("modes/countdown.md"),
        }
    }

    /// What one step of the AI has to know to work in this direction.
    pub fn guide(self, part: Part) -> &'static str {
        let after = self
            .skill()
            .split_once(&format!("# {part:?}\n"))
            .map_or("", |(_, after)| after);
        after.split("\n# ").next().unwrap_or_default().trim()
    }

    /// The briefs that gain the most from it.
    fn suits(self) -> &'static str {
        match self {
            Self::Explainer => "how or why something works, one mechanism to understand",
            Self::Documentary => "animals, places, nature and people that are worth watching",
            Self::CaseFile => "a mystery, a mistake, a crime, a claim that has to be tested",
            Self::QuickCuts => "a light subject with many small surprises, up to a minute",
            Self::Story => "a brief that asks for a tale, a sketch or fiction",
            Self::Numbers => "sizes, amounts, money, speed: the wonder is in how much",
            Self::FirstPerson => {
                "something that happens to a body or in a place nobody can visit, told as if the \
                 viewer were there: what if you, a day as, inside of, the last minutes of"
            }
            Self::Versus => "two things people weigh against each other",
            Self::ThroughTime => {
                "how a place, a thing or a life changed over years or ages, or what comes after"
            }
            Self::Countdown => "the most, the strangest, the deadliest: three to five of a kind",
        }
    }

    pub fn camera(self, wanted: CameraMotion) -> CameraMotion {
        match (self, wanted) {
            // A long look that stands still looks like a frozen video.
            (Self::Documentary | Self::FirstPerson, CameraMotion::Static) => {
                CameraMotion::SlowPushIn
            }
            _ => wanted,
        }
    }

    /// The captions an episode gets when nobody chose any, and how many words they show at once.
    pub fn captions(self) -> (CaptionStyle, u8) {
        match self {
            Self::Documentary => (CaptionStyle::CleanSubtitleBar, 6),
            Self::CaseFile | Self::FirstPerson | Self::ThroughTime => {
                (CaptionStyle::CleanSubtitleBar, 4)
            }
            Self::QuickCuts => (CaptionStyle::KineticPop, 2),
            Self::Explainer | Self::Story | Self::Numbers | Self::Versus | Self::Countdown => {
                (CaptionStyle::WordHighlightPill, 4)
            }
        }
    }
}

/// How many scenes suit a narration of this length.
fn scene_count(direction: Direction, narration_ms: u32) -> u32 {
    let least = (narration_ms / 5_000).clamp(1, 3);
    (narration_ms / direction.scene_ms()).max(least)
}

/// What the scene planner reads about directing.
pub fn directing_rules(direction: Direction, narration_ms: u32) -> String {
    format!(
        "Direct it as {}, about {} scenes:\n{}",
        direction.as_str(),
        scene_count(direction, narration_ms),
        direction.guide(Part::Plan)
    )
}

/// The question which direction an episode gets when nobody chose one. `recent`, the project's last
/// episodes with the newest first, keeps a channel from repeating itself.
pub fn choosing_rules(recent: &[Direction]) -> String {
    let list: String = Direction::ALL
        .into_iter()
        .map(|d| format!("- {}: {}\n", d.as_str(), d.suits()))
        .collect();
    let used: Vec<&str> = recent.iter().take(2).map(|d| d.as_str()).collect();
    let avoid = if used.is_empty() {
        String::new()
    } else {
        format!(
            " The last episodes of this channel were {}. Choose another one unless this episode \
             clearly needs the same.",
            used.join(" and ")
        )
    };
    format!(
        "You decide in which way a short video is told, before it is written. Choose the way that \
         this episode gains the most from. When the brief itself names a way, take that one.{avoid}\n\
         {list}"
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
    fn every_direction_has_every_part_of_its_guide() {
        for d in Direction::ALL {
            for part in [
                Part::Script,
                Part::Plan,
                Part::World,
                Part::Scene,
                Part::Check,
            ] {
                let guide = d.guide(part);
                assert!(guide.len() > 60, "{d:?} says nothing for {part:?}");
                assert!(
                    !format!("\n{guide}").contains("\n# "),
                    "{d:?} {part:?} runs into the next part"
                );
            }
        }
    }

    #[test]
    fn a_plan_reads_the_chosen_direction_and_no_other() {
        let rules = directing_rules(Direction::QuickCuts, 60_000);
        assert!(rules.starts_with("Direct it as quick_cuts, about 22 scenes"));
        assert!(rules.contains(Direction::QuickCuts.guide(Part::Plan)));
        assert!(!rules.contains(Direction::QuickCuts.guide(Part::Scene)));
    }

    #[test]
    fn choosing_avoids_the_last_ones() {
        let rules = choosing_rules(&[Direction::Story, Direction::Numbers, Direction::CaseFile]);
        assert!(rules.contains("were story and numbers."));
        assert_eq!(rules.matches("\n- ").count(), Direction::ALL.len());
        assert!(!choosing_rules(&[]).contains("last episodes"));
    }

    #[test]
    fn a_long_narration_stays_within_what_a_document_holds() {
        for d in Direction::ALL {
            let most = scene_count(d, 600_000) as usize;
            assert!(most < crate::scene_dsl::MAX_SCENES_PER_DOCUMENT);
        }
    }
}
