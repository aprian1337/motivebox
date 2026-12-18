use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;

use motivebox_core::domain::{
    AssetKind, BillingMode, CapabilityKind, JobStage, ProviderVoiceRef, VideoStage,
};
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::providers::{
    SearchRequest, StructuredLlmRequest, StructuredLlmResponse, SttAlignRequest, TtsRequest,
    TtsResponse,
};
use motivebox_core::scene_dsl::{SceneDocumentV1, SceneValidationContext};
use reqwest::Client;
use rust_decimal::Decimal;
use serde_json::json;
use sqlx::PgPool;
use tokio::sync::watch;
use tracing::{error, info, warn};
use uuid::Uuid;

use crate::config::AppConfig;
use crate::jobs::{
    DEFAULT_LEASE_SECONDS, HEARTBEAT_INTERVAL_SECONDS, JobQueue, JobRecord, LeaseStatus,
    REAPER_INTERVAL_SECONDS, RENDER_CALLBACK_LEASE_SECONDS,
};
use crate::providers::ProviderRegistry;
use crate::security::HmacSigner;
use crate::storage::MediaStorage;

#[derive(Clone)]
pub struct WorkerContext {
    pub config: Arc<AppConfig>,
    pub pool: PgPool,
    pub jobs: JobQueue,
    pub storage: MediaStorage,
    pub providers: ProviderRegistry,
    pub renderer_signer: HmacSigner,
    pub http: Client,
}

/// Runs the PostgreSQL durable job worker and expired-lease reaper until shutdown.
pub async fn run_worker_loop(ctx: WorkerContext, mut shutdown: watch::Receiver<bool>) {
    let reaper_ctx = ctx.clone();
    let mut reaper_shutdown = shutdown.clone();
    let reaper_handle = tokio::spawn(async move {
        let mut interval = tokio::time::interval(Duration::from_secs(REAPER_INTERVAL_SECONDS));
        loop {
            tokio::select! {
                _ = interval.tick() => {
                    match reaper_ctx.jobs.reap_expired_leases().await {
                        Ok(count) if count > 0 => warn!(reaped = count, "reaped expired job leases"),
                        Ok(_) => {}
                        Err(err) => error!(error = %err, "failed to reap expired leases"),
                    }
                }
                _ = reaper_shutdown.changed() => {
                    if *reaper_shutdown.borrow() {
                        break;
                    }
                }
            }
        }
    });

    info!("motivebox durable worker started");
    loop {
        if *shutdown.borrow() {
            break;
        }

        match ctx.jobs.claim_next(DEFAULT_LEASE_SECONDS).await {
            Ok(Some(job)) => {
                process_claimed_job(&ctx, job).await;
            }
            Ok(None) => {
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_millis(500)) => {}
                    _ = shutdown.changed() => {}
                }
            }
            Err(err) => {
                error!(error = %err, "failed to poll job queue");
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(2)) => {}
                    _ = shutdown.changed() => {}
                }
            }
        }
    }

    let _ = reaper_handle.await;
    info!("motivebox durable worker stopped");
}

