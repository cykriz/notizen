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

# Stop with SIGTERM first: `rm -f` alone SIGKILLs (exit 137), which DSM mails as
# "unerwartet beendet". The app exits 0 on SIGTERM (Next's start-server handler).
# The rm still clears a `notizen` container created outside compose.
docker stop -t 30 "$CONTAINER" >/dev/null 2>&1 || true
docker rm "$CONTAINER" >/dev/null 2>&1 || true
cd "$REMOTE_DIR"
docker compose up -d --force-recreate
docker image prune -f
