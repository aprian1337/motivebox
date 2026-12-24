# Finds the local database and media, whether they run in Docker Compose or directly on the machine.
# Sourced by backup-local.sh and restore-local.sh.
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PG_CONTAINER="${MOTIVEBOX_PG_CONTAINER:-motivebox-postgres}"
MEDIA_VOLUME="${MOTIVEBOX_MEDIA_VOLUME:-motivebox_motivebox_media_data}"

# Values already in the environment win over .env.
env_value() {
  local value="${!1:-}"
  if [ -z "$value" ] && [ -f "$ROOT_DIR/.env" ]; then
    value="$(sed -n "s/^$1=//p" "$ROOT_DIR/.env" | tail -n 1)"
  fi
  printf '%s' "$value"
}

running() {
  command -v docker > /dev/null && [ -n "$(docker ps -q -f "name=^$1$" 2> /dev/null)" ]
}

# Client tools must not be older than the server, so the container's own are used when it runs.
pg_client() {
  local tool="$1"
  shift
  if [ -z "${DATABASE_URL:-}" ] && running "$PG_CONTAINER"; then
    docker exec -i "$PG_CONTAINER" "$tool" -U motivebox -d motivebox "$@"
  else
    "$tool" --dbname "$(env_value DATABASE_URL)" "$@"
  fi
}

MEDIA_DIR="$(env_value LOCAL_MEDIA_DIR)"
MEDIA_DIR="${MEDIA_DIR:-$ROOT_DIR/data/media}"
case "$MEDIA_DIR" in /*) ;; *) MEDIA_DIR="$ROOT_DIR/${MEDIA_DIR#./}" ;; esac

# Media is in the volume only when the server itself runs in Compose.
media_in_docker() {
  [ -z "${LOCAL_MEDIA_DIR:-}" ] && command -v docker > /dev/null &&
    [ -n "$(docker ps -aq -f "name=^motivebox-server$" 2> /dev/null)" ]
}
