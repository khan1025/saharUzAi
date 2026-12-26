# SAHAR AI 2.0 — Staging Deployment, Security & Secret Rotation Runbook

> **Status:** PREPARED ONLY — No GCP/Firebase resources have been provisioned.
> **Target Project:** `sahar-ai-2-staging` (strictly isolated from SAHAR.UZ production)
> **Region:** `europe-west1` (Belgium, Tier 1)
> **Operating Mode:** `ON-DEMAND`
> **Phase Scope:** Phase 3 Live Staging Acceptance only (NO Phase 4 / MCP)

---

## 1. Prerequisites (Operator Workstation)

Ensure the operator workstation has:
- Terraform `>= 1.6.0`
- Google Cloud CLI (`gcloud`) authenticated strictly to the operator account with billing/project-creation access on `sahar-ai-2-staging`
- Docker (or Cloud Build) for building the `@sahar-ai/api` image
- OpenSSL (for generating strong random secrets out-of-band)
- Dedicated staging Firebase/GCP project ID `sahar-ai-2-staging` linked to a billing account

Verify you are **never** targeting SAHAR.UZ production before running any command:
```bash
gcloud config set project sahar-ai-2-staging
gcloud config get-value project
# MUST print: sahar-ai-2-staging
```

---

## 2. Step-by-Step Future Provisioning Sequence

### Step 1 — Create Private Terraform State Bucket (One-Time)
```bash
gcloud storage buckets create gs://sahar-ai-2-staging-tfstate \
  --project=sahar-ai-2-staging \
  --location=europe-west1 \
  --uniform-bucket-level-access \
  --public-access-prevention

gcloud storage buckets update gs://sahar-ai-2-staging-tfstate --versioning
```
Uncomment the `backend "gcs"` block in `sahar-ai-2/infra/terraform/versions.tf`.

### Step 2 — Configure `staging.tfvars` Locally (Never Commit)
```bash
cp sahar-ai-2/infra/terraform/terraform.tfvars.example sahar-ai-2/infra/terraform/staging.tfvars
# Fill in:
# - billing_account_id
# - budget_alert_email
# - enable_budget_resource = true
# - super_admin_emails
# Keep enable_cloud_run_service = false for the initial apply!
```

### Step 3 — Plan & Apply Core Infrastructure
```bash
cd sahar-ai-2/infra/terraform
terraform init
terraform validate
terraform plan -var-file=staging.tfvars -out=phase3-core.tfplan
# Review EVERY resource carefully — confirm zero SAHAR.UZ references
terraform apply phase3-core.tfplan
```
This creates: VPC, `10.40.0.0/26` Direct VPC Egress subnet, `10.40.1.0/28` ClamAV subnet, Private Service Access peering, Cloud Router + Cloud NAT, deny-by-default firewalls, least-privilege service accounts, Cloud SQL PostgreSQL 16 (private IP), Memorystore Redis 7 (AUTH + TLS), private GCS bucket (7d soft delete + separate lifecycle), private ClamAV `e2-medium` VM, Secret Manager **shells** (no values), Firebase staging prerequisites, Artifact Registry repo, and `$150/mo` billing budget alert.

---

## 3. Out-of-Band Secret Creation (NEVER Pass Secrets on CLI History or Commit)

All secrets are stored exclusively in GCP Secret Manager inside `sahar-ai-2-staging`. Pipe values via `stdin` (`--data-file=-`) and disable shell history if desired (`set +o history`).