async fn process_claimed_job(ctx: &WorkerContext, job: JobRecord) {
    let job_id = job.id;
    let attempt = job.attempt;
    let hb_jobs = ctx.jobs.clone();
    let (hb_stop_tx, mut hb_stop_rx) = watch::channel(false);
    let (lease_tx, lease_rx) = watch::channel(LeaseStatus::Active);

    let heartbeat = tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(HEARTBEAT_INTERVAL_SECONDS));
        tick.tick().await;
        loop {
            tokio::select! {
                _ = tick.tick() => {
                    match hb_jobs.extend_lease(job_id, attempt, DEFAULT_LEASE_SECONDS).await {
                        Ok(LeaseStatus::Active) => {}
                        Ok(status) => {
                            let _ = lease_tx.send(status);
                            break;
                        }
                        Err(err) => {
                            warn!(job_id = %job_id, attempt, error = %err, "lease heartbeat failed");
                        }
                    }
                }
                _ = hb_stop_rx.changed() => {
                    if *hb_stop_rx.borrow() {
                        break;
                    }
                }
            }
        }
    });

    let outcome = execute_stage(ctx, &job, lease_rx.clone()).await;

    let _ = hb_stop_tx.send(true);
    let _ = heartbeat.await;

    let final_lease = *lease_rx.borrow();
    match final_lease {
        LeaseStatus::CancelRequested => {
            if let Err(err) = ctx.jobs.mark_canceled(job_id, attempt).await {
                error!(job_id = %job_id, attempt, error = %err, "failed to mark job canceled");
            }
            return;
        }
        LeaseStatus::LostLease => {
            warn!(job_id = %job_id, attempt, "worker lost lease before completion; skipping state update");
            return;
        }
        LeaseStatus::Active => {}
    }

    match outcome {
        Ok(StageOutcome::Completed(result_json)) => {
            if let Err(err) = ctx.jobs.mark_succeeded(job_id, attempt, result_json).await {
                error!(job_id = %job_id, attempt, error = %err, "failed to mark job succeeded");
            }
        }
        Ok(StageOutcome::AwaitingExternalCallback) => {
            // Extend lease to cover the renderer wall-clock window (5 min + 60s buffer) so the reaper won't double-dispatch.
            if let Err(err) = ctx
                .jobs
                .mark_progress(
                    job_id,
                    attempt,
                    50,
                    Some("dispatched_to_renderer"),
                    Some(RENDER_CALLBACK_LEASE_SECONDS),
                )
                .await
            {
                error!(job_id = %job_id, attempt, error = %err, "failed to extend render callback lease");
            }
        }
        Err(err) => {
            let retryable = err.is_retryable();
            warn!(job_id = %job_id, attempt, retryable, error = %err, "job execution failed");
            if let Err(db_err) = ctx
                .jobs
                .mark_failed_or_retry(job_id, attempt, &err.to_string(), retryable)
                .await
            {
                error!(job_id = %job_id, attempt, error = %db_err, "failed to persist job failure state");
            }
        }
    }
}

enum StageOutcome {
    Completed(serde_json::Value),
    AwaitingExternalCallback,
}

async fn execute_stage(
    ctx: &WorkerContext,
    job: &JobRecord,
    lease_status: watch::Receiver<LeaseStatus>,
) -> Result<StageOutcome> {
    let stage: JobStage = serde_json::from_value(json!(job.stage))
        .map_err(|_| MotiveboxError::Validation(format!("unknown job stage '{}'", job.stage)))?;

    if *lease_status.borrow() != LeaseStatus::Active {
        return Err(MotiveboxError::Conflict(
            "job canceled or lease lost".to_string(),
        ));
    }

    ctx.jobs
        .mark_progress(job.id, job.attempt, 10, Some("started"), None)
        .await?;

    match stage {
        JobStage::Research => run_research_stage(ctx, job).await,
        JobStage::Script => run_script_stage(ctx, job).await,
        JobStage::Voice => run_voice_stage(ctx, job).await,
        JobStage::ScenePlan => run_scene_plan_stage(ctx, job).await,
        JobStage::CharacterSheet | JobStage::SceneVisuals | JobStage::SceneRegen => {
            run_image_stage(ctx, job).await
        }
        JobStage::Render => run_render_dispatch_stage(ctx, job).await,
    }
}

async fn complete_llm_with_fallback(
    ctx: &WorkerContext,
    req: StructuredLlmRequest,
) -> Result<StructuredLlmResponse> {
    let routing = &ctx.config.providers.routing.script_and_scene;
    let primary = ctx.providers.text_llm(&routing.provider)?;
    match primary.complete_structured(req.clone()).await {
        Ok(res) => Ok(res),
        Err(err) if err.is_retryable() => {
            if let (Some(fb_provider), Some(fb_model)) = (
                routing.fallback_provider.as_deref(),
                routing.fallback_model.as_deref(),
            ) && let Ok(fallback) = ctx.providers.text_llm(fb_provider)
            {
                warn!(
                    primary_provider = %routing.provider,
                    fallback_provider = %fb_provider,
                    fallback_model = %fb_model,
                    error = %err,
                    "primary LLM failed transiently; trying configured fallback"
                );
                let mut fb_req = req;
                fb_req.model = fb_model.to_string();
                return fallback.complete_structured(fb_req).await;
            }
            Err(err)
        }
        Err(err) => Err(err),
    }
}

