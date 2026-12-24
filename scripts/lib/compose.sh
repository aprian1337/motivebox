# Runs Docker Compose with the files this server uses. Sourced in the folder of the installation.
compose() {
  local files=(-f docker-compose.cloud.yml)
  ! grep -q '^TUNNEL_TOKEN=.' .env.cloud || files+=(-f docker-compose.tunnel.yml)
  docker compose --env-file .env.cloud "${files[@]}" "$@"
}
