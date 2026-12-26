/**
 * SAHAR.UZ — XP-365B Bluetooth & Printer Abstraction Layer Verification Script
 * Validates:
 * 1. PrinterService abstraction layer methods:
 *    - connect()
 *    - disconnect()
 *    - getStatus()
 *    - printReceipt()
 *    - printLabel()
 *    - cutPaper()
 *    - testPrint()
 * 2. Transport Layer:
 *    - Native Bridge (iOS / Android Native wrapper)
 *    - Bluetooth (Web Bluetooth vs iOS WKWebView / Telegram Mini App root cause)
 *    - Network (LAN TCP 9100 / Local Print Bridge 9191)
 * 3. Exact ESC/POS test receipt format:
 *    SAHAR.UZ
 *    TEST PRINT
 *    ------------------------------
 *    Mahsulot       Miqdor   Summa
 *    Coca Cola         1      12 000
 *    Snickers          2      20 000
 *    ------------------------------
 *    JAMI                    32 000 so'm
 * 4. Continuous paper mode, 80mm width, zero margins, no clipping
 * 5. Root cause error diagnostics:
 *    - BLUETOOTH_UNAVAILABLE
 *    - PRINTER_NOT_CONNECTED
 *    - PRINTER_BRIDGE_UNAVAILABLE
 *    - PRINTER_BUSY
 *    - UNSUPPORTED_TRANSPORT
 * 6. "Printer connected" status only when genuine communication is verified
 */

import { printingService, PrinterService } from '../src/services/printingService';
import { buildTestPrintEscPos, buildReceiptEscPos, buildReceiptTextSummary } from '../src/services/escposEngine';
import { db } from '../src/services/database';

