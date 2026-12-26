/**
 * SAHAR.UZ Full Automatic Printing Service
 * Coordinates Online Orders, Offline POS Sales, Print Queue,
 * and Persistent macOS Print Agent communication.
 */

import { db } from '../services/database';
import { AutoPrintJob, AutoPrintJobStatus, PosPaperWidth, PosPrinter } from '../types';
import {
  buildOrderReceiptEscPos,
  buildReceiptEscPos,
  buildTestPrintEscPos,
  buildReceiptTextSummary,
} from '../services/escposEngine';
import { printerBridgeService } from './printerBridgeService';

export class AutoPrintService {
  /**
   * Automatically queues and triggers printing for an Online Order
   * Called immediately upon order creation or confirmation.
   * Completely decoupled from customer's Telegram Mini App lifecycle.
   */
  public async triggerOnlineOrderPrint(
    order: any,
    options?: { force?: boolean; requestedBy?: string }
  ): Promise<{ success: boolean; job?: AutoPrintJob; isDuplicate?: boolean; error?: string }> {
    try {
      const settings = db.getPrintSettings();
      if (!options?.force && settings.autoPrintOnlineOrders === false) {
        console.log(`[AutoPrintService] Online order auto-print disabled in settings for order #${order.id}`);
        return { success: true };
      }

      // Business Rule Validation: do not print cancelled, failed or spam orders
      const statusLower = String(order.status || '').toLowerCase();
      if (
        statusLower.includes('bekor') ||
        statusLower.includes('cancel') ||
        statusLower.includes('spam') ||
        statusLower.includes('rad')
      ) {
        console.log(`[AutoPrintService] Skipping print for invalid/cancelled order #${order.id} (status: ${order.status})`);
        return { success: false, error: 'Bekor qilingan yoki rad etilgan buyurtmalar chop etilmaydi' };
      }

      // Stable idempotency key: strictly 1 print job per order ID
      const idempotencyKey = `auto-order-${order.id}`;
      const existing = db.getAutoPrintJobByIdempotencyKey(idempotencyKey);
      if (existing) {
        // If already completed or currently processing, do not duplicate
        if (existing.status === 'completed' || existing.status === 'processing' || existing.status === 'submitted') {
          console.log(`[AutoPrintService] Idempotency prevent duplicate print for order #${order.id} (job ${existing.job_id})`);
          return { success: true, job: existing, isDuplicate: true };
        }
      }

      const printers = db.getPrinters();
      const targetPrinter =
        db.getPrinterById(settings.defaultReceiptPrinterId || '') ||
        db.getDefaultPrinter('receipt') ||
        printers[0];

      const paperWidth: PosPaperWidth = (targetPrinter?.paperWidth || settings.defaultPaperWidth || '58mm') as PosPaperWidth;

      // 1. Build authoritative binary ESC/POS buffer
      const rawBytes = buildOrderReceiptEscPos(order, paperWidth);
      const rawBase64 = Buffer.from(rawBytes).toString('base64');
      const textSummary = buildReceiptTextSummary('order', order);

      // 2. Enqueue in persistent AutoPrintJobs store
      const enqueueRes = db.enqueueAutoPrintJob({
        order_id: String(order.id),
        branch_id: order.branch_id || order.origin_branch_id || 'chirchiq-main-hub',
        document_type: 'online_order',
        printer_id: targetPrinter?.id || 'printer-xprinter-xp365b',
        printer_name: targetPrinter?.name || 'Xprinter XP-365B',
        status: 'pending',
        attempts: 0,
        max_attempts: 5,
        idempotency_key: idempotencyKey,
        paper_width: paperWidth,
        receipt_data: {
          orderId: order.id,
          orderNumber: order.order_number || order.orderNumber,
          customerName: order.customerName || order.customer?.name,
          customerPhone: order.customerPhone || order.customer?.phone || order.phone,
          destinationAddress: order.destination_address || order.delivery_address_snapshot?.full_address,
          total: order.total,
          subtotal: order.subtotal,
          deliveryFee: order.delivery_fee,
          paymentMethod: order.payment_method || order.paymentMethod,
          itemCount: Array.isArray(order.items) ? order.items.length : 0,
        },
        receipt_text: textSummary,
        raw_escpos_base64: rawBase64,
        physical_verified: false,
      });

      const job = enqueueRes.job;

      // 3. Attempt direct LAN/Bridge dispatch if printer is directly reachable on local network
      this.attemptDirectDispatch(job, targetPrinter, rawBytes).catch((dispErr) => {
        console.warn(`[AutoPrintService] Direct dispatch notice: job queued for macOS Print Agent: ${dispErr.message}`);
      });

      return { success: true, job, isDuplicate: enqueueRes.isDuplicate };
    } catch (err: any) {
      console.error('[AutoPrintService] Order print queuing error:', err);
      return { success: false, error: err.message };
    }
  }

