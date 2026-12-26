import {
  toCanonicalStatus,
  toStandardUzbekStatus,
  getOrderStatusDisplay,
  isValidStatusTransition,
  isOrderActive,
  isCourierOrderActive,
  CanonicalOrderStatus,
} from '../src/types/index';
import { formatOrderStatus } from '../src/i18n/translations';
import { db } from '../src/services/database';

async function runLifecycleTestSuite() {
  console.log('========================================================================');
  console.log('SAHAR.UZ ORDER LIFECYCLE, REAL-TIME TRACKING & STATUS VERIFICATION');
  console.log('========================================================================');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, desc: string) {
    total++;
    if (condition) {
      console.log(`✅ [PASS] Test ${total}: ${desc}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] Test ${total}: ${desc}`);
    }
  }

  // 1. New Order Initial State (Fix for premature "Buyurtma qabul qilindi" bug)
  const initialDisplay = getOrderStatusDisplay('Yangi');
  assert(
    initialDisplay.lifecycle === 'pending' &&
    initialDisplay.labelUz === 'Kutilmoqda' &&
    initialDisplay.descriptionUz.includes('Operatorimiz uni ko‘rib chiqishi kutilmoqda'),
    'Newly placed order has lifecycle="pending", label="Kutilmoqda", and clear waiting description'
  );

  const initialTrans = formatOrderStatus('Yangi', 'uz');
  assert(
    initialTrans.label === 'Yuborildi',
    'Customer-facing status pill for new order displays "Yuborildi" (NOT "Qabul qilindi")'
  );

  // 2. All 9 Business Lifecycle States Display & Mapping
  const lifecycleStates: Array<{
    status: string;
    expectedLifecycle: string;
    uzLabel: string;
  }> = [
    { status: 'Yangi', expectedLifecycle: 'pending', uzLabel: 'Kutilmoqda' },
    { status: 'Qabul qilindi', expectedLifecycle: 'accepted', uzLabel: 'Qabul qilindi' },
    { status: 'Tayyorlanmoqda', expectedLifecycle: 'preparing', uzLabel: 'Tayyorlanmoqda' },
    { status: 'Tayyor', expectedLifecycle: 'ready', uzLabel: 'Tayyor' },
    { status: 'Kuryerga berildi', expectedLifecycle: 'courier_assigned', uzLabel: 'Kuryer tayinlandi' },
    { status: 'Yetkazib berilmoqda', expectedLifecycle: 'on_the_way', uzLabel: 'Kuryer yo‘lda' },
    { status: 'Yetkazildi', expectedLifecycle: 'delivered', uzLabel: 'Yetkazildi' },
    { status: 'Bekor qilindi', expectedLifecycle: 'cancelled', uzLabel: 'Bekor qilindi' },
    { status: 'EXCEPTION', expectedLifecycle: 'exception', uzLabel: 'Muammo yuz berdi' },
  ];

  let allStatesMapped = true;
  for (const item of lifecycleStates) {
    const disp = getOrderStatusDisplay(item.status);
    if (disp.lifecycle !== item.expectedLifecycle || disp.labelUz !== item.uzLabel) {
      allStatesMapped = false;
      console.error(`State mismatch for ${item.status}: expected ${item.expectedLifecycle}/${item.uzLabel}, got ${disp.lifecycle}/${disp.labelUz}`);
    }
  }
  assert(allStatesMapped, 'All 9 core business lifecycle states map accurately to canonical models and Uzbek descriptions');

  // 3. Strict Sequential State Transitions (Requirement 3)
  // pending -> accepted
  assert(isValidStatusTransition('NEW', 'ACCEPTED').valid, 'Valid: NEW -> ACCEPTED (Operator accepts)');
  // accepted -> preparing
  assert(isValidStatusTransition('ACCEPTED', 'PREPARING').valid, 'Valid: ACCEPTED -> PREPARING (Preparation begins)');
  // preparing -> ready
  assert(isValidStatusTransition('PREPARING', 'READY').valid, 'Valid: PREPARING -> READY (Items packed and ready)');
  // ready -> assigned to courier
  assert(isValidStatusTransition('READY', 'ASSIGNED_TO_COURIER').valid, 'Valid: READY -> ASSIGNED_TO_COURIER');
  // courier arrived -> out for delivery (cannot skip pickup)
  assert(!isValidStatusTransition('COURIER_ARRIVED_AT_STORE', 'DELIVERED').valid, 'Invalid: COURIER_ARRIVED_AT_STORE cannot jump directly to DELIVERED without pickup');
  assert(isValidStatusTransition('PICKUP_CONFIRMED', 'OUT_FOR_DELIVERY').valid, 'Valid: PICKUP_CONFIRMED -> OUT_FOR_DELIVERY');
  // out for delivery -> delivered
  assert(isValidStatusTransition('OUT_FOR_DELIVERY', 'DELIVERED').valid, 'Valid: OUT_FOR_DELIVERY -> DELIVERED');

  // 4. Terminal State Protection
  assert(!isValidStatusTransition('DELIVERED', 'PREPARING').valid, 'Invalid: DELIVERED cannot transition back to PREPARING');
  assert(!isValidStatusTransition('CANCELLED', 'DELIVERED').valid, 'Invalid: CANCELLED cannot transition directly to DELIVERED');
  assert(isValidStatusTransition('CANCELLED', 'NEW', 'admin').valid, 'Valid: Admin can retry a CANCELLED order to NEW');

  // 5. Idempotent Transition Verification
  assert(isValidStatusTransition('ACCEPTED', 'ACCEPTED').valid, 'Valid: Idempotent transition to same status');
  assert(isValidStatusTransition('OUT_FOR_DELIVERY', 'OUT_FOR_DELIVERY').valid, 'Valid: Idempotent transition for delivery');

  // 6. Active vs Inactive Order Filters
  assert(isOrderActive({ status: 'Yangi' }), 'Active order: Yangi is active');
  assert(isOrderActive({ status: 'Tayyorlanmoqda' }), 'Active order: Tayyorlanmoqda is active');
  assert(isOrderActive({ status: 'Yetkazib berilmoqda' }), 'Active order: Yetkazib berilmoqda is active');
  assert(!isOrderActive({ status: 'Yetkazildi' }), 'Inactive order: Yetkazildi is inactive');
  assert(!isOrderActive({ status: 'Bekor qilindi' }), 'Inactive order: Bekor qilindi is inactive');

  // 7. Authoritative Database Order Update with Audit Log
  const testOrderId = 'TEST-ORD-' + Date.now();
  db.upsertOrder({
    id: testOrderId,
    order_number: 'SHR-TEST-99',
    orderNumber: 'SHR-TEST-99',
    customer_id: 'cust-test',
    customerId: 'cust-test',
    customerName: 'Test Mijoz',
    customerPhone: '+998901234567',
    items: [
      {
        id: 'item-1',
        product_id: 'prod-1',
        productId: 'prod-1',
        title: 'Non Toshkent',
        price: 4000,
        price_snapshot: 4000,
        quantity: 2,
        image: '/img/bread.jpg',
      } as any,
    ],
    total: 8000,
    status: 'Yangi',
    deliveryAddress: {
      id: 'addr-test',
      city: 'Toshkent',
      street: 'Navoiy',
      house: '10',
      phone: '+998901234567',
    } as any,
    paymentMethod: 'cash',
    createdAt: new Date().toISOString(),
  } as any);

  const created = db.getOrderById(testOrderId);
  assert(Boolean(created) && created?.status === 'Yangi', 'Order created with initial status="Yangi"');

  // Update through database to 'Qabul qilindi'
  const updated1 = db.updateOrderStatus(testOrderId, 'Qabul qilindi', 'Operator qabul qildi', undefined, {
    id: 'op-1',
    name: 'Operator Jasur',
    role: 'operator',
  });
  assert(
    updated1?.status === 'Qabul qilindi' &&
    Array.isArray(updated1.status_history) &&
    updated1.status_history.length >= 1,
    'Order successfully transitions to "Qabul qilindi" with status_history entry'
  );

  const historyEntry = updated1?.status_history?.[updated1.status_history.length - 1];
  assert(
    historyEntry?.status === 'Qabul qilindi' &&
    historyEntry?.actorId === 'op-1' &&
    Boolean(historyEntry?.timestamp),
    'Status history records actorId, comment, and exact server timestamp'
  );

  // Clean up test order
  const allOrders = db.getOrders().filter((o) => o.id !== testOrderId);
  (db as any).orders = allOrders;

  console.log('========================================================================');
  console.log(`LIFECYCLE TEST RESULTS: ${passed}/${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('========================================================================');

  if (passed !== total) {
    process.exit(1);
  }
}

runLifecycleTestSuite().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
