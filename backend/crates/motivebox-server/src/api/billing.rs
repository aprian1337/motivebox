//! Prices, the wallet and the pass, as the workspace sees them.

use axum::Json;
use axum::extract::{Path, Query, State};
use chrono::{DateTime, Utc};
use motivebox_core::chapters::spoken;
use motivebox_core::commerce::{Limits, PassPlan, PassState};
use motivebox_core::credits::BillableOperation;
use motivebox_core::custom_scene::MAX_REQUEST_CHARS;
use motivebox_core::domain::{JobStage, ProviderVoiceRef};
use motivebox_core::error::{ErrorBody, MotiveboxError};
use motivebox_core::publishing::ThumbnailDesign;
use motivebox_core::retake::MAX_TAKE_CHARS;
use motivebox_core::scene_dsl::SceneDocumentV1;
use motivebox_core::shorts;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::FromRow;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use super::db_err;
use super::ideas::ideas_quote;
use super::runs::{RunUntil, missing_stages};
use crate::billing::{Allowance, Charge, Plan, Price, Quote, allowance, voice_tier};
use crate::productions::{
    VideoContext, VideoVersionRow, asset_duration_ms, latest_version, load_context,
};
use crate::providers::KeyProvider;
use crate::tenancy::current_org;
use crate::{ApiError, AppState};

const MAX_VISUAL_PROMPT_CHARS: usize = 2_000;
/// How fast speech runs, about.
const CHARS_PER_SECOND: u32 = 15;
/// What is said in one scene, about.
const USUAL_TAKE_CHARS: u32 = 200;
const HISTORY_PAGE: i64 = 50;

