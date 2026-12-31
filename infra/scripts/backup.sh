#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.yml}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
KEEP_BACKUPS="${KEEP_BACKUPS:-14}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-hrms_owner}"
POSTGRES_DB="${POSTGRES_DB:-hrms}"
RUN_MODE="${RUN_MODE:-compose}"

if [[ ! "$KEEP_BACKUPS" =~ ^[0-9]+$ ]] || [[ "$KEEP_BACKUPS" -lt 1 ]]; then
  echo "KEEP_BACKUPS must be a positive integer" >&2
  exit 1
fi
if [[ "$RUN_MODE" != "compose" && "$RUN_MODE" != "direct" ]]; then
  echo "RUN_MODE must be 'compose' or 'direct'" >&2
  exit 1
fi
if [[ "$RUN_MODE" == "direct" && -z "${DIRECT_DATABASE_URL:-}" ]]; then
  echo "DIRECT_DATABASE_URL is required when RUN_MODE=direct" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
umask 077

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="$BACKUP_DIR/hrms-$STAMP.dump"
TMP_FILE="$OUT_FILE.partial"

cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT

run_pg_dump() {
  if [[ "$RUN_MODE" == "direct" ]]; then
    local url="${DIRECT_DATABASE_URL%%\?*}"
    pg_dump "$url" --format=custom --compress=6 --no-owner --verbose
    return
  fi
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" \
    pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    --format=custom --compress=6 --no-owner --verbose
}

if [[ "$RUN_MODE" == "direct" ]]; then
  echo "Backing up database via DIRECT_DATABASE_URL (direct mode)..."
else
  echo "Backing up database '$POSTGRES_DB' from service '$POSTGRES_SERVICE'..."
fi
run_pg_dump > "$TMP_FILE"

if [[ ! -s "$TMP_FILE" ]]; then
  echo "Backup failed: dump file is empty" >&2
  exit 1
fi

mv "$TMP_FILE" "$OUT_FILE"
( cd "$BACKUP_DIR" && sha256sum "$(basename "$OUT_FILE")" > "$(basename "$OUT_FILE").sha256" )
echo "Backup written: $OUT_FILE"
echo "Checksum written: $OUT_FILE.sha256"

mapfile -t OLD_BACKUPS < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'hrms-*.dump' -printf '%T@ %p\n' | sort -nr | awk 'NR > '"$KEEP_BACKUPS"' {print $2}')
for old in "${OLD_BACKUPS[@]:-}"; do
  [[ -z "$old" ]] && continue
  echo "Removing expired backup: $old"
  rm -f "$old" "$old.sha256"
done
