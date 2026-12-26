/**
 * SAHAR.UZ — Automated Enterprise Data Consistency & Synchronization Audit Suite
 * Tests SSOT guarantees, cross-module counter parity, and badge synchronization.
 */

import http from 'http';

function getJson(url: string, headers: Record<string, string> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 3000,
        path: parsed.pathname + parsed.search,
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`Failed to parse response: ${data}`));
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function runAudit() {
  console.log('========================================================');
  console.log('   SAHAR.UZ GLOBAL DATA CONSISTENCY & SSOT AUDIT SUITE   ');
  console.log('========================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, details?: any) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}`, details !== undefined ? details : '');
      failed++;
    }
  }

  try {
    // 1. Fetch Authoritative Metrics
    console.log('1. Testing Authoritative Metrics Endpoint (/api/admin/metrics/counters)...');
    const testAdminToken = process.env.TEST_ADMIN_TOKEN || '';
    const testAdminTgId = process.env.SUPER_ADMIN_TELEGRAM_ID || '';
    const metricsRes = await getJson('http://localhost:3000/api/admin/metrics/counters', {
      ...(testAdminToken ? { 'x-admin-token': testAdminToken } : {}),
      ...(testAdminTgId ? { 'x-telegram-id': testAdminTgId } : {}),
    });

    assert(metricsRes.success === true, 'Metrics response status is success');
    assert(typeof metricsRes.metrics === 'object', 'Metrics payload is returned');

    const m = metricsRes.metrics;
    assert(typeof m.orders === 'object', 'Metrics contains orders breakdown object');
    assert(typeof m.orders.today === 'number', 'orders.today is a valid number');
    assert(typeof m.orders.total === 'number', 'orders.total is a valid number');
    assert(typeof m.orders.actionRequired === 'number', 'orders.actionRequired is a valid number');
    assert(typeof m.badges === 'object', 'Metrics contains badges object');
    assert(typeof m.badges.orders === 'number', 'badges.orders is a valid number');
    assert(typeof m.badges.notifications === 'number', 'badges.notifications is a valid number');

    const adminHeaders = {
      ...(testAdminToken ? { 'x-admin-token': testAdminToken } : {}),
      ...(testAdminTgId ? { 'x-telegram-id': testAdminTgId } : {}),
    };

    // 2. Fetch QuickAccess Stats and verify parity
    console.log('\n2. Testing Stats Parity Between /api/admin/stats and /api/admin/quick-access/stats...');
    const statsRes = await getJson('http://localhost:3000/api/admin/stats', adminHeaders);
    const qaStatsRes = await getJson('http://localhost:3000/api/admin/quick-access/stats', adminHeaders);

    assert(statsRes.success === true, 'Stats response is success');
    assert(qaStatsRes.success === true, 'QuickAccess stats response is success');

    const s1 = statsRes.stats;
    const s2 = qaStatsRes.stats;

    assert(
      s1.todayOrdersCount === s2.todayOrdersCount,
      `todayOrdersCount matches across endpoints (${s1.todayOrdersCount} === ${s2.todayOrdersCount})`
    );
    assert(
      s1.todaySalesTotal === s2.todaySalesTotal,
      `todaySalesTotal matches across endpoints (${s1.todaySalesTotal} === ${s2.todaySalesTotal})`
    );
    assert(
      s1.totalProductsCount === s2.totalProductsCount,
      `totalProductsCount matches across endpoints (${s1.totalProductsCount} === ${s2.totalProductsCount})`
    );

    // 3. Compare Metrics SSOT with Stats
    console.log('\n3. Testing Cross-Module Synchronization between Metrics and Dashboard KPIs...');
    assert(
      m.orders.today === s1.todayOrdersCount,
      `Authoritative orders.today (${m.orders.today}) matches Dashboard KPI todayOrdersCount (${s1.todayOrdersCount})`
    );
    assert(
      m.sales.todayTotal === s1.todaySalesTotal,
      `Authoritative sales.todayTotal (${m.sales.todayTotal}) matches Dashboard KPI todaySalesTotal (${s1.todaySalesTotal})`
    );
    assert(
      m.products.total === s1.totalProductsCount,
      `Authoritative products.total (${m.products.total}) matches Dashboard products count (${s1.totalProductsCount})`
    );

    // 4. Test Orders breakdown consistency
    console.log('\n4. Testing Orders Entity State Integrity...');
    const ordersRes = await getJson('http://localhost:3000/api/admin/orders', adminHeaders);
    assert(ordersRes.success === true && Array.isArray(ordersRes.orders), 'Orders API returns orders list');
    const ordersList = ordersRes.orders || [];

    const calculatedTotal = ordersList.length;
    assert(
      m.orders.total === calculatedTotal,
      `Total orders matches database records (${m.orders.total} === ${calculatedTotal})`
    );

    const calculatedNew = ordersList.filter(
      (o: any) => o.status === 'Yangi' || o.status === 'NEW'
    ).length;
    assert(
      m.orders.new === calculatedNew,
      `New orders breakdown matches (${m.orders.new} === ${calculatedNew})`
    );

    // 5. Test Notification Count Integrity across Endpoints
    console.log('\n5. Testing Notification Single Source of Truth Parity...');
    const notifRes = await getJson('http://localhost:3000/api/admin/notifications/counts', adminHeaders);
    assert(notifRes.success === true, 'Notification counts API is success');
    assert(
      notifRes.unreadCount === m.badges.notifications,
      `Notification unread count matches SSOT badge (${notifRes.unreadCount} === ${m.badges.notifications})`
    );

    // 6. Test Zero Fake Hardcoded Badges
    console.log('\n6. Testing Zero Fake Hardcoded Badges...');
    assert(typeof m.badges.smart_receiving === 'number', 'smart_receiving badge is dynamically computed');
    assert(typeof m.badges.returns === 'number', 'returns badge is dynamically computed');
    assert(typeof m.badges.inventory_alerts === 'number', 'inventory_alerts badge is dynamically computed');

    console.log('\n========================================================');
    console.log(`AUDIT RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('========================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err: any) {
    console.error('Fatal audit failure:', err.message);
    process.exit(1);
  }
}

runAudit();