/// Prices one step of an episode. What the price depends on is copied into the job's payload, so
/// a later edit cannot make the job bigger than what was paid for.
pub(super) async fn stage_quote(
    state: &AppState,
    plan: &Plan,
    video_id: Uuid,
    stage: JobStage,
    payload: &mut Value,
) -> Result<Quote, ApiError> {
    let org = current_org()?;
    let video = load_context(&state.pool, org, video_id).await?;
    if !payload.is_object() {
        return Err(MotiveboxError::Validation("payload_json is an object".to_string()).into());
    }
    if matches!(
        stage,
        JobStage::Voice | JobStage::SceneVoice | JobStage::Render
    ) {
        check_limit(state, plan, Resource::File).await?;
    }
    let routing = &state.config.providers.routing;
    let quote = match stage {
        JobStage::Voice => {
            let script = latest_version(&state.pool, org, video_id)
                .await?
                .and_then(|v| v.script_text)
                .filter(|text| !text.trim().is_empty())
                .ok_or_else(|| MotiveboxError::Validation("write a script first".to_string()))?;
            let quote = voice_quote(state, plan, &video, &script);
            payload["script"] = json!(script);
            quote
        }
        JobStage::Render => {
            let version = latest_version(&state.pool, org, video_id).await?;
            // A translation shows its scenes over the original voice until it has its own.
            if version.as_ref().is_none_or(|v| v.voice_asset_id.is_none()) {
                return Err(MotiveboxError::Validation(
                    "record the narration before exporting".to_string(),
                )
                .into());
            }
            let document = match payload.get("scene_document") {
                Some(document) => document.clone(),
                None => version.and_then(|v| v.scene_dsl_json).ok_or_else(|| {
                    MotiveboxError::Validation("plan the scenes before exporting".to_string())
                })?,
            };
            let parsed: SceneDocumentV1 =
                serde_json::from_value(document.clone()).map_err(|err| {
                    MotiveboxError::Validation(format!("the scenes cannot be read: {err}"))
                })?;
            payload["scene_document"] = document;
            if plan.is_trial() {
                check_trial_export(state, org).await?;
                payload["preset"] = json!("720p_watermark");
            } else if plan.pays_with_credits() {
                payload["preset"] = json!("1080p_mp4");
            }
            plan.quote_export(length_ms(&parsed))
        }
        JobStage::Transcribe => {
            let recording = payload["asset_id"]
                .as_str()
                .and_then(|id| Uuid::parse_str(id).ok());
            let duration_ms = uploaded_ms(state, org, video_id, recording).await?;
            let script = latest_version(&state.pool, org, video_id)
                .await?
                .and_then(|v| v.script_text);
            payload["script"] = json!(script);
            listening_quote(state, plan, duration_ms.div_ceil(1000))
        }
        JobStage::SceneVoice => {
            let version = latest_version(&state.pool, org, video_id).await?;
            let document = version
                .as_ref()
                .and_then(|v| v.scene_dsl_json.clone())
                .and_then(|doc| serde_json::from_value::<SceneDocumentV1>(doc).ok());
            let scene = document
                .as_ref()
                .and_then(|doc| {
                    let wanted = payload["scene_id"].as_str();
                    doc.scenes
                        .iter()
                        .find(|s| Some(s.scene_id.as_str()) == wanted)
                })
                .ok_or_else(|| MotiveboxError::Validation("choose a scene".to_string()))?;
            if version.as_ref().is_none_or(|v| v.voice_asset_id.is_none()) {
                return Err(MotiveboxError::Validation("record the narration first".into()).into());
            }
            let recording = payload["asset_id"]
                .as_str()
                .and_then(|id| Uuid::parse_str(id).ok());
            if recording.is_some() {
                let duration_ms = uploaded_ms(state, org, video_id, recording).await?;
                *payload = json!({ "scene_id": scene.scene_id, "asset_id": recording });
                listening_quote(state, plan, duration_ms.div_ceil(1000))
            } else {
                let text = payload["text"].as_str().unwrap_or("");
                let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
                if !(1..=MAX_TAKE_CHARS).contains(&text.chars().count()) {
                    return Err(MotiveboxError::Validation(format!(
                        "write what is said in this scene, in at most {MAX_TAKE_CHARS} characters"
                    ))
                    .into());
                }
                let quote = voice_quote(state, plan, &video, &text);
                *payload = json!({ "scene_id": scene.scene_id, "text": text });
                quote
            }
        }
        JobStage::Research => plan.quote(
            KeyProvider::of_adapter(&routing.research.search_provider),
            BillableOperation::TopicResearch,
        ),
        JobStage::Translate if video.translated_from.is_none() => {
            return Err(MotiveboxError::Validation(
                "this episode is not a translation".to_string(),
            )
            .into());
        }
        JobStage::Translate => plan.quote(
            KeyProvider::of_adapter(&routing.script_and_scene.provider),
            BillableOperation::Translation {
                seconds: episode_seconds(state, org, video_id, &video).await?,
            },
        ),
        JobStage::Script => plan.quote(
            KeyProvider::of_adapter(&routing.script_and_scene.provider),
            BillableOperation::ScriptAndHooks {
                seconds: video.target_duration_sec.unsigned_abs(),
            },
        ),
        JobStage::ScenePlan => plan.quote(
            KeyProvider::of_adapter(&routing.script_and_scene.provider),
            BillableOperation::ScenePlan {
                seconds: episode_seconds(state, org, video_id, &video).await?,
            },
        ),
        JobStage::SceneVisuals | JobStage::SceneRegen => {
            check_visual_prompt(payload)?;
            plan.quote(
                KeyProvider::of_adapter(&routing.motion.provider),
                BillableOperation::SceneImage,
            )
        }
        JobStage::SceneClip => {
            check_limit(state, plan, Resource::File).await?;
            check_visual_prompt(payload)?;
            let scene_id = payload.get("scene_id").and_then(|v| v.as_str());
            let document = latest_version(&state.pool, org, video_id)
                .await?
                .and_then(|v| v.scene_dsl_json)
                .and_then(|doc| serde_json::from_value::<SceneDocumentV1>(doc).ok());
            let scene = document
                .as_ref()
                .and_then(|doc| {
                    doc.scenes
                        .iter()
                        .find(|s| Some(s.scene_id.as_str()) == scene_id)
                })
                .ok_or_else(|| MotiveboxError::Validation("choose a scene".to_string()))?;
            let seconds = routing.video.seconds_for(scene.duration_ms);
            payload["seconds"] = json!(seconds);
            let wide = document
                .as_ref()
                .is_some_and(|doc| doc.canvas.width > doc.canvas.height);
            payload["aspect_ratio"] = json!(if wide { "16:9" } else { "9:16" });
            clip_quote(state, plan, seconds)
        }
        JobStage::CustomScene => {
            let request = payload["request"].as_str().unwrap_or("").trim().to_string();
            if !(1..=MAX_REQUEST_CHARS).contains(&request.chars().count()) {
                return Err(MotiveboxError::Validation(format!(
                    "say what the scene shows, in at most {MAX_REQUEST_CHARS} characters"
                ))
                .into());
            }
            let scene = latest_version(&state.pool, org, video_id)
                .await?
                .and_then(|v| v.scene_dsl_json)
                .and_then(|doc| serde_json::from_value::<SceneDocumentV1>(doc).ok())
                .and_then(|doc| {
                    let wanted = payload["scene_id"].as_str();
                    doc.scenes
                        .into_iter()
                        .find(|s| Some(s.scene_id.as_str()) == wanted)
                })
                .ok_or_else(|| MotiveboxError::Validation("choose a scene".to_string()))?;
            // The drawing that is changed is the one the creator sees now.
            let base = scene
                .custom
                .filter(|_| payload["change"].as_bool() == Some(true));
            // A change keeps the drawing where it is.
            let over = base
                .as_ref()
                .map_or(payload["over"].as_bool() == Some(true), |custom| {
                    custom.over
                })
                && scene.background_clip.is_some();
            *payload = json!({
                "scene_id": scene.scene_id, "request": request, "base": base, "over": over,
            });
            custom_scene_quote(state, plan)
        }
        JobStage::SceneFootage | JobStage::Footage => {
            check_limit(state, plan, Resource::File).await?;
            let seconds = episode_seconds(state, org, video_id, &video).await?;
            let mut quote = footage_quote(state, plan, seconds);
            // The libraries are free. Only the choosing costs something.
            if stage == JobStage::SceneFootage {
                quote.charge = Charge::Free;
            }
            quote
        }
        JobStage::PublishKit => {
            if latest_version(&state.pool, org, video_id)
                .await?
                .and_then(|v| v.script_text)
                .is_none_or(|text| text.trim().is_empty())
            {
                return Err(MotiveboxError::Validation("write a script first".to_string()).into());
            }
            publish_kit_quote(state, plan)
        }
        JobStage::ShortMoments => {
            let doc = stored_scenes(state, org, video_id).await?;
            if length_ms(&doc) < shorts::MIN_SOURCE_MS {
                return Err(MotiveboxError::Validation(
                    "this episode is short already, Shorts are made from longer ones".to_string(),
                )
                .into());
            }
            short_moments_quote(state, plan)
        }
        // Drawn from what is there already.
        JobStage::Thumbnail => {
            check_limit(state, plan, Resource::File).await?;
            let doc = stored_scenes(state, org, video_id).await?;
            let design: ThumbnailDesign = serde_json::from_value(payload["design"].clone())
                .map_err(|_| MotiveboxError::Validation("design the thumbnail".to_string()))?;
            if let Some(problem) = design.problem(&doc) {
                return Err(MotiveboxError::Validation(problem.to_string()).into());
            }
            *payload = json!({ "design": design });
            plan.free()
        }
        JobStage::Short => {
            return Err(MotiveboxError::Validation(
                "make the Short from the episode it is a part of".to_string(),
            )
            .into());
        }
        JobStage::OwnClip => {
            return Err(MotiveboxError::Validation(
                "upload the clip to the media of the episode".to_string(),
            )
            .into());
        }
        JobStage::CharacterSheet => character_quote(state, plan),
        JobStage::TopicIdeas => {
            return Err(MotiveboxError::Validation(
                "topics are found for a project, not for an episode".to_string(),
            )
            .into());
        }
        JobStage::YoutubeUpload => {
            return Err(MotiveboxError::Validation(
                "use the YouTube upload of the episode".to_string(),
            )
            .into());
        }
    };
    Ok(quote)
}

