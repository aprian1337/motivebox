//! Remembers how creators change what was generated. Nothing acts on this yet: it is the record
//! that suggestions to a Project Identity will be made from.

use std::collections::BTreeMap;

use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::scene_dsl::SceneDocumentV1;
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

/// The choices worth learning from, by name. Scene fields carry their scene.
fn choices(doc: &SceneDocumentV1) -> BTreeMap<String, Value> {
    let mut out = BTreeMap::new();
    if let Value::Object(style) = json!(doc.style_tokens) {
        for (name, value) in style {
            out.insert(format!("style.{name}"), value);
        }
    }
    out.insert(
        "captions.max_words_per_chunk".into(),
        json!(doc.captions.max_words_per_chunk),
    );
    out.insert("captions.style".into(), json!(doc.captions.style));
    out.insert("captions.position".into(), json!(doc.captions.position));
    out.insert(
        "captions.font_scale_pct".into(),
        json!(doc.captions.font_scale_pct),
    );
    out.insert("audio.bgm_asset_id".into(), json!(doc.audio.bgm_asset_id));
    for scene in &doc.scenes {
        let id = &scene.scene_id;
        out.insert(format!("scene.template:{id}"), json!(scene.template));
        out.insert(
            format!("scene.headline:{id}"),
            json!(scene.overlay.as_ref().and_then(|o| o.headline.as_ref())),
        );
        out.insert(format!("scene.camera:{id}"), json!(scene.camera_motion));
        out.insert(
            format!("scene.transition:{id}"),
            json!(scene.transition_out),
        );
    }
    out
}

/// Only choices present on both sides count: an added or removed scene is not an edit of a value.
fn changes(before: &SceneDocumentV1, after: &SceneDocumentV1) -> Vec<(String, Value, Value)> {
    let mut old = choices(before);
    choices(after)
        .into_iter()
        .filter_map(|(field, new)| {
            let old = old.remove(&field)?;
            (old != new).then_some((field, old, new))
        })
        .collect()
}

pub async fn record_scene_edits(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    before: &SceneDocumentV1,
    after: &SceneDocumentV1,
) -> Result<()> {
    for (field, old, new) in changes(before, after) {
        record(pool, org, video_id, &field, &old, &new).await?;
    }
    Ok(())
}

/// Keeps the first `before`, so a row always says what was generated and what it became.
pub async fn record(
    pool: &PgPool,
    org: Uuid,
    video_id: Uuid,
    field: &str,
    before: &Value,
    after: &Value,
) -> Result<()> {
    sqlx::query(
        r#"
        INSERT INTO creative_learning_events (
            id, organization_id, project_id, video_id, field, before_json, after_json
        )
        SELECT $1, organization_id, project_id, id, $4, $5, $6
        FROM videos WHERE id = $3 AND organization_id = $2
        ON CONFLICT (video_id, field)
        DO UPDATE SET after_json = EXCLUDED.after_json, updated_at = NOW()
        "#,
    )
    .bind(Uuid::now_v7())
    .bind(org)
    .bind(video_id)
    .bind(field)
    .bind(before)
    .bind(after)
    .execute(pool)
    .await
    .map_err(internal)?;
    // Changed back to what it was: nothing to learn.
    sqlx::query(
        "DELETE FROM creative_learning_events WHERE video_id = $1 AND field = $2 AND before_json = after_json",
    )
    .bind(video_id)
    .bind(field)
    .execute(pool)
    .await
    .map_err(internal)?;
    Ok(())
}

/// Drops what was learned about a value that has just been generated again.
pub async fn forget(pool: &PgPool, org: Uuid, video_id: Uuid, field_prefix: &str) -> Result<()> {
    sqlx::query(
        "DELETE FROM creative_learning_events WHERE video_id = $1 AND organization_id = $2 AND starts_with(field, $3)",
    )
    .bind(video_id)
    .bind(org)
    .bind(field_prefix)
    .execute(pool)
    .await
    .map_err(internal)?;
    Ok(())
}

fn internal(err: sqlx::Error) -> MotiveboxError {
    MotiveboxError::Internal(format!("could not record a creative edit: {err}"))
}
