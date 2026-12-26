# ==============================================================================
# SAHAR AI 2.0 — Monthly Staging Billing Budget Alert ($150/month)
# IMPORTANT: GCP Billing Budget alerts DO NOT automatically stop spending or
# shut down resources. Manual or automated shutdown steps are documented in
# docs/staging/COST_CONTROLS_AND_OPERATIONS.md.
# ==============================================================================

resource "google_monitoring_notification_channel" "budget_email" {
  count = var.enable_budget_resource ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging Budget Alerts"
  type         = "email"
  labels = {
    email_address = var.budget_alert_email
  }

  depends_on = [google_project_service.enabled]
}

data "google_project" "staging" {
  count      = var.enable_budget_resource ? 1 : 0
  project_id = var.project_id
}

resource "google_billing_budget" "staging_monthly" {
  count = var.enable_budget_resource ? 1 : 0

  billing_account = var.billing_account_id
  display_name    = "sahar-ai-2-staging-monthly-${var.budget_amount_usd}-usd"

  budget_filter {
    projects               = ["projects/${data.google_project.staging[0].number}"]
    calendar_period        = "MONTH"
    credit_types_treatment = "INCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      currency_code = "USD"
      units         = tostring(var.budget_amount_usd)
    }
  }

  threshold_rules {
    threshold_percent = 0.25
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 0.50
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 0.80
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 1.00
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 1.00
    spend_basis       = "FORECASTED_SPEND"
  }

  all_updates_rule {
    monitoring_notification_channels = [
      google_monitoring_notification_channel.budget_email[0].id
    ]
    disable_default_iam_recipients = true
  }

  depends_on = [google_project_service.enabled]
}
