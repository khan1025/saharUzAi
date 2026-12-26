# ==============================================================================
# SAHAR AI 2.0 — Cloud SQL PostgreSQL 16 + pgvector & Memorystore Redis 7 (TLS)
# Strictly private networking only; NO public IPs, NO hardcoded passwords.
# ==============================================================================

# ------------------------------------------------------------------------------
# Cloud SQL PostgreSQL 16 (private IP only, Auth Proxy compatible)
# ------------------------------------------------------------------------------
resource "google_sql_database_instance" "postgres" {
  name                = "sahar-ai-2-staging-pg16"
  project             = var.project_id
  region              = var.region
  database_version    = "POSTGRES_16"
  deletion_protection = var.enable_deletion_protection

  settings {
    edition           = "ENTERPRISE"
    tier              = "db-custom-1-3840"
    availability_type = "ZONAL"
    activation_policy = var.enable_cloud_sql_running ? "ALWAYS" : "NEVER"

    disk_type             = "PD_SSD"
    disk_size             = 20
    disk_autoresize       = true
    disk_autoresize_limit = 50

    user_labels = local.common_labels

    ip_configuration {
      ipv4_enabled                                  = false
      private_network                               = google_compute_network.vpc.id
      enable_private_path_for_google_cloud_services = true
      ssl_mode                                      = "ENCRYPTED_ONLY"
    }

    backup_configuration {
      enabled                        = true
      start_time                     = "03:00"
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 7
        retention_unit   = "COUNT"
      }
    }

    maintenance_window {
      day          = 7
      hour         = 4
      update_track = "stable"
    }

    database_flags {
      name  = "max_connections"
      value = "50"
    }

    database_flags {
      name  = "log_checkpoints"
      value = "on"
    }

    insights_config {
      query_insights_enabled = true
      query_string_length    = 1024
    }
  }

  depends_on = [
    google_project_service.enabled,
    google_service_networking_connection.private_vpc_connection,
  ]
}

resource "google_sql_database" "app_db" {
  name     = "sahar_ai_2_staging"
  project  = var.project_id
  instance = google_sql_database_instance.postgres.name
}

# IMPORTANT: Database users (`sahar_ai_app` least-privilege runtime user and the
# migration admin user) and their passwords are NOT created in Terraform so no
# passwords ever enter terraform.tfstate. Create/rotate them securely using
# `gcloud sql users` and Secret Manager as documented in
# docs/staging/DEPLOYMENT_AND_ENV_RUNBOOK.md.

# ------------------------------------------------------------------------------
# Memorystore Redis 7 (Basic 1 GB, AUTH + TLS port 6378, private PSA only)
# NOTE: Memorystore Basic cannot pause. Set var.enable_redis = false when
# staging is idle for extended periods to stop ~$34-39/mo continuous billing.
# ------------------------------------------------------------------------------
resource "google_redis_instance" "cache" {
  count = var.enable_redis ? 1 : 0

  name                    = "sahar-ai-2-staging-redis7"
  project                 = var.project_id
  region                  = var.region
  tier                    = "BASIC"
  memory_size_gb          = 1
  redis_version           = "REDIS_7_0"
  display_name            = "SAHAR AI 2.0 Staging Redis 7 (TLS + AUTH)"
  authorized_network      = google_compute_network.vpc.id
  connect_mode            = "PRIVATE_SERVICE_ACCESS"
  auth_enabled            = true
  transit_encryption_mode = "SERVER_AUTHENTICATION"
  labels                  = local.common_labels

  maintenance_policy {
    weekly_maintenance_window {
      day = "SUNDAY"
      start_time {
        hours   = 4
        minutes = 0
        seconds = 0
        nanos   = 0
      }
    }
  }

  depends_on = [
    google_project_service.enabled,
    google_service_networking_connection.private_vpc_connection,
  ]
}
