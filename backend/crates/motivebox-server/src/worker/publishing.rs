//! The jobs that get an episode ready to publish: its words, its thumbnail and its Shorts.

use super::*;
use motivebox_core::publishing::{PublishKit, ThumbnailDesign};
use motivebox_core::shorts::{self, MomentDrafts, ShortVoice};
use motivebox_core::story::script_of;

/// Long scripts say what they are about well before this.
const KIT_SCRIPT_CHARS: usize = 14_000;

pub(super) async fn stored_scenes(
    ctx: &StageContext<'_>,
    org: Uuid,
    video_id: Uuid,
) -> Result<SceneDocumentV1> {
    latest_version(&ctx.pool, org, video_id)
        .await?
        .and_then(|v| v.scene_dsl_json)
        .and_then(|doc| serde_json::from_value(doc).ok())
        .ok_or_else(|| MotiveboxError::Validation("plan the scenes first".to_string()))
}

fn failed(err: sqlx::Error) -> MotiveboxError {
    MotiveboxError::Internal(format!("failed to save for publishing: {err}"))
}

pub(super) async fn run_kit_stage(ctx: &StageContext<'_>, job: &JobRecord) -> Result<StageOutcome> {
    let video_id = require_video(job)?;
    let video = load_context(&ctx.pool, job.organization_id, video_id).await?;
    let script = latest_version(&ctx.pool, job.organization_id, video_id)
        .await?
        .and_then(|v| v.script_text)
        .filter(|text| !text.trim().is_empty())
        .ok_or_else(|| MotiveboxError::Validation("write a script first".to_string()))?;
    let script: String = script.chars().take(KIT_SCRIPT_CHARS).collect();
    let language = video.language_name();
    let request = StructuredLlmRequest {
        system_prompt: format!(
            "You write what stands around a video on YouTube, in {language}. Rules:\n\
             - Promise only what the script delivers. A viewer who came for the title must find \
             it answered. No clickbait, no capitals for whole words, no emoji.\n\
             - title_options: 4 titles that differ in idea, not in wording: for example the open \
             question, the surprising fact, the figure, the consequence for the viewer. At most \
             60 characters each, the strongest words first. why: one short sentence in English on \
             what makes somebody stop at it.\n\
             - intro: 2 or 3 plain sentences that say what the video explains, with the words \
             people would search for. No greeting, no links, no hashtags, no list of chapters.\n\
             - tags: 8 to 12 search phrases, specific before general.\n\
             - cover_lines: 3 lines of 2 to 5 words for the thumbnail. Each adds something the \
             title does not say, and reads at the size of a stamp.\n\
             Tone of this channel: {}{}",
            video.tone_rules(),
            video.content_rules()
        ),
        user_prompt: format!("Working title: {}\n\nScript:\n{script}", video.title),
        json_schema_name: "PublishKitV1".to_string(),
        json_schema: PublishKit::llm_schema(),
        temperature: Some(0.7),
        images: vec![],
    };
    let kit = ask::<PublishKit>(ctx, job, "kit", request).await?.tidied();
    if kit.title_options.is_empty() {
        return Err(MotiveboxError::provider_transient(
            "publishing",
            "the model wrote no titles",
        ));
    }
    sqlx::query("UPDATE videos SET publish_kit_json = $3, updated_at = NOW() WHERE id = $1 AND organization_id = $2")
        .bind(video_id)
        .bind(job.organization_id)
        .bind(json!(kit))
        .execute(&ctx.pool)
        .await
        .map_err(failed)?;
    Ok(StageOutcome::Completed(
        json!({ "titles": kit.title_options.len() }),
    ))
}