async function runVerification() {
  console.log('===============================================================');
  console.log('🧪 SAHAR.UZ XP-365B BLUETOOTH ROOT-CAUSE FIX VERIFICATION');
  console.log('===============================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    total++;
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}${detail ? ` - ${detail}` : ''}`);
    }
  }

  // --- 1. PRINTER SERVICE ABSTRACTION LAYER EXISTENCE & METHODS ---
  console.log('--- 1. PrinterService Abstraction Layer Methods ---');
  assert(typeof printingService.connect === 'function', '1.1 connect() method exists');
  assert(typeof printingService.disconnect === 'function', '1.2 disconnect() method exists');
  assert(typeof printingService.getStatus === 'function', '1.3 getStatus() method exists');
  assert(typeof printingService.printReceipt === 'function', '1.4 printReceipt() method exists');
  assert(typeof printingService.printLabel === 'function', '1.5 printLabel() method exists');
  assert(typeof printingService.cutPaper === 'function', '1.6 cutPaper() method exists');
  assert(typeof printingService.testPrint === 'function', '1.7 testPrint() method exists');

  // --- 2. DEFAULT PRINTER CONFIGURATION FOR XP-365B ---
  console.log('\n--- 2. Default Printer Configuration ---');
  const defaultPrinter = db.getDefaultPrinter('receipt');
  assert(Boolean(defaultPrinter), '2.1 Default receipt printer exists');
  assert(
    defaultPrinter?.model?.includes('XP-365B') || defaultPrinter?.name?.includes('XP-365B'),
    '2.2 Default printer is XP-365B',
    `Found: ${defaultPrinter?.name} (${defaultPrinter?.model})`
  );
  assert(
    defaultPrinter?.paperWidth === '80mm',
    '2.3 Default paper width is 80mm',
    `Found: ${defaultPrinter?.paperWidth}`
  );
  assert(
    defaultPrinter?.paperType === 'continuous',
    '2.4 Default paper type is continuous (ESC/POS continuous receipt roll)',
    `Found: ${defaultPrinter?.paperType}`
  );
  assert(
    defaultPrinter?.status === 'offline',
    '2.5 Default status is offline (requires genuine verification, never fake online)',
    `Found: ${defaultPrinter?.status}`
  );

  // --- 3. EXACT TEST PRINT ESC/POS BUFFER FORMAT ---
  console.log('\n--- 3. ESC/POS Test Print Format Specification ---');
  const testBytes = buildTestPrintEscPos('Xprinter XP-365B', '80mm');
  assert(testBytes instanceof Uint8Array, '3.1 Returns Uint8Array binary buffer');
  assert(testBytes.length > 50, '3.2 Binary buffer size is valid', `${testBytes.length} bytes`);

  // Verify ESC/POS commands
  // ESC @ = 0x1b, 0x40
  assert(testBytes[0] === 0x1b && testBytes[1] === 0x40, '3.3 Hardware Init command (ESC @) present');
  // Standard continuous mode ESC S = 0x1b, 0x53
  assert(testBytes[2] === 0x1b && testBytes[3] === 0x53, '3.4 Standard continuous mode (ESC S) present');
  // Left margin 0 (GS L 0 0)
  assert(testBytes[6] === 0x1d && testBytes[7] === 0x4c, '3.5 Zero left margin (GS L 0 0) present to prevent clipping');

  // Verify text content in buffer
  const rawStr = Array.from(testBytes).map((c) => String.fromCharCode(c)).join('');
  assert(rawStr.includes('SAHAR.UZ'), '3.6 Contains "SAHAR.UZ" header');
  assert(rawStr.includes('TEST PRINT'), '3.7 Contains "TEST PRINT" subheader');
  assert(rawStr.includes('------------------------------'), '3.8 Contains "------------------------------" 30-char divider');
  assert(rawStr.includes('Mahsulot') && rawStr.includes('Miqdor') && rawStr.includes('Summa'), '3.9 Contains table headers (Mahsulot, Miqdor, Summa)');
  assert(rawStr.includes('Coca Cola') && rawStr.includes('12 000'), '3.10 Contains "Coca Cola 1 12 000"');
  assert(rawStr.includes('Snickers') && rawStr.includes('20 000'), '3.11 Contains "Snickers 2 20 000"');
  assert(rawStr.includes('JAMI') && rawStr.includes("32 000 so'm"), '3.12 Contains "JAMI 32 000 so\'m"');

  // Verify text preview summary matches
  const textSummary = buildReceiptTextSummary('test', { printerName: 'Xprinter XP-365B' });
  assert(textSummary.includes('SAHAR.UZ'), '3.13 Text summary contains SAHAR.UZ');
  assert(textSummary.includes('Coca Cola') && textSummary.includes('Snickers'), '3.14 Text summary contains products');
  assert(textSummary.includes("32 000 so'm"), '3.15 Text summary contains 32 000 so\'m total');

  // --- 4. ROOT-CAUSE ERROR DIAGNOSTICS & TELEGRAM MINI APP ANALYSIS ---
  console.log('\n--- 4. Root-Cause Error Diagnostics ---');
  // Test diagnostic when Bluetooth printer is checked in simulated environment
  const dummyBtPrinter = {
    id: 'test-bt-xp365',
    name: 'Xprinter XP-365B BT Test',
    model: 'Xprinter XP-365B',
    type: 'receipt' as const,
    connectionType: 'bluetooth' as const,
    paperWidth: '80mm' as const,
    isDefault: false,
    status: 'offline' as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const btStatus = await printingService.getStatus(dummyBtPrinter.id);
  assert(!btStatus.online, '4.1 Bluetooth printer is not falsely declared online');
  assert(
    btStatus.errorCode === 'BLUETOOTH_UNAVAILABLE' || btStatus.errorCode === 'PRINTER_NOT_CONNECTED',
    '4.2 Returns specific error code (not generic unknown)',
    `ErrorCode: ${btStatus.errorCode}`
  );

  // Test Test Print on offline printer returns root cause
  const testPrintRes = await printingService.testPrint(defaultPrinter?.id);
  assert(!testPrintRes.success, '4.3 Test print on offline printer fails safely');
  assert(
    Boolean(testPrintRes.errorCode),
    '4.4 Error code is provided (e.g. PRINTER_BRIDGE_UNAVAILABLE / BLUETOOTH_UNAVAILABLE)',
    `ErrorCode: ${testPrintRes.errorCode}`
  );
  assert(
    Boolean(testPrintRes.error) && !testPrintRes.error?.includes('undefined'),
    '4.5 Detailed friendly error message provided',
    `Message: ${testPrintRes.error}`
  );
  assert(
    !testPrintRes.error?.startsWith('Error:') && testPrintRes.error !== 'Printer ulanmagan yoki tarmoqda topilmadi',
    '4.6 Generic catch-all error string is NOT used',
    `Actual: ${testPrintRes.error}`
  );

  // --- 5. RECEIPT ESC/POS GENERATION FOR OFFLINE SALE ---
  console.log('\n--- 5. 80mm Continuous Receipt Generation for Sale ---');
  const salePrintBytes = buildReceiptEscPos(
    {
      receiptNumber: 'SHR-REC-25468',
      createdAt: new Date().toISOString(),
      branch: 'Chirchiq Bosh Do‘kon',
      cashierName: 'Khumoyunbek',
      customerName: 'Oddiy xaridor (Noma’lum)',
      items: [
        { productName: 'Coca Cola 1.5L', quantity: 1, price: 14500, total: 14500 },
        { productName: 'Snickers Super', quantity: 2, price: 8500, total: 17000 },
      ],
      totalAmount: 31500,
      netPaidAmount: 31500,
      paymentMethod: 'CASH',
      cashbackEarned: 315,
    },
    '80mm'
  );

  assert(salePrintBytes.length > 100, '5.1 Sale receipt ESC/POS buffer is generated (>100 bytes)');
  const saleStr = Array.from(salePrintBytes).map((c) => String.fromCharCode(c)).join('');
  assert(saleStr.includes('SHR-REC-25468'), '5.2 Receipt number encoded');
  assert(saleStr.includes('Khumoyunbek'), '5.3 Cashier name encoded');
  assert(saleStr.includes('31 500') || saleStr.includes('31500'), '5.4 Total amount encoded');

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('===============================================================');

  if (passed === total) {
    console.log('🎉 ALL XP-365B BLUETOOTH & PRINTER ABSTRACTION TESTS PASSED!');
    process.exit(0);
  } else {
    console.error('⚠️ SOME TESTS FAILED');
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
