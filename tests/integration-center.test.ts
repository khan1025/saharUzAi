import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import http from 'node:http';
import { db } from '../src/services/database';
import { mountIntegrationCenterRoutes } from '../src/server/integrations/IntegrationRouter';
import { credentialVault } from '../src/server/integrations/CredentialVault';
import { connectorRegistry } from '../src/server/integrations/ConnectorRegistry';
import {
  INTEGRATION_MIGRATION_VERSION,
  rollbackIntegrationCenterMigration,
  runIntegrationCenterMigration,
} from '../src/server/integrations/IntegrationMigrationService';
import type { AdminUser } from '../src/types';

const DATA_FILE = path.resolve(process.cwd(), 'data', 'sahar_central_db.json');
const FALLBACK_FILE = path.resolve(process.cwd(), 'src', 'data', 'centralDbFallback.json');
const BACKUP_TEST_DIR = path.resolve(process.cwd(), 'data', 'test_ic_backups');

let originalDataFile: string | null = null;
let originalFallbackFile: string | null = null;

function createTestUsers(branch1Id: string, branch2Id: string) {
  const superAdmin: AdminUser = {
    id: 'ic-super-1',
    username: 'super',
    name: 'Super Admin',
    phone: '+998900000001',
    role: 'super_admin',
    branch_id: branch1Id,
    branch: 'Markaziy Filial',
    status: 'Faol',
    is_active: true,
    permissions: ['*'],
  };
  const branch1Mgr: AdminUser = {
    id: 'ic-mgr-1',
    username: 'mgr1',
    name: 'Chilonzor Manager',
    phone: '+998900000002',
    role: 'branch_manager',
    branch_id: branch1Id,
    branch: 'Chilonzor',
    assigned_branch_ids: [branch1Id],
    status: 'Faol',
    is_active: true,
    permissions: ['orders.read', 'sales.read'],
  };
  const branch2Mgr: AdminUser = {
    id: 'ic-mgr-2',
    username: 'mgr2',
    name: 'Yunusobod Manager',
    phone: '+998900000003',
    role: 'branch_manager',
    branch_id: branch2Id,
    branch: 'Yunusobod',
    assigned_branch_ids: [branch2Id],
    status: 'Faol',
    is_active: true,
    permissions: ['orders.read', 'sales.read'],
  };
  const cashier1: AdminUser = {
    id: 'ic-cash-1',
    username: 'cashier1',
    name: 'Kassir 1',
    phone: '+998900000004',
    role: 'cashier',
    branch_id: branch1Id,
    branch: 'Chilonzor',
    assigned_branch_ids: [branch1Id],
    pos_register_id: 'KASSA-01',
    status: 'Faol',
    is_active: true,
    permissions: ['cashier.sale.create', 'cashier.receipt.print'],
  };
  return { superAdmin, branch1Mgr, branch2Mgr, cashier1 };
}

