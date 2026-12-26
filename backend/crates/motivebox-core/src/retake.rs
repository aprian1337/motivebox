//! One scene said again. The new take replaces a span of the recording, and everything after it
//! moves by the difference.

use uuid::Uuid;

use crate::chapters::heading;
use crate::domain::WordCue;
use crate::retime::{carry_emphasis, moved_word, stretch};
use crate::scene_dsl::{MIN_SCENE_DURATION_MS, SceneDocumentV1};
use crate::story::{has_speakers, said_in, script_of};

/// What stays around a word, so that its first and last sound are not cut.
const LEAD_MS: u32 = 60;
const TAIL_MS: u32 = 140;
/// The longest text for one scene.
pub const MAX_TAKE_CHARS: usize = 1_500;

/// The part of a recording that a take replaces. Empty where nothing was said.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct Span {
    pub from_ms: u32,
    pub to_ms: u32,
}

/// A new take, cut to its words.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct Take {
    /// Where the words are in the file that was recorded.
    pub cut: Span,
    /// How long it is in the narration. Silence fills what the cut does not.
    pub length_ms: u32,
    /// Their times count from the start of the cut.
    pub words: Vec<WordCue>,
}

/// Where the words of a scene are in the recording of `total_ms`.
pub fn span_of_scene(doc: &SceneDocumentV1, scene_id: &str, total_ms: u32) -> Option<Span> {
    let scene = doc.scenes.iter().find(|s| s.scene_id == scene_id)?;
    let words = &doc.captions.words;
    let (start, end) = (scene.start_ms, scene.start_ms + scene.duration_ms);
    let first = words.partition_point(|w| w.start_ms < start);
    let after = words.partition_point(|w| w.start_ms < end);
    let before = first
        .checked_sub(1)
        .map_or(0, |i| words[i].end_ms)
        .min(total_ms);
    let next = words
        .get(after)
        .map_or(total_ms, |w| w.start_ms)
        .min(total_ms);
    let (from_ms, to_ms) = match words.get(first..after) {
        Some([only @ .., last]) => (
            only.first()
                .unwrap_or(last)
                .start_ms
                .saturating_sub(LEAD_MS),
            last.end_ms + TAIL_MS,
        ),
        _ => (
            start.max(before + TAIL_MS),
            end.min(next.saturating_sub(LEAD_MS)),
        ),
    };
    let from_ms = from_ms.clamp(before.min(next), next);
    Some(Span {
        from_ms,
        to_ms: to_ms.clamp(from_ms, next),
    })
}

/// Cuts a recording of `file_ms` to its words, and makes it long enough for the scene it is for.
pub fn cut_take(
    doc: &SceneDocumentV1,
    scene_id: &str,
    span: Span,
    words: &[WordCue],
    file_ms: u32,
) -> Option<Take> {
    let scene = doc.scenes.iter().find(|s| s.scene_id == scene_id)?;
    let (first, last) = (words.first()?, words.last()?);
    let from_ms = first.start_ms.saturating_sub(LEAD_MS);
    let to_ms = (last.end_ms + TAIL_MS)
        .min(file_ms.max(last.end_ms))
        .max(from_ms + 1);
    // The scene keeps its shortest length, whatever the take is.
    let shortest =
        (MIN_SCENE_DURATION_MS + span.to_ms - span.from_ms).saturating_sub(scene.duration_ms);
    Some(Take {
        cut: Span { from_ms, to_ms },
        length_ms: (to_ms - from_ms).max(shortest),
        words: words
            .iter()
            .map(|w| WordCue {
                start_ms: w.start_ms.saturating_sub(from_ms),
                end_ms: w.end_ms.saturating_sub(from_ms),
                ..w.clone()
            })
            .collect(),
    })
}

