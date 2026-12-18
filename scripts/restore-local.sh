#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: bash scripts/restore-local.sh <backup_dir>" >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$(cd "$1" && pwd)"
PG_CONTAINER="${MOTIVEBOX_PG_CONTAINER:-motivebox-postgres}"
MEDIA_VOLUME="${MOTIVEBOX_MEDIA_VOLUME:-motivebox_motivebox_media_data}"

if [ ! -f "$BACKUP_DIR/motivebox.sql" ]; then
  echo "Missing $BACKUP_DIR/motivebox.sql" >&2
  exit 1
fi

echo "[1/2] Restoring PostgreSQL database into $PG_CONTAINER..."
docker exec -i "$PG_CONTAINER" psql -U motivebox -d motivebox < "$BACKUP_DIR/motivebox.sql"

if [ -f "$BACKUP_DIR/media.tar.gz" ]; then
  echo "[2/2] Restoring media storage..."
  if docker volume inspect "$MEDIA_VOLUME" >/dev/null 2>&1; then
    docker run --rm -v "$MEDIA_VOLUME:/data/media" -v "$BACKUP_DIR:/backup:ro" alpine \
      sh -c "rm -rf /data/media/* && tar xzf /backup/media.tar.gz -C /data/media"
  else
    mkdir -p "$ROOT_DIR/data/media"
    tar xzf "$BACKUP_DIR/media.tar.gz" -C "$ROOT_DIR/data/media"
  fi
else
  echo "[2/2] No media.tar.gz found in $BACKUP_DIR; skipping media restore."
fi

echo "Restore complete from $BACKUP_DIR"
