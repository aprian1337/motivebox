use motivebox_core::co_editor::{
    CoEditorProposalV1, CoEditorProposeRequest, CoEditorProposeResponse,
    apply_and_validate_proposal,
};
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    ModelUse, StructuredLlmRequest, StructuredLlmResponse, TextLlmProvider,
};
use motivebox_core::scene_dsl::{Backdrop, SceneDocumentV1, Texture, TransitionKind};
use motivebox_core::scene_planner::Music;
use serde::Serialize;
use serde_json::json;
use tracing::warn;

const CO_EDITOR_SYSTEM_PROMPT: &str = r#"You are Motivebox Studio's deterministic AI Co-Editor.
Given a `SceneDocumentV1` JSON document and a user instruction (in Bahasa Indonesia or English), emit a `CoEditorProposalV1` JSON object containing minimal, surgical RFC 6902 `json_patches` (`replace`, `add`, `remove`) that fulfill the edit.

Strict Rules:
1. NEVER modify immutable paths: `/schema_version`, `/video_id`, `/identity_version_id`, `/audio/narration_asset_id`.
2. Only use valid enum values:
   - `style_tokens.preset`: `editorial_2d` | `clean_motion_graphics` | `paper_cutout` | `cinematic_illustration`
   - `style_tokens.backdrop`, what stands behind everything: BACKDROPS, or null for the usual one of the preset
   - `style_tokens.texture`, what lies over the picture: TEXTURES, or null
   - `style_tokens.art`, up to 600 characters on how things are drawn in this look, for whoever draws scenes, or null
   - `style_tokens.font_display`: `'NAME', sans-serif` with NAME one of Anton, Bangers, Righteous, Shrikhand, Limelight, Alfa Slab One, Rye, Pirata One, Permanent Marker, Special Elite, Press Start 2P | `'NAME Variable', 'NAME', sans-serif` with NAME one of Instrument Sans, Space Grotesk, DM Sans, Manrope, IBM Plex Sans, Bricolage Grotesque, Fraunces, Playfair Display, Oswald, Archivo, Syne, Baloo 2, JetBrains Mono, Caveat, Cormorant, Cinzel, Orbitron
   - When a whole look is asked for ("like an old comic"), change the colors, the font, the backdrop, the texture and `art` together, with a text color that is easy to read on `surface_color`
   - `captions.style`: `word_highlight_pill` | `clean_subtitle_bar` | `kinetic_pop` | `karaoke_fill` | `word_by_word` | `marker_swipe` | `bold_impact` | `soft_cinema`
   - `captions.position`: `bottom` | `center` | `top`
   - `captions.max_words_per_chunk`: integer 1..=6
   - `captions.font_scale_pct`: integer 80..=130
   - `scenes[i].template`: `hook_title_card` | `character_explain` | `split_compare` | `kinetic_stat_callout` | `illustrated_pan` | `outro_cta`
   - `scenes[i].camera_motion`: `static` | `slow_push_in` | `slow_pull_out` | `pan_left` | `pan_right`
   - `scenes[i].transition_out`: TRANSITIONS. A scene whose `custom.code` has `before(` in it draws its own start, so the scene before it needs none
   - `scenes[i].duration_ms`: integer >= 500
   - `scenes[i].hide_captions`: boolean
   - `scenes[i].inverted`: boolean, swaps the background and text color of one scene
   - `scenes[i].sounds`: any number of `{ "sound", "at_ms", "level_db" }`, where `at_ms` counts from the start of the scene, `level_db` is -30..=0 (0 is as loud as the voice, usually -10) and `sound` is one of the names after rule 5. `speed_pct` (25..=400) and `length_ms` may be added
   - `footage_look`: `warm` | `cool` | `vivid` | `film` | `mono`, or null
   - `progress_bar`: boolean
   - `audio.bgm_asset_id`, the music: MUSIC, or null for none
   - `audio.bgm_duck_db`: integer -40..=-6, how loud the music is under the voice (usually -22)
   - `captions.words[i].emphasis`: boolean
