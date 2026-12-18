#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${1:-$ROOT_DIR/backups/$STAMP}"
PG_CONTAINER="${MOTIVEBOX_PG_CONTAINER:-motivebox-postgres}"
MEDIA_VOLUME="${MOTIVEBOX_MEDIA_VOLUME:-motivebox_motivebox_media_data}"

mkdir -p "$BACKUP_DIR"

echo "[1/2] Dumping PostgreSQL database from $PG_CONTAINER..."
docker exec "$PG_CONTAINER" pg_dump -U motivebox -d motivebox --clean --if-exists > "$BACKUP_DIR/motivebox.sql"

echo "[2/2] Archiving media storage..."
if docker volume inspect "$MEDIA_VOLUME" >/dev/null 2>&1; then
  docker run --rm -v "$MEDIA_VOLUME:/data/media:ro" -v "$BACKUP_DIR:/backup" alpine \
    tar czf /backup/media.tar.gz -C /data/media .
elif [ -d "$ROOT_DIR/data/media" ]; then
  tar czf "$BACKUP_DIR/media.tar.gz" -C "$ROOT_DIR/data/media" .
else
  echo "No media volume ($MEDIA_VOLUME) or ./data/media directory found; skipping media archive."
fi

echo "Backup written to $BACKUP_DIR"
