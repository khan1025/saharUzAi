/**
 * SAHAR.UZ Automated Payment System Test Suite
 * Tests Click, Payme, Xazna, Paynet integration,
 * signature checks, amount verification, and idempotency.
 */

import crypto from 'crypto';
import { db } from '../src/services/database';
import { paymentGateway } from '../src/services/payment/PaymentGatewayService';
import { ClickPaymentProvider } from '../src/services/payment/ClickPaymentProvider';
import { PaymePaymentProvider } from '../src/services/payment/PaymePaymentProvider';
import { XaznaPaymentProvider } from '../src/services/payment/XaznaPaymentProvider';
import { PaynetPaymentProvider } from '../src/services/payment/PaynetPaymentProvider';

async function runPaymentTests() {
  console.log('🚀 [START] SAHAR.UZ Payment System Automated Tests...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName}`);
      failed++;
    }
  }

  // Set test environment
  process.env.PAYMENT_ENV = 'test';
  for (const name of ['PAYMENT','CLICK','PAYME','XAZNA','PAYNET']) process.env[name+'_ENABLED'] = 'true';
  process.env.CLICK_SECRET_KEY = 'test_click_secret';
  process.env.CLICK_SERVICE_ID = '12345';
  process.env.CLICK_MERCHANT_ID = '67890';
  process.env.PAYME_KEY = 'test_payme_key';
  process.env.PAYME_MERCHANT_ID = 'payme_merchant_123';
  process.env.XAZNA_PASSWORD = 'xazna_test_password';
  process.env.XAZNA_MERCHANT_ID = 'xazna_merchant_123';
  process.env.PAYNET_SECRET = 'paynet_test_secret';
  process.env.PAYNET_MERCHANT_ID = 'paynet_merchant_123';

  // Seed a test order
  const firstProd = db.getProducts()[0];
  const seeded = db.insertOrder(
    {
      customer_id: 'cust-test-user',
      subtotal: firstProd ? firstProd.price : 40000,
      total: (firstProd ? firstProd.price : 40000) + 5000,
      delivery_fee: 5000,
      status: 'NEW',
    } as any,
    firstProd ? [{ productId: firstProd.id, quantity: 1 }] : []
  );
  const testOrderId = seeded.order.id;
  const expectedAmount = seeded.order.total;

  console.log('--- TEST GROUP 1: PAYMENT CREATION & URL GENERATION ---');
  // 1. Click Payment Creation
  const clickRes = await paymentGateway.createPaymentSession({
    orderId: testOrderId,
    provider: 'CLICK',
  });
  assert(clickRes.success === true, 'Click payment session created');
  assert(Boolean(clickRes.redirectUrl?.includes('my.click.uz')), 'Click payment contains official Click URL');
  assert(clickRes.amount === expectedAmount, `Server-side verified amount equals DB order total (${expectedAmount} UZS)`);

  // 2. Payme Payment Creation
  const paymeRes = await paymentGateway.createPaymentSession({
    orderId: testOrderId,
    provider: 'PAYME',
  });
  assert(paymeRes.success === true, 'Payme payment session created');
  assert(Boolean(paymeRes.redirectUrl?.includes('checkout.paycom.uz')), 'Payme payment contains official Payme URL');

  // 3. Xazna Payment Creation
  const xaznaRes = await paymentGateway.createPaymentSession({
    orderId: testOrderId,
    provider: 'XAZNA',
  });
  assert(xaznaRes.success === true, 'Xazna payment session created');
  assert(Boolean(xaznaRes.redirectUrl?.includes('checkout.xazna.uz')), 'Xazna payment contains official Xazna URL');

  // 4. Paynet Payment Creation
  const paynetRes = await paymentGateway.createPaymentSession({
    orderId: testOrderId,
    provider: 'PAYNET',
  });
  assert(paynetRes.success === true, 'Paynet payment session created');
  assert(Boolean(paynetRes.redirectUrl?.includes('paynet.uz')), 'Paynet payment contains official Paynet URL');

  console.log('\n--- TEST GROUP 2: SIGNATURE VERIFICATION ---');
  // 5. Click Signature Check (Invalid)
  const clickProvider = new ClickPaymentProvider();
  const badClickCallback = await clickProvider.handleCallback({
    click_trans_id: 111,
    service_id: 12345,
    merchant_trans_id: testOrderId,
    amount: expectedAmount,
    action: 0,
    sign_time: '2026-09-25 00:00:00',
    sign_string: 'INVALID_SIGNATURE',
  });
  assert(badClickCallback.success === false, 'Click invalid signature rejected');

  // 6. Click Signature Check (Valid Prepare)
  const signTime = '2026-09-25 00:00:00';
  const validSign = crypto
    .createHash('md5')
    .update(`11112345test_click_secret${testOrderId}${expectedAmount}0${signTime}`)
    .digest('hex');

  const goodClickPrepare = await clickProvider.handleCallback({
    click_trans_id: 111,
    service_id: 12345,
    merchant_trans_id: testOrderId,
    amount: expectedAmount,
    action: 0,
    sign_time: signTime,
    sign_string: validSign,
  });
  assert(goodClickPrepare.success === true && goodClickPrepare.status === 'PENDING', 'Click valid prepare callback succeeded');

  // 7. Click Complete (Valid action=1)
  const completeSign = crypto
    .createHash('md5')
    .update(`11112345test_click_secret${testOrderId}1${expectedAmount}1${signTime}`)
    .digest('hex');

  const clickCompleteRes = await paymentGateway.handleProviderCallback('CLICK', {
    click_trans_id: 111,
    service_id: 12345,
    merchant_trans_id: testOrderId,
    merchant_prepare_id: 1,
    amount: expectedAmount,
    action: 1,
    sign_time: signTime,
    sign_string: completeSign,
  });
  assert(clickCompleteRes.status === 'PAID', 'Click complete transitions payment to PAID');

  // Verify order payment status in DB
  const updatedOrder = db.getOrderById(testOrderId);
  assert(updatedOrder?.payment_status === 'PAID', 'Order payment_status updated to PAID in DB');

  console.log('\n--- TEST GROUP 3: IDEMPOTENCY & DUPLICATE PROTECTION ---');
  // 8. Duplicate Callback
  const duplicateClickRes = await paymentGateway.handleProviderCallback('CLICK', {
    click_trans_id: 111,
    service_id: 12345,
    merchant_trans_id: testOrderId,
    merchant_prepare_id: 1,
    amount: expectedAmount,
    action: 1,
    sign_time: signTime,
    sign_string: completeSign,
  });
  assert(duplicateClickRes.isDuplicate === true, 'Duplicate callback detected and marked as duplicate');

  console.log('\n--- TEST GROUP 4: DOUBLE PAYMENT ATTEMPT PROTECTION ---');
  // 9. Blocked when order is already PAID
  const blockedPayment = await paymentGateway.createPaymentSession({
    orderId: testOrderId,
    provider: 'CLICK',
  });
  assert(blockedPayment.status === 'PAID' && blockedPayment.success === false, 'Cannot create new payment for already PAID order');
  const courierId = 'test-courier';
  db.saveCourier({id:courierId,fullName:'Sinov',status:'ONLINE',branch_id:db.getDefaultBranchId()} as any);
  const actor = {id:'test-operator',name:'Sinov',role:'admin'};
  assert(db.assignCourierToOrder(testOrderId,courierId,actor).success, 'Paid order assigned');
  assert(!db.courierMarkDelivered(testOrderId,courierId).success,'Cannot deliver before departure');
  assert(db.courierAcceptOrder(testOrderId,courierId).success,'Courier accepts');
  assert(!db.courierStartDelivery(testOrderId,courierId).success,'Cannot depart before pickup');
  assert(db.courierArriveStore(testOrderId,courierId).success,'Courier arrives at store');
  assert(db.courierPickUpOrder(testOrderId,courierId).success,'Courier picks up');
  assert(db.courierStartDelivery(testOrderId,courierId).success,'Courier departs');
  assert(!db.courierMarkDelivered(testOrderId,'other').success,'Other courier blocked');
  assert(db.courierArriveCustomer(testOrderId,courierId).success,'Courier arrives at address');
  assert(db.courierMarkDelivered(testOrderId,courierId).success,'Courier delivers');
  assert(!db.courierMarkDelivered(testOrderId,courierId).success,'Repeat delivery blocked');
  assert(db.getOrderById(testOrderId)?.payment_status === 'PAID' &&
    db.getCourierById(courierId)?.statistics?.today?.delivered===1,'Payment retained, delivery counted once');

  console.log('\n--- TEST GROUP 5: WRONG AMOUNT REJECTION ---');
  const seeded2 = db.insertOrder(
    {
      customer_id: 'cust-test-user-2',
      subtotal: 50000,
      total: 50000,
      delivery_fee: 0,
      status: 'NEW',
    } as any,
    firstProd ? [{ productId: firstProd.id, quantity: 1 }] : []
  );
  const testOrderId2 = seeded2.order.id;

  const wrongAmountRes = await paymentGateway.handleProviderCallback('CLICK', {
    click_trans_id: 222,
    service_id: 12345,
    merchant_trans_id: testOrderId2,
    amount: 30000, // Mismatched amount
    action: 0,
    sign_time: signTime,
    sign_string: crypto
      .createHash('md5')
      .update(`22212345test_click_secret${testOrderId2}300000${signTime}`)
      .digest('hex'),
  });
  assert(wrongAmountRes.success === false, 'Payment with mismatched amount rejected');

  console.log(`\n========================================`);
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runPaymentTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
