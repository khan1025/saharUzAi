// Some legacy suites reset the database. Never run them against the working tree.
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = mkdtempSync(join(root, '.sahar-test-'));
try {
  for (const file of ['sahar-admin/src/main/resources/static/index.html','scripts/test_payment_system.ts','scripts/test_order_lifecycle_tracking.ts','scripts/mac-check.mjs','scripts/reconcile-pos.mjs','sahar-admin/automation/inventory.mjs','sahar-admin/automation/campaigns.mjs','sahar-admin/automation/sample.mjs','scripts/check-production.mjs', 'sahar-admin/automation/operations.mjs', 'sahar-admin/automation/branches.mjs', 'server.ts', 'src', 'tests', 'tsconfig.json', 'package.json', 'vite.config.ts', 'index.html']) {
    cpSync(join(root, file), join(dir, file), {
      recursive: true,
      filter: path => !/centralDbFallback|sahar_pre_firestore_migration_baseline/.test(path),
    });
  }
  const files = readdirSync(join(dir, 'tests')).filter(f => /\.test\.(mjs|ts)$/.test(f)).sort();
  if (!files.length) throw new Error('No test files found');
  const result = spawnSync(process.execPath, [
    '--import', 'tsx', '--test', '--test-concurrency=1', '--test-force-exit',
    ...files.map(f => join('tests', f)), 'scripts/test_payment_system.ts', 'scripts/test_order_lifecycle_tracking.ts',
  ], { cwd: dir, stdio: 'inherit', env: {
    NODE_ENV: 'test', PATH: process.env.PATH, HOME: dir,
    ...(process.platform === 'win32' ? {SystemRoot:process.env.SystemRoot} : {}),
  } });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
