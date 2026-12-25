#!/usr/bin/env bash
# Saves the database of a Motivebox in the cloud, here and in the R2 bucket. Runs every day.
#   bash scripts/backup-offsite.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source scripts/lib/compose.sh
umask 077

folder="backups/$(date -u +%Y%m%dT%H%M%SZ)"
bash scripts/backup-local.sh --database-only "$folder"
find backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -r {} +

# Each day of the month has its own name, so a copy replaces the one of a month before.
day="$(date -u +%d)"
gzip -c "$folder/motivebox.sql" | compose exec -T motivebox-server motivebox-server backup-put --day "$day"
# Read back, because a copy nobody can open is not one.
compose exec -T motivebox-server motivebox-server backup-get --day "$day" < /dev/null |
  gzip -d | cmp - "$folder/motivebox.sql"
echo "The copy of day $day is in the bucket."
