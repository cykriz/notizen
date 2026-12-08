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
# "unerwartet beendet". A SIGTERM ends the app with 0 (scripts/serve.ts).
# The logged code shows a regression in deploy.log; 137 = the 30 s stop timeout ran out.
# The rm still clears a `notizen` container created outside compose.
docker stop -t 30 "$CONTAINER" >/dev/null 2>&1 || true
echo "stopped $CONTAINER, exit code: $(docker inspect -f '{{.State.ExitCode}}' "$CONTAINER" 2>/dev/null || echo none)"
docker rm "$CONTAINER" >/dev/null 2>&1 || true
cd "$REMOTE_DIR"
docker compose up -d --force-recreate
docker image prune -f
