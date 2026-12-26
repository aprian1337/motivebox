//! Fits scenes that exist to a new recording, so a second take, another language or an uploaded
//! voice keeps every drawing and choice of the creator.

use uuid::Uuid;

use crate::domain::WordCue;
use crate::scene_dsl::{MIN_SCENE_DURATION_MS, SceneDocumentV1, SceneSpec};
use crate::scene_planner::scene_end_ms;

/// Gives the document the new recording and its words. Each scene starts and ends at the same
/// place in the text as before. Returns `None` when the recording is too short for the scenes.
pub fn fit_to_recording(
    document: &SceneDocumentV1,
    narration_asset_id: Uuid,
    words: &[WordCue],
    total_ms: u32,
) -> Option<SceneDocumentV1> {
    let count = u32::try_from(document.scenes.len()).ok()?;
    if words.is_empty() || count == 0 || total_ms < count.checked_mul(MIN_SCENE_DURATION_MS)? {
        return None;
    }
    let new_words: Vec<String> = words.iter().map(|w| spoken_form(&w.word)).collect();

    let mut old_words = Vec::new();
    let mut old_ends = Vec::new();
    for scene in &document.scenes {
        old_words.extend(scene.narration_segment.split_whitespace().map(spoken_form));
        old_ends.push(old_words.len());
    }
    let pairs = same_words(&old_words, &new_words);

    let mut next = document.clone();
    let (mut first_word, mut start_ms) = (0, 0);
    for (i, scene) in next.scenes.iter_mut().enumerate() {
        let is_last = i + 1 == document.scenes.len();
        let end_word = if is_last {
            words.len()
        } else {
            moved_cut(&pairs, old_ends[i], old_words.len(), words.len()).max(first_word)
        };
        let end_ms = match end_word {
            _ if is_last => total_ms,
            0 => 0,
            end => scene_end_ms(words, end - 1, total_ms),
        };
        // Every later scene still needs its shortest length.
        let later = (count - 1 - i as u32) * MIN_SCENE_DURATION_MS;
        let end_ms = end_ms.clamp(start_ms + MIN_SCENE_DURATION_MS, total_ms - later);
        if end_word > first_word {
            scene.narration_segment = words[first_word..end_word]
                .iter()
                .map(|w| w.word.trim())
                .collect::<Vec<_>>()
                .join(" ");
        }
        stretch(scene, end_ms - start_ms);
        scene.start_ms = start_ms;
        first_word = end_word;
        start_ms = end_ms;
    }

    next.captions.words = words.to_vec();
    carry_emphasis(&document.captions.words, &mut next.captions.words);
    next.audio.narration_asset_id = narration_asset_id;
    Some(next)
}

/// A word that was stressed before stays stressed.
pub(crate) fn carry_emphasis(old: &[WordCue], new: &mut [WordCue]) {
    let forms =
        |words: &[WordCue]| -> Vec<String> { words.iter().map(|w| spoken_form(&w.word)).collect() };
    for (from, to) in same_words(&forms(old), &forms(new)) {
        new[to].emphasis = old[from].emphasis;
    }
}

/// Gives heard words the spelling of the script they were read from. Listening gets names and
/// numbers wrong, but knows what was really said and when. Returns `None` when the recording says
/// something else than the script.
pub fn spelled_as_written(script: &str, heard: &[WordCue]) -> Option<Vec<WordCue>> {
    let written: Vec<&str> = script.split_whitespace().collect();
    let written_forms: Vec<String> = written.iter().map(|w| spoken_form(w)).collect();
    let heard_forms: Vec<String> = heard.iter().map(|w| spoken_form(&w.word)).collect();
    let mut pairs = same_words(&written_forms, &heard_forms);
    if pairs.len() * 10 < written.len().max(heard.len()) * 6 {
        return None;
    }
    pairs.push((written.len(), heard.len()));

    let mut words = Vec::with_capacity(written.len());
    let (mut next_written, mut next_heard) = (0, 0);
    for (w, h) in pairs {
        let (missing, extra) = (&written[next_written..w], &heard[next_heard..h]);
        match (missing, extra) {
            // Skipped while reading, so there is nothing to show.
            (_, []) => {}
            // Said without being written.
            ([], extra) => words.extend_from_slice(extra),
            (missing, [first, ..]) => {
                let end_ms = extra.last().map_or(first.end_ms, |last| last.end_ms);
                words.extend(estimated_words(
                    &missing.join(" "),
                    first.start_ms,
                    end_ms.saturating_sub(first.start_ms),
                ));
            }
        }
        if let (Some(word), Some(cue)) = (written.get(w), heard.get(h)) {
            words.push(WordCue {
                word: word.to_string(),
                ..cue.clone()
            });
        }
        (next_written, next_heard) = (w + 1, h + 1);
    }
    Some(words)
}

