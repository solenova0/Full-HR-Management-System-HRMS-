#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-hrms_owner}"
RUN_MODE="${RUN_MODE:-compose}"

usage() {
  echo "Usage: $0 <backup.dump> <target_database>" >&2
  echo "Required env: RESTORE_CONFIRM=yes (restore drops and recreates the target database)." >&2
  echo "Use a new database (for example hrms_restore) and verify it before switching DATABASE_URL." >&2
  exit 1
}

[[ $# -eq 2 ]] || usage
BACKUP_FILE="$1"
TARGET_DB="$2"

[[ -f "$BACKUP_FILE" ]] || { echo "Backup file not found: $BACKUP_FILE" >&2; exit 1; }
[[ "$TARGET_DB" =~ ^[A-Za-z0-9_]+$ ]] || { echo "Invalid target database name: $TARGET_DB" >&2; exit 1; }
[[ "$TARGET_DB" != "postgres" ]] || { echo "Refusing to restore over the postgres maintenance database" >&2; exit 1; }
if [[ "${RESTORE_CONFIRM:-}" != "yes" ]]; then
  echo "RESTORE_CONFIRM=yes is required because the target database will be dropped and recreated." >&2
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
DIRECT_BASE_URL=""
if [[ "$RUN_MODE" == "direct" ]]; then
  DIRECT_STRIPPED="${DIRECT_DATABASE_URL%%\?*}"
  DIRECT_BASE_URL="${DIRECT_STRIPPED%/*}"
fi

if [[ -f "$BACKUP_FILE.sha256" ]]; then
  ( cd "$(dirname "$BACKUP_FILE")" && sha256sum -c "$(basename "$BACKUP_FILE").sha256" )
fi

compose_exec() {
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" "$@"
}

run_psql() {
  local db="$1"
  shift
  if [[ "$RUN_MODE" == "direct" ]]; then
    psql "${DIRECT_BASE_URL}/${db}" -v ON_ERROR_STOP=1 "$@"
    return
  fi
  compose_exec psql -U "$POSTGRES_USER" -d "$db" -v ON_ERROR_STOP=1 "$@"
}

echo "Validating archive..."
if [[ "$RUN_MODE" == "direct" ]]; then
  pg_restore --list < "$BACKUP_FILE" > /dev/null
else
  compose_exec pg_restore --list < "$BACKUP_FILE" > /dev/null
fi

echo "Recreating target database '$TARGET_DB'..."
run_psql postgres \
  -c "DROP DATABASE IF EXISTS \"$TARGET_DB\" WITH (FORCE);" \
  -c "CREATE DATABASE \"$TARGET_DB\" OWNER \"$POSTGRES_USER\";"

echo "Restoring backup into '$TARGET_DB' ($RUN_MODE mode)..."
if [[ "$RUN_MODE" == "direct" ]]; then
  pg_restore --dbname="${DIRECT_BASE_URL}/${TARGET_DB}" \
    --no-owner --exit-on-error < "$BACKUP_FILE"
else
  compose_exec pg_restore -U "$POSTGRES_USER" -d "$TARGET_DB" \
    --no-owner --exit-on-error < "$BACKUP_FILE"
fi

echo "Verifying restored data..."
TENANT_COUNT="$(run_psql "$TARGET_DB" -tAc 'SELECT count(*) FROM tenants;')"
MIGRATION_COUNT="$(run_psql "$TARGET_DB" -tAc 'SELECT count(*) FROM _prisma_migrations;')"
echo "Restore complete: $TARGET_DB (tenants=$TENANT_COUNT, prisma_migrations=$MIGRATION_COUNT)"
echo "Start API/worker against the restored database only after validation; keep the previous database until cutover succeeds."
