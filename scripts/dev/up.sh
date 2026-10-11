#!/usr/bin/env bash
# Start the Next.js CMS against the approved shared Stage services.
set -euo pipefail
cd "$(dirname "$0")/../.."

ENV_FILE="${WEACT_ENV_FILE:-.env.next}"
if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: $ENV_FILE is missing; copy .env.next.example and fill the approved Stage values" >&2
  exit 1
fi

COMPOSE=(docker compose --env-file "$ENV_FILE" -f compose.yaml)
"${COMPOSE[@]}" config --quiet
"${COMPOSE[@]}" up -d --build --wait next-cms
ADDRESS=$("${COMPOSE[@]}" port next-cms 3000)
echo "Next CMS container is running at http://${ADDRESS}"