fn check_visual_prompt(payload: &Value) -> Result<(), MotiveboxError> {
    let prompt = payload.get("prompt").and_then(|v| v.as_str()).unwrap_or("");
    if prompt.chars().count() > MAX_VISUAL_PROMPT_CHARS {
        return Err(MotiveboxError::Validation(format!(
            "keep the visual direction under {MAX_VISUAL_PROMPT_CHARS} characters"
        )));
    }
    if prompt.trim().is_empty() {
        return Err(MotiveboxError::Validation(
            "describe what the scene shows".to_string(),
        ));
    }
    Ok(())
}

async fn stored_scenes(
    state: &AppState,
    org: Uuid,
    video_id: Uuid,
) -> Result<SceneDocumentV1, ApiError> {
    Ok(latest_version(&state.pool, org, video_id)
        .await?
        .and_then(|v| v.scene_dsl_json)
        .and_then(|doc| serde_json::from_value(doc).ok())
        .ok_or_else(|| MotiveboxError::Validation("plan the scenes first".to_string()))?)
}

fn publish_kit_quote(state: &AppState, plan: &Plan) -> Quote {
    plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.script_and_scene.provider),
        BillableOperation::PublishKit,
    )
}

fn short_moments_quote(state: &AppState, plan: &Plan) -> Quote {
    plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.script_and_scene.provider),
        BillableOperation::ShortMoments,
    )
}