pub(super) async fn run_moments_stage(
    ctx: &StageContext<'_>,
    job: &JobRecord,
) -> Result<StageOutcome> {
    let video_id = require_video(job)?;
    let video = load_context(&ctx.pool, job.organization_id, video_id).await?;
    let doc = stored_scenes(ctx, job.organization_id, video_id).await?;
    let request = StructuredLlmRequest {
        system_prompt: format!(
            "You choose the parts of a longer video that work as Shorts. Each scene has a number, \
             its length in seconds and what is said. Rules:\n\
             - Choose 3 to {} parts, the strongest first. Fewer when fewer stand on their own.\n\
             - A part is a run of scenes, from first_scene to last_scene. Together 20 to 60 \
             seconds.\n\
             - Somebody who never sees the rest must follow it. It opens with a question, a claim \
             or a turn, not with a word that points back such as \"this\", \"but\" or \"so\". It \
             ends when its own point is made.\n\
             - Parts do not overlap and do not make the same point.\n\
             - title: at most 60 characters, in {language}, true to this part alone.\n\
             - hook: the line on the screen in the first seconds, at most 8 words, in {language}. \
             It is not the first sentence that is said.\n\
             - why: one short sentence in English on why this part works alone.",
            shorts::MAX_MOMENTS,
            language = video.language_name()
        ),
        user_prompt: format!(
            "Title: {}\n\n{}",
            video.title,
            shorts::numbered_scenes(&doc)
        ),
        json_schema_name: "ShortMomentsV1".to_string(),
        json_schema: MomentDrafts::llm_schema(),
        temperature: Some(0.4),
        images: vec![],
    };
    let drafts: MomentDrafts = ask(ctx, job, "moments", request).await?;
    let moments = shorts::finish(drafts.moments, &doc);
    if moments.is_empty() {
        return Err(MotiveboxError::Validation(
            "no part of this episode stands on its own for 12 to 90 seconds".to_string(),
        ));
    }
    Ok(StageOutcome::Completed(json!({ "moments": moments })))
}

/// Which part of which episode becomes a Short.
#[derive(Debug, Serialize, Deserialize)]
pub struct ShortOrder {
    pub source_id: Uuid,
    pub first_scene_id: String,
    pub last_scene_id: String,
    pub hook: String,
}

/// The cut recording of a Short, kept between attempts.
#[derive(Serialize, Deserialize)]
struct CutVoice {
    asset_id: Uuid,
    duration_ms: u32,
}

