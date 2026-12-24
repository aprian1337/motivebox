#!/usr/bin/env bash
# Replaces the local database and media with a backup. Stop motivebox-server first.
#   bash scripts/restore-local.sh <backup_dir>
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib/local-stack.sh"

if [ $# -lt 1 ]; then
  echo "Usage: bash scripts/restore-local.sh <backup_dir>" >&2
  exit 1
fi
BACKUP_DIR="$(cd "$1" && pwd)"
for file in motivebox.sql media.tar.gz; do
  if [ ! -f "$BACKUP_DIR/$file" ]; then
    echo "Not a complete backup: $BACKUP_DIR/$file is missing." >&2
    exit 1
  fi
done
# Reads the whole archive before anything is replaced.
tar tzf "$BACKUP_DIR/media.tar.gz" > /dev/null

echo "[1/2] Restoring the database..."
# One transaction: a broken dump leaves the current database as it is.
pg_client psql --quiet --single-transaction --set ON_ERROR_STOP=1 --output /dev/null \
  < "$BACKUP_DIR/motivebox.sql"

echo "[2/2] Restoring media..."
if media_in_docker; then
  docker run --rm -v "$MEDIA_VOLUME:/data/media" -v "$BACKUP_DIR:/backup:ro" alpine \
    sh -c "find /data/media -mindepth 1 -delete && tar xzf /backup/media.tar.gz -C /data/media"
else
  # Kept next to the restored folder until the person deletes it.
  if [ -d "$MEDIA_DIR" ] && [ -n "$(ls -A "$MEDIA_DIR")" ]; then
    PREVIOUS="${MEDIA_DIR%/}.before-restore-$(date -u +%Y%m%dT%H%M%SZ)"
    mv "$MEDIA_DIR" "$PREVIOUS"
    echo "The media that was there is now in $PREVIOUS"
  fi
  mkdir -p "$MEDIA_DIR"
  tar xzf "$BACKUP_DIR/media.tar.gz" -C "$MEDIA_DIR"
fi

echo "Restored from $BACKUP_DIR"
