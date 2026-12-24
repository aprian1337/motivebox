//! Registers the music and host sprites shipped in `assets/` so scene documents can reference
//! them like any other owned asset. Without this every export using the default score was
//! rejected for pointing at an asset that did not exist.

use std::path::Path;

use motivebox_core::domain::{AssetKind, LOCAL_ORGANIZATION_ID};
use motivebox_core::error::{MotiveboxError, Result};
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use tracing::{info, warn};
use uuid::Uuid;

use crate::storage::MediaStorage;

/// First bundled score, used until an episode picks another.
pub const DEFAULT_BGM_ASSET_ID: Uuid = Uuid::from_u128(0x01950100_0000_7000_8000_000000000011);

/// The starter host's sprite for each expression, matching `assets/cast/raka-*.svg`.
pub const RAKA_SPRITES: [(&str, Uuid); 4] = [
    (
        "explaining",
        Uuid::from_u128(0x01950100_0000_7000_8000_000000000021),
    ),
    (
        "neutral",
        Uuid::from_u128(0x01950100_0000_7000_8000_000000000022),
    ),
    (
        "curious",
        Uuid::from_u128(0x01950100_0000_7000_8000_000000000023),
    ),
    (
        "surprised",
        Uuid::from_u128(0x01950100_0000_7000_8000_000000000024),
    ),
];

#[derive(Debug, Deserialize)]
struct AudioCatalog {
    bgm: Vec<BgmEntry>,
}

#[derive(Debug, Deserialize)]
struct BgmEntry {
    asset_id: Uuid,
    title: String,
    file: String,
    duration_sec: u32,
}

/// Idempotent: assets already registered are left untouched.
pub async fn register(pool: &PgPool, storage: &MediaStorage, assets_dir: &Path) -> Result<()> {
    let catalog_path = assets_dir.join("audio/catalog.json");
    let raw = match tokio::fs::read(&catalog_path).await {
        Ok(raw) => raw,
        Err(err) => {
            warn!(
                path = %catalog_path.display(),
                error = %err,
                "bundled assets not found; default music and host sprites are unavailable (set MOTIVEBOX_ASSETS_DIR)"
            );
            return Ok(());
        }
    };
    let catalog: AudioCatalog = serde_json::from_slice(&raw)
        .map_err(|err| MotiveboxError::Validation(format!("invalid audio catalog: {err}")))?;

    let mut added = 0;
    for track in catalog.bgm {
        let path = assets_dir.join("audio").join(&track.file);
        let meta = json!({ "title": track.title, "duration_ms": track.duration_sec * 1000 });
        added += register_one(
            pool,
            storage,
            track.asset_id,
            AssetKind::Bgm,
            &path,
            "audio/mpeg",
            meta,
        )
        .await?;
    }
    for (expression, asset_id) in RAKA_SPRITES {
        let path = assets_dir.join(format!("cast/raka-{expression}.svg"));
        let meta = json!({ "character": "Raka", "expression": expression });
        added += register_one(
            pool,
            storage,
            asset_id,
            AssetKind::Sprite,
            &path,
            "image/svg+xml",
            meta,
        )
        .await?;
    }
    if added > 0 {
        info!(added, "registered bundled assets");
    }
    Ok(())
}

async fn register_one(
    pool: &PgPool,
    storage: &MediaStorage,
    asset_id: Uuid,
    kind: AssetKind,
    path: &Path,
    mime_type: &str,
    metadata: serde_json::Value,
) -> Result<u64> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM assets WHERE id = $1)")
        .bind(asset_id)
        .fetch_one(pool)
        .await
        .map_err(|err| MotiveboxError::Internal(format!("failed to check asset: {err}")))?;
    let extension = path.extension().and_then(|e| e.to_str()).unwrap_or("bin");
    let key = format!("{LOCAL_ORGANIZATION_ID}/bundled/{asset_id}.{extension}");
    // The database can outlive the files, for instance after moving to another bucket.
    if exists && storage.exists(&key).await? {
        return Ok(0);
    }
    let bytes = tokio::fs::read(path).await.map_err(|err| {
        MotiveboxError::Storage(format!(
            "cannot read bundled asset '{}': {err}",
            path.display()
        ))
    })?;
    let stored = storage.put_bytes(&key, bytes).await?;
    let inserted = sqlx::query(
        r#"
        INSERT INTO assets (id, organization_id, kind, storage_key, mime_type, sha256, bytes, metadata_json, bundled)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
        ON CONFLICT (id) DO NOTHING
        "#,
    )
    .bind(asset_id)
    .bind(LOCAL_ORGANIZATION_ID)
    .bind(kind.as_str())
    .bind(&stored.storage_key)
    .bind(mime_type)
    .bind(&stored.sha256)
    .bind(stored.bytes as i64)
    .bind(metadata)
    .execute(pool)
    .await
    .map_err(|err| MotiveboxError::Internal(format!("failed to register asset: {err}")))?;
    Ok(inserted.rows_affected())
}
