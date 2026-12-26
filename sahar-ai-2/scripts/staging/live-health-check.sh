#!/usr/bin/env bash
# ==============================================================================
# SAHAR AI 2.0 — Post-Provisioning Staging Health Check Script
# DEFAULT: --dry-run (performs ZERO network calls!)
# To run against live staging after provisioning, pass:
#   bash sahar-ai-2/scripts/staging/live-health-check.sh --execute --base-url https://<STAGING_URL>
# ==============================================================================
set -euo pipefail

MODE="dry-run"
BASE_URL=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      MODE="dry-run"
      shift
      ;;
    --execute)
      MODE="execute"
      shift
      ;;
    --base-url)
      BASE_URL="${2:-}"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      echo "Usage: $0 [--dry-run | --execute --base-url https://<STAGING_CLOUD_RUN_URL>]" >&2
      exit 2
      ;;
  esac
done

echo "=== SAHAR AI 2.0 Phase 6 Staging Health Check (mode: ${MODE}) ==="

if [[ "${MODE}" == "dry-run" ]]; then
  echo "[DRY-RUN] Planned checks (no network requests sent):"
  echo "  1. GET <BASE_URL>/healthz                      -> expect HTTP 200, phase=6, isolatedFromSaharUz=true"
  echo "  2. GET <BASE_URL>/readyz                       -> expect HTTP 200, all 6 checks healthy (postgres, redis+TLS, firebaseAuth, gcsStorage, malwareScanner, embeddings)"
  echo "  3. GET <BASE_URL>/api/v1/meta/architecture     -> expect HTTP 200, saharUzDirectDbAccess=false, aiSelfApprovalAllowed=false"
  echo "  4. GET <BASE_URL>/api/v1/conversations         -> expect HTTP 401 (unauthenticated denied)"
  echo "  5. GET <BASE_URL>/api/v1/memories              -> expect HTTP 401 (unauthenticated denied)"
  echo "  6. GET <BASE_URL>/api/v1/attachments           -> expect HTTP 401 (unauthenticated denied)"
  echo "[DRY-RUN] Complete. Pass --execute --base-url https://<STAGING_URL> only after approved provisioning."
  exit 0
fi

if [[ -z "${BASE_URL}" ]]; then
  echo "ERROR: --base-url is required with --execute." >&2
  exit 2
fi

if [[ "${BASE_URL}" != https://* ]]; then
  echo "ERROR: Staging --base-url must use https://." >&2
  exit 2
fi

if echo "${BASE_URL}" | grep -Eqi '(sahar-uz|sahardana|prod)'; then
  echo "ERROR: Refusing to execute against a production/SAHAR.UZ URL." >&2
  exit 2
fi

BASE_URL="${BASE_URL%/}"
FAIL=0

check_status() {
  local name="$1"
  local url="$2"
  local expected="$3"
  local code
  code="$(curl -sS -o /dev/null -w "%{http_code}" --max-time 10 "${url}")"
  if [[ "${code}" == "${expected}" ]]; then
    echo "  [PASS] ${name} -> HTTP ${code}"
  else
    echo "  [FAIL] ${name} -> HTTP ${code} (expected ${expected})"
    FAIL=1
  fi
}

check_status "GET /healthz" "${BASE_URL}/healthz" "200"
check_status "GET /readyz" "${BASE_URL}/readyz" "200"
check_status "GET /api/v1/meta/architecture" "${BASE_URL}/api/v1/meta/architecture" "200"
check_status "GET /api/v1/conversations (unauth)" "${BASE_URL}/api/v1/conversations" "401"
check_status "GET /api/v1/memories (unauth)" "${BASE_URL}/api/v1/memories" "401"
check_status "GET /api/v1/attachments (unauth)" "${BASE_URL}/api/v1/attachments" "401"

if [[ "${FAIL}" -ne 0 ]]; then
  echo "Result: FAIL"
  exit 1
fi

echo "Result: PASS (all smoke HTTP assertions succeeded)."
