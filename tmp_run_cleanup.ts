import fs from 'fs';
import {
  createFullDatabaseBackup,
  analyzeTestData,
  executeConfirmedTestDataCleanup,
} from './src/server/testDataCleanupService';

async function main() {
  const backup = createFullDatabaseBackup('pre-cleanup-audit');
  console.log('=== 1. BACKUP CREATED ===');
  console.log(JSON.stringify(backup, null, 2));

  const { preview } = analyzeTestData();
  console.log('\n=== 2. PREVIEW SUMMARY ===');
  console.log(JSON.stringify(preview.summary, null, 2));
  console.log('Dashboard BEFORE:', JSON.stringify(preview.dashboardStatsBefore));
  console.log('Dashboard AFTER (Projected):', JSON.stringify(preview.dashboardStatsAfterProjected));

  console.log('\n=== 3. CONFIRMED TEST RECORDS TO DELETE ===');
  console.log('Orders (' + preview.confirmedTest.orders.length + '):', preview.confirmedTest.orders.map((o) => `${o.id} [${o.reason}]`));
  console.log('Customers (' + preview.confirmedTest.customers.length + '):', preview.confirmedTest.customers.slice(0, 15).map((c) => `${c.id} (${c.reason})`));
  console.log('Couriers (' + preview.confirmedTest.couriers.length + '):', preview.confirmedTest.couriers.map((c) => c.id));
  console.log('OfflineSales (' + preview.confirmedTest.offlineSales.length + '):', preview.confirmedTest.offlineSales.map((s) => s.id));
  console.log('SupportTickets (' + preview.confirmedTest.supportTickets.length + '):', preview.confirmedTest.supportTickets.map((t) => t.id));

  console.log('\n=== 4. AMBIGUOUS REVIEW LIST (PRESERVED - NOT DELETED) ===');
  console.log('Orders (' + preview.ambiguousReview.orders.length + '):', preview.ambiguousReview.orders.map((o) => `${o.id} => ${o.summary}`));
  console.log('Customers (' + preview.ambiguousReview.customers.length + '):', preview.ambiguousReview.customers.map((c) => `${c.id} => ${c.summary}`));

  console.log('\n=== 5. EXECUTING TRANSACTIONAL CLEANUP ===');
  const audit = await executeConfirmedTestDataCleanup({
    backupPath: backup.backupPath,
    actor: 'Super Admin Audit Cleanup',
  });
  console.log(JSON.stringify(audit, null, 2));

  console.log('\n=== 6. POST-CLEANUP VERIFICATION ===');
  const primary = JSON.parse(fs.readFileSync('data/sahar_central_db.json', 'utf8'));
  const fallback = JSON.parse(fs.readFileSync('src/data/centralDbFallback.json', 'utf8'));
  console.log('Primary orders:', primary.orders.length, '| Fallback orders:', fallback.orders.length);
  console.log('Primary customers:', primary.customers.length, '| Fallback customers:', fallback.customers.length);
  console.log('Primary offline_sales:', primary.offline_sales.length, '| Fallback offline_sales:', fallback.offline_sales.length);
  console.log('Primary couriers:', primary.couriers.length, '| Remaining courier IDs:', primary.couriers.map((c: any) => c.id));
  console.log('Remaining order IDs:', primary.orders.map((o: any) => o.id));
  console.log('Remaining TG customer IDs:', primary.customers.filter((c: any) => c.telegram_user_id || c.telegramId).map((c: any) => `${c.id}:${c.telegram_user_id || c.telegramId}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