async fn synthesize_voice_with_fallback(
    ctx: &WorkerContext,
    req: TtsRequest,
) -> Result<TtsResponse> {
    let voice_cfg = &ctx.config.providers.routing.voice;
    let primary = ctx.providers.voice_tts(&voice_cfg.provider)?;
    match primary.synthesize(req.clone()).await {
        Ok(res) => Ok(res),
        Err(err) if err.is_retryable() => {
            if let (Some(fb_provider), Some(fb_model)) = (
                voice_cfg.fallback_provider.as_deref(),
                voice_cfg.fallback_model.as_deref(),
            ) && let Ok(fallback) = ctx.providers.voice_tts(fb_provider)
            {
                warn!(
                    primary_provider = %voice_cfg.provider,
                    fallback_provider = %fb_provider,
                    fallback_model = %fb_model,
                    error = %err,
                    "primary TTS failed transiently; trying configured fallback"
                );
                let mut fb_req = req;
                fb_req.voice.provider = fb_provider.to_string();
                fb_req.voice.model_id = fb_model.to_string();
                return fallback.synthesize(fb_req).await;
            }
            Err(err)
        }
        Err(err) => Err(err),
    }
}

async fn run_research_stage(ctx: &WorkerContext, job: &JobRecord) -> Result<StageOutcome> {
    let query = job
        .payload_json
        .get("topic_brief")
        .and_then(|v| v.as_str())
        .ok_or_else(|| {
            MotiveboxError::Validation("research job missing topic_brief".to_string())
        })?;
    let language = job
        .payload_json
        .get("language")
        .and_then(|v| v.as_str())
        .unwrap_or("id");

    let provider_id = &ctx.config.providers.routing.research.search_provider;
    let search = ctx.providers.search(provider_id)?;
    let res = search
        .search(SearchRequest {
            query: query.to_string(),
            language: language.to_string(),
            max_results: 5,
        })
        .await?;

    record_cost_event(
        &ctx.pool,
        job,
        CapabilityKind::Research,
        &res.provider,
        &res.model,
        res.sources.len() as i64,
        0,
        res.usd_cost,
    )
    .await;

    let research_payload = json!({
        "provider": res.provider,
        "model": res.model,
        "summary": res.summary,
        "sources": res.sources
    });

    if let Some(video_id) = job.video_id {
        let ver_id = ensure_latest_video_version(&ctx.pool, job.organization_id, video_id).await?;
        sqlx::query("UPDATE video_versions SET research_json = $1 WHERE id = $2")
            .bind(&research_payload)
            .bind(ver_id)
            .execute(&ctx.pool)
            .await
            .map_err(|e| MotiveboxError::Internal(format!("failed to save research_json: {e}")))?;
        update_video_stage(
            &ctx.pool,
            job.organization_id,
            video_id,
            VideoStage::ResearchReady,
        )
        .await?;
    }

    Ok(StageOutcome::Completed(research_payload))
}

async fn run_script_stage(ctx: &WorkerContext, job: &JobRecord) -> Result<StageOutcome> {
    let routing = &ctx.config.providers.routing.script_and_scene;

    let topic_brief = job
        .payload_json
        .get("topic_brief")
        .and_then(|v| v.as_str())
        .unwrap_or("Explain the topic clearly.");
    let identity_summary = job
        .payload_json
        .get("identity_summary")
        .and_then(|v| v.as_str())
        .unwrap_or("Editorial animated storytelling in natural Bahasa Indonesia.");

    let schema = json!({
        "type": "object",
        "properties": {
            "hook_options": { "type": "array", "items": { "type": "string" } },
            "selected_script": { "type": "string" },
            "estimated_duration_sec": { "type": "integer" }
        },
        "required": ["hook_options", "selected_script", "estimated_duration_sec"],
        "additionalProperties": false
    });

    let res = complete_llm_with_fallback(
        ctx,
        StructuredLlmRequest {
            model: routing.model.clone(),
            system_prompt: format!(
                "You are a Motivebox storytelling scriptwriter. Follow this Project Identity:\n{identity_summary}"
            ),
            user_prompt: format!(
                "Produce 3 strong hooks and a tight spoken narration script for:\n{topic_brief}"
            ),
            json_schema_name: "ScriptDraftV1".to_string(),
            json_schema: schema,
            temperature: Some(0.6),
            images: vec![],
        },
    )
    .await?;

    record_cost_event(
        &ctx.pool,
        job,
        CapabilityKind::TextLlm,
        &res.provider,
        &res.model,
        res.input_tokens as i64,
        res.output_tokens as i64,
        res.reported_usd_cost,
    )
    .await;

    if let Some(video_id) = job.video_id {
        let ver_id = ensure_latest_video_version(&ctx.pool, job.organization_id, video_id).await?;
        if let Some(script_text) = res
            .json_output
            .get("selected_script")
            .and_then(|v| v.as_str())
        {
            sqlx::query("UPDATE video_versions SET script_text = $1 WHERE id = $2")
                .bind(script_text)
                .bind(ver_id)
                .execute(&ctx.pool)
                .await
                .map_err(|e| {
                    MotiveboxError::Internal(format!("failed to save script_text: {e}"))
                })?;
        }
        update_video_stage(
            &ctx.pool,
            job.organization_id,
            video_id,
            VideoStage::ScriptReady,
        )
        .await?;
    }

    Ok(StageOutcome::Completed(res.json_output))
}

