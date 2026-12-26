//! Long episodes, taken apart so that no model, voice or listener gets ten minutes at once.
//!
//! A script marks its chapters with lines such as `## The first crack`. They are never spoken.

use serde::{Deserialize, Serialize};

use crate::domain::WordCue;
use crate::error::{MotiveboxError, Result};
use crate::retime::word_positions;
use crate::scene_dsl::TransitionKind;
use crate::scene_planner::ScenePlan;
use crate::story::{is_marked, said_in};

/// From this target length a script is outlined first and then written chapter by chapter.
pub const LONG_SCRIPT_SEC: u32 = 150;
/// The planner gets at most this much narration in one question.
const MAX_SECTION_MS: u32 = 150_000;
/// How long the pieces are when a stretch without chapters has to be cut.
const CUT_SECTION_MS: u32 = 110_000;
/// Voices lose their tone, and some refuse, when a text is longer than this.
pub const MAX_TAKE_CHARS: usize = 2_600;
pub const MAX_TITLE_CHARS: usize = 80;

/// The title of a `## Title` line, empty when nobody wrote one yet.
pub(crate) fn heading(line: &str) -> Option<&str> {
    let line = line.trim();
    let title = line.trim_start_matches('#');
    let marks = line.len() - title.len();
    let marked = title.is_empty() || title.starts_with(char::is_whitespace);
    ((1..=3).contains(&marks) && marked).then(|| title.trim())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chapter {
    /// Absent for what comes before the first title.
    pub title: Option<String>,
    pub text: String,
}

/// The chapters that say something. A script without titles is one chapter without a title.
pub fn chapters(script: &str) -> Vec<Chapter> {
    let mut found = vec![Chapter {
        title: None,
        text: String::new(),
    }];
    for line in script.lines() {
        match (heading(line), found.last_mut()) {
            (Some(title), _) => found.push(Chapter {
                title: (!title.is_empty()).then(|| title.chars().take(MAX_TITLE_CHARS).collect()),
                text: String::new(),
            }),
            (None, Some(chapter)) => {
                if let Some(said) = said_in(line) {
                    chapter.text.push_str(said);
                    chapter.text.push('\n');
                }
            }
            (None, None) => {}
        }
    }
    for chapter in &mut found {
        chapter.text = chapter.text.trim().to_string();
    }
    found.retain(|chapter| !chapter.text.is_empty());
    found
}

/// What is said aloud. The same text when the script has no chapters and no characters.
pub fn spoken(script: &str) -> String {
    let silent = |line: &str| heading(line).is_some() || is_marked(line);
    if !script.lines().any(silent) {
        return script.to_string();
    }
    chapters(script)
        .into_iter()
        .map(|chapter| chapter.text)
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// What the voice records in one go. Chapters start a new take, so the pause falls between them.
pub fn takes(script: &str) -> Vec<String> {
    let text = spoken(script);
    if text.chars().count() <= MAX_TAKE_CHARS {
        return vec![text];
    }
    let mut takes = Vec::new();
    for chapter in chapters(script) {
        let mut take = String::new();
        for sentence in sentences(&chapter.text) {
            let longer = take.chars().count() + sentence.chars().count() > MAX_TAKE_CHARS;
            if longer && !take.trim().is_empty() {
                takes.push(std::mem::take(&mut take).trim().to_string());
            }
            take.push_str(sentence);
        }
        if !take.trim().is_empty() {
            takes.push(take.trim().to_string());
        }
    }
    takes
}

/// Pieces that end with a sentence or a line and keep the space after it. A sentence that is too
/// long for a take is cut between words.
fn sentences(text: &str) -> Vec<&str> {
    let mut pieces = Vec::new();
    let (mut start, mut space, mut length, mut last) = (0, None, 0, ' ');
    for (at, letter) in text.char_indices() {
        if letter.is_whitespace() {
            let end = at + letter.len_utf8();
            if letter == '\n' || matches!(last, '.' | '!' | '?' | '…') {
                pieces.push(&text[start..end]);
                (start, space, length) = (end, None, 0);
            } else {
                space = Some(end);
            }
        }
        length += 1;
        if length > MAX_TAKE_CHARS {
            let end = space.unwrap_or(at);
            if end > start {
                pieces.push(&text[start..end]);
                (start, space) = (end, None);
                length = text[start..at].chars().count();
            }
        }
        last = letter;
    }
    pieces.push(&text[start..]);
    pieces
}

/// A stretch of the narration that is planned in one go. The words go from `first` up to `end`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Section {
    pub title: Option<String>,
    pub first: usize,
    pub end: usize,
}

/// Finds the chapters of the script in what was really said, and cuts what is still too long at
/// the end of a sentence.
pub fn sections(script: &str, words: &[WordCue]) -> Vec<Section> {
    let chapters = chapters(script);
    let mut starts: Vec<(Option<String>, usize)> = Vec::new();
    if chapters.len() > 1 {
        let mut written = 0;
        let mut at = Vec::new();
        for chapter in &chapters {
            at.push(written);
            written += chapter.text.split_whitespace().count();
        }
        let heard = word_positions(&spoken(script), words, &at);
        for (chapter, first) in chapters.into_iter().zip(heard) {
            // A chapter that nobody recorded has no words.
            if starts.last().is_some_and(|(_, last)| *last >= first) {
                starts.pop();
            }
            starts.push((chapter.title, first));
        }
        starts.retain(|(_, first)| *first < words.len());
    } else {
        let title = chapters.into_iter().next().and_then(|c| c.title);
        starts.push((title, 0));
    }
    if let Some(first) = starts.first_mut() {
        first.1 = 0;
    }

    let mut sections = Vec::new();
    for (i, (title, first)) in starts.iter().enumerate() {
        let end = starts.get(i + 1).map_or(words.len(), |next| next.1);
        cut(title.clone(), *first, end, words, &mut sections);
    }
    sections
}

fn cut(
    title: Option<String>,
    first: usize,
    end: usize,
    words: &[WordCue],
    sections: &mut Vec<Section>,
) {
    let Some((from, last)) = words.get(first).zip(words.get(end.wrapping_sub(1))) else {
        return;
    };
    let length = last.end_ms.saturating_sub(from.start_ms);
    let parts = if length > MAX_SECTION_MS {
        length.div_ceil(CUT_SECTION_MS)
    } else {
        1
    };
    let (mut title, mut start) = (title, first);
    for part in 1..parts {
        let wanted = from.start_ms + length / parts * part;
        let ends_well = |i: &usize| words[*i].word.trim_end().ends_with(['.', '!', '?', '…']);
        let near = |i: &usize| words[*i].end_ms.abs_diff(wanted);
        let at = (start..end - 1)
            .filter(ends_well)
            .min_by_key(near)
            .filter(|i| near(i) < CUT_SECTION_MS / 3)
            .or_else(|| (start..end - 1).min_by_key(near));
        if let Some(at) = at {
            sections.push(Section {
                title: title.take(),
                first: start,
                end: at + 1,
            });
            start = at + 1;
        }
    }
    sections.push(Section {
        title,
        first: start,
        end,
    });
}

/// Puts the plans of all sections in one. Each one keeps to its own words, and a section always
/// ends on a cut.
pub fn join_plans(parts: Vec<(Section, ScenePlan)>) -> Result<ScenePlan> {
    let mut whole: Option<ScenePlan> = None;
    for (section, mut plan) in parts {
        let last = section.end.saturating_sub(1);
        let mut before = section.first;
        plan.scenes.retain(|scene| {
            let ahead = scene.last_word_index >= before && before <= last;
            if ahead {
                before = scene.last_word_index + 1;
            }
            ahead
        });
        let (Some(opening), true) = (plan.scenes.first_mut(), section.first < section.end) else {
            return Err(MotiveboxError::provider_transient(
                "scene_planner",
                "the model left out a part of the episode",
            ));
        };
        opening.chapter = section.title;
        if let Some(closing) = plan.scenes.last_mut() {
            closing.last_word_index = last;
            closing.transition_out = TransitionKind::Cut;
        }
        plan.emphasis_word_indices
            .retain(|i| (section.first..section.end).contains(i));
        match &mut whole {
            Some(whole) => {
                whole.scenes.append(&mut plan.scenes);
                whole
                    .emphasis_word_indices
                    .append(&mut plan.emphasis_word_indices);
            }
            None => whole = Some(plan),
        }
    }
    whole.ok_or_else(|| MotiveboxError::Validation("there is no narration to plan".to_string()))
}

/// How many titled chapters suit a script of this length, after its opening.
pub fn chapter_count(target_sec: u32) -> u32 {
    (target_sec / 80).clamp(2, 8)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::director::Direction;
    use crate::scene_dsl::{CameraMotion, SceneTemplate};
    use crate::scene_planner::PlannedScene;

    const SCRIPT: &str = "Nobody saw it coming. It was 1912.\n\n## The ship\n\nIt was huge. It \
                          was new.\n\n## The night\n\nThe sea was flat. Then it hit.";

    fn say(text: &str, ms_per_word: u32) -> Vec<WordCue> {
        (0..)
            .zip(text.split_whitespace())
            .map(|(i, word)| WordCue {
                word: word.to_string(),
                start_ms: i * ms_per_word,
                end_ms: (i + 1) * ms_per_word - 50,
                emphasis: false,
                speaker: None,
            })
            .collect()
    }

    #[test]
    fn titles_are_never_spoken() {
        let found = chapters(SCRIPT);
        let titles: Vec<_> = found.iter().map(|c| c.title.as_deref()).collect();
        assert_eq!(titles, [None, Some("The ship"), Some("The night")]);
        assert_eq!(found[1].text, "It was huge. It was new.");
        assert!(!spoken(SCRIPT).contains("The ship"));
        assert_eq!(spoken("One.\n\n## \n\nTwo."), "One.\n\nTwo.");
        // Someone's own text is left exactly as it is.
        let plain = "Our #1 tip.\n#winning is not a title ";
        assert_eq!(spoken(plain), plain);
    }

    #[test]
    fn long_texts_are_recorded_in_takes_without_losing_a_word() {
        assert_eq!(takes(SCRIPT).len(), 1);
        let body = "This sentence is here to fill up time. ".repeat(100);
        let script = format!(
            "Opening line.\n\n## One\n\n{body}\n\n## Two\n\n{}",
            "word ".repeat(900)
        );
        let all = takes(&script);
        assert_eq!(all[0], "Opening line.");
        assert!(all.iter().all(|t| t.chars().count() <= MAX_TAKE_CHARS));
        assert!(all[1].ends_with("time."));
        let words = |text: &str| text.split_whitespace().count();
        assert_eq!(
            all.iter().map(|t| words(t)).sum::<usize>(),
            words(&spoken(&script))
        );
    }

    #[test]
    fn chapters_are_found_in_a_recording_that_says_it_slightly_differently() {
        let heard = say(
            "Nobody saw it coming. It was nineteen twelve. It was so huge. It was new. The sea \
             was flat. Then it hit.",
            400,
        );
        let found = sections(SCRIPT, &heard);
        let firsts: Vec<_> = found.iter().map(|s| heard[s.first].word.as_str()).collect();
        assert_eq!(firsts, ["Nobody", "It", "The"]);
        assert_eq!(found[2].title.as_deref(), Some("The night"));
        assert_eq!(found.last().unwrap().end, heard.len());
    }

    #[test]
    fn a_long_stretch_without_chapters_is_cut_at_sentences() {
        let text = "One two three four five six seven eight. ".repeat(100);
        let words = say(&text, 400); // 320 seconds
        let found = sections(&text, &words);
        assert_eq!(found.len(), 3);
        let mut next = 0;
        for section in &found {
            assert_eq!(section.first, next);
            assert!(words[section.end - 1].word.ends_with('.'));
            next = section.end;
        }
        assert_eq!(next, words.len());
        assert_eq!(sections("a b c", &say("a b c", 400)).len(), 1);
    }

    #[test]
    fn plans_of_sections_become_one_with_chapter_openings() {
        let scene = |last_word_index| PlannedScene {
            last_word_index,
            chapter: None,
            template: SceneTemplate::MotionCanvas,
            headline: None,
            stat_value: None,
            badge: None,
            visual_prompt: String::new(),
            expression: None,
            camera_motion: CameraMotion::Static,
            transition_out: TransitionKind::Crossfade,
            shown_as: None,
            moment_word_index: None,
            moment_effect: None,
        };
        let plan = |ends: &[usize], stressed: &[usize]| ScenePlan {
            direction: Direction::Story,
            music: None,
            world: None,
            scenes: ends.iter().map(|end| scene(*end)).collect(),
            emphasis_word_indices: stressed.to_vec(),
        };
        let section = |title: Option<&str>, first, end| Section {
            title: title.map(str::to_string),
            first,
            end,
        };
        let whole = join_plans(vec![
            (section(None, 0, 10), plan(&[4, 30, 9], &[2, 12])),
            (section(Some("Two"), 10, 20), plan(&[3, 14, 17], &[12])),
        ])
        .unwrap();
        let ends: Vec<_> = whole.scenes.iter().map(|s| s.last_word_index).collect();
        assert_eq!(ends, [4, 9, 14, 19]);
        assert_eq!(whole.scenes[2].chapter.as_deref(), Some("Two"));
        assert_eq!(whole.scenes[1].transition_out, TransitionKind::Cut);
        assert_eq!(whole.emphasis_word_indices, [2, 12]);
        assert!(join_plans(vec![(section(None, 0, 5), plan(&[], &[]))]).is_err());
    }
}
