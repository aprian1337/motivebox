#!/usr/bin/env bash
# Replaces the local database and media with a backup. Stop motivebox-server first.
#   bash scripts/restore-local.sh [--database-only] <backup_dir>
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib/local-stack.sh"

FILES=(motivebox.sql media.tar.gz)
if [ "${1:-}" = "--database-only" ]; then
  FILES=(motivebox.sql)
  shift
fi
if [ $# -lt 1 ]; then
  echo "Usage: bash scripts/restore-local.sh [--database-only] <backup_dir>" >&2
  exit 1
fi
BACKUP_DIR="$(cd "$1" && pwd)"
for file in "${FILES[@]}"; do
  if [ ! -f "$BACKUP_DIR/$file" ]; then
    echo "Not a complete backup: $BACKUP_DIR/$file is missing." >&2
    exit 1
  fi
done
# Reads the whole archive before anything is replaced.
[ ${#FILES[@]} -eq 1 ] || tar tzf "$BACKUP_DIR/media.tar.gz" > /dev/null

echo "[1/2] Restoring the database..."
# One transaction: a broken dump leaves the current database as it is.
# Roles belong to the server, not the database, so a dump grants rights to one a new server lacks.
{
  cat << 'SQL'
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'motivebox_tenant') THEN
    CREATE ROLE motivebox_tenant NOLOGIN;
  END IF;
  IF NOT pg_has_role(current_user, 'motivebox_tenant', 'SET') THEN
    EXECUTE format('GRANT motivebox_tenant TO %I', current_user);
  END IF;
END $$;
-- Tables that are newer than the copy would stand in the way of the update that makes them.
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO PUBLIC;
SQL
  cat "$BACKUP_DIR/motivebox.sql"
} | pg_client psql --quiet --single-transaction --set ON_ERROR_STOP=1 --output /dev/null

echo "[2/2] Restoring media..."
if [ ${#FILES[@]} -eq 1 ]; then
  echo "Skipped."
elif media_in_docker; then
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
