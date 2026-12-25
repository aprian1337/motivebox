//! Short upright episodes from the moments of a longer one. The model proposes moments, and what it
//! proposes is fitted here to whole sentences and a length that works. The scenes are laid out again
//! for an upright screen: drawings take the new shape by themselves, and wide pictures are shown
//! whole between the title and the captions instead of losing their sides.

use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::{AspectRatio, WordCue};
use crate::scene_dsl::{
    CaptionPosition, MIN_SCENE_DURATION_MS, SceneDocumentV1, SceneOverlay, SceneSpec, SceneTemplate,
};

/// An episode shorter than this is a Short already.
pub const MIN_SOURCE_MS: u32 = 75_000;
pub const MIN_SHORT_MS: u32 = 12_000;
pub const MAX_SHORT_MS: u32 = 90_000;
pub const MAX_MOMENTS: usize = 5;
pub const MAX_HOOK_CHARS: usize = 70;
const MAX_TITLE_CHARS: usize = 90;
/// How far a moment may move to begin and end with a sentence.
const SENTENCE_REACH: usize = 3;
/// Room for the buttons of the apps under upright video.
const SAFE_BOTTOM_PX: u16 = 380;
const CAPTION_WORDS: u8 = 4;

/// A part of an episode that stands on its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct Moment {
    pub first_scene_id: String,
    pub last_scene_id: String,
    pub start_ms: u32,
    pub end_ms: u32,
    pub title: String,
    /// The line on the screen in the first seconds.
    pub hook: String,
    /// Why it works without the rest.
    pub why: String,
}

/// A moment as the model names it, with scenes counted from 1.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MomentDraft {
    pub first_scene: i64,
    pub last_scene: i64,
    pub title: String,
    pub hook: String,
    pub why: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MomentDrafts {
    pub moments: Vec<MomentDraft>,
}

impl MomentDrafts {
    pub fn llm_schema() -> serde_json::Value {
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["moments"],
            "properties": { "moments": { "type": "array", "items": {
                "type": "object",
                "additionalProperties": false,
                "required": ["first_scene", "last_scene", "title", "hook", "why"],
                "properties": {
                    "first_scene": { "type": "integer" },
                    "last_scene": { "type": "integer" },
                    "title": { "type": "string" },
                    "hook": { "type": "string" },
                    "why": { "type": "string" }
                }
            } } }
        })
    }
}

/// The scenes of an episode as numbered lines, for the model to choose from.
pub fn numbered_scenes(doc: &SceneDocumentV1) -> String {
    doc.scenes
        .iter()
        .enumerate()
        .map(|(i, scene)| {
            let chapter = match &scene.chapter {
                Some(title) => format!("Chapter: {title}\n"),
                None => String::new(),
            };
            format!(
                "{chapter}{}. ({} s) {}\n",
                i + 1,
                scene.duration_ms.div_ceil(1000),
                scene.narration_segment.trim()
            )
        })
        .collect()
}

fn ends_a_sentence(scene: &SceneSpec) -> bool {
    scene
        .narration_segment
        .trim_end_matches(|c: char| c.is_whitespace() || "\"'”’)".contains(c))
        .ends_with(['.', '!', '?', '…'])
}

fn length_ms(scenes: &[SceneSpec]) -> u32 {
    scenes.iter().map(|s| s.duration_ms).sum()
}

/// Fits what the model proposed to whole sentences and to the length of a Short. Leaves out what
/// does not exist or mostly repeats a moment that came before it.
pub fn finish(drafts: Vec<MomentDraft>, doc: &SceneDocumentV1) -> Vec<Moment> {
    let mut taken: Vec<(usize, usize)> = Vec::new();
    let mut moments = Vec::new();
    for draft in drafts {
        let at = |n: i64| {
            usize::try_from(n - 1)
                .ok()
                .filter(|i| *i < doc.scenes.len())
        };
        let (Some(first), Some(last)) = (at(draft.first_scene), at(draft.last_scene)) else {
            continue;
        };
        let title = cut(&draft.title, MAX_TITLE_CHARS);
        if first > last || title.is_empty() {
            continue;
        }
        let Some((first, last)) = whole_sentences(&doc.scenes, first, last) else {
            continue;
        };
        let repeats = taken.iter().any(|&(from, to)| {
            let shared = (last.min(to) + 1).saturating_sub(first.max(from));
            shared * 3 > last - first + 1
        });
        if repeats || moments.len() == MAX_MOMENTS {
            continue;
        }
        taken.push((first, last));
        let (from, to) = (&doc.scenes[first], &doc.scenes[last]);
        moments.push(Moment {
            first_scene_id: from.scene_id.clone(),
            last_scene_id: to.scene_id.clone(),
            start_ms: from.start_ms,
            end_ms: to.start_ms + to.duration_ms,
            hook: match cut(&draft.hook, MAX_HOOK_CHARS) {
                hook if hook.is_empty() => title.clone(),
                hook => hook,
            },
            title,
            why: draft.why.trim().to_string(),
        });
    }
    moments
}

