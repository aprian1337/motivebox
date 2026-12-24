#!/usr/bin/env bash
# Puts Motivebox on this Linux server and starts it, or updates the one that is here.
#   bash scripts/install-server.sh
# It asks for what only you know, makes every other secret itself and writes both to .env.cloud.
# Set the same names in the environment to answer without being asked.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ENV_FILE=.env.cloud

[ "$(id -u)" = 0 ] || { echo "Run this as root: sudo bash scripts/install-server.sh" >&2; exit 1; }

if ! command -v docker >/dev/null; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
fi

saved() { sed -n "s/^$1=//p" "$ENV_FILE" | sed 's/^[[:space:]]*#.*//; s/[[:space:]][[:space:]]*#.*//; s/[[:space:]]*$//' | tail -1; }
save() {
  local rest
  [ "$(saved "$1")" != "$2" ] || return 0
  rest="$(grep -v "^$1=" "$ENV_FILE" || true)"
  printf '%s\n%s=%s\n' "$rest" "$1" "$2" > "$ENV_FILE"
}
# ask NAME "Question" [secret]: keeps an answer from an earlier run.
ask() {
  local value="${!1:-}"
  [ -n "$value" ] || value="$(saved "$1")"
  while [ -z "$value" ]; do
    if [ "${3:-}" = secret ]; then
      read -rsp "$2: " value && echo
    else
      read -rp "$2: " value
    fi
  done
  save "$1" "$value"
}
# make NAME bytes format: never replaces a secret that is already in use.
make() { [ -n "$(saved "$1")" ] || save "$1" "$(openssl rand "-$3" "$2")"; }

umask 077
[ -f "$ENV_FILE" ] || cp .env.cloud.example "$ENV_FILE"
chmod 600 "$ENV_FILE"
ask APP_DOMAIN "Address of Studio, for example studio.example.com"
ask ADMIN_DOMAIN "Address of the console, for example ops.example.com"
ask R2_ENDPOINT "R2 endpoint, https://<account id>.r2.cloudflarestorage.com"
ask R2_BUCKET "R2 bucket"
ask R2_ACCESS_KEY_ID "R2 access key id"
ask R2_SECRET_ACCESS_KEY "R2 secret access key (not shown)" secret
ask OPENROUTER_API_KEY "OpenRouter API key (not shown)" secret
ask OPERATOR_EMAIL "Your email, for the console"
make POSTGRES_PASSWORD 32 hex
make MEDIA_SIGNING_SECRET 32 hex
make RENDERER_HMAC_SECRET 32 hex
make VAULT_KEY 32 base64

compose() { docker compose --env-file "$ENV_FILE" -f docker-compose.cloud.yml "$@"; }
echo "Building and starting. The first time takes 10 to 20 minutes..."
compose up -d --build

for _ in $(seq 60); do
  compose exec -T motivebox-server curl -fsS http://127.0.0.1:8080/health >/dev/null 2>&1 && ready=yes && break
  sleep 2
done
if [ -z "${ready:-}" ]; then
  compose logs --tail 40 motivebox-server >&2
  echo "The server did not start. The lines above say why." >&2
  exit 1
fi

cat > /etc/cron.daily/motivebox-backup <<CRON
#!/bin/sh
cd "$PWD" && bash scripts/backup-local.sh --database-only && find backups -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -r {} +
CRON
chmod 755 /etc/cron.daily/motivebox-backup

echo
echo "Studio:  https://$(saved APP_DOMAIN)"
echo "Console: https://$(saved ADMIN_DOMAIN)"
echo "The database is saved every day in $PWD/backups. Copy that folder, and VAULT_KEY from $ENV_FILE, to another place."
if [ -z "$(saved INSTALLED)" ]; then
  save INSTALLED yes
  echo "Set up your operator account:"
  compose exec -T motivebox-server motivebox-server admin-link --email "$(saved OPERATOR_EMAIL)" --name Operator
fi
