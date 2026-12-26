//! Turns an LLM scene breakdown into a valid `SceneDocumentV1`.
//!
//! The model only makes editorial choices (where scenes break, which template, what the overlay
//! says). Asset IDs, timing, captions and style come from stored data, so a plan always lines up
//! with the narration and never references an invented asset.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use crate::director::Direction;
use crate::domain::WordCue;
use crate::error::{MotiveboxError, Result};
use crate::scene_dsl::{
    AudioSpec, CameraMotion, CanvasSpec, CaptionPosition, CaptionStyle, CaptionTrack,
    CharacterLayer, CharacterPosition, FootageLook, Logo, MAX_SCENES_PER_DOCUMENT,
    MAX_WORLD_BRIEF_CHARS, MIN_SCENE_DURATION_MS, MomentEffect, SCENE_DOCUMENT_V1_SCHEMA_VERSION,
    SceneDocumentV1, SceneMoment, SceneOverlay, SceneSpec, SceneTemplate, ShownAs, StyleTokens,
    TransitionKind, World,
};

pub const CHARACTER_EXPRESSIONS: [&str; 4] = ["neutral", "curious", "explaining", "surprised"];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlannedScene {
    /// Index of the last narration word spoken in this scene.
    pub last_word_index: usize,
    /// Set by [`crate::chapters::join_plans`], never by the model.
    #[serde(skip)]
    pub chapter: Option<String>,
    pub template: SceneTemplate,
    pub headline: Option<String>,
    pub stat_value: Option<String>,
    pub badge: Option<String>,
    pub visual_prompt: String,
    pub expression: Option<String>,
    pub camera_motion: CameraMotion,
    pub transition_out: TransitionKind,
    #[serde(default)]
    pub shown_as: Option<ShownAs>,
    /// The word of the narration on which the picture reacts, and how.
    #[serde(default)]
    pub moment_word_index: Option<usize>,
    #[serde(default)]
    pub moment_effect: Option<MomentEffect>,
}

/// What the score of an episode feels like. Each is one bundled track.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Music {
    Warm,
    Curious,
    Midnight,
    Bright,
    Calm,
    Tense,
}

impl Music {
    pub const ALL: [Self; 6] = [
        Self::Warm,
        Self::Curious,
        Self::Midnight,
        Self::Bright,
        Self::Calm,
        Self::Tense,
    ];

    /// The ids of `assets/audio/catalog.json`.
    pub fn asset_id(self) -> Uuid {
        let first = 0x01950100_0000_7000_8000_000000000011;
        Uuid::from_u128(first + self as u128)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenePlan {
    pub direction: Direction,
    #[serde(default)]
    pub music: Option<Music>,
    /// The place, the light and the subject that the drawn scenes share.
    #[serde(default)]
    pub world: Option<String>,
    pub scenes: Vec<PlannedScene>,
    #[serde(default)]
    pub emphasis_word_indices: Vec<usize>,
}

/// The project's recurring host and the sprite asset for each expression.
#[derive(Debug, Clone, Default)]
pub struct HostCast {
    pub character_id: Uuid,
    pub sprites: HashMap<String, Uuid>,
}

/// Caption, music and brand settings a new episode starts with. An empty field means the usual value.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct EpisodeDefaults {
    pub style: Option<CaptionStyle>,
    pub position: Option<CaptionPosition>,
    pub max_words_per_chunk: Option<u8>,
    pub font_scale_pct: Option<u8>,
    /// `Some(None)` is a choice for no music.
    #[serde(deserialize_with = "present", skip_serializing_if = "Option::is_none")]
    pub bgm_asset_id: Option<Option<Uuid>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logo: Option<Logo>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub footage_look: Option<FootageLook>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub progress_bar: bool,
}

fn present<'de, D: serde::Deserializer<'de>>(
    value: D,
) -> std::result::Result<Option<Option<Uuid>>, D::Error> {
    Option::deserialize(value).map(Some)
}

impl EpisodeDefaults {
    pub fn check(&self) -> std::result::Result<(), &'static str> {
        if self
            .max_words_per_chunk
            .is_some_and(|n| !(1..=6).contains(&n))
        {
            return Err("captions show 1 to 6 words at a time");
        }
        if self
            .font_scale_pct
            .is_some_and(|n| !(80..=130).contains(&n))
        {
            return Err("caption size goes from 80 to 130 percent");
        }
        self.logo.as_ref().map_or(Ok(()), Logo::check)
    }

