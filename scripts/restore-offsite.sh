#!/usr/bin/env bash
# Brings the database back from a copy in the R2 bucket, for example on a new server.
#   bash scripts/restore-offsite.sh <day of the month, 01 to 31>
# What is there now is saved in backups/ first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source scripts/lib/compose.sh
umask 077

if [[ ! "${1:-}" =~ ^(0[1-9]|[12][0-9]|3[01])$ ]]; then
  echo "Usage: bash scripts/restore-offsite.sh <day of the month, 01 to 31>" >&2
  exit 1
fi
folder="$(mktemp -d)"
trap 'rm -rf "$folder"' EXIT

# In a container of its own, so it also works while the server cannot start.
compose run --rm --no-deps -T motivebox-server backup-get --day "$1" < /dev/null |
  gzip -d > "$folder/motivebox.sql"

bash scripts/backup-local.sh --database-only
# The server comes back whatever happens. A broken copy leaves the database as it was.
trap 'rm -rf "$folder"; compose start motivebox-server' EXIT
compose stop motivebox-server
bash scripts/restore-local.sh --database-only "$folder"
