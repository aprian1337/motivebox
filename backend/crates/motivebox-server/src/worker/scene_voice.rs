//! Records one scene again and puts the take into the narration.

use super::publishing::{file_from_renderer, stored_scenes};
use super::*;
use crate::productions::cast_of;
use motivebox_core::retake::{self, Span, Take};
use motivebox_core::story::script_of;

/// The new take as it was recorded.
#[derive(Debug, Serialize, Deserialize)]
struct Recorded {
    asset_id: Uuid,
    words: Vec<WordCue>,
    duration_ms: u32,
}

/// The narration with the take in it.
#[derive(Debug, Serialize, Deserialize)]
struct Spliced {
    asset_id: Uuid,
    span: Span,
    take: Take,
}

fn failed(err: sqlx::Error) -> MotiveboxError {
    MotiveboxError::Internal(format!("failed to save the new take: {err}"))
}

pub(super) async fn run(ctx: &StageContext<'_>, job: &JobRecord) -> Result<StageOutcome> {
    let org = job.organization_id;
    let video_id = require_video(job)?;
    let scene_id = job.payload_json["scene_id"].as_str().unwrap_or_default();
    let recorded: Recorded = match ctx.jobs.load_checkpoint(job.id, "take").await? {
        Some(recorded) => recorded,
        None => {
            let recorded = record(ctx, job, video_id, scene_id).await?;
            ctx.jobs.save_checkpoint(job.id, "take", &recorded).await?;
            recorded
        }
    };
    ctx.jobs
        .mark_progress(job.id, job.attempt, 60, Some("joining_audio"), None)
        .await?;

    let doc = stored_scenes(ctx, org, video_id).await?;
    let narration = doc.audio.narration_asset_id;
    // Named after the narration, because another scene may have been recorded in the meantime.
    let step = format!("joined_{narration}");
    let spliced: Spliced = match ctx.jobs.load_checkpoint(job.id, &step).await? {
        Some(spliced) => spliced,
        None => {
            let Some(spliced) = splice(ctx, job, video_id, scene_id, &doc, &recorded).await? else {
                return Ok(StageOutcome::TryLater {
                    seconds: BUSY_RENDERER_SECONDS,
                });
            };
            ctx.jobs.save_checkpoint(job.id, &step, &spliced).await?;
            spliced
        }
    };
    if !save(ctx, org, video_id, scene_id, narration, &spliced).await? {
        remove_asset(ctx, org, spliced.asset_id).await?;
        return Ok(StageOutcome::TryLater { seconds: 1 });
    }
    remove_asset(ctx, org, recorded.asset_id).await?;
    Ok(StageOutcome::Completed(json!({
        "voice_asset_id": spliced.asset_id,
        "scene_id": scene_id,
        "word_count": spliced.take.words.len()
    })))
}

