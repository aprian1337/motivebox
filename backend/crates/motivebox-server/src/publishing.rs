//! Reads what an episode is made of and what the project published before, for the check before
//! publishing and for the list of origins that proves its licences.

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::footage::FootageCredit;
use motivebox_core::readiness::{Earlier, Episode, Origin, Origins, Readiness, check};
use motivebox_core::scene_dsl::SceneDocumentV1;
use serde::Serialize;
use serde_json::Value;
use sqlx::types::Json as Stored;
use sqlx::{FromRow, PgPool};
use utoipa::ToSchema;
use uuid::Uuid;

/// How many earlier episodes an episode is compared with, the newest first.
const COMPARED: i64 = 60;

/// Who made a file in an episode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum OriginKind {
    Library,
    Own,
    Ai,
    /// Comes with Motivebox: music in the public domain and the first host.
    Motivebox,
    Unknown,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AssetOrigin {
    pub asset_id: Uuid,
    /// `scene_clip`, `background`, `sprite`, `narration` or `bgm`.
    pub what: String,
    pub origin: OriginKind,
    /// The scenes that show it. Empty for sound, which runs through the whole episode.
    pub scene_ids: Vec<String>,
    pub credit: Option<FootageCredit>,
    /// The name of the creator's own file or of the music, or the model that made it.
    pub name: Option<String>,
    /// Fingerprint of the file, to show later that it is the licensed one.
    pub sha256: String,
    pub added_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
struct AssetRow {
    id: Uuid,
    kind: String,
    bundled: bool,
    sha256: String,
    metadata_json: Value,
    created_at: DateTime<Utc>,
}

impl AssetRow {
    fn credit(&self) -> Option<FootageCredit> {
        serde_json::from_value(self.metadata_json.get("footage")?.clone()).ok()
    }

    fn text(&self, path: &str) -> Option<String> {
        let found = self.metadata_json.pointer(path)?.as_str()?;
        Some(found.to_string())
    }

    fn origin(&self) -> OriginKind {
        if self.bundled {
            OriginKind::Motivebox
        } else if self.credit().is_some() {
            OriginKind::Library
        } else if self.metadata_json.get("own").is_some()
            || self.text("/provider").as_deref() == Some("upload")
        {
            OriginKind::Own
        } else if self.text("/model").is_some() || self.text("/provider").is_some() {
            OriginKind::Ai
        } else {
            OriginKind::Unknown
        }
    }
}

async fn asset_rows(pool: &PgPool, org: Uuid, ids: &[Uuid]) -> Result<Vec<AssetRow>> {
    sqlx::query_as(
        r#"
        SELECT id, kind, bundled, sha256, metadata_json, created_at FROM assets
        WHERE id = ANY($1) AND (organization_id = $2 OR bundled)
        "#,
    )
    .bind(ids)
    .bind(org)
    .fetch_all(pool)
    .await
    .map_err(internal)
}

/// Where everything in the scenes came from, in the order it appears.
pub async fn origins_of(
    pool: &PgPool,
    org: Uuid,
    doc: &SceneDocumentV1,
) -> Result<Vec<AssetOrigin>> {
    let mut order: Vec<(Uuid, Vec<String>)> = Vec::new();
    let mut add = |id: Uuid, scene: Option<&String>| {
        let at = order.iter().position(|(known, _)| *known == id);
        let at = at.unwrap_or_else(|| {
            order.push((id, vec![]));
            order.len() - 1
        });
        if let Some(scene) = scene
            && !order[at].1.contains(scene)
        {
            order[at].1.push(scene.clone());
        }
    };
    for scene in &doc.scenes {
        let id = Some(&scene.scene_id);
        // What a clip or a drawing covers is not in the video.
        if scene.custom.is_some() {
            continue;
        }
        scene.shots().for_each(|shot| add(shot.asset_id, id));
        if scene.background_clip.is_none()
            && let Some(picture) = scene.background_asset_id
        {
            add(picture, id);
        }
        if let Some(host) = &scene.character_layer {
            add(host.sprite_asset_id, id);
        }
    }
    add(doc.audio.narration_asset_id, None);
    if let Some(music) = doc.audio.bgm_asset_id {
        add(music, None);
    }
    let ids: Vec<Uuid> = order.iter().map(|(id, _)| *id).collect();
    let mut rows: HashMap<Uuid, AssetRow> = asset_rows(pool, org, &ids)
        .await?
        .into_iter()
        .map(|row| (row.id, row))
        .collect();
    Ok(order
        .into_iter()
        .filter_map(|(id, scene_ids)| {
            let row = rows.remove(&id)?;
            Some(AssetOrigin {
                asset_id: id,
                origin: row.origin(),
                scene_ids,
                credit: row.credit(),
                name: ["/own/name", "/title", "/character", "/model", "/provider"]
                    .into_iter()
                    .find_map(|path| row.text(path)),
                sha256: row.sha256,
                added_at: row.created_at,
                what: row.kind,
            })
        })
        .collect())
}

fn for_check(rows: Vec<AssetRow>) -> Origins {
    rows.into_iter()
        .filter_map(|row| {
            let origin = match row.origin() {
                OriginKind::Library => {
                    let credit = row.credit()?;
                    Origin::Library(format!("{}:{}", credit.source.as_str(), credit.source_id))
                }
                OriginKind::Own => Origin::Own,
                OriginKind::Ai | OriginKind::Motivebox => Origin::Made,
                OriginKind::Unknown => return None,
            };
            Some((row.id, origin))
        })
        .collect()
}

#[derive(FromRow)]
struct EpisodeRow {
    title: String,
    topic_brief: String,
    accepted_findings: Vec<String>,
    script_text: Option<String>,
    research_json: Option<Value>,
    scene_dsl_json: Option<Stored<SceneDocumentV1>>,
}

#[derive(FromRow)]
struct EarlierRow {
    id: Uuid,
    title: String,
    script_text: String,
    scene_dsl_json: Option<Value>,
}

/// Looks an episode over, next to the other episodes of its project.
pub async fn readiness_of(pool: &PgPool, org: Uuid, video_id: Uuid) -> Result<Readiness> {
    let episode: EpisodeRow = sqlx::query_as(
        r#"
        SELECT v.title, v.topic_brief, v.accepted_findings, n.script_text, n.scene_dsl_json,
               -- A translation and a Short state the facts of the episode they come from.
               COALESCE(n.research_json, (
                   SELECT research_json FROM video_versions
                   WHERE video_id = COALESCE(v.translated_from, v.short_of)
                   ORDER BY version_num DESC LIMIT 1
               )) AS research_json
        FROM videos v
        LEFT JOIN LATERAL (
            SELECT script_text, scene_dsl_json, research_json FROM video_versions
            WHERE video_id = v.id ORDER BY version_num DESC LIMIT 1
        ) n ON TRUE
        WHERE v.id = $1 AND v.organization_id = $2
        "#,
    )
    .bind(video_id)
    .bind(org)
    .fetch_optional(pool)
    .await
    .map_err(internal)?
    .ok_or_else(|| MotiveboxError::NotFound(format!("video {video_id} not found")))?;

    // Versions of the same episode are meant to be alike.
    let earlier: Vec<EarlierRow> = sqlx::query_as(
        r#"
        SELECT o.id, o.title, n.script_text, n.scene_dsl_json
        FROM videos v
        JOIN videos o ON o.project_id = v.project_id AND o.organization_id = v.organization_id
            AND COALESCE(o.translated_from, o.short_of, o.id)
                <> COALESCE(v.translated_from, v.short_of, v.id)
        JOIN LATERAL (
            SELECT script_text, scene_dsl_json FROM video_versions
            WHERE video_id = o.id ORDER BY version_num DESC LIMIT 1
        ) n ON n.script_text <> ''
        WHERE v.id = $1 AND v.organization_id = $2
        ORDER BY o.created_at DESC
        LIMIT $3
        "#,
    )
    .bind(video_id)
    .bind(org)
    .bind(COMPARED)
    .fetch_all(pool)
    .await
    .map_err(internal)?;
    let earlier: Vec<(EarlierRow, Option<SceneDocumentV1>)> = earlier
        .into_iter()
        .map(|mut row| {
            let doc = row.scene_dsl_json.take();
            (row, doc.and_then(|doc| serde_json::from_value(doc).ok()))
        })
        .collect();

    let doc = episode.scene_dsl_json.map(|doc| doc.0);
    let clips: Vec<Uuid> = earlier
        .iter()
        .filter_map(|(_, doc)| doc.as_ref())
        .chain(&doc)
        .flat_map(|doc| &doc.scenes)
        .flat_map(|scene| scene.shots())
        .map(|shot| shot.asset_id)
        .collect();
    let origins = for_check(asset_rows(pool, org, &clips).await?);

    let research = episode.research_json.unwrap_or_default();
    let sources = research["sources"]
        .as_array()
        .map_or(&[][..], Vec::as_slice);
    let notes = std::iter::once(&research["summary"])
        .chain(sources.iter().flat_map(|s| [&s["title"], &s["snippet"]]))
        .filter_map(Value::as_str)
        .collect::<Vec<_>>()
        .join("\n");
    let earlier: Vec<Earlier> = earlier
        .iter()
        .map(|(row, doc)| Earlier {
            id: row.id,
            title: &row.title,
            script: &row.script_text,
            document: doc.as_ref(),
            origins: &origins,
        })
        .collect();
    Ok(check(
        &Episode {
            title: &episode.title,
            topic: &episode.topic_brief,
            script: episode.script_text.as_deref().unwrap_or_default(),
            document: doc.as_ref(),
            source_count: sources.len(),
            notes: &notes,
            origins: &origins,
        },
        &earlier,
        &episode.accepted_findings,
    ))
}

fn internal(err: sqlx::Error) -> MotiveboxError {
    tracing::error!(error = %err, "publishing query failed");
    MotiveboxError::Internal("database operation failed".to_string())
}