/// The words of a recording after the take took the place of `span`.
pub fn replace_words(words: &[WordCue], span: Span, take: &Take) -> Vec<WordCue> {
    let replaced = replaced(words, span);
    let moved = |w: &WordCue, by: i64| WordCue {
        start_ms: shifted(w.start_ms, by),
        end_ms: shifted(w.end_ms, by),
        ..w.clone()
    };
    let mut said: Vec<WordCue> = take
        .words
        .iter()
        .map(|w| moved(w, i64::from(span.from_ms)))
        .collect();
    carry_emphasis(&words[replaced.clone()], &mut said);
    let mut next = words[..replaced.start].to_vec();
    next.extend(said);
    next.extend(
        words[replaced.end..]
            .iter()
            .map(|w| moved(w, growth(span, take))),
    );
    next
}

/// Puts the take into the scenes. The scene gets as much longer or shorter as its words did.
/// Returns `None` when the scene is gone or cannot be that short.
pub fn retake(
    doc: &SceneDocumentV1,
    scene_id: &str,
    narration_asset_id: Uuid,
    span: Span,
    take: &Take,
) -> Option<SceneDocumentV1> {
    let index = doc.scenes.iter().position(|s| s.scene_id == scene_id)?;
    let by = growth(span, take);
    let mut next = doc.clone();
    let scene = &mut next.scenes[index];
    let duration = shifted(scene.duration_ms, by);
    if duration < MIN_SCENE_DURATION_MS {
        return None;
    }
    stretch(scene, duration);
    scene.narration_segment = text_of(&take.words);
    for scene in &mut next.scenes[index + 1..] {
        scene.start_ms = shifted(scene.start_ms, by);
    }
    next.captions.words = replace_words(&doc.captions.words, span, take);
    next.audio.narration_asset_id = narration_asset_id;
    Some(next)
}

/// The script with the new words where the old ones were. `said` are the words of the recording
/// before the take.
pub fn rewrite_script(script: &str, said: &[WordCue], span: Span, take: &Take) -> String {
    let mut written: Vec<(usize, &str)> = Vec::new();
    let mut line_at = 0;
    for line in script.split_inclusive('\n') {
        if heading(line).is_none()
            && let Some(text) = said_in(line)
        {
            written.extend(text.split_whitespace().map(|word| {
                (
                    line_at + word.as_ptr() as usize - line.as_ptr() as usize,
                    word,
                )
            }));
        }
        line_at += line.len();
    }
    let words: Vec<&str> = written.iter().map(|(_, word)| *word).collect();
    let replaced = replaced(said, span);
    let cuts = moved_word(said, &words, &[replaced.start, replaced.end]);
    let (start, end) = (cuts[0], cuts[1].max(cuts[0]));
    let end_of = |i: usize| written[i].0 + written[i].1.len();
    if has_speakers(script) || take.words.iter().any(|w| w.speaker.is_some()) {
        let begin = written.get(start).map_or(script.len(), |(at, _)| *at);
        let end = if end > start { end_of(end - 1) } else { begin };
        return replace_lines(script, begin, end, &script_of(&take.words));
    }
    let text = text_of(&take.words);
    if end > start {
        let (from, to) = (written[start].0, end_of(end - 1));
        return format!("{}{text}{}", &script[..from], &script[to..]);
    }
    match start.checked_sub(1) {
        Some(before) => {
            let at = end_of(before);
            format!("{} {text}{}", &script[..at], &script[at..])
        }
        None => match written.first() {
            Some((at, _)) => format!("{}{text} {}", &script[..*at], &script[*at..]),
            None => text,
        },
    }
}

