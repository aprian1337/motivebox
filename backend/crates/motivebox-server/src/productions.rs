//! Reads and writes the current production state of a video: its latest `video_versions` row.

use std::collections::{HashMap, HashSet};

use motivebox_core::chapters::spoken;
use motivebox_core::custom_scene::CustomScene;
use motivebox_core::director::Direction;
use motivebox_core::domain::{Language, ProviderVoiceRef};
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::film::SceneDraft;
use motivebox_core::learning;
use motivebox_core::levels::{Level, Work};
use motivebox_core::scene_dsl::{
    BackgroundClip, MAX_MORE_SHOTS, MotionElement, SceneDocumentV1, SceneValidationContext,
    StyleTokens, VisualStylePreset, World,
};
use motivebox_core::scene_planner::{EpisodeDefaults, HostCast};
use motivebox_core::sounds::SceneTrack;
use motivebox_core::story::{Cast, sound_of_script};
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::{FromRow, PgConnection, PgPool};
use uuid::Uuid;

use crate::config::{RoutingConfig, VoiceRouting};
use crate::providers::built_in::{BUILT_IN_VOICE, MODEL};
use crate::storage::MediaStorage;

#[derive(Debug, Clone, FromRow)]
pub struct VideoVersionRow {
    pub id: Uuid,
    pub version_num: i32,
    pub research_json: Option<serde_json::Value>,
    pub hook_options_json: serde_json::Value,
    pub script_text: Option<String>,
    /// How AI wrote the script. Absent when somebody else wrote it.
    pub direction: Option<String>,
    pub voice_asset_id: Option<Uuid>,
    pub word_timestamps_json: Option<serde_json::Value>,
    pub scene_dsl_json: Option<serde_json::Value>,
    pub scene_dsl_revision: i32,
}

/// Everything the pipeline stages need to know about a video and its pinned identity.
#[derive(Debug, Clone, FromRow)]
pub struct VideoContext {
    pub project_id: Uuid,
    pub identity_version_id: Uuid,
    pub title: String,
    pub topic_brief: String,
    pub aspect_ratio: String,
    pub target_duration_sec: i32,
    pub language: String,
    pub translated_from: Option<Uuid>,
    pub short_of: Option<Uuid>,
    /// Absent when Motivebox may choose.
    pub direction: Option<String>,
    pub ai_levels: serde_json::Value,
    /// Who speaks in a story. Absent when one narrator says it all.
    pub cast_json: Option<serde_json::Value>,
    /// The look that was chosen for this episode alone.
    pub look_json: Option<serde_json::Value>,
    pub style_bible_json: serde_json::Value,
    pub voice_bible_json: serde_json::Value,
    pub storytelling_bible_json: serde_json::Value,
    pub content_rules_json: serde_json::Value,
}

