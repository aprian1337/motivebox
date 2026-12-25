use std::fs;
use std::io;
use std::path::Path;
use std::pin::Pin;
use std::sync::Arc;

use axum::body::Bytes;
use chrono::{DateTime, Utc};
use futures_util::stream::{Stream, StreamExt, TryStreamExt};
use motivebox_core::error::{MotiveboxError, Result};
use object_store::aws::AmazonS3Builder;
use object_store::local::LocalFileSystem;
use object_store::path::Path as ObjectPath;
use object_store::{GetOptions, GetRange, ObjectStore, ObjectStoreExt, PutPayload, WriteMultipart};
use secrecy::ExposeSecret;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::config::{AppConfig, DeploymentMode};
use crate::security::HmacSigner;

pub type MediaByteStream =
    Pin<Box<dyn Stream<Item = std::result::Result<Bytes, io::Error>> + Send>>;

/// Dual-mode media storage adapter backed by `object_store`.
/// - Local mode: `LocalFileSystem` + tenant-scoped HMAC-signed `/internal/media/{asset_id}` URLs.
/// - Cloud mode: S3-compatible / Cloudflare R2.
#[derive(Clone)]
pub struct MediaStorage {
    store: Arc<dyn ObjectStore>,
    mode: DeploymentMode,
    internal_base_url: String,
    signer: HmacSigner,
}

#[derive(Debug, Clone)]
pub struct StoredObject {
    pub storage_key: String,
    pub sha256: String,
    pub bytes: usize,
}

impl MediaStorage {
    pub fn from_config(config: &AppConfig, signer: HmacSigner) -> Result<Self> {
        match config.mode {
            DeploymentMode::Local => Self::new_local(
                &config.local_media_dir,
                config.internal_base_url.clone(),
                signer,
            ),
            DeploymentMode::Cloud => {
                let endpoint = config.r2_endpoint.as_deref().ok_or_else(|| {
                    MotiveboxError::Validation("R2_ENDPOINT is required in cloud mode".to_string())
                })?;
                let bucket = config.r2_bucket.as_deref().ok_or_else(|| {
                    MotiveboxError::Validation("R2_BUCKET is required in cloud mode".to_string())
                })?;
                let access_key = config.r2_access_key_id.as_deref().ok_or_else(|| {
                    MotiveboxError::Validation(
                        "R2_ACCESS_KEY_ID is required in cloud mode".to_string(),
                    )
                })?;
                let secret_key = config.r2_secret_access_key.as_ref().ok_or_else(|| {
                    MotiveboxError::Validation(
                        "R2_SECRET_ACCESS_KEY is required in cloud mode".to_string(),
                    )
                })?;

                let s3 = AmazonS3Builder::new()
                    .with_endpoint(endpoint)
                    .with_bucket_name(bucket)
                    .with_region("auto")
                    // One request for each file, which every S3-compatible storage understands.
                    .with_disable_bulk_delete(true)
                    // Only a stand-in on this machine is served without TLS.
                    .with_allow_http(endpoint.starts_with("http://127.0.0.1"))
                    .with_access_key_id(access_key)
                    .with_secret_access_key(secret_key.expose_secret())
                    .build()
                    .map_err(|err| {
                        MotiveboxError::Storage(format!("failed to initialize S3/R2 store: {err}"))
                    })?;

                Ok(Self {
                    store: Arc::new(s3),
                    mode: DeploymentMode::Cloud,
                    internal_base_url: config.internal_base_url.trim_end_matches('/').to_string(),
                    signer,
                })
            }
        }
    }

    pub fn new_local(
        root_dir: &Path,
        internal_base_url: String,
        signer: HmacSigner,
    ) -> Result<Self> {
        fs::create_dir_all(root_dir).map_err(|err| {
            MotiveboxError::Storage(format!(
                "failed to create local media directory '{}': {err}",
                root_dir.display()
            ))
        })?;
        let local = LocalFileSystem::new_with_prefix(root_dir).map_err(|err| {
            MotiveboxError::Storage(format!("failed to initialize LocalFileSystem: {err}"))
        })?;
        Ok(Self {
            store: Arc::new(local),
            mode: DeploymentMode::Local,
            internal_base_url: internal_base_url.trim_end_matches('/').to_string(),
            signer,
        })
    }

