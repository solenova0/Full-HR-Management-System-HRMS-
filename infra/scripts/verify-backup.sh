#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.yml}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
POSTGRES_SERVICE="${POSTGRES_SERVICE:-postgres}"
POSTGRES_USER="${POSTGRES_USER:-hrms_owner}"
POSTGRES_DB="${POSTGRES_DB:-hrms}"
RUN_MODE="${RUN_MODE:-compose}"
VERIFY_DB="${VERIFY_DB:-hrms_verify}"
VERIFY_MIN_TENANTS="${VERIFY_MIN_TENANTS:-0}"
KEEP_VERIFY_DB="${KEEP_VERIFY_DB:-false}"
REQUIRE_CHECKSUM="${REQUIRE_CHECKSUM:-true}"

usage() {
  echo "Usage: $0 [backup.dump]" >&2
  echo "If no file is given, the newest hrms-*.dump in BACKUP_DIR is verified." >&2
  echo "Required env: RESTORE_CONFIRM is set internally; RUN_MODE=compose|direct." >&2
}

if [[ $# -gt 1 ]]; then
  usage
  exit 1
fi
BACKUP_FILE="${1:-}"
if [[ -z "$BACKUP_FILE" ]]; then
  BACKUP_FILE="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'hrms-*.dump' -printf '%T@ %p\n' 2>/dev/null | sort -nr | awk 'NR == 1 {print $2}')"
  if [[ -z "$BACKUP_FILE" ]]; then
    echo "No backup files found in $BACKUP_DIR" >&2
    exit 1
  fi
fi
[[ -f "$BACKUP_FILE" ]] || { echo "Backup file not found: $BACKUP_FILE" >&2; exit 1; }

if [[ "$RUN_MODE" != "compose" && "$RUN_MODE" != "direct" ]]; then
  echo "RUN_MODE must be 'compose' or 'direct'" >&2
  exit 1
fi
if [[ "$RUN_MODE" == "direct" && -z "${DIRECT_DATABASE_URL:-}" ]]; then
  echo "DIRECT_DATABASE_URL is required when RUN_MODE=direct" >&2
  exit 1
fi
[[ "$VERIFY_DB" =~ ^[A-Za-z0-9_]+$ ]] || { echo "Invalid VERIFY_DB name: $VERIFY_DB" >&2; exit 1; }
[[ "$VERIFY_DB" != "postgres" ]] || { echo "VERIFY_DB must not be postgres" >&2; exit 1; }
[[ "$VERIFY_MIN_TENANTS" =~ ^[0-9]+$ ]] || { echo "VERIFY_MIN_TENANTS must be a non-negative integer" >&2; exit 1; }

DIRECT_BASE_URL=""
if [[ "$RUN_MODE" == "direct" ]]; then
  DIRECT_STRIPPED="${DIRECT_DATABASE_URL%%\?*}"
  DIRECT_BASE_URL="${DIRECT_STRIPPED%/*}"
  LIVE_DB="${DIRECT_STRIPPED##*/}"
else
  LIVE_DB="$POSTGRES_DB"
fi
if [[ "$VERIFY_DB" == "$LIVE_DB" ]]; then
  echo "VERIFY_DB ($VERIFY_DB) must differ from the live database ($LIVE_DB)" >&2
  exit 1
fi

CHECKSUM_FILE="$BACKUP_FILE.sha256"
if [[ -f "$CHECKSUM_FILE" ]]; then
  echo "Verifying checksum..."
  ( cd "$(dirname "$BACKUP_FILE")" && sha256sum -c "$(basename "$CHECKSUM_FILE")" )
elif [[ "$REQUIRE_CHECKSUM" == "true" ]]; then
  echo "Checksum file not found: $CHECKSUM_FILE (set REQUIRE_CHECKSUM=false to override)" >&2
  exit 1
else
  echo "Warning: checksum file not found for $BACKUP_FILE; continuing because REQUIRE_CHECKSUM=false" >&2
fi

compose_exec() {
  docker compose -f "$COMPOSE_FILE" exec -T "$POSTGRES_SERVICE" "$@"
}

run_verify_psql() {
  if [[ "$RUN_MODE" == "direct" ]]; then
    psql "${DIRECT_BASE_URL}/${VERIFY_DB}" -v ON_ERROR_STOP=1 "$@"
    return
  fi
  compose_exec psql -U "$POSTGRES_USER" -d "$VERIFY_DB" -v ON_ERROR_STOP=1 "$@"
}

drop_verify_db() {
  if [[ "$RUN_MODE" == "direct" ]]; then
    psql "${DIRECT_BASE_URL}/postgres" -v ON_ERROR_STOP=1 \
      -c "DROP DATABASE IF EXISTS \"$VERIFY_DB\" WITH (FORCE);" >/dev/null
  else
    compose_exec psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 \
      -c "DROP DATABASE IF EXISTS \"$VERIFY_DB\" WITH (FORCE);" >/dev/null
  fi
}

cleanup() {
  if [[ "$KEEP_VERIFY_DB" == "true" ]]; then
    echo "Keeping verification database: $VERIFY_DB"
    return
  fi
  drop_verify_db 2>/dev/null || echo "Warning: failed to drop verification database '$VERIFY_DB'" >&2
}
trap cleanup EXIT

echo "Verifying backup archive: $BACKUP_FILE"
RESTORE_CONFIRM=yes \
  RUN_MODE="$RUN_MODE" \
  COMPOSE_FILE="$COMPOSE_FILE" \
  POSTGRES_SERVICE="$POSTGRES_SERVICE" \
  POSTGRES_USER="$POSTGRES_USER" \
  DIRECT_DATABASE_URL="${DIRECT_DATABASE_URL:-}" \
  "$ROOT_DIR/infra/scripts/restore.sh" "$BACKUP_FILE" "$VERIFY_DB"

TENANT_COUNT="$(run_verify_psql -tAc 'SELECT count(*) FROM tenants;')"
MIGRATION_COUNT="$(run_verify_psql -tAc 'SELECT count(*) FROM _prisma_migrations;')"
REQUIRED_TABLES="$(run_verify_psql -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('tenants','users','employees','documents','audit_logs','_prisma_migrations');")"
RLS_TABLES="$(run_verify_psql -tAc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity;")"

if [[ "$REQUIRED_TABLES" -ne 6 ]]; then
  echo "Backup verification failed: expected 6 core tables, found $REQUIRED_TABLES" >&2
  exit 1
fi
if [[ "$MIGRATION_COUNT" -lt 1 ]]; then
  echo "Backup verification failed: _prisma_migrations is empty" >&2
  exit 1
fi
if [[ "$RLS_TABLES" -lt 1 ]]; then
  echo "Backup verification failed: no forced-RLS tables restored" >&2
  exit 1
fi
if [[ "$TENANT_COUNT" -lt "$VERIFY_MIN_TENANTS" ]]; then
  echo "Backup verification failed: tenants=$TENANT_COUNT is below VERIFY_MIN_TENANTS=$VERIFY_MIN_TENANTS" >&2
  exit 1
fi

echo "Backup verification passed: file=$(basename "$BACKUP_FILE") tenants=$TENANT_COUNT prisma_migrations=$MIGRATION_COUNT core_tables=$REQUIRED_TABLES rls_tables=$RLS_TABLES"
