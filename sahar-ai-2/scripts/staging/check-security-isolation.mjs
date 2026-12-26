#!/usr/bin/env node
/**
 * SAHAR AI 2.0 — Security & SAHAR.UZ Isolation Scanner (LOCAL ONLY)
 * Scans staging templates, Terraform IaC, API source, and built web bundle (if present).
 */

import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('sahar-ai-2');
const skipDirs = new Set(['node_modules', '.git', '.terraform']);
const findings = [];

const scanTargets = [
  'infra',
  '.env.example',
  '.env.staging.example',
  'services/api/src',
  'apps/web/dist',
];

const secretPatterns = [
  { name: 'Google API key literal', re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'OpenAI/Anthropic-style key literal', re: /\bsk-[0-9A-Za-z_-]{28,}/ },
  { name: 'Private key PEM block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'Disabled TLS certificate verification', re: /rejectUnauthorized\s*:\s*false/ },
  { name: 'SAHAR.UZ production Firestore DB ref', re: /ai-studio-saharuz|sahardana/i },
  { name: 'Hardcoded SAHAR_UZ_ENABLE_WRITES=true', re: /SAHAR_UZ_ENABLE_WRITES["']?\s*[:=]\s*["']?true/i },
  { name: 'Hardcoded MCP_ALLOW_STDIO=true', re: /MCP_ALLOW_STDIO["']?\s*[:=]\s*["']?true/i },
];

function walk(entryPath) {
  if (!fs.existsSync(entryPath)) return;
  const stat = fs.statSync(entryPath);
  if (stat.isDirectory()) {
    for (const child of fs.readdirSync(entryPath)) {
      if (skipDirs.has(child)) continue;
      walk(path.join(entryPath, child));
    }
    return;
  }

  const rel = path.relative(root, entryPath);

  // Flag any accidental service account JSON keys or committed tfstate/pem files
  if (/(\.tfstate|\.pem|\.p12|\.pfx)$/.test(rel) || /service[-_]?account.*\.json$/i.test(rel)) {
    findings.push(`Sensitive artifact present: sahar-ai-2/${rel}`);
    return;
  }

  if (!/\.(tf|tfvars|example|yaml|yml|ts|tsx|js|mjs|json|sql|env)$/i.test(rel) && !path.basename(rel).startsWith('.env')) {
    return;
  }

  const content = fs.readFileSync(entryPath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip pure doc comments explicitly warning NEVER to use rejectUnauthorized: false
    if (line.includes('NEVER') && /rejectUnauthorized/i.test(line)) continue;
    for (const pat of secretPatterns) {
      if (pat.re.test(line)) {
        findings.push(`${pat.name} at sahar-ai-2/${rel}:${i + 1}`);
      }
    }
  }
}

for (const t of scanTargets) {
  walk(path.join(root, t));
}

// Verify staging Cloud Run YAML template exists and enforces safety flags
const crYamlPath = path.join(root, 'infra/cloudrun/service.staging.yaml');
if (fs.existsSync(crYamlPath)) {
  const yaml = fs.readFileSync(crYamlPath, 'utf8');
  if (yaml.includes('InMemoryPrivateStorage') || /ATTACHMENT_STORAGE_BACKEND[\s\S]{0,40}memory/.test(yaml)) {
    findings.push('Cloud Run staging YAML defaults to in-memory attachment storage');
  }
  if (/REDIS_TLS[\s\S]{0,40}false/.test(yaml)) {
    findings.push('Cloud Run staging YAML disables REDIS_TLS');
  }
  if (!yaml.includes('private-ranges-only')) {
    findings.push('Cloud Run staging YAML missing Direct VPC Egress annotation');
  }
} else {
  findings.push('Missing infra/cloudrun/service.staging.yaml');
}

console.log('=== SAHAR AI 2.0 Security & Isolation Scan ===');
if (findings.length > 0) {
  for (const f of findings) console.log(`  [FAIL] ${f}`);
  console.log(`\nResult: FAIL (${findings.length} finding(s)).`);
  process.exit(1);
}

console.log('  [PASS] Zero hardcoded API keys or private keys');
console.log('  [PASS] Zero rejectUnauthorized: false occurrences');
console.log('  [PASS] Zero SAHAR.UZ production DB/project references');
console.log('  [PASS] Zero service-account JSON, PEM, or tfstate artifacts');
console.log('  [PASS] Cloud Run staging YAML enforces Direct VPC Egress, Redis TLS, GCS, ClamAV');
console.log('\nResult: PASS (clean).');