/// Where these words of a text begin in its recording. `at` counts the words of the text.
pub(crate) fn word_positions(text: &str, heard: &[WordCue], at: &[usize]) -> Vec<usize> {
    let written: Vec<String> = text.split_whitespace().map(spoken_form).collect();
    let said: Vec<String> = heard.iter().map(|w| spoken_form(&w.word)).collect();
    let pairs = same_words(&written, &said);
    at.iter()
        .map(|&cut| moved_cut(&pairs, cut, written.len(), said.len()))
        .collect()
}

/// Where these words of a recording are in the text it was read from.
pub(crate) fn moved_word(said: &[WordCue], text: &[&str], at: &[usize]) -> Vec<usize> {
    let said: Vec<String> = said.iter().map(|w| spoken_form(&w.word)).collect();
    let written: Vec<String> = text.iter().map(|w| spoken_form(w)).collect();
    let pairs = same_words(&said, &written);
    at.iter()
        .map(|&cut| moved_cut(&pairs, cut, said.len(), written.len()))
        .collect()
}

/// Spreads words over a span in proportion to their length, for text nobody has spoken yet.
pub fn estimated_words(text: &str, start_ms: u32, duration_ms: u32) -> Vec<WordCue> {
    let words: Vec<&str> = text.split_whitespace().collect();
    let weight = |word: &str| word.chars().count() as u64 + 2;
    let total: u64 = words.iter().map(|w| weight(w)).sum();
    let mut before = 0;
    let at = |weight: u64| start_ms + (u64::from(duration_ms) * weight / total) as u32;
    words
        .iter()
        .map(|word| {
            let cue_start = at(before);
            before += weight(word);
            WordCue {
                word: word.to_string(),
                start_ms: cue_start,
                end_ms: at(before),
                emphasis: false,
                speaker: None,
            }
        })
        .collect()
}

/// Shapes arrive at the same point of the scene as before.
pub(crate) fn stretch(scene: &mut SceneSpec, duration_ms: u32) {
    let old = u64::from(scene.duration_ms.max(1));
    for element in &mut scene.motion_elements {
        let delay = u64::from(element.delay_ms) * u64::from(duration_ms) / old;
        element.delay_ms = u32::try_from(delay).unwrap_or(element.delay_ms);
    }
    scene.duration_ms = duration_ms;
}

