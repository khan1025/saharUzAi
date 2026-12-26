# ==============================================================================
# SAHAR AI 2.0 — Private VPC, Direct VPC Egress, PSA Peering, Cloud NAT, Firewalls
# NO public DB, NO public Redis, NO public ClamAV, NO Serverless VPC Connector
# ==============================================================================

resource "google_compute_network" "vpc" {
  name                            = "sahar-ai-2-staging-vpc"
  project                         = var.project_id
  auto_create_subnetworks         = false
  routing_mode                    = "REGIONAL"
  delete_default_routes_on_create = false

  depends_on = [google_project_service.enabled]
}

# Subnet dedicated to Cloud Run Direct VPC Egress (minimum /26 required)
resource "google_compute_subnetwork" "cloudrun_egress" {
  name                     = "sahar-ai-2-staging-run-egress"
  project                  = var.project_id
  region                   = var.region
  network                  = google_compute_network.vpc.id
  ip_cidr_range            = var.vpc_subnet_cidr
  private_ip_google_access = true
}

# Subnet dedicated to the private ClamAV GCE VM (no external IPs)
resource "google_compute_subnetwork" "clamav_internal" {
  name                     = "sahar-ai-2-staging-clamav-subnet"
  project                  = var.project_id
  region                   = var.region
  network                  = google_compute_network.vpc.id
  ip_cidr_range            = var.clamav_subnet_cidr
  private_ip_google_access = true
}

# Private Service Access (PSA) IP range for Cloud SQL PostgreSQL 16 + Memorystore Redis 7
resource "google_compute_global_address" "private_service_access" {
  name          = "sahar-ai-2-staging-psa-range"
  project       = var.project_id
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = var.psa_prefix_length
  network       = google_compute_network.vpc.id
}

resource "google_service_networking_connection" "private_vpc_connection" {
  network                 = google_compute_network.vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_service_access.name]

  depends_on = [google_project_service.enabled]
}

# Cloud Router + Cloud NAT (outbound-only HTTPS for private ClamAV VM freshclam & OS updates)
resource "google_compute_router" "nat_router" {
  name    = "sahar-ai-2-staging-router"
  project = var.project_id
  region  = var.region
  network = google_compute_network.vpc.id
}

resource "google_compute_router_nat" "clamav_nat" {
  name                               = "sahar-ai-2-staging-nat"
  project                            = var.project_id
  region                             = var.region
  router                             = google_compute_router.nat_router.name
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "LIST_OF_SUBNETWORKS"

  subnetwork {
    name                    = google_compute_subnetwork.clamav_internal.id
    source_ip_ranges_to_nat = ["ALL_IP_RANGES"]
  }

  log_config {
    enable = true
    filter = "ERRORS_ONLY"
  }
}

# ------------------------------------------------------------------------------
# Deny-by-default ingress + minimal explicit allow rules
# ------------------------------------------------------------------------------

resource "google_compute_firewall" "deny_all_ingress" {
  name        = "sahar-ai-2-staging-deny-all-ingress"
  project     = var.project_id
  network     = google_compute_network.vpc.id
  direction   = "INGRESS"
  priority    = 65534
  description = "Explicit deny-by-default ingress baseline for isolated staging VPC."

  source_ranges = ["0.0.0.0/0"]

  deny {
    protocol = "all"
  }
}

# Allow ONLY Cloud Run Direct VPC Egress subnet to reach clamd TCP 3310
resource "google_compute_firewall" "allow_cloudrun_to_clamav" {
  name        = "sahar-ai-2-staging-allow-run-to-clamav"
  project     = var.project_id
  network     = google_compute_network.vpc.id
  direction   = "INGRESS"
  priority    = 1000
  description = "Allow clamd TCP 3310 exclusively from Cloud Run Direct VPC Egress subnet."

  source_ranges = [var.vpc_subnet_cidr]
  target_tags   = ["clamav-internal"]

  allow {
    protocol = "tcp"
    ports    = ["3310"]
  }
}

# Allow SSH to ClamAV VM ONLY via Google Identity-Aware Proxy (IAP)
resource "google_compute_firewall" "allow_iap_ssh_clamav" {
  name        = "sahar-ai-2-staging-allow-iap-ssh"
  project     = var.project_id
  network     = google_compute_network.vpc.id
  direction   = "INGRESS"
  priority    = 1000
  description = "Allow administrative SSH solely through IAP TCP forwarding range."

  source_ranges = ["35.235.240.0/20"]
  target_tags   = ["clamav-internal"]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }
}

# Note on egress:
# - Cloud Run Direct VPC Egress uses egress = "PRIVATE_RANGES_ONLY" to reach:
#     * Memorystore Redis 7 over Private Service Access (TCP 6378, TLS + AUTH)
#     * Cloud SQL Auth Proxy mount (via Cloud SQL connector / Unix socket)
#     * Private ClamAV VM (10.40.1.0/28, TCP 3310)
# - External API calls (Gemini embeddings, Firebase Auth revocation check, GCS)
#   route over Google's default internet/private-google path from Cloud Run.
