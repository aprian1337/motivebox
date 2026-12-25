//! What goes with an episode when it is published: titles, the words under the video, tags and the
//! picture people see before they click.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;

use crate::scene_dsl::SceneDocumentV1;

pub const MAX_TITLE_CHARS: usize = 100;
/// Longer titles are cut off in most places where YouTube shows them.
const FULLY_SHOWN_CHARS: usize = 70;
const MAX_INTRO_CHARS: usize = 1_500;
const MAX_TAGS: usize = 15;
/// What YouTube counts, with commas and quotes.
const MAX_TAGS_CHARS: usize = 480;
pub const MAX_COVER_CHARS: usize = 60;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct TitleOption {
    pub text: String,
    /// What it does to somebody who scrolls past.
    pub why: String,
}

/// The words for the page of an episode. Chapters, sources and credits are not in here, because
/// they follow the scenes as they are when the episode goes out.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct PublishKit {
    pub title_options: Vec<TitleOption>,
    /// The first sentences under the video.
    pub intro: String,
    pub tags: Vec<String>,
    /// Short lines for the thumbnail.
    pub cover_lines: Vec<String>,
}

impl PublishKit {
    pub fn llm_schema() -> serde_json::Value {
        let words = json!({ "type": "array", "items": { "type": "string" } });
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["title_options", "intro", "tags", "cover_lines"],
            "properties": {
                "title_options": { "type": "array", "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["text", "why"],
                    "properties": { "text": { "type": "string" }, "why": { "type": "string" } }
                } },
                "intro": { "type": "string" },
                "tags": words,
                "cover_lines": words
            }
        })
    }

    /// Takes out what YouTube refuses and what would be cut off.
    pub fn tidied(self) -> Self {
        let mut title_options: Vec<TitleOption> = Vec::new();
        for option in self.title_options {
            let text = plain(&option.text, MAX_TITLE_CHARS);
            let known = title_options
                .iter()
                .any(|o| o.text.to_lowercase() == text.to_lowercase());
            if !text.is_empty() && !known {
                title_options.push(TitleOption {
                    text,
                    why: option.why.trim().to_string(),
                });
            }
        }
        // Those that can be read whole come first.
        title_options.sort_by_key(|o| o.text.chars().count() > FULLY_SHOWN_CHARS);
        title_options.truncate(4);

        let mut tags: Vec<String> = Vec::new();
        let mut room = MAX_TAGS_CHARS;
        for tag in self.tags {
            let tag = plain(tag.trim().trim_start_matches('#'), 60).replace(',', " ");
            let size = tag.chars().count() + 3;
            let known = tags.iter().any(|t| t.to_lowercase() == tag.to_lowercase());
            if tag.is_empty() || known || size > room || tags.len() == MAX_TAGS {
                continue;
            }
            room -= size;
            tags.push(tag);
        }
        let mut cover_lines: Vec<String> = self
            .cover_lines
            .iter()
            .map(|line| plain(line, MAX_COVER_CHARS))
            .filter(|line| !line.is_empty())
            .collect();
        cover_lines.dedup();
        cover_lines.truncate(4);
        Self {
            title_options,
            intro: plain(&self.intro, MAX_INTRO_CHARS),
            tags,
            cover_lines,
        }
    }
}

/// YouTube refuses these two signs in titles and descriptions.
fn plain(text: &str, chars: usize) -> String {
    text.replace(['<', '>'], "")
        .trim()
        .chars()
        .take(chars)
        .collect::<String>()
        .trim_end()
        .to_string()
}

#[derive(
    Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema,
)]
#[serde(rename_all = "snake_case")]
pub enum ThumbnailLayout {
    /// Words on the left, the picture on the right.
    #[default]
    Left,
    Right,
    /// One line across the bottom.
    Bottom,
    /// Only the picture.
    Bare,
}

/// A thumbnail made from a frame of the episode.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ThumbnailDesign {
    pub scene_id: String,
    /// The moment within that scene.
    pub at_ms: u32,
    pub text: String,
    /// The words of the text that take the accent color.
    #[serde(default)]
    pub accent_words: String,
    pub layout: ThumbnailLayout,
}

impl ThumbnailDesign {
    /// Why it cannot be drawn.
    pub fn problem(&self, doc: &SceneDocumentV1) -> Option<&'static str> {
        let scene = doc.scenes.iter().find(|s| s.scene_id == self.scene_id);
        match scene {
            None => Some("choose a scene for the thumbnail"),
            Some(scene) if self.at_ms >= scene.duration_ms => {
                Some("choose a moment within the scene")
            }
            _ if self.text.chars().count() > MAX_COVER_CHARS => {
                Some("keep the words on the thumbnail under 60 characters")
            }
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_youtube_refuses_is_taken_out() {
        let option = |text: &str| TitleOption {
            text: text.to_string(),
            why: String::new(),
        };
        let kit = PublishKit {
            title_options: vec![
                option(&"long ".repeat(30)),
                option("Why 5 < 6"),
                option("why 5  6"),
                option("  "),
            ],
            intro: "<b>Hello</b>".to_string(),
            tags: ["#salt", "Salt", "a, b", ""]
                .map(str::to_string)
                .into_iter()
                .chain((0..40).map(|i| format!("a longer tag with number {i}")))
                .collect(),
            cover_lines: vec!["Salt = money".to_string(), String::new()],
        }
        .tidied();
        assert_eq!(kit.title_options[0].text, "Why 5  6");
        assert_eq!(kit.title_options.len(), 2);
        assert!(kit.title_options[1].text.chars().count() <= MAX_TITLE_CHARS);
        assert_eq!(kit.intro, "bHello/b");
        assert_eq!(kit.tags[..2], ["salt", "a  b"]);
        assert!(kit.tags.len() <= MAX_TAGS);
        let counted: usize = kit.tags.iter().map(|t| t.chars().count() + 3).sum();
        assert!(counted <= MAX_TAGS_CHARS);
        assert_eq!(kit.cover_lines, ["Salt = money"]);
    }
}