/// Puts lines of a story where the words from `from` up to `to` were. What is left of a line around
/// them stays with whoever says it.
fn replace_lines(script: &str, from: usize, to: usize, lines: &str) -> String {
    let line_start = script[..from].rfind('\n').map_or(0, |i| i + 1);
    let mark = |line: &str| {
        let text = said_in(line).unwrap_or(line);
        line[..line.len() - text.len()].to_string()
    };
    let line_end = |at: usize| script[at..].find('\n').map_or(script.len(), |i| at + i);
    let first_mark = mark(&script[line_start..line_end(from)]);
    let before = if script[line_start + first_mark.len()..from]
        .trim()
        .is_empty()
    {
        &script[..line_start]
    } else {
        &script[..from]
    };
    let last_start = script[..to]
        .rfind('\n')
        .map_or(0, |i| i + 1)
        .max(line_start);
    let rest = script[to..line_end(to)].trim();
    let rest = if rest.is_empty() {
        String::new()
    } else {
        format!("{}{rest}", mark(&script[last_start..line_end(to)]))
    };
    [before, lines, &rest, &script[line_end(to)..]]
        .iter()
        .map(|part| part.trim())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n\n")
}

fn text_of(words: &[WordCue]) -> String {
    words
        .iter()
        .map(|w| w.word.trim())
        .collect::<Vec<_>>()
        .join(" ")
}

fn growth(span: Span, take: &Take) -> i64 {
    i64::from(take.length_ms) - i64::from(span.to_ms - span.from_ms)
}

fn shifted(ms: u32, by: i64) -> u32 {
    u32::try_from(i64::from(ms) + by).unwrap_or(0)
}