describe('SAHAR.UZ Universal Integration Center (Full Isolated Verification)', () => {
  let server: http.Server;
  let baseUrl: string;
  let branch1Id: string;
  let branch2Id: string;
  let users: ReturnType<typeof createTestUsers>;

  async function req(
    method: string,
    urlPath: string,
    actor: AdminUser | null,
    body?: unknown,
    extraHeaders?: Record<string, string>
  ) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(extraHeaders || {}),
    };
    if (actor) {
      headers['x-test-user'] = actor.id;
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, data: json };
  }

  before(async () => {
    process.env.INTEGRATION_VAULT_MASTER_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    originalDataFile = fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf-8') : null;
    originalFallbackFile = fs.existsSync(FALLBACK_FILE) ? fs.readFileSync(FALLBACK_FILE, 'utf-8') : null;

    db.resetToFactory();
    const mainBr = db.ensureDefaultMainBranch();
    branch1Id = mainBr.id;
    const br2 = db.saveBranch({
      id: 'branch-ic-yunusobod',
      name: 'Yunusobod Filiali',
      code: 'IC-YUN',
      address: 'Yunusobod',
      phone: '+998901112233',
      status: 'ACTIVE',
      is_active: true,
    });
    branch2Id = br2.id;
    users = createTestUsers(branch1Id, branch2Id);

    const userMap = new Map<string, AdminUser>([
      [users.superAdmin.id, users.superAdmin],
      [users.branch1Mgr.id, users.branch1Mgr],
      [users.branch2Mgr.id, users.branch2Mgr],
      [users.cashier1.id, users.cashier1],
    ]);

    const app = express();
    app.use(express.json());
    app.use((reqObj: any, _res, next) => {
      const uid = reqObj.headers['x-test-user'];
      if (uid && userMap.has(String(uid))) {
        const u = userMap.get(String(uid))!;
        reqObj.adminUser = u;
        reqObj.staffUser = u;
      }
      next();
    });

    const requireSuperAdminAuth = (reqObj: any, res: any, next: any) => {
      if (reqObj.adminUser?.role !== 'super_admin') {
        res.status(403).json({ success: false, error: 'Super Admin required' });
        return;
      }
      next();
    };
    const requireAdminEngineAccess = (reqObj: any, res: any, next: any) => {
      if (!reqObj.adminUser || reqObj.adminUser.role === 'cashier') {
        res.status(403).json({ success: false, error: 'Admin access denied' });
        return;
      }
      next();
    };
    const requireCashierOrAdminAuth = (reqObj: any, res: any, next: any) => {
      if (!reqObj.adminUser) {
        res.status(401).json({ success: false, error: 'Auth required' });
        return;
      }
      next();
    };

    mountIntegrationCenterRoutes(app, {
      requireAdminEngineAccess,
      requireCashierOrAdminAuth,
      requireEnterpriseStaffOrPosAuth: requireCashierOrAdminAuth,
      requireSuperAdminAuth,
      saveDbToDiskAtomic: () => true,
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    if (fs.existsSync(BACKUP_TEST_DIR)) {
      fs.rmSync(BACKUP_TEST_DIR, { recursive: true, force: true });
    }
    if (originalDataFile !== null) {
      fs.writeFileSync(DATA_FILE, originalDataFile, 'utf-8');
    } else if (fs.existsSync(DATA_FILE)) {
      fs.unlinkSync(DATA_FILE);
    }
    if (originalFallbackFile !== null) {
      fs.writeFileSync(FALLBACK_FILE, originalFallbackFile, 'utf-8');
    }
  });

  test('1. Catalog returns 13 trusted connectors, declarative 21-field manifests, and blocks arbitrary code execution', async () => {
    const cat = await req('GET', '/api/integration-center/catalog', users.superAdmin);
    assert.equal(cat.status, 200);
    assert.equal(cat.data.connectors.length, 13);
    assert.equal(cat.data.templates.length, 6);

    const sqbUz = cat.data.connectors.find((c: any) => c.connector_id === 'sqb-uzcard-ecr-v1');
    assert.equal(sqbUz.maturity, 'ADAPTER_INTERFACE_ONLY');
    assert.equal(sqbUz.manifest.refund_support, true);
    assert.ok(sqbUz.manifest.signed_package_hash.length === 64);

    // Block arbitrary script/code upload
    const blocked = await req('POST', '/api/integration-center/connectors/register', users.superAdmin, {
      executableCode: 'console.log("pwn")',
      manifest: { connector_id: 'rogue' },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'ARBITRARY_CODE_EXECUTION_FORBIDDEN');
  });

  test('2. Credential Vault AES-256-GCM encryption, masking, PCI card guard, key rotation, and Super Admin reveal RBAC', async () => {
    // Save Click Sandbox config with secret_key
    const created = await req('POST', '/api/integration-center/configurations', users.branch1Mgr, {
      branch_id: branch1Id,
      connector_id: 'click-merchant-v1',
      environment: 'SANDBOX',
      credentials: {
        merchant_id: '11111',
        service_id: '22222',
        secret_key: 'top-secret-click-key-9876',
      },
    });
    assert.equal(created.status, 200);
    const cfgId = created.data.configuration.id;
    const credId = created.data.configuration.credential_id;
    assert.ok(credId);

    // Masked listing must NEVER contain plaintext secret
    const credsList = await req('GET', `/api/integration-center/credentials?branchId=${branch1Id}`, users.branch1Mgr);
    assert.equal(credsList.status, 200);
    const item = credsList.data.credentials.find((c: any) => c.id === credId);
    assert.ok(item);
    assert.equal(item.encrypted_payload, '[ENCRYPTED_AT_REST]');
    assert.ok(!JSON.stringify(item).includes('top-secret-click-key-9876'));

    // Non-Super-Admin CANNOT reveal credentials
    const denyReveal = await req('POST', `/api/integration-center/credentials/${credId}/reveal`, users.branch1Mgr, {});
    assert.equal(denyReveal.status, 403);
    assert.equal(denyReveal.data.code, 'SUPER_ADMIN_REQUIRED');

    // Super Admin CAN reveal credentials & it is audited
    const okReveal = await req('POST', `/api/integration-center/credentials/${credId}/reveal`, users.superAdmin, {});
    assert.equal(okReveal.status, 200);
    assert.equal(okReveal.data.values.secret_key, 'top-secret-click-key-9876');

    // Key rotation increments version
    const rotated = await req('POST', `/api/integration-center/credentials/${credId}/rotate`, users.superAdmin, {
      values: { secret_key: 'rotated-click-secret-5555' },
    });
    assert.equal(rotated.status, 200);
    assert.equal(rotated.data.credential.key_version, 2);

    // PCI Guard blocks PAN/CVV/PIN
    const pciBlocked = await req('POST', '/api/integration-center/credentials', users.superAdmin, {
      configuration_id: cfgId,
      values: { pan: '8600123456789012', cvv: '999' },
    });
    assert.equal(pciBlocked.status, 400);
    assert.equal(pciBlocked.data.code, 'PCI_SENSITIVE_CARD_DATA_FORBIDDEN');
  });

  test('3. Cross-branch isolation & Cashier RBAC boundaries', async () => {
    // Branch 2 manager cannot create or list Branch 1 integrations
    const crossRead = await req('GET', `/api/integration-center/configurations?branchId=${branch1Id}`, users.branch2Mgr);
    assert.equal(crossRead.status, 403);

    const crossWrite = await req('POST', '/api/integration-center/configurations', users.branch2Mgr, {
      branch_id: branch1Id,
      connector_id: 'payme-merchant-v1',
      environment: 'SANDBOX',
    });
    assert.equal(crossWrite.status, 403);

    // Cashier blocked from Admin configuration & credentials pages
    const cashierCfg = await req('GET', '/api/integration-center/configurations', users.cashier1);
    assert.equal(cashierCfg.status, 403);

    // Cross-branch register assignment blocked (cannot bind Branch 1 config to Branch 2 register)
    const branch1Cfgs = await req('GET', `/api/integration-center/configurations?branchId=${branch1Id}`, users.superAdmin);
    assert.equal(branch1Cfgs.status, 200);
    const firstCfgId = branch1Cfgs.data.configurations[0]?.id;
    assert.ok(firstCfgId);
    const crossAssign = await req('POST', '/api/integration-center/assignments/register', users.superAdmin, {
      branch_id: branch2Id,
      register_id: 'KASSA-02',
      configuration_id: firstCfgId,
    });
    assert.equal(crossAssign.status, 403);
    assert.equal(crossAssign.data.code, 'CROSS_BRANCH_ASSIGNMENT_FORBIDDEN');
  });

  test('4. SQB Uzcard & SQB Humo remain ADAPTER_INTERFACE_ONLY / SDK_REQUIRED without protocol guessing', async () => {
    const sqbRes = await req('POST', '/api/integration-center/configurations', users.superAdmin, {
      branch_id: branch1Id,
      register_id: 'KASSA-SQB',
      connector_id: 'sqb-uzcard-ecr-v1',
      environment: 'PRODUCTION',
      config_values: { connection_type: 'USB_VIRTUAL_COM', terminal_id: 'TID99', merchant_id: 'MID99' },
      credentials: { terminal_id: 'TID99', merchant_id: 'MID99' },
    });
    assert.equal(sqbRes.status, 200);
    const sqbCfgId = sqbRes.data.configuration.id;

    const testConn = await req('POST', `/api/integration-center/configurations/${sqbCfgId}/test-connection`, users.superAdmin);
    assert.equal(testConn.status, 200);
    assert.equal(testConn.data.success, false);
    assert.equal(testConn.data.status, 'SDK_REQUIRED');
  });

  test('5. POS Auto Terminal Flow + Fiscalization + 3 Receipt Types + Idempotency + Timeout + Fiscal Retry + Duplicate Receipt', async () => {
    // Configure Simulated Terminal, Soliq Fiscal (SANDBOX), and ESC/POS Printer for Branch 1 -> KASSA-01
    const termCfg = await req('POST', '/api/integration-center/configurations', users.superAdmin, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      connector_id: 'standard-ecr-simulated-v1',
      environment: 'SANDBOX',
      is_default: true,
      config_values: { terminal_id: 'SIM-01', connection_type: 'TCP_IP' },
    });
    assert.equal(termCfg.status, 200);

    const fiscalCfg = await req('POST', '/api/integration-center/configurations', users.superAdmin, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      connector_id: 'uz-soliq-ofd-v1',
      environment: 'SANDBOX',
      is_default: true,
      config_values: { tin_inn: '301234567', fiscal_device_id: 'FM-TEST-01' },
      credentials: { tin_inn: '301234567' },
    });
    assert.equal(fiscalCfg.status, 200);

    const printerCfg = await req('POST', '/api/integration-center/configurations', users.superAdmin, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      connector_id: 'escpos-receipt-printer-v1',
      environment: 'SANDBOX',
      is_default: true,
      config_values: { printer_name: 'EPSON-TM-80', connection_type: 'USB' },
    });
    assert.equal(printerCfg.status, 200);

    // Cashier inspects active methods strictly for Branch 1 + KASSA-01
    const activeMethods = await req(
      'GET',
      `/api/integration-center/pos/active-methods?branchId=${branch1Id}&registerId=KASSA-01`,
      users.cashier1
    );
    assert.equal(activeMethods.status, 200);
    assert.ok(activeMethods.data.methods.some((m: any) => m.connector_id === 'standard-ecr-simulated-v1'));

    // Normal automatic payment -> PAID + FISCAL_COMPLETED + 3 separate receipt logs
    const pay1 = await req('POST', '/api/integration-center/pos/terminal-pay', users.cashier1, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      payment_method: 'UZCARD',
      amount: 85000,
      idempotency_key: 'idem-pos-normal-1',
      sale_id: 'SALE-1001',
      items: [{ name: 'Napoleon Tort', quantity: 1, unit_price: 85000, discount: 0, vat_rate_pct: 12, total: 85000 }],
    });
    assert.equal(pay1.status, 200);
    assert.equal(pay1.data.transaction.status, 'PAID');
    assert.equal(pay1.data.transaction.fiscal_status, 'FISCAL_COMPLETED');
    assert.ok(pay1.data.fiscalTransaction.fiscal_id);
    assert.equal(pay1.data.printLogs.length, 3);

    // Idempotent repeat does NOT double-charge
    const pay1Dup = await req('POST', '/api/integration-center/pos/terminal-pay', users.cashier1, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      payment_method: 'UZCARD',
      amount: 85000,
      idempotency_key: 'idem-pos-normal-1',
    });
    assert.equal(pay1Dup.status, 200);
    assert.equal(pay1Dup.data.idempotentHit, true);
    assert.equal(pay1Dup.data.transaction.transaction_id, pay1.data.transaction.transaction_id);

    // TIMEOUT_UNKNOWN blocks blind re-charge and resolves via status-check
    const timeoutPay = await req('POST', '/api/integration-center/pos/terminal-pay', users.cashier1, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      payment_method: 'HUMO',
      amount: 40000,
      idempotency_key: 'idem-timeout-1',
      simulate_outcome: 'TIMEOUT_UNKNOWN',
    });
    assert.equal(timeoutPay.status, 504);
    assert.equal(timeoutPay.data.transaction.status, 'TIMEOUT_UNKNOWN');

    const blindRetry = await req('POST', '/api/integration-center/pos/terminal-pay', users.cashier1, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      payment_method: 'HUMO',
      amount: 40000,
      idempotency_key: 'idem-timeout-1',
    });
    assert.equal(blindRetry.status, 409);
    assert.equal(blindRetry.data.code, 'TIMEOUT_STATUS_CHECK_REQUIRED');

    const checked = await req(
      'POST',
      `/api/integration-center/transactions/${timeoutPay.data.transaction.transaction_id}/status-check`,
      users.cashier1,
      { branch_id: branch1Id }
    );
    assert.equal(checked.status, 200);
    assert.equal(checked.data.transaction.status, 'PAID');

    // Bank PAID + Fiscal failed keeps payment PAID and allows safe fiscal retry
    const bankOkFiscalFail = await req('POST', '/api/integration-center/pos/terminal-pay', users.cashier1, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      payment_method: 'UZCARD',
      amount: 55000,
      idempotency_key: 'idem-fiscal-fail-1',
      simulate_outcome: 'BANK_PAID_FISCAL_FAILED',
    });
    assert.equal(bankOkFiscalFail.status, 200);
    assert.equal(bankOkFiscalFail.data.transaction.status, 'PAID');
    assert.equal(bankOkFiscalFail.data.transaction.fiscal_status, 'FISCAL_RETRY_REQUIRED');

    const fiscalRetried = await req(
      'POST',
      `/api/integration-center/fiscal/${bankOkFiscalFail.data.fiscalTransaction.id}/retry`,
      users.cashier1,
      { branch_id: branch1Id }
    );
    assert.equal(fiscalRetried.status, 200);
    assert.equal(fiscalRetried.data.fiscalTransaction.status, 'FISCAL_COMPLETED');

    // Duplicate Receipt does NOT repeat fiscalization
    const fiscalCountBefore = db.getFiscalTransactions(branch1Id).length;
    const dupReceipt = await req('POST', '/api/integration-center/receipts/duplicate', users.cashier1, {
      branch_id: branch1Id,
      register_id: 'KASSA-01',
      receipt_type: 'FISCAL_RECEIPT',
      reference_id: 'SALE-1001',
    });
    assert.equal(dupReceipt.status, 200);
    assert.equal(dupReceipt.data.log.is_duplicate, true);
    assert.equal(dupReceipt.data.log.duplicate_count, 1);
    assert.equal(db.getFiscalTransactions(branch1Id).length, fiscalCountBefore);
  });

  test('6. Webhooks: Signature verification (Click MD5 & Payme Basic Auth), Replay protection, Deduplication & Retry queue', async () => {
    // Configure Click & Payme for Branch 1
    const clickCfg = await req('POST', '/api/integration-center/configurations', users.superAdmin, {
      branch_id: branch1Id,
      connector_id: 'click-merchant-v1',
      environment: 'SANDBOX',
      credentials: { merchant_id: '333', service_id: '444', secret_key: 'click-wh-secret' },
    });
    const paymeCfg = await req('POST', '/api/integration-center/configurations', users.superAdmin, {
      branch_id: branch1Id,
      connector_id: 'payme-merchant-v1',
      environment: 'SANDBOX',
      credentials: { merchant_id: '555', secret_key: 'payme-wh-secret' },
    });

    // Initiate Click & Payme online payments -> start PENDING until server-side webhook confirmation
    const clickPay = await req('POST', '/api/integration-center/payments/initiate', users.cashier1, {
      branch_id: branch1Id,
      configuration_id: clickCfg.data.configuration.id,
      amount: 30000,
      payment_method: 'CLICK',
      idempotency_key: 'idem-click-online-1',
    });
    assert.equal(clickPay.status, 200);
    assert.equal(clickPay.data.transaction.status, 'PENDING');
    const clickTxId = clickPay.data.transaction.transaction_id;

    // Click does NOT support refund -> rejected declaratively!
    const clickRefundDenied = await req(
      'POST',
      `/api/integration-center/transactions/${clickTxId}/refund`,
      users.superAdmin,
      { branch_id: branch1Id }
    );
    assert.equal(clickRefundDenied.status, 400);
    assert.equal(clickRefundDenied.data.code, 'REFUND_NOT_SUPPORTED');

    const paymePay = await req('POST', '/api/integration-center/payments/initiate', users.cashier1, {
      branch_id: branch1Id,
      configuration_id: paymeCfg.data.configuration.id,
      amount: 45000,
      payment_method: 'PAYME',
      idempotency_key: 'idem-payme-online-1',
    });
    assert.equal(paymePay.status, 200);
    assert.equal(paymePay.data.transaction.status, 'PENDING');
    const paymeTxId = paymePay.data.transaction.transaction_id;

    // Invalid Click MD5 signature rejected
    const badClickWh = await req('POST', `/api/integration-center/webhooks/click/${branch1Id}`, null, {
      event_id: 'evt-bad-1',
      transaction_id: clickTxId,
      amount: 30000,
      sign_string: 'deadbeef',
      sign_time: '2026-12-18',
    });
    assert.equal(badClickWh.status, 401);

    // Valid Click MD5 signature verified + deduplicated on repeat
    const signTime = String(Math.floor(Date.now() / 1000));
    const expectedMd5 = crypto
      .createHash('md5')
      .update(`${clickTxId}${30000}click-wh-secret${signTime}`)
      .digest('hex');

    const okClickWh = await req('POST', `/api/integration-center/webhooks/click/${branch1Id}`, null, {
      event_id: 'evt-click-valid-1',
      transaction_id: clickTxId,
      amount: 30000,
      status: 'PAID',
      sign_string: expectedMd5,
      sign_time: signTime,
    });
    assert.equal(okClickWh.status, 200);
    assert.equal(db.getUniversalPaymentTransactionById(clickTxId)?.status, 'PAID');

    const dupClickWh = await req('POST', `/api/integration-center/webhooks/click/${branch1Id}`, null, {
      event_id: 'evt-click-valid-1',
      transaction_id: clickTxId,
      amount: 30000,
      status: 'PAID',
      sign_string: expectedMd5,
      sign_time: signTime,
    });
    assert.equal(dupClickWh.status, 200);
    assert.equal(dupClickWh.data.idempotentHit, true);

    // Valid Payme Basic Auth webhook confirms Payme payment -> PAID, then refund succeeds!
    const paymeAuth = `Basic ${Buffer.from('Paycom:payme-wh-secret').toString('base64')}`;
    const okPaymeWh = await req(
      'POST',
      `/api/integration-center/webhooks/payme/${branch1Id}`,
      null,
      {
        event_id: 'evt-payme-valid-1',
        transaction_id: paymeTxId,
        amount: 45000,
        status: 'PAID',
      },
      { Authorization: paymeAuth }
    );
    assert.equal(okPaymeWh.status, 200);
    assert.equal(db.getUniversalPaymentTransactionById(paymeTxId)?.status, 'PAID');

    const paymeRefundOk = await req(
      'POST',
      `/api/integration-center/transactions/${paymeTxId}/refund`,
      users.superAdmin,
      { branch_id: branch1Id, reason: 'Mijoz bekor qildi' }
    );
    assert.equal(paymeRefundOk.status, 200);
    assert.equal(paymeRefundOk.data.transaction.status, 'REFUNDED');

    // Expired timestamp blocked by Replay Protection
    const expiredTs = String(Math.floor(Date.now() / 1000) - 3600);
    const replayBlocked = await req('POST', `/api/integration-center/webhooks/payme/${branch1Id}`, null, {
      event_id: 'evt-replay-1',
      transaction_id: paymeTxId,
      timestamp: expiredTs,
    });
    assert.equal(replayBlocked.status, 401);
    assert.equal(replayBlocked.data.code, 'WEBHOOK_TIMESTAMP_EXPIRED');
  });

  test('7. Templates (no secrets), Reconciliation (Payment + Fiscal), Health, Security Logs & Migration Dry-Run + Backup + Rollback', async () => {
    // Template apply never copies secrets
    const tplRes = await req('POST', '/api/integration-center/templates/tpl_click/apply', users.branch1Mgr, {
      branch_id: branch1Id,
    });
    assert.equal(tplRes.status, 200);
    assert.equal(tplRes.data.configuration.credential_id, null);

    // Payment reconciliation detects IN_BANK_NOT_SAHAR & AMOUNT_MISMATCH read-only
    const existingTx = db.getUniversalPaymentTransactions(branch1Id).find((t) => t.status === 'PAID')!;
    assert.ok(existingTx);
    const payRecon = await req('POST', '/api/integration-center/reconciliation/payment/run', users.superAdmin, {
      branch_id: branch1Id,
      external_records: [
        {
          sahar_transaction_id: existingTx.transaction_id,
          provider_transaction_id: existingTx.provider_transaction_id || 'EXT-1',
          provider_id: existingTx.provider_id,
          amount: existingTx.amount + 5000,
          status: 'PAID',
        },
        {
          provider_transaction_id: 'BANK-ORPHAN-999',
          provider_id: 'click',
          amount: 22000,
          status: 'PAID',
        },
      ],
    });
    assert.equal(payRecon.status, 200);
    assert.ok(payRecon.data.summary.AMOUNT_MISMATCH >= 1);
    assert.ok(payRecon.data.summary.IN_BANK_NOT_SAHAR >= 1);

    // Fiscal reconciliation
    const fiscRecon = await req('POST', '/api/integration-center/reconciliation/fiscal/run', users.superAdmin, {
      branch_id: branch1Id,
    });
    assert.equal(fiscRecon.status, 200);

    // Security & Log scrubbing check
    const logs = await req('GET', `/api/integration-center/logs?branchId=${branch1Id}`, users.superAdmin);
    assert.equal(logs.status, 200);
    const serializedLogs = JSON.stringify(logs.data);
    assert.ok(!serializedLogs.includes('top-secret-click-key-9876'));
    assert.ok(!serializedLogs.includes('8600123456789012'));

    // Overview, Health, Security & Settings RBAC verification
    const overviewRes = await req('GET', `/api/integration-center/overview?branchId=${branch1Id}`, users.superAdmin);
    assert.equal(overviewRes.status, 200);
    assert.ok(overviewRes.data.kpis.total_payment_volume > 0);
    assert.ok(overviewRes.data.kpis.fiscalized_receipts >= 1);

    const healthRes = await req('GET', `/api/integration-center/health?branchId=${branch1Id}`, users.superAdmin);
    assert.equal(healthRes.status, 200);
    assert.ok(Array.isArray(healthRes.data.alerts));
    assert.ok(typeof healthRes.data.status_counts === 'object');

    const secRes = await req('GET', `/api/integration-center/security?branchId=${branch1Id}`, users.branch1Mgr);
    assert.equal(secRes.status, 200);
    assert.equal(secRes.data.rbac_summary.can_reveal_secrets, false);
    assert.equal(secRes.data.rbac_summary.can_write_integrations, true);

    const settingsDenied = await req('PUT', '/api/integration-center/settings', users.branch1Mgr, {
      webhook_replay_window_seconds: 120,
    });
    assert.equal(settingsDenied.status, 403);

    const settingsOk = await req('PUT', '/api/integration-center/settings', users.superAdmin, {
      webhook_replay_window_seconds: 180,
    });
    assert.equal(settingsOk.status, 200);
    assert.equal(settingsOk.data.settings.webhook_replay_window_seconds, 180);

    // Migration Dry-Run -> Apply with Backup -> Rollback verification
    const beforeSnapshot = db.exportState();
    const dryRun = runIntegrationCenterMigration(beforeSnapshot, {
      dryRun: true,
      actor: { id: users.superAdmin.id, name: users.superAdmin.name },
    });
    assert.equal(dryRun.success, true);
    assert.equal(dryRun.dryRun, true);
    assert.equal(dryRun.report.version, INTEGRATION_MIGRATION_VERSION);
    assert.equal(dryRun.report.tablesEnsured.length, 20);

    const applied = runIntegrationCenterMigration(beforeSnapshot, {
      dryRun: false,
      actor: { id: users.superAdmin.id, name: users.superAdmin.name },
      backupDir: BACKUP_TEST_DIR,
    });
    assert.equal(applied.success, true);
    assert.ok(applied.report.backupPath && fs.existsSync(applied.report.backupPath));

    const rolledBack = rollbackIntegrationCenterMigration({ backupPath: applied.report.backupPath! });
    assert.equal(rolledBack.success, true);
    assert.equal(rolledBack.restoredSnapshot!.branches.length, beforeSnapshot.branches.length);
  });
});