fn custom_scene_quote(state: &AppState, plan: &Plan) -> Quote {
    plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.script_and_scene.provider),
        BillableOperation::CustomScene,
    )
}

fn clip_quote(state: &AppState, plan: &Plan, seconds: u32) -> Quote {
    plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.video.provider),
        BillableOperation::SceneClip { seconds },
    )
}

/// How long an episode is, as well as it is known now: its recording, or else its script read aloud,
/// or else what was asked for.
async fn episode_seconds(
    state: &AppState,
    org: Uuid,
    video_id: Uuid,
    video: &VideoContext,
) -> Result<u32, ApiError> {
    // A translation follows the scenes of its original until it has a voice of its own.
    let own = latest_version(&state.pool, org, video_id).await?;
    let version = match (own, video.translated_from) {
        (Some(version), _) if version.voice_asset_id.is_some() => Some(version),
        (_, Some(source)) => latest_version(&state.pool, org, source).await?,
        (own, None) => own,
    };
    let Some(version) = version else {
        return Ok(video.target_duration_sec.unsigned_abs());
    };
    if let Some(voice) = version.voice_asset_id
        && let Some(ms) = asset_duration_ms(&state.pool, org, voice).await?
    {
        return Ok(ms.div_ceil(1000));
    }
    Ok(match version.script_text.map(|text| spoken(&text)) {
        Some(text) if !text.trim().is_empty() => text.chars().count() as u32 / CHARS_PER_SECOND,
        _ => video.target_duration_sec.unsigned_abs(),
    })
}

fn footage_quote(state: &AppState, plan: &Plan, seconds: u32) -> Quote {
    plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.co_editor.provider),
        BillableOperation::FootageMatch { seconds },
    )
}

pub(super) fn character_quote(state: &AppState, plan: &Plan) -> Quote {
    plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.image.provider),
        BillableOperation::CharacterTurnaroundSheet,
    )
}