    /// What an episode that was planned before uses now. Captions that came from its direction are
    /// left open, so that a new direction can bring its own.
    pub fn of(doc: &SceneDocumentV1, project: &Self) -> Self {
        let (style, words) = doc.direction.unwrap_or_default().captions();
        let untouched = doc.captions.style == project.style.unwrap_or(style)
            && doc.captions.max_words_per_chunk == project.max_words_per_chunk.unwrap_or(words);
        let (style, max_words_per_chunk) = if untouched {
            (project.style, project.max_words_per_chunk)
        } else {
            (
                Some(doc.captions.style),
                Some(doc.captions.max_words_per_chunk),
            )
        };
        Self {
            style,
            position: Some(doc.captions.position),
            max_words_per_chunk,
            font_scale_pct: Some(doc.captions.font_scale_pct),
            bgm_asset_id: Some(doc.audio.bgm_asset_id),
            logo: doc.logo.clone(),
            footage_look: doc.footage_look,
            progress_bar: doc.progress_bar,
        }
    }
}

#[derive(Debug, Clone)]
pub struct ScenePlanContext {
    pub video_id: Uuid,
    pub identity_version_id: Uuid,
    pub canvas: CanvasSpec,
    pub style_tokens: StyleTokens,
    pub narration_asset_id: Uuid,
    pub narration_duration_ms: u32,
    /// Used when the defaults say nothing about music.
    pub usual_bgm_asset_id: Option<Uuid>,
    pub defaults: EpisodeDefaults,
    pub words: Vec<WordCue>,
    pub host: Option<HostCast>,
}

