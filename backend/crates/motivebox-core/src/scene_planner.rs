//! Turns an LLM scene breakdown into a valid `SceneDocumentV1`.
//!
//! The model only makes editorial choices (where scenes break, which template, what the overlay
//! says). Asset IDs, timing, captions and style come from stored data, so a plan always lines up
//! with the narration and never references an invented asset.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::json;
use uuid::Uuid;

use crate::domain::WordCue;
use crate::error::{MotiveboxError, Result};
use crate::scene_dsl::{
    AudioSpec, CameraMotion, CanvasSpec, CaptionPosition, CaptionStyle, CaptionTrack,
    CharacterLayer, CharacterPosition, MAX_SCENES_PER_DOCUMENT, MIN_SCENE_DURATION_MS,
    SCENE_DOCUMENT_V1_SCHEMA_VERSION, SceneDocumentV1, SceneOverlay, SceneSpec, SceneTemplate,
    StyleTokens, TransitionKind,
};

pub const CHARACTER_EXPRESSIONS: [&str; 4] = ["neutral", "curious", "explaining", "surprised"];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlannedScene {
    /// Index of the last narration word spoken in this scene.
    pub last_word_index: usize,
    pub template: SceneTemplate,
    pub headline: Option<String>,
    pub stat_value: Option<String>,
    pub badge: Option<String>,
    pub visual_prompt: String,
    pub expression: Option<String>,
    pub camera_motion: CameraMotion,
    pub transition_out: TransitionKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScenePlan {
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

#[derive(Debug, Clone)]
pub struct ScenePlanContext {
    pub video_id: Uuid,
    pub identity_version_id: Uuid,
    pub canvas: CanvasSpec,
    pub style_tokens: StyleTokens,
    pub narration_asset_id: Uuid,
    pub narration_duration_ms: u32,
    pub bgm_asset_id: Option<Uuid>,
    pub words: Vec<WordCue>,
    pub host: Option<HostCast>,
}

impl ScenePlan {
    /// JSON Schema for strict structured output: every property required, no extras.
    pub fn llm_schema() -> serde_json::Value {
        json!({
            "type": "object",
            "additionalProperties": false,
            "required": ["scenes", "emphasis_word_indices"],
            "properties": {
                "emphasis_word_indices": { "type": "array", "items": { "type": "integer" } },
                "scenes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "additionalProperties": false,
                        "required": [
                            "last_word_index", "template", "headline", "stat_value", "badge",
                            "visual_prompt", "expression", "camera_motion", "transition_out"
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
                            "transition_out": { "type": "string", "enum": [
                                "cut", "crossfade", "soft_wipe_left", "soft_wipe_up"
                            ] }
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

        let mut scenes: Vec<SceneSpec> = Vec::new();
        let mut first_word = 0usize;
        let mut start_ms = 0u32;
        let planned = self
            .scenes
            .into_iter()
            .take(MAX_SCENES_PER_DOCUMENT)
            .collect::<Vec<_>>();
        let planned_len = planned.len();

        for (i, plan) in planned.into_iter().enumerate() {
            if first_word > last_index {
                break;
            }
            let is_last = i + 1 == planned_len;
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
            // Without a host sprite the character template would show an empty stage.
            let template =
                if plan.template == SceneTemplate::CharacterExplain && character_layer.is_none() {
                    SceneTemplate::MotionCanvas
                } else {
                    plan.template
                };

            scenes.push(SceneSpec {
                scene_id: format!("sc_{:02}", scenes.len() + 1),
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
                character_layer,
                overlay: Some(SceneOverlay {
                    headline: non_empty(plan.headline),
                    stat_value: non_empty(plan.stat_value),
                    badge: non_empty(plan.badge),
                }),
                camera_motion: plan.camera_motion,
                transition_out: plan.transition_out,
                hide_captions: false,
                motion_elements: Vec::new(),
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
        let vertical = ctx.canvas.height > ctx.canvas.width;

        Ok(SceneDocumentV1 {
            schema_version: SCENE_DOCUMENT_V1_SCHEMA_VERSION.to_string(),
            video_id: ctx.video_id,
            identity_version_id: ctx.identity_version_id,
            canvas: ctx.canvas,
            style_tokens: ctx.style_tokens,
            audio: AudioSpec {
                narration_asset_id: ctx.narration_asset_id,
                bgm_asset_id: ctx.bgm_asset_id,
                bgm_duck_db: -22,
                target_lufs: -14,
            },
            captions: CaptionTrack {
                style: CaptionStyle::WordHighlightPill,
                safe_bottom_px: if vertical { 380 } else { 96 },
                max_words_per_chunk: 4,
                font_scale_pct: 100,
                position: CaptionPosition::Bottom,
                words,
            },
            scenes,
        })
    }
}

/// Cuts halfway through the pause after `last_word`, so no word is split across scenes.
fn scene_end_ms(words: &[WordCue], last_word: usize, total_ms: u32) -> u32 {
    match words.get(last_word + 1) {
        Some(next) => {
            let end = words[last_word].end_ms;
            end.max(end + next.start_ms.saturating_sub(end) / 2)
                .min(total_ms)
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
mod tests {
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
            },
            narration_asset_id: Uuid::now_v7(),
            narration_duration_ms: word_count * 400 + 300,
            bgm_asset_id: None,
            words: (0..word_count)
                .map(|i| WordCue {
                    word: format!("w{i}"),
                    start_ms: i * 400,
                    end_ms: i * 400 + 300,
                    emphasis: false,
                })
                .collect(),
            host,
        }
    }

    fn scene(last_word_index: usize, template: SceneTemplate) -> PlannedScene {
        PlannedScene {
            last_word_index,
            template,
            headline: Some("Judul".into()),
            stat_value: None,
            badge: Some("  ".into()),
            visual_prompt: "shapes".into(),
            expression: Some("curious".into()),
            camera_motion: CameraMotion::Static,
            transition_out: TransitionKind::Crossfade,
        }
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
    fn repairs_unordered_out_of_range_and_missing_breaks() {
        let ctx = ctx(12, None);
        let duration = ctx.narration_duration_ms;
        let doc = ScenePlan {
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
    fn character_scenes_use_the_host_sprite_or_fall_back() {
        let sprite = Uuid::now_v7();
        let host = HostCast {
            character_id: Uuid::now_v7(),
            sprites: HashMap::from([("neutral".to_string(), sprite)]),
        };
        let plan = ScenePlan {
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
}