impl VideoContext {
    /// What every script of this project must avoid and how it must end, as prompt lines.
    pub fn content_rules(&self) -> String {
        let rule = |key: &str, label: &str| {
            self.content_rules_json
                .get(key)
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|v| !v.is_empty())
                .map(|v| format!("\n{label}: {v}"))
                .unwrap_or_default()
        };
        rule("avoid", "Never say or claim") + &rule("sign_off", "Close every script with")
    }

    /// How clever the model for this work is: as chosen for the episode, or else as usual.
    pub fn level(&self, routing: &RoutingConfig, work: Work) -> Level {
        self.ai_levels[work.as_str()]
            .as_str()
            .and_then(Level::parse)
            .unwrap_or_else(|| routing.usual_level(work))
    }

    pub fn language_name(&self) -> &str {
        Language::parse(&self.language).map_or(self.language.as_str(), |l| l.name())
    }

    pub fn tone_rules(&self) -> &str {
        self.storytelling_bible_json
            .get("tone_rules")
            .and_then(|v| v.as_str())
            .unwrap_or("Natural, conversational, factual. No clickbait.")
    }

    /// How this channel wants its scenes, as prompt lines.
    pub fn scene_rules(&self) -> String {
        self.storytelling_bible_json
            .get(learning::SCENE_RULES)
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(|v| format!("\nWishes of this channel, which win over the rules above:\n{v}"))
            .unwrap_or_default()
    }

    pub fn episode_defaults(&self) -> EpisodeDefaults {
        self.storytelling_bible_json
            .get(learning::EPISODE_DEFAULTS)
            .and_then(|v| serde_json::from_value(v.clone()).ok())
            .unwrap_or_default()
    }

    /// Whether the next script is a story in which characters speak.
    pub fn tells_a_story(&self) -> bool {
        self.direction.as_deref() == Some(Direction::Story.as_str())
    }

    pub fn cast(&self) -> Option<Cast> {
        cast_of(self.cast_json.as_ref())
    }

    /// The project's Voice Bible decides the voice, and the server's own voice fills the gaps. A
    /// story is told with the built-in voices, which can speak together in one recording.
    pub fn voice(&self, routing: &VoiceRouting) -> ProviderVoiceRef {
        if let Some(cast) = self.cast() {
            return ProviderVoiceRef {
                provider: BUILT_IN_VOICE.to_string(),
                model_id: MODEL.to_string(),
                voice_id: cast.narrator.voice,
            };
        }
        let bible = |key: &str| self.voice_bible_json.get(key).and_then(|v| v.as_str());
        routing.voice(bible("provider"), bible("model_id"), bible("voice_id"))
    }

    pub fn style_tokens(&self) -> StyleTokens {
        let chosen = self.look_json.as_ref().unwrap_or(&self.style_bible_json);
        serde_json::from_value(chosen.clone()).unwrap_or_else(|_| default_style_tokens())
    }
}

/// What an episode is called while it has only a prompt: its first sentence, cut at a word.
pub fn title_from_prompt(prompt: &str) -> String {
    const LONGEST: usize = 70;
    let line = prompt.trim().lines().next().unwrap_or("").trim();
    let end = line.find(['.', '?', '!']).map_or(line.len(), |at| at + 1);
    let sentence = line[..end].trim_end_matches('.');
    let mut title = String::new();
    for word in sentence.split_whitespace() {
        if !title.is_empty() && title.chars().count() + 1 + word.chars().count() > LONGEST {
            break;
        }
        if !title.is_empty() {
            title.push(' ');
        }
        title.push_str(word);
    }
    let mut letters = title.chars().take(LONGEST * 2);
    match letters.next() {
        Some(first) => first.to_uppercase().chain(letters).collect(),
        None => String::new(),
    }
}

pub fn default_style_tokens() -> StyleTokens {
    StyleTokens {
        preset: VisualStylePreset::Editorial2d,
        surface_color: "#0C0E12".to_string(),
        brand_accent: "#3DA9F4".to_string(),
        highlight_accent: "#3DC2E6".to_string(),
        text_primary: "#EEF2F6".to_string(),
        font_display: "'Instrument Sans Variable', 'Instrument Sans', sans-serif".to_string(),
        font_body: "'Geist Variable', 'Geist', sans-serif".to_string(),
        backdrop: None,
        texture: None,
        art: None,
    }
}

pub async fn load_context(pool: &PgPool, org: Uuid, video_id: Uuid) -> Result<VideoContext> {
    sqlx::query_as(
        r#"
        SELECT v.project_id, v.identity_version_id, v.title, v.topic_brief, v.aspect_ratio,
               v.target_duration_sec, COALESCE(v.language, p.language) AS language,
               v.translated_from, v.short_of, v.direction, v.ai_levels,
               v.cast_json, v.look_json,
               i.style_bible_json, i.voice_bible_json, i.storytelling_bible_json,
               i.content_rules_json
        FROM videos v
        JOIN projects p ON p.id = v.project_id
        JOIN project_identity_versions i ON i.id = v.identity_version_id
        WHERE v.id = $1 AND v.organization_id = $2
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_optional(pool)
    .await
    .map_err(internal)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))
}