async fn run_voice_stage(ctx: &WorkerContext, job: &JobRecord) -> Result<StageOutcome> {
    let script_text = job
        .payload_json
        .get("script_text")
        .and_then(|v| v.as_str())
        .ok_or_else(|| MotiveboxError::Validation("voice job missing script_text".to_string()))?;
    let language = job
        .payload_json
        .get("language")
        .and_then(|v| v.as_str())
        .unwrap_or("id");

    let voice_cfg = &ctx.config.providers.routing.voice;
    let voice_ref = ProviderVoiceRef {
        provider: voice_cfg.provider.clone(),
        model_id: voice_cfg.model.clone(),
        voice_id: job
            .payload_json
            .get("voice_id")
            .and_then(|v| v.as_str())
            .unwrap_or(&voice_cfg.voice_id)
            .to_string(),
    };
    let pronunciation_rules: Vec<(String, String)> = job
        .payload_json
        .get("pronunciation_rules")
        .and_then(|v| serde_json::from_value(v.clone()).ok())
        .unwrap_or_default();

    let tts_res = synthesize_voice_with_fallback(
        ctx,
        TtsRequest {
            voice: voice_ref,
            text: script_text.to_string(),
            language: language.to_string(),
            speed: job
                .payload_json
                .get("speed")
                .and_then(|v| v.as_f64())
                .map(|s| s as f32),
            pronunciation_rules,
        },
    )
    .await?;

    record_cost_event(
        &ctx.pool,
        job,
        CapabilityKind::VoiceTts,
        &tts_res.provider,
        &tts_res.model,
        tts_res.char_count as i64,
        0,
        tts_res.usd_cost,
    )
    .await;

    ctx.jobs
        .mark_progress(job.id, job.attempt, 60, Some("aligning_audio"), None)
        .await?;

    let (word_cues, duration_ms) = if let Some(cues) = tts_res.word_timestamps {
        let dur = tts_res
            .duration_ms
            .or_else(|| cues.last().map(|w| w.end_ms))
            .unwrap_or(0);
        (cues, dur)
    } else if let (Some(align_provider), Some(align_model)) = (
        voice_cfg.align_provider.as_deref(),
        voice_cfg.align_model.as_deref(),
    ) {
        let stt = ctx.providers.stt_align(align_provider)?;
        let aligned = stt
            .transcribe_and_align(SttAlignRequest {
                model: align_model.to_string(),
                audio_bytes: tts_res.audio_bytes.clone(),
                mime_type: tts_res.mime_type.clone(),
                language: language.to_string(),
            })
            .await?;

        record_cost_event(
            &ctx.pool,
            job,
            CapabilityKind::SttAlign,
            &aligned.provider,
            &aligned.model,
            i64::from(aligned.duration_ms),
            aligned.word_timestamps.len() as i64,
            aligned.usd_cost,
        )
        .await;

        (aligned.word_timestamps, aligned.duration_ms)
    } else {
        (Vec::new(), tts_res.duration_ms.unwrap_or(0))
    };

    let project_id = lookup_video_project_id(&ctx.pool, job.organization_id, job.video_id).await?;
    let asset_id = Uuid::now_v7();
    let storage_key = format!("{}/narration/{}.mp3", job.organization_id, asset_id);
    let stored = ctx
        .storage
        .put_bytes(&storage_key, tts_res.audio_bytes)
        .await?;

    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        "#,
    )
    .bind(asset_id)
    .bind(job.organization_id)
    .bind(project_id)
    .bind(AssetKind::Narration.as_str())
    .bind(&stored.storage_key)
    .bind(&tts_res.mime_type)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "duration_ms": duration_ms, "provider": tts_res.provider }))
    .execute(&ctx.pool)
    .await
    .map_err(|err| MotiveboxError::Internal(format!("failed to persist voice asset: {err}")))?;

    let cues_json = json!(word_cues);
    if let Some(video_id) = job.video_id {
        let ver_id = ensure_latest_video_version(&ctx.pool, job.organization_id, video_id).await?;
        sqlx::query(
            "UPDATE video_versions SET voice_asset_id = $1, word_timestamps_json = $2 WHERE id = $3",
        )
        .bind(asset_id)
        .bind(&cues_json)
        .bind(ver_id)
        .execute(&ctx.pool)
        .await
        .map_err(|e| MotiveboxError::Internal(format!("failed to save voice metadata: {e}")))?;
        update_video_stage(
            &ctx.pool,
            job.organization_id,
            video_id,
            VideoStage::VoiceReady,
        )
        .await?;
    }

    Ok(StageOutcome::Completed(json!({
        "voice_asset_id": asset_id,
        "duration_ms": duration_ms,
        "word_timestamps": cues_json
    })))
}