/// Which words the span holds. An empty span holds none.
fn replaced(words: &[WordCue], span: Span) -> std::ops::Range<usize> {
    let from = words.partition_point(|w| w.start_ms < span.from_ms);
    let to = words.partition_point(|w| w.start_ms < span.to_ms);
    from..to.max(from)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene_planner::tests::planned;

    /// Words of 300 ms with 100 ms between them.
    fn say(text: &str) -> Vec<WordCue> {
        text.split_whitespace()
            .enumerate()
            .map(|(i, word)| WordCue {
                word: word.to_string(),
                start_ms: i as u32 * 400,
                end_ms: i as u32 * 400 + 300,
                emphasis: false,
                speaker: None,
            })
            .collect()
    }

    #[test]
    fn a_retake_in_a_story_keeps_everybody_on_their_own_lines() {
        let script = "Once.\n\n@Kiki: Who is there? Tell me!\n\n> A knock\n\n@Bimo: Only me.";
        let named = |text: &str, who: Option<&str>| {
            let mut words = say(text);
            words
                .iter_mut()
                .for_each(|w| w.speaker = who.map(str::to_string));
            words
        };
        let mut said = say("Once. Who is there? Tell me! Only me.");
        crate::story::name_speakers(script, &mut said);
        assert_eq!(said[7].speaker.as_deref(), Some("Bimo"));
        let take = |words: Vec<WordCue>| Take {
            cut: Span {
                from_ms: 0,
                to_ms: 1,
            },
            length_ms: 1200,
            words,
        };
        // The first words of a line, with the rest of it staying hers.
        let span = Span {
            from_ms: 390,
            to_ms: 1550,
        };
        assert_eq!(
            rewrite_script(script, &said, span, &take(named("Hello?", Some("Kiki")))),
            "Once.\n\n@Kiki: Hello?\n\n@Kiki: Tell me!\n\n> A knock\n\n@Bimo: Only me."
        );
        // The last line, said by somebody else now.
        let span = Span {
            from_ms: 2390,
            to_ms: 3200,
        };
        assert_eq!(
            rewrite_script(script, &said, span, &take(named("It was Bimo.", None))),
            "Once.\n\n@Kiki: Who is there? Tell me!\n\n> A knock\n\nIt was Bimo."
        );
    }

    fn three_scenes() -> (SceneDocumentV1, u32) {
        let mut doc = planned(&["One two three.", "Four five six.", "Seven eight nine."]);
        doc.captions.words = say("One two three. Four five six. Seven eight nine.");
        for (i, scene) in doc.scenes.iter_mut().enumerate() {
            (scene.start_ms, scene.duration_ms) = (i as u32 * 1200, 1200);
        }
        (doc, 3600)
    }

    fn joined(words: &[WordCue]) -> String {
        text_of(words)
    }

    #[test]
    fn a_longer_take_moves_everything_after_it() {
        let (doc, total) = three_scenes();
        let id = &doc.scenes[1].scene_id;
        let span = span_of_scene(&doc, id, total).unwrap();
        assert_eq!((span.from_ms, span.to_ms), (1140, 2400));

        // Half a second of silence before the first word is cut.
        let heard: Vec<WordCue> = say("Four new words come here.")
            .into_iter()
            .map(|w| WordCue {
                start_ms: w.start_ms + 500,
                end_ms: w.end_ms + 500,
                ..w
            })
            .collect();
        let take = cut_take(&doc, id, span, &heard, 2700).unwrap();
        assert_eq!((take.cut.from_ms, take.cut.to_ms), (440, 2540));
        let asset = Uuid::now_v7();
        let next = retake(&doc, id, asset, span, &take).unwrap();

        let grown = take.length_ms - 1260;
        let spans: Vec<_> = next
            .scenes
            .iter()
            .map(|s| (s.start_ms, s.duration_ms))
            .collect();
        assert_eq!(
            spans,
            [(0, 1200), (1200, 1200 + grown), (2400 + grown, 1200)]
        );
        assert_eq!(
            next.scenes[1].narration_segment,
            "Four new words come here."
        );
        assert_eq!(next.audio.narration_asset_id, asset);
        assert_eq!(
            joined(&next.captions.words),
            "One two three. Four new words come here. Seven eight nine."
        );
        assert_eq!(next.captions.words[3].start_ms, 1200);
        assert_eq!(next.captions.words[8].start_ms, 2400 + grown);
        assert!(next.captions.words.is_sorted_by_key(|w| w.start_ms));
    }

    #[test]
    fn a_very_short_take_leaves_the_scene_its_shortest_length() {
        let (doc, total) = three_scenes();
        let id = &doc.scenes[1].scene_id;
        let span = span_of_scene(&doc, id, total).unwrap();
        let mut heard = say("No.");
        heard[0].end_ms = 90;
        let take = cut_take(&doc, id, span, &heard, 200).unwrap();
        let next = retake(&doc, id, Uuid::now_v7(), span, &take).unwrap();
        assert!(next.scenes[1].duration_ms >= MIN_SCENE_DURATION_MS);
        assert_eq!(next.scenes[2].start_ms, 1200 + next.scenes[1].duration_ms);
    }

    #[test]
    fn a_silent_scene_gets_words() {
        let (mut doc, _) = three_scenes();
        let id = doc.scenes[1].scene_id.clone();
        doc.captions.words.drain(3..6);
        let span = span_of_scene(&doc, &id, 3600).unwrap();
        assert_eq!((span.from_ms, span.to_ms), (1240, 2340));
        let take = cut_take(&doc, &id, span, &say("Now it talks."), 1200).unwrap();
        let next = retake(&doc, &id, Uuid::now_v7(), span, &take).unwrap();
        assert_eq!(
            joined(&next.captions.words),
            "One two three. Now it talks. Seven eight nine."
        );
    }

    #[test]
    fn the_script_follows_and_keeps_its_chapters() {
        let (doc, total) = three_scenes();
        let id = &doc.scenes[1].scene_id;
        let span = span_of_scene(&doc, id, total).unwrap();
        let take = cut_take(&doc, id, span, &say("Vier fünf sechs!"), 1200).unwrap();
        let script = "## Start\nOne two three.\n\n## Middle\nFour five six. Seven eight nine.\n";
        assert_eq!(
            rewrite_script(script, &doc.captions.words, span, &take),
            "## Start\nOne two three.\n\n## Middle\nVier fünf sechs! Seven eight nine.\n"
        );
        let silent = Span {
            from_ms: 1150,
            to_ms: 1150,
        };
        assert_eq!(
            rewrite_script(
                "One two three. Four five",
                &doc.captions.words,
                silent,
                &take
            ),
            "One two three. Vier fünf sechs! Four five"
        );
    }
}
