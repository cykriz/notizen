#!/bin/sh
# Pull-based deploy, runs ON the NAS from DSM Task Scheduler every few minutes
# (README › Automatic deploy). CI fast-forwards the `production` branch only
# after the full suite passed (.github/workflows/ci.yml); this script deploys
# whatever `production` points at. Nothing on the NAS accepts jobs from GitHub —
# it only reads the public repo anonymously.
#
# Exit codes drive DSM's "mail on abnormal termination": 0 = nothing to do or a
# transient network problem (retried next tick); non-zero = setup error or a
# build/restart failure (mailed once per bad SHA via .failed-sha).
#
# Env: REMOTE_DIR (required), REPO, IMAGE, CONTAINER.
#
# A deploy's output goes to REMOTE_DIR/deploy.log and is replayed to stdout at
# exit — README › When something fails.
#
# Builds with the daemon's own BuildKit, never a separate buildx builder —
# why: README › How the build works.
set -eu

REPO="${REPO:-cykriz/notizen}"
IMAGE="${IMAGE:-notizen}"
CONTAINER="${CONTAINER:-notizen}"
REMOTE_DIR="${REMOTE_DIR:?REMOTE_DIR is not set}"
export PATH="/usr/local/bin:/usr/syno/bin:$PATH"

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

if [ ! -d "$REMOTE_DIR" ] || [ ! -w "$REMOTE_DIR" ]; then
  log "REMOTE_DIR $REMOTE_DIR missing or not writable" >&2
  exit 1
fi

LOCK="$REMOTE_DIR/.deploy.lock"
# A cold build takes ~7 min; only a lock older than 1 h is treated as left
# behind by a reboot or killed task. A limit below the real build time would let
# the next tick start a parallel build and delete the running build's $WORK.
if [ -d "$LOCK" ] && [ -n "$(find "$LOCK" -maxdepth 0 -mmin +60 2>/dev/null)" ]; then
  log "removing stale lock"
  rmdir "$LOCK"
fi
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -d "$LOCK" ]; then
    exit 0 # another run is still building
  fi
  log "cannot create lock $LOCK" >&2
  exit 1
fi

SHA=""
STAGE="fetch"
WORK="$REMOTE_DIR/.deploy-work"
LOG="$REMOTE_DIR/deploy.log"
LOGGING=""
# Installed only after the lock is ours, so a losing run never removes it.
on_exit() {
  status=$?
  rm -rf "$WORK"
  if [ "$status" -ne 0 ] && [ "$STAGE" = "deploy" ] && [ -n "$SHA" ]; then
    echo "$SHA" > "$REMOTE_DIR/.failed-sha"
    log "deploy of $SHA failed; retry with: rm $REMOTE_DIR/.failed-sha" >&2
  fi
  # Only when the redirect below ran: restoring fd 3 that was never opened
  # would kill sh and turn every idle tick into a DSM mail.
  if [ -n "$LOGGING" ]; then
    exec 1>&3 2>&4
    cat "$LOG" || true
  fi
  rmdir "$LOCK"
  exit "$status"
}
trap on_exit EXIT

if ! SHA=$(curl -fsS -H 'Accept: application/vnd.github.sha' \
  "https://api.github.com/repos/$REPO/commits/production"); then
  log "cannot read production SHA (network?), retrying next tick"
  exit 0
fi
case "$SHA" in
  *[!0-9a-f]*|"") log "unexpected SHA response: $SHA" >&2; exit 1 ;;
esac

for marker in .deployed-sha .failed-sha; do
  if [ "$(cat "$REMOTE_DIR/$marker" 2>/dev/null || true)" = "$SHA" ]; then
    exit 0
  fi
done

# Rotate only for a new SHA: a retry of the same SHA (download retry or
# `rm .failed-sha`) appends to its own log and keeps the previous deploy in .1. In place (cp + truncate) so a running tail keeps
# following. Best effort: a failed rotation must not mail on every tick.
if ! head -n 1 "$LOG" 2>/dev/null | grep -q "deploying $SHA"; then
  { [ ! -f "$LOG" ] || cp "$LOG" "$LOG.1"; } 2>/dev/null || true
  : 2>/dev/null >"$LOG" || true
fi
exec 3>&1 4>&2 >>"$LOG" 2>&1
LOGGING=1

log "deploying $SHA: download"
rm -rf "$WORK"
mkdir -p "$WORK"
if ! curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$SHA" | tar -xz -C "$WORK" --strip-components=1; then
  log "cannot download source of $SHA, retrying next tick"
  exit 0
fi

STAGE="deploy"
# Same SW_BUILD_ID format as scripts/deploy.sh (`git rev-parse --short=7`).
SW_BUILD_ID=$(echo "$SHA" | cut -c1-7)
log "build"
DOCKER_BUILDKIT=1 docker build --progress=plain --build-arg SW_BUILD_ID="$SW_BUILD_ID" -t "$IMAGE" "$WORK"

log "restart"
sh "$WORK/scripts/nas-up.sh" "$REMOTE_DIR" "$CONTAINER" "$WORK/docker-compose.yml"
# Bound the build cache; best effort, a failed trim must not fail the deploy.
docker builder prune -f --keep-storage 5GB >/dev/null 2>&1 || true

echo "$SHA" > "$REMOTE_DIR/.deployed-sha"
rm -f "$REMOTE_DIR/.failed-sha"
log "deployed $SHA"
