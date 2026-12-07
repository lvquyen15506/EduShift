#!/usr/bin/env bash
# EduShift backup: PostgreSQL (pg_dump custom format) + media volume tarball.
#
# Runs from cron on the VPS (see deploy/README.md):
#   30 2 * * * /opt/edushift/backup.sh >> /var/log/edushift-backup.log 2>&1
#
# Output: $BACKUP_ROOT/daily/ (keep 7), plus a copy in $BACKUP_ROOT/weekly/ (keep 4) on Sundays.
# Optional off-site copy: set BACKUP_RCLONE_REMOTE (e.g. "myremote:edushift-backups") in .env or the
# environment; it needs a configured rclone. Exit code is non-zero on any failure.
#
# Overridable for testing: EDUSHIFT_DIR, COMPOSE_FILE_NAME, ENV_FILE, MEDIA_VOLUME, BACKUP_ROOT,
# DB_USER, DB_NAME, KEEP_DAILY, KEEP_WEEKLY, WEEKLY_DAY (1=Mon .. 7=Sun).
set -Eeuo pipefail
umask 077 # backups hold user data: owner-only files and directories

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:$PATH"

EDUSHIFT_DIR="${EDUSHIFT_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)}"
COMPOSE_FILE_NAME="${COMPOSE_FILE_NAME:-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env}"
MEDIA_VOLUME="${MEDIA_VOLUME:-edushift_media}"
BACKUP_ROOT="${BACKUP_ROOT:-$EDUSHIFT_DIR/backups}"
DB_USER="${DB_USER:-edushift}"
DB_NAME="${DB_NAME:-edushift}"
KEEP_DAILY="${KEEP_DAILY:-7}"
KEEP_WEEKLY="${KEEP_WEEKLY:-4}"
WEEKLY_DAY="${WEEKLY_DAY:-7}"

log() { printf '%s backup: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

cd "$EDUSHIFT_DIR"
[[ -f "$ENV_FILE" ]] || die "missing $EDUSHIFT_DIR/$ENV_FILE"

# Only read the optional off-site setting; never source the whole .env (it holds secrets).
if [[ -z "${BACKUP_RCLONE_REMOTE:-}" ]]; then
  BACKUP_RCLONE_REMOTE="$(sed -n 's/^BACKUP_RCLONE_REMOTE=//p' "$ENV_FILE" | tail -n 1 | tr -d '"'"'"'\r')"
fi

mkdir -p "$BACKUP_ROOT/daily" "$BACKUP_ROOT/weekly"

exec 9>"$BACKUP_ROOT/.backup.lock"
flock -n 9 || die "another backup is already running"

compose=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE_NAME")
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
db_file="$BACKUP_ROOT/daily/edushift-db-$stamp.dump"
media_file="$BACKUP_ROOT/daily/edushift-media-$stamp.tgz"

# A backup is a db+media pair: if either half fails, drop what was written so no orphan is kept.
pair_complete=false
cleanup() {
  rm -f -- "$db_file.part" "$media_file.part"
  if [[ "$pair_complete" != true ]]; then
    rm -f -- "$db_file" "$media_file"
  fi
}
trap cleanup EXIT

dump_database() {
  log "dumping database to $db_file"
  "${compose[@]}" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc > "$db_file.part"
  [[ -s "$db_file.part" ]] || die "database dump is empty"
  # A dump that pg_restore cannot list is useless; catch that now.
  "${compose[@]}" exec -T db pg_restore --list < "$db_file.part" > /dev/null \
    || die "database dump failed verification"
  mv -- "$db_file.part" "$db_file"
}

archive_media() {
  log "archiving media volume $MEDIA_VOLUME to $media_file"
  local db_container image
  db_container="$("${compose[@]}" ps -q db)"
  [[ -n "$db_container" ]] || die "db container is not running"
  # Reuse the image already on the host (postgres:alpine ships tar); no extra pull.
  image="$(docker inspect --format '{{.Image}}' "$db_container")"
  docker run --rm --entrypoint tar -v "$MEDIA_VOLUME:/media:ro" "$image" czf - -C /media . > "$media_file.part"
  tar tzf "$media_file.part" > /dev/null || die "media archive failed verification"
  mv -- "$media_file.part" "$media_file"
}

# Keep the newest $3 files matching "$2" in directory "$1".
prune() {
  local dir="$1" pattern="$2" keep="$3"
  find "$dir" -maxdepth 1 -type f -name "$pattern" -print | sort -r | tail -n +"$((keep + 1))" \
    | while IFS= read -r old; do
      log "removing old backup $old"
      rm -f -- "$old"
    done
}

copy_weekly() {
  if [[ "$(date -u +%u)" == "$WEEKLY_DAY" ]]; then
    log "weekly copy"
    cp -- "$db_file" "$media_file" "$BACKUP_ROOT/weekly/"
  fi
}

upload_offsite() {
  if [[ -z "$BACKUP_RCLONE_REMOTE" ]]; then
    log "off-site copy not configured (set BACKUP_RCLONE_REMOTE to enable)"
    return 0
  fi
  command -v rclone > /dev/null || die "BACKUP_RCLONE_REMOTE is set but rclone is not installed"
  log "uploading to $BACKUP_RCLONE_REMOTE"
  rclone copy "$db_file" "$BACKUP_RCLONE_REMOTE/daily/" || die "off-site upload failed"
  rclone copy "$media_file" "$BACKUP_RCLONE_REMOTE/daily/" || die "off-site upload failed"
}

dump_database
archive_media
pair_complete=true
copy_weekly
prune "$BACKUP_ROOT/daily" 'edushift-db-*.dump' "$KEEP_DAILY"
prune "$BACKUP_ROOT/daily" 'edushift-media-*.tgz' "$KEEP_DAILY"
prune "$BACKUP_ROOT/weekly" 'edushift-db-*.dump' "$KEEP_WEEKLY"
prune "$BACKUP_ROOT/weekly" 'edushift-media-*.tgz' "$KEEP_WEEKLY"
upload_offsite
log "done: $db_file and $media_file"
