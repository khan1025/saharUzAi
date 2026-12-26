/**
 * SAHAR.UZ — Security & Authorization Lockdown Test Suite
 * 
 * Tests the 8 security assertions required for production hardening:
 * 1. Direct unauthorized access denial to sensitive data
 * 2. Direct document mutation / injection denial on administrative endpoints
 * 3. Authorized customer catalog availability via official API (/api/products)
 * 4. Admin endpoints strict authorization (audit logs, finance, system status)
 * 5. Role elevation prevention (ordinary users cannot self-assign ADMIN / SUPER_ADMIN)
 * 6. Server persistence engine operational health and connectivity
 * 7. Prevention of PII (customer phones/addresses) and cost prices leak in public APIs
 * 8. Telegram Mini App & frontend API functional continuity (/api/categories, /api/products)
 */

import fs from 'fs';
import path from 'path';
import { db } from '../src/services/database';

const BASE_URL = 'http://localhost:3000';

async function runSecurityLockdownTests() {
  console.log('========================================================================');
  console.log('SAHAR.UZ — SECURITY LOCKDOWN & AUTHORIZATION VERIFICATION SUITE');
  console.log('========================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    totalTests++;
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passedTests++;
    } else {
      console.error(`❌ [FAIL] ${testName}: ${detail || 'Assertion failed'}`);
      throw new Error(`Test failed: ${testName}`);
    }
  }

  // --- TEST 1: Direct Unauthorized Access Denial to Protected Admin Data ---
  console.log('--- TEST 1: Direct Unauthorized Access Denial ---');
  const unauthResp = await fetch(`${BASE_URL}/api/admin/audit-logs`);
  assert(
    unauthResp.status === 401 || unauthResp.status === 403,
    '1. Ruxsatsiz foydalanuvchi ma’muriy audit loglariga bevosita kira olmaydi (HTTP 401/403)'
  );

  // --- TEST 2: Direct Document Mutation / Injection Denial ---
  console.log('\n--- TEST 2: Direct Document Mutation Denial ---');
  const injectResp = await fetch(`${BASE_URL}/api/admin/quick-access/inbound`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      invoiceNumber: 'MALICIOUS-INJECT-001',
      items: [{ productName: 'Hack Product', quantity: 9999, costPrice: 1 }],
    }),
  });
  assert(
    injectResp.status === 401 || injectResp.status === 403,
    '2. Ruxsatsiz foydalanuvchi tovar yoki nakladnoy hujjatlarini yarata/o‘zgartira olmaydi (HTTP 401/403)'
  );

  // --- TEST 3: Catalog Access via Official SAHAR.UZ API ---
  console.log('\n--- TEST 3: Catalog Access via Official API ---');
  const catResp = await fetch(`${BASE_URL}/api/products`);
  assert(catResp.ok, '3.1 /api/products endpointi 200 OK qaytardi');
  const catData = (await catResp.json()) as any;
  const productsList = Array.isArray(catData) ? catData : catData.products || [];
  assert(
    productsList.length >= 650,
    `3.2 Xaridor katalogi to‘liq hajmda mavjud (${productsList.length} ta mahsulot)`
  );

  // --- TEST 4: Admin Endpoints Strict Authorization ---
  console.log('\n--- TEST 4: Admin Endpoints Strict Authorization ---');
  const finResp = await fetch(`${BASE_URL}/api/admin/finance/summary`);
  assert(
    finResp.status === 401 || finResp.status === 403,
    '4.1 Moliyaviy xulosa (/api/admin/finance/summary) ruxsatsiz so‘rovlar uchun bloklangan'
  );

  // Login as Super Admin to verify authorized access works
  const loginResp = await fetch(`${BASE_URL}/api/auth/super-admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: 'admin', telegramId: '74829104', password: '7777' }),
  });
  assert(loginResp.ok, '4.2 Super Admin autentifikatsiyasi muvaffaqiyatli o‘tdi');
  const loginData = (await loginResp.json()) as any;
  const adminToken = loginData.token;

  const authAuditResp = await fetch(`${BASE_URL}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert(
    authAuditResp.ok,
    '4.3 Tasdiqlangan Super Admin avtorizatsiyadan o‘tib, ma’muriy ma’lumotlarni o‘qiy oladi'
  );

  // --- TEST 5: Privilege Escalation Guard ---
  console.log('\n--- TEST 5: Role Elevation & Privilege Escalation Guard ---');
  // 5.1 HTTP layer check
  const elevationResp = await fetch(`${BASE_URL}/api/admin/users/assign-role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetCustomerId: 'cust-attacker',
      newRole: 'SUPER_ADMIN',
    }),
  });
  assert(
    elevationResp.status === 401 || elevationResp.status === 403,
    '5.1 HTTP /api/admin/users/assign-role endpointiga tokenisiz murojaat rad etildi'
  );

  // 5.2 Service-layer Defense-in-Depth check
  const serviceLevelAttempt = db.assignUserRole({
    targetCustomerId: 'cust-attacker-2',
    newRole: 'SUPER_ADMIN',
    actorAdminId: 'random-unauthorized-id',
    reason: 'Exploit attempt',
  });
  assert(
    serviceLevelAttempt.success === false,
    '5.2 db.assignUserRole servis qatlamida ruxsatsiz actorAdminId bloklandi'
  );

  // --- TEST 6: Server Persistence Engine Health ---
  console.log('\n--- TEST 6: Server Persistence Engine Health ---');
  const dbProducts = db.getProducts(true);
  const dbReceipts = db.getInboundReceipts();
  assert(
    dbProducts.length >= 660 && dbReceipts.length >= 170,
    `6. Server xotirasida va keshida tovarlar (${dbProducts.length}) va nakladnoylar (${dbReceipts.length}) to‘liq mavjud`
  );

  // --- TEST 7: Prevention of PII & Cost Prices Leak in Public API ---
  console.log('\n--- TEST 7: Public API PII & Cost Price Secrecy ---');
  const sampleProduct = productsList[0];
  const leaksCostPrice = 'cost_price' in sampleProduct || 'costPrice' in sampleProduct;
  const leaksCustomerPhone = 'phone' in sampleProduct || 'customer_phone' in sampleProduct;
  assert(
    !leaksCostPrice,
    '7.1 Ommaviy mahsulotlar API (/api/products) tannarx (cost_price) ma’lumotini ommaga chiqarmaydi'
  );
  assert(
    !leaksCustomerPhone,
    '7.2 Ommaviy mahsulotlar API foydalanuvchilarning PII (telefon, manzil) ma’lumotlarini chiqarmaydi'
  );

  // --- TEST 8: Frontend & Telegram Mini App Compatibility ---
  console.log('\n--- TEST 8: Frontend & Telegram Mini App Continuity ---');
  const catListResp = await fetch(`${BASE_URL}/api/categories`);
  assert(catListResp.ok, '8.1 /api/categories 200 OK qaytardi');
  const catJson = (await catListResp.json()) as any;
  const categories = Array.isArray(catJson) ? catJson : catJson.categories || [];
  assert(categories.length > 0, `8.2 Kategoriyalar ro‘yxati to‘liq qaytarildi (${categories.length} ta)`);

  console.log('\n========================================================================');
  console.log(`ALL SECURITY ASSERTIONS VERIFIED: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
  console.log('========================================================================\n');

  process.exit(0);
}

runSecurityLockdownTests().catch((err) => {
  console.error('\n❌ Security Test Failed:', err);
  process.exit(1);
});