/// The length of a recording that was uploaded for this episode, measured then.
async fn uploaded_ms(
    state: &AppState,
    org: Uuid,
    video_id: Uuid,
    recording: Option<Uuid>,
) -> Result<u32, ApiError> {
    let ms: i64 = sqlx::query_scalar(
        r#"
        SELECT (metadata_json->>'duration_ms')::BIGINT FROM assets
        WHERE id = $1 AND organization_id = $2 AND metadata_json->>'video_id' = $3
          AND metadata_json->>'provider' = 'upload'
        "#,
    )
    .bind(recording)
    .bind(org)
    .bind(video_id.to_string())
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .ok_or_else(|| MotiveboxError::Validation("upload a recording".to_string()))?;
    Ok(ms as u32)
}

fn voice_quote(state: &AppState, plan: &Plan, video: &VideoContext, script: &str) -> Quote {
    let voice = video.voice(&state.config.providers.routing.voice);
    plan.quote(
        KeyProvider::of_adapter(&voice.provider),
        voice_operation(&voice, spoken(script).chars().count() as u32),
    )
}

fn voice_operation(voice: &ProviderVoiceRef, char_count: u32) -> BillableOperation {
    BillableOperation::VoiceTts {
        tier: voice_tier(&voice.model_id),
        char_count,
    }
}

/// What these steps take from the wallet together. An estimate while there is no script or no scenes.
pub(super) async fn run_credits(
    state: &AppState,
    video_id: Uuid,
    stages: &[JobStage],
) -> Result<i64, ApiError> {
    let org = current_org()?;
    let plan = Plan::load(&state.config, &state.pool, org).await?;
    let video = load_context(&state.pool, org, video_id).await?;
    let script = latest_version(&state.pool, org, video_id)
        .await?
        .and_then(|version| version.script_text)
        .filter(|text| !text.trim().is_empty());
    let left = allowance(&state.pool, org).await?;
    let routing = &state.config.providers.routing;
    let voice = video.voice(&routing.voice);
    let seconds = video.target_duration_sec.unsigned_abs();
    let spoken_chars = match script {
        Some(text) => spoken(&text).chars().count() as u32,
        None => seconds * CHARS_PER_SECOND,
    };
    let length = episode_seconds(state, org, video_id, &video).await?;
    let writer = &routing.script_and_scene.provider;
    let of = |provider: &str, operation| plan.quote(KeyProvider::of_adapter(provider), operation);
    Ok(stages
        .iter()
        .map(|stage| match stage {
            JobStage::Research => of(
                &routing.research.search_provider,
                BillableOperation::TopicResearch,
            ),
            JobStage::Voice => of(&voice.provider, voice_operation(&voice, spoken_chars)),
            JobStage::ScenePlan => of(writer, BillableOperation::ScenePlan { seconds: length }),
            JobStage::Translate => of(writer, BillableOperation::Translation { seconds: length }),
            JobStage::Render => plan.quote_export(seconds * 1000),
            _ => of(writer, BillableOperation::ScriptAndHooks { seconds }),
        })
        .map(|quote| Price::of(quote.charge, left.as_ref()).credits)
        .sum())
}

fn listening_quote(state: &AppState, plan: &Plan, duration_sec: u32) -> Quote {
    let provider = state
        .config
        .providers
        .routing
        .voice
        .align_provider
        .as_deref();
    plan.quote(
        KeyProvider::of_adapter(provider.unwrap_or_default()),
        BillableOperation::SttAlignment { duration_sec },
    )
}

fn length_ms(document: &SceneDocumentV1) -> u32 {
    document
        .scenes
        .iter()
        .fold(0, |sum, scene| scene.duration_ms.saturating_add(sum))
}