/// How the other episodes of a project were directed, the last planned first.
pub async fn recent_directions(
    pool: &PgPool,
    org: Uuid,
    project_id: Uuid,
    except: Uuid,
) -> Result<Vec<Direction>> {
    let names: Vec<String> = sqlx::query_scalar(
        r#"
        SELECT direction FROM (
            SELECT DISTINCT ON (v.id) x.scene_dsl_json->>'direction' AS direction, v.created_at
            FROM videos v
            JOIN video_versions x ON x.video_id = v.id AND x.organization_id = v.organization_id
            WHERE v.organization_id = $1 AND v.project_id = $2 AND v.id <> $3
                AND v.translated_from IS NULL AND v.short_of IS NULL
            ORDER BY v.id, x.version_num DESC
        ) latest
        WHERE direction IS NOT NULL
        ORDER BY created_at DESC
        LIMIT 3
        "#,
    )
    .bind(org)
    .bind(project_id)
    .bind(except)
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    Ok(names.iter().filter_map(|n| Direction::parse(n)).collect())
}

pub async fn latest_version(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
) -> Result<Option<VideoVersionRow>> {
    sqlx::query_as(
        r#"
        SELECT id, version_num, research_json, hook_options_json, script_text, direction, voice_asset_id,
               word_timestamps_json, scene_dsl_json, scene_dsl_revision
        FROM video_versions
        WHERE video_id = $1 AND organization_id = $2
        ORDER BY version_num DESC
        LIMIT 1
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_optional(pool)
    .await
    .map_err(internal)
}

pub async fn ensure_latest_version(pool: &PgPool, org: Uuid, video_id: Uuid) -> Result<Uuid> {
    sqlx::query(
        r#"
        INSERT INTO video_versions (id, organization_id, video_id, version_num)
        SELECT $1, $2, $3, 1
        WHERE NOT EXISTS (SELECT 1 FROM video_versions WHERE video_id = $3)
        ON CONFLICT (video_id, version_num) DO NOTHING
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(org)
    .bind(video_id)
    .execute(pool)
    .await
    .map_err(internal)?;
    latest_version(pool, org, video_id)
        .await?
        .map(|row| row.id)
        .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))
}

pub async fn asset_duration_ms(pool: &PgPool, org: Uuid, asset_id: Uuid) -> Result<Option<u32>> {
    let row: Option<Option<i64>> = sqlx::query_scalar(
        "SELECT (metadata_json->>'duration_ms')::BIGINT FROM assets WHERE id = $1 AND organization_id = $2",
    )
    .bind(asset_id)
    .bind(org)
    .fetch_optional(pool)
    .await
    .map_err(internal)?;
    Ok(row
        .flatten()
        .and_then(|ms| u32::try_from(ms).ok())
        .filter(|ms| *ms > 0))
}

pub fn cast_of(stored: Option<&serde_json::Value>) -> Option<Cast> {
    let cast: Cast = serde_json::from_value(stored?.clone()).ok()?;
    Some(cast.mended())
}

/// The cast of the newest story of a project, so that the next one can go on with it.
pub async fn channel_cast(pool: &PgPool, org: Uuid, project_id: Uuid) -> Result<Option<Cast>> {
    let stored: Option<serde_json::Value> = sqlx::query_scalar(
        r#"
        SELECT cast_json FROM videos
        WHERE organization_id = $1 AND project_id = $2 AND cast_json IS NOT NULL
          AND translated_from IS NULL AND short_of IS NULL
        ORDER BY created_at DESC, id DESC
        LIMIT 1
        "#,
    )
    .bind(org)
    .bind(project_id)
    .fetch_optional(pool)
    .await
    .map_err(internal)?;
    Ok(cast_of(stored.as_ref()))
}

/// Names what the script says, and in a story also who says it in which voice. New titles for its
/// chapters change nothing for the voice.
pub fn script_hash(script: &str, cast: Option<&Cast>) -> String {
    match cast {
        Some(cast) => hex::encode(Sha256::digest(sound_of_script(script, cast))),
        None => hex::encode(Sha256::digest(spoken(script).trim())),
    }
}

/// Whether the narration was recorded from exactly this script.
pub async fn narration_matches(
    pool: &PgPool,
    org: Uuid,
    asset_id: Uuid,
    script: &str,
    cast: Option<&Cast>,
) -> Result<bool> {
    let recorded: Option<Option<String>> = sqlx::query_scalar(
        "SELECT metadata_json->>'script_sha256' FROM assets WHERE id = $1 AND organization_id = $2",
    )
    .bind(asset_id)
    .bind(org)
    .fetch_optional(pool)
    .await
    .map_err(internal)?;
    Ok(recorded
        .flatten()
        .is_some_and(|hash| hash == script_hash(script, cast)))
}