fn cut(text: &str, chars: usize) -> String {
    text.trim().chars().take(chars).collect::<String>()
}

fn whole_sentences(scenes: &[SceneSpec], first: usize, last: usize) -> Option<(usize, usize)> {
    let starts = |i: usize| i == 0 || ends_a_sentence(&scenes[i - 1]);
    let fits = |from: usize, to: usize| {
        (MIN_SHORT_MS..=MAX_SHORT_MS).contains(&length_ms(&scenes[from..=to]))
    };
    let first = (first.saturating_sub(SENTENCE_REACH)..=first)
        .rev()
        .find(|&i| starts(i))
        .unwrap_or(first);
    // The nearest end that finishes a sentence, a later one before an earlier one.
    let later = last..scenes.len();
    let earlier = (first..last).rev();
    later
        .chain(earlier)
        .find(|&to| ends_a_sentence(&scenes[to]) && fits(first, to))
        .or_else(|| fits(first, last).then_some(last))
        .map(|to| (first, to))
}

/// The scenes from one id to another, when both exist in that order and make a Short.
pub fn part<'a>(doc: &'a SceneDocumentV1, first: &str, last: &str) -> Option<&'a [SceneSpec]> {
    let at = |id: &str| doc.scenes.iter().position(|s| s.scene_id == id);
    let scenes = doc.scenes.get(at(first)?..=at(last)?)?;
    (MIN_SHORT_MS..=MAX_SHORT_MS)
        .contains(&length_ms(scenes))
        .then_some(scenes)
}

/// The recording a Short speaks with.
pub struct ShortVoice {
    pub asset_id: Uuid,
    pub duration_ms: u32,
}

/// Makes a document of its own from a part of a longer one. Times start at zero again.
pub fn upright(
    source: &SceneDocumentV1,
    scenes: &[SceneSpec],
    video_id: Uuid,
    voice: &ShortVoice,
    hook: &str,
) -> SceneDocumentV1 {
    let from = scenes.first().map_or(0, |s| s.start_ms);
    let to = from + length_ms(scenes);
    let wide = source.canvas.width > source.canvas.height;
    let mut doc = source.clone();
    doc.video_id = video_id;
    let (width, height) = AspectRatio::Vertical9x16.dimensions();
    (doc.canvas.width, doc.canvas.height) = (width, height);
    doc.audio.narration_asset_id = voice.asset_id;
    doc.captions.words = words_between(&source.captions.words, from, to);
    doc.captions.position = CaptionPosition::Bottom;
    doc.captions.safe_bottom_px = SAFE_BOTTOM_PX;
    doc.captions.max_words_per_chunk = doc.captions.max_words_per_chunk.min(CAPTION_WORDS);
    doc.scenes = scenes.to_vec();
    for scene in &mut doc.scenes {
        scene.start_ms -= from;
        scene.chapter = None;
        scene.framed = wide && can_be_framed(scene);
    }
    if let Some(first) = doc.scenes.first_mut() {
        put_hook(first, hook);
    }
    // Cutting the recording can add or take a few milliseconds.
    if let Some(last) = doc.scenes.last_mut() {
        last.duration_ms = voice
            .duration_ms
            .saturating_sub(last.start_ms)
            .max(MIN_SCENE_DURATION_MS);
    }
    doc
}

/// The words said between two moments, counted from the first.
pub fn words_between(words: &[WordCue], from: u32, to: u32) -> Vec<WordCue> {
    words
        .iter()
        .filter(|w| (from..to).contains(&w.start_ms))
        .map(|w| WordCue {
            start_ms: w.start_ms - from,
            end_ms: w.end_ms.min(to) - from,
            ..w.clone()
        })
        .collect()
}

/// Whether a scene has a picture that would lose its sides on an upright screen.
fn can_be_framed(scene: &SceneSpec) -> bool {
    let has_picture = scene.background_clip.is_some() || scene.background_asset_id.is_some();
    has_picture
        && scene.custom.is_none()
        && scene.character_layer.is_none()
        && scene.template != SceneTemplate::SplitCompare
}

