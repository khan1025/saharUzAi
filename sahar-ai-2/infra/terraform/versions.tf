# ==============================================================================
# SAHAR AI 2.0 — Terraform Versions & Provider Configuration (STAGING ONLY)
# Target Project: sahar-ai-2-staging (isolated from SAHAR.UZ production)
# Status: PREPARED ONLY — DO NOT APPLY WITHOUT EXPLICIT AUTHORIZATION
# ==============================================================================

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.0"
    }
  }

  # Recommended remote state backend (create this private bucket BEFORE running
  # `terraform init`, with uniform bucket-level access, public access prevention
  # enforced, and versioning enabled). Never commit terraform.tfstate to git.
  #
  # backend "gcs" {
  #   bucket = "sahar-ai-2-staging-tfstate"
  #   prefix = "staging/core"
  # }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project               = var.project_id
  region                = var.region
  user_project_override = true
  billing_project       = var.project_id
}

locals {
  common_labels = {
    app           = "sahar-ai-2"
    environment   = "staging"
    phase         = "phase-6"
    managed_by    = "terraform"
    operating     = "on-demand"
    isolated_from = "sahar-uz-production"
  }

  sql_connection_name = google_sql_database_instance.postgres.connection_name
  redis_host          = var.enable_redis ? google_redis_instance.cache[0].host : ""
  redis_port          = var.enable_redis ? google_redis_instance.cache[0].port : 6378
}
