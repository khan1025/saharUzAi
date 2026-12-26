/**
 * SAHAR.UZ — Verification test for iOS Bluetooth Printer Bridge & PrinterService Abstraction
 */

import { printingService } from '../src/services/printingService';
import { buildBluetoothTestPrintEscPos, buildTestPrintEscPos } from '../src/services/escposEngine';
import { db } from '../src/services/database';

async function runTest() {
  console.log('===============================================================');
  console.log('🧪 SAHAR.UZ NATIVE IOS BLUETOOTH & PRINTER SERVICE VERIFICATION');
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

  // 1. Check all required methods on PrinterService
  console.log('--- 1. Required PrinterService Methods ---');
  assert(typeof printingService.getPrinterStatus === 'function', '1.1 getPrinterStatus() exists');
  assert(typeof printingService.scanPrinters === 'function', '1.2 scanPrinters() exists');
  assert(typeof printingService.connectPrinter === 'function', '1.3 connectPrinter() exists');
  assert(typeof printingService.disconnectPrinter === 'function', '1.4 disconnectPrinter() exists');
  assert(typeof printingService.getConnectedPrinter === 'function', '1.5 getConnectedPrinter() exists');
  assert(typeof printingService.printReceipt === 'function', '1.6 printReceipt() exists');
  assert(typeof printingService.printLabel === 'function', '1.7 printLabel() exists');
  assert(typeof printingService.testPrint === 'function', '1.8 testPrint() exists');
  assert(typeof printingService.getPrinterCapabilities === 'function', '1.9 getPrinterCapabilities() exists');
  assert(typeof printingService.reconnectPrinter === 'function', '1.10 reconnectPrinter() exists');

  // 2. Capabilities for XP-365B
  console.log('\n--- 2. XP-365B Printer Capabilities Check ---');
  const caps = printingService.getPrinterCapabilities();
  assert(caps.model.includes('XP-365B'), '2.1 Model is XP-365B', caps.model);
  assert(caps.escpos === true, '2.2 ESC/POS supported');
  assert(caps.tspl === true, '2.3 TSPL label mode supported');
  assert(caps.labelMode === true, '2.4 Label mode flag true');
  assert(caps.paperWidths.includes('70x40mm'), '2.5 70x40mm paper format supported');

  // 3. Bluetooth Test Print ESC/POS Buffer (Section 8)
  console.log('\n--- 3. Bluetooth Test Print ESC/POS Buffer (Section 8) ---');
  const btBytes = buildBluetoothTestPrintEscPos('XP-365B', '80mm');
  assert(btBytes instanceof Uint8Array, '3.1 Returns Uint8Array');
  assert(btBytes.length > 30, '3.2 Buffer has content');

  const btStr = Array.from(btBytes).map((c) => String.fromCharCode(c)).join('');
  assert(btStr.includes('SAHAR.UZ'), '3.3 Contains SAHAR.UZ');
  assert(btStr.includes('PRINTER TEST'), '3.4 Contains PRINTER TEST');
  assert(btStr.includes('XP-365B'), '3.5 Contains XP-365B');
  assert(btStr.includes('CONNECTED'), '3.6 Contains CONNECTED');
  assert(btStr.includes('TEST OK'), '3.7 Contains TEST OK');

  // 4. Logging system (Section 16)
  console.log('\n--- 4. Logging System (Section 16) ---');
  printingService.clearLogs();
  assert(printingService.getLogs().length === 0, '4.1 Clear logs works');
  printingService.addLog('Bluetooth scan started');
  printingService.addLog('XP-365B found');
  printingService.addLog('Connected');
  const logs = printingService.getLogs();
  assert(logs.length === 3, '4.2 Logs recorded');
  assert(logs[0].includes('Connected'), '4.3 Most recent log is at top');
  assert(logs[0].startsWith('['), '4.4 Contains timestamp format [HH:mm:ss]');

  // 5. Scan printers in simulated environment
  console.log('\n--- 5. Scan Printers Handling ---');
  const scanRes = await printingService.scanPrinters();
  assert(typeof scanRes.success === 'boolean', '5.1 scanPrinters returns result');
  assert(Array.isArray(scanRes.printers), '5.2 scanPrinters returns array of printers');

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${passed} / ${total} PASSED (${Math.round((passed / total) * 100)}%)`);
  console.log('===============================================================');

  if (passed === total) {
    console.log('🎉 ALL IOS BLUETOOTH & PRINTER SERVICE ACCEPTANCE TESTS PASSED!');
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