### 3.1 PostgreSQL Passwords (`SQL_ADMIN_PASSWORD`, `SQL_PASSWORD`)
1. Generate strong 32-byte passwords using OpenSSL:
   - Set Cloud SQL admin password (`postgres`):
     ```bash
     openssl rand -base64 32 | tr -d '\n' > /tmp/sql-admin.pw
     gcloud sql users set-password postgres \
       --instance=sahar-ai-2-staging-pg16 \
       --project=sahar-ai-2-staging \
       --password="$(cat /tmp/sql-admin.pw)"
     gcloud secrets versions add sahar-ai-2-staging-sql-admin-password \
       --data-file=/tmp/sql-admin.pw --project=sahar-ai-2-staging
     shred -u /tmp/sql-admin.pw
     ```
   - Create least-privilege runtime DB user `sahar_ai_app`:
     ```bash
     openssl rand -base64 32 | tr -d '\n' > /tmp/sql-app.pw
     gcloud sql users create sahar_ai_app \
       --instance=sahar-ai-2-staging-pg16 \
       --project=sahar-ai-2-staging \
       --password="$(cat /tmp/sql-app.pw)"
     gcloud secrets versions add sahar-ai-2-staging-sql-password \
       --data-file=/tmp/sql-app.pw --project=sahar-ai-2-staging
     shred -u /tmp/sql-app.pw
     ```
   - After running migrations (`0000`–`0003`), grant `sahar_ai_app` DML-only privileges (`SELECT, INSERT, UPDATE, DELETE` on tables + sequence usage; **no** DDL/SUPERUSER) and `REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM sahar_ai_app;`.

### 3.2 Memorystore Redis AUTH String & CA Certificate PEM
```bash
# Export AUTH string directly into Secret Manager (never print to terminal)
gcloud redis instances get-auth-string sahar-ai-2-staging-redis7 \
  --region=europe-west1 --project=sahar-ai-2-staging \
  --format="value(authString)" | tr -d '\n' | \
  gcloud secrets versions add sahar-ai-2-staging-redis-password \
    --data-file=- --project=sahar-ai-2-staging

# Export Memorystore Server CA certificate PEM directly into Secret Manager
gcloud redis instances describe sahar-ai-2-staging-redis7 \
  --region=europe-west1 --project=sahar-ai-2-staging \
  --format="value(serverCaCerts[0].cert)" | \
  gcloud secrets versions add sahar-ai-2-staging-redis-tls-ca-cert-pem \
    --data-file=- --project=sahar-ai-2-staging
```
> **Security Rule:** `sahar-ai-2/services/api/src/lib/redis.ts` enforces `rejectUnauthorized: true` and fails fast if `REDIS_TLS=true` without a valid PEM certificate block. Never disable certificate validation.

### 3.3 Secret Vault Master Key (`VAULT_MASTER_KEY`)
```bash
openssl rand -base64 32 | tr -d '\n' | \
  gcloud secrets versions add sahar-ai-2-staging-vault-master-key \
    --data-file=- --project=sahar-ai-2-staging
```

### 3.4 Staging Gemini Embedding API Key (`EMBEDDING_API_KEY`)
Create a **dedicated staging-only** Gemini API key restricted to `sahar-ai-2-staging` (do **not** reuse SAHAR.UZ or host applet keys):
```bash
printf '%s' "$STAGING_GEMINI_EMBEDDING_KEY" | \
  gcloud secrets versions add sahar-ai-2-staging-embedding-api-key \
    --data-file=- --project=sahar-ai-2-staging
```

---

## 4. Secret & Certificate Rotation Procedures

### 4.1 Zero-Downtime Memorystore Redis CA Certificate Rotation (Dual-CA Bundle)
`resolveRedisCaPem()` in `services/api/src/lib/redis.ts` parses **multiple concatenated PEM certificate blocks** specifically to support zero-downtime rotation:
1. Export **both** the current active CA certificate and the incoming rotated CA certificate:
   ```bash
   gcloud redis instances describe sahar-ai-2-staging-redis7 \
     --region=europe-west1 --project=sahar-ai-2-staging \
     --format="value(serverCaCerts[].cert)" > /tmp/redis-dual-ca.pem
   ```
   (Confirm the file contains both `-----BEGIN CERTIFICATE-----` blocks.)
2. Add the concatenated dual-CA bundle as a new Secret Manager version:
   ```bash
   gcloud secrets versions add sahar-ai-2-staging-redis-tls-ca-cert-pem \
     --data-file=/tmp/redis-dual-ca.pem --project=sahar-ai-2-staging
   rm -f /tmp/redis-dual-ca.pem
   ```
3. Roll a new Cloud Run revision (forces new instances to read `latest` CA bundle and drop old connections).
4. Trigger/complete Memorystore CA rotation in GCP Console or `gcloud redis instances update`.
5. After confirming `/readyz` reports `redis.ok = true` (`Connected (TLS CA verified)`), upload the **new single CA only** as the next secret version, roll a new Cloud Run revision, and disable the expired secret version.