async fn run_scene_plan_stage(ctx: &WorkerContext, job: &JobRecord) -> Result<StageOutcome> {
    let routing = &ctx.config.providers.routing.script_and_scene;
    let schema = SceneDocumentV1::llm_strict_json_schema();

    let prompt = job
        .payload_json
        .get("prompt")
        .and_then(|v| v.as_str())
        .unwrap_or(
            "Generate a valid SceneDocumentV1 matching the audio duration and Project Identity.",
        );

    let res = complete_llm_with_fallback(
        ctx,
        StructuredLlmRequest {
            model: routing.model.clone(),
            system_prompt:
                "You are the Motivebox Scene Planner. Output a strict SceneDocumentV1 JSON object."
                    .to_string(),
            user_prompt: prompt.to_string(),
            json_schema_name: "SceneDocumentV1".to_string(),
            json_schema: schema,
            temperature: Some(0.3),
            images: vec![],
        },
    )
    .await?;

    record_cost_event(
        &ctx.pool,
        job,
        CapabilityKind::TextLlm,
        &res.provider,
        &res.model,
        res.input_tokens as i64,
        res.output_tokens as i64,
        res.reported_usd_cost,
    )
    .await;

    let doc: SceneDocumentV1 = serde_json::from_value(res.json_output.clone()).map_err(|err| {
        MotiveboxError::Validation(format!(
            "LLM scene plan did not deserialize into SceneDocumentV1: {err}"
        ))
    })?;

    let narration_duration_ms =
        resolve_narration_duration_ms(&ctx.pool, job.organization_id, &doc, &job.payload_json)
            .await?;

    validate_scene_for_org(&ctx.pool, job.organization_id, &doc, narration_duration_ms).await?;

    if let Some(video_id) = job.video_id {
        let ver_id = ensure_latest_video_version(&ctx.pool, job.organization_id, video_id).await?;
        sqlx::query(
            "UPDATE video_versions SET scene_dsl_json = $1, scene_dsl_schema_version = $2 WHERE id = $3",
        )
        .bind(&res.json_output)
        .bind(&doc.schema_version)
        .bind(ver_id)
        .execute(&ctx.pool)
        .await
        .map_err(|e| MotiveboxError::Internal(format!("failed to save scene_dsl_json: {e}")))?;
        update_video_stage(
            &ctx.pool,
            job.organization_id,
            video_id,
            VideoStage::TimelineReady,
        )
        .await?;
    }

    Ok(StageOutcome::Completed(res.json_output))
}

