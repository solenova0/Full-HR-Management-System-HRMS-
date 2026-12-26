#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.yml}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-hrms_owner}"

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

if [[ -f "$BACKUP_FILE.sha256" ]]; then
  ( cd "$(dirname "$BACKUP_FILE")" && sha256sum -c "$(basename "$BACKUP_FILE").sha256" )
fi

compose_exec() {
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" "$@"
}

echo "Validating archive..."
compose_exec pg_restore --list < "$BACKUP_FILE" > /dev/null

echo "Recreating target database '$TARGET_DB'..."
compose_exec psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"$TARGET_DB\" WITH (FORCE);" \
  -c "CREATE DATABASE \"$TARGET_DB\" OWNER \"$POSTGRES_USER\";"

echo "Restoring backup into '$TARGET_DB'..."
compose_exec pg_restore -U "$POSTGRES_USER" -d "$TARGET_DB" \
  --no-owner --exit-on-error < "$BACKUP_FILE"

echo "Verifying restored data..."
TENANT_COUNT="$(compose_exec psql -U "$POSTGRES_USER" -d "$TARGET_DB" -tAc 'SELECT count(*) FROM tenants;')"
MIGRATION_COUNT="$(compose_exec psql -U "$POSTGRES_USER" -d "$TARGET_DB" -tAc 'SELECT count(*) FROM _prisma_migrations;')"
echo "Restore complete: $TARGET_DB (tenants=$TENANT_COUNT, prisma_migrations=$MIGRATION_COUNT)"
echo "Start API/worker against the restored database only after validation; keep the previous database until cutover succeeds."
