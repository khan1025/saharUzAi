# ==============================================================================
# SAHAR AI 2.0 — Non-Secret Terraform Outputs (STAGING ONLY)
# Never export passwords, API keys, or auth strings as Terraform outputs.
# ==============================================================================

output "project_id" {
  description = "Target isolated staging GCP project ID."
  value       = var.project_id
}

output "region" {
  description = "Deployed GCP region."
  value       = var.region
}

output "vpc_name" {
  description = "Isolated staging VPC name."
  value       = google_compute_network.vpc.name
}

output "cloudrun_egress_subnet" {
  description = "Direct VPC Egress subnet CIDR for Cloud Run."
  value       = google_compute_subnetwork.cloudrun_egress.ip_cidr_range
}

output "cloudsql_connection_name" {
  description = "Cloud SQL PostgreSQL 16 connection name for Auth Proxy mount."
  value       = google_sql_database_instance.postgres.connection_name
}

output "cloudsql_private_ip" {
  description = "Private IP address of Cloud SQL PostgreSQL 16 (no public IP)."
  value       = google_sql_database_instance.postgres.private_ip_address
}

output "cloudsql_database_name" {
  description = "Staging PostgreSQL database name."
  value       = google_sql_database.app_db.name
}

output "redis_host" {
  description = "Memorystore Redis 7 private host (empty if enable_redis=false)."
  value       = var.enable_redis ? google_redis_instance.cache[0].host : ""
}

output "redis_port" {
  description = "Memorystore Redis 7 TLS port (typically 6378)."
  value       = var.enable_redis ? google_redis_instance.cache[0].port : 6378
}

output "redis_ca_export_reminder" {
  description = "Reminder to export Memorystore CA cert into Secret Manager (never commit PEM)."
  value       = "Run: gcloud redis instances describe sahar-ai-2-staging-redis7 --region=${var.region} --project=${var.project_id} --format='value(serverCaCerts[0].cert)' | gcloud secrets versions add sahar-ai-2-staging-redis-tls-ca-cert-pem --data-file=- --project=${var.project_id}"
}

output "gcs_attachments_bucket" {
  description = "Private GCS attachments bucket name."
  value       = google_storage_bucket.attachments.name
}

output "clamav_internal_ip" {
  description = "Private internal IP for ClamAV clamd TCP 3310 (empty if enable_clamav_vm=false)."
  value       = var.enable_clamav_vm ? google_compute_address.clamav_internal_ip[0].address : ""
}

output "api_runner_service_account" {
  description = "Cloud Run runtime service account email."
  value       = google_service_account.api_runner.email
}

output "db_migrator_service_account" {
  description = "Database migrator service account email."
  value       = google_service_account.db_migrator.email
}

output "clamav_vm_service_account" {
  description = "ClamAV VM service account email."
  value       = google_service_account.clamav_vm.email
}

output "artifact_registry_repo" {
  description = "Artifact Registry Docker repository path."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.api.repository_id}"
}

output "cloud_run_url" {
  description = "Staging Cloud Run API URL (empty until enable_cloud_run_service=true)."
  value       = var.enable_cloud_run_service ? google_cloud_run_v2_service.api[0].uri : ""
}
