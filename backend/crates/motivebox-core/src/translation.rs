//! The words of an episode in another language, over the same scenes.

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::chapters::{MAX_TITLE_CHARS, spoken};
use crate::custom_scene::ControlKind;
use crate::domain::WordCue;
use crate::error::{MotiveboxError, Result};
use crate::retime::estimated_words;
use crate::scene_dsl::{SceneDocumentV1, SceneSpec};
use crate::story::{has_speakers, name_speakers, script_of};

/// Everything that is said or written in one scene.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SceneWords {
    /// The title of the chapter that starts here.
    pub chapter: Option<String>,
    pub narration: String,
    pub headline: Option<String>,
    pub stat_value: Option<String>,
    pub badge: Option<String>,
    /// Text inside the drawing, in order.
    pub labels: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EpisodeWords {
    pub title: String,
    pub scenes: Vec<SceneWords>,
}

impl EpisodeWords {
    pub fn of(title: &str, document: &SceneDocumentV1) -> Self {
        let words = &document.captions.words;
        let tells_a_story = words.iter().any(|w| w.speaker.is_some());
        let words_of = |scene: &SceneSpec| -> Vec<WordCue> {
            let end = scene.start_ms + scene.duration_ms;
            let inside = |w: &&WordCue| (scene.start_ms..end).contains(&w.start_ms);
            words.iter().filter(inside).cloned().collect()
        };
        Self {
            title: title.to_string(),
            scenes: document
                .scenes
                .iter()
                .map(|scene| {
                    let overlay = scene.overlay.as_ref();
                    SceneWords {
                        chapter: scene.chapter.clone(),
                        narration: if tells_a_story {
                            script_of(&words_of(scene))
                        } else {
                            scene.narration_segment.clone()
                        },
                        headline: overlay.and_then(|o| o.headline.clone()),
                        stat_value: overlay.and_then(|o| o.stat_value.clone()),
                        badge: overlay.and_then(|o| o.badge.clone()),
                        labels: scene
                            .motion_elements
                            .iter()
                            .filter_map(|element| element.text.clone())
                            .chain(custom_texts(scene).map(|text| text.to_string()))
                            .collect(),
                    }
                })
                .collect(),
        }
    }

    /// Strict mode wants every property listed as required.
    pub fn llm_schema() -> Value {
        let text = json!({ "type": "string" });
        let optional = json!({ "type": ["string", "null"] });
        json!({
            "type": "object",
            "properties": {
                "title": text,
                "scenes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "chapter": optional,
                            "narration": text,
                            "headline": optional,
                            "stat_value": optional,
                            "badge": optional,
                            "labels": { "type": "array", "items": text }
                        },
                        "required": [
                            "chapter", "narration", "headline", "stat_value", "badge", "labels"
                        ],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["title", "scenes"],
            "additionalProperties": false
        })
    }

    pub fn script(&self) -> String {
        let marked = self.scenes.iter().any(|s| has_speakers(&s.narration));
        let mut script = String::new();
        for scene in &self.scenes {
            let title = scene.chapter.as_deref().map(str::trim).unwrap_or_default();
            if !title.is_empty() {
                script.push_str(&format!("\n\n## {title}\n\n"));
            } else if !script.is_empty() {
                script.push_str(if marked { "\n\n" } else { " " });
            }
            script.push_str(scene.narration.trim());
        }
        script.trim().to_string()
    }

    /// Puts these words into the scenes they were translated from. The lengths stay as they are
    /// until somebody records the new narration, so the caption times are estimates.
    pub fn into_document(self, source: &SceneDocumentV1) -> Result<SceneDocumentV1> {
        if self.scenes.len() != source.scenes.len()
            || self.scenes.iter().any(|s| s.narration.trim().is_empty())
        {
            return Err(MotiveboxError::provider_transient(
                "translation",
                "the model left out part of the episode",
            ));
        }
        let mut document = source.clone();
        document.captions.words.clear();
        for (scene, words) in document.scenes.iter_mut().zip(self.scenes) {
            scene.narration_segment = if has_speakers(&words.narration) {
                let said = spoken(&words.narration);
                said.split_whitespace().collect::<Vec<_>>().join(" ")
            } else {
                words.narration.trim().to_string()
            };
            let mut cues =
                estimated_words(&scene.narration_segment, scene.start_ms, scene.duration_ms);
            name_speakers(&words.narration, &mut cues);
            document.captions.words.extend(cues);
            scene.chapter = replaced(scene.chapter.take(), words.chapter)
                .map(|title| title.chars().take(MAX_TITLE_CHARS).collect());
            if let Some(overlay) = &mut scene.overlay {
                // Only what was there is translated, so a scene never gains or loses a text.
                overlay.headline = replaced(overlay.headline.take(), words.headline);
                overlay.stat_value = replaced(overlay.stat_value.take(), words.stat_value);
                overlay.badge = replaced(overlay.badge.take(), words.badge);
            }
            let labels = scene
                .motion_elements
                .iter_mut()
                .filter_map(|element| element.text.as_mut())
                .chain(
                    scene
                        .custom
                        .iter_mut()
                        .flat_map(|custom| &mut custom.controls)
                        .filter(|control| control.kind == ControlKind::Text)
                        .map(|control| &mut control.value),
                );
            for (label, translated) in labels.zip(words.labels) {
                *label = translated;
            }
        }
        Ok(document)
    }
}

