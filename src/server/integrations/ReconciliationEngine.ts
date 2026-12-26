import crypto from 'crypto';
import { db } from '../../services/database';
import type {
  FiscalReconciliationRecord,
  PaymentReconciliationRecord,
  UniversalReconciliationStatus,
} from '../../types';

export interface ExternalProviderStatementItem {
  provider_transaction_id: string;
  sahar_transaction_id?: string;
  provider_id: string;
  amount: number;
  status: 'PAID' | 'REFUNDED' | 'PENDING' | 'DECLINED';
  bank_settlement_reference?: string;
  transaction_date?: string;
}

export interface ExternalOfdStatementItem {
  fiscal_id: string;
  payment_transaction_id?: string;
  ofd_total: number;
}

export class ReconciliationEngine {
  public runPaymentReconciliation(params: {
    branchId: string;
    externalRecords?: ExternalProviderStatementItem[];
    actor: { id: string; name: string; role: string };
  }): {
    records: PaymentReconciliationRecord[];
    summary: Record<UniversalReconciliationStatus, number>;
  } {
    const txs = db.getUniversalPaymentTransactions(params.branchId);
    const fiscalTxs = db.getFiscalTransactions(params.branchId);
    const external = params.externalRecords || [];
    const results: PaymentReconciliationRecord[] = [];
    const seenExternalIds = new Set<string>();
    const idempotencyCounts = new Map<string, number>();

    for (const tx of txs) {
      idempotencyCounts.set(tx.idempotency_key, (idempotencyCounts.get(tx.idempotency_key) || 0) + 1);
    }

    const now = new Date().toISOString();

    for (const tx of txs) {
      const extMatch = external.find(
        (e) =>
          (e.sahar_transaction_id && e.sahar_transaction_id === tx.transaction_id) ||
          (tx.provider_transaction_id && e.provider_transaction_id === tx.provider_transaction_id)
      );
      if (extMatch) seenExternalIds.add(extMatch.provider_transaction_id);

      let reconStatus: UniversalReconciliationStatus = 'MATCHED';
      let notes = 'SAHAR va provayder ma’lumotlari mos.';
      const providerAmt = extMatch ? extMatch.amount : tx.status === 'PAID' ? tx.amount : 0;

      if ((idempotencyCounts.get(tx.idempotency_key) || 0) > 1) {
        reconStatus = 'DUPLICATE_PAYMENT';
        notes = 'Bir xil idempotency kaliti bilan takroriy to‘lov aniqlandi.';
      } else if (tx.status === 'PENDING' || tx.status === 'TIMEOUT_UNKNOWN' || tx.status === 'PROCESSING') {
        reconStatus = 'PENDING_PAYMENT';
        notes = `To‘lov yakunlanmagan (${tx.status}).`;
      } else if (extMatch && extMatch.status === 'REFUNDED' && tx.status !== 'REFUNDED') {
        reconStatus = 'REFUND_MISMATCH';
        notes = 'Bankda qaytarilgan (REFUNDED), SAHAR da esa PAID holatida.';
      } else if (extMatch && Math.abs(extMatch.amount - tx.amount) > 0.01) {
        reconStatus = 'AMOUNT_MISMATCH';
        notes = `Summa tafovuti: SAHAR=${tx.amount}, Bank=${extMatch.amount}`;
      } else if (external.length > 0 && tx.status === 'PAID' && !extMatch) {
        reconStatus = 'IN_SAHAR_NOT_BANK';
        notes = 'SAHAR da PAID, lekin bank hisobotida topilmadi.';
      } else if (tx.status === 'PAID') {
        const linkedFiscal = fiscalTxs.find((f) => f.payment_transaction_id === tx.transaction_id);
        if (
          tx.fiscal_status === 'FISCAL_RETRY_REQUIRED' ||
          tx.fiscal_status === 'FISCAL_FAILED' ||
          (linkedFiscal && linkedFiscal.status !== 'FISCAL_COMPLETED' && tx.fiscal_status !== 'NOT_REQUIRED')
        ) {
          reconStatus = 'FISCAL_MISMATCH';
          notes = 'To‘lov PAID, ammo fiskal chek yakunlanmagan.';
        }
      }

      const rec: PaymentReconciliationRecord = {
        id: `prec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: tx.branch_id,
        transaction_id: tx.transaction_id,
        provider_id: tx.provider_id,
        provider_transaction_id: tx.provider_transaction_id || extMatch?.provider_transaction_id || null,
        bank_settlement_reference: tx.bank_settlement_ref || extMatch?.bank_settlement_reference || null,
        sahar_amount: tx.amount,
        provider_amount: providerAmt,
        difference: Number((tx.amount - providerAmt).toFixed(2)),
        transaction_date: tx.created_at,
        payment_status: tx.status,
        reconciliation_status: reconStatus,
        notes,
        checked_at: now,
      };
      results.push(rec);

      // Update reconciliation_status label on transaction ONLY (read-only accounting rule: never alter amounts/balances)
      if (tx.reconciliation_status !== reconStatus) {
        db.upsertUniversalPaymentTransaction({ ...tx, reconciliation_status: reconStatus });
      }
    }

    // Detect IN_BANK_NOT_SAHAR
    for (const ext of external) {
      if (seenExternalIds.has(ext.provider_transaction_id)) continue;
      results.push({
        id: `prec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: params.branchId === 'ALL' ? 'branch-main' : params.branchId,
        transaction_id: null,
        provider_id: ext.provider_id,
        provider_transaction_id: ext.provider_transaction_id,
        bank_settlement_reference: ext.bank_settlement_reference || null,
        sahar_amount: 0,
        provider_amount: ext.amount,
        difference: Number((-ext.amount).toFixed(2)),
        transaction_date: ext.transaction_date || now,
        payment_status: 'MISSING_IN_SAHAR',
        reconciliation_status: 'IN_BANK_NOT_SAHAR',
        notes: 'Bank hisobotida mavjud, ammo SAHAR tranzaksiyalarida topilmadi.',
        checked_at: now,
      });
    }

