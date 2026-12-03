#!/bin/sh
# Restart the app container on the NAS from an already built image. Runs ON the
# NAS — shared by both deploy paths: scripts/deploy.sh pipes it over SSH
# (`sh -s -- …`), scripts/nas-pull-deploy.sh runs it from the extracted tarball.
# Usage: nas-up.sh REMOTE_DIR CONTAINER COMPOSE_SRC
set -eu

REMOTE_DIR="$1"
CONTAINER="$2"
COMPOSE_SRC="$3"

# Synology's non-interactive shell lacks the docker PATH.
export PATH="/usr/local/bin:/usr/syno/bin:$PATH"

mkdir -p "$REMOTE_DIR/data"
if [ "$COMPOSE_SRC" != "$REMOTE_DIR/docker-compose.yml" ]; then
  cp "$COMPOSE_SRC" "$REMOTE_DIR/docker-compose.yml"
fi

docker rm -f "$CONTAINER" 2>/dev/null || true
cd "$REMOTE_DIR"
docker compose up -d --force-recreate
docker image prune -f
