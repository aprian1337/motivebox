#!/usr/bin/env bash
# Saves the database and all media of a local Motivebox to one folder.
#   bash scripts/backup-local.sh [--database-only] [backup_dir]
# --database-only is for cloud mode, where the files are in R2.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib/local-stack.sh"

WITH_MEDIA=true
if [ "${1:-}" = "--database-only" ]; then
  WITH_MEDIA=false
  shift
fi
BACKUP_DIR="${1:-$ROOT_DIR/backups/$(date -u +%Y%m%dT%H%M%SZ)}"
mkdir -p "$BACKUP_DIR"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"

echo "[1/2] Saving the database..."
# Written under another name first, so a failed dump never looks like a backup.
pg_client pg_dump --clean --if-exists --no-owner > "$BACKUP_DIR/motivebox.sql.partial"
mv "$BACKUP_DIR/motivebox.sql.partial" "$BACKUP_DIR/motivebox.sql"

echo "[2/2] Saving media..."
if [ "$WITH_MEDIA" = false ]; then
  echo "Skipped."
elif media_in_docker; then
  docker run --rm -v "$MEDIA_VOLUME:/data/media:ro" -v "$BACKUP_DIR:/backup" alpine \
    tar czf /backup/media.tar.gz -C /data/media .
elif [ -d "$MEDIA_DIR" ]; then
  tar czf "$BACKUP_DIR/media.tar.gz" -C "$MEDIA_DIR" .
else
  echo "No media found in $MEDIA_DIR." >&2
  exit 1
fi

echo "Backup written to $BACKUP_DIR"
