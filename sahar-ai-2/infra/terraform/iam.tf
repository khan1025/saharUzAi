# ==============================================================================
# SAHAR AI 2.0 — Least-Privilege IAM Service Accounts (STAGING ONLY)
# NO roles/owner, NO roles/editor, NO allUsers on private storage/DB/Redis/VM
# ==============================================================================

# 1. Cloud Run API runtime service account
resource "google_service_account" "api_runner" {
  project      = var.project_id
  account_id   = "sahar-ai-2-runner"
  display_name = "SAHAR AI 2.0 Staging API Runner"
  description  = "Least-privilege runtime identity for Cloud Run API service."

  depends_on = [google_project_service.enabled]
}

# 2. Dedicated database migration runner service account
resource "google_service_account" "db_migrator" {
  project      = var.project_id
  account_id   = "sahar-ai-2-migrator"
  display_name = "SAHAR AI 2.0 Staging DB Migrator"
  description  = "Dedicated identity used only to execute forward-only SQL migrations (0000-0013+)."

  depends_on = [google_project_service.enabled]
}

# 3. Private ClamAV VM service account (logging + monitoring only)
resource "google_service_account" "clamav_vm" {
  project      = var.project_id
  account_id   = "sahar-ai-2-clamav-vm"
  display_name = "SAHAR AI 2.0 Staging ClamAV VM"
  description  = "Minimal identity for private ClamAV GCE VM (no DB/storage/secret access)."

  depends_on = [google_project_service.enabled]
}

# --- API Runner IAM Bindings ---

# Required because services/api/src/middleware/auth.ts calls verifyIdToken(idToken, true)
# (checkRevoked: true). Normal unrevoked verification alone does not require this role.
resource "google_project_iam_member" "runner_firebase_auth_viewer" {
  project = var.project_id
  role    = "roles/firebaseauth.viewer"
  member  = "serviceAccount:${google_service_account.api_runner.email}"
}

resource "google_project_iam_member" "runner_cloudsql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.api_runner.email}"
}

resource "google_project_iam_member" "runner_log_writer" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.api_runner.email}"
}

# Bucket-scoped object read/write/delete ONLY on the private attachments bucket
resource "google_storage_bucket_iam_member" "runner_attachments_object_user" {
  bucket = google_storage_bucket.attachments.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.api_runner.email}"
}

# --- DB Migrator IAM Bindings ---

resource "google_project_iam_member" "migrator_cloudsql_client" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.db_migrator.email}"
}

resource "google_project_iam_member" "migrator_log_writer" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.db_migrator.email}"
}

# --- ClamAV VM IAM Bindings (zero access to app secrets, DB, Redis, or GCS) ---

resource "google_project_iam_member" "clamav_log_writer" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.clamav_vm.email}"
}

resource "google_project_iam_member" "clamav_metric_writer" {
  project = var.project_id
  role    = "roles/monitoring.metricWriter"
  member  = "serviceAccount:${google_service_account.clamav_vm.email}"
}

# NOTE: Per-secret `google_secret_manager_secret_iam_member` bindings are declared
# in secrets.tf so each service account only reads the exact secrets it requires.
