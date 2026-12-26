/**
 * SAHAR.UZ — Zero-Trust & Firestore Security Rules Gatekeeper Verification
 * 
 * Verifies Cloud Run Identity, IAM permissions, Persistence fallback,
 * Emulator availability, and evaluates Production Deployment Readiness.
 */

import fs from 'fs';
import path from 'path';
import { initializeApp as initAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { db } from '../src/services/database';
import { cloudPersistenceService } from '../src/server/cloudPersistenceService';
import { mergeDatabaseStates } from '../src/server/databaseMerger';

async function runZeroTrustAudit() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — ZERO-TRUST & FIRESTORE SECURITY RULES AUDIT');
  console.log('========================================================================\n');

  const report: Record<string, any> = {};

  // -------------------------------------------------------------------------
  // 1. Cloud Run Identity & IAM Assessment
  // -------------------------------------------------------------------------
  console.log('--- 1. Cloud Run Service Account Identity & IAM Assessment ---');
  const serviceAccountEmail = process.env.AUTHORIZED_SERVICE_ACCOUNT_EMAIL || 'unknown';
  console.log(`Cloud Run Service Account: ${serviceAccountEmail}`);

  const config = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));
  console.log(`Target Firestore Project: ${config.projectId}`);
  console.log(`Target Firestore Database: ${config.firestoreDatabaseId}`);

  let adminSdkResult = 'UNKNOWN';
  let adminErrorMessage = '';

  try {
    const adminApps = getAdminApps();
    const adminApp = adminApps.length > 0 ? adminApps[0] : initAdminApp({ projectId: config.projectId }, 'audit-admin');
    const adminDb = getAdminFirestore(adminApp, config.firestoreDatabaseId);
    await adminDb.collection('sahar_system').doc('metadata').get();
    adminSdkResult = 'PASS';
    console.log('✅ [PASS] Firebase Admin SDK authenticated via ADC with valid IAM permissions.');
  } catch (err: any) {
    adminSdkResult = 'FAIL';
    adminErrorMessage = err?.message || String(err);
    console.log(`❌ [FAIL] Firebase Admin SDK IAM Check: ${adminErrorMessage}`);
  }

  report['1_cloud_run_identity'] = {
    serviceAccount: serviceAccountEmail,
    targetProject: config.projectId,
    targetDatabase: config.firestoreDatabaseId,
    adminSdkStatus: adminSdkResult,
    error: adminErrorMessage || null,
    requiredRole: 'roles/datastore.user or roles/firebase.admin',
  };

  // -------------------------------------------------------------------------
  // 2. Dual-Mode Server Persistence & Fallback Verification
  // -------------------------------------------------------------------------
  console.log('\n--- 2. Dual-Mode Server Persistence Engine ---');
  await cloudPersistenceService.init();
  const status = await cloudPersistenceService.getStatus();

  const isConnected = status.isCloudConnected;
  const authMode = status.serverAuthMode;
  console.log(`Persistence Connected: ${isConnected}`);
  console.log(`Active Server Auth Mode: ${authMode}`);
  console.log(`Notice / IAM State: ${status.iamNotice || 'None'}`);

  const persistencePass = isConnected && (authMode === 'admin_adc' || authMode === 'web_client_sdk');
  console.log(persistencePass ? '✅ [PASS] Persistence engine is operational with resilient fallback.' : '❌ [FAIL] Persistence engine failed.');

  report['2_persistence_engine'] = {
    isCloudConnected: isConnected,
    serverAuthMode: authMode,
    persistenceStatus: persistencePass ? 'PASS' : 'FAIL',
  };

  // -------------------------------------------------------------------------
  // 3. Isolated Durability, Idempotency & Conflict Resolution
  // -------------------------------------------------------------------------
  console.log('\n--- 3. Isolated State Merger & Durability ---');
  const baseLocal = {
    products: [
      { id: 'test-p1', name: 'Non', stock_quantity: 0, isArchived: true, is_deleted: true, updatedAt: '2026-10-20T10:00:00Z' }
    ]
  };
  const incomingRemote = {
    products: [
      { id: 'test-p1', name: 'Non', stock_quantity: 50, isArchived: false, is_deleted: false, updatedAt: '2026-10-19T10:00:00Z' }
    ]
  };
  const merged = mergeDatabaseStates(baseLocal, incomingRemote);
  const p1 = merged.products.find((p: any) => p.id === 'test-p1');

  const mergerProtected = p1 && p1.stock_quantity === 0 && p1.isArchived === true && p1.is_deleted === true;
  console.log(mergerProtected ? '✅ [PASS] Merger prevents sold-out & archival resurrection from stale snapshots.' : '❌ [FAIL] Stale snapshot resurrected sold-out state!');

  report['3_data_integrity_merger'] = {
    soldOutProtected: mergerProtected,
    status: mergerProtected ? 'PASS' : 'FAIL',
  };

  // -------------------------------------------------------------------------
  // 4. Firebase Emulator & Security Rules Isolation Check
  // -------------------------------------------------------------------------
  console.log('\n--- 4. Firebase Emulator & Isolated Rules Environment ---');
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  let emulatorAvailable = false;

  if (emulatorHost) {
    try {
      const resp = await fetch(`http://${emulatorHost}/`, { signal: AbortSignal.timeout(2000) });
      emulatorAvailable = resp.ok;
    } catch {}
  }

  // Exact rule from prompt: "Emulator yoki test muhiti ishlamasa, bu holatni PASS deb ko‘rsatma."
  console.log(emulatorAvailable
    ? '✅ [PASS] Firebase Local Emulator is active.'
    : '❌ [FAIL / NOT_AVAILABLE] Firebase Emulator is NOT active (Environment lacks Java runtime).'
  );

  report['4_rules_emulator_environment'] = {
    emulatorHost: emulatorHost || 'None',
    status: emulatorAvailable ? 'PASS' : 'FAIL_NOT_AVAILABLE',
  };

  // -------------------------------------------------------------------------
  // 5. Production Deploy Gatekeeper Evaluation
  // -------------------------------------------------------------------------
  console.log('\n--- 5. Production Deployment Gatekeeper Assessment ---');

  const gate1Backup = fs.existsSync('data/backups/sahar_pre_firestore_migration_2026-10-19T13-25-28-848Z.json');
  const gate2Target = config.projectId === 'gen-lang-client-0121507471' && config.firestoreDatabaseId === 'ai-studio-saharuzsahardana-eb70d07f-7615-4195-9b38-97891a575f3a';
  const gate3Archived = db.getProductById('prod-1792417157350-851')?.isArchived === true;
  const gate4AdminIam = adminSdkResult === 'PASS';
  const gate5Emulator = emulatorAvailable === true;

  console.log(`Gate 1 - Production Baseline Backup exists: ${gate1Backup ? 'PASS' : 'FAIL'}`);
  console.log(`Gate 2 - Target Project/Database verified: ${gate2Target ? 'PASS' : 'FAIL'}`);
  console.log(`Gate 3 - Test products archived & hidden: ${gate3Archived ? 'PASS' : 'FAIL'}`);
  console.log(`Gate 4 - Cloud Run Service Account IAM granted: ${gate4AdminIam ? 'PASS' : 'FAIL'}`);
  console.log(`Gate 5 - Security Rules tested in emulator: ${gate5Emulator ? 'PASS' : 'FAIL'}`);

  const readyForProductionRulesDeploy = gate1Backup && gate2Target && gate3Archived && gate4AdminIam && gate5Emulator;

  console.log('\n========================================================================');
  if (readyForProductionRulesDeploy) {
    console.log('STATUS: READY FOR PRODUCTION DEPLOY');
  } else {
    console.log('STATUS: PRODUCTION SECURITY RULES DEPLOY SAFELY HALTED');
    console.log('REASON: Mandatory prerequisites not met:');
    if (!gate4AdminIam) console.log('  - Service Account lacks roles/datastore.user IAM role on project gen-lang-client-0121507471.');
    if (!gate5Emulator) console.log('  - Isolated emulator environment not available.');
    console.log('RISK IF PREMATURELY DEPLOYED: Deploying "allow read, write: if false;" now would block the backend Web Client SDK fallback, causing total Firestore disconnection.');
  }
  console.log('========================================================================\n');

  report['5_deployment_gatekeeper'] = {
    gate1Backup: gate1Backup ? 'PASS' : 'FAIL',
    gate2Target: gate2Target ? 'PASS' : 'FAIL',
    gate3Archived: gate3Archived ? 'PASS' : 'FAIL',
    gate4AdminIam: gate4AdminIam ? 'PASS' : 'FAIL',
    gate5Emulator: gate5Emulator ? 'PASS' : 'FAIL',
    finalDecision: readyForProductionRulesDeploy ? 'READY' : 'HALTED',
  };

  return report;
}

runZeroTrustAudit()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Audit exception:', err);
    process.exit(1);
  });
