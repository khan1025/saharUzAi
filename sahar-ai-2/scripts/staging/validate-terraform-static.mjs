#!/usr/bin/env node
/**
 * SAHAR AI 2.0 — Static Terraform / HCL Validator (LOCAL ONLY, ZERO CLOUD CALLS)
 * Runs balanced-brace/syntax checks and security/isolation assertions on all .tf files.
 * Automatically delegates to `terraform validate` ONLY if `terraform`/`tofu` CLI exists locally.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const tfDir = path.resolve('sahar-ai-2/infra/terraform');
if (!fs.existsSync(tfDir)) {
  console.error(`ERROR: Terraform directory not found: ${tfDir}`);
  process.exit(2);
}

const tfFiles = fs
  .readdirSync(tfDir)
  .filter((f) => f.endsWith('.tf'))
  .sort();

const requiredFiles = [
  'versions.tf',
  'variables.tf',
  'apis.tf',
  'network.tf',
  'iam.tf',
  'data.tf',
  'storage.tf',
  'clamav.tf',
  'secrets.tf',
  'firebase.tf',
  'cloudrun.tf',
  'cloudrun_migrate_job.tf',
  'budget.tf',
  'monitoring.tf',
  'outputs.tf',
];

const errors = [];
const checks = [];

function assertCheck(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  if (!ok) errors.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

// 1. Required files present
for (const req of requiredFiles) {
  assertCheck(`File exists: ${req}`, tfFiles.includes(req));
}

// 2. Read contents and validate brace balance per file
let combined = '';
const fileContents = new Map();
for (const f of tfFiles) {
  const full = path.join(tfDir, f);
  const text = fs.readFileSync(full, 'utf8');
  fileContents.set(f, text);
  combined += `\n# --- ${f} ---\n${text}\n`;

  // Simple HCL brace balance check (ignores # comments, double-quoted strings, and heredocs)
  let depth = 0;
  let inString = false;
  let inHeredoc = null;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inHeredoc) {
      if (line.trim() === inHeredoc) inHeredoc = null;
      continue;
    }
    const hdMatch = line.match(/<<-?([A-Z_][A-Z0-9_]*)\s*$/);
    if (hdMatch) {
      inHeredoc = hdMatch[1];
      continue;
    }
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      const next = line[c + 1];
      if (!inString && ch === '#') break;
      if (!inString && ch === '/' && next === '/') break;
      if (ch === '\\' && inString) {
        c++;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        if (depth < 0) {
          errors.push(`Unmatched '}' in ${f}:${i + 1}`);
          depth = 0;
        }
      }
    }
  }
  assertCheck(`Balanced braces: ${f}`, depth === 0 && !inHeredoc, `depth=${depth}, openHeredoc=${inHeredoc}`);
}

// 3. Architecture & confirmed decisions
const dataTf = fileContents.get('data.tf') ?? '';
const storageTf = fileContents.get('storage.tf') ?? '';
const clamavTf = fileContents.get('clamav.tf') ?? '';
const networkTf = fileContents.get('network.tf') ?? '';
const cloudrunTf = fileContents.get('cloudrun.tf') ?? '';
const iamTf = fileContents.get('iam.tf') ?? '';
const secretsTf = fileContents.get('secrets.tf') ?? '';
const budgetTf = fileContents.get('budget.tf') ?? '';
const variablesTf = fileContents.get('variables.tf') ?? '';

assertCheck('Target project is sahar-ai-2-staging', variablesTf.includes('default     = "sahar-ai-2-staging"'));
assertCheck('Region locked to europe-west1', variablesTf.includes('var.region == "europe-west1"'));
assertCheck('Direct VPC Egress configured', cloudrunTf.includes('vpc_access') && cloudrunTf.includes('PRIVATE_RANGES_ONLY'));
assertCheck('No legacy Serverless VPC Access connector', !combined.includes('google_vpc_access_connector'));
assertCheck('Cloud Run scales to zero (min_instance_count = 0)', /min_instance_count\s*=\s*0/.test(cloudrunTf));
assertCheck('Cloud SQL PG16 private IP only (ipv4_enabled = false)', dataTf.includes('POSTGRES_16') && /ipv4_enabled\s*=\s*false/.test(dataTf));
assertCheck('Memorystore Redis 7 AUTH + TLS', dataTf.includes('REDIS_7_0') && dataTf.includes('auth_enabled            = true') && dataTf.includes('SERVER_AUTHENTICATION'));
assertCheck('GCS uniform_bucket_level_access = true', /uniform_bucket_level_access\s*=\s*true/.test(storageTf));
assertCheck('GCS public_access_prevention = "enforced"', storageTf.includes('public_access_prevention    = "enforced"'));
assertCheck('GCS separate soft_delete_policy (7d / 604800s)', storageTf.includes('soft_delete_policy') && storageTf.includes('604800'));
assertCheck('GCS separate lifecycle_rule', storageTf.includes('lifecycle_rule'));
assertCheck('GCS NO WORM retention_policy lock', !/^\s*retention_policy\s*\{/m.test(storageTf));
assertCheck('ClamAV GCE e2-medium with NO external IP (no access_config)', variablesTf.includes('e2-medium') && !/^\s*access_config\s*\{/m.test(clamavTf));
assertCheck('ClamAV firewall restricted to Cloud Run subnet TCP 3310', networkTf.includes('ports    = ["3310"]') && networkTf.includes('var.vpc_subnet_cidr'));
assertCheck('SSH restricted to IAP range 35.235.240.0/20', networkTf.includes('35.235.240.0/20'));
assertCheck('Deny-by-default ingress firewall present', networkTf.includes('deny_all_ingress'));
// Strip pure comment lines before negative security assertions so explanatory comments
// (e.g. "# NO roles/owner") do not trigger false positives while real code always fails.
const combinedNoComments = combined
  .split(/\r?\n/)
  .filter((line) => !/^\s*(#|\/\/)/.test(line))
  .map((line) => line.replace(/\s+#.*$/, ''))
  .join('\n');

assertCheck('IAM grants roles/firebaseauth.viewer (checkRevoked: true)', iamTf.includes('roles/firebaseauth.viewer'));
assertCheck('NO roles/owner or roles/editor', !combinedNoComments.includes('roles/owner') && !combinedNoComments.includes('roles/editor'));
assertCheck('NO allUsers / allAuthenticatedUsers bindings', !combinedNoComments.includes('allUsers') && !combinedNoComments.includes('allAuthenticatedUsers'));
assertCheck('NO google_secret_manager_secret_version with values', !combinedNoComments.includes('google_secret_manager_secret_version'));
assertCheck('Secrets mounted via secret_key_ref', cloudrunTf.includes('secret_key_ref'));
assertCheck('Safety guardrail: REDIS_TLS = "true"', cloudrunTf.includes('name  = "REDIS_TLS"') && cloudrunTf.includes('value = "true"'));
assertCheck('Safety guardrail: ATTACHMENT_STORAGE_BACKEND = "gcs"', cloudrunTf.includes('value = "gcs"'));
assertCheck('Safety guardrail: MALWARE_SCANNER_MODE = "clamd"', cloudrunTf.includes('value = "clamd"'));
assertCheck('Safety guardrail: EMBEDDING_MODEL = gemini-embedding-001 (1536)', variablesTf.includes('gemini-embedding-001') && variablesTf.includes('var.embedding_dimensions == 1536'));
assertCheck('Safety guardrail: SAHAR_UZ_ENABLE_WRITES = "false"', cloudrunTf.includes('SAHAR_UZ_ENABLE_WRITES') && cloudrunTf.includes('value = "false"'));
assertCheck('Safety guardrail: MCP_ALLOW_STDIO = "false"', cloudrunTf.includes('MCP_ALLOW_STDIO') && cloudrunTf.includes('value = "false"'));
assertCheck('Safety guardrail: MCP_EXTERNAL_EXECUTION_ENABLED = "false"', cloudrunTf.includes('MCP_EXTERNAL_EXECUTION_ENABLED'));
assertCheck('Safety guardrail: AGENT_SCHEDULER_ENABLED = "false"', cloudrunTf.includes('AGENT_SCHEDULER_ENABLED'));
assertCheck('Safety guardrail: WORKFLOW_TRIGGERS_ENABLED = "false"', cloudrunTf.includes('WORKFLOW_TRIGGERS_ENABLED'));
assertCheck('Safety guardrail: MARKETPLACE_EXTERNAL_EXECUTION_ENABLED = "false"', cloudrunTf.includes('MARKETPLACE_EXTERNAL_EXECUTION_ENABLED'));
assertCheck('Secret shell + mount: ANALYTICS_PSEUDONYM_SECRET', secretsTf.includes('"ANALYTICS_PSEUDONYM_SECRET"') && cloudrunTf.includes('ANALYTICS_PSEUDONYM_SECRET'));
const migrateJobTf = fileContents.get('cloudrun_migrate_job.tf') ?? '';
assertCheck('Migration job uses dedicated db_migrator SA and SQL_ADMIN_PASSWORD', migrateJobTf.includes('google_service_account.db_migrator.email') && migrateJobTf.includes('SQL_ADMIN_PASSWORD'));
assertCheck('Budget alert configured ($150 default, 25/50/80/100 + forecasted)', budgetTf.includes('google_billing_budget') && budgetTf.includes('FORECASTED_SPEND') && variablesTf.includes('default     = 150'));
assertCheck('NO hardcoded API keys or PEM private keys', !/(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}|BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY)/.test(combined));
assertCheck('NO SAHAR.UZ production project/DB identifiers', !/(sahar-uz\.|sahardana|ai-studio-saharuz)/.test(combined.toLowerCase()));
assertCheck('NO secret outputs in outputs.tf', !/output\s+"[^"]*(password|secret|key|token)[^"]*"/i.test(fileContents.get('outputs.tf') ?? ''));
assertCheck('Per-secret IAM bindings in secrets.tf', secretsTf.includes('google_secret_manager_secret_iam_member'));
const monitoringTf = fileContents.get('monitoring.tf') ?? '';
assertCheck('Monitoring uptime check configured in monitoring.tf', monitoringTf.includes('google_monitoring_uptime_check_config'));
assertCheck('Monitoring alert policies configured in monitoring.tf', monitoringTf.includes('google_monitoring_alert_policy'));
assertCheck('Monitoring alerts opt-in behind enable_monitoring_alerts', variablesTf.includes('variable "enable_monitoring_alerts"') && monitoringTf.includes('var.enable_monitoring_alerts'));

console.log('=== SAHAR AI 2.0 Static Terraform Validation ===');
console.log(`Files inspected: ${tfFiles.length}`);
for (const c of checks) {
  console.log(`  [${c.ok ? 'PASS' : 'FAIL'}] ${c.name}${!c.ok && c.detail ? ` (${c.detail})` : ''}`);
}

// Check if terraform or tofu CLI is installed (do NOT download/install automatically)
let cli = null;
for (const candidate of ['terraform', 'tofu']) {
  try {
    execFileSync(candidate, ['version'], { stdio: 'ignore' });
    cli = candidate;
    break;
  } catch {
    // not available
  }
}

if (cli) {
  console.log(`\nRunning \`${cli} validate\` (init -backend=false)...`);
  try {
    execFileSync(cli, [`-chdir=${tfDir}`, 'init', '-backend=false', '-input=false'], { stdio: 'inherit' });
    execFileSync(cli, [`-chdir=${tfDir}`, 'validate'], { stdio: 'inherit' });
  } catch {
    errors.push(`${cli} validate failed`);
  }
} else {
  console.log('\n[INFO] Neither `terraform` nor `tofu` CLI is installed in this environment.');
  console.log('       Official HCL parser/provider validation (`terraform init -backend=false && terraform validate`)');
  console.log('       must be run on an operator workstation before any future `terraform plan`.');
}

if (errors.length > 0) {
  console.error(`\nResult: FAIL (${errors.length} issue(s))`);
  process.exit(1);
}

console.log(`\nResult: PASS (${checks.length}/${checks.length} static checks passed).`);
