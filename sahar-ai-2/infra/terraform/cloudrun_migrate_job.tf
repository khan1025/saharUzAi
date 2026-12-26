# ==============================================================================
# SAHAR AI 2.0 — Cloud Run v2 Database Migration Job (STAGING ONLY)
# - Runs under dedicated least-privilege `sahar-ai-2-migrator` SA
# - Mounts ONLY SQL_ADMIN_PASSWORD from Secret Manager (never accessible to API runner)
# - Direct VPC Egress + Cloud SQL Auth Proxy Unix socket (no public DB IP)
# - Executed manually ONLY after explicit authorization and pre-migration backup
# ==============================================================================

resource "google_cloud_run_v2_job" "db_migrate" {
  count = var.enable_cloud_run_service ? 1 : 0

  name                = "sahar-ai-2-migrate"
  project             = var.project_id
  location            = var.region
  deletion_protection = false
  labels              = local.common_labels

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.db_migrator.email
      timeout         = "600s"
      max_retries     = 0

      vpc_access {
        egress = "PRIVATE_RANGES_ONLY"
        network_interfaces {
          network    = google_compute_network.vpc.name
          subnetwork = google_compute_subnetwork.cloudrun_egress.name
        }
      }

      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [local.sql_connection_name]
        }
      }

      containers {
        image   = var.cloud_run_image
        command = ["node"]
        args    = ["services/api/dist/src/db/migrate.js"]

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        volume_mounts {
          name       = "cloudsql"
          mount_path = "/cloudsql"
        }

        env {
          name  = "NODE_ENV"
          value = "production"
        }
        env {
          name  = "APP_ENV"
          value = "staging"
        }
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
          name  = "SQL_ADMIN_USER"
          value = "postgres"
        }
        env {
          name  = "SQL_SSL"
          value = "false" # Encrypted by Cloud SQL Auth Proxy Unix socket
        }
        env {
          name = "SQL_ADMIN_PASSWORD"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.secrets["SQL_ADMIN_PASSWORD"].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  depends_on = [
    google_project_service.enabled,
    google_secret_manager_secret_iam_member.migrator_access,
    google_project_iam_member.migrator_cloudsql_client,
  ]
}