pub(super) async fn run_short_stage(
    ctx: &StageContext<'_>,
    job: &JobRecord,
) -> Result<StageOutcome> {
    let org = job.organization_id;
    let video_id = require_video(job)?;
    let order: ShortOrder = serde_json::from_value(job.payload_json.clone())
        .map_err(|_| MotiveboxError::Validation("choose the scenes of the Short".to_string()))?;
    let video = load_context(&ctx.pool, org, video_id).await?;
    let source = stored_scenes(ctx, org, order.source_id).await?;
    let scenes = shorts::part(&source, &order.first_scene_id, &order.last_scene_id)
        .ok_or_else(|| MotiveboxError::Validation("those scenes have changed".to_string()))?;
    let from = scenes[0].start_ms;
    let to = scenes.last().map_or(from, |s| s.start_ms + s.duration_ms);
    let cast = video.cast();
    let script = match cast {
        Some(_) => {
            let words = &source.captions.words;
            let first = words.partition_point(|w| w.start_ms < from);
            let end = words.partition_point(|w| w.start_ms < to);
            script_of(&words[first..end.max(first)])
        }
        None => scenes
            .iter()
            .map(|s| s.narration_segment.trim())
            .filter(|text| !text.is_empty())
            .collect::<Vec<_>>()
            .join(" "),
    };

    let voice: CutVoice = match ctx.jobs.load_checkpoint(job.id, "voice").await? {
        Some(voice) => voice,
        None => {
            let whole = source.audio.narration_asset_id;
            let Some(bytes) = cut_recording(ctx, org, whole, from, to).await? else {
                return Ok(StageOutcome::TryLater {
                    seconds: BUSY_RENDERER_SECONDS,
                });
            };
            let duration_ms = audio::inspect(bytes.clone())
                .map(|file| file.duration_ms)
                .ok_or_else(|| {
                    MotiveboxError::Internal("the cut recording cannot be read".to_string())
                })?;
            let asset_id = Uuid::now_v7();
            let stored = ctx
                .storage
                .put_bytes(&format!("{org}/narration/{asset_id}.mp3"), bytes)
                .await?;
            // Whoever spoke the whole recording spoke this part.
            sqlx::query(
                r#"
                INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
                SELECT $1, $2, $3, $4, $5, 'audio/mpeg', $6, $7,
                       jsonb_strip_nulls(jsonb_build_object('provider', metadata_json->'provider')) || $8
                FROM assets WHERE id = $9
                "#,
            )
            .bind(asset_id)
            .bind(org)
            .bind(video.project_id)
            .bind(AssetKind::Narration.as_str())
            .bind(&stored.storage_key)
            .bind(&stored.sha256)
            .bind(stored.bytes as i64)
            .bind(json!({
                "script_sha256": script_hash(&script, cast.as_ref()),
                "video_id": video_id,
                "duration_ms": duration_ms
            }))
            .bind(whole)
            .execute(&ctx.pool)
            .await
            .map_err(failed)?;
            let voice = CutVoice {
                asset_id,
                duration_ms,
            };
            ctx.jobs.save_checkpoint(job.id, "voice", &voice).await?;
            voice
        }
    };

    let doc = shorts::upright(
        &source,
        scenes,
        video_id,
        &ShortVoice {
            asset_id: voice.asset_id,
            duration_ms: voice.duration_ms,
        },
        &order.hook,
    );
    validate_document(&ctx.pool, org, &doc, Some(voice.duration_ms)).await?;
    let version_id = ensure_latest_version(&ctx.pool, org, video_id).await?;
    sqlx::query(
        r#"
        UPDATE video_versions
        SET script_text = $2, voice_asset_id = $3, word_timestamps_json = $4, scene_dsl_json = $5,
            scene_dsl_schema_version = $6, scene_dsl_revision = scene_dsl_revision + 1,
            research_json = (
                SELECT research_json FROM video_versions WHERE video_id = $7
                ORDER BY version_num DESC LIMIT 1
            )
        WHERE id = $1
        "#,
    )
    .bind(version_id)
    .bind(&script)
    .bind(voice.asset_id)
    .bind(json!(doc.captions.words))
    .bind(json!(doc))
    .bind(&doc.schema_version)
    .bind(order.source_id)
    .execute(&ctx.pool)
    .await
    .map_err(failed)?;
    update_video_stage(&ctx.pool, org, video_id, VideoStage::TimelineReady).await?;
    Ok(StageOutcome::Completed(
        json!({ "scene_count": doc.scenes.len(), "duration_ms": voice.duration_ms }),
    ))
}

/// None while the renderer is busy with something else.
async fn cut_recording(
    ctx: &StageContext<'_>,
    org: Uuid,
    recording: Uuid,
    from_ms: u32,
    to_ms: u32,
) -> Result<Option<Vec<u8>>> {
    let source_url = ctx
        .storage
        .signed_media_url("GET", org, recording, RENDER_URL_SECONDS);
    file_from_renderer(
        ctx,
        "cut",
        &json!({ "source_url": source_url, "from_ms": from_ms, "to_ms": to_ms }),
    )
    .await
}

pub(super) async fn file_from_renderer(
    ctx: &StageContext<'_>,
    path: &str,
    question: &serde_json::Value,
) -> Result<Option<Vec<u8>>> {
    let resp = ask_renderer(ctx, path, question, Duration::from_secs(3 * 60)).await?;
    match resp.status() {
        status if status.is_success() => {
            let bytes = resp.bytes().await.map_err(|err| lost_renderer(&err))?;
            Ok(Some(bytes.to_vec()))
        }
        reqwest::StatusCode::TOO_MANY_REQUESTS => Ok(None),
        status => Err(MotiveboxError::provider_transient(
            "renderer",
            format!("/{path} answered HTTP {status}"),
        )),
    }
}