async fn resolve_narration_duration_ms(
    pool: &PgPool,
    organization_id: Uuid,
    doc: &SceneDocumentV1,
    payload_json: &serde_json::Value,
) -> Result<u32> {
    if let Some(ms) = payload_json
        .get("narration_duration_ms")
        .or_else(|| payload_json.get("audio_duration_ms"))
        .and_then(|v| v.as_u64())
    {
        return Ok(ms as u32);
    }

    let row: Option<(Option<i64>,)> = sqlx::query_as(
        r#"
        SELECT (metadata_json->>'duration_ms')::BIGINT
        FROM assets
        WHERE id = $1 AND organization_id = $2
        "#,
    )
    .bind(doc.audio.narration_asset_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(|err| {
        MotiveboxError::Internal(format!("failed to query narration duration_ms: {err}"))
    })?;

    row.and_then(|(dur,)| dur)
        .filter(|&d| d > 0)
        .map(|d| d as u32)
        .ok_or_else(|| {
            MotiveboxError::Validation(format!(
                "missing narration duration_ms for asset {}; cannot verify ±250ms audio alignment",
                doc.audio.narration_asset_id
            ))
        })
}

async fn validate_scene_for_org(
    pool: &PgPool,
    organization_id: Uuid,
    doc: &SceneDocumentV1,
    narration_duration_ms: u32,
) -> Result<()> {
    let referenced_ids: Vec<Uuid> = doc
        .referenced_assets()
        .into_iter()
        .map(|(_, id)| id)
        .collect();

    let owned_rows: Vec<(Uuid,)> =
        sqlx::query_as("SELECT id FROM assets WHERE organization_id = $1 AND id = ANY($2)")
            .bind(organization_id)
            .bind(&referenced_ids)
            .fetch_all(pool)
            .await
            .map_err(|err| {
                MotiveboxError::Internal(format!("failed to verify asset ownership: {err}"))
            })?;

    let owned_asset_ids: HashSet<Uuid> = owned_rows.into_iter().map(|(id,)| id).collect();
    let validation_ctx = SceneValidationContext {
        narration_duration_ms,
        owned_asset_ids,
    };

    doc.validate(&validation_ctx).map_err(|errs| {
        let joined = errs
            .into_iter()
            .map(|e| e.to_string())
            .collect::<Vec<_>>()
            .join("; ");
        MotiveboxError::Validation(joined)
    })
}

async fn run_image_stage(ctx: &WorkerContext, job: &JobRecord) -> Result<StageOutcome> {
    let routing = &ctx.config.providers.routing.motion;
    let prompt = job
        .payload_json
        .get("prompt")
        .and_then(|v| v.as_str())
        .ok_or_else(|| MotiveboxError::Validation("scene motion job missing prompt".to_string()))?;
    let scene_id = job
        .payload_json
        .get("scene_id")
        .and_then(|v| v.as_str())
        .unwrap_or("sc_01");

    let motion_schema = json!({
        "type": "object",
        "additionalProperties": false,
        "required": ["motion_elements"],
        "properties": {
            "motion_elements": {
                "type": "array",
                "maxItems": 24,
                "items": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": ["id", "kind", "x", "y", "enter", "loop_motion", "delay_ms", "duration_ms"],
                    "properties": {
                        "id": { "type": "string" },
                        "kind": { "type": "string", "enum": ["rect", "circle", "ellipse", "line", "path", "text", "progress_ring"] },
                        "x": { "type": "integer" },
                        "y": { "type": "integer" },
                        "width": { "type": ["integer", "null"] },
                        "height": { "type": ["integer", "null"] },
                        "radius": { "type": ["integer", "null"] },
                        "x2": { "type": ["integer", "null"] },
                        "y2": { "type": ["integer", "null"] },
                        "path_d": { "type": ["string", "null"] },
                        "text": { "type": ["string", "null"] },
                        "font_size": { "type": ["integer", "null"] },
                        "progress_pct": { "type": ["integer", "null"] },
                        "fill": { "type": ["string", "null"] },
                        "stroke": { "type": ["string", "null"] },
                        "stroke_width": { "type": ["integer", "null"] },
                        "opacity_pct": { "type": ["integer", "null"] },
                        "enter": { "type": "string", "enum": ["fade", "pop", "slide_up", "slide_left", "draw_stroke", "scale_in"] },
                        "loop_motion": { "type": "string", "enum": ["none", "float", "pulse", "breathe", "spin"] },
                        "delay_ms": { "type": "integer" },
                        "duration_ms": { "type": "integer" }
                    }
                }
            }
        }
    });

    let req = StructuredLlmRequest {
        model: routing.model.clone(),
        system_prompt: "You are Motivebox Motion Designer (Remotion best practices). Output ONLY valid JSON containing 4-12 clean declarative vector `motion_elements` in a 0..1000 coordinate stage. Use semantic colors ('brand_accent', 'highlight_accent', 'text_primary', 'surface_color', 'muted', 'none') and stagger delay_ms cleanly.".to_string(),
        user_prompt: format!("Scene ID: {scene_id}\nVisual brief: {prompt}\nGenerate expressive animated vector diagram elements."),
        images: vec![],
        json_schema_name: "SceneMotionElementsV1".to_string(),
        json_schema: motion_schema,
        temperature: Some(0.3),
    };

    let primary = ctx.providers.text_llm(&routing.provider)?;
    let llm_res = match primary.complete_structured(req.clone()).await {
        Ok(res) => res,
        Err(err) if err.is_retryable() => {
            if let (Some(fb_provider), Some(fb_model)) = (
                routing.fallback_provider.as_deref(),
                routing.fallback_model.as_deref(),
            ) {
                let fb = ctx.providers.text_llm(fb_provider)?;
                let mut fb_req = req;
                fb_req.model = fb_model.to_string();
                fb.complete_structured(fb_req).await?
            } else {
                return Err(err);
            }
        }
        Err(err) => return Err(err),
    };

    let elements: Vec<motivebox_core::scene_dsl::MotionElement> = llm_res
        .json_output
        .get("motion_elements")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(|err| {
            MotiveboxError::Validation(format!("LLM returned invalid motion_elements: {err}"))
        })?
        .unwrap_or_default();

    record_cost_event(
        &ctx.pool,
        job,
        CapabilityKind::TextLlm,
        &llm_res.provider,
        &llm_res.model,
        llm_res.input_tokens as i64,
        llm_res.output_tokens as i64,
        llm_res.reported_usd_cost,
    )
    .await;

    Ok(StageOutcome::Completed(json!({
        "scene_id": scene_id,
        "motion_elements": elements,
        "provider": llm_res.provider,
        "model": llm_res.model
    })))
}

