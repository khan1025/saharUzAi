#!/usr/bin/env bash
# ==============================================================================
# SAHAR AI 2.0 — Isolated Staging Operator Launch Helper (SAFE BY DEFAULT)
#
# Usage:
#   bash scripts/staging/operator-launch.sh --step <STEP> [--execute]
#
# Default mode is --dry-run (prints exact commands, performs ZERO cloud changes).
# Pass --execute ONLY from an authorized operator workstation with gcloud,
# terraform, docker, and firebase CLI installed and authenticated.
#
# Steps (run in order):
#   bootstrap       Verify/create isolated GCP project & versioned tfstate bucket
#   tf-validate     Run terraform init -backend=false && validate
#   tf-apply-core   Apply core infra with enable_cloud_run_service=false
#   secrets         Interactively populate Secret Manager versions via hidden stdin
#   build-push      Build Dockerfile & push image to Artifact Registry
#   migrate         Take pre-migration Cloud SQL backup & run sahar-ai-2-migrate
#   deploy-api      Apply Terraform with enable_cloud_run_service=true
#   deploy-web      Build apps/web and deploy to Firebase Hosting (staging project)
#   verify          Run live-health-check.sh against the deployed staging API
#   all-dry-run     Print all steps in dry-run mode
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
TF_DIR="${ROOT_DIR}/infra/terraform"

PROJECT_ID="${PROJECT_ID:-sahar-ai-2-staging}"
REGION="${REGION:-europe-west1}"
TFSTATE_BUCKET="${TFSTATE_BUCKET:-sahar-ai-2-staging-tfstate}"
SQL_INSTANCE="${SQL_INSTANCE:-sahar-ai-2-staging-pg16}"
SQL_DB_NAME="${SQL_DB_NAME:-sahar_ai_2_staging}"
AR_REPO="${AR_REPO:-sahar-ai-2}"
MIGRATE_JOB="${MIGRATE_JOB:-sahar-ai-2-migrate}"
API_SERVICE="${API_SERVICE:-sahar-ai-2-api}"
IMAGE_TAG="${IMAGE_TAG:-staging-$(date -u +%Y%m%d-%H%M%S)}"
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/api:${IMAGE_TAG}"

STEP=""
EXECUTE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --step)
      STEP="${2:-}"
      shift 2
      ;;
    --execute)
      EXECUTE=1
      shift
      ;;
    --dry-run)
      EXECUTE=0
      shift
      ;;
    -h|--help)
      sed -n '2,25p' "$0"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

if [[ -z "${STEP}" ]]; then
  STEP="all-dry-run"
fi

# Hard isolation guard — abort immediately if target resembles production.
if [[ ! "${PROJECT_ID}" =~ ^sahar-ai-2- ]] || [[ "${PROJECT_ID,,}" =~ (prod|sahar-uz|sahardana) ]]; then
  echo "ABORT: PROJECT_ID='${PROJECT_ID}' violates strict sahar-ai-2-* staging isolation." >&2
  exit 1
fi
if [[ "${SQL_DB_NAME,,}" =~ (prod|sahar-uz|sahardana) ]]; then
  echo "ABORT: SQL_DB_NAME='${SQL_DB_NAME}' violates staging isolation." >&2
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

confirm_live() {
  local msg="$1"
  if [[ "${EXECUTE}" -eq 1 ]]; then
    echo "=== LIVE ACTION CONFIRMATION ==="
    echo "Project : ${PROJECT_ID} (${REGION})"
    echo "Action  : ${msg}"
    read -r -p "Type '${PROJECT_ID}' to proceed: " reply
    if [[ "${reply}" != "${PROJECT_ID}" ]]; then
      echo "ABORTED by operator." >&2
      exit 1
    fi
  fi
}

step_bootstrap() {
  echo "--- STEP: bootstrap ---"
  require_cli gcloud
  confirm_live "Create/verify project ${PROJECT_ID} and versioned bucket gs://${TFSTATE_BUCKET}"
  run_cmd gcloud projects describe "${PROJECT_ID}"
  run_cmd gcloud storage buckets describe "gs://${TFSTATE_BUCKET}"
  echo "# If bucket does not yet exist, create it once with:"
  echo "#   gcloud storage buckets create gs://${TFSTATE_BUCKET} --project=${PROJECT_ID} --location=${REGION} --uniform-bucket-level-access --public-access-prevention"
  echo "#   gcloud storage buckets update gs://${TFSTATE_BUCKET} --versioning"
  echo "# Then uncomment backend \"gcs\" in infra/terraform/versions.tf."
}

step_tf_validate() {
  echo "--- STEP: tf-validate ---"
  require_cli terraform
  run_cmd node "${SCRIPT_DIR}/validate-env.mjs" --template "${ROOT_DIR}/.env.staging.example"
  run_cmd node "${SCRIPT_DIR}/check-security-isolation.mjs"
  run_cmd terraform "-chdir=${TF_DIR}" init -backend=false -input=false
  run_cmd terraform "-chdir=${TF_DIR}" validate
}

step_tf_apply_core() {
  echo "--- STEP: tf-apply-core (enable_cloud_run_service=false) ---"
  require_cli terraform
  confirm_live "Apply core staging Terraform infrastructure (incurs GCP billing)"
  run_cmd terraform "-chdir=${TF_DIR}" init
  run_cmd terraform "-chdir=${TF_DIR}" plan -var="project_id=${PROJECT_ID}" -var="enable_cloud_run_service=false" -var="enable_budget_resource=true" -out=staging-core.tfplan
  run_cmd terraform "-chdir=${TF_DIR}" apply staging-core.tfplan
}

