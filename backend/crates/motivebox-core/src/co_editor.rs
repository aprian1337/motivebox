use std::collections::HashSet;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;
use utoipa::ToSchema;

use crate::credits::{BillableOperation, estimate_operation_credits};
use crate::scene_dsl::{SceneDocumentV1, SceneValidationContext, SceneValidationError};
use crate::scene_planner::Music;

/// Immutable document paths the AI Co-Editor is strictly prohibited from mutating.
const FORBIDDEN_PATCH_PREFIXES: &[&str] = &[
    "/schema_version",
    "/video_id",
    "/identity_version_id",
    "/audio/narration_asset_id",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum JsonPatchOperationKind {
    Replace,
    Add,
    Remove,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct JsonPatchOp {
    pub op: JsonPatchOperationKind,
    /// RFC 6901 JSON Pointer targeting a field inside SceneDocumentV1 (e.g. `/scenes/1/template`).
    pub path: String,
    /// Replacement or added JSON value (omitted/null for `remove`).
    #[serde(default)]
    pub value: Option<Value>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum DeferredMediaKind {
    /// Draws the illustration behind a layout again.
    SceneRegen,
    /// Makes a scene as `proposed_prompt` says, or changes the one that is made already.
    SceneEdit,
    /// Records one scene again, with `proposed_prompt` as its words.
    VoiceRegen,
}

/// Optional higher-cost media regeneration proposed by the AI Co-Editor.
/// Never auto-executed; requires explicit checkbox opt-in by the user in Studio.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct DeferredMediaAction {
    pub kind: DeferredMediaKind,
    pub scene_id: Option<String>,
    pub proposed_prompt: String,
    pub estimated_credits: i64,
}

/// Structured output returned by the fast-tier AI Co-Editor LLM.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CoEditorProposalV1 {
    /// Short human-readable summary of proposed changes (Bahasa Indonesia or matching user prompt).
    pub summary_id: String,
    /// Ordered RFC 6902 patch operations applied deterministically to SceneDocumentV1.
    pub json_patches: Vec<JsonPatchOp>,
    /// Optional media regenerations requiring separate user opt-in and credits.
    #[serde(default)]
    pub deferred_media_jobs: Vec<DeferredMediaAction>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
pub struct IdentityLocks {
    #[serde(default)]
    pub enforce_palette: bool,
    #[serde(default)]
    pub require_character_reference: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct CoEditorProposeRequest {
    pub current_document: SceneDocumentV1,
    pub selected_scene_id: Option<String>,
    pub instruction: String,
    #[serde(default)]
    pub identity_locks: IdentityLocks,
    /// Optional narration duration for strict ±250ms sync validation; defaults to current scene sum.
    pub narration_duration_ms: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct CoEditorProposeResponse {
    pub summary_id: String,
    pub proposed_document: SceneDocumentV1,
    pub applied_patches: Vec<JsonPatchOp>,
    pub deferred_media_jobs: Vec<DeferredMediaAction>,
    pub identity_warnings: Vec<String>,
    pub estimated_credits: i64,
}

#[derive(Debug, Error)]
pub enum CoEditorError {
    #[error("forbidden patch path '{0}': immutable document identifiers cannot be modified")]
    ForbiddenPath(String),

    #[error("invalid JSON pointer '{0}': {1}")]
    InvalidPointer(String, String),

    #[error("patch operation '{op}' at '{path}' failed: {reason}")]
    PatchApplyFailed {
        op: &'static str,
        path: String,
        reason: String,
    },

    #[error("patched document failed SceneDocumentV1 deserialization: {0}")]
    InvalidPatchedSchema(String),

    #[error("patched document failed SceneDocumentV1 validation: {0}")]
    ValidationFailed(String),
}

impl CoEditorProposalV1 {
    pub fn json_schema() -> schemars::schema::RootSchema {
        schemars::schema_for!(CoEditorProposalV1)
    }

    /// Strict LLM JSON Schema for fast structured-output models (Haiku / Flash).
    pub fn llm_strict_json_schema() -> Value {
        let mut val = serde_json::to_value(Self::json_schema())
            .expect("CoEditorProposalV1 schema is always serializable");
        strip_unsupported_formats(&mut val);
        val
    }
}

fn strip_unsupported_formats(node: &mut Value) {
    if let Some(obj) = node.as_object_mut() {
        obj.remove("format");
        for v in obj.values_mut() {
            strip_unsupported_formats(v);
        }
    } else if let Some(arr) = node.as_array_mut() {
        for item in arr.iter_mut() {
            strip_unsupported_formats(item);
        }
    }
}

/// Deterministically applies RFC 6902 patches to a cloned `SceneDocumentV1`, normalizes
/// contiguous scene start timestamps, validates invariants, and flags any Project Identity drift.
pub fn apply_and_validate_proposal(
    current_doc: &SceneDocumentV1,
    proposal: &CoEditorProposalV1,
    identity_locks: &IdentityLocks,
    narration_duration_ms: Option<u32>,
) -> Result<CoEditorProposeResponse, CoEditorError> {
    let mut doc_val = serde_json::to_value(current_doc)
        .map_err(|e| CoEditorError::InvalidPatchedSchema(e.to_string()))?;

    for patch in &proposal.json_patches {
        ensure_allowed_path(&patch.path)?;
        apply_single_patch(&mut doc_val, patch)?;
    }

    let mut next_doc: SceneDocumentV1 = serde_json::from_value(doc_val)
        .map_err(|e| CoEditorError::InvalidPatchedSchema(e.to_string()))?;

    next_doc.normalize_contiguous_starts();

    // Validate structural invariants + audio sync (keeping all existing document assets owned).
    let owned_asset_ids: HashSet<_> = current_doc
        .referenced_assets()
        .into_iter()
        .map(|(_, id)| id)
        .chain(Music::ALL.map(Music::asset_id))
        .collect();

    // Only validate audio drift strictly when caller explicitly passed narration_duration_ms
    // AND the patches did not add/remove scenes or alter durations intentionally.
    let total_next_ms: u32 = next_doc
        .scenes
        .iter()
        .map(|s| s.duration_ms)
        .fold(0u32, u32::saturating_add);
    let target_narration_ms = narration_duration_ms.unwrap_or(total_next_ms);

    let ctx = SceneValidationContext {
        narration_duration_ms: target_narration_ms,
        owned_asset_ids,
    };

    if let Err(errs) = next_doc.validate(&ctx) {
        let non_drift_errs: Vec<SceneValidationError> = errs
            .into_iter()
            .filter(|e| {
                // If patches changed scene count/duration and caller provided reference audio,
                // keep drift non-fatal only if caller omitted narration_duration_ms.
                narration_duration_ms.is_some()
                    || !matches!(e, SceneValidationError::AudioDurationDrift { .. })
            })
            .collect();
        if !non_drift_errs.is_empty() {
            let joined = non_drift_errs
                .iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join("; ");
            return Err(CoEditorError::ValidationFailed(joined));
        }
    }

    let mut identity_warnings = Vec::new();
    if identity_locks.enforce_palette && next_doc.style_tokens != current_doc.style_tokens {
        identity_warnings.push(
            "Style tokens diverge from the locked Project Identity palette (applies to this video only unless promoted)."
                .to_string(),
        );
    }

    let normalized_deferred: Vec<DeferredMediaAction> = proposal
        .deferred_media_jobs
        .iter()
        .map(|job| {
            let credits = match job.kind {
                DeferredMediaKind::SceneRegen => {
                    estimate_operation_credits(BillableOperation::SceneImage)
                }
                DeferredMediaKind::SceneEdit => {
                    estimate_operation_credits(BillableOperation::CustomScene)
                }
                DeferredMediaKind::VoiceRegen => {
                    estimate_operation_credits(BillableOperation::VoiceTts {
                        tier: crate::credits::VoiceQualityTier::Fast,
                        char_count: 500,
                    })
                }
            };
            DeferredMediaAction {
                kind: job.kind,
                scene_id: job.scene_id.clone(),
                proposed_prompt: job.proposed_prompt.clone(),
                estimated_credits: credits,
            }
        })
        .collect();

    Ok(CoEditorProposeResponse {
        summary_id: proposal.summary_id.clone(),
        proposed_document: next_doc,
        applied_patches: proposal.json_patches.clone(),
        deferred_media_jobs: normalized_deferred,
        identity_warnings,
        estimated_credits: estimate_operation_credits(BillableOperation::AiCoEditorPatch),
    })
}

fn ensure_allowed_path(path: &str) -> Result<(), CoEditorError> {
    if !path.starts_with('/') || path.len() < 2 {
        return Err(CoEditorError::InvalidPointer(
            path.to_string(),
            "pointer must start with '/' and reference a nested field".to_string(),
        ));
    }
    for forbidden in FORBIDDEN_PATCH_PREFIXES {
        if path == *forbidden || path.starts_with(&format!("{forbidden}/")) {
            return Err(CoEditorError::ForbiddenPath(path.to_string()));
        }
    }
    Ok(())
}

fn decode_pointer_segment(seg: &str) -> String {
    seg.replace("~1", "/").replace("~0", "~")
}

fn split_parent_and_leaf(path: &str) -> Result<(Vec<String>, String), CoEditorError> {
    let mut parts: Vec<String> = path
        .split('/')
        .skip(1)
        .map(decode_pointer_segment)
        .collect();
    let leaf = parts.pop().ok_or_else(|| {
        CoEditorError::InvalidPointer(path.to_string(), "empty pointer path".to_string())
    })?;
    Ok((parts, leaf))
}

fn navigate_mut<'a>(
    root: &'a mut Value,
    segments: &[String],
    full_path: &str,
) -> Result<&'a mut Value, CoEditorError> {
    let mut cursor = root;
    for seg in segments {
        cursor = match cursor {
            Value::Object(map) => map.get_mut(seg).ok_or_else(|| {
                CoEditorError::InvalidPointer(
                    full_path.to_string(),
                    format!("object key '{seg}' not found"),
                )
            })?,
            Value::Array(arr) => {
                let idx: usize = seg.parse().map_err(|_| {
                    CoEditorError::InvalidPointer(
                        full_path.to_string(),
                        format!("array index '{seg}' is not a valid usize"),
                    )
                })?;
                let len = arr.len();
                arr.get_mut(idx).ok_or_else(|| {
                    CoEditorError::InvalidPointer(
                        full_path.to_string(),
                        format!("array index {idx} out of bounds (len={len})"),
                    )
                })?
            }
            _ => {
                return Err(CoEditorError::InvalidPointer(
                    full_path.to_string(),
                    format!("cannot traverse scalar at segment '{seg}'"),
                ));
            }
        };
    }
    Ok(cursor)
}

fn apply_single_patch(root: &mut Value, patch: &JsonPatchOp) -> Result<(), CoEditorError> {
    let (parent_segs, leaf) = split_parent_and_leaf(&patch.path)?;
    let parent = navigate_mut(root, &parent_segs, &patch.path)?;

    match patch.op {
        JsonPatchOperationKind::Replace => {
            let val = patch
                .value
                .clone()
                .ok_or_else(|| CoEditorError::PatchApplyFailed {
                    op: "replace",
                    path: patch.path.clone(),
                    reason: "replace operation requires a value".to_string(),
                })?;
            match parent {
                Value::Object(map) => {
                    if !map.contains_key(&leaf) {
                        return Err(CoEditorError::PatchApplyFailed {
                            op: "replace",
                            path: patch.path.clone(),
                            reason: format!("key '{leaf}' does not exist"),
                        });
                    }
                    map.insert(leaf, val);
                }
                Value::Array(arr) => {
                    let idx: usize = leaf.parse().map_err(|_| CoEditorError::PatchApplyFailed {
                        op: "replace",
                        path: patch.path.clone(),
                        reason: format!("invalid array index '{leaf}'"),
                    })?;
                    if idx >= arr.len() {
                        return Err(CoEditorError::PatchApplyFailed {
                            op: "replace",
                            path: patch.path.clone(),
                            reason: format!("index {idx} out of bounds"),
                        });
                    }
                    arr[idx] = val;
                }
                _ => {
                    return Err(CoEditorError::PatchApplyFailed {
                        op: "replace",
                        path: patch.path.clone(),
                        reason: "parent is neither object nor array".to_string(),
                    });
                }
            }
        }
        JsonPatchOperationKind::Add => {
            let val = patch
                .value
                .clone()
                .ok_or_else(|| CoEditorError::PatchApplyFailed {
                    op: "add",
                    path: patch.path.clone(),
                    reason: "add operation requires a value".to_string(),
                })?;
            match parent {
                Value::Object(map) => {
                    map.insert(leaf, val);
                }
                Value::Array(arr) => {
                    if leaf == "-" {
                        arr.push(val);
                    } else {
                        let idx: usize =
                            leaf.parse().map_err(|_| CoEditorError::PatchApplyFailed {
                                op: "add",
                                path: patch.path.clone(),
                                reason: format!("invalid array index '{leaf}'"),
                            })?;
                        if idx > arr.len() {
                            return Err(CoEditorError::PatchApplyFailed {
                                op: "add",
                                path: patch.path.clone(),
                                reason: format!("index {idx} out of bounds"),
                            });
                        }
                        arr.insert(idx, val);
                    }
                }
                _ => {
                    return Err(CoEditorError::PatchApplyFailed {
                        op: "add",
                        path: patch.path.clone(),
                        reason: "parent is neither object nor array".to_string(),
                    });
                }
            }
        }
        JsonPatchOperationKind::Remove => match parent {
            Value::Object(map) => {
                map.remove(&leaf)
                    .ok_or_else(|| CoEditorError::PatchApplyFailed {
                        op: "remove",
                        path: patch.path.clone(),
                        reason: format!("key '{leaf}' does not exist"),
                    })?;
            }
            Value::Array(arr) => {
                let idx: usize = leaf.parse().map_err(|_| CoEditorError::PatchApplyFailed {
                    op: "remove",
                    path: patch.path.clone(),
                    reason: format!("invalid array index '{leaf}'"),
                })?;
                if idx >= arr.len() {
                    return Err(CoEditorError::PatchApplyFailed {
                        op: "remove",
                        path: patch.path.clone(),
                        reason: format!("index {idx} out of bounds"),
                    });
                }
                arr.remove(idx);
            }
            _ => {
                return Err(CoEditorError::PatchApplyFailed {
                    op: "remove",
                    path: patch.path.clone(),
                    reason: "parent is neither object nor array".to_string(),
                });
            }
        },
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;
    use uuid::Uuid;

    use super::*;
    use crate::domain::WordCue;
    use crate::scene_dsl::{
        AudioSpec, CameraMotion, CanvasSpec, CaptionPosition, CaptionStyle, CaptionTrack,
        SceneOverlay, SceneSpec, SceneTemplate, StyleTokens, TransitionKind, VisualStylePreset,
    };

    fn sample_doc() -> SceneDocumentV1 {
        SceneDocumentV1 {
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
                words: vec![
                    WordCue {
                        word: "Kenapa".to_string(),
                        start_ms: 100,
                        end_ms: 400,
                        emphasis: false,
                        speaker: None,
                    },
                    WordCue {
                        word: "DOMS".to_string(),
                        start_ms: 450,
                        end_ms: 900,
                        emphasis: false,
                        speaker: None,
                    },
                ],
            },
            direction: None,
            logo: None,
            footage_look: None,
            progress_bar: false,
            world: None,
            scenes: vec![
                SceneSpec {
                    scene_id: "sc_01".to_string(),
                    chapter: None,
                    template: SceneTemplate::HookTitleCard,
                    start_ms: 0,
                    duration_ms: 3000,
                    narration_segment: "Hook".to_string(),
                    visual_prompt: "Backdrop".to_string(),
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
                },
                SceneSpec {
                    scene_id: "sc_02".to_string(),
                    chapter: None,
                    template: SceneTemplate::IllustratedPan,
                    start_ms: 3000,
                    duration_ms: 3000,
                    narration_segment: "Body".to_string(),
                    visual_prompt: "Gym".to_string(),
                    background_asset_id: None,
                    background_clip: None,
                    more_shots: vec![],
                    character_layer: None,
                    overlay: Some(SceneOverlay {
                        headline: Some("Asam Laktat vs Micro-Tear".to_string()),
                        stat_value: None,
                        badge: None,
                    }),
                    camera_motion: CameraMotion::Static,
                    transition_out: TransitionKind::Cut,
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
                },
            ],
        }
    }

    #[test]
    fn applies_valid_co_editor_patches_normalizes_starts_and_flags_palette_lock() {
        let doc = sample_doc();
        let proposal = CoEditorProposalV1 {
            summary_id: "Highlight DOMS, ganti sc_02 ke Split Compare, dan tema daylight."
                .to_string(),
            json_patches: vec![
                JsonPatchOp {
                    op: JsonPatchOperationKind::Replace,
                    path: "/style_tokens/surface_color".to_string(),
                    value: Some(json!("#F5F7FA")),
                },
                JsonPatchOp {
                    op: JsonPatchOperationKind::Replace,
                    path: "/scenes/1/template".to_string(),
                    value: Some(json!("split_compare")),
                },
                JsonPatchOp {
                    op: JsonPatchOperationKind::Replace,
                    path: "/scenes/0/duration_ms".to_string(),
                    value: Some(json!(2500)),
                },
                JsonPatchOp {
                    op: JsonPatchOperationKind::Replace,
                    path: "/captions/words/1/emphasis".to_string(),
                    value: Some(json!(true)),
                },
                JsonPatchOp {
                    op: JsonPatchOperationKind::Replace,
                    path: "/scenes/0/hide_captions".to_string(),
                    value: Some(json!(true)),
                },
            ],
            deferred_media_jobs: vec![DeferredMediaAction {
                kind: DeferredMediaKind::SceneRegen,
                scene_id: Some("sc_02".to_string()),
                proposed_prompt: "Bright daylight gym science diagram".to_string(),
                estimated_credits: 99, // Normalized server-side to 8 cr
            }],
        };

        let result = apply_and_validate_proposal(
            &doc,
            &proposal,
            &IdentityLocks {
                enforce_palette: true,
                require_character_reference: true,
            },
            None,
        )
        .expect("proposal should apply cleanly");

        assert_eq!(result.estimated_credits, 1);
        assert_eq!(
            result.proposed_document.scenes[1].template,
            SceneTemplate::SplitCompare
        );
        assert_eq!(result.proposed_document.scenes[1].start_ms, 2500);
        assert!(result.proposed_document.captions.words[1].emphasis);
        assert!(result.proposed_document.scenes[0].hide_captions);
        assert_eq!(result.identity_warnings.len(), 1);
        assert_eq!(result.deferred_media_jobs[0].estimated_credits, 8);
    }

    #[test]
    fn rejects_forbidden_immutable_paths_and_invalid_enums() {
        let doc = sample_doc();
        let forbidden = CoEditorProposalV1 {
            summary_id: "Tamper video id".to_string(),
            json_patches: vec![JsonPatchOp {
                op: JsonPatchOperationKind::Replace,
                path: "/video_id".to_string(),
                value: Some(json!(Uuid::now_v7().to_string())),
            }],
            deferred_media_jobs: vec![],
        };

        let err = apply_and_validate_proposal(&doc, &forbidden, &IdentityLocks::default(), None)
            .unwrap_err();
        assert!(matches!(err, CoEditorError::ForbiddenPath(_)));

        let bad_enum = CoEditorProposalV1 {
            summary_id: "Bad template".to_string(),
            json_patches: vec![JsonPatchOp {
                op: JsonPatchOperationKind::Replace,
                path: "/scenes/0/template".to_string(),
                value: Some(json!("arbitrary_react_code")),
            }],
            deferred_media_jobs: vec![],
        };

        let err2 = apply_and_validate_proposal(&doc, &bad_enum, &IdentityLocks::default(), None)
            .unwrap_err();
        assert!(matches!(err2, CoEditorError::InvalidPatchedSchema(_)));
    }
}
