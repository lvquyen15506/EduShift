#!/usr/bin/env bash
# Restore EduShift from a backup made by backup.sh.
#
#   ./restore.sh [--yes] <db.dump> [media.tgz]
#
# Stops api, push-worker and web, replaces the database (and the media volume when a tarball is
# given), then starts the services again. This DESTROYS the current data, so it asks first.
#
# Overridable for testing: EDUSHIFT_DIR, COMPOSE_FILE_NAME, ENV_FILE, MEDIA_VOLUME, DB_USER, DB_NAME.
set -Eeuo pipefail

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"

EDUSHIFT_DIR="${EDUSHIFT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
COMPOSE_FILE_NAME="${COMPOSE_FILE_NAME:-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env}"
MEDIA_VOLUME="${MEDIA_VOLUME:-edushift_media}"
DB_USER="${DB_USER:-edushift}"
DB_NAME="${DB_NAME:-edushift}"

log() { printf '%s restore: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }
usage() {
  echo "Usage: restore.sh [--yes] <db.dump> [media.tgz]" >&2
  exit 2
}

assume_yes=false
args=()
for arg in "$@"; do
  case "$arg" in
    --yes | -y) assume_yes=true ;;
    -h | --help) usage ;;
    *) args+=("$arg") ;;
  esac
done
[[ ${#args[@]} -ge 1 && ${#args[@]} -le 2 ]] || usage
db_dump="${args[0]}"
media_tgz="${args[1]:-}"

[[ -s "$db_dump" ]] || die "database dump not found or empty: $db_dump"
if [[ -n "$media_tgz" ]]; then
  [[ -s "$media_tgz" ]] || die "media tarball not found or empty: $media_tgz"
  tar tzf "$media_tgz" > /dev/null || die "media tarball is not a valid .tgz: $media_tgz"
fi
# Resolve now: we change directory below.
db_dump="$(cd "$(dirname "$db_dump")" && pwd)/$(basename "$db_dump")"
[[ -z "$media_tgz" ]] || media_tgz="$(cd "$(dirname "$media_tgz")" && pwd)/$(basename "$media_tgz")"

cd "$EDUSHIFT_DIR"
[[ -f "$ENV_FILE" ]] || die "missing $EDUSHIFT_DIR/$ENV_FILE"
compose=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE_NAME")

if [[ "$assume_yes" != true ]]; then
  log "This will REPLACE the database '$DB_NAME' with: $db_dump"
  [[ -z "$media_tgz" ]] || log "and REPLACE the media volume '$MEDIA_VOLUME' with: $media_tgz"
  log "api, push-worker and web will be stopped during the restore."
  read -r -p "Type 'yes' to continue: " answer
  [[ "$answer" == "yes" ]] || die "aborted"
fi

log "stopping api, push-worker, web"
"${compose[@]}" stop web push-worker api
"${compose[@]}" up -d --wait db

log "restoring database"
"${compose[@]}" exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" \
  --clean --if-exists --no-owner --single-transaction --exit-on-error < "$db_dump" \
  || die "database restore failed; services were left stopped"

if [[ -n "$media_tgz" ]]; then
  log "restoring media volume"
  db_container="$("${compose[@]}" ps -q db)"
  image="$(docker inspect --format '{{.Image}}' "$db_container")"
  docker run --rm -i --entrypoint sh -v "$MEDIA_VOLUME:/media" "$image" \
    -c 'find /media -mindepth 1 -delete && tar xzf - -C /media' < "$media_tgz" \
    || die "media restore failed; services were left stopped"
fi

log "starting services"
"${compose[@]}" up -d --remove-orphans
log "done. Check: curl -fsS http://127.0.0.1:8000/api/health"