    pub async fn put_bytes(&self, storage_key: &str, data: Vec<u8>) -> Result<StoredObject> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        let sha256 = hex::encode(Sha256::digest(&data));
        let bytes = data.len();

        self.store
            .put(&path, PutPayload::from(data))
            .await
            .map_err(|err| MotiveboxError::Storage(format!("put '{storage_key}' failed: {err}")))?;

        Ok(StoredObject {
            storage_key: storage_key.to_string(),
            sha256,
            bytes,
        })
    }

    /// Stores what arrives piece by piece, without holding all of it. Refuses more than `max` bytes.
    pub async fn put_stream(
        &self,
        storage_key: &str,
        mut data: impl Stream<Item = std::result::Result<Bytes, axum::Error>> + Unpin,
        max: usize,
    ) -> Result<StoredObject> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        let failed = |err| MotiveboxError::Storage(format!("put '{storage_key}' failed: {err}"));
        let upload = self.store.put_multipart(&path).await.map_err(failed)?;
        let mut writer = WriteMultipart::new(upload);
        let mut hash = Sha256::new();
        let mut bytes = 0;
        let problem = loop {
            match data.next().await {
                None => break None,
                Some(Ok(chunk)) => {
                    bytes += chunk.len();
                    if bytes > max {
                        break Some(MotiveboxError::Validation(format!(
                            "the file is larger than {} MB",
                            max / 1024 / 1024
                        )));
                    }
                    hash.update(&chunk);
                    // No more than a few parts wait in memory when storage is slower than the sender.
                    if let Err(err) = writer.wait_for_capacity(2).await {
                        break Some(failed(err));
                    }
                    writer.put(chunk);
                }
                Some(Err(err)) => {
                    break Some(MotiveboxError::Validation(format!(
                        "the upload stopped halfway: {err}"
                    )));
                }
            }
        };
        if let Some(problem) = problem {
            if let Err(err) = writer.abort().await {
                tracing::warn!(storage_key, error = %err, "could not clean up an upload");
            }
            return Err(problem);
        }
        writer.finish().await.map_err(failed)?;
        Ok(StoredObject {
            storage_key: storage_key.to_string(),
            sha256: hex::encode(hash.finalize()),
            bytes,
        })
    }

    pub async fn get_bytes(&self, storage_key: &str) -> Result<Vec<u8>> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        let result = self
            .store
            .get(&path)
            .await
            .map_err(|err| map_store_error(storage_key, err))?;
        let bytes = result.bytes().await.map_err(|err| {
            MotiveboxError::Storage(format!("read '{storage_key}' failed: {err}"))
        })?;
        Ok(bytes.to_vec())
    }

    pub async fn exists(&self, storage_key: &str) -> Result<bool> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        match self.store.head(&path).await {
            Ok(_) => Ok(true),
            Err(object_store::Error::NotFound { .. }) => Ok(false),
            Err(err) => Err(map_store_error(storage_key, err)),
        }
    }

    /// Removes an object. One that is already gone counts as removed.
    pub async fn delete(&self, storage_key: &str) -> Result<()> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        match self.store.delete(&path).await {
            Ok(()) | Err(object_store::Error::NotFound { .. }) => Ok(()),
            Err(err) => Err(map_store_error(storage_key, err)),
        }
    }

    /// When the newest object under a prefix was stored.
    pub async fn newest(&self, prefix: &str) -> Result<Option<DateTime<Utc>>> {
        self.store
            .list(Some(&ObjectPath::from(prefix)))
            .map_ok(|object| object.last_modified)
            .try_fold(None, |newest, at| async move { Ok(newest.max(Some(at))) })
            .await
            .map_err(|err| map_store_error(prefix, err))
    }

    /// Streams object bytes directly without buffering large exports into RAM.
    pub async fn get_stream(&self, storage_key: &str) -> Result<MediaByteStream> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        let result = self
            .store
            .get(&path)
            .await
            .map_err(|err| map_store_error(storage_key, err))?;
        let stream = result
            .into_stream()
            .map_err(|err| io::Error::other(err.to_string()));
        Ok(Box::pin(stream))
    }

    /// Streams part of an object, so players can seek without downloading the whole file.
    pub async fn get_range_stream(
        &self,
        storage_key: &str,
        range: std::ops::Range<u64>,
    ) -> Result<MediaByteStream> {
        let path = ObjectPath::parse(storage_key).map_err(|err| {
            MotiveboxError::Storage(format!("invalid storage key '{storage_key}': {err}"))
        })?;
        let options = GetOptions {
            range: Some(GetRange::Bounded(range)),
            ..Default::default()
        };
        let result = self
            .store
            .get_opts(&path, options)
            .await
            .map_err(|err| map_store_error(storage_key, err))?;
        let stream = result
            .into_stream()
            .map_err(|err| io::Error::other(err.to_string()));
        Ok(Box::pin(stream))
    }

    /// Signed same-origin path for the Studio UI, which proxies `/internal` to this server.
    /// Expiry is rounded to the hour so repeated reads return the same URL and players keep
    /// their buffered media.
    pub fn signed_media_path(&self, organization_id: Uuid, asset_id: Uuid) -> String {
        let exp = (Utc::now().timestamp() / 3600 + 13) * 3600;
        let sig = self
            .signer
            .sign_media_token("GET", organization_id, asset_id, exp);
        format!("/internal/media/{asset_id}?org={organization_id}&exp={exp}&sig={sig}")
    }

    /// Generates a short-lived tenant-scoped signed URL for the renderer or Studio UI.
    pub fn signed_media_url(
        &self,
        method: &str,
        organization_id: Uuid,
        asset_id: Uuid,
        ttl_seconds: i64,
    ) -> String {
        let exp = Utc::now().timestamp() + ttl_seconds.max(10);
        let sig = self
            .signer
            .sign_media_token(method, organization_id, asset_id, exp);
        format!(
            "{}/internal/media/{}?org={}&exp={}&sig={}",
            self.internal_base_url, asset_id, organization_id, exp, sig
        )
    }

    pub fn mode(&self) -> DeploymentMode {
        self.mode
    }
}

