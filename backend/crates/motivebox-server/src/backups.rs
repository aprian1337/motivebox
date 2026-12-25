//! Copies of the database in the bucket, beside the files. `scripts/backup-offsite.sh` makes one
//! every day. Each day of the month has one name, so a copy replaces the one of a month before.

use std::io;

use futures_util::stream;
use motivebox_core::error::{MotiveboxError, Result};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};

use crate::storage::MediaStorage;

pub const PREFIX: &str = "backups";
const MAX_BYTES: usize = 20 * 1024 * 1024 * 1024;
const CHUNK: usize = 256 * 1024;

fn key(day: u32) -> String {
    format!("{PREFIX}/database-{day:02}.sql.gz")
}

/// Stores what `from` gives. An empty copy is refused, because it would replace a good one.
pub async fn put(
    storage: &MediaStorage,
    day: u32,
    mut from: impl AsyncRead + Unpin,
) -> Result<usize> {
    let mut first = vec![0; CHUNK];
    let length = from.read(&mut first).await.map_err(unreadable)?;
    if length == 0 {
        return Err(MotiveboxError::Validation("the copy is empty".to_string()));
    }
    first.truncate(length);
    let chunks = stream::unfold((Some(first), from), |(first, mut from)| async move {
        if let Some(first) = first {
            return Some((Ok(first.into()), (None, from)));
        }
        let mut chunk = vec![0; CHUNK];
        match from.read(&mut chunk).await {
            Ok(0) => None,
            Ok(length) => {
                chunk.truncate(length);
                Some((Ok(chunk.into()), (None, from)))
            }
            Err(err) => Some((Err(axum::Error::new(err)), (None, from))),
        }
    });
    let stored = storage
        .put_stream(&key(day), Box::pin(chunks), MAX_BYTES)
        .await?;
    Ok(stored.bytes)
}

pub async fn get(storage: &MediaStorage, day: u32, mut to: impl AsyncWrite + Unpin) -> Result<()> {
    use futures_util::TryStreamExt;
    let mut chunks = storage.get_stream(&key(day)).await?;
    while let Some(chunk) = chunks.try_next().await.map_err(unreadable)? {
        to.write_all(&chunk).await.map_err(unreadable)?;
    }
    to.flush().await.map_err(unreadable)
}

fn unreadable(err: io::Error) -> MotiveboxError {
    MotiveboxError::Storage(format!("the copy stopped halfway: {err}"))
}

#[cfg(test)]
mod tests {
    use secrecy::SecretString;

    use super::*;
    use crate::security::HmacSigner;

    #[tokio::test]
    async fn a_copy_comes_back_as_it_was_and_an_empty_one_replaces_nothing() {
        let dir = tempfile::TempDir::new().expect("a folder");
        let signer = HmacSigner::new(SecretString::from("test-key"));
        let storage = MediaStorage::new_local(dir.path(), "http://server".to_string(), signer)
            .expect("storage");
        assert!(storage.newest(PREFIX).await.expect("a listing").is_none());

        let dump: Vec<u8> = (0..CHUNK * 3 + 7).map(|i| i as u8).collect();
        assert_eq!(
            put(&storage, 7, &dump[..]).await.expect("stored"),
            dump.len()
        );
        assert!(put(&storage, 7, &[][..]).await.is_err());

        let mut back = Vec::new();
        get(&storage, 7, &mut back).await.expect("read");
        assert!(back == dump, "the copy changed");
        assert!(get(&storage, 8, &mut back).await.is_err());
        assert!(storage.newest(PREFIX).await.expect("a listing").is_some());
    }
}