  /**
   * Automatically queues and triggers printing for an Offline POS sale.
   * Completely decoupled from sale commit: printer issues never rollback or affect cashback!
   */
  public async triggerPosSalePrint(
    sale: any,
    options?: { force?: boolean; requestedBy?: string }
  ): Promise<{ success: boolean; job?: AutoPrintJob; isDuplicate?: boolean; error?: string }> {
    try {
      const settings = db.getPrintSettings();
      if (!options?.force && settings.autoPrintPosSales === false) {
        console.log(`[AutoPrintService] POS auto-print disabled in settings for receipt #${sale.receiptNumber}`);
        return { success: true };
      }

      // Stable idempotency key: strictly 1 print job per sale
      const idempotencyKey = `auto-sale-${sale.id || sale.receiptNumber}`;
      const existing = db.getAutoPrintJobByIdempotencyKey(idempotencyKey);
      if (existing) {
        if (existing.status === 'completed' || existing.status === 'processing' || existing.status === 'submitted') {
          return { success: true, job: existing, isDuplicate: true };
        }
      }

      const printers = db.getPrinters();
      const targetPrinter =
        db.getPrinterById(settings.defaultReceiptPrinterId || '') ||
        db.getDefaultPrinter('receipt') ||
        printers[0];

      const paperWidth: PosPaperWidth = (targetPrinter?.paperWidth || settings.defaultPaperWidth || '58mm') as PosPaperWidth;

      const branchObj = sale.branch_id ? db.getBranchById(sale.branch_id) : undefined;
      const rawBytes = buildReceiptEscPos(
        {
          receiptNumber: sale.receiptNumber || 'POS-001',
          createdAt: sale.createdAt || sale.device_created_at || new Date().toISOString(),
          branch: sale.branch_name_snapshot || sale.branch || branchObj?.name || 'SAHAR.UZ',
          branchAddress:
            sale.branch_address_snapshot ||
            (branchObj as any)?.full_address ||
            branchObj?.address ||
            undefined,
          registerId: sale.register_id || undefined,
          cashierName: sale.employee_name_snapshot || sale.cashierName || 'Kassir',
          customerName: sale.customerName || (sale.customer ? sale.customer.name : 'Oddiy xaridor'),
          customerPhone: sale.customerPhone || (sale.customer ? sale.customer.phone : undefined),
          items: (sale.items || []).map((it: any) => ({
            productName: it.productName || it.name,
            quantity: it.quantity,
            price: it.price,
            total: it.total,
          })),
          totalAmount: sale.totalAmount,
          cashbackRedeemed: sale.cashbackRedeemed,
          netPaidAmount: sale.netPaidAmount || sale.totalAmount,
          paymentMethod: sale.paymentMethod || 'CASH',
          cashbackEarned: sale.cashbackEarned,
        },
        paperWidth
      );

      const rawBase64 = Buffer.from(rawBytes).toString('base64');
      const textSummary = buildReceiptTextSummary('sale', sale);

      const enqueueRes = db.enqueueAutoPrintJob({
        sale_id: String(sale.id || sale.receiptNumber),
        branch_id: sale.branch_id || 'chirchiq-main-hub',
        document_type: 'pos_receipt',
        printer_id: targetPrinter?.id || 'printer-xprinter-xp365b',
        printer_name: targetPrinter?.name || 'Xprinter XP-365B',
        status: 'pending',
        attempts: 0,
        max_attempts: 5,
        idempotency_key: idempotencyKey,
        paper_width: paperWidth,
        receipt_data: {
          receiptNumber: sale.receiptNumber,
          saleId: sale.id,
          totalAmount: sale.totalAmount,
          netPaidAmount: sale.netPaidAmount,
          cashierName: sale.cashierName,
          cashbackEarned: sale.cashbackEarned,
          itemCount: Array.isArray(sale.items) ? sale.items.length : 0,
        },
        receipt_text: textSummary,
        raw_escpos_base64: rawBase64,
        physical_verified: false,
      });

      const job = enqueueRes.job;

      // Attempt direct dispatch
      this.attemptDirectDispatch(job, targetPrinter, rawBytes).catch((err) => {
        console.warn(`[AutoPrintService] Direct POS dispatch: waiting for Print Agent: ${err.message}`);
      });

      return { success: true, job, isDuplicate: enqueueRes.isDuplicate };
    } catch (err: any) {
      console.error('[AutoPrintService] POS print queuing error:', err);
      return { success: false, error: err.message };
    }
  }

