#!/usr/bin/env bash
# Prints a link that makes someone an operator of the console. It works once.
#   bash scripts/operator-link.sh you@example.com "Your name"
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker compose --env-file .env.cloud -f docker-compose.cloud.yml exec -T motivebox-server \
  motivebox-server admin-link --email "${1:?an email address}" --name "${2:-Operator}"