    db.replacePaymentReconciliationRecords(params.branchId, results);

    const summary: Record<UniversalReconciliationStatus, number> = {
      PENDING: 0,
      MATCHED: 0,
      IN_BANK_NOT_SAHAR: 0,
      IN_SAHAR_NOT_BANK: 0,
      AMOUNT_MISMATCH: 0,
      DUPLICATE_PAYMENT: 0,
      PENDING_PAYMENT: 0,
      REFUND_MISMATCH: 0,
      FISCAL_MISMATCH: 0,
    };
    for (const r of results) {
      summary[r.reconciliation_status] = (summary[r.reconciliation_status] || 0) + 1;
    }

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: params.branchId,
      actor_id: params.actor.id,
      actor_name: params.actor.name,
      actor_role: params.actor.role,
      action: 'RECONCILIATION_RUN',
      entity_type: 'payment_reconciliation',
      entity_id: `recon_${params.branchId}`,
      summary: `To‘lov solishtiruvi bajarildi (${results.length} ta yozuv, MATCHED: ${summary.MATCHED}).`,
      created_at: now,
    });

    return { records: results, summary };
  }

  public runFiscalReconciliation(params: {
    branchId: string;
    externalOfdRecords?: ExternalOfdStatementItem[];
    actor: { id: string; name: string; role: string };
  }): {
    records: FiscalReconciliationRecord[];
    summary: Record<FiscalReconciliationRecord['reconciliation_status'], number>;
  } {
    const payTxs = db.getUniversalPaymentTransactions(params.branchId).filter((t) => t.status === 'PAID');
    const fiscalTxs = db.getFiscalTransactions(params.branchId);
    const external = params.externalOfdRecords || [];
    const results: FiscalReconciliationRecord[] = [];
    const matchedFiscalIds = new Set<string>();
    const now = new Date().toISOString();

    for (const pay of payTxs) {
      const ftx = fiscalTxs.find((f) => f.payment_transaction_id === pay.transaction_id);
      if (ftx) matchedFiscalIds.add(ftx.id);

      let status: FiscalReconciliationRecord['reconciliation_status'] = 'MATCHED';
      let ofdTotal = ftx?.total_amount ?? 0;
      if (!ftx || ftx.status !== 'FISCAL_COMPLETED') {
        status = 'MISSING_FISCAL_RECEIPT';
        ofdTotal = 0;
      } else {
        const extOfd = external.find(
          (e) => e.fiscal_id === ftx.fiscal_id || e.payment_transaction_id === pay.transaction_id
        );
        if (extOfd) ofdTotal = extOfd.ofd_total;
        if (Math.abs(pay.amount - ofdTotal) > 0.01) {
          status = 'FISCAL_MISMATCH';
        }
      }

      results.push({
        id: `frec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: pay.branch_id,
        fiscal_transaction_id: ftx?.id || null,
        payment_transaction_id: pay.transaction_id,
        fiscal_id: ftx?.fiscal_id || null,
        sahar_total: pay.amount,
        ofd_total: ofdTotal,
        difference: Number((pay.amount - ofdTotal).toFixed(2)),
        reconciliation_status: status,
        checked_at: now,
      });
    }

    for (const ftx of fiscalTxs) {
      if (matchedFiscalIds.has(ftx.id)) continue;
      results.push({
        id: `frec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: ftx.branch_id,
        fiscal_transaction_id: ftx.id,
        payment_transaction_id: ftx.payment_transaction_id || null,
        fiscal_id: ftx.fiscal_id || null,
        sahar_total: 0,
        ofd_total: ftx.total_amount,
        difference: Number((-ftx.total_amount).toFixed(2)),
        reconciliation_status: 'ORPHAN_FISCAL_RECEIPT',
        checked_at: now,
      });
    }

    db.replaceFiscalReconciliationRecords(params.branchId, results);

    const summary: Record<FiscalReconciliationRecord['reconciliation_status'], number> = {
      MATCHED: 0,
      FISCAL_MISMATCH: 0,
      MISSING_FISCAL_RECEIPT: 0,
      ORPHAN_FISCAL_RECEIPT: 0,
    };
    for (const r of results) {
      summary[r.reconciliation_status] = (summary[r.reconciliation_status] || 0) + 1;
    }

    return { records: results, summary };
  }
}

export const reconciliationEngine = new ReconciliationEngine();
