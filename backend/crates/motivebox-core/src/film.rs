//! The film of an episode: AI builds a world for it, then edits every scene in code.

use serde::Deserialize;
use serde_json::{Value, json};

use crate::custom_scene::{CUSTOM_SCENE_GUIDE, MAX_CODE_CHARS, SceneControl};
use crate::director::{CRAFT_GUIDE, Direction, Part};
use crate::scene_dsl::{
    MAX_SOUNDS_PER_SCENE, MAX_WORLD_CODE_CHARS, SceneDocumentV1, SceneSound, SceneSpec, ShownAs,
    Silence, SoundEffect,
};

/// How to build the world, with what its functions can draw with.
pub fn world_guide(direction: Option<Direction>) -> String {
    format!(
        "{}\n\n{}{}",
        include_str!("world_guide.md"),
        this_film(direction, Part::World),
        section(CUSTOM_SCENE_GUIDE, "# The program", "# Footage")
            + section(CUSTOM_SCENE_GUIDE, "# Shapes", "# Controls").as_str()
    )
}

/// How to make a scene, in general and in the direction of its film. It is the same for all scenes of
/// a film, so a provider can keep it between two questions.
pub fn scene_guide(direction: Option<Direction>) -> String {
    format!(
        "{CUSTOM_SCENE_GUIDE}\n\n{CRAFT_GUIDE}\n{}",
        this_film(direction, Part::Scene)
    )
}

fn this_film(direction: Option<Direction>, part: Part) -> String {
    direction.map_or_else(String::new, |direction| {
        format!(
            "# How this film is told: {}\n\nWhere this and the rest differ, this wins.\n\n{}\n\n",
            direction.as_str().replace('_', " "),
            direction.guide(part)
        )
    })
}

fn section(text: &str, from: &str, to: &str) -> String {
    let start = text.find(from).unwrap_or(0);
    let end = text.find(to).unwrap_or(text.len());
    text[start..end].to_string()
}

/// What the scenes of an episode share, as the model writes it.
#[derive(Debug, Clone, Deserialize)]
pub struct WorldDraft {
    /// It is good as it was. The rest is empty then.
    pub done: bool,
    pub code: String,
    pub sheet: String,
}

impl WorldDraft {
    pub fn schema() -> Value {
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["done", "code", "sheet"],
            "properties": {
                "done": { "type": "boolean" },
                "code": { "type": "string" },
                "sheet": { "type": "string" }
            }
        })
    }

    pub fn problem(&self) -> Option<String> {
        if self.code.trim().is_empty() || self.sheet.trim().is_empty() {
            return Some("code and sheet are both needed".to_string());
        }
        let longest = MAX_WORLD_CODE_CHARS;
        if self.code.chars().count() > longest {
            return Some(format!("the code has more than {longest} characters"));
        }
        if self.sheet.chars().count() > MAX_CODE_CHARS {
            return Some(format!(
                "the sheet has more than {MAX_CODE_CHARS} characters"
            ));
        }
        self.code
            .contains("film(")
            .then(|| "the world cannot use footage".to_string())
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct SoundWish {
    pub sound: SoundEffect,
    pub second: f64,
    pub level_db: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SilenceWish {
    pub second: f64,
    pub length: f64,
}

/// A scene as the model writes it, and what it says when it looks at one.
#[derive(Debug, Clone, Deserialize)]
pub struct SceneDraft {
    /// The scene is good as it was. The rest is empty then.
    pub done: bool,
    pub code: String,
    pub controls: Vec<SceneControl>,
    #[serde(default)]
    pub sounds: Vec<SoundWish>,
    #[serde(default)]
    pub silence: Option<SilenceWish>,
    #[serde(default)]
    pub hide_captions: bool,
}

fn ms(seconds: f64) -> u32 {
    if seconds.is_finite() {
        (seconds.clamp(0.0, 600.0) * 1000.0).round() as u32
    } else {
        0
    }
}

impl SceneDraft {
    pub fn schema() -> Value {
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["done", "code", "controls", "sounds", "silence", "hide_captions"],
            "properties": {
                "done": { "type": "boolean" },
                "code": { "type": "string" },
                "controls": { "type": "array", "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["key", "label", "kind", "value"],
                    "properties": {
                        "key": { "type": "string" },
                        "label": { "type": "string" },
                        "kind": { "type": "string", "enum": ["text", "number", "color"] },
                        "value": { "type": "string" }
                    }
                } },
                "sounds": { "type": "array", "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["sound", "second", "level_db"],
                    "properties": {
                        "sound": { "type": "string", "enum": SoundEffect::ALL },
                        "second": { "type": "number" },
                        "level_db": { "type": "number" }
                    }
                } },
                "silence": {
                    "type": ["object", "null"],
                    "additionalProperties": false,
                    "required": ["second", "length"],
                    "properties": {
                        "second": { "type": "number" },
                        "length": { "type": "number" }
                    }
                },
                "hide_captions": { "type": "boolean" }
            }
        })
    }

    /// The sounds that the scene reaches.
    pub fn sounds(&self, scene_ms: u32) -> Vec<SceneSound> {
        self.sounds
            .iter()
            .map(|wish| SceneSound {
                sound: wish.sound,
                at_ms: ms(wish.second),
                level_db: if wish.level_db.is_finite() {
                    wish.level_db.clamp(-30.0, 0.0).round() as i8
                } else {
                    -12
                },
            })
            .filter(|sound| sound.at_ms < scene_ms)
            .take(MAX_SOUNDS_PER_SCENE)
            .collect()
    }

    pub fn silence(&self, scene_ms: u32) -> Option<Silence> {
        let wish = self.silence.as_ref()?;
        let at_ms = ms(wish.second);
        (at_ms < scene_ms && wish.length > 0.0).then(|| Silence {
            at_ms,
            for_ms: ms(wish.length).clamp(100, 10_000),
        })
    }
}