/// Checks the document's structure and that every asset it uses belongs to the organization.
/// Pass the narration length to also require the scenes to cover it.
pub async fn validate_document(
    pool: &PgPool,
    org: Uuid,
    doc: &SceneDocumentV1,
    narration_duration_ms: Option<u32>,
) -> Result<()> {
    let referenced: Vec<Uuid> = doc
        .referenced_assets()
        .into_iter()
        .map(|(_, id)| id)
        .collect();
    let owned: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM assets WHERE (organization_id = $1 OR bundled) AND id = ANY($2)",
    )
    .bind(org)
    .bind(&referenced)
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    let ctx = SceneValidationContext {
        narration_duration_ms: narration_duration_ms.unwrap_or_else(|| {
            doc.scenes
                .iter()
                .fold(0, |sum, scene| scene.duration_ms.saturating_add(sum))
        }),
        owned_asset_ids: owned.into_iter().collect::<HashSet<_>>(),
    };
    doc.validate(&ctx).map_err(|errors| {
        MotiveboxError::Validation(
            errors
                .iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join("; "),
        )
    })
}

/// Stores a document unconditionally (used by the planner) and returns its new revision.
pub async fn replace_document(
    pool: &PgPool,
    version_id: Uuid,
    doc: &SceneDocumentV1,
) -> Result<i32> {
    sqlx::query_scalar(
        r#"
        UPDATE video_versions
        SET scene_dsl_json = $2, scene_dsl_schema_version = $3,
            scene_dsl_revision = scene_dsl_revision + 1
        WHERE id = $1
        RETURNING scene_dsl_revision
        "#,
    )
    .bind(version_id)
    .bind(json!(doc))
    .bind(&doc.schema_version)
    .fetch_one(pool)
    .await
    .map_err(internal)
}

/// Stores an edit only if nobody changed the document since `base_revision`.
pub async fn save_document(
    pool: &PgPool,
    version_id: Uuid,
    base_revision: i32,
    doc: &SceneDocumentV1,
) -> Result<i32> {
    sqlx::query_scalar(
        r#"
        UPDATE video_versions
        SET scene_dsl_json = $3, scene_dsl_schema_version = $4,
            scene_dsl_revision = scene_dsl_revision + 1
        WHERE id = $1 AND scene_dsl_revision = $2
        RETURNING scene_dsl_revision
        "#,
    )
    .bind(version_id)
    .bind(base_revision)
    .bind(json!(doc))
    .bind(&doc.schema_version)
    .fetch_optional(pool)
    .await
    .map_err(internal)?
    .ok_or_else(|| MotiveboxError::Conflict("the scenes changed since you loaded them".to_string()))
}

/// Writes generated visuals into one scene, leaving every other scene as it is now.
/// Returns false if the scene was deleted while its visuals were being generated.
pub async fn set_scene_motion(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    scene_id: &str,
    elements: &[MotionElement],
) -> Result<bool> {
    change_scene(pool, org, video_id, scene_id, |scene| {
        scene["motion_elements"] = json!(elements);
    })
    .await
}

/// Lets a scene be drawn by code of its own, with what else that code decides. Same rules as
/// [`set_scene_motion`].
pub async fn set_scene_custom(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    scene_id: &str,
    custom: &CustomScene,
    heard: &SceneDraft,
) -> Result<bool> {
    change_scene(pool, org, video_id, scene_id, |scene| {
        let length = scene["duration_ms"].as_u64().unwrap_or(0) as u32;
        scene["custom"] = json!(custom);
        scene["custom"]["happens"] = json!(heard.happens(length));
        if custom.over {
            return;
        }
        scene["hide_captions"] = json!(heard.hide_captions);
        // The code reacts by itself, and `silence` has no empty form in older documents.
        if let Some(fields) = scene.as_object_mut() {
            fields.remove("moment");
            fields.remove("silence");
            if let Some(silence) = heard.silence(length) {
                fields.insert("silence".to_string(), json!(silence));
            }
        }
    })
    .await
}

