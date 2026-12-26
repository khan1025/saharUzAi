# ==============================================================================
# SAHAR AI 2.0 — Cloud Run v2 API Service (STAGING ONLY)
# - Direct VPC Egress (subnet >= /26, PRIVATE_RANGES_ONLY) — NO Serverless VPC Connector
# - Scale-to-zero (min_instance_count = 0) for ON-DEMAND cost control
# - Secret Manager mounts only — NO plaintext secret env vars
# - Strict fail-closed staging flags:
#     REDIS_TLS=true, ATTACHMENT_STORAGE_BACKEND=gcs, MALWARE_SCANNER_MODE=clamd,
#     EMBEDDING_PROVIDER=gemini, EMBEDDING_MODEL=gemini-embedding-001,
#     EMBEDDING_DIMENSIONS=1536, SAHAR_UZ_ENABLE_WRITES=false, MCP_ALLOW_STDIO=false
# ==============================================================================

resource "google_cloud_run_v2_service" "api" {
  count = var.enable_cloud_run_service ? 1 : 0

  name                = "sahar-ai-2-api"
  project             = var.project_id
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = var.enable_deletion_protection
  labels              = local.common_labels

  template {
    service_account = google_service_account.api_runner.email
    timeout         = "300s"
    max_instance_request_concurrency = 80

    scaling {
      min_instance_count = 0
      max_instance_count = 3
    }

    # Direct VPC Egress (replaces legacy Serverless VPC Access connector)
    vpc_access {
      egress = "PRIVATE_RANGES_ONLY"
      network_interfaces {
        network    = google_compute_network.vpc.name
        subnetwork = google_compute_subnetwork.cloudrun_egress.name
      }
    }

    # Cloud SQL Auth Proxy Unix socket mount (/cloudsql/<PROJECT>:<REGION>:<INSTANCE>)
    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [local.sql_connection_name]
      }
    }

    containers {
      image = var.cloud_run_image

      ports {
        name           = "http1"
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "1Gi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      # --- Non-secret runtime configuration ---
      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "APP_ENV"
        value = "staging"
      }
      env {
        name  = "BIND_HOST"
        value = "0.0.0.0"
      }
      env {
        name  = "LOG_LEVEL"
        value = "info"
      }
      env {
        name  = "WEB_ORIGIN"
        value = var.web_origin
      }

      # --- Hard safety guardrails ---
      env {
        name  = "SAHAR_UZ_ENABLE_WRITES"
        value = "false"
      }
      env {
        name  = "MCP_ALLOW_STDIO"
        value = "false"
      }
      env {
        name  = "AI_ALLOW_PRIVATE_URLS"
        value = "false"
      }
      env {
        name  = "MCP_EXTERNAL_EXECUTION_ENABLED"
        value = "false"
      }
      env {
        name  = "AGENT_SCHEDULER_ENABLED"
        value = "false"
      }
      env {
        name  = "WORKFLOW_TRIGGERS_ENABLED"
        value = "false"
      }
      env {
        name  = "MARKETPLACE_EXTERNAL_EXECUTION_ENABLED"
        value = "false"
      }

      # --- Cloud SQL PostgreSQL 16 + pgvector (Unix socket) ---
      env {
        name  = "SQL_HOST"
        value = "/cloudsql/${local.sql_connection_name}"
      }
      env {
        name  = "SQL_PORT"
        value = "5432"
      }
      env {
        name  = "SQL_DB_NAME"
        value = google_sql_database.app_db.name
      }
      env {
        name  = "SQL_USER"
        value = "sahar_ai_app"
      }
      env {
        name  = "SQL_SSL"
        value = "false" # Transport encrypted by Cloud SQL Auth Proxy Unix socket
      }

      # --- Memorystore Redis 7 (strict TLS + CA validation) ---
      env {
        name  = "REDIS_HOST"
        value = local.redis_host
      }
      env {
        name  = "REDIS_PORT"
        value = tostring(local.redis_port)
      }
      env {
        name  = "REDIS_DB"
        value = "0"
      }
      env {
        name  = "REDIS_TLS"
        value = "true"
      }

      # --- Private GCS Attachment Storage ---
      env {
        name  = "ATTACHMENT_STORAGE_BACKEND"
        value = "gcs"
      }
      env {
        name  = "GCS_ATTACHMENTS_BUCKET"
        value = google_storage_bucket.attachments.name
      }
      env {
        name  = "GCS_SIGNED_URL_TTL_SECONDS"
        value = "120"
      }

      # --- Private ClamAV TCP Malware Scanner (fail-closed) ---
      env {
        name  = "MALWARE_SCANNER_MODE"
        value = "clamd"
      }
      env {
        name  = "CLAMD_HOST"
        value = var.enable_clamav_vm ? google_compute_address.clamav_internal_ip[0].address : ""
      }
      env {
        name  = "CLAMD_PORT"
        value = "3310"
      }
      env {
        name  = "CLAMD_TIMEOUT_MS"
        value = "10000"
      }

      # --- Gemini Embedding Provider (strict 1536 dims) ---
      env {
        name  = "EMBEDDING_PROVIDER"
        value = "gemini"
      }
      env {
        name  = "EMBEDDING_MODEL"
        value = var.embedding_model
      }
      env {
        name  = "EMBEDDING_DIMENSIONS"
        value = tostring(var.embedding_dimensions)
      }

      # --- Firebase Auth (server-side verification, checkRevoked: true) ---
      env {
        name  = "FIREBASE_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "SUPER_ADMIN_EMAILS"
        value = var.super_admin_emails
      }
      env {
        name  = "SUPER_ADMIN_FIREBASE_UIDS"
        value = var.super_admin_firebase_uids
      }

      # --- Secret Manager references (NO plaintext values!) ---
      env {
        name = "SQL_PASSWORD"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["SQL_PASSWORD"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "REDIS_PASSWORD"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["REDIS_PASSWORD"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "REDIS_TLS_CA_CERT_PEM"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["REDIS_TLS_CA_CERT_PEM"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "VAULT_MASTER_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["VAULT_MASTER_KEY"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "EMBEDDING_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["EMBEDDING_API_KEY"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "ANALYTICS_PSEUDONYM_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.secrets["ANALYTICS_PSEUDONYM_SECRET"].secret_id
            version = "latest"
          }
        }
      }

      startup_probe {
        http_get {
          path = "/healthz"
          port = 8080
        }
        initial_delay_seconds = 2
        period_seconds        = 5
        failure_threshold     = 6
      }

      liveness_probe {
        http_get {
          path = "/healthz"
          port = 8080
        }
        initial_delay_seconds = 10
        period_seconds        = 30
        timeout_seconds       = 5
        failure_threshold     = 3
      }
    }
  }

  lifecycle {
    precondition {
      condition     = var.enable_redis && var.enable_clamav_vm
      error_message = "Cloud Run staging API fails closed without Redis TLS and private ClamAV. Keep enable_redis=true and enable_clamav_vm=true whenever enable_cloud_run_service=true."
    }
  }

  depends_on = [
    google_project_service.enabled,
    google_secret_manager_secret_iam_member.runner_access,
    google_storage_bucket_iam_member.runner_attachments_object_user,
    google_project_iam_member.runner_firebase_auth_viewer,
    google_project_iam_member.runner_cloudsql_client,
  ]
}

# Explicit non-public Cloud Run invoker IAM allowlist (empty by default).
# Never bind public principals in Terraform.
resource "google_cloud_run_v2_service_iam_member" "api_invokers" {
  for_each = var.enable_cloud_run_service ? toset(var.cloud_run_invoker_members) : toset([])

  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.api[0].name
  role     = "roles/run.invoker"
  member   = each.value
}