step_secrets() {
  echo "--- STEP: secrets (interactive stdin, never echoed or logged) ---"
  require_cli gcloud
  local required_secrets=(
    "sahar-ai-2-staging-sql-password"
    "sahar-ai-2-staging-sql-admin-password"
    "sahar-ai-2-staging-redis-password"
    "sahar-ai-2-staging-redis-tls-ca-cert-pem"
    "sahar-ai-2-staging-vault-master-key"
    "sahar-ai-2-staging-embedding-api-key"
    "sahar-ai-2-staging-analytics-pseudonym-secret"
  )
  confirm_live "Add Secret Manager versions in ${PROJECT_ID}"
  for sid in "${required_secrets[@]}"; do
    if [[ "${EXECUTE}" -eq 1 ]]; then
      read -rs -p "Enter value for ${sid} (blank to skip): " val
      echo ""
      if [[ -n "${val}" ]]; then
        printf '%s' "${val}" | gcloud secrets versions add "${sid}" --project="${PROJECT_ID}" --data-file=-
        echo "  added version to ${sid}"
      else
        echo "  skipped ${sid}"
      fi
      unset val
    else
      echo "[DRY-RUN] read -rs <value> | gcloud secrets versions add ${sid} --project=${PROJECT_ID} --data-file=-"
    fi
  done
}

step_build_push() {
  echo "--- STEP: build-push ---"
  require_cli docker
  require_cli gcloud
  confirm_live "Build & push container image ${IMAGE_URI}"
  run_cmd gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
  run_cmd docker build -f "${ROOT_DIR}/Dockerfile" -t "${IMAGE_URI}" "${ROOT_DIR}"
  run_cmd docker push "${IMAGE_URI}"
  echo "Image URI: ${IMAGE_URI}"
}

step_migrate() {
  echo "--- STEP: migrate (pre-migration backup + apply 0000-0013) ---"
  require_cli gcloud
  confirm_live "Backup ${SQL_INSTANCE} and execute ${MIGRATE_JOB} against ${SQL_DB_NAME} (applies 0000-0013)"
  local backup_desc="pre-phase6-mig-$(date -u +%Y%m%d-%H%M)"
  run_cmd gcloud sql backups create --instance="${SQL_INSTANCE}" --project="${PROJECT_ID}" --description="${backup_desc}"
  run_cmd gcloud sql backups list --instance="${SQL_INSTANCE}" --project="${PROJECT_ID}" --limit=3
  run_cmd gcloud run jobs execute "${MIGRATE_JOB}" --region="${REGION}" --project="${PROJECT_ID}" --wait
}

step_deploy_api() {
  echo "--- STEP: deploy-api (enable_cloud_run_service=true) ---"
  require_cli terraform
  confirm_live "Deploy ${API_SERVICE} with image ${IMAGE_URI}"
  run_cmd terraform "-chdir=${TF_DIR}" plan \
    -var="project_id=${PROJECT_ID}" \
    -var="enable_cloud_run_service=true" \
    -var="cloud_run_image=${IMAGE_URI}" \
    -out=staging-api.tfplan
  run_cmd terraform "-chdir=${TF_DIR}" apply staging-api.tfplan
}

step_deploy_web() {
  echo "--- STEP: deploy-web ---"
  require_cli npm
  require_cli firebase
  confirm_live "Build apps/web and deploy to Firebase Hosting project ${PROJECT_ID}"
  run_cmd npm --prefix "${ROOT_DIR}" --workspace @sahar-ai/web run build
  run_cmd firebase deploy --only hosting --project "${PROJECT_ID}"
}

step_verify() {
  echo "--- STEP: verify ---"
  require_cli gcloud
  if [[ "${EXECUTE}" -eq 1 ]]; then
    local api_url
    api_url="$(gcloud run services describe "${API_SERVICE}" --region="${REGION}" --project="${PROJECT_ID}" --format='value(status.url)')"
    bash "${SCRIPT_DIR}/live-health-check.sh" --url "${api_url}" --execute
  else
    echo "[DRY-RUN] API_URL=\$(gcloud run services describe ${API_SERVICE} --region=${REGION} --project=${PROJECT_ID} --format='value(status.url)')"
    echo "[DRY-RUN] bash ${SCRIPT_DIR}/live-health-check.sh --url <API_URL> --execute"
  fi
}

case "${STEP}" in
  bootstrap) step_bootstrap ;;
  tf-validate) step_tf_validate ;;
  tf-apply-core) step_tf_apply_core ;;
  secrets) step_secrets ;;
  build-push) step_build_push ;;
  migrate) step_migrate ;;
  deploy-api) step_deploy_api ;;
  deploy-web) step_deploy_web ;;
  verify) step_verify ;;
  all-dry-run)
    if [[ "${EXECUTE}" -eq 1 ]]; then
      echo "ERROR: 'all-dry-run' cannot be combined with --execute. Run one gated --step at a time." >&2
      exit 2
    fi
    step_bootstrap
    step_tf_validate
    step_tf_apply_core
    step_secrets
    step_build_push
    step_migrate
    step_deploy_api
    step_deploy_web
    step_verify
    ;;
  *)
    echo "ERROR: Unknown step '${STEP}'. Use --help for valid steps." >&2
    exit 2
    ;;
esac