impl ScenePlan {
    /// JSON Schema for strict structured output: every property required, no extras. The
    /// direction is settled, so it is the only one the model can answer with.
    pub fn llm_schema(direction: Direction) -> serde_json::Value {
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["direction", "music", "world", "scenes", "emphasis_word_indices"],
            "properties": {
                "direction": { "type": "string", "enum": [direction] },
                "music": { "type": "string", "enum": Music::ALL },
                "world": { "type": "string" },
                "emphasis_word_indices": { "type": "array", "items": { "type": "integer" } },
                "scenes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "additionalProperties": false,
                        "required": [
                            "last_word_index", "template", "headline", "stat_value", "badge",
                            "visual_prompt", "expression", "camera_motion", "transition_out",
                            "shown_as", "moment_word_index", "moment_effect"
                        ],
                        "properties": {
                            "last_word_index": { "type": "integer" },
                            "template": { "type": "string", "enum": [
                                "hook_title_card", "character_explain", "split_compare",
                                "kinetic_stat_callout", "illustrated_pan", "outro_cta", "motion_canvas"
                            ] },
                            "headline": { "type": ["string", "null"] },
                            "stat_value": { "type": ["string", "null"] },
                            "badge": { "type": ["string", "null"] },
                            "visual_prompt": { "type": "string" },
                            "expression": { "type": ["string", "null"] },
                            "camera_motion": { "type": "string", "enum": [
                                "static", "slow_push_in", "slow_pull_out", "pan_left", "pan_right"
                            ] },
                            "transition_out": { "type": "string", "enum": TransitionKind::ALL },
                            "shown_as": {
                                "type": "string", "enum": ["camera", "drawing", "mixed"]
                            },
                            "moment_word_index": { "type": ["integer", "null"] },
                            "moment_effect": {
                                "type": ["string", "null"], "enum": ["freeze", "drain", "punch", null]
                            }
                        }
                    }
                }
            }
        })
    }

    /// Builds the document. Out-of-order, duplicate or too-short scene breaks are folded into the
    /// neighbouring scene rather than failing the whole plan.
    pub fn into_document(self, ctx: ScenePlanContext) -> Result<SceneDocumentV1> {
        if ctx.words.is_empty() {
            return Err(MotiveboxError::Validation(
                "narration has no word timings; synthesize the voice again".to_string(),
            ));
        }
        let last_index = ctx.words.len() - 1;
        let total_ms = ctx.narration_duration_ms.max(ctx.words[last_index].end_ms);
        if total_ms < MIN_SCENE_DURATION_MS {
            return Err(MotiveboxError::Validation(
                "narration is shorter than one scene".to_string(),
            ));
        }

        let direction = self.direction;
        let world = non_empty(self.world).map(|brief| World {
            brief: brief.chars().take(MAX_WORLD_BRIEF_CHARS).collect(),
            code: String::new(),
            tools: None,
        });
        let mut scenes: Vec<SceneSpec> = Vec::new();
        let mut first_word = 0usize;
        let mut start_ms = 0u32;
        let planned = self
            .scenes
            .into_iter()
            .take(MAX_SCENES_PER_DOCUMENT)
            .collect::<Vec<_>>();
        let planned_len = planned.len();
        let mut chapter = None;

        for (i, plan) in planned.into_iter().enumerate() {
            if first_word > last_index {
                break;
            }
            let is_last = i + 1 == planned_len;
            // A scene that is folded into the next one hands on its title.
            chapter = plan.chapter.or(chapter);
            let mut last_word = if is_last {
                last_index
            } else {
                plan.last_word_index.min(last_index)
            };
            if last_word < first_word {
                continue;
            }
            let mut end_ms = scene_end_ms(&ctx.words, last_word, total_ms);
            if total_ms.saturating_sub(end_ms) < MIN_SCENE_DURATION_MS {
                last_word = last_index;
                end_ms = total_ms;
            }
            if end_ms.saturating_sub(start_ms) < MIN_SCENE_DURATION_MS {
                continue;
            }

            let character_layer = ctx.host.as_ref().and_then(|host| {
                (plan.template == SceneTemplate::CharacterExplain)
                    .then(|| host_layer(host, plan.expression.as_deref()))
                    .flatten()
            });
            let character_kept = character_layer.is_none();
            // Without a host sprite the character template would show an empty stage.
            let template =
                if plan.template == SceneTemplate::CharacterExplain && character_layer.is_none() {
                    SceneTemplate::MotionCanvas
                } else {
                    plan.template
                };

            // Two in a row and neither is one.
            let after_one = scenes.last().is_some_and(|s| s.moment.is_some());
            let moment = plan
                .moment_effect
                .zip(plan.moment_word_index)
                .filter(|(_, word)| !after_one && (first_word..=last_word).contains(word))
                .and_then(|(effect, word)| {
                    let word = u16::try_from(word - first_word).ok()?;
                    Some(SceneMoment {
                        word,
                        effect,
                        quiet: false,
                    })
                });

            scenes.push(SceneSpec {
                scene_id: format!("sc_{:02}", scenes.len() + 1),
                chapter: chapter.take(),
                template,
                start_ms,
                duration_ms: end_ms - start_ms,
                narration_segment: ctx.words[first_word..=last_word]
                    .iter()
                    .map(|w| w.word.trim())
                    .collect::<Vec<_>>()
                    .join(" "),
                visual_prompt: plan.visual_prompt,
                background_asset_id: None,
                background_clip: None,
                more_shots: vec![],
                character_layer,
                overlay: Some(SceneOverlay {
                    headline: non_empty(plan.headline),
                    stat_value: non_empty(plan.stat_value),
                    badge: non_empty(plan.badge),
                }),
                camera_motion: direction.camera(plan.camera_motion),
                transition_out: plan.transition_out,
                hide_captions: false,
                inverted: false,
                sounds: vec![],
                silence: None,
                quiet_exit: false,
                framed: false,
                motion_elements: Vec::new(),
                custom: None,
                moment,
                shown_as: plan.shown_as.filter(|_| character_kept),
            });
            first_word = last_word + 1;
            start_ms = end_ms;
        }

        // Trailing breaks that were dropped still have to be covered by the last scene.
        match scenes.last_mut() {
            Some(last) if start_ms < total_ms => {
                last.duration_ms += total_ms - start_ms;
                for word in &ctx.words[first_word.min(ctx.words.len())..] {
                    last.narration_segment.push(' ');
                    last.narration_segment.push_str(word.word.trim());
                }
            }
            Some(_) => {}
            None => {
                return Err(MotiveboxError::provider_transient(
                    "scene_planner",
                    "the model returned no usable scenes",
                ));
            }
        }
        if let Some(last) = scenes.last_mut() {
            last.transition_out = TransitionKind::Cut;
        }

        let mut words = ctx.words;
        for idx in self.emphasis_word_indices {
            if let Some(word) = words.get_mut(idx) {
                word.emphasis = true;
            }
        }
        let (caption_style, caption_words) = direction.captions();
        let vertical = ctx.canvas.height > ctx.canvas.width;

        Ok(SceneDocumentV1 {
            schema_version: SCENE_DOCUMENT_V1_SCHEMA_VERSION.to_string(),
            video_id: ctx.video_id,
            identity_version_id: ctx.identity_version_id,
            canvas: ctx.canvas,
            style_tokens: ctx.style_tokens,
            audio: AudioSpec {
                narration_asset_id: ctx.narration_asset_id,
                bgm_asset_id: ctx
                    .defaults
                    .bgm_asset_id
                    .unwrap_or(self.music.map(Music::asset_id).or(ctx.usual_bgm_asset_id)),
                bgm_duck_db: -22,
                target_lufs: -14,
            },
            captions: CaptionTrack {
                style: ctx.defaults.style.unwrap_or(caption_style),
                safe_bottom_px: if vertical { 380 } else { 96 },
                max_words_per_chunk: ctx.defaults.max_words_per_chunk.unwrap_or(caption_words),
                font_scale_pct: ctx.defaults.font_scale_pct.unwrap_or(100),
                position: ctx.defaults.position.unwrap_or(CaptionPosition::Bottom),
                words,
            },
            direction: Some(direction),
            logo: ctx.defaults.logo,
            footage_look: ctx.defaults.footage_look,
            progress_bar: ctx.defaults.progress_bar,
            world,
            scenes,
        })
    }
}

