# ==============================================================================
# SAHAR AI 2.0 — Dedicated Private ClamAV (clamd) TCP Service on GCE
# - NO external IP (private subnet 10.40.1.0/28, outbound via Cloud NAT only)
# - Accessible ONLY on TCP 3310 from Cloud Run Direct VPC Egress subnet
# - Administrative SSH ONLY via Google Identity-Aware Proxy (IAP)
# - Cloud Run HTTP services are NOT used to expose raw clamd TCP
# ==============================================================================

resource "google_compute_address" "clamav_internal_ip" {
  count = var.enable_clamav_vm ? 1 : 0

  name         = "sahar-ai-2-staging-clamav-ip"
  project      = var.project_id
  region       = var.region
  subnetwork   = google_compute_subnetwork.clamav_internal.id
  address_type = "INTERNAL"
  purpose      = "GCE_ENDPOINT"
}

resource "google_compute_instance" "clamav" {
  count = var.enable_clamav_vm ? 1 : 0

  name                      = "sahar-ai-2-staging-clamav"
  project                   = var.project_id
  zone                      = var.zone
  machine_type              = var.clamav_machine_type
  tags                      = ["clamav-internal"]
  labels                    = local.common_labels
  allow_stopping_for_update = true

  boot_disk {
    initialize_params {
      image = "debian-cloud/debian-12"
      size  = 20
      type  = "pd-balanced"
    }
  }

  # Strictly private interface — NO access_config block (NO external IP)
  network_interface {
    subnetwork = google_compute_subnetwork.clamav_internal.id
    network_ip = google_compute_address.clamav_internal_ip[0].address
  }

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
  }

  metadata_startup_script = <<-EOT
    #!/usr/bin/env bash
    set -euo pipefail

    export DEBIAN_FRONTEND=noninteractive
    apt-get update -y
    apt-get install -y clamav clamav-daemon clamav-freshclam

    # Update virus definitions via Cloud NAT before starting daemon (fail closed if missing)
    systemctl stop clamav-freshclam || true
    FRESHCLAM_OK=false
    for attempt in 1 2 3; do
      if freshclam; then
        FRESHCLAM_OK=true
        break
      fi
      sleep 10
    done
    if [ "$${FRESHCLAM_OK}" != "true" ] || { [ ! -f /var/lib/clamav/main.cvd ] && [ ! -f /var/lib/clamav/main.cld ]; }; then
      echo "ERROR: ClamAV signature database missing after freshclam retries" >&2
      exit 1
    fi
    systemctl enable --now clamav-freshclam

    # Bind clamd strictly to the private internal IP on TCP 3310
    INTERNAL_IP="$(hostname -I | awk '{print $1}')"
    cat >/etc/clamav/clamd.conf.local <<EOF
    TCPSocket 3310
    TCPAddr $${INTERNAL_IP}
    MaxThreads 4
    StreamMaxLength 15M
    MaxFileSize 15M
    MaxScanSize 50M
    LogTime yes
    EOF

    grep -q "TCPSocket 3310" /etc/clamav/clamd.conf || cat /etc/clamav/clamd.conf.local >> /etc/clamav/clamd.conf
    systemctl restart clamav-daemon
    systemctl enable clamav-daemon
    systemctl is-active --quiet clamav-daemon
  EOT

  service_account {
    email = google_service_account.clamav_vm.email
    scopes = [
      "https://www.googleapis.com/auth/logging.write",
      "https://www.googleapis.com/auth/monitoring.write",
    ]
  }

  depends_on = [
    google_project_service.enabled,
    google_compute_router_nat.clamav_nat,
  ]
}