async fn run_render_dispatch_stage(ctx: &WorkerContext, job: &JobRecord) -> Result<StageOutcome> {
    let scene_doc_val = job
        .payload_json
        .get("scene_document")
        .cloned()
        .ok_or_else(|| {
            MotiveboxError::Validation("render job missing scene_document".to_string())
        })?;
    let scene_doc: SceneDocumentV1 = serde_json::from_value(scene_doc_val)
        .map_err(|err| MotiveboxError::Validation(format!("invalid SceneDocumentV1: {err}")))?;

    let narration_duration_ms = resolve_narration_duration_ms(
        &ctx.pool,
        job.organization_id,
        &scene_doc,
        &job.payload_json,
    )
    .await?;

    validate_scene_for_org(
        &ctx.pool,
        job.organization_id,
        &scene_doc,
        narration_duration_ms,
    )
    .await?;

    let video_version_id = match job.video_id {
        Some(vid) => Some(ensure_latest_video_version(&ctx.pool, job.organization_id, vid).await?),
        None => None,
    };

    let mut asset_urls = serde_json::Map::new();
    for (_, asset_id) in scene_doc.referenced_assets() {
        asset_urls.insert(
            asset_id.to_string(),
            json!(
                ctx.storage
                    .signed_media_url("GET", job.organization_id, asset_id, 3600)
            ),
        );
    }

    let output_asset_id = Uuid::now_v7();
    let output_upload_url =
        ctx.storage
            .signed_media_url("PUT", job.organization_id, output_asset_id, 3600);
    let callback_url = format!(
        "{}/internal/callbacks/render",
        ctx.config.internal_base_url.trim_end_matches('/')
    );
    let preset = job
        .payload_json
        .get("preset")
        .and_then(|v| v.as_str())
        .unwrap_or("1080p_mp4");

    let payload = json!({
        "job_id": job.id,
        "video_id": job.video_id,
        "video_version_id": video_version_id,
        "output_asset_id": output_asset_id,
        "preset": preset,
        "scene_document": scene_doc,
        "asset_urls": asset_urls,
        "output_upload_url": output_upload_url,
        "callback_url": callback_url
    });

    let body_bytes = serde_json::to_vec(&payload).map_err(|err| {
        MotiveboxError::Internal(format!("failed to serialize render payload: {err}"))
    })?;
    let signature = ctx.renderer_signer.sign_webhook_header(&body_bytes);

    let resp = ctx
        .http
        .post(format!(
            "{}/render",
            ctx.config.renderer_base_url.trim_end_matches('/')
        ))
        .header("content-type", "application/json")
        .header("x-motivebox-signature", signature)
        .body(body_bytes)
        .send()
        .await
        .map_err(|err| MotiveboxError::provider_transient("renderer", err.to_string()))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(MotiveboxError::provider_transient(
            "renderer",
            format!("renderer rejected job with HTTP {status}: {text}"),
        ));
    }

    Ok(StageOutcome::AwaitingExternalCallback)
}