fn map_store_error(storage_key: &str, err: object_store::Error) -> MotiveboxError {
    match err {
        object_store::Error::NotFound { .. } => {
            MotiveboxError::NotFound(format!("media object '{storage_key}' not found"))
        }
        other => MotiveboxError::Storage(format!("storage error for '{storage_key}': {other}")),
    }
}

#[cfg(test)]
mod tests {
    use secrecy::SecretString;
    use tempfile::TempDir;

    use super::*;

    #[tokio::test]
    async fn local_storage_round_trips_bytes_streams_and_classifies_not_found() {
        let dir = TempDir::new().expect("tempdir");
        let signer = HmacSigner::new(SecretString::from("test-key"));
        let storage = MediaStorage::new_local(
            dir.path(),
            "http://motivebox-server:8080".to_string(),
            signer,
        )
        .expect("local storage");

        let payload = b"motivebox-phase0-audio-bytes".to_vec();
        let stored = storage
            .put_bytes("org1/assets/test.mp3", payload.clone())
            .await
            .expect("put_bytes");

        assert_eq!(stored.bytes, payload.len());
        assert_eq!(stored.sha256.len(), 64);

        let loaded = storage
            .get_bytes("org1/assets/test.mp3")
            .await
            .expect("get_bytes");
        assert_eq!(loaded, payload);

        let mut stream = storage
            .get_stream("org1/assets/test.mp3")
            .await
            .expect("get_stream");
        let mut collected = Vec::new();
        while let Some(chunk) = stream.next().await {
            collected.extend_from_slice(&chunk.expect("stream chunk"));
        }
        assert_eq!(collected, payload);

        let missing = storage.get_bytes("org1/assets/does-not-exist.mp3").await;
        assert!(matches!(missing, Err(MotiveboxError::NotFound(_))));

        for _ in 0..2 {
            storage
                .delete("org1/assets/test.mp3")
                .await
                .expect("delete");
        }
        let deleted = storage.get_bytes("org1/assets/test.mp3").await;
        assert!(matches!(deleted, Err(MotiveboxError::NotFound(_))));
    }
}
