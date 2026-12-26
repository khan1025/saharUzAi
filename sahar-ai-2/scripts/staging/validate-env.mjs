#!/usr/bin/env node
/**
 * SAHAR AI 2.0 — Staging Environment Variable Validator (LOCAL ONLY, ZERO NETWORK CALLS)
 * NEVER prints secret values — only variable names and validation status.
 *
 * Usage:
 *   node sahar-ai-2/scripts/staging/validate-env.mjs --file <path>
 *   node sahar-ai-2/scripts/staging/validate-env.mjs --template <path>  (validates template structure; allows SECRET_MANAGER:/REPLACE_ placeholders)
 */

import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const templateFlag = args.indexOf('--template');
const fileFlag = args.indexOf('--file');
const isTemplateMode = templateFlag !== -1;
const targetPath = isTemplateMode
  ? args[templateFlag + 1]
  : fileFlag !== -1
    ? args[fileFlag + 1]
    : null;

if (!targetPath) {
  console.error('Usage: node validate-env.mjs (--file <env-file> | --template <env-example>)');
  process.exit(2);
}

const resolved = path.resolve(targetPath);
if (!fs.existsSync(resolved)) {
  console.error(`ERROR: File not found: ${resolved}`);
  process.exit(2);
}

const raw = fs.readFileSync(resolved, 'utf8');
const envMap = new Map();

for (const line of raw.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eq = trimmed.indexOf('=');
  if (eq <= 0) continue;
  const key = trimmed.slice(0, eq).trim();
  const val = trimmed.slice(eq + 1).trim();
  envMap.set(key, val);
}

const errors = [];
const warnings = [];

const REQUIRED_KEYS = [
  'NODE_ENV',
  'APP_ENV',
  'PORT',
  'BIND_HOST',
  'WEB_ORIGIN',
  'SQL_HOST',
  'SQL_PORT',
  'SQL_DB_NAME',
  'SQL_USER',
  'SQL_PASSWORD',
  'REDIS_HOST',
  'REDIS_PORT',
  'REDIS_PASSWORD',
  'REDIS_TLS',
  'ATTACHMENT_STORAGE_BACKEND',
  'GCS_ATTACHMENTS_BUCKET',
  'MALWARE_SCANNER_MODE',
  'CLAMD_HOST',
  'CLAMD_PORT',
  'EMBEDDING_PROVIDER',
  'EMBEDDING_MODEL',
  'EMBEDDING_DIMENSIONS',
  'EMBEDDING_API_KEY',
  'FIREBASE_PROJECT_ID',
  'SUPER_ADMIN_EMAILS',
  'VAULT_MASTER_KEY',
  'SAHAR_UZ_ENABLE_WRITES',
  'MCP_ALLOW_STDIO',
  'MCP_EXTERNAL_EXECUTION_ENABLED',
  'AGENT_SCHEDULER_ENABLED',
  'WORKFLOW_TRIGGERS_ENABLED',
  'MARKETPLACE_EXTERNAL_EXECUTION_ENABLED',
  'ANALYTICS_PSEUDONYM_SECRET',
  'AI_ALLOW_PRIVATE_URLS',
];

const EXACT_REQUIRED_VALUES = {
  NODE_ENV: 'production',
  APP_ENV: 'staging',
  REDIS_TLS: 'true',
  ATTACHMENT_STORAGE_BACKEND: 'gcs',
  MALWARE_SCANNER_MODE: 'clamd',
  EMBEDDING_PROVIDER: 'gemini',
  EMBEDDING_MODEL: 'gemini-embedding-001',
  EMBEDDING_DIMENSIONS: '1536',
  SAHAR_UZ_ENABLE_WRITES: 'false',
  MCP_ALLOW_STDIO: 'false',
  MCP_EXTERNAL_EXECUTION_ENABLED: 'false',
  AGENT_SCHEDULER_ENABLED: 'false',
  WORKFLOW_TRIGGERS_ENABLED: 'false',
  MARKETPLACE_EXTERNAL_EXECUTION_ENABLED: 'false',
  AI_ALLOW_PRIVATE_URLS: 'false',
};

