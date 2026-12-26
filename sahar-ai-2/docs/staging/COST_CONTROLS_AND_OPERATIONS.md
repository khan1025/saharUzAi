# SAHAR AI 2.0 — Cost Controls & ON-DEMAND Operations Guide

> **Operating Mode:** `ON-DEMAND` (scale-to-zero Cloud Run; stop or delete idle stateful resources between testing sessions)
> **Monthly Budget Alert:** `$150 / month` scoped strictly to `sahar-ai-2-staging` (`europe-west1`)
> **Alert Thresholds:** `25%` ($37.50), `50%` ($75), `80%` ($120), `100%` ($150) actual **and** `100%` ($150) forecasted.

> **CRITICAL WARNING:** GCP Billing Budget alerts **DO NOT automatically stop spending** or shut down cloud resources. They only send email notifications. Operators must actively stop/delete idle resources using the procedures below.

---

## 1. Estimated Monthly Cost Breakdown (`europe-west1`, ON-DEMAND)

| Resource | Spec | Always-On Est. | Idle / Stopped Est. | Notes |
| --- | --- | --- | --- | --- |
| **Cloud Run v2 API** | `min=0`, `max=3`, 1 vCPU / 1 GiB, **Direct VPC Egress** | $0–$5 | **$0** | Direct VPC Egress removes ~$16/mo Serverless VPC Access connector cost |
| **Cloud SQL PG16 + pgvector** | `db-custom-1-3840`, 20 GB SSD, Zonal, PITR | $52–$62 | **$4–$6** | Stopping (`activation_policy = NEVER`) stops compute; disk + backups still bill |
| **Memorystore Redis 7** | Basic 1 GB, AUTH + TLS | $34–$39 | **$34–$39** (or **$0** if deleted) | **Cannot pause.** Must delete (`enable_redis = false`) to stop billing |
| **Private ClamAV VM** | GCE `e2-medium`, 20 GB `pd-balanced`, no ext IP | $26–$30 | **~$2** | Stopping VM stops compute; 20 GB boot disk still bills |
| **Cloud NAT + Router** | Outbound `freshclam` updates only (`AUTO_ONLY`) | $2–$4 | $2–$4 | Small hourly gateway + data-processed charge (~$0.045/GB) while NAT exists; required for fail-closed `freshclam` signature bootstrap |
| **GCS Attachments** | Standard, 7d soft delete, lifecycle cleanup | $0–$2 | $0–$2 | Billed per GB stored + Class A/B ops |
| **Secret Manager / AR / Logs** | 12 secret shells, recent 5 images, logs | $1–$4 | $1–$2 | Minimal; Artifact Registry cleanup policy deletes images >30d |
| **Gemini Embeddings** | `gemini-embedding-001` (1536 dims) | Usage-based | **$0** | Staging test prompts only |
| **TOTAL (excl. heavy AI usage)** | | **~$115–$146/mo** | **~$43–$55/mo** (Redis kept) / **~$9–$16/mo** (Redis deleted) | Budget cap alert: **$150/mo** (note: budget filter targets `projects/<number>`, alerts only) |

---

## 2. Idle-Billing Resources (What Keeps Charging When Unused)

1. **Memorystore Redis 7 (~$34–$39/mo)** — **Largest idle cost.** GCP Memorystore does not offer a stop/pause button.
2. **Cloud SQL SSD disk + automated backups (~$4–$6/mo)** — persists while stopped.
3. **ClamAV VM boot disk (~$2/mo)** — persists while stopped.
4. **Cloud NAT gateway (~$2–$4/mo)** — small hourly charge while active.
5. **GCS objects + 7-day soft-deleted bytes** — pennies at staging volume; `private/test-` objects auto-expire at 30 days.

---

## 3. Safe Stop Procedure (End of Testing Session)

### A. Short Pause (1–3 days) — Keep Redis Running
```bash
# Stop Cloud SQL compute
gcloud sql instances patch sahar-ai-2-staging-pg16 \
  --activation-policy=NEVER --project=sahar-ai-2-staging

# Stop private ClamAV VM compute
gcloud compute instances stop sahar-ai-2-staging-clamav \
  --zone=europe-west1-b --project=sahar-ai-2-staging
```
(Cloud Run already scales to `0` automatically.)

### B. Extended Idle (> 1 week) — Also Delete Memorystore Redis (Saves ~$34–$39/mo)
Redis holds ephemeral rate-limit counters / pub-sub / cache only — **no durable conversations, memories, or attachments**.
1. In `sahar-ai-2/infra/terraform/staging.tfvars`, set:
   ```hcl
   enable_cloud_sql_running = false
   enable_clamav_vm         = false
   enable_redis             = false
   enable_cloud_run_service = false
   ```
2. Preview and apply:
   ```bash
   cd sahar-ai-2/infra/terraform
   terraform plan -var-file=staging.tfvars -out=pause.tfplan
   terraform apply pause.tfplan
   ```
   Expected idle spend drops to **~$9–$16/month**.

---

## 4. Safe Start / Redis Recreate Procedure (Next Testing Session)

1. Set `enable_cloud_sql_running = true`, `enable_clamav_vm = true`, `enable_redis = true` in `staging.tfvars`.
2. Run `terraform plan` and `terraform apply` (takes ~5–10 minutes for Memorystore provisioning).
3. **Critical:** Because a recreated Memorystore instance gets a **new private IP, AUTH string, and Server CA cert**, you MUST:
   - Export the new `REDIS_PASSWORD` into Secret Manager (`sahar-ai-2-staging-redis-password`).
   - Export the new `REDIS_TLS_CA_CERT_PEM` into Secret Manager (`sahar-ai-2-staging-redis-tls-ca-cert-pem`).
   - Wait ~2 minutes for ClamAV VM startup script to finish `freshclam` and bind TCP `3310`.
   - Set `enable_cloud_run_service = true` and apply so Cloud Run picks up the new `REDIS_HOST` and `CLAMD_HOST`.
4. Verify `/readyz` returns HTTP `200` with all 6 checks healthy.

---

## 5. Full Budget Overrun Response

If a `50%`, `80%`, or `100%` email alert fires:
1. Check **Billing → Reports** filtered strictly to project `sahar-ai-2-staging`.
2. Immediately execute **Section 3B** (Stop Cloud SQL, ClamAV, delete Redis, disable Cloud Run).
3. Check Cloud Logging / Gemini API dashboard for runaway loops or retry storms.
4. Rotate `EMBEDDING_API_KEY` if unexpected API usage appears.