/// Puts the hook on the first scene, where its layout has a line for it.
fn put_hook(scene: &mut SceneSpec, hook: &str) {
    let has_line = matches!(
        scene.template,
        SceneTemplate::HookTitleCard
            | SceneTemplate::IllustratedPan
            | SceneTemplate::MotionCanvas
            | SceneTemplate::CharacterExplain
            | SceneTemplate::OutroCta
    );
    if !has_line || scene.custom.is_some() || hook.trim().is_empty() {
        return;
    }
    if scene.template == SceneTemplate::OutroCta {
        scene.template = SceneTemplate::HookTitleCard;
    }
    scene.overlay = Some(SceneOverlay {
        headline: Some(cut(hook, MAX_HOOK_CHARS)),
        stat_value: None,
        badge: None,
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Scenes of five seconds with one word in each second.
    fn document(texts: &[&str]) -> SceneDocumentV1 {
        let scenes: Vec<_> = texts
            .iter()
            .enumerate()
            .map(|(i, text)| {
                json!({
                    "scene_id": format!("s{}", i + 1), "template": "illustrated_pan",
                    "chapter": "A chapter", "start_ms": i * 5000, "duration_ms": 5000,
                    "narration_segment": text, "visual_prompt": "",
                    "background_asset_id": Uuid::from_u128(5), "character_layer": null,
                    "overlay": { "headline": "Old", "stat_value": null, "badge": null },
                    "camera_motion": "static", "transition_out": "cut"
                })
            })
            .collect();
        let words: Vec<_> = (0..texts.len() * 5)
            .map(|s| json!({ "word": s.to_string(), "start_ms": s * 1000, "end_ms": s * 1000 + 900 }))
            .collect();
        serde_json::from_value(json!({
            "schema_version": "1.0", "video_id": Uuid::nil(), "identity_version_id": Uuid::nil(),
            "canvas": { "width": 1920, "height": 1080, "fps": 30 },
            "style_tokens": {
                "preset": "editorial_2d", "surface_color": "#000000", "brand_accent": "#ffffff",
                "highlight_accent": "#ffffff", "text_primary": "#ffffff", "font_display": "a",
                "font_body": "b"
            },
            "audio": {
                "narration_asset_id": Uuid::nil(), "bgm_asset_id": null, "bgm_duck_db": -22,
                "target_lufs": -14
            },
            "captions": {
                "style": "word_highlight_pill", "safe_bottom_px": 96, "max_words_per_chunk": 7,
                "words": words
            },
            "scenes": scenes
        }))
        .unwrap()
    }

    fn draft(first_scene: i64, last_scene: i64) -> MomentDraft {
        MomentDraft {
            first_scene,
            last_scene,
            title: format!("{first_scene} to {last_scene}"),
            hook: String::new(),
            why: String::new(),
        }
    }

    #[test]
    fn moments_begin_and_end_with_a_sentence() {
        let doc = document(&[
            "One.",
            "Two",
            "goes on",
            "and ends.",
            "Three.",
            "Four",
            "ends.",
            "Five.",
            "Six",
            "is",
        ]);
        let ids = |drafts: Vec<MomentDraft>| -> Vec<(String, String)> {
            finish(drafts, &doc)
                .into_iter()
                .map(|m| (m.first_scene_id, m.last_scene_id))
                .collect()
        };
        let pair = |a: &str, b: &str| (a.to_string(), b.to_string());
        // Begins in the middle of "Two goes on and ends", and stops in the middle of "Four ends".
        assert_eq!(ids(vec![draft(3, 6)]), [pair("s2", "s7")]);
        // Nothing after it ends a sentence, so it ends earlier.
        assert_eq!(ids(vec![draft(5, 9)]), [pair("s5", "s8")]);
        // The same part twice, one that is too short to grow, and scenes that do not exist.
        let odd = vec![
            draft(2, 7),
            draft(2, 8),
            draft(10, 10),
            draft(0, 3),
            draft(9, 40),
        ];
        assert_eq!(ids(odd), [pair("s2", "s7")]);
        assert_eq!(finish(vec![draft(2, 7)], &doc)[0].hook, "2 to 7");
    }

    #[test]
    fn a_part_becomes_an_upright_episode_of_its_own() {
        let doc = document(&["One.", "Two.", "Three.", "Four.", "Five."]);
        let scenes = part(&doc, "s2", "s4").unwrap();
        let voice = ShortVoice {
            asset_id: Uuid::from_u128(9),
            duration_ms: 15_040,
        };
        let id = Uuid::from_u128(3);
        let short = upright(&doc, scenes, id, &voice, "A better opening");
        assert_eq!((short.canvas.width, short.canvas.height), (1080, 1920));
        assert_eq!(
            (short.video_id, short.audio.narration_asset_id),
            (id, voice.asset_id)
        );
        let times: Vec<_> = short
            .scenes
            .iter()
            .map(|s| (s.start_ms, s.duration_ms))
            .collect();
        assert_eq!(times, [(0, 5000), (5000, 5000), (10_000, 5040)]);
        assert!(short.scenes.iter().all(|s| s.framed && s.chapter.is_none()));
        let headline = |i: usize| short.scenes[i].overlay.as_ref().unwrap().headline.clone();
        assert_eq!(headline(0).as_deref(), Some("A better opening"));
        assert_eq!(headline(1).as_deref(), Some("Old"));
        let words = &short.captions.words;
        assert_eq!(
            (words.len(), words[0].start_ms, words[0].word.as_str()),
            (15, 0, "5")
        );
        assert_eq!(short.captions.max_words_per_chunk, 4);

        assert!(part(&doc, "s4", "s2").is_none());
        assert!(part(&doc, "s1", "s2").is_none());
        assert!(part(&doc, "s1", "s9").is_none());
    }
}
