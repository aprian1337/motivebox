#!/usr/bin/env bash
# Puts Motivebox on this Linux server and starts it, or updates the one that is here.
#   bash scripts/install-server.sh
# It asks for what only you know, makes every other secret itself and writes both to .env.cloud.
# Set the same names in the environment to answer without being asked.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ENV_FILE=.env.cloud

if ! command -v docker >/dev/null; then
  [ "$(id -u)" = 0 ] || { echo "Run this as root: sudo bash scripts/install-server.sh" >&2; exit 1; }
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
    [ -t 0 ] || { echo "$1 is missing" >&2; exit 1; }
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
make POSTGRES_PASSWORD 32 hex
make MEDIA_SIGNING_SECRET 32 hex
make RENDERER_HMAC_SECRET 32 hex

# The key can come back from a copy, but never replaces the one in use: everything that creators saved is
# locked with it. The messages are for GitHub Actions, and none of them shows a key.
given="$(tr -d '[:space:]' <<< "${VAULT_KEY:-}")"
given="${given#VAULT_KEY=}"
current="$(saved VAULT_KEY)"
if [ -z "$given" ]; then
  [ -z "${GITHUB_DEPLOY:-}" ] || echo "::warning::There is no secret VAULT_KEY yet. Copy the key of the server there, so that a new server can open what creators saved."
elif [ -n "$current" ] && [ "$given" != "$current" ]; then
  echo "::warning::The VAULT_KEY that was given is not the one of this server. The server keeps its own. Copy it again."
elif [ -n "$current" ]; then
  echo "::notice::The copy of VAULT_KEY matches the one of this server."
elif [ "$(base64 -d <<< "$given" 2>/dev/null | wc -c)" != 32 ]; then
  echo "The VAULT_KEY that was given is not a complete key: 32 bytes in base64 are needed." >&2
  exit 1
else
  save VAULT_KEY "$given"
  echo "::notice::This server took over the VAULT_KEY that was given."
fi
make VAULT_KEY 32 base64

# An export needs about 3 GB when it draws with several tabs. A small server draws with one, and swaps.
if [ "$(awk '/MemTotal/ {print int($2 / 1024)}' /proc/meminfo)" -lt 6000 ] || [ "${SMALL_SERVER:-}" = yes ]; then
  save RENDERER_MEMORY 900m
  save RENDERER_MEMORY_AND_SWAP 4g
  save RENDER_TABS 1
  save RENDER_CACHE_MB 128
  save MOTIVEBOX_WORKER_CONCURRENCY 2
fi

# Without the OpenRouter key everything runs except the AI.
for name in OPENROUTER_API_KEY TUNNEL_TOKEN PEXELS_API_KEY PIXABAY_API_KEY FOOTAGE_CONTACT; do
  [ -z "${!name:-}" ] || save "$name" "${!name}"
done

# The first installation downloads everything. An update brings only the layers that changed.
need_mb=3000
[ -z "$(saved INSTALLED)" ] || need_mb=1200
free_mb="$(df -Pm /var/lib | awk 'NR == 2 {print $4}')"
if [ "$free_mb" -lt "$need_mb" ]; then
  echo "Only $free_mb MB of disk are free, and $need_mb are needed. The programs were left as they were." >&2
  exit 1
fi

source scripts/lib/compose.sh
if [ -n "${MOTIVEBOX_VERSION:-}" ]; then
  # Images that GitHub Actions built and tested.
  save MOTIVEBOX_IMAGES "$MOTIVEBOX_IMAGES"
  save MOTIVEBOX_VERSION "$MOTIVEBOX_VERSION"
  # One dropped connection to the registry must not stop an update.
  for wait in 10 30 60; do
    compose pull --quiet && break
    sleep "$wait"
  done
  compose pull --quiet
  compose up -d --no-build --remove-orphans
  docker images --format '{{.Repository}}:{{.Tag}}' | grep "^$MOTIVEBOX_IMAGES/" |
    grep -v ":$MOTIVEBOX_VERSION$" | xargs -r docker rmi >/dev/null || true
else
  echo "Building and starting. The first time takes 10 to 20 minutes..."
  compose up -d --build
fi

for _ in $(seq 60); do
  compose exec -T motivebox-server curl -fsS http://127.0.0.1:8080/health >/dev/null 2>&1 && ready=yes && break
  sleep 2
done
if [ -z "${ready:-}" ]; then
  compose logs --tail 40 motivebox-server >&2
  echo "The server did not start. The lines above say why." >&2
  exit 1
fi

mkdir -p backups
backup="cd $PWD && bash scripts/backup-offsite.sh > backups/last-run.log 2>&1"
{ crontab -l 2>/dev/null | grep -v "cd $PWD && bash scripts/backup-" || true; echo "17 20 * * * $backup"; } | crontab -

# A new server has nothing to save yet, and must not replace the copy that it may be restored from.
if [ -n "$(saved INSTALLED)" ] && ! bash scripts/backup-offsite.sh > backups/last-run.log 2>&1; then
  cat backups/last-run.log >&2
  echo "::warning::Motivebox runs, but the database could not be copied to the bucket."
fi

echo
echo "Studio:  https://$(saved APP_DOMAIN)"
echo "Console: https://$(saved ADMIN_DOMAIN)"
echo "The database is saved every day in $PWD/backups and in the R2 bucket. Copy VAULT_KEY from $ENV_FILE to another place."
if [ -z "$(saved INSTALLED)" ]; then
  save INSTALLED yes
  echo "Set up your operator account: bash $PWD/scripts/operator-link.sh you@example.com"
fi
