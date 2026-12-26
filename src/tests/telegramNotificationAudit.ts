/**
 * SAHAR.UZ — Telegram Bot Notification Idempotency & Single-Message Guarantee Test Suite
 * Validates zero duplicates across rapid API requests, concurrent workers, and restarts.
 */

import http from 'http';
import { db } from '../services/database';
import { notificationService } from '../telegram/notificationService';
import { Order, OrderStatus } from '../types';

function postJson(url: string, body: any, headers: Record<string, string> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const dataStr = JSON.stringify(body);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 3000,
        path: parsed.pathname + parsed.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Content-Length': Buffer.byteLength(dataStr),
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
            resolve({ raw: data, statusCode: res.statusCode });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(dataStr);
    req.end();
  });
}

function patchJson(url: string, body: any, headers: Record<string, string> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const dataStr = JSON.stringify(body);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 3000,
        path: parsed.pathname + parsed.search,
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Content-Length': Buffer.byteLength(dataStr),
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
            resolve({ raw: data, statusCode: res.statusCode });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(dataStr);
    req.end();
  });
}

async function runAudit() {
  console.log('================================================================');
  console.log('   SAHAR.UZ TELEGRAM BOT NOTIFICATION IDEMPOTENCY AUDIT SUITE   ');
  console.log('================================================================\n');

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

  const adminHeaders: Record<string, string> = {
    ...(process.env.TEST_ADMIN_TOKEN ? { 'x-admin-token': process.env.TEST_ADMIN_TOKEN } : {}),
    ...(process.env.SUPER_ADMIN_TELEGRAM_ID ? { 'x-telegram-id': process.env.SUPER_ADMIN_TELEGRAM_ID } : {}),
  };

  try {
    // Setup test order for testing status lifecycle with unique run suffix
    const runSuffix = Date.now().toString().slice(-6);
    const testOrderId = `test-ord-notif-${runSuffix}`;
    const testOrderNumber = `SHR-${runSuffix}`;
    const testTelegramUserId = process.env.TEST_TELEGRAM_USER_ID || `test-tg-${runSuffix}`;

    const mockOrder: Order = {
      id: testOrderId,
      order_number: testOrderNumber,
      orderNumber: testOrderNumber,
      customer_id: 'cust-super-1',
      customerId: 'cust-super-1',
      customer_name: 'Khumoyunbek Abdijabbarov',
      telegram_user_id: testTelegramUserId,
      status: 'Yangi',
      total: 125000,
      delivery_fee: 15000,
      subtotal: 110000,
      payment_method: 'cash_on_delivery',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: [],
      status_history: [
        {
          id: `osh-init-${Date.now()}`,
          order_id: testOrderId,
          status: 'Yangi',
          comment: 'Buyurtma yaratildi',
          created_at: new Date().toISOString(),
        },
      ],
    };

    db.upsertOrder(mockOrder);

    // -------------------------------------------------------------
    // Test 1: Single Notification Guarantee - Qabul qilindi
    // -------------------------------------------------------------
    console.log('1. Testing Single Notification on Status: Qabul qilindi...');
    const res1 = await notificationService.notifyCustomerOrderStatus(mockOrder, 'Qabul qilindi');
    assert(res1 === true, 'First notification for Qabul qilindi returned true');

    const notifsAccepted = db.getOrderNotifications(testOrderId).filter(
      (n) => n.canonical_status === 'ACCEPTED' && n.sending_status === 'SENT'
    );
    assert(
      notifsAccepted.length === 1,
      `Exactly 1 SENT notification in DB for ACCEPTED (count=${notifsAccepted.length})`
    );
    assert(
      Boolean(notifsAccepted[0]?.telegram_message_id),
      `Telegram message_id recorded: ${notifsAccepted[0]?.telegram_message_id}`
    );

    // -------------------------------------------------------------
    // Test 2: Single Notification Guarantee - Tayyorlanmoqda
    // -------------------------------------------------------------
    console.log('\n2. Testing Single Notification on Status: Tayyorlanmoqda...');
    const res2 = await notificationService.notifyCustomerOrderStatus(mockOrder, 'Tayyorlanmoqda');
    assert(res2 === true, 'Notification for Tayyorlanmoqda returned true');

    const notifsPrep = db.getOrderNotifications(testOrderId).filter(
      (n) => n.canonical_status === 'PREPARING' && n.sending_status === 'SENT'
    );
    assert(
      notifsPrep.length === 1,
      `Exactly 1 SENT notification in DB for PREPARING (count=${notifsPrep.length})`
    );

    // -------------------------------------------------------------
    // Test 3: Single Notification Guarantee - Tayyor (Screenshot scenario!)
    // -------------------------------------------------------------
    console.log('\n3. Testing Single Notification on Status: Tayyor (Target from Screenshot)...');
    const res3 = await notificationService.notifyCustomerOrderStatus(mockOrder, 'Tayyor');
    assert(res3 === true, 'Notification for Tayyor returned true');

    const notifsReady = db.getOrderNotifications(testOrderId).filter(
      (n) => n.canonical_status === 'READY' && n.sending_status === 'SENT'
    );
    assert(
      notifsReady.length === 1,
      `Exactly 1 SENT notification in DB for READY (count=${notifsReady.length})`
    );

    // -------------------------------------------------------------
    // Test 4: Single Notification Guarantee - Kuryerga berildi
    // -------------------------------------------------------------
    console.log('\n4. Testing Single Notification on Status: Kuryerga berildi...');
    const res4 = await notificationService.notifyCustomerOrderStatus(mockOrder, 'Kuryerga berildi');
    assert(res4 === true, 'Notification for Kuryerga berildi returned true');

    const notifsCourier = db.getOrderNotifications(testOrderId).filter(
      (n) => (n.canonical_status === 'ASSIGNED_TO_COURIER' || n.canonical_status === 'COURIER_ACCEPTED') && n.sending_status === 'SENT'
    );
    assert(
      notifsCourier.length === 1,
      `Exactly 1 SENT notification in DB for ASSIGNED_TO_COURIER (count=${notifsCourier.length})`
    );

    // -------------------------------------------------------------
    // Test 5: Single Notification Guarantee - Yetkazildi
    // -------------------------------------------------------------
    console.log('\n5. Testing Single Notification on Status: Yetkazildi...');
    const res5 = await notificationService.notifyCustomerOrderStatus(mockOrder, 'Yetkazildi');
    assert(res5 === true, 'Notification for Yetkazildi returned true');

    const notifsDelivered = db.getOrderNotifications(testOrderId).filter(
      (n) => n.canonical_status === 'DELIVERED' && n.sending_status === 'SENT'
    );
    assert(
      notifsDelivered.length === 1,
      `Exactly 1 SENT notification in DB for DELIVERED (count=${notifsDelivered.length})`
    );

    // -------------------------------------------------------------
    // Test 6: 10 Rapid Sequential Duplicate API Requests
    // -------------------------------------------------------------
    console.log('\n6. Testing 10 Rapid Duplicate API Requests for same status...');
    const orderCreateRes = await postJson('http://localhost:3000/api/orders', {
      customerId: 'cust-super-1',
      customerName: 'Test Customer',
      customerPhone: '+998900000000',
      telegramId: testTelegramUserId,
      items: [{
        productId: 'prod-sahar-choyi-master',
        name: 'Sahar Choyi',
        price: 28000,
        quantity: 1,
      }],
      deliveryMethod: 'standard',
      newAddress: {
        address: 'Toshkent shahar, Navoiy ko‘chasi, 1-uy',
        latitude: 41.311081,
        longitude: 69.240562,
      },
    }, adminHeaders);

    const rapidOrderId = orderCreateRes?.orderId || orderCreateRes?.order?.id;
    assert(Boolean(rapidOrderId), `Live test order created via API: ${rapidOrderId}`);

    // Transition state from Yangi -> Qabul qilindi -> Tayyorlanmoqda
    await patchJson(`http://localhost:3000/api/orders/${rapidOrderId}/status`, {
      status: 'Qabul qilindi',
    }, adminHeaders);

    await patchJson(`http://localhost:3000/api/orders/${rapidOrderId}/status`, {
      status: 'Tayyorlanmoqda',
    }, adminHeaders);

    // Fire 10 sequential calls for "Tayyor" status
    const rapidResponses = [];
    for (let i = 0; i < 10; i++) {
      const resp = await patchJson(`http://localhost:3000/api/orders/${rapidOrderId}/status`, {
        status: 'Tayyor',
      }, adminHeaders);
      rapidResponses.push(resp);
    }

    assert(
      rapidResponses.every((r) => r.success === true),
      'All 10 API requests succeeded (1 transition + 9 idempotent returns)'
    );

    // Wait for background async notification dispatch to persist to database
    let rapidReadyCount = 0;
    for (let attempts = 0; attempts < 15; attempts++) {
      await new Promise((r) => setTimeout(r, 200));
      const rapidAuditRes = await httpGet(
        `http://localhost:3000/api/admin/orders/${rapidOrderId}/notifications`,
        adminHeaders
      );
      rapidReadyCount = (rapidAuditRes?.notifications || []).filter(
        (n: any) => n.canonical_status === 'READY' && n.sending_status === 'SENT'
      ).length;
      if (rapidReadyCount === 1) break;
    }

    assert(
      rapidReadyCount === 1,
      `10 API status requests resulted in exactly 1 SENT notification for READY (actual count=${rapidReadyCount})`
    );

    // -------------------------------------------------------------
    // Test 7: 10 Concurrent Parallel Workers executing notifyCustomerOrderStatus
    // -------------------------------------------------------------
    console.log('\n7. Testing 10 Parallel Concurrent Workers with Promise.all...');
    const parallelOrderId = `test-parallel-${runSuffix}`;
    const parallelOrderNumber = `SHR-P${runSuffix}`;
    const parallelOrder: Order = {
      ...mockOrder,
      id: parallelOrderId,
      order_number: parallelOrderNumber,
      orderNumber: parallelOrderNumber,
      status: 'Tayyorlanmoqda',
    };
    db.upsertOrder(parallelOrder);

    const parallelPromises = Array.from({ length: 10 }, (_, idx) =>
      notificationService.notifyCustomerOrderStatus(parallelOrder, 'Tayyor', {
        idempotencyKey: `${parallelOrderId}:READY`,
      })
    );

    const results = await Promise.all(parallelPromises);
    assert(results.every((r) => r === true), 'All 10 parallel workers completed cleanly');

    const parallelReadyNotifs = db.getOrderNotifications(parallelOrderId).filter(
      (n) => n.canonical_status === 'READY' && n.sending_status === 'SENT'
    );
    assert(
      parallelReadyNotifs.length === 1,
      `10 concurrent parallel calls resulted in exactly 1 SENT notification (actual count=${parallelReadyNotifs.length})`
    );

    // -------------------------------------------------------------
    // Test 8: Server Restart / Re-read Simulation
    // -------------------------------------------------------------
    console.log('\n8. Testing Server Restart Persistence & Duplicate Prevention...');
    // Query directly from database to simulate fresh cold process reading existing state
    const existingLock = db.acquireNotificationLock({
      orderId: parallelOrderId,
      orderNumber: parallelOrderNumber,
      customerTelegramId: testTelegramUserId,
      status: 'Tayyor',
      canonicalStatus: 'READY',
      idempotencyKey: `${parallelOrderId}:READY`,
    });

    assert(
      existingLock.acquired === false,
      `Lock acquire correctly REJECTED on cold restart (reason=${existingLock.reason})`
    );
    assert(
      existingLock.reason === 'ALREADY_SENT',
      'Reason is ALREADY_SENT, preventing duplicate message upon reboot'
    );

    // -------------------------------------------------------------
    // Test 9: Telegram Notify Endpoint Deduplication
    // -------------------------------------------------------------
    console.log('\n9. Testing /api/telegram/notify-status Deduplication...');
    const endpointRes = await postJson('http://localhost:3000/api/telegram/notify-status', {
      orderId: rapidOrderId,
      status: 'Tayyor',
    }, adminHeaders);

    assert(endpointRes.success === true, 'notify-status endpoint returned success');

    const checkCountAfterEndpoint = await httpGet(
      `http://localhost:3000/api/admin/orders/${rapidOrderId}/notifications`,
      adminHeaders
    );
    const readyCountAfter = (checkCountAfterEndpoint?.notifications || []).filter(
      (n: any) => n.canonical_status === 'READY' && n.sending_status === 'SENT'
    ).length;

    assert(
      readyCountAfter === 1,
      `Calling /api/telegram/notify-status did NOT create a duplicate message (count remains ${readyCountAfter})`
    );

    // -------------------------------------------------------------
    // Test 10: Audit Log Verification
    // -------------------------------------------------------------
    console.log('\n10. Testing Notification Audit Log Endpoint...');
    const auditRes = await httpGet(`http://localhost:3000/api/admin/orders/${rapidOrderId}/notifications`, adminHeaders);
    assert(auditRes.success === true, 'Audit log endpoint returned success');
    assert(Array.isArray(auditRes.notifications), 'Audit log contains notifications array');
    assert(auditRes.notifications.length >= 1, `Audit log contains notifications for this order (count=${auditRes.notifications.length})`);

    const readyRecord = auditRes.notifications.find((n: any) => n.canonical_status === 'READY');
    assert(Boolean(readyRecord), 'Ready status notification record found in audit log');
    assert(readyRecord.sending_status === 'SENT', `Record has sending_status === 'SENT'`);
    assert(typeof readyRecord.telegram_message_id === 'number', `Record has valid numeric telegram_message_id: ${readyRecord.telegram_message_id}`);
    assert(typeof readyRecord.sent_at === 'string', `Record has sent_at timestamp: ${readyRecord.sent_at}`);
    assert(typeof readyRecord.idempotency_key === 'string', `Record has idempotency_key: ${readyRecord.idempotency_key}`);

    console.log('\n================================================================');
    console.log(`AUDIT RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err: any) {
    console.error('Fatal audit failure:', err.message);
    process.exit(1);
  }
}

function httpGet(url: string, headers: Record<string, string> = {}): Promise<any> {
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
            resolve({ raw: data, statusCode: res.statusCode });
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

runAudit();