pub(super) async fn run_thumbnail_stage(
    ctx: &StageContext<'_>,
    job: &JobRecord,
) -> Result<StageOutcome> {
    let org = job.organization_id;
    let video_id = require_video(job)?;
    let design: ThumbnailDesign = serde_json::from_value(job.payload_json["design"].clone())
        .map_err(|_| MotiveboxError::Validation("design the thumbnail".to_string()))?;
    let doc = stored_scenes(ctx, org, video_id)
        .await?
        .scene_alone(&design.scene_id)
        .ok_or_else(|| MotiveboxError::Validation("this scene is gone".to_string()))?;
    let asset_urls: serde_json::Map<String, serde_json::Value> = doc
        .referenced_assets()
        .into_iter()
        .map(|(_, id)| {
            let url = ctx
                .storage
                .signed_media_url("GET", org, id, RENDER_URL_SECONDS);
            (id.to_string(), json!(url))
        })
        .collect();
    let question = json!({ "scene_document": doc, "asset_urls": asset_urls, "design": design });
    let Some(bytes) = file_from_renderer(ctx, "still", &question).await? else {
        return Ok(StageOutcome::TryLater {
            seconds: BUSY_RENDERER_SECONDS,
        });
    };
    let video = load_context(&ctx.pool, org, video_id).await?;
    let asset_id = Uuid::now_v7();
    let stored = ctx
        .storage
        .put_bytes(&format!("{org}/thumbnails/{asset_id}.jpg"), bytes)
        .await?;
    let mut tx = ctx.pool.begin().await.map_err(failed)?;
    let before: Option<Uuid> = sqlx::query_scalar(
        "SELECT thumbnail_asset_id FROM videos WHERE id = $1 AND organization_id = $2 FOR UPDATE",
    )
    .bind(video_id)
    .bind(org)
    .fetch_one(&mut *tx)
    .await
    .map_err(failed)?;
    sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, project_id, kind, storage_key, mime_type, sha256, bytes, metadata_json)
        VALUES ($1, $2, $3, $4, $5, 'image/jpeg', $6, $7, $8)
        "#,
    )
    .bind(asset_id)
    .bind(org)
    .bind(video.project_id)
    .bind(AssetKind::Thumbnail.as_str())
    .bind(&stored.storage_key)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(json!({ "video_id": video_id }))
    .execute(&mut *tx)
    .await
    .map_err(failed)?;
    sqlx::query("UPDATE videos SET thumbnail_asset_id = $2, thumbnail_json = $3 WHERE id = $1")
        .bind(video_id)
        .bind(asset_id)
        .bind(json!(design))
        .execute(&mut *tx)
        .await
        .map_err(failed)?;
    let old: Vec<String> = sqlx::query_scalar(
        "DELETE FROM assets WHERE id = $1 AND organization_id = $2 RETURNING storage_key",
    )
    .bind(before)
    .bind(org)
    .fetch_all(&mut *tx)
    .await
    .map_err(failed)?;
    tx.commit().await.map_err(failed)?;
    remove_files(&ctx.storage, old).await;
    Ok(StageOutcome::Completed(json!({ "asset_id": asset_id })))
}

/// Gives an uploaded video its thumbnail. The video is on YouTube already, so a refusal, for
/// instance because the channel is not verified, is told and not treated as a failed upload.
pub(super) async fn send_thumbnail(
    ctx: &StageContext<'_>,
    youtube: &YouTube,
    refresh_token: &str,
    org: Uuid,
    youtube_id: &str,
    asset_id: Uuid,
) -> bool {
    let send = async {
        let key: String = sqlx::query_scalar(
            "SELECT storage_key FROM assets WHERE id = $1 AND organization_id = $2",
        )
        .bind(asset_id)
        .bind(org)
        .fetch_one(&ctx.pool)
        .await
        .map_err(failed)?;
        let picture = ctx.storage.get_bytes(&key).await?;
        let access = youtube.access_token(refresh_token).await?;
        youtube.set_thumbnail(&access, youtube_id, picture).await
    };
    match send.await {
        Ok(()) => true,
        Err(err) => {
            warn!(youtube_id, error = %err, "YouTube did not take the thumbnail");
            false
        }
    }
}