/// Says the text, or listens to what the creator said.
async fn record(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    video_id: Uuid,
    scene_id: &str,
) -> Result<Recorded> {
    let org = job.organization_id;
    let video = load_context(&ctx.pool, org, video_id).await?;
    let own = job.payload_json["asset_id"]
        .as_str()
        .and_then(|id| Uuid::parse_str(id).ok());
    let (asset_id, words, bytes) = match (own, job.payload_json["text"].as_str()) {
        (Some(asset_id), _) => {
            let (key, mime): (String, String) = sqlx::query_as(
                "SELECT storage_key, mime_type FROM assets WHERE id = $1 AND organization_id = $2",
            )
            .bind(asset_id)
            .bind(org)
            .fetch_optional(&ctx.pool)
            .await
            .map_err(failed)?
            .ok_or_else(|| MotiveboxError::NotFound("the recording is gone".to_string()))?;
            let bytes = ctx.storage.get_bytes(&key).await?;
            let heard = listen(ctx, job, &video, bytes.clone(), &mime).await?.words;
            let transcript = heard
                .iter()
                .map(|w| w.word.trim())
                .collect::<Vec<_>>()
                .join(" ");
            if !ctx.config.mode.is_local() && ctx.providers.billing() == BillingMode::Managed {
                check_text(ctx, job, transcript).await?;
            }
            // Read aloud as it stands, the scene keeps its spelling.
            let doc = stored_scenes(ctx, org, video_id).await?;
            let mut words = doc
                .scenes
                .iter()
                .find(|s| s.scene_id == scene_id)
                .and_then(|s| spelled_as_written(&s.narration_segment, &heard))
                .unwrap_or(heard);
            if let Some(alone) = doc.clone().scene_alone(scene_id) {
                name_speakers(&script_of(&alone.captions.words), &mut words);
            }
            (asset_id, words, bytes)
        }
        (None, Some(text)) => {
            // A story marks who says which line.
            let say = match video.cast() {
                Some(cast) => {
                    let cast = cast.with_speakers_of(text);
                    let lines = recordings(text, &cast, usize::MAX);
                    ToSay::of_lines(lines.into_iter().flatten().collect())
                }
                None => ToSay::text(text.to_string()),
            };
            let said = speak(ctx, job, &video, &say).await?;
            let mut words = match said.word_timestamps {
                Some(words) => words,
                None => {
                    let bytes = said.audio_bytes.clone();
                    let heard = listen(ctx, job, &video, bytes, &said.mime_type)
                        .await?
                        .words;
                    spelled_as_written(&say.text, &heard).unwrap_or(heard)
                }
            };
            name_speakers(text, &mut words);
            let asset_id = Uuid::now_v7();
            store(
                ctx,
                org,
                video.project_id,
                asset_id,
                said.audio_bytes.clone(),
                json!({ "video_id": video_id, "take_of": scene_id }),
            )
            .await?;
            (asset_id, words, said.audio_bytes)
        }
        (None, None) => {
            return Err(MotiveboxError::Validation(
                "write what is said in this scene".to_string(),
            ));
        }
    };
    if words.is_empty() {
        return Err(MotiveboxError::Validation(
            "no words were recognised in the recording".to_string(),
        ));
    }
    let end = words.last().map_or(0, |w| w.end_ms);
    Ok(Recorded {
        asset_id,
        words,
        duration_ms: audio::inspect(bytes).map_or(end, |file| file.duration_ms),
    })
}

/// Puts the take into a copy of the narration. `None` while the renderer is busy.
async fn splice(
    ctx: &StageContext<'_>,
    job: &JobRecord,
    video_id: Uuid,
    scene_id: &str,
    doc: &SceneDocumentV1,
    recorded: &Recorded,
) -> Result<Option<Spliced>> {
    let org = job.organization_id;
    let narration = doc.audio.narration_asset_id;
    let gone = || MotiveboxError::Validation("this scene is gone".to_string());
    let total_ms = asset_duration_ms(&ctx.pool, org, narration)
        .await?
        .ok_or_else(|| MotiveboxError::Validation("record the narration first".to_string()))?;
    let span = retake::span_of_scene(doc, scene_id, total_ms).ok_or_else(gone)?;
    let take = retake::cut_take(doc, scene_id, span, &recorded.words, recorded.duration_ms)
        .ok_or_else(gone)?;
    let url = |id| {
        ctx.storage
            .signed_media_url("GET", org, id, RENDER_URL_SECONDS)
    };
    let question = json!({
        "source_url": url(narration),
        "from_ms": span.from_ms,
        "to_ms": span.to_ms,
        "take_url": url(recorded.asset_id),
        "take_from_ms": take.cut.from_ms,
        "take_to_ms": take.cut.to_ms,
        "take_length_ms": take.length_ms,
    });
    let Some(bytes) = file_from_renderer(ctx, "splice", &question).await? else {
        return Ok(None);
    };
    let duration_ms = audio::inspect(bytes.clone())
        .map(|file| file.duration_ms)
        .ok_or_else(|| MotiveboxError::Internal("the new narration cannot be read".to_string()))?;
    let video = load_context(&ctx.pool, org, video_id).await?;
    let asset_id = Uuid::now_v7();
    // Whoever spoke the narration still spoke most of it.
    let provider: Option<String> =
        sqlx::query_scalar("SELECT metadata_json->>'provider' FROM assets WHERE id = $1")
            .bind(narration)
            .fetch_one(&ctx.pool)
            .await
            .map_err(failed)?;
    store(
        ctx,
        org,
        video.project_id,
        asset_id,
        bytes,
        json!({ "video_id": video_id, "duration_ms": duration_ms, "provider": provider }),
    )
    .await?;
    Ok(Some(Spliced {
        asset_id,
        span,
        take,
    }))
}