const SECRET_KEYS = [
  'SQL_PASSWORD',
  'SQL_ADMIN_PASSWORD',
  'REDIS_PASSWORD',
  'REDIS_TLS_CA_CERT_PEM',
  'VAULT_MASTER_KEY',
  'EMBEDDING_API_KEY',
  'ANALYTICS_PSEUDONYM_SECRET',
];

function isPlaceholder(v) {
  return (
    !v ||
    v.includes('REPLACE_WITH_') ||
    v.startsWith('SECRET_MANAGER:') ||
    v === 'CHANGE_ME' ||
    v === 'TODO'
  );
}

for (const key of REQUIRED_KEYS) {
  if (!envMap.has(key)) {
    errors.push(`Missing required key: ${key}`);
    continue;
  }
  const val = envMap.get(key);
  if (!isTemplateMode && isPlaceholder(val)) {
    errors.push(`Key ${key} is empty or still uses a placeholder value`);
  }
}

for (const [key, expected] of Object.entries(EXACT_REQUIRED_VALUES)) {
  const actual = envMap.get(key);
  if (actual !== undefined && actual !== expected) {
    errors.push(`Key ${key} must be "${expected}" in staging (got "${actual}")`);
  }
}

// Strict Redis CA check
const caPem = envMap.get('REDIS_TLS_CA_CERT_PEM') ?? '';
const caPath = envMap.get('REDIS_TLS_CA_CERT_PATH') ?? '';
if (!caPem && !caPath) {
  errors.push('REDIS_TLS=true requires REDIS_TLS_CA_CERT_PEM or REDIS_TLS_CA_CERT_PATH');
} else if (!isTemplateMode && caPem && !caPem.includes('BEGIN CERTIFICATE')) {
  errors.push('REDIS_TLS_CA_CERT_PEM does not look like a PEM CERTIFICATE block');
}

// Isolation checks (reject production / sahar-uz project or DB references)
for (const key of ['FIREBASE_PROJECT_ID', 'GCS_ATTACHMENTS_BUCKET', 'SQL_HOST', 'SQL_DB_NAME', 'WEB_ORIGIN']) {
  const val = (envMap.get(key) ?? '').toLowerCase();
  if (val.includes('sahar-uz') || val.includes('sahardana') || val.includes('prod')) {
    errors.push(`Isolation violation: ${key} references a production/SAHAR.UZ identifier`);
  }
}

if (isTemplateMode) {
  // Confirm NO real secrets leaked into template file
  for (const key of SECRET_KEYS) {
    const val = envMap.get(key) ?? '';
    if (val && !val.startsWith('SECRET_MANAGER:') && !val.includes('REPLACE_WITH_')) {
      errors.push(`Template leak risk: ${key} must be empty or SECRET_MANAGER:/REPLACE_WITH_ placeholder`);
    }
  }
  const webOrigin = envMap.get('WEB_ORIGIN') ?? '';
  if (webOrigin && !webOrigin.startsWith('https://')) {
    warnings.push('WEB_ORIGIN in staging template should use https://');
  }
} else {
  const webOrigin = envMap.get('WEB_ORIGIN') ?? '';
  if (webOrigin && !webOrigin.startsWith('https://')) {
    errors.push('WEB_ORIGIN must use https:// in staging');
  }
}

console.log(`=== SAHAR AI 2.0 Staging Env Validation (${isTemplateMode ? 'template' : 'live-file'} mode) ===`);
console.log(`File: ${targetPath}`);
console.log(`Keys checked: ${envMap.size}`);

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const w of warnings) console.log(`  [WARN] ${w}`);
}

if (errors.length > 0) {
  console.log('\nErrors:');
  for (const e of errors) console.log(`  [FAIL] ${e}`);
  process.exit(1);
}

console.log('\nResult: PASS (all staging env constraints satisfied, zero secret values printed).');
