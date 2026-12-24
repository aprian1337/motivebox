//! Reads and writes the current production state of a video: its latest `video_versions` row.

use std::collections::{HashMap, HashSet};

use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::scene_dsl::{
    MotionElement, SceneDocumentV1, SceneValidationContext, StyleTokens, VisualStylePreset,
};
use motivebox_core::scene_planner::HostCast;
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

#[derive(Debug, Clone, FromRow)]
pub struct VideoVersionRow {
    pub id: Uuid,
    pub version_num: i32,
    pub research_json: Option<serde_json::Value>,
    pub hook_options_json: serde_json::Value,
    pub script_text: Option<String>,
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
    pub style_bible_json: serde_json::Value,
    pub voice_bible_json: serde_json::Value,
    pub storytelling_bible_json: serde_json::Value,
}

impl VideoContext {
    pub fn language_name(&self) -> &str {
        match self.language.as_str() {
            "id" => "Bahasa Indonesia",
            "en" => "English",
            other => other,
        }
    }

    pub fn tone_rules(&self) -> &str {
        self.storytelling_bible_json
            .get("tone_rules")
            .and_then(|v| v.as_str())
            .unwrap_or("Natural, conversational, factual. No clickbait.")
    }

    pub fn style_tokens(&self) -> StyleTokens {
        serde_json::from_value(self.style_bible_json.clone())
            .unwrap_or_else(|_| default_style_tokens())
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
    }
}

pub async fn load_context(pool: &PgPool, org: Uuid, video_id: Uuid) -> Result<VideoContext> {
    sqlx::query_as(
        r#"
        SELECT v.project_id, v.identity_version_id, v.title, v.topic_brief, v.aspect_ratio,
               v.target_duration_sec, p.language,
               i.style_bible_json, i.voice_bible_json, i.storytelling_bible_json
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

pub async fn latest_version(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
) -> Result<Option<VideoVersionRow>> {
    sqlx::query_as(
        r#"
        SELECT id, version_num, research_json, hook_options_json, script_text, voice_asset_id,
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

pub fn script_hash(script: &str) -> String {
    hex::encode(Sha256::digest(script.trim()))
}

/// Whether the narration was recorded from exactly this script.
pub async fn narration_matches(
    pool: &PgPool,
    org: Uuid,
    asset_id: Uuid,
    script: &str,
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
        .is_some_and(|hash| hash == script_hash(script)))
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
    let owned: Vec<Uuid> =
        sqlx::query_scalar("SELECT id FROM assets WHERE organization_id = $1 AND id = ANY($2)")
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
    let scene = doc
        .get_mut("scenes")
        .and_then(|s| s.as_array_mut())
        .and_then(|scenes| {
            scenes
                .iter_mut()
                .find(|s| s.get("scene_id").and_then(|v| v.as_str()) == Some(scene_id))
        });
    let Some(scene) = scene else {
        return Ok(false);
    };
    scene["motion_elements"] = json!(elements);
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

/// Sprites are stored as `{ "expression": "asset uuid" }`; older rows hold an empty array.
pub fn sprite_map(value: &serde_json::Value) -> HashMap<String, Uuid> {
    serde_json::from_value(value.clone()).unwrap_or_default()
}

/// The first character in the project that has at least one sprite.
pub async fn load_host(pool: &PgPool, org: Uuid, project_id: Uuid) -> Result<Option<HostCast>> {
    let rows: Vec<(Uuid, serde_json::Value)> = sqlx::query_as(
        "SELECT id, approved_sprite_ids_json FROM characters WHERE project_id = $1 AND organization_id = $2 ORDER BY created_at ASC",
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
