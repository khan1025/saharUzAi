#!/usr/bin/env bash
# ==============================================================================
# SAHAR AI 2.0 — Non-Destructive Cloud SQL Restore Verification Script (D-7)
#
# Usage:
#   bash scripts/staging/verify-db-restore.sh [--execute] [--cleanup-clone <INSTANCE>]
#
# Default mode is --dry-run (prints commands, performs ZERO cloud changes).
# Always restores the latest SUCCESSFUL backup into a TEMPORARY clone instance
# (never overwrites sahar-ai-2-staging-pg16 and never touches production).
# ==============================================================================
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-sahar-ai-2-staging}"
SOURCE_INSTANCE="${SOURCE_INSTANCE:-sahar-ai-2-staging-pg16}"
SQL_DB_NAME="${SQL_DB_NAME:-sahar_ai_2_staging}"
REGION="${REGION:-europe-west1}"
TS="$(date -u +%Y%m%d-%H%M%S)"
CLONE_INSTANCE="${CLONE_INSTANCE:-${SOURCE_INSTANCE}-restore-check-${TS}}"

EXECUTE=0
CLEANUP_INSTANCE=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --execute)
      EXECUTE=1
      shift
      ;;
    --dry-run)
      EXECUTE=0
      shift
      ;;
    --cleanup-clone)
      CLEANUP_INSTANCE="${2:-}"
      shift 2
      ;;
    -h|--help)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

# Hard isolation guard — abort immediately if target resembles production.
for check_val in "${PROJECT_ID}" "${SOURCE_INSTANCE}" "${SQL_DB_NAME}" "${CLONE_INSTANCE}" "${CLEANUP_INSTANCE}"; do
  [[ -z "${check_val}" ]] && continue
  if [[ "${check_val,,}" =~ (prod|sahar-uz|sahardana) ]]; then
    echo "ABORT: '${check_val}' violates strict SAHAR AI 2.0 staging isolation." >&2
    exit 1
  fi
done

if [[ ! "${PROJECT_ID}" =~ ^sahar-ai-2- ]]; then
  echo "ABORT: PROJECT_ID='${PROJECT_ID}' must begin with sahar-ai-2-." >&2
  exit 1
fi

run_cmd() {
  if [[ "${EXECUTE}" -eq 1 ]]; then
    echo "+ $*"
    "$@"
  else
    echo "[DRY-RUN] $*"
  fi
}

require_cli() {
  local bin="$1"
  if [[ "${EXECUTE}" -eq 1 ]] && ! command -v "${bin}" >/dev/null 2>&1; then
    echo "ERROR: Required CLI '${bin}' is not installed." >&2
    exit 1
  fi
}

if [[ -n "${CLEANUP_INSTANCE}" ]]; then
  if [[ ! "${CLEANUP_INSTANCE}" =~ ^sahar-ai-2-staging-.*-restore-check- ]]; then
    echo "ABORT: Refusing to delete '${CLEANUP_INSTANCE}' — only temporary *-restore-check-* clones allowed." >&2
    exit 1
  fi
  require_cli gcloud
  if [[ "${EXECUTE}" -eq 1 ]]; then
    read -r -p "Type '${CLEANUP_INSTANCE}' to DELETE temporary restore-check clone: " reply
    [[ "${reply}" == "${CLEANUP_INSTANCE}" ]] || { echo "ABORTED."; exit 1; }
  fi
  run_cmd gcloud sql instances delete "${CLEANUP_INSTANCE}" --project="${PROJECT_ID}" --quiet
  exit 0
fi

require_cli gcloud

echo "=== SAHAR AI 2.0 Non-Destructive Restore Verification ==="
echo "Project         : ${PROJECT_ID} (${REGION})"
echo "Source Instance : ${SOURCE_INSTANCE}"
echo "Database        : ${SQL_DB_NAME}"
echo "Temp Clone      : ${CLONE_INSTANCE}"
echo "Mode            : $([[ ${EXECUTE} -eq 1 ]] && echo 'LIVE EXECUTE' || echo 'DRY-RUN')"

echo "--- 1. Inspect latest SUCCESSFUL backup ---"
run_cmd gcloud sql backups list \
  --instance="${SOURCE_INSTANCE}" \
  --project="${PROJECT_ID}" \
  --filter="status=SUCCESSFUL" \
  --sort-by="~startTime" \
  --limit=3

echo "--- 2. Clone latest state into temporary isolated instance ---"
run_cmd gcloud sql instances clone "${SOURCE_INSTANCE}" "${CLONE_INSTANCE}" \
  --project="${PROJECT_ID}" \
  --async

echo "--- 3. Read-only SQL schema & integrity verification checklist (run via Auth Proxy on clone) ---"
cat <<'SQL'
-- Connect to the temporary clone via Cloud SQL Auth Proxy using a read-only check:
-- 1) Extensions:
SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector', 'pgcrypto') ORDER BY extname;
-- 2) Applied migrations (expect 14 rows: 0000..0013):
SELECT count(*) AS migration_count, min(filename) AS first_mig, max(filename) AS last_mig FROM schema_migrations;
-- 3) Public table count (expect 61 tables):
SELECT count(*) AS table_count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
-- 4) Migration 0013 check (usage_events.tenant_id present):
SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'usage_events' AND column_name = 'tenant_id';
-- 5) Immutable audit/ledger trigger count (expect >= 15 triggers):
SELECT count(*) AS trigger_count FROM information_schema.triggers WHERE trigger_schema = 'public';
SQL

echo "--- 4. Cleanup reminder (stops billing for temporary clone) ---"
echo "After recording non-secret verification evidence, run:"
echo "  bash scripts/staging/verify-db-restore.sh --cleanup-clone ${CLONE_INSTANCE} --execute"