fn spoken_form(word: &str) -> String {
    word.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The longest run of words both texts share in order, as index pairs.
fn same_words(old: &[String], new: &[String]) -> Vec<(usize, usize)> {
    let width = new.len() + 1;
    let mut longest = vec![0u32; (old.len() + 1) * width];
    for o in (0..old.len()).rev() {
        for n in (0..new.len()).rev() {
            longest[o * width + n] = if old[o] == new[n] {
                longest[(o + 1) * width + n + 1] + 1
            } else {
                longest[(o + 1) * width + n].max(longest[o * width + n + 1])
            };
        }
    }
    let (mut o, mut n, mut pairs) = (0, 0, Vec::new());
    while o < old.len() && n < new.len() {
        if old[o] == new[n] {
            pairs.push((o, n));
            o += 1;
            n += 1;
        } else if longest[(o + 1) * width + n] >= longest[o * width + n + 1] {
            o += 1;
        } else {
            n += 1;
        }
    }
    pairs
}

/// Where a cut after `cut` old words lies in the new text. Between two shared words it keeps its
/// proportion.
fn moved_cut(pairs: &[(usize, usize)], cut: usize, old_len: usize, new_len: usize) -> usize {
    let split = pairs.partition_point(|&(old, _)| old < cut);
    let (old_from, new_from) = match split.checked_sub(1) {
        Some(i) => (pairs[i].0 + 1, pairs[i].1 + 1),
        None => (0, 0),
    };
    let (old_to, new_to) = pairs.get(split).copied().unwrap_or((old_len, new_len));
    let old_gap = old_to - old_from;
    if old_gap == 0 {
        return new_from;
    }
    new_from + ((new_to - new_from) * (cut - old_from) + old_gap / 2) / old_gap
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene_planner::tests::planned;

    fn speak(text: &str, ms_per_word: u32) -> (Vec<WordCue>, u32) {
        let count = text.split_whitespace().count() as u32;
        let words = text
            .split_whitespace()
            .enumerate()
            .map(|(i, word)| WordCue {
                word: word.to_string(),
                start_ms: i as u32 * ms_per_word,
                end_ms: (i as u32 + 1) * ms_per_word,
                emphasis: false,
                speaker: None,
            })
            .collect();
        (words, count * ms_per_word)
    }

    fn segments(doc: &SceneDocumentV1) -> Vec<&str> {
        doc.scenes
            .iter()
            .map(|s| s.narration_segment.as_str())
            .collect()
    }

    #[test]
    fn a_slower_take_keeps_every_cut_at_its_word() {
        let doc = planned(&["One two three.", "Four five six.", "Seven eight nine."]);
        let (words, total) = speak("One two three. Four five six. Seven eight nine.", 700);
        let next = fit_to_recording(&doc, Uuid::now_v7(), &words, total).unwrap();
        assert_eq!(segments(&next), segments(&doc));
        let spans: Vec<_> = next
            .scenes
            .iter()
            .map(|s| (s.start_ms, s.duration_ms))
            .collect();
        assert_eq!(spans, [(0, 2100), (2100, 2100), (4200, 2100)]);
        assert_ne!(next.audio.narration_asset_id, doc.audio.narration_asset_id);
    }

    #[test]
    fn rewritten_words_stay_in_the_scene_they_were_in() {
        let doc = planned(&["One two three.", "Four five six.", "Seven eight nine."]);
        let (words, total) = speak(
            "One two three. A longer second line. Seven eight nine.",
            400,
        );
        let next = fit_to_recording(&doc, Uuid::now_v7(), &words, total).unwrap();
        assert_eq!(
            segments(&next),
            [
                "One two three.",
                "A longer second line.",
                "Seven eight nine."
            ]
        );
    }

    #[test]
    fn stress_follows_the_word_and_shapes_follow_the_scene() {
        let mut doc = planned(&["One two three.", "Four five six."]);
        doc.captions.words[1].emphasis = true;
        doc.scenes[0].motion_elements = vec![
            serde_json::from_value(
                serde_json::json!({ "id": "a", "kind": "circle", "delay_ms": 600 }),
            )
            .unwrap(),
        ];
        let (words, total) = speak("Well, one two three. Four five six.", 800);
        let next = fit_to_recording(&doc, Uuid::now_v7(), &words, total).unwrap();
        assert!(next.captions.words[2].emphasis);
        assert_eq!(next.captions.words.iter().filter(|w| w.emphasis).count(), 1);
        let (old, new) = (&doc.scenes[0], &next.scenes[0]);
        assert_eq!(
            new.motion_elements[0].delay_ms,
            600 * new.duration_ms / old.duration_ms
        );
    }

    #[test]
    fn a_different_text_still_fills_the_recording_with_every_scene() {
        let doc = planned(&["One two three.", "Four five six.", "Seven eight nine."]);
        let (words, total) = speak("Satu dua", 1000);
        let next = fit_to_recording(&doc, Uuid::now_v7(), &words, total).unwrap();
        assert_eq!(next.scenes.len(), 3);
        let mut at = 0;
        for scene in &next.scenes {
            assert_eq!(scene.start_ms, at);
            assert!(scene.duration_ms >= MIN_SCENE_DURATION_MS);
            at += scene.duration_ms;
        }
        assert_eq!(at, total);

        let (words, total) = speak("Satu", 900);
        assert!(fit_to_recording(&doc, Uuid::now_v7(), &words, total).is_none());
    }

    #[test]
    fn heard_words_are_spelled_like_the_script() {
        let (heard, _) = speak("raka says it peaks around forty eight hours later um", 300);
        let words =
            spelled_as_written("Raka says it really peaks around 48 hours later.", &heard).unwrap();
        let spelled: Vec<&str> = words.iter().map(|w| w.word.as_str()).collect();
        assert_eq!(
            spelled,
            [
                "Raka", "says", "it", "peaks", "around", "48", "hours", "later.", "um"
            ]
        );
        assert_eq!((words[5].start_ms, words[5].end_ms), (1500, 2100));

        assert!(spelled_as_written("Something else entirely was written here.", &heard).is_none());
        assert!(spelled_as_written("", &heard).is_none());
    }

    #[test]
    fn estimated_words_cover_their_span_in_order() {
        let words = estimated_words("Satu dua tiga", 1000, 3000);
        assert_eq!(words[0].start_ms, 1000);
        assert_eq!(words[2].end_ms, 4000);
        assert!(words.windows(2).all(|w| w[0].end_ms == w[1].start_ms));
        assert!(estimated_words(" ", 0, 1000).is_empty());
    }
}