/// Such a long silence is something that happens in a story. It stays whole, in the scene before the cut.
const ACTION_GAP_MS: u32 = 1_200;
/// How long before its first word a scene begins after such a silence.
const BEFORE_WORD_MS: u32 = 150;

/// Cuts halfway through the pause after `last_word`, so no word is split across scenes.
pub(crate) fn scene_end_ms(words: &[WordCue], last_word: usize, total_ms: u32) -> u32 {
    match words.get(last_word + 1) {
        Some(next) => {
            let end = words[last_word].end_ms;
            let gap = next.start_ms.saturating_sub(end);
            let kept = if gap >= ACTION_GAP_MS {
                gap - BEFORE_WORD_MS
            } else {
                gap / 2
            };
            (end + kept).min(total_ms)
        }
        None => total_ms,
    }
}

fn host_layer(host: &HostCast, expression: Option<&str>) -> Option<CharacterLayer> {
    let wanted = expression.unwrap_or("explaining");
    let (expression, sprite) = host
        .sprites
        .get_key_value(wanted)
        .or_else(|| host.sprites.get_key_value("neutral"))
        .or_else(|| host.sprites.iter().min_by_key(|(name, _)| name.as_str()))?;
    Some(CharacterLayer {
        character_id: host.character_id,
        sprite_asset_id: *sprite,
        expression: expression.clone(),
        position: CharacterPosition::BottomCenter,
    })
}