/// What a custom scene writes on the screen.
fn custom_texts(scene: &SceneSpec) -> impl Iterator<Item = &str> {
    let controls = scene.custom.iter().flat_map(|custom| &custom.controls);
    controls
        .filter(|control| control.kind == ControlKind::Text)
        .map(|control| control.value.as_str())
}

fn replaced(source: Option<String>, translated: Option<String>) -> Option<String> {
    let source = source?;
    Some(
        translated
            .filter(|text| !text.trim().is_empty())
            .unwrap_or(source),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene_planner::tests::planned;

    #[test]
    fn words_move_into_the_same_scenes() {
        let mut source = planned(&["One two three.", "Four five six."]);
        source.scenes[1].motion_elements = vec![
            serde_json::from_value(json!({ "id": "a", "kind": "text", "text": "Blood" })).unwrap(),
        ];
        let mut words = EpisodeWords::of("Counting", &source);
        assert_eq!(words.scenes[1].labels, ["Blood"]);
        words.scenes[0].narration = "Satu dua tiga ya.".into();
        words.scenes[0].headline = Some("Berhitung".into());
        words.scenes[0].badge = Some("Baru".into());
        words.scenes[1].narration = "Empat lima.".into();
        words.scenes[1].headline = None;
        words.scenes[1].labels = vec!["Darah".into()];
        assert_eq!(words.script(), "Satu dua tiga ya. Empat lima.");

        let doc = words.into_document(&source).unwrap();
        assert_eq!(doc.scenes[0].duration_ms, source.scenes[0].duration_ms);
        let first = doc.scenes[0].overlay.as_ref().unwrap();
        assert_eq!(first.headline.as_deref(), Some("Berhitung"));
        assert_eq!(first.badge, None);
        assert_eq!(doc.scenes[1].overlay, source.scenes[1].overlay);
        assert_eq!(
            doc.scenes[1].motion_elements[0].text.as_deref(),
            Some("Darah")
        );
        assert_eq!(doc.captions.words.len(), 6);
        assert_eq!(doc.captions.words[4].start_ms, doc.scenes[1].start_ms);
    }

    #[test]
    fn characters_keep_their_lines_in_another_language() {
        let mut source = planned(&["Who is there?", "Only me. Open up."]);
        let script = "@Kiki: Who is there?\n\n@Bimo: Only me.\n\nOpen up.";
        name_speakers(script, &mut source.captions.words);
        let mut words = EpisodeWords::of("Door", &source);
        assert_eq!(words.scenes[1].narration, "@Bimo: Only me.\n\nOpen up.");
        words.scenes[0].narration = "@Kiki: Siapa itu?".into();
        words.scenes[1].narration = "@Bimo: Cuma aku.\n\nBuka.".into();
        assert_eq!(
            words.script(),
            "@Kiki: Siapa itu?\n\n@Bimo: Cuma aku.\n\nBuka."
        );
        let doc = words.into_document(&source).unwrap();
        assert_eq!(doc.scenes[1].narration_segment, "Cuma aku. Buka.");
        let by: Vec<_> = doc
            .captions
            .words
            .iter()
            .map(|w| w.speaker.as_deref())
            .collect();
        assert_eq!(
            by,
            [Some("Kiki"), Some("Kiki"), Some("Bimo"), Some("Bimo"), None]
        );
    }

    #[test]
    fn a_missing_scene_is_refused() {
        let source = planned(&["One two three.", "Four five six."]);
        let mut words = EpisodeWords::of("Counting", &source);
        words.scenes.pop();
        assert!(words.into_document(&source).is_err());
    }
}