/// Replaces the sounds of the scenes that `tracks` names. From then on nothing sounds by itself.
pub async fn set_soundtrack(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    tracks: &[SceneTrack],
) -> Result<bool> {
    change_document(pool, org, video_id, |doc| {
        let Some(scenes) = doc.get_mut("scenes").and_then(|s| s.as_array_mut()) else {
            return false;
        };
        for scene in scenes {
            let track = tracks
                .iter()
                .find(|track| scene["scene_id"].as_str() == Some(track.scene_id.as_str()));
            let (Some(track), Some(fields)) = (track, scene.as_object_mut()) else {
                continue;
            };
            fields.insert("sounds".to_string(), json!(track.sounds));
            fields.insert("quiet_exit".to_string(), json!(true));
            if let Some(moment) = fields.get_mut("moment").filter(|m| m.is_object()) {
                moment["quiet"] = json!(true);
            }
            // The one that the scene has belongs to its picture.
            if let Some(silence) = &track.silence {
                fields.insert("silence".to_string(), json!(silence));
            }
        }
        true
    })
    .await
}

/// Keeps what the drawn scenes of an episode share.
pub async fn set_world(pool: &PgPool, org: Uuid, video_id: Uuid, world: &World) -> Result<bool> {
    change_document(pool, org, video_id, |doc| {
        doc["world"] = json!(world);
        true
    })
    .await
}

async fn change_scene(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    scene_id: &str,
    change: impl FnOnce(&mut serde_json::Value),
) -> Result<bool> {
    change_document(pool, org, video_id, |doc| {
        let scene = doc
            .get_mut("scenes")
            .and_then(|s| s.as_array_mut())
            .and_then(|scenes| {
                scenes
                    .iter_mut()
                    .find(|s| s.get("scene_id").and_then(|v| v.as_str()) == Some(scene_id))
            });
        match scene {
            Some(scene) => {
                change(scene);
                true
            }
            None => false,
        }
    })
    .await
}

/// Changes the scenes of the latest version, unless `change` says that there was nothing to do.
async fn change_document(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    change: impl FnOnce(&mut serde_json::Value) -> bool,
) -> Result<bool> {
    let mut tx = pool.begin().await.map_err(internal)?;
    let row: Option<(Uuid, Option<serde_json::Value>)> = sqlx::query_as(
        r#"
        SELECT id, scene_dsl_json FROM video_versions
        WHERE video_id = $1 AND organization_id = $2
        ORDER BY version_num DESC LIMIT 1
        FOR UPDATE
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_optional(&mut *tx)
    .await
    .map_err(internal)?;
    let Some((version_id, Some(mut doc))) = row else {
        return Ok(false);
    };
    if !change(&mut doc) {
        return Ok(false);
    }
    sqlx::query(
        "UPDATE video_versions SET scene_dsl_json = $2, scene_dsl_revision = scene_dsl_revision + 1 WHERE id = $1",
    )
    .bind(version_id)
    .bind(doc)
    .execute(&mut *tx)
    .await
    .map_err(internal)?;
    tx.commit().await.map_err(internal)?;
    Ok(true)
}

/// Puts a finished clip behind a scene, as the shot with this number or as a new last one. Same
/// rules as [`set_scene_motion`].
pub async fn set_scene_clip(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    scene_id: &str,
    shot: usize,
    clip: &BackgroundClip,
) -> Result<bool> {
    change_scene(pool, org, video_id, scene_id, |scene| {
        let first = shot == 0 || scene["background_clip"].is_null();
        if first {
            scene["background_clip"] = json!(clip);
            return;
        }
        if !scene["more_shots"].is_array() {
            scene["more_shots"] = json!([]);
        }
        if let Some(shots) = scene["more_shots"].as_array_mut() {
            let at = (shot - 1).min(MAX_MORE_SHOTS - 1);
            match shots.get_mut(at) {
                Some(old) => *old = json!(clip),
                None => shots.push(json!(clip)),
            }
        }
    })
    .await
}

/// Deletes episodes and what was made for them, and returns the storage keys to remove once the
/// transaction is committed. Refused while an export is running, because its file would arrive later.
pub async fn delete_videos(
    conn: &mut PgConnection,
    org: Uuid,
    video_ids: &[Uuid],
) -> Result<Vec<String>> {
    let exporting: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM jobs WHERE organization_id = $1 AND video_id = ANY($2) AND stage = 'render' AND status IN ('queued', 'running'))",
    )
    .bind(org)
    .bind(video_ids)
    .fetch_one(&mut *conn)
    .await
    .map_err(internal)?;
    if exporting {
        return Err(MotiveboxError::Conflict(
            "an export is running; cancel it or let it finish first".to_string(),
        ));
    }
    let exports: Vec<Uuid> = sqlx::query_scalar(
        "DELETE FROM render_artifacts WHERE organization_id = $1 AND video_id = ANY($2) RETURNING asset_id",
    )
    .bind(org)
    .bind(video_ids)
    .fetch_all(&mut *conn)
    .await
    .map_err(internal)?;
    let narrations: Vec<Option<Uuid>> = sqlx::query_scalar(
        "SELECT voice_asset_id FROM video_versions WHERE organization_id = $1 AND video_id = ANY($2)",
    )
    .bind(org)
    .bind(video_ids)
    .fetch_all(&mut *conn)
    .await
    .map_err(internal)?;
    sqlx::query("DELETE FROM videos WHERE organization_id = $1 AND id = ANY($2)")
        .bind(org)
        .bind(video_ids)
        .execute(&mut *conn)
        .await
        .map_err(internal)?;
    let made_for_them: Vec<Uuid> = exports
        .into_iter()
        .chain(narrations.into_iter().flatten())
        .collect();
    let names: Vec<String> = video_ids.iter().map(Uuid::to_string).collect();
    sqlx::query_scalar(
        // A version in another language shows the same drawings and clips.
        r#"
        DELETE FROM assets
        WHERE organization_id = $1 AND (id = ANY($2) OR metadata_json->>'video_id' = ANY($3))
          AND NOT EXISTS (
              SELECT 1 FROM video_versions v
              WHERE v.organization_id = $1 AND STRPOS(v.scene_dsl_json::TEXT, assets.id::TEXT) > 0
          )
        RETURNING storage_key
        "#,
    )
    .bind(org)
    .bind(made_for_them)
    .bind(names)
    .fetch_all(conn)
    .await
    .map_err(internal)
}