async fn lookup_video_project_id(
    pool: &PgPool,
    organization_id: Uuid,
    video_id: Option<Uuid>,
) -> Result<Option<Uuid>> {
    let Some(vid) = video_id else {
        return Ok(None);
    };
    let row: Option<(Uuid,)> =
        sqlx::query_as("SELECT project_id FROM videos WHERE id = $1 AND organization_id = $2")
            .bind(vid)
            .bind(organization_id)
            .fetch_optional(pool)
            .await
            .map_err(|e| MotiveboxError::Internal(format!("failed to look up project_id: {e}")))?;
    Ok(row.map(|(pid,)| pid))
}

async fn ensure_latest_video_version(
    pool: &PgPool,
    organization_id: Uuid,
    video_id: Uuid,
) -> Result<Uuid> {
    if let Some((existing_id,)) = sqlx::query_as::<_, (Uuid,)>(
        "SELECT id FROM video_versions WHERE video_id = $1 AND organization_id = $2 ORDER BY version_num DESC LIMIT 1",
    )
    .bind(video_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| MotiveboxError::Internal(format!("failed to query video_versions: {e}")))?
    {
        return Ok(existing_id);
    }

    let new_id = Uuid::now_v7();
    let inserted: Option<(Uuid,)> = sqlx::query_as(
        r#"
        INSERT INTO video_versions (id, organization_id, video_id, version_num)
        VALUES ($1, $2, $3, 1)
        ON CONFLICT (video_id, version_num) DO NOTHING
        RETURNING id
        "#,
    )
    .bind(new_id)
    .bind(organization_id)
    .bind(video_id)
    .fetch_optional(pool)
    .await
    .map_err(|e| MotiveboxError::Internal(format!("failed to create video_version: {e}")))?;

    match inserted {
        Some((id,)) => Ok(id),
        None => {
            let (id,): (Uuid,) = sqlx::query_as(
                "SELECT id FROM video_versions WHERE video_id = $1 AND organization_id = $2 ORDER BY version_num DESC LIMIT 1",
            )
            .bind(video_id)
            .bind(organization_id)
            .fetch_one(pool)
            .await
            .map_err(|e| MotiveboxError::Internal(format!("failed to reload video_version: {e}")))?;
            Ok(id)
        }
    }
}

async fn update_video_stage(
    pool: &PgPool,
    organization_id: Uuid,
    video_id: Uuid,
    stage: VideoStage,
) -> Result<()> {
    sqlx::query(
        "UPDATE videos SET current_stage = $1, updated_at = NOW() WHERE id = $2 AND organization_id = $3",
    )
    .bind(stage.as_str())
    .bind(video_id)
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(|e| MotiveboxError::Internal(format!("failed to update video stage: {e}")))?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
async fn record_cost_event(
    pool: &PgPool,
    job: &JobRecord,
    capability: CapabilityKind,
    provider: &str,
    model: &str,
    input_units: i64,
    output_units: i64,
    actual_usd_cost: Decimal,
) {
    let billing_mode = if provider == "claude_code_cli" {
        BillingMode::PersonalDev
    } else {
        BillingMode::Local
    };
    if let Err(err) = sqlx::query(
        r#"
        INSERT INTO usage_cost_events (
            id, organization_id, video_id, job_id, capability,
            provider, model, billing_mode, input_units, output_units, actual_usd_cost
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(job.organization_id)
    .bind(job.video_id)
    .bind(job.id)
    .bind(capability.as_str())
    .bind(provider)
    .bind(model)
    .bind(billing_mode.as_str())
    .bind(input_units.max(0))
    .bind(output_units.max(0))
    .bind(actual_usd_cost.max(Decimal::ZERO))
    .execute(pool)
    .await
    {
        error!(job_id = %job.id, provider, error = %err, "failed to record usage_cost_event");
    }
}
