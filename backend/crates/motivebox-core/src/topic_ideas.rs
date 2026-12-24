//! Topic ideas for a project: what a model drafted becomes an idea with a potential that can be
//! checked. The model only rates and explains. The sum, the level and how well an idea is supported
//! are worked out here, so the same ratings always give the same number.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::providers::CitedSource;

/// Factors are rated from 0 to this.
pub const MAX_RATING: u8 = 4;
/// A claim about the outside world counts for at most this much when no source backs it.
const UNSUPPORTED_RATING: u8 = 2;
/// Sites that must agree before an idea is called well supported.
const WELL_SUPPORTED_SITES: usize = 3;
/// Share of words two titles have in common before they are the same topic.
const SAME_TOPIC: f64 = 0.6;
const LENGTHS_SEC: [i32; 4] = [30, 45, 60, 90];

/// Why people would watch and share. The first three follow what research on shared articles found
/// (Berger and Milkman, 2012): surprise and interest, strong feelings, and practical use.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum FactorKind {
    /// It opens a question people want closed.
    Curiosity,
    /// It moves people: awe, amusement, anger or worry.
    Feeling,
    /// Someone can do something with it.
    Usefulness,
    /// People look for this already.
    Demand,
    /// There is a reason to make it now.
    Timing,
    /// Others have not said it like this yet.
    Room,
}

impl FactorKind {
    pub const ALL: [Self; 6] = [
        Self::Curiosity,
        Self::Feeling,
        Self::Usefulness,
        Self::Demand,
        Self::Timing,
        Self::Room,
    ];

    /// Points out of 100 for a full rating.
    fn weight(self) -> u32 {
        match self {
            Self::Curiosity => 22,
            Self::Feeling => 18,
            Self::Usefulness => 15,
            Self::Demand => 20,
            Self::Timing => 10,
            Self::Room => 15,
        }
    }

    /// Whether only the outside world can show it.
    fn needs_source(self) -> bool {
        matches!(self, Self::Demand | Self::Timing | Self::Room)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct IdeaFactor {
    pub kind: FactorKind,
    /// From 0 to 4.
    pub rating: u8,
    pub reason: String,
    /// The rating was lowered because no source backs it.
    #[serde(default)]
    pub lowered: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PotentialLevel {
    LongShot,
    Fair,
    Strong,
    VeryStrong,
}

impl PotentialLevel {
    fn of(potential: u8) -> Self {
        match potential {
            75.. => Self::VeryStrong,
            60.. => Self::Strong,
            45.. => Self::Fair,
            _ => Self::LongShot,
        }
    }
}

/// How much of an idea rests on sources from different sites.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum IdeaSupport {
    None,
    Some,
    Good,
}

/// How likely advertisers are to stay away from the subject.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum AdRisk {
    Low,
    Medium,
    High,
}

/// Something a source says, for the script to build on.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct IdeaFact {
    pub text: String,
    /// Position in the idea's own `sources`, from 0.
    pub source: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct TopicIdea {
    pub title: String,
    /// What the episode has to answer, and for whom.
    pub question: String,
    /// A few words for the opening card.
    pub cover_line: String,
    /// The first sentence of the video.
    pub hook: String,
    /// What makes it different from what is out there.
    pub angle: String,
    /// Why it belongs on this channel.
    pub fit: String,
    /// From 0 to 100, to compare ideas with each other. It does not predict views.
    pub potential: u8,
    pub level: PotentialLevel,
    pub support: IdeaSupport,
    pub factors: Vec<IdeaFactor>,
    pub ad_risk: AdRisk,
    pub ad_note: String,
    pub length_sec: i32,
    /// What the video could show.
    pub shots: Vec<String>,
    pub facts: Vec<IdeaFact>,
    pub sources: Vec<CitedSource>,
}

impl TopicIdea {
    /// The brief of an episode made from this idea.
    pub fn brief(&self) -> String {
        format!(
            "{}\n\nAngle: {}\nOpen with: {}",
            self.question, self.angle, self.hook
        )
    }