/// Files whose rows are gone. A file that cannot be removed only wastes space, so it is logged.
pub async fn remove_files(storage: &MediaStorage, storage_keys: Vec<String>) {
    for key in storage_keys {
        if let Err(err) = storage.delete(&key).await {
            tracing::warn!(storage_key = %key, error = %err, "could not remove a deleted file");
        }
    }
}

/// Sprites are stored as `{ "expression": "asset uuid" }`; older rows hold an empty array.
pub fn sprite_map(value: &serde_json::Value) -> HashMap<String, Uuid> {
    serde_json::from_value(value.clone()).unwrap_or_default()
}

/// The project's host, or else the first character that has at least one sprite.
pub async fn load_host(pool: &PgPool, org: Uuid, project_id: Uuid) -> Result<Option<HostCast>> {
    let rows: Vec<(Uuid, serde_json::Value)> = sqlx::query_as(
        "SELECT id, approved_sprite_ids_json FROM characters WHERE project_id = $1 AND organization_id = $2 ORDER BY (role = 'host') DESC, created_at ASC",
    )
    .bind(project_id)
    .bind(org)
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    Ok(rows.into_iter().find_map(|(character_id, sprites)| {
        let sprites = sprite_map(&sprites);
        (!sprites.is_empty()).then_some(HostCast {
            character_id,
            sprites,
        })
    }))
}

fn internal(err: sqlx::Error) -> MotiveboxError {
    tracing::error!(error = %err, "production query failed");
    MotiveboxError::Internal("database operation failed".to_string())
}

#[cfg(test)]
mod tests {
    use super::title_from_prompt;

    #[test]
    fn a_prompt_gives_a_short_title() {
        assert_eq!(
            title_from_prompt(" kenapa langit biru? Buat anak SD, 30 detik."),
            "Kenapa langit biru?"
        );
        assert_eq!(title_from_prompt("why cats purr."), "Why cats purr");
        let long = title_from_prompt(&"word ".repeat(40));
        assert!(long.chars().count() <= 70 && long.ends_with("ord"));
        assert_eq!(title_from_prompt("  "), "");
    }
}
