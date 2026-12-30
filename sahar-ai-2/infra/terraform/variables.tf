# ==============================================================================
# SAHAR AI 2.0 — Terraform Input Variables (STAGING ONLY)
# Zero secrets or production identifiers belong in this file.
# ==============================================================================

variable "project_id" {
  description = "Dedicated isolated GCP/Firebase project ID for SAHAR AI 2.0 staging."
  type        = string
  default     = "sahar-ai-2-staging"

  validation {
    condition     = can(regex("^sahar-ai-2-", var.project_id)) && !can(regex("prod|sahar-uz", var.project_id))
    error_message = "project_id must target an isolated sahar-ai-2-* non-production project."
  }
}

variable "region" {
  description = "Primary GCP region confirmed for Cloud Run, Cloud SQL, Memorystore, GCS, and ClamAV VM."
  type        = string
  default     = "europe-west1"

  validation {
    condition     = var.region == "europe-west1"
    error_message = "Confirmed staging region is europe-west1."
  }
}

variable "zone" {
  description = "Primary GCP zone for zonal staging resources (ClamAV VM, Cloud SQL zonal preference)."
  type        = string
  default     = "europe-west1-b"
}

variable "billing_account_id" {
  description = "GCP Billing Account ID (format: 012345-6789AB-CDEF01). Supplied at plan/apply time; never commit."
  type        = string
  default     = ""
}

variable "budget_amount_usd" {
  description = "Monthly staging budget alert threshold in USD (alert only; does NOT auto-stop spending)."
  type        = number
  default     = 150

  validation {
    condition     = var.budget_amount_usd >= 10 && var.budget_amount_usd <= 500
    error_message = "budget_amount_usd must be between 10 and 500 for staging."
  }
}

variable "budget_alert_email" {
  description = "Email address for Cloud Monitoring budget alert notifications."
  type        = string
  default     = ""
}

variable "enable_budget_resource" {
  description = "Set to true once billing_account_id and budget_alert_email are supplied."
  type        = bool
  default     = false
}

# --- Networking ---
variable "vpc_subnet_cidr" {
  description = "Direct VPC Egress subnet CIDR for Cloud Run (minimum /26 required by Cloud Run)."
  type        = string
  default     = "10.40.0.0/26"
}

variable "clamav_subnet_cidr" {
  description = "Private internal subnet CIDR for the dedicated ClamAV GCE VM."
  type        = string
  default     = "10.40.1.0/28"
}

variable "psa_prefix_length" {
  description = "Prefix length for Private Service Access peering range (Cloud SQL + Memorystore)."
  type        = number
  default     = 20
}

# --- ON-DEMAND Cost Control Toggles ---
variable "enable_cloud_sql_running" {
  description = "Set false when staging is idle to stop Cloud SQL compute billing (disk/backups still bill)."
  type        = bool
  default     = true
}

variable "enable_redis" {
  description = "Memorystore Basic cannot pause. Set false during extended idle periods to delete & stop ~$34-39/mo billing."
  type        = bool
  default     = true
}

variable "enable_clamav_vm" {
  description = "Set false to stop/skip the private ClamAV GCE VM (disk still bills if VM exists and is stopped)."
  type        = bool
  default     = true
}

variable "clamav_machine_type" {
  description = "Dedicated private GCE machine type for clamd (requires >= 3-4 GB RAM for signature DB)."
  type        = string
  default     = "e2-medium"
}

variable "enable_deletion_protection" {
  description = "Keep true for normal staging operation; explicitly set false only during approved teardown."
  type        = bool
  default     = true
}

# --- Application & Security ---
variable "attachments_bucket_name" {
  description = "Globally unique private GCS bucket name for staging attachments."
  type        = string
  default     = "sahar-ai-2-staging-attachments"

  validation {
    condition     = !can(regex("prod|sahar-uz", var.attachments_bucket_name))
    error_message = "attachments_bucket_name must be isolated from SAHAR.UZ production."
  }
}

variable "cloud_run_image" {
  description = "Artifact Registry container image URI for sahar-ai-2-api (replace placeholder before deploy)."
  type        = string
  default     = "europe-west1-docker.pkg.dev/sahar-ai-2-staging/sahar-ai-2/api:PHASE6_STAGING_PLACEHOLDER"
}

variable "web_origin" {
  description = "Allowed CORS origin(s) for the staging web frontend (comma-separated HTTPS origins)."
  type        = string
  default     = "https://sahar-ai-2-staging.web.app"
}

variable "super_admin_emails" {
  description = "Comma-separated staging SUPER_ADMIN email(s). Never commit personal/production credentials."
  type        = string
  default     = ""
}

variable "super_admin_firebase_uids" {
  description = "Comma-separated staging SUPER_ADMIN Firebase UID(s)."
  type        = string
  default     = ""
}

variable "embedding_model" {
  description = "Confirmed embedding model (Phase 3+)."
  type        = string
  default     = "gemini-embedding-001"
}

variable "embedding_dimensions" {
  description = "Confirmed embedding vector dimensions (must match PostgreSQL vector(1536))."
  type        = number
  default     = 1536

  validation {
    condition     = var.embedding_dimensions == 1536
    error_message = "embedding_dimensions must remain 1536 to match migration 0002 pgvector schema."
  }
}

variable "enable_firebase_resources" {
  description = "Set true to manage Firebase project activation & Identity Platform config via Terraform."
  type        = bool
  default     = true
}

variable "enable_cloud_run_service" {
  description = "Set true once Artifact Registry image is built and Secret Manager versions are populated."
  type        = bool
  default     = false
}

variable "artifact_registry_repo_id" {
  description = "Artifact Registry Docker repository ID for staging container images."
  type        = string
  default     = "sahar-ai-2"
}

variable "cloud_run_invoker_members" {
  description = "Explicit IAM principals allowed to invoke the staging Cloud Run API (no public bindings). Example: [\"user:operator@example.com\"]."
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for m in var.cloud_run_invoker_members : can(regex("^(user|serviceAccount|group|domain):", m))
    ])
    error_message = "Every entry in cloud_run_invoker_members must be an explicit user:, serviceAccount:, group:, or domain: IAM principal."
  }
}

# --- Monitoring & Alerting ---
variable "enable_monitoring_alerts" {
  description = "Set true once staging is deployed and monitoring_alert_email (or budget_alert_email) is configured."
  type        = bool
  default     = false
}

variable "monitoring_alert_email" {
  description = "Optional email for Cloud Monitoring uptime & operational alerts (falls back to budget_alert_email when empty)."
  type        = string
  default     = ""
}

