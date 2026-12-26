# ==============================================================================
# SAHAR AI 2.0 — Dedicated Firebase Staging Project Prerequisites
# Strictly isolated from SAHAR.UZ Firebase project.
# Test accounts and passwords are NEVER defined in Terraform.
# ==============================================================================

resource "google_firebase_project" "staging" {
  count    = var.enable_firebase_resources ? 1 : 0
  provider = google-beta
  project  = var.project_id

  depends_on = [google_project_service.enabled]
}

resource "google_identity_platform_config" "staging" {
  count    = var.enable_firebase_resources ? 1 : 0
  provider = google-beta
  project  = var.project_id

  sign_in {
    allow_duplicate_emails = false

    email {
      enabled           = true
      password_required = true
    }

    anonymous {
      enabled = false
    }
  }

  depends_on = [google_firebase_project.staging]
}

# Manual post-apply step (documented in docs/staging/DEPLOYMENT_AND_ENV_RUNBOOK.md):
# - Register a Firebase Web App inside `sahar-ai-2-staging` to obtain public
#   VITE_FIREBASE_API_KEY / VITE_FIREBASE_AUTH_DOMAIN values.
# - If Google Sign-In (google.com IdP) is required by the staging web app, enable
#   it out-of-band in Firebase Console (Authentication -> Sign-in method -> Google)
#   or via Identity Toolkit API so the OAuth client secret is NEVER stored in
#   Terraform variables or Terraform state.
# - Create 3 isolated staging test users (USER_A, USER_B, SUPER_ADMIN) via
#   Firebase Console or Identity Toolkit CLI without committing passwords.