async fn check_trial_export(state: &AppState, org: Uuid) -> Result<(), ApiError> {
    let used: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS (
            SELECT 1 FROM jobs WHERE organization_id = $1 AND stage = 'render'
              AND status IN ('queued', 'running', 'succeeded')
        )
        "#,
    )
    .bind(org)
    .fetch_one(&state.pool)
    .await
    .map_err(db_err)?;
    if used {
        return Err(MotiveboxError::PaymentRequired(
            "the trial includes one export, buy credits to export again in 1080p".to_string(),
        )
        .into());
    }
    Ok(())
}

/// What a clip of one length costs.
#[derive(Debug, Serialize, ToSchema)]
pub struct ClipPrice {
    pub seconds: u32,
    pub price: Price,
}

/// What each step of an episode costs this workspace now. All zero when it pays nothing.
#[derive(Debug, Serialize, ToSchema)]
pub struct VideoPrices {
    pub research: Price,
    pub script: Price,
    /// Unknown until there is a script.
    pub voice: Option<Price>,
    /// Every started minute of a recording of one's own.
    pub recording_minute: Price,
    pub scene_plan: Price,
    pub translate: Price,
    /// One scene.
    pub scene_visual: Price,
    /// One per length, shortest first. A scene gets the shortest that covers it, or else the longest.
    pub scene_clips: Vec<ClipPrice>,
    /// One scene drawn from scratch, or one change to such a drawing.
    pub custom_scene: Price,
    /// Camera footage for a whole episode. Picking a clip by hand is free.
    pub footage: Price,
    /// Titles, a description, tags and lines for a thumbnail.
    pub publish_kit: Price,
    /// Finding the parts of a long episode that work as Shorts. Making them is free.
    pub short_moments: Price,
    pub ai_edit: Price,
    /// Unknown until the scenes are planned.
    pub export: Option<Price>,
    /// The words of one scene said again, for a text of the usual length.
    pub scene_voice: Price,
    /// Everything up to planned scenes in one go. An estimate while there is no script.
    pub whole_episode: Price,
    /// The trial exports once, in 720p with a watermark.
    pub trial_export: bool,
}

