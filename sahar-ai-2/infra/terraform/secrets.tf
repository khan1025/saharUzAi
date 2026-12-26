# ==============================================================================
# SAHAR AI 2.0 — Secret Manager Shells ONLY (ZERO secret values in Terraform!)
# Populate versions out-of-band via gcloud CLI / stdin so no secret ever enters
# git, variables, or terraform.tfstate.
# ==============================================================================

locals {
  # Runtime secrets mounted into Cloud Run API runner
  runtime_secrets = toset([
    "SQL_PASSWORD",
    "REDIS_PASSWORD",
    "REDIS_TLS_CA_CERT_PEM",
    "VAULT_MASTER_KEY",
    "EMBEDDING_API_KEY",
    "ANALYTICS_PSEUDONYM_SECRET",
  ])

  # Admin/migration secrets restricted strictly to db_migrator SA
  migrator_secrets = toset([
    "SQL_ADMIN_PASSWORD",
  ])

  # Optional provider secrets (add versions only when testing Phase 2 providers)
  optional_provider_secrets = toset([
    "GEMINI_API_KEY",
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "DEEPSEEK_API_KEY",
    "GROQ_API_KEY",
    "OPENROUTER_API_KEY",
  ])

  all_secret_names = setunion(
    local.runtime_secrets,
    local.migrator_secrets,
    local.optional_provider_secrets,
  )
}

resource "google_secret_manager_secret" "secrets" {
  for_each = local.all_secret_names

  project   = var.project_id
  secret_id = "sahar-ai-2-staging-${lower(replace(each.value, "_", "-"))}"
  labels    = local.common_labels

  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }

  depends_on = [google_project_service.enabled]
}

# Least-privilege per-secret access for Cloud Run API runner
resource "google_secret_manager_secret_iam_member" "runner_access" {
  for_each = local.runtime_secrets

  project   = var.project_id
  secret_id = google_secret_manager_secret.secrets[each.value].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api_runner.email}"
}

# Least-privilege access to migration admin password strictly for DB migrator SA
resource "google_secret_manager_secret_iam_member" "migrator_access" {
  for_each = local.migrator_secrets

  project   = var.project_id
  secret_id = google_secret_manager_secret.secrets[each.value].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.db_migrator.email}"
}