/// Gives the episode its new narration. False when it got another one while this was made.
async fn save(
    ctx: &StageContext<'_>,
    org: Uuid,
    video_id: Uuid,
    scene_id: &str,
    narration: Uuid,
    Spliced {
        asset_id,
        span,
        take,
    }: &Spliced,
) -> Result<bool> {
    let version_id = ensure_latest_version(&ctx.pool, org, video_id).await?;
    let mut tx = ctx.pool.begin().await.map_err(failed)?;
    let (scenes, words, script): (serde_json::Value, serde_json::Value, Option<String>) =
        sqlx::query_as(
            r#"
            SELECT COALESCE(scene_dsl_json, 'null'), COALESCE(word_timestamps_json, '[]'), script_text
            FROM video_versions WHERE id = $1 FOR UPDATE
            "#,
        )
        .bind(version_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(failed)?;
    // The creator may have moved scenes since, so the take goes into what is there now.
    let doc: SceneDocumentV1 = serde_json::from_value(scenes)
        .map_err(|_| MotiveboxError::Validation("plan the scenes first".to_string()))?;
    if doc.audio.narration_asset_id != narration {
        return Ok(false);
    }
    let next = retake::retake(&doc, scene_id, *asset_id, *span, take)
        .ok_or_else(|| MotiveboxError::Validation("this scene has changed".to_string()))?;
    let said: Vec<WordCue> = serde_json::from_value(words).unwrap_or_default();
    let script = script.unwrap_or_default();
    let cast: Option<serde_json::Value> =
        sqlx::query_scalar("SELECT cast_json FROM videos WHERE id = $1")
            .bind(video_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(failed)?;
    let cast = cast_of(cast.as_ref());
    let rewritten = retake::rewrite_script(&script, &said, *span, take);
    // A script that was changed after it was recorded still is.
    sqlx::query(
        r#"
        UPDATE assets SET metadata_json = metadata_json || jsonb_strip_nulls(jsonb_build_object(
            'script_sha256', (
                SELECT CASE WHEN old.metadata_json->>'script_sha256' = $3 THEN $4
                            ELSE old.metadata_json->>'script_sha256' END
                FROM assets old WHERE old.id = $2
            )
        )) WHERE id = $1
        "#,
    )
    .bind(asset_id)
    .bind(narration)
    .bind(script_hash(&script, cast.as_ref()))
    .bind(script_hash(&rewritten, cast.as_ref()))
    .execute(&mut *tx)
    .await
    .map_err(failed)?;
    sqlx::query(
        r#"
        UPDATE video_versions
        SET voice_asset_id = $2, word_timestamps_json = $3, script_text = $4, scene_dsl_json = $5,
            scene_dsl_revision = scene_dsl_revision + 1
        WHERE id = $1
        "#,
    )
    .bind(version_id)
    .bind(asset_id)
    .bind(json!(retake::replace_words(&said, *span, take)))
    .bind(rewritten)
    .bind(json!(next))
    .execute(&mut *tx)
    .await
    .map_err(failed)?;
    tx.commit().await.map_err(failed)?;
    Ok(true)
}

async fn store(
    ctx: &StageContext<'_>,
    org: Uuid,
    project_id: Uuid,
    asset_id: Uuid,
    bytes: Vec<u8>,
    metadata: serde_json::Value,
) -> Result<()> {
    let stored = ctx
        .storage
        .put_bytes(&format!("{org}/narration/{asset_id}.mp3"), bytes)
        .await?;
    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, 'audio/mpeg', $6, $7, jsonb_strip_nulls($8))
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .bind(project_id)
    .bind(AssetKind::Narration.as_str())
    .bind(&stored.storage_key)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(metadata)
    .execute(&ctx.pool)
    .await
    .map_err(failed)?;
    Ok(())
}

async fn remove_asset(ctx: &StageContext<'_>, org: Uuid, asset_id: Uuid) -> Result<()> {
    let key: Option<String> = sqlx::query_scalar(
        "DELETE FROM assets WHERE id = $1 AND organization_id = $2 RETURNING storage_key",
    )
    .bind(asset_id)
    .bind(org)
    .fetch_optional(&ctx.pool)
    .await
    .map_err(failed)?;
    if let Some(key) = key
        && let Err(err) = ctx.storage.delete(&key).await
    {
        warn!(error = %err, "a take was not cleaned up");
    }
    Ok(())
}