3. NEVER invent new UUID asset IDs. What patches cannot do goes into `deferred_media_jobs`, each with its `scene_id`. They cost much more than patches, so ask for as few as the wish needs, and at most 3:
   - `scene_edit` (`estimated_credits: 30`) changes what a scene with `custom` shows or how it moves, or makes a scene that has none. `proposed_prompt` tells whoever draws it what to change, in the user's language and at most 400 characters.
   - `voice_regen` (`estimated_credits: 5`) says a scene again. `proposed_prompt` is exactly what is spoken then, all of it. Only when the user wants other words.
   - `scene_regen` (`estimated_credits: 8`) draws the illustration behind a scene without `custom` again.
4. Scenes with `custom` and the `world` are drawn by code that is left out here as "...". Never patch `custom` or `world`. The values in `custom.controls` may change, and that is the way to change a word, a number or a color of such a scene when a control for it exists.
5. Keep `summary_id` concise (1 sentence matching the user's language).

The sounds. Where a name is followed by "to _5", the takes _1 to _5 exist:
SOUNDS"#;

fn system_prompt() -> String {
    /// Every value of an enum the way it stands in the document.
    fn all<T: Serialize>(values: &[T]) -> String {
        let names = values
            .iter()
            .filter_map(|value| Some(format!("`{}`", json!(value).as_str()?)));
        names.collect::<Vec<_>>().join(" | ")
    }
    let music = Music::ALL.map(|music| {
        let feel = json!(music).as_str().unwrap_or_default().to_string();
        format!("`{}` ({feel})", music.asset_id())
    });
    CO_EDITOR_SYSTEM_PROMPT
        .replace("MUSIC", &music.join(" | "))
        .replace("BACKDROPS", &all(&Backdrop::ALL))
        .replace("TEXTURES", &all(&Texture::ALL))
        .replace("TRANSITIONS", &all(&TransitionKind::ALL))
        .replace("SOUNDS", &motivebox_core::sounds::library_names())
}

/// The document as JSON. The code of its scenes is far longer than all the rest and not for here.
fn without_code(doc: &SceneDocumentV1) -> Result<String> {
    let mut doc = doc.clone();
    if let Some(world) = &mut doc.world {
        world.code = "...".to_string();
    }
    for custom in doc.scenes.iter_mut().filter_map(|s| s.custom.as_mut()) {
        let enters = custom.code.contains("before(");
        custom.code = if enters { "... before( ..." } else { "..." }.to_string();
    }
    serde_json::to_string(&doc).map_err(|err| {
        MotiveboxError::Internal(format!("failed to serialize SceneDocumentV1: {err}"))
    })
}

/// Runs the fast-tier AI Co-Editor structured patch planner with:
/// - Provider fallback on transient errors
/// - Deterministic Rust `SceneDocumentV1` validation
/// - 1 automatic repair retry feeding exact validation error context back to the LLM
pub async fn propose_edit_with_retry(
    (primary, primary_model): (&dyn TextLlmProvider, &ModelUse),
    fallback: Option<(&dyn TextLlmProvider, &ModelUse)>,
    req: &CoEditorProposeRequest,
) -> Result<(CoEditorProposeResponse, StructuredLlmResponse)> {
    let instruction = req.instruction.trim();
    if instruction.is_empty() {
        return Err(MotiveboxError::Validation(
            "co-editor instruction cannot be empty".to_string(),
        ));
    }
    if instruction.len() > 2000 {
        return Err(MotiveboxError::Validation(
            "co-editor instruction exceeds 2000 character limit".to_string(),
        ));
    }

    let doc_json = without_code(&req.current_document)?;
    let system_prompt = system_prompt();
    let schema = CoEditorProposalV1::llm_strict_json_schema();
    let selected_hint = req
        .selected_scene_id
        .as_deref()
        .unwrap_or("(none selected)");

    let base_user_prompt = format!(
        "Selected scene: {selected_hint}\nUser instruction: {instruction}\n\nCurrent SceneDocumentV1 JSON:\n{doc_json}"
    );

    let mut last_validation_error: Option<String> = None;

    for attempt in 0..2 {
        let user_prompt = match &last_validation_error {
            None => base_user_prompt.clone(),
            Some(prev_err) => format!(
                "{base_user_prompt}\n\nYour previous JSON Patch proposal failed Rust validation:\n{prev_err}\nFix the invalid pointer, value, or enum and return a valid CoEditorProposalV1 JSON."
            ),
        };

        let llm_req = StructuredLlmRequest {
            system_prompt: system_prompt.clone(),
            user_prompt,
            json_schema: schema.clone(),
            json_schema_name: "CoEditorProposalV1".to_string(),
            temperature: Some(0.1),
            images: vec![],
        };

        let llm_resp = match primary
            .complete_structured(primary_model, llm_req.clone())
            .await
        {
            Ok(resp) => resp,
            Err(err) => {
                if let Some((fb_provider, fb_model)) = fallback {
                    warn!(
                        error = %err,
                        primary_model = %primary_model.model,
                        fallback_model = %fb_model.model,
                        "primary co-editor model failed; retrying on fallback model"
                    );
                    fb_provider.complete_structured(fb_model, llm_req).await?
                } else {
                    return Err(err);
                }
            }
        };

        let parsed: Result<CoEditorProposalV1> =
            serde_json::from_value(llm_resp.json_output.clone()).map_err(|e| {
                MotiveboxError::Validation(format!(
                    "co-editor JSON did not match CoEditorProposalV1: {e}"
                ))
            });

        let proposal = match parsed {
            Ok(p) => p,
            Err(err) => {
                if attempt == 0 {
                    last_validation_error = Some(err.to_string());
                    continue;
                }
                return Err(err);
            }
        };

        match apply_and_validate_proposal(
            &req.current_document,
            &proposal,
            &req.identity_locks,
            req.narration_duration_ms,
        ) {
            Ok(response) => return Ok((response, llm_resp)),
            Err(err) => {
                if attempt == 0 {
                    warn!(
                        error = %err,
                        "co-editor proposal failed Rust validation on attempt 1; running 1 automatic repair retry"
                    );
                    last_validation_error = Some(err.to_string());
                    continue;
                }
                return Err(MotiveboxError::Validation(err.to_string()));
            }
        }
    }

    Err(MotiveboxError::Internal(
        "co-editor retry loop exited unexpectedly".to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use async_trait::async_trait;
    use motivebox_core::co_editor::IdentityLocks;
    use motivebox_core::domain::WordCue;
    use motivebox_core::scene_dsl::{
        AudioSpec, CameraMotion, CanvasSpec, CaptionPosition, CaptionStyle, CaptionTrack,
        SceneDocumentV1, SceneOverlay, SceneSpec, SceneTemplate, StyleTokens, TransitionKind,
        VisualStylePreset,
    };
    use rust_decimal::Decimal;
    use serde_json::{Value, json};
    use uuid::Uuid;

    use super::*;

    struct MockLlm {
        responses: Mutex<Vec<Value>>,
        seen_prompts: Mutex<Vec<String>>,
    }

    #[async_trait]
    impl TextLlmProvider for MockLlm {
        fn provider_id(&self) -> &'static str {
            "mock_llm"
        }

        async fn complete_structured(
            &self,
            model: &ModelUse,
            req: StructuredLlmRequest,
        ) -> Result<StructuredLlmResponse> {
            self.seen_prompts.lock().unwrap().push(req.user_prompt);
            let next = self.responses.lock().unwrap().remove(0);
            Ok(StructuredLlmResponse {
                provider: "mock_llm".to_string(),
                model: model.model.clone(),
                json_output: next,
                input_tokens: 1800,
                cached_tokens: 1000,
                output_tokens: 180,
                reported_usd_cost: Decimal::new(42, 5), // $0.00042 (~Rp 8)
            })
        }
    }

    fn fixture_request(instruction: &str) -> CoEditorProposeRequest {
        CoEditorProposeRequest {
            current_document: SceneDocumentV1 {
                schema_version: "1.0".to_string(),
                video_id: Uuid::now_v7(),
                identity_version_id: Uuid::now_v7(),
                canvas: CanvasSpec {
                    width: 1080,
                    height: 1920,
                    fps: 30,
                },
                style_tokens: StyleTokens {
                    preset: VisualStylePreset::Editorial2d,
                    surface_color: "#0C0E12".to_string(),
                    brand_accent: "#3DA9F4".to_string(),
                    highlight_accent: "#3DC2E6".to_string(),
                    text_primary: "#EEF2F6".to_string(),
                    font_display: "Instrument Sans".to_string(),
                    font_body: "Geist".to_string(),
                    backdrop: None,
                    texture: None,
                    art: None,
                },
                audio: AudioSpec {
                    narration_asset_id: Uuid::now_v7(),
                    bgm_asset_id: None,
                    bgm_duck_db: -22,
                    target_lufs: -14,
                },
                captions: CaptionTrack {
                    style: CaptionStyle::WordHighlightPill,
                    safe_bottom_px: 300,
                    max_words_per_chunk: 4,
                    font_scale_pct: 100,
                    position: CaptionPosition::Bottom,
                    words: vec![WordCue {
                        word: "DOMS".to_string(),
                        start_ms: 100,
                        end_ms: 500,
                        emphasis: false,
                        speaker: None,
                    }],
                },
                direction: None,
                logo: None,
                footage_look: None,
                progress_bar: false,
                world: None,
                scenes: vec![SceneSpec {
                    scene_id: "sc_01".to_string(),
                    chapter: None,
                    template: SceneTemplate::HookTitleCard,
                    start_ms: 0,
                    duration_ms: 3000,
                    narration_segment: "Kenapa otot pegal?".to_string(),
                    visual_prompt: "Studio gym".to_string(),
                    background_asset_id: None,
                    background_clip: None,
                    more_shots: vec![],
                    character_layer: None,
                    overlay: Some(SceneOverlay {
                        headline: Some("Kenapa Otot Pegal?".to_string()),
                        stat_value: None,
                        badge: Some("SAINS".to_string()),
                    }),
                    camera_motion: CameraMotion::SlowPushIn,
                    transition_out: TransitionKind::Crossfade,
                    hide_captions: false,
                    inverted: false,
                    sounds: vec![],
                    silence: None,
                    quiet_exit: false,
                    framed: false,
                    motion_elements: vec![],
                    custom: None,
                    moment: None,
                    shown_as: None,
                }],
            },
            selected_scene_id: Some("sc_01".to_string()),
            instruction: instruction.to_string(),
            identity_locks: IdentityLocks {
                enforce_palette: true,
                require_character_reference: true,
            },
            narration_duration_ms: None,
        }
    }

    #[tokio::test]
    async fn retries_once_with_exact_rust_validation_error_and_succeeds() {
        let mock = MockLlm {
            responses: Mutex::new(vec![
                // Attempt 1: invalid template enum
                json!({
                    "summary_id": "Bad attempt",
                    "json_patches": [
                        { "op": "replace", "path": "/scenes/0/template", "value": "invalid_tpl" }
                    ],
                    "deferred_media_jobs": []
                }),
                // Attempt 2: repaired valid template + word emphasis
                json!({
                    "summary_id": "Mengubah scene 1 ke Split Compare dan highlight kata DOMS.",
                    "json_patches": [
                        { "op": "replace", "path": "/scenes/0/template", "value": "split_compare" },
                        { "op": "replace", "path": "/captions/words/0/emphasis", "value": true }
                    ],
                    "deferred_media_jobs": []
                }),
            ]),
            seen_prompts: Mutex::new(vec![]),
        };

        let req = fixture_request("Ganti scene 1 jadi Split Compare dan highlight kata DOMS");
        let model = ModelUse {
            model: "deepseek/deepseek-v4.1-flash-1214".to_string(),
            effort: None,
        };
        let (resp, llm_meta) = propose_edit_with_retry((&mock, &model), None, &req)
            .await
            .expect("repair retry should succeed");

        assert_eq!(
            resp.proposed_document.scenes[0].template,
            SceneTemplate::SplitCompare
        );
        assert!(resp.proposed_document.captions.words[0].emphasis);
        assert_eq!(resp.estimated_credits, 1);
        assert_eq!(llm_meta.reported_usd_cost, Decimal::new(42, 5));

        let prompts = mock.seen_prompts.lock().unwrap();
        assert_eq!(prompts.len(), 2);
        assert!(prompts[1].contains("failed Rust validation"));
    }
}