    /// The facts as research notes.
    pub fn notes(&self) -> String {
        self.facts
            .iter()
            .map(|fact| fact.text.as_str())
            .collect::<Vec<_>>()
            .join("\n")
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct DraftFact {
    pub text: String,
    /// The number of a source in the list the model was given, from 1.
    pub source: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DraftRating {
    pub rating: i64,
    pub reason: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DraftRatings {
    pub curiosity: DraftRating,
    pub feeling: DraftRating,
    pub usefulness: DraftRating,
    pub demand: DraftRating,
    pub timing: DraftRating,
    pub room: DraftRating,
}

/// An idea as the model writes it.
#[derive(Debug, Clone, Deserialize)]
pub struct IdeaDraft {
    pub title: String,
    pub question: String,
    pub cover_line: String,
    pub hook: String,
    pub angle: String,
    pub fit: String,
    pub ratings: DraftRatings,
    pub ad_risk: AdRisk,
    pub ad_note: String,
    pub length_sec: i64,
    pub shots: Vec<String>,
    pub facts: Vec<DraftFact>,
}

impl DraftRatings {
    fn of(&self, kind: FactorKind) -> &DraftRating {
        match kind {
            FactorKind::Curiosity => &self.curiosity,
            FactorKind::Feeling => &self.feeling,
            FactorKind::Usefulness => &self.usefulness,
            FactorKind::Demand => &self.demand,
            FactorKind::Timing => &self.timing,
            FactorKind::Room => &self.room,
        }
    }
}

/// Turns drafts into ideas, best first. Leaves out what the project already made or answered, what
/// repeats another draft, and facts whose source does not exist.
pub fn finish(drafts: Vec<IdeaDraft>, sources: &[CitedSource], taken: &[String]) -> Vec<TopicIdea> {
    let mut known: Vec<HashSet<String>> = taken.iter().map(|title| words_of(title)).collect();
    let mut ideas = Vec::new();
    for draft in drafts {
        let words = words_of(&draft.title);
        if draft.title.trim().is_empty()
            || draft.question.trim().is_empty()
            || known.iter().any(|other| same_topic(&words, other))
        {
            continue;
        }
        known.push(words);
        ideas.push(finish_one(draft, sources));
    }
    ideas.sort_by_key(|idea| std::cmp::Reverse(idea.potential));
    ideas
}

fn finish_one(draft: IdeaDraft, all: &[CitedSource]) -> TopicIdea {
    let mut sources: Vec<CitedSource> = Vec::new();
    let mut facts = Vec::new();
    for fact in draft.facts {
        let source = usize::try_from(fact.source - 1)
            .ok()
            .and_then(|i| all.get(i));
        let Some(source) = source.filter(|s| is_web_page(&s.url)) else {
            continue;
        };
        if fact.text.trim().is_empty() {
            continue;
        }
        let at = sources
            .iter()
            .position(|s| s.url == source.url)
            .unwrap_or_else(|| {
                sources.push(source.clone());
                sources.len() - 1
            });
        facts.push(IdeaFact {
            text: fact.text.trim().to_string(),
            source: at,
        });
    }
    let sites: HashSet<&str> = sources.iter().map(|s| s.domain.as_str()).collect();
    let support = match sites.len() {
        0 => IdeaSupport::None,
        n if n < WELL_SUPPORTED_SITES => IdeaSupport::Some,
        _ => IdeaSupport::Good,
    };

    let factors: Vec<IdeaFactor> = FactorKind::ALL
        .into_iter()
        .map(|kind| {
            let rated = draft.ratings.of(kind);
            let rating = rated.rating.clamp(0, i64::from(MAX_RATING)) as u8;
            let allowed = if kind.needs_source() && support == IdeaSupport::None {
                rating.min(UNSUPPORTED_RATING)
            } else {
                rating
            };
            IdeaFactor {
                kind,
                rating: allowed,
                reason: rated.reason.trim().to_string(),
                lowered: allowed < rating,
            }
        })
        .collect();
    let potential = potential_of(&factors);
    TopicIdea {
        title: draft.title.trim().to_string(),
        question: draft.question.trim().to_string(),
        cover_line: draft.cover_line.trim().to_string(),
        hook: draft.hook.trim().to_string(),
        angle: draft.angle.trim().to_string(),
        fit: draft.fit.trim().to_string(),
        potential,
        level: PotentialLevel::of(potential),
        support,
        factors,
        ad_risk: draft.ad_risk,
        ad_note: draft.ad_note.trim().to_string(),
        length_sec: LENGTHS_SEC
            .into_iter()
            .min_by_key(|sec| (i64::from(*sec) - draft.length_sec).abs())
            .unwrap_or(60),
        shots: draft
            .shots
            .into_iter()
            .map(|shot| shot.trim().to_string())
            .filter(|shot| !shot.is_empty())
            .take(5)
            .collect(),
        facts,
        sources,
    }
}

fn potential_of(factors: &[IdeaFactor]) -> u8 {
    let points: u32 = factors
        .iter()
        .map(|f| f.kind.weight() * u32::from(f.rating))
        .sum();
    // The weights add up to 100, so this stays within a byte.
    (points / u32::from(MAX_RATING)) as u8
}

fn is_web_page(url: &str) -> bool {
    url.starts_with("https://") || url.starts_with("http://")
}

/// The words that carry a title. Short ones are mostly grammar, in every language we speak.
fn words_of(title: &str) -> HashSet<String> {
    let words = |min: usize| -> HashSet<String> {
        title
            .to_lowercase()
            .split(|c: char| !c.is_alphanumeric())
            .filter(|word| word.chars().count() >= min)
            .map(str::to_string)
            .collect()
    };
    let long = words(4);
    if long.is_empty() { words(1) } else { long }
}

fn same_topic(a: &HashSet<String>, b: &HashSet<String>) -> bool {
    if a.is_empty() || b.is_empty() {
        return false;
    }
    let shared = a.intersection(b).count() as f64;
    shared / a.union(b).count() as f64 >= SAME_TOPIC
}

#[cfg(test)]
mod tests {
    use super::*;

    fn source(n: usize) -> CitedSource {
        CitedSource {
            url: format!("https://site{n}.example/page"),
            title: format!("Page {n}"),
            domain: format!("site{n}.example"),
            snippet: String::new(),
            published_at: None,
        }
    }

    fn draft(title: &str, rating: i64, facts: &[i64]) -> IdeaDraft {
        let rated = || DraftRating {
            rating,
            reason: " because ".to_string(),
        };
        IdeaDraft {
            title: title.to_string(),
            question: "What happens?".to_string(),
            cover_line: "Look".to_string(),
            hook: "It starts here.".to_string(),
            angle: "The other side".to_string(),
            fit: "Same subject".to_string(),
            ratings: DraftRatings {
                curiosity: rated(),
                feeling: rated(),
                usefulness: rated(),
                demand: rated(),
                timing: rated(),
                room: rated(),
            },
            ad_risk: AdRisk::Low,
            ad_note: String::new(),
            length_sec: 70,
            shots: vec!["  ".to_string(), "Rain".to_string()],
            facts: facts
                .iter()
                .map(|&source| DraftFact {
                    text: format!("Fact from {source}"),
                    source,
                })
                .collect(),
        }
    }

    #[test]
    fn full_ratings_give_a_hundred_and_none_give_zero() {
        let sources = [source(1), source(2), source(3)];
        let best = &finish(vec![draft("Moon dust", 4, &[1, 2, 3])], &sources, &[])[0];
        assert_eq!(best.potential, 100);
        assert_eq!(best.level, PotentialLevel::VeryStrong);
        assert_eq!(best.support, IdeaSupport::Good);
        let worst = &finish(vec![draft("Moon dust", -3, &[1])], &sources, &[])[0];
        assert_eq!(worst.potential, 0);
        assert_eq!(worst.level, PotentialLevel::LongShot);
    }

    #[test]
    fn claims_about_the_world_count_for_less_without_a_source() {
        let idea = &finish(vec![draft("Moon dust", 9, &[0, 7, -1])], &[source(1)], &[])[0];
        assert_eq!(idea.support, IdeaSupport::None);
        assert!(idea.facts.is_empty(), "a fact needs a source that exists");
        // 22 + 18 + 15 in full, and half of 20 + 10 + 15.
        assert_eq!(idea.potential, 77);
        let lowered: Vec<_> = idea.factors.iter().filter(|f| f.lowered).collect();
        assert_eq!(lowered.len(), 3);
        assert!(lowered.iter().all(|f| f.rating == 2));
    }

    #[test]
    fn best_comes_first_and_repeats_are_left_out() {
        let ideas = finish(
            vec![
                draft("Why cats purr at night", 1, &[1]),
                draft("The night why cats purr", 4, &[1]),
                draft("Kenapa langit malam gelap?", 4, &[1]),
                draft("How bridges breathe", 3, &[1]),
            ],
            &[source(1)],
            &["Kenapa langit malam itu gelap".to_string()],
        );
        let titles: Vec<_> = ideas.iter().map(|i| i.title.as_str()).collect();
        assert_eq!(titles, ["How bridges breathe", "Why cats purr at night"]);
    }

    #[test]
    fn facts_point_at_the_ideas_own_sources() {
        let mut bad = source(3);
        bad.url = "javascript:alert(1)".to_string();
        let all = [source(1), source(2), bad];
        let idea = &finish(vec![draft("Moon dust", 2, &[2, 3, 2, 1])], &all, &[])[0];
        let urls: Vec<_> = idea.sources.iter().map(|s| s.domain.as_str()).collect();
        assert_eq!(urls, ["site2.example", "site1.example"]);
        let at: Vec<_> = idea.facts.iter().map(|f| f.source).collect();
        assert_eq!(at, [0, 0, 1]);
        assert_eq!(idea.length_sec, 60);
        assert_eq!(idea.shots, ["Rain"]);
    }
}