/// What each step of this episode costs in credits.
#[utoipa::path(
    get,
    path = "/api/v1/videos/{video_id}/prices",
    params(("video_id" = Uuid, Path, description = "Video UUID")),
    responses((status = 200, body = VideoPrices), (status = 404, body = ErrorBody))
)]
pub(super) async fn get_video_prices(
    State(state): State<AppState>,
    Path(video_id): Path<Uuid>,
) -> Result<Json<VideoPrices>, ApiError> {
    let org = current_org()?;
    let plan = Plan::load(&state.config, &state.pool, org).await?;
    let video = load_context(&state.pool, org, video_id).await?;
    let version = latest_version(&state.pool, org, video_id).await?;
    let (script, document) = match version {
        Some(VideoVersionRow {
            script_text,
            scene_dsl_json,
            ..
        }) => (script_text, scene_dsl_json),
        None => (None, None),
    };
    let routing = &state.config.providers.routing;
    let voice = video.voice(&routing.voice);
    let missing = missing_stages(&state, video_id, RunUntil::Scenes).await?;
    let whole_episode = run_credits(&state, video_id, &missing).await?;
    let left = allowance(&state.pool, org).await?;
    let length = episode_seconds(&state, org, video_id, &video).await?;
    let price = |quote: Quote| Price::of(quote.charge, left.as_ref());
    let llm =
        |provider: &str, operation| price(plan.quote(KeyProvider::of_adapter(provider), operation));
    Ok(Json(VideoPrices {
        research: llm(
            &routing.research.search_provider,
            BillableOperation::TopicResearch,
        ),
        script: llm(
            &routing.script_and_scene.provider,
            BillableOperation::ScriptAndHooks {
                seconds: video.target_duration_sec.unsigned_abs(),
            },
        ),
        voice: script
            .filter(|text| !text.trim().is_empty())
            .map(|text| price(voice_quote(&state, &plan, &video, &text))),
        scene_voice: price(plan.quote(
            KeyProvider::of_adapter(&voice.provider),
            voice_operation(&voice, USUAL_TAKE_CHARS),
        )),
        recording_minute: price(listening_quote(&state, &plan, 60)),
        scene_plan: llm(
            &routing.script_and_scene.provider,
            BillableOperation::ScenePlan { seconds: length },
        ),
        translate: llm(
            &routing.script_and_scene.provider,
            BillableOperation::Translation { seconds: length },
        ),
        scene_visual: llm(&routing.motion.provider, BillableOperation::SceneImage),
        scene_clips: routing
            .video
            .seconds
            .iter()
            .map(|&seconds| ClipPrice {
                seconds,
                price: price(clip_quote(&state, &plan, seconds)),
            })
            .collect(),
        custom_scene: price(custom_scene_quote(&state, &plan)),
        footage: price(footage_quote(&state, &plan, length)),
        publish_kit: price(publish_kit_quote(&state, &plan)),
        short_moments: price(short_moments_quote(&state, &plan)),
        ai_edit: llm(
            &routing.co_editor.provider,
            BillableOperation::AiCoEditorPatch,
        ),
        export: document
            .and_then(|doc| serde_json::from_value::<SceneDocumentV1>(doc).ok())
            .map(|doc| price(plan.quote_export(length_ms(&doc)))),
        whole_episode: Price {
            credits: whole_episode,
            ..Price::of(Charge::Free, None)
        },
        trial_export: plan.is_trial(),
    }))
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Wallet {
    pub balance: i64,
    /// Held by jobs that are still running.
    pub reserved: i64,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PassResponse {
    pub plan: PassPlan,
    pub name: String,
    pub state: PassState,
    pub started_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
    /// Whether the workspace's own provider keys are in use. They pause during the grace period.
    pub own_keys_active: bool,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ResourceUsage {
    pub projects: i64,
    pub characters: i64,
    pub storage_bytes: i64,
    pub seats: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct BillingResponse {
    /// False for local mode and for invited workspaces, which pay nothing.
    pub pays_with_credits: bool,
    /// True until the first purchase.
    pub trial: bool,
    pub wallet: Wallet,
    pub pass: Option<PassResponse>,
    pub allowance: Option<Allowance>,
    /// Absent in local mode.
    pub limits: Option<Limits>,
    pub usage: ResourceUsage,
    pub character_price: Price,
    pub ai_edit_price: Price,
    pub topic_ideas_price: Price,
}

/// The plan of the workspace, its credits and what it uses.
#[utoipa::path(
    get,
    path = "/api/v1/billing",
    responses((status = 200, body = BillingResponse))
)]
pub(super) async fn get_billing(
    State(state): State<AppState>,
) -> Result<Json<BillingResponse>, ApiError> {
    let org = current_org()?;
    let plan = Plan::load(&state.config, &state.pool, org).await?;
    let wallet = sqlx::query_as(
        "SELECT balance, reserved, expires_at FROM credit_wallets WHERE organization_id = $1",
    )
    .bind(org)
    .fetch_optional(&state.pool)
    .await
    .map_err(db_err)?
    .unwrap_or(Wallet {
        balance: 0,
        reserved: 0,
        expires_at: None,
    });
    let usage = resource_usage(&state, org).await?;
    let left = allowance(&state.pool, org).await?;
    let now = Utc::now();
    let ai_edit = plan.quote(
        KeyProvider::of_adapter(&state.config.providers.routing.co_editor.provider),
        BillableOperation::AiCoEditorPatch,
    );
    Ok(Json(BillingResponse {
        pays_with_credits: plan.pays_with_credits(),
        trial: plan.is_trial(),
        wallet,
        pass: plan.pass().map(|pass| PassResponse {
            plan: pass.plan,
            name: pass.plan.name().to_string(),
            state: pass.state(now),
            started_at: pass.started_at,
            ends_at: pass.ends_at,
            own_keys_active: pass.allows_own_keys(now),
        }),
        allowance: left,
        limits: plan.limits(),
        usage,
        character_price: Price::of(character_quote(&state, &plan).charge, left.as_ref()),
        ai_edit_price: Price::of(ai_edit.charge, left.as_ref()),
        topic_ideas_price: Price::of(ideas_quote(&state, &plan).charge, left.as_ref()),
    }))
}

pub(super) async fn resource_usage(state: &AppState, org: Uuid) -> Result<ResourceUsage, ApiError> {
    // Seats are counted from the members table, which tenants cannot read.
    crate::tenancy::as_system(
        sqlx::query_as(
            r#"
            SELECT
                (SELECT COUNT(*) FROM projects
                    WHERE organization_id = $1 AND archived_at IS NULL) AS projects,
                (SELECT COUNT(*) FROM characters WHERE organization_id = $1) AS characters,
                (SELECT COALESCE(SUM(bytes), 0)::BIGINT FROM assets
                    WHERE organization_id = $1 AND NOT bundled) AS storage_bytes,
                (SELECT COUNT(*) FROM organization_members WHERE organization_id = $1) AS seats
            "#,
        )
        .bind(org)
        .fetch_one(&state.pool),
    )
    .await
    .map_err(db_err)
}

pub(super) enum Resource {
    Project,
    Character,
    /// Anything that stores a new file.
    File,
}

/// Refuses what goes over the limits of the plan.
pub(super) async fn check_limit(
    state: &AppState,
    plan: &Plan,
    resource: Resource,
) -> Result<(), ApiError> {
    let Some(limits) = plan.limits() else {
        return Ok(());
    };
    let usage = resource_usage(state, current_org()?).await?;
    let problem = match resource {
        Resource::Project if limits.projects.is_some_and(|max| usage.projects >= max) => {
            "your plan has no room for another active project, archive one or get a bigger pass"
        }
        Resource::Character if usage.characters >= limits.characters => {
            "your plan has no room for another character, remove one or get a bigger pass"
        }
        Resource::File
            if usage.storage_bytes >= limits.storage_bytes && !plan.in_cleanup_window() =>
        {
            "your storage is full, delete episodes you no longer need or get a bigger pass"
        }
        _ => return Ok(()),
    };
    Err(MotiveboxError::PlanLimit(problem.to_string()).into())
}

#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct HistoryQuery {
    /// Continue after the last entry of the previous page.
    pub before: Option<i64>,
}

#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct CreditEntry {
    pub id: i64,
    pub kind: String,
    /// The operation, pack or reason.
    pub item: String,
    pub credits: i64,
    pub balance_after: i64,
    pub video_id: Option<Uuid>,
    pub video_title: Option<String>,
    pub note: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// What came in and went out, newest first.
#[utoipa::path(
    get,
    path = "/api/v1/billing/history",
    params(HistoryQuery),
    responses((status = 200, body = [CreditEntry]))
)]
pub(super) async fn list_credit_history(
    State(state): State<AppState>,
    Query(query): Query<HistoryQuery>,
) -> Result<Json<Vec<CreditEntry>>, ApiError> {
    // A capture only confirms credits that already left the balance.
    let rows = sqlx::query_as(
        r#"
        SELECT e.id, e.kind, e.item, e.balance_change AS credits, e.balance_after, e.video_id,
               v.title AS video_title, e.note, e.created_at
        FROM credit_ledger_entries e
        LEFT JOIN videos v ON v.id = e.video_id
        WHERE e.organization_id = $1 AND e.kind <> 'capture' AND e.id < $2
        ORDER BY e.id DESC
        LIMIT $3
        "#,
    )
    .bind(current_org()?)
    .bind(query.before.unwrap_or(i64::MAX))
    .bind(HISTORY_PAGE)
    .fetch_all(&state.pool)
    .await
    .map_err(db_err)?;
    Ok(Json(rows))
}
