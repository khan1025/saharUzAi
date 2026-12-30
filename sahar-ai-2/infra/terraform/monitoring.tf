# ==============================================================================
# SAHAR AI 2.0 — Cloud Monitoring Uptime Checks & Alert Policies (STAGING ONLY)
# Opt-in via var.enable_monitoring_alerts = true (after API & email are set).
# Zero secrets or production identifiers belong in this file.
# ==============================================================================

locals {
  effective_alert_email = var.monitoring_alert_email != "" ? var.monitoring_alert_email : var.budget_alert_email
  monitoring_enabled    = var.enable_monitoring_alerts && local.effective_alert_email != ""
}

resource "google_monitoring_notification_channel" "ops_email" {
  count = local.monitoring_enabled ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging Operational Alerts"
  type         = "email"
  labels = {
    email_address = local.effective_alert_email
  }

  depends_on = [google_project_service.enabled]
}

# HTTPS uptime check against Cloud Run /healthz once service is deployed
resource "google_monitoring_uptime_check_config" "api_healthz" {
  count = local.monitoring_enabled && var.enable_cloud_run_service ? 1 : 0

  project      = var.project_id
  display_name = "sahar-ai-2-staging-api-healthz"
  timeout      = "10s"
  period       = "300s"

  http_check {
    path         = "/healthz"
    port         = 443
    use_ssl      = true
    validate_ssl = true
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = trimsuffix(replace(google_cloud_run_v2_service.api[0].uri, "https://", ""), "/")
    }
  }

  depends_on = [google_cloud_run_v2_service.api]
}

# Alert: Cloud Run API uptime check failing
resource "google_monitoring_alert_policy" "api_uptime_down" {
  count = local.monitoring_enabled && var.enable_cloud_run_service ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging — API /healthz Down"
  combiner     = "OR"

  conditions {
    display_name = "Uptime check failure"
    condition_threshold {
      filter          = "resource.type = \"uptime_url\" AND metric.type = \"monitoring.googleapis.com/uptime_check/check_passed\" AND metric.label.check_id = \"${google_monitoring_uptime_check_config.api_healthz[0].uptime_check_id}\""
      comparison      = "COMPARISON_LT"
      threshold_value = 1
      duration        = "300s"

      aggregations {
        alignment_period     = "60s"
        per_series_aligner   = "ALIGN_NEXT_OLDER"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.host"]
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.ops_email[0].id]
  alert_strategy {
    auto_close = "1800s"
  }
}

# Alert: Cloud Run 5xx error spike
resource "google_monitoring_alert_policy" "api_5xx_errors" {
  count = local.monitoring_enabled && var.enable_cloud_run_service ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging — Cloud Run 5xx Errors"
  combiner     = "OR"

  conditions {
    display_name = "5xx response count > 5 in 5m"
    condition_threshold {
      filter          = "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"sahar-ai-2-api\" AND metric.type = \"run.googleapis.com/request_count\" AND metric.labels.response_code_class = \"5xx\""
      comparison      = "COMPARISON_GT"
      threshold_value = 5
      duration        = "300s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.ops_email[0].id]
  alert_strategy {
    auto_close = "1800s"
  }
}

# Alert: Cloud SQL CPU utilization > 80%
resource "google_monitoring_alert_policy" "sql_high_cpu" {
  count = local.monitoring_enabled ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging — Cloud SQL High CPU"
  combiner     = "OR"

  conditions {
    display_name = "PostgreSQL CPU > 80% for 5m"
    condition_threshold {
      filter          = "resource.type = \"cloudsql_database\" AND resource.labels.database_id = \"${var.project_id}:${google_sql_database_instance.postgres.name}\" AND metric.type = \"cloudsql.googleapis.com/database/cpu/utilization\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.80
      duration        = "300s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.ops_email[0].id]
  alert_strategy {
    auto_close = "1800s"
  }
}

# Alert: Cloud SQL disk utilization > 80%
resource "google_monitoring_alert_policy" "sql_high_disk" {
  count = local.monitoring_enabled ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging — Cloud SQL High Disk"
  combiner     = "OR"

  conditions {
    display_name = "PostgreSQL disk > 80% for 5m"
    condition_threshold {
      filter          = "resource.type = \"cloudsql_database\" AND resource.labels.database_id = \"${var.project_id}:${google_sql_database_instance.postgres.name}\" AND metric.type = \"cloudsql.googleapis.com/database/disk/utilization\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.80
      duration        = "300s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.ops_email[0].id]
  alert_strategy {
    auto_close = "1800s"
  }
}

# Alert: Memorystore Redis memory usage > 80%
resource "google_monitoring_alert_policy" "redis_high_memory" {
  count = local.monitoring_enabled && var.enable_redis ? 1 : 0

  project      = var.project_id
  display_name = "SAHAR AI 2.0 Staging — Redis High Memory"
  combiner     = "OR"

  conditions {
    display_name = "Redis memory ratio > 80% for 5m"
    condition_threshold {
      filter          = "resource.type = \"redis_instance\" AND resource.labels.instance_id = \"projects/${var.project_id}/locations/${var.region}/instances/${google_redis_instance.cache[0].name}\" AND metric.type = \"redis.googleapis.com/stats/memory/usage_ratio\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.80
      duration        = "300s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.ops_email[0].id]
  alert_strategy {
    auto_close = "1800s"
  }
}