fn non_empty(value: Option<String>) -> Option<String> {
    value
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

#[cfg(test)]
pub(crate) mod tests {
    use std::collections::HashSet;

    use super::*;
    use crate::scene_dsl::{SceneValidationContext, VisualStylePreset};

    fn ctx(word_count: u32, host: Option<HostCast>) -> ScenePlanContext {
        ScenePlanContext {
            video_id: Uuid::now_v7(),
            identity_version_id: Uuid::now_v7(),
            canvas: CanvasSpec {
                width: 1080,
                height: 1920,
                fps: 30,
            },
            style_tokens: StyleTokens {
                preset: VisualStylePreset::Editorial2d,
                surface_color: "#0C0E12".into(),
                brand_accent: "#3DA9F4".into(),
                highlight_accent: "#3DC2E6".into(),
                text_primary: "#EEF2F6".into(),
                font_display: "Instrument Sans".into(),
                font_body: "Geist".into(),
                backdrop: None,
                texture: None,
                art: None,
            },
            narration_asset_id: Uuid::now_v7(),
            narration_duration_ms: word_count * 400 + 300,
            usual_bgm_asset_id: None,
            defaults: EpisodeDefaults::default(),
            words: (0..word_count)
                .map(|i| WordCue {
                    word: format!("w{i}"),
                    start_ms: i * 400,
                    end_ms: i * 400 + 300,
                    emphasis: false,
                    speaker: None,
                })
                .collect(),
            host,
        }
    }

    fn scene(last_word_index: usize, template: SceneTemplate) -> PlannedScene {
        PlannedScene {
            last_word_index,
            chapter: None,
            template,
            headline: Some("Judul".into()),
            stat_value: None,
            badge: Some("  ".into()),
            visual_prompt: "shapes".into(),
            expression: Some("curious".into()),
            camera_motion: CameraMotion::Static,
            transition_out: TransitionKind::Crossfade,
            shown_as: None,
            moment_word_index: None,
            moment_effect: None,
        }
    }

    /// A document with one scene for each text, spoken at 400 ms a word.
    pub(crate) fn planned(texts: &[&str]) -> SceneDocumentV1 {
        let spoken: Vec<&str> = texts.iter().flat_map(|t| t.split_whitespace()).collect();
        let mut ctx = ctx(spoken.len() as u32, None);
        for (cue, word) in ctx.words.iter_mut().zip(&spoken) {
            cue.word = word.to_string();
        }
        let mut last = 0;
        let scenes = texts
            .iter()
            .map(|text| {
                last += text.split_whitespace().count();
                scene(last - 1, SceneTemplate::MotionCanvas)
            })
            .collect();
        ScenePlan {
            direction: Direction::Explainer,
            music: None,
            world: None,
            scenes,
            emphasis_word_indices: vec![],
        }
        .into_document(ctx)
        .expect("a plan with words")
    }

    fn assert_valid(doc: &SceneDocumentV1, narration_duration_ms: u32) {
        let owned_asset_ids: HashSet<Uuid> = doc
            .referenced_assets()
            .into_iter()
            .map(|(_, id)| id)
            .collect();
        doc.validate(&SceneValidationContext {
            narration_duration_ms,
            owned_asset_ids,
        })
        .expect("planned document satisfies every invariant");
    }

    #[test]
    fn covers_the_whole_narration_without_splitting_words() {
        let ctx = ctx(20, None);
        let duration = ctx.narration_duration_ms;
        let doc = ScenePlan {
            direction: Direction::Explainer,
            music: None,
            world: None,
            scenes: vec![
                scene(6, SceneTemplate::HookTitleCard),
                scene(13, SceneTemplate::KineticStatCallout),
                scene(19, SceneTemplate::OutroCta),
            ],
            emphasis_word_indices: vec![2, 999],
        }
        .into_document(ctx)
        .unwrap();

        assert_eq!(doc.scenes.len(), 3);
        assert_eq!(doc.scenes[1].start_ms, 2750); // between w6 (ends 2700) and w7 (starts 2800)
        assert!(doc.captions.words[2].emphasis);
        assert_eq!(doc.scenes[0].overlay.as_ref().unwrap().badge, None);
        assert_eq!(doc.scenes[2].transition_out, TransitionKind::Cut);
        assert_valid(&doc, duration);
    }

    #[test]
    fn what_happens_in_silence_stays_in_one_scene() {
        let cue = |start_ms, end_ms| WordCue {
            start_ms,
            end_ms,
            ..WordCue::default()
        };
        let words = [cue(0, 500), cue(2_100, 2_400), cue(2_700, 3_000)];
        assert_eq!(scene_end_ms(&words, 0, 3_000), 1_950);
        assert_eq!(scene_end_ms(&words, 1, 3_000), 2_550);
    }

    #[test]
    fn repairs_unordered_out_of_range_and_missing_breaks() {
        let ctx = ctx(12, None);
        let duration = ctx.narration_duration_ms;
        let doc = ScenePlan {
            direction: Direction::Explainer,
            music: None,
            world: None,
            scenes: vec![
                scene(5, SceneTemplate::HookTitleCard),
                scene(3, SceneTemplate::MotionCanvas),
                scene(500, SceneTemplate::MotionCanvas),
                scene(8, SceneTemplate::OutroCta),
            ],
            emphasis_word_indices: vec![],
        }
        .into_document(ctx)
        .unwrap();
        assert_eq!(doc.scenes.len(), 2);
        let spoken = doc
            .scenes
            .iter()
            .map(|s| s.narration_segment.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        assert_eq!(spoken.split(' ').count(), 12);
        assert_valid(&doc, duration);
    }

    #[test]
    fn a_moment_counts_from_the_start_of_its_scene_and_never_follows_another() {
        let mut scenes: Vec<_> = [9, 19, 29, 39]
            .into_iter()
            .map(|last| scene(last, SceneTemplate::IllustratedPan))
            .collect();
        for (scene, word) in scenes.iter_mut().zip([3, 14, 29, 5]) {
            scene.moment_word_index = Some(word);
            scene.moment_effect = Some(MomentEffect::Freeze);
            scene.shown_as = Some(ShownAs::Camera);
        }
        let plan = ScenePlan {
            direction: Direction::Explainer,
            music: None,
            world: None,
            scenes,
            emphasis_word_indices: vec![],
        };
        let doc = plan.into_document(ctx(40, None)).unwrap();
        let words: Vec<_> = doc
            .scenes
            .iter()
            .map(|s| s.moment.as_ref().map(|m| m.word))
            .collect();
        // The second comes right after the first, and the last one names a word of another scene.
        assert_eq!(words, [Some(3), None, Some(9), None]);
        assert!(
            doc.scenes
                .iter()
                .all(|s| s.shown_as == Some(ShownAs::Camera))
        );
    }

    #[test]
    fn character_scenes_use_the_host_sprite_or_fall_back() {
        let sprite = Uuid::now_v7();
        let host = HostCast {
            character_id: Uuid::now_v7(),
            sprites: HashMap::from([("neutral".to_string(), sprite)]),
        };
        let plan = ScenePlan {
            direction: Direction::Explainer,
            music: None,
            world: None,
            scenes: vec![scene(9, SceneTemplate::CharacterExplain)],
            emphasis_word_indices: vec![],
        };
        let with_host = plan.clone().into_document(ctx(10, Some(host))).unwrap();
        let layer = with_host.scenes[0].character_layer.as_ref().unwrap();
        assert_eq!(layer.sprite_asset_id, sprite);
        assert_eq!(layer.expression, "neutral");

        let without_host = plan.into_document(ctx(10, None)).unwrap();
        assert_eq!(without_host.scenes[0].template, SceneTemplate::MotionCanvas);
        assert!(without_host.scenes[0].character_layer.is_none());
    }

    #[test]
    fn the_model_chooses_the_music_until_somebody_did() {
        let plan = ScenePlan {
            direction: Direction::Explainer,
            music: Some(Music::Tense),
            world: Some(" A dark sea. ".to_string()),
            scenes: vec![scene(9, SceneTemplate::MotionCanvas)],
            emphasis_word_indices: vec![],
        };
        let doc = plan.clone().into_document(ctx(10, None)).unwrap();
        assert_eq!(doc.audio.bgm_asset_id, Some(Music::Tense.asset_id()));
        assert!(Music::Tense.asset_id().to_string().ends_with("0016"));
        assert_eq!(doc.world.unwrap().brief, "A dark sea.");

        let mut quiet = ctx(10, None);
        quiet.defaults.bgm_asset_id = Some(None);
        assert_eq!(plan.into_document(quiet).unwrap().audio.bgm_asset_id, None);
    }

    #[test]
    fn a_direction_decides_captions_until_somebody_chooses() {
        let plan = |direction| ScenePlan {
            direction,
            music: None,
            world: None,
            scenes: vec![
                scene(9, SceneTemplate::MotionCanvas),
                scene(19, SceneTemplate::OutroCta),
            ],
            emphasis_word_indices: vec![],
        };
        let fast = plan(Direction::QuickCuts)
            .into_document(ctx(20, None))
            .unwrap();
        assert_eq!(fast.direction, Some(Direction::QuickCuts));
        assert_eq!(fast.captions.style, CaptionStyle::KineticPop);

        let again = |doc: &SceneDocumentV1, project: &EpisodeDefaults| {
            let mut next = ctx(20, None);
            next.defaults = EpisodeDefaults::of(doc, project);
            plan(Direction::Documentary)
                .into_document(next)
                .unwrap()
                .captions
        };
        let none = EpisodeDefaults::default();
        let calm = again(&fast, &none);
        assert_eq!(calm.style, CaptionStyle::CleanSubtitleBar);
        assert_eq!(calm.max_words_per_chunk, 6);

        let mut edited = fast;
        edited.captions.max_words_per_chunk = 3;
        let kept = again(&edited, &none);
        assert_eq!(kept.style, CaptionStyle::KineticPop);
        assert_eq!(kept.max_words_per_chunk, 3);
    }
}
