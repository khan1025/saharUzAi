# ==============================================================================
# SAHAR AI 2.0 — Private GCS Attachments Bucket (STAGING ONLY)
# - Uniform bucket-level access enabled
# - Public access prevention enforced
# - Bucket-level softDeletePolicy (7 days / 604800s) — SEPARATE from lifecycle
# - Lifecycle rules: abort incomplete multipart uploads (1d) + test prefix (30d)
# - NO WORM retention lock (allows GDPR/user-requested attachment deletion)
# ==============================================================================

resource "google_storage_bucket" "attachments" {
  name                        = var.attachments_bucket_name
  project                     = var.project_id
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  labels                      = local.common_labels

  # Bucket-level soft delete retention policy (SEPARATE from lifecycle_rule!)
  soft_delete_policy {
    retention_duration_seconds = 604800 # 7 days
  }

  # Optional object versioning disabled in staging to limit duplicate byte storage;
  # soft_delete_policy already provides 7-day accidental-delete recovery.
  versioning {
    enabled = false
  }

  # Object lifecycle rule 1: abort stale incomplete multipart uploads after 1 day
  lifecycle_rule {
    action {
      type = "AbortIncompleteMultipartUpload"
    }
    condition {
      age = 1
    }
  }

  # Object lifecycle rule 2: auto-clean disposable staging test objects after 30 days
  lifecycle_rule {
    action {
      type = "Delete"
    }
    condition {
      age            = 30
      matches_prefix = ["private/test-"]
    }
  }

  # Explicitly NO `retention_policy` (WORM lock) so attachment deletion remains supported.

  depends_on = [google_project_service.enabled]
}
