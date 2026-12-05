#!/usr/bin/env bash
set -Eeuo pipefail

cd /opt/edushift
tag="${1:-}"
if [[ ! "$tag" =~ ^sha-[0-9a-f]{40}$ ]]; then
  echo "Usage: deploy.sh sha-<40-character-git-sha>" >&2
  exit 2
fi
if [[ ! -f .env ]]; then
  echo "Missing /opt/edushift/.env; copy and fill deploy/.env.example first" >&2
  exit 2
fi

exec 9>.deploy.lock
flock -n 9 || { echo "Another deployment is running" >&2; exit 1; }

export IMAGE_TAG="$tag"
compose=(docker compose --env-file .env -f compose.prod.yml)
"${compose[@]}" config --quiet
registry=ghcr.io/lvquyen15506

# Keep the images that are running now under a local "rollback" tag. IMAGE_TAG in
# .env may be "latest", which publish has already moved to the new release.
rollback_ready=false
api_running="$("${compose[@]}" ps -q api 2>/dev/null || true)"
web_running="$("${compose[@]}" ps -q web 2>/dev/null || true)"
if [[ -n "$api_running" && -n "$web_running" ]]; then
  docker tag "$(docker inspect --format '{{.Image}}' "$api_running")" "$registry/edushift-api:rollback"
  docker tag "$(docker inspect --format '{{.Image}}' "$web_running")" "$registry/edushift-web:rollback"
  rollback_ready=true
fi

"${compose[@]}" pull api push-worker web

# Fail before touching the database if the new release rejects this .env
# (e.g. APP_ENV=production needs JWT_SECRET >= 32 chars and explicit CORS_ORIGINS).
if ! "${compose[@]}" run --rm --no-deps -T api python -c "import app.core.config"; then
  echo "New release rejects /opt/edushift/.env (see error above); nothing was changed" >&2
  exit 1
fi

# Start the existing database and back it up before the new API can migrate it.
"${compose[@]}" up -d --wait db
install -d -m 700 backups
backup_file="backups/edushift-before-${tag}-$(date -u +%Y%m%dT%H%M%SZ).dump"
if ! "${compose[@]}" exec -T db pg_dump -U edushift -d edushift -Fc > "$backup_file"; then
  rm -f "$backup_file"
  echo "Database backup failed; deployment stopped" >&2
  exit 1
fi
chmod 600 "$backup_file"
echo "Database backup created: $backup_file"

healthy=false
# up -d itself fails when api never becomes healthy (push-worker waits for it);
# that must still lead to the rollback below, not abort the script.
if "${compose[@]}" up -d --remove-orphans; then
  for _ in {1..60}; do
    if curl -fsS --max-time 3 http://127.0.0.1:8000/api/health >/dev/null         && curl -fsS --max-time 3 http://127.0.0.1:3000/ >/dev/null; then
      healthy=true
      break
    fi
    sleep 2
  done
fi

if [[ "$healthy" != true ]]; then
  "${compose[@]}" ps >&2 || true
  "${compose[@]}" logs --tail 80 api >&2 || true
  echo "Deployment health check failed" >&2
  if [[ "$rollback_ready" == true ]]; then
    export IMAGE_TAG=rollback
    "${compose[@]}" up -d --remove-orphans --pull never || true
    echo "Restored the previously running images. Database backup: $backup_file" >&2
  else
    echo "No running release to roll back to. Database backup: $backup_file" >&2
  fi
  exit 1
fi

if grep -q '^IMAGE_TAG=' .env; then
  sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$tag/" .env
else
  printf '\nIMAGE_TAG=%s\n' "$tag" >> .env
fi
echo "EduShift deployed: $tag"
