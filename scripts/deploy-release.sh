#!/bin/bash
#
# Deploy a released version on victus: check out its tag (compose file and scripts), back up the
# database, pull the image CI built, pin it in .env, recreate the app and prove it answers with
# that version. If it does not, go back to the previous version.
#
#   ./scripts/deploy-release.sh 1.2.0        # or v1.2.0
#
# This is also what GitHub Actions runs, through the deploy account's wrapper on the host
# (/usr/local/sbin/deploy-shell, the same one wealth-tracker and funeral-docs use): the version is
# validated as a version and never interpolated into a shell command.
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env"
COMPOSE=(docker compose -f "$ROOT/docker-compose.prod.yml")
IMAGE="ghcr.io/vip-pana/health-tracker"
HEALTH_TIMEOUT=90
# Work from the repo: over ssh the cwd is the deploy account's home, which pana cannot enter.
cd "$ROOT"

log() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
fail() { printf '\033[31mFAILED: %s\033[0m\n' "$1" >&2; exit 1; }

RAW="${1:-}"
[[ "$RAW" =~ ^v?[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "usage: deploy-release.sh <version> (e.g. 1.2.0)"
VERSION="${RAW#v}"
TAG="v$VERSION"

[ -f "$ENV_FILE" ] || fail ".env not found at $ENV_FILE"
env_get() { grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2- || true; }
env_set() {
  if grep -q "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else printf '\n%s=%s\n' "$1" "$2" >> "$ENV_FILE"; fi
}
PREVIOUS="$(env_get APP_VERSION)"
log "Deploying $VERSION (running: ${PREVIOUS:-none})"

log "Checking out $TAG"
git fetch --tags --quiet origin || fail "cannot reach the git remote"
git rev-parse --verify --quiet "refs/tags/$TAG" > /dev/null || fail "tag $TAG does not exist"
if ! git diff --quiet || ! git diff --cached --quiet; then fail "the checkout has uncommitted changes"; fi
git checkout --quiet "$TAG"

# A release that adds an .env key this machine never saw would start half-configured with nobody
# watching: refuse it. Only keys new since the running release count (optional ones can be added
# empty).
if [ -n "$PREVIOUS" ] && git rev-parse --verify --quiet "refs/tags/v$PREVIOUS" > /dev/null; then
  keys() { grep -oE '^[A-Z_][A-Z0-9_]*=' | tr -d '=' | sort -u; }
  NEW="$(comm -23 <(git show "$TAG:.env.example" | keys) <(git show "v$PREVIOUS:.env.example" | keys))"
  MISSING="$(comm -23 <(printf '%s\n' "$NEW" | sed '/^$/d' | sort -u) <(keys < "$ENV_FILE"))"
  if [ -n "$MISSING" ]; then
    echo "$MISSING" | sed 's/^/  - /' >&2
    git checkout --quiet "v$PREVIOUS" || true
    fail "$TAG needs .env keys this machine does not have (above). Nothing changed: still on $PREVIOUS."
  fi
fi

if [ -n "$("${COMPOSE[@]}" ps -q app 2> /dev/null)" ]; then
  log "Backing up the database"
  "${COMPOSE[@]}" exec -T app bun scripts/backup.ts > /dev/null || fail "backup failed, refusing to deploy"
fi

log "Pulling $IMAGE:$VERSION"
docker pull --quiet "$IMAGE:$VERSION" || fail "no image for $VERSION (did the Release workflow succeed? is the host logged in to ghcr.io?)"

rollback() {
  printf '\033[31m%s\033[0m\n' "$VERSION did not come up, rolling back to ${PREVIOUS:-nothing}" >&2
  "${COMPOSE[@]}" logs --tail 30 app >&2 || true
  if [ -n "$PREVIOUS" ]; then
    env_set APP_VERSION "$PREVIOUS"
    git checkout --quiet "v$PREVIOUS" 2> /dev/null || true
    "${COMPOSE[@]}" up -d app > /dev/null 2>&1 || true
  fi
  fail "$VERSION is not healthy"
}

log "Recreating the app on $VERSION"
env_set APP_VERSION "$VERSION"
# Only the app: recreating the tailscale sidecar could change the node and the phone's address.
"${COMPOSE[@]}" up -d app || rollback
# The public site's tunnel, when enabled in .env (COMPOSE_PROFILES=tunnel): started if missing, left
# alone if it is already running. Named explicitly it would start even without the profile, hence the check.
if grep -qE '^COMPOSE_PROFILES=.*\btunnel\b' "$ENV_FILE"; then
  "${COMPOSE[@]}" up -d cloudflared || printf '\033[33m%s\033[0m\n' "warning: the Cloudflare tunnel did not start (the site is down, the tailnet address still works)" >&2
fi

log "Waiting for /api/health to report $VERSION (max ${HEALTH_TIMEOUT}s)"
deadline=$((SECONDS + HEALTH_TIMEOUT))
until "${COMPOSE[@]}" exec -T app wget -qO- http://127.0.0.1:3000/api/health 2> /dev/null | grep -q "\"version\":\"$VERSION\""; do
  [ "$SECONDS" -lt "$deadline" ] || rollback
  sleep 3
done

# Older images beyond the previous one are just disk.
docker image ls "$IMAGE" --format '{{.Tag}}' | grep -v -x -e "$VERSION" -e "${PREVIOUS:-none}" -e latest | xargs -r -I{} docker image rm "$IMAGE:{}" > /dev/null 2>&1 || true

log "Deployed $VERSION"
"${COMPOSE[@]}" ps app