  /**
   * Generates a test print job for system diagnostics and hardware alignment
   */
  public triggerTestPrint(printerName?: string, paperWidth: PosPaperWidth = '58mm') {
    const defaultPrinter = db.getDefaultPrinter('receipt') || db.getPrinters()[0];
    const name = printerName || defaultPrinter?.name || 'Xprinter XP-365B';
    const rawBytes = buildTestPrintEscPos(name, paperWidth);
    const rawBase64 = Buffer.from(rawBytes).toString('base64');
    const textSummary = buildReceiptTextSummary('test', { printerName: name });

    const enqueueRes = db.enqueueAutoPrintJob({
      branch_id: 'chirchiq-main-hub',
      document_type: 'test',
      printer_id: defaultPrinter?.id || 'printer-xprinter-xp365b',
      printer_name: name,
      status: 'pending',
      attempts: 0,
      max_attempts: 3,
      idempotency_key: `test-${Date.now()}`,
      paper_width: paperWidth,
      receipt_data: { testTime: new Date().toISOString(), printer: name },
      receipt_text: textSummary,
      raw_escpos_base64: rawBase64,
    });

    const job = enqueueRes.job;
    this.attemptDirectDispatch(job, defaultPrinter, rawBytes).catch(() => {});
    return enqueueRes;
  }

  /**
   * Attempts direct send to LAN socket or local cashier bridge
   * If offline or fails, job gracefully remains in 'pending' status for the macOS Print Agent!
   */
  private async attemptDirectDispatch(
    job: AutoPrintJob,
    printer?: PosPrinter,
    rawBytes?: Uint8Array
  ): Promise<boolean> {
    if (!printer) return false;

    try {
      const bytes = rawBytes || (job.raw_escpos_base64 ? Buffer.from(job.raw_escpos_base64, 'base64') : null);
      if (!bytes) return false;

      const result = await printerBridgeService.sendToPrinter(printer, bytes, 3000);
      if (result.success) {
        db.updateAutoPrintJobStatus(job.job_id, 'completed', {
          completed_at: new Date().toISOString(),
          physical_verified: true,
        });
        db.updatePrinterStatus(printer.id, 'online', result.durationMs);
        return true;
      } else {
        // Record clear cause on queue job
        db.updateAutoPrintJobStatus(job.job_id, 'retry_wait', {
          last_error: result.error || 'Printer Bridge mavjud emas',
        });
        return false;
      }
    } catch (err: any) {
      db.updateAutoPrintJobStatus(job.job_id, 'retry_wait', {
        last_error: err.message || 'Chop etishda xatolik yuz berdi',
      });
      return false;
    }

    return false;
  }
}

export const autoPrintService = new AutoPrintService();