/// The scenes that AI still has to make. All of them, unless somebody made one by hand.
pub fn unmade(doc: &SceneDocumentV1) -> Vec<&SceneSpec> {
    doc.scenes
        .iter()
        .filter(|scene| {
            scene.custom.is_none() && scene.character_layer.is_none() && scene.shown_as.is_some()
        })
        .collect()
}

/// Whether a scene is meant to show something that a camera filmed.
pub fn wants_camera(scene: &SceneSpec) -> bool {
    matches!(scene.shown_as, Some(ShownAs::Camera | ShownAs::Mixed))
}

/// The whole film in short, so that who makes one scene knows what comes before and after it.
pub fn storyboard(doc: &SceneDocumentV1, here: &str) -> String {
    doc.scenes
        .iter()
        .enumerate()
        .map(|(i, scene)| {
            format!(
                "{}{}. \"{}\" [{}] {}\n",
                if scene.scene_id == here { "-> " } else { "" },
                i + 1,
                scene.narration_segment,
                scene.shown_as.map_or("layout", |shown| match shown {
                    ShownAs::Camera => "footage",
                    ShownAs::Drawing => "drawn",
                    ShownAs::Mixed => "footage and drawing",
                }),
                scene.visual_prompt,
            )
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_world_guide_explains_drawing_but_no_footage() {
        let guide = world_guide(None);
        assert!(guide.contains("limb(x, y, length"));
        assert!(guide.contains("scene.start"));
        assert!(!guide.contains("# Footage"));
        assert!(!guide.contains("# Sound"));
        assert!(!guide.contains("# How this film is told"));
    }

    #[test]
    fn every_step_reads_its_own_part_of_the_chosen_direction() {
        let chosen = Direction::FirstPerson;
        let (world, scene) = (world_guide(Some(chosen)), scene_guide(Some(chosen)));
        assert!(world.contains(chosen.guide(Part::World)));
        assert!(!world.contains(chosen.guide(Part::Scene)));
        assert!(scene.contains(chosen.guide(Part::Scene)));
        assert!(scene.contains(CRAFT_GUIDE));
        assert!(!scene.contains(Direction::Versus.guide(Part::Scene)));
        assert!(!scene_guide(None).contains("# How this film is told"));
    }

    #[test]
    fn what_a_scene_never_reaches_is_left_out() {
        let draft: SceneDraft = serde_json::from_value(json!({
            "done": false, "code": "x", "controls": [],
            "sounds": [
                { "sound": "thump", "second": 0.5, "level_db": -7.6 },
                { "sound": "impact", "second": 9.0, "level_db": 40.0 },
                { "sound": "impact", "second": -1.0, "level_db": 40.0 }
            ],
            "silence": { "second": 1.25, "length": 0.01 },
            "hide_captions": false
        }))
        .unwrap();
        let sounds = draft.sounds(3000);
        assert_eq!(sounds.len(), 2);
        assert_eq!((sounds[0].at_ms, sounds[0].level_db), (500, -8));
        assert_eq!((sounds[1].at_ms, sounds[1].level_db), (0, 0));
        assert_eq!(draft.silence(3000).unwrap().for_ms, 100);
        assert_eq!(draft.silence(1000), None);
    }
}