### 4.2 `VAULT_MASTER_KEY` Rotation
> **Note:** `POST /api/v1/providers/vault/rotate` is intentionally disabled in HTTP (`501 UNSUPPORTED_OPERATION`) so master keys are never sent over request bodies. Perform rotation strictly via Secret Manager revisions:
1. Generate a new 32-byte base64 key and store as the new `VAULT_MASTER_KEY` secret version.
2. Increment `VAULT_MASTER_KEY_VERSION` (e.g., `1` -> `2`).
3. Temporarily provide the prior key in `VAULT_PREVIOUS_MASTER_KEYS="1:<old-key>"` (via Secret Manager ref) during re-encryption.
4. Roll a new Cloud Run revision, execute the atomic transactional re-encryption using an operator job invoking `SecretVaultService.rotateAllKeys()` against the configured DB and Secret Manager env vars, verify decrypt health, then remove `VAULT_PREVIOUS_MASTER_KEYS` and disable the old secret version.

### 4.3 Database / Redis / API Key Rotation
1. Generate replacement credential and update Secret Manager (`versions add`).
2. Update target service password / key.
3. Roll Cloud Run revision so instances mount the new `latest` version.
4. Verify `/readyz` returns HTTP `200`, then disable/destroy the superseded secret version.

---

## 5. Dedicated Firebase Staging Setup

1. Open Firebase Console for `sahar-ai-2-staging` (do **not** open SAHAR.UZ).
2. Verify Email/Password sign-in is enabled and Anonymous sign-in is disabled (managed by `firebase.tf`).
3. If Google Sign-In is required by the staging web UI, enable the **Google** provider out-of-band in **Firebase Console → Authentication → Sign-in method → Google** (or via Identity Toolkit API) so the OAuth client secret is never placed in Terraform variables or Terraform state.
4. Register a Web App in `sahar-ai-2-staging` to obtain **public** browser config:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN` (`sahar-ai-2-staging.firebaseapp.com`)
   - `VITE_FIREBASE_PROJECT_ID` (`sahar-ai-2-staging`)
5. Create 3 isolated staging test users (record passwords only in the operator's password manager, never in repo):
   - `USER_A` (standard user — conversation/memory/attachment owner)
   - `USER_B` (standard user — cross-user isolation tests, must receive `403`/`404` on `USER_A` resources)
   - `SUPER_ADMIN` (matches `SUPER_ADMIN_EMAILS` / `SUPER_ADMIN_FIREBASE_UIDS`)
6. Confirm `sahar-ai-2-runner` holds `roles/firebaseauth.viewer` because `services/api/src/middleware/auth.ts` calls `verifyIdToken(token, true)` (`checkRevoked: true`).

---

## 6. Build Image, Run Migrations, & Deploy Cloud Run Staging API

1. Build & push container image to `europe-west1-docker.pkg.dev/sahar-ai-2-staging/sahar-ai-2/api:<TAG>`.
2. Run database migrations `0000` -> `0001` -> `0002` -> `0003` (follow `DATABASE_MIGRATION_BACKUP_RECOVERY.md`).
3. Update `staging.tfvars`:
   - `cloud_run_image = "europe-west1-docker.pkg.dev/sahar-ai-2-staging/sahar-ai-2/api:<TAG>"`
   - `enable_cloud_run_service = true`
   - `cloud_run_invoker_members = ["user:<operator-email>"]` (explicit non-public principals only; never bind public invoker access in Terraform)
4. Run `terraform plan` + `terraform apply` (or deploy using `sahar-ai-2/infra/cloudrun/service.staging.yaml`).
5. Run post-provisioning verification:
   ```bash
   bash sahar-ai-2/scripts/staging/live-health-check.sh \
     --execute \
     --base-url "$(terraform -chdir=sahar-ai-2/infra/terraform output -raw cloud_run_url)"
   ```
6. Complete every item in `PHASE3_LIVE_ACCEPTANCE_CHECKLIST.md`.
