import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Webhook,
} from 'lucide-react';
import type {
  Branch,
  CashRegister,
  ConnectorExecutionLogRecord,
  ConnectorManifest,
  FiscalReconciliationRecord,
  FiscalTransactionRecord,
  IntegrationAuditLogRecord,
  IntegrationHealthLogRecord,
  IntegrationReceiptPrintLog,
  IntegrationWebhookRecord,
  PaymentReconciliationRecord,
  UniversalPaymentTransactionRecord,
  WebhookEventQueueRecord,
} from '../../../types';
import {
  fiscalStatusTone,
  formatMoneyUzs,
  icApi,
  paymentStatusTone,
} from './IntegrationShared';

interface TransactionsProps {
  branches: Branch[];
  registers: CashRegister[];
  connectors: ConnectorManifest[];
  transactions: UniversalPaymentTransactionRecord[];
  fiscalTransactions: FiscalTransactionRecord[];
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const TransactionMonitorView: React.FC<TransactionsProps> = ({
  branches,
  registers,
  connectors,
  transactions,
  fiscalTransactions,
  onRefresh,
  showToast,
}) => {
  // All 11 filters required
  const [branchId, setBranchId] = useState('ALL');
  const [registerId, setRegisterId] = useState('');
  const [providerId, setProviderId] = useState('');
  const [connectorId, setConnectorId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [status, setStatus] = useState('');
  const [fiscalStatus, setFiscalStatus] = useState('');
  const [reconStatus, setReconStatus] = useState('');
  const [environment, setEnvironment] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [search, setSearch] = useState('');
  const [timelineTxId, setTimelineTxId] = useState<string | null>(null);
  const [timelineData, setTimelineData] = useState<any>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = transactions.filter((t) => {
    if (branchId !== 'ALL' && t.branch_id !== branchId) return false;
    if (registerId && t.register_id !== registerId) return false;
    if (providerId && t.provider_id !== providerId) return false;
    if (connectorId && t.connector_id !== connectorId) return false;
    if (paymentMethod && t.payment_method.toUpperCase() !== paymentMethod.toUpperCase()) return false;
    if (status && t.status !== status) return false;
    if (fiscalStatus && t.fiscal_status !== fiscalStatus) return false;
    if (reconStatus && t.reconciliation_status !== reconStatus) return false;
    if (environment && t.environment !== environment) return false;
    if (dateFrom && !t.created_at.startsWith(dateFrom) && t.created_at < dateFrom) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const match =
        t.transaction_id.toLowerCase().includes(q) ||
        (t.order_id && t.order_id.toLowerCase().includes(q)) ||
        (t.sale_id && t.sale_id.toLowerCase().includes(q)) ||
        (t.approval_code && t.approval_code.toLowerCase().includes(q)) ||
        (t.provider_transaction_id && t.provider_transaction_id.toLowerCase().includes(q));
      if (!match) return false;
    }
    return true;
  });

  const openTimeline = async (txId: string) => {
    setTimelineTxId(txId);
    const res = await icApi(`/transactions/${txId}/timeline`);
    if (res.ok) setTimelineData(res.data);
  };

  const handleStatusCheck = async (tx: UniversalPaymentTransactionRecord) => {
    setBusyId(tx.transaction_id);
    try {
      const res = await icApi(`/transactions/${tx.transaction_id}/status-check`, {
        method: 'POST',
        body: JSON.stringify({ branch_id: tx.branch_id }),
      });
      showToast(
        res.ok ? `Status yangilandi: ${res.data?.transaction?.status}` : res.data?.error || 'Xato',
        res.ok ? 'success' : 'warning'
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (tx: UniversalPaymentTransactionRecord) => {
    setBusyId(tx.transaction_id);
    try {
      const res = await icApi(`/transactions/${tx.transaction_id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ branch_id: tx.branch_id, reason: 'Admin refund' }),
      });
      showToast(
        res.ok ? 'To‘lov qaytarildi (REFUNDED)' : res.data?.error || 'Refund rad etildi',
        res.ok ? 'success' : 'warning'
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryFiscal = async (tx: UniversalPaymentTransactionRecord) => {
    const ftx = fiscalTransactions.find((f) => f.payment_transaction_id === tx.transaction_id);
    if (!ftx) return;
    setBusyId(tx.transaction_id);
    try {
      const res = await icApi(`/fiscal/${ftx.id}/retry`, {
        method: 'POST',
        body: JSON.stringify({ branch_id: tx.branch_id }),
      });
      showToast(
        res.ok ? 'Fiskal chek muvaffaqiyatli yaratildi (bankdan qayta yechilmadi)' : res.data?.error || 'Xato',
        res.ok ? 'success' : 'warning'
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicateReceipt = async (tx: UniversalPaymentTransactionRecord) => {
    setBusyId(tx.transaction_id);
    try {
      const res = await icApi('/receipts/duplicate', {
        method: 'POST',
        body: JSON.stringify({
          branch_id: tx.branch_id,
          register_id: tx.register_id || 'KASSA-01',
          receipt_type: 'SAHAR_SALE_RECEIPT',
          reference_id: tx.sale_id || tx.transaction_id,
        }),
      });
      showToast(
        res.ok ? 'Dublikat chek chop etishga yuborildi (fiskal takrorlanmadi)' : res.data?.error || 'Printer xatosi',
        res.ok ? 'success' : 'warning'
      );
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Transaction Monitor (Barcha To‘lovlar va Fiskal Holat)</h2>
            <p className="text-xs text-slate-500">11 xil filtr, status tekshirish, qayta fiskallashtirish va capability asosida refund</p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">Jami: {filtered.length} ta</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          <div className="col-span-2 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Tx ID / Order / Sale / RRN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white"
            />
          </div>
          <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="ALL">Barcha filiallar</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name || b.id}</option>)}
          </select>
          <select value={registerId} onChange={(e) => setRegisterId(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Barcha kassalar</option>
            {registers.map((r) => <option key={r.id} value={r.id}>{r.id}</option>)}
          </select>
          <select value={providerId} onChange={(e) => setProviderId(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Provayder (barchasi)</option>
            <option value="click">Click</option>
            <option value="payme">Payme</option>
            <option value="paynet">Paynet</option>
            <option value="uzum">Uzum Bank</option>
            <option value="simulated_ecr">Simulated ECR</option>
            <option value="sqb_uzcard">SQB Uzcard</option>
            <option value="sqb_humo">SQB Humo</option>
          </select>
          <select value={connectorId} onChange={(e) => setConnectorId(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Connector (barchasi)</option>
            {connectors.map((c) => <option key={c.connector_id} value={c.connector_id}>{c.connector_id}</option>)}
          </select>
          <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Usul (barchasi)</option>
            <option value="UZCARD">UZCARD</option>
            <option value="HUMO">HUMO</option>
            <option value="CLICK">CLICK</option>
            <option value="PAYME">PAYME</option>
            <option value="PAYNET">PAYNET</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">To‘lov holati</option>
            <option value="PAID">PAID</option>
            <option value="PENDING">PENDING</option>
            <option value="TIMEOUT_UNKNOWN">TIMEOUT_UNKNOWN</option>
            <option value="DECLINED">DECLINED</option>
            <option value="REFUNDED">REFUNDED</option>
          </select>
          <select value={fiscalStatus} onChange={(e) => setFiscalStatus(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Fiskal holati</option>
            <option value="FISCAL_COMPLETED">FISCAL_COMPLETED</option>
            <option value="FISCAL_PENDING">FISCAL_PENDING</option>
            <option value="FISCAL_RETRY_REQUIRED">FISCAL_RETRY_REQUIRED</option>
          </select>
          <select value={reconStatus} onChange={(e) => setReconStatus(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Solishtiruv holati</option>
            <option value="MATCHED">MATCHED</option>
            <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
            <option value="FISCAL_MISMATCH">FISCAL_MISMATCH</option>
          </select>
          <select value={environment} onChange={(e) => setEnvironment(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white">
            <option value="">Muhit (barchasi)</option>
            <option value="SANDBOX">SANDBOX</option>
            <option value="PRODUCTION">PRODUCTION</option>
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs text-slate-900 bg-white"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-2.5 px-3">Transaction / Vaqt</th>
                <th className="py-2.5 px-3">Filial / Kassa</th>
                <th className="py-2.5 px-3">Provayder / Usul</th>
                <th className="py-2.5 px-3 text-right">Summa</th>
                <th className="py-2.5 px-3">To‘lov holati</th>
                <th className="py-2.5 px-3">Fiskal holati</th>
                <th className="py-2.5 px-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Filtr bo‘yicha tranzaksiyalar topilmadi
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const m = connectors.find((c) => c.connector_id === tx.connector_id);
                  const supportsRefund = Boolean(m?.capabilities.supports_refund);
                  return (
                    <tr key={tx.transaction_id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => openTimeline(tx.transaction_id)}
                          className="font-mono font-bold text-slate-900 hover:underline cursor-pointer"
                        >
                          {tx.transaction_id}
                        </button>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {tx.created_at.slice(0, 19).replace('T', ' ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-800">{tx.branch_id}</div>
                        <div className="text-[11px] text-slate-500">{tx.register_id || '-'}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{tx.provider_id} · {tx.payment_method}</div>
                        <div className="text-[11px] text-slate-500">{tx.environment} {tx.is_simulated ? '(Simulated)' : ''}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatMoneyUzs(tx.amount)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${paymentStatusTone(tx.status)}`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${fiscalStatusTone(tx.fiscal_status)}`}>
                          {tx.fiscal_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                        {(tx.status === 'TIMEOUT_UNKNOWN' || tx.status === 'PENDING') && (
                          <button
                            type="button"
                            disabled={busyId === tx.transaction_id}
                            onClick={() => handleStatusCheck(tx)}
                            className="px-2 py-1 rounded border border-amber-300 bg-amber-50 text-[11px] font-semibold text-amber-800 cursor-pointer"
                          >
                            Status Check
                          </button>
                        )}
                        {(tx.fiscal_status === 'FISCAL_RETRY_REQUIRED' || tx.fiscal_status === 'FISCAL_FAILED') && (
                          <button
                            type="button"
                            disabled={busyId === tx.transaction_id}
                            onClick={() => handleRetryFiscal(tx)}
                            className="px-2 py-1 rounded border border-blue-300 bg-blue-50 text-[11px] font-semibold text-blue-800 cursor-pointer"
                          >
                            Retry Fiscal
                          </button>
                        )}
                        {tx.status === 'PAID' && supportsRefund && (
                          <button
                            type="button"
                            disabled={busyId === tx.transaction_id}
                            onClick={() => handleRefund(tx)}
                            className="px-2 py-1 rounded border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Refund
                          </button>
                        )}
                        {tx.status === 'PAID' && (
                          <button
                            type="button"
                            disabled={busyId === tx.transaction_id}
                            onClick={() => handleDuplicateReceipt(tx)}
                            title="Dublikat chek chiqarish"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            Chek
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {timelineTxId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-sm font-bold text-slate-900 font-mono">Timeline: {timelineTxId}</h3>
              <button type="button" onClick={() => setTimelineTxId(null)} className="text-xs font-semibold text-slate-500 cursor-pointer">
                Yopish
              </button>
            </div>
            {timelineData ? (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <p className="font-bold text-slate-700">To‘lov hodisalari</p>
                  {(timelineData.payment_events || []).map((e: any) => (
                    <div key={e.id} className="bg-slate-50 border border-slate-100 rounded p-2">
                      <span className="font-mono font-semibold text-slate-900">{e.to_status}</span> · {e.message}
                      <div className="text-[10px] text-slate-400">{e.created_at}</div>
                    </div>
                  ))}
                </div>
                {timelineData.fiscal_transaction && (
                  <div className="space-y-1.5">
                    <p className="font-bold text-slate-700">Fiskal ma’lumot</p>
                    <div className="bg-emerald-50 border border-emerald-200 rounded p-2.5 font-mono text-[11px] text-emerald-900">
                      Status: {timelineData.fiscal_transaction.status} · ID: {timelineData.fiscal_transaction.fiscal_id || '-'} · Sign: {timelineData.fiscal_transaction.fiscal_sign || '-'}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Yuklanmoqda...</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface ReconProps {
  mode: 'payment' | 'fiscal';
  selectedBranchId: string;
  paymentRecon: PaymentReconciliationRecord[];
  fiscalRecon: FiscalReconciliationRecord[];
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}

export const ReconciliationView: React.FC<ReconProps> = ({
  mode,
  selectedBranchId,
  paymentRecon,
  fiscalRecon,
  onRefresh,
  showToast,
}) => {
  const [running, setRunning] = useState(false);

  const handleRun = async () => {
    setRunning(true);
    try {
      const endpoint = mode === 'payment' ? '/reconciliation/payment/run' : '/reconciliation/fiscal/run';
      const res = await icApi(endpoint, {
        method: 'POST',
        body: JSON.stringify({ branch_id: selectedBranchId || 'ALL' }),
      });
      if (res.ok) {
        showToast('Solishtiruv muvaffaqiyatli bajarildi', 'success');
        onRefresh();
      } else {
        showToast(res.data?.error || 'Xatolik', 'warning');
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {mode === 'payment' ? 'Payment Reconciliation (To‘lov Solishtiruvi)' : 'Fiscal Reconciliation (Fiskal Solishtiruvi)'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Avtomatik solishtiruv balanslarni o‘zgartirmaydi — faqat tafovutlarni aniqlab hisobotga chiqaradi.
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={handleRun}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${running ? 'animate-spin' : ''}`} />
          {running ? 'Tekshirilmoqda...' : 'Solishtiruvni ishga tushirish'}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {mode === 'payment' ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-3">Tranzaksiya</th>
                  <th className="py-2.5 px-3">Provayder</th>
                  <th className="py-2.5 px-3 text-right">SAHAR summa</th>
                  <th className="py-2.5 px-3 text-right">Bank/Provayder</th>
                  <th className="py-2.5 px-3 text-right">Farq</th>
                  <th className="py-2.5 px-3">Holat</th>
                  <th className="py-2.5 px-3">Izoh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentRecon.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">Hali solishtiruv bajarilmagan</td></tr>
                ) : (
                  paymentRecon.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-mono text-slate-900">{r.transaction_id || '-'}</td>
                      <td className="py-2 px-3">{r.provider_id}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoneyUzs(r.sahar_amount)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoneyUzs(r.provider_amount)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{formatMoneyUzs(r.difference)}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${r.reconciliation_status === 'MATCHED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                          {r.reconciliation_status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-600">{r.notes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-3">To‘lov ID</th>
                  <th className="py-2.5 px-3">Fiskal ID</th>
                  <th className="py-2.5 px-3 text-right">SAHAR summa</th>
                  <th className="py-2.5 px-3 text-right">OFD summa</th>
                  <th className="py-2.5 px-3 text-right">Farq</th>
                  <th className="py-2.5 px-3">Solishtiruv holati</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fiscalRecon.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-slate-400">Hali fiskal solishtiruv bajarilmagan</td></tr>
                ) : (
                  fiscalRecon.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 px-3 font-mono">{r.payment_transaction_id || '-'}</td>
                      <td className="py-2 px-3 font-mono">{r.fiscal_id || '-'}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoneyUzs(r.sahar_total)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatMoneyUzs(r.ofd_total)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">{formatMoneyUzs(r.difference)}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${r.reconciliation_status === 'MATCHED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                          {r.reconciliation_status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export const WebhookManagerView: React.FC<{
  webhooks: IntegrationWebhookRecord[];
  eventsQueue: WebhookEventQueueRecord[];
  onRefresh: () => void;
  showToast: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}> = ({ webhooks, eventsQueue, onRefresh, showToast }) => {
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const handleRetry = async (evt: WebhookEventQueueRecord) => {
    setRetryingId(evt.id);
    try {
      const res = await icApi(`/webhooks/queue/${evt.id}/retry`, {
        method: 'POST',
        body: JSON.stringify({ branch_id: evt.branch_id }),
      });
      showToast(res.ok ? 'Webhook qayta ishlandi' : res.data?.error || 'Navbatda qoldi', res.ok ? 'success' : 'info');
      onRefresh();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <h2 className="text-base font-bold text-slate-900">Webhook Manager (Server-Side Signature & Replay Guard)</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Barcha callbacklar imzo, timestamp replay oynasi va idempotency bo‘yicha tekshiriladi
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {webhooks.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-400 md:col-span-2 text-center">
            Webhook endpointlar to‘lov provayderi qo‘shilganda avtomatik yaratiladi.
          </div>
        ) : (
          webhooks.map((w) => (
            <div key={w.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Webhook className="w-4 h-4 text-slate-600" />
                  <span className="text-sm font-bold text-slate-900">{w.provider_id.toUpperCase()}</span>
                  <span className="text-xs text-slate-500">· {w.branch_id}</span>
                </div>
                <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                  {w.signature_algorithm}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-600 bg-slate-50 p-2 rounded border border-slate-100 break-all">
                POST {w.endpoint_path}
              </p>
              <p className="text-[11px] text-slate-500">
                Xatolar: {w.error_count} · Oxirgi javob: {w.last_response_code || '-'}
              </p>
            </div>
          ))
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 text-xs font-bold text-slate-800">
          Webhook Hodisalar Jurnali & Retry Navbati ({eventsQueue.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-3">Event ID</th>
                <th className="py-2 px-3">Provayder / Filial</th>
                <th className="py-2 px-3">Imzo / Replay</th>
                <th className="py-2 px-3">Holat</th>
                <th className="py-2 px-3">Urinish</th>
                <th className="py-2 px-3 text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {eventsQueue.length === 0 ? (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">Hali webhook hodisalari qabul qilinmagan</td></tr>
              ) : (
                eventsQueue.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 px-3 font-mono">{e.event_id}</td>
                    <td className="py-2 px-3">{e.provider_id} · {e.branch_id}</td>
                    <td className="py-2 px-3">
                      {e.signature_verified ? 'Imzo OK' : 'Imzo XATO'} · {e.timestamp_verified ? 'Vaqt OK' : 'Replay'}
                    </td>
                    <td className="py-2 px-3">
                      <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${e.status === 'PROCESSED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                        {e.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono">{e.attempts}</td>
                    <td className="py-2 px-3 text-right">
                      {e.status === 'RETRY_QUEUED' && (
                        <button
                          type="button"
                          disabled={retryingId === e.id}
                          onClick={() => handleRetry(e)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const IntegrationLogsView: React.FC<{
  auditLogs: IntegrationAuditLogRecord[];
  executionLogs: ConnectorExecutionLogRecord[];
  healthLogs: IntegrationHealthLogRecord[];
  printLogs: IntegrationReceiptPrintLog[];
}> = ({ auditLogs, executionLogs, healthLogs, printLogs }) => {
  const [tab, setTab] = useState<'audit' | 'exec' | 'print' | 'health'>('audit');

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Integration Logs (Audit, Connector Execution, Chek & Health)</h2>
          <p className="text-xs text-slate-500 mt-0.5">Barcha loglar maxfiy kalitlar va karta ma’lumotlaridan tozalangan (sanitized)</p>
        </div>
        <div className="flex items-center gap-1.5">
          {([
            ['audit', `Audit (${auditLogs.length})`],
            ['exec', `Connector (${executionLogs.length})`],
            ['print', `Chek Print (${printLogs.length})`],
            ['health', `Health (${healthLogs.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                tab === key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[540px]">
          {tab === 'audit' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 px-3">Vaqt</th>
                  <th className="py-2 px-3">Foydalanuvchi</th>
                  <th className="py-2 px-3">Amal</th>
                  <th className="py-2 px-3">Filial</th>
                  <th className="py-2 px-3">Tavsif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{l.created_at.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 px-3 font-medium">{l.actor_name} ({l.actor_role})</td>
                    <td className="py-2 px-3 font-mono text-[11px]">{l.action}</td>
                    <td className="py-2 px-3">{l.branch_id}</td>
                    <td className="py-2 px-3 text-slate-700">{l.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'exec' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 px-3">Vaqt</th>
                  <th className="py-2 px-3">Connector</th>
                  <th className="py-2 px-3">Operatsiya</th>
                  <th className="py-2 px-3">Natija</th>
                  <th className="py-2 px-3">Vaqt (ms)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {executionLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{l.executed_at.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 px-3 font-mono">{l.connector_id}</td>
                    <td className="py-2 px-3 font-mono">{l.operation}</td>
                    <td className="py-2 px-3">
                      {l.success ? (
                        <span className="text-emerald-700 font-semibold"><CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />OK</span>
                      ) : (
                        <span className="text-rose-700 font-semibold">{l.error_code || 'FAIL'}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono">{l.duration_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'print' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 px-3">Vaqt</th>
                  <th className="py-2 px-3">Chek turi</th>
                  <th className="py-2 px-3">Printer / Kassa</th>
                  <th className="py-2 px-3">Reference</th>
                  <th className="py-2 px-3">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {printLogs.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{p.created_at.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 px-3 font-mono">{p.receipt_type} {p.is_duplicate ? `(Dublikat #${p.duplicate_count})` : ''}</td>
                    <td className="py-2 px-3">{p.printer_name} · {p.register_id}</td>
                    <td className="py-2 px-3 font-mono">{p.reference_id}</td>
                    <td className="py-2 px-3 font-semibold">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === 'health' && (
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th className="py-2 px-3">Vaqt</th>
                  <th className="py-2 px-3">Connector</th>
                  <th className="py-2 px-3">Holat</th>
                  <th className="py-2 px-3">Kechikish</th>
                  <th className="py-2 px-3">Xabar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {healthLogs.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{h.checked_at.slice(0, 19).replace('T', ' ')}</td>
                    <td className="py-2 px-3 font-mono">{h.connector_id}</td>
                    <td className="py-2 px-3 font-semibold"><Activity className="w-3 h-3 inline mr-1" />{h.status}</td>
                    <td className="py-2 px-3 font-mono">{h.response_time_ms} ms</td>
                    <td className="py-2 px-3 text-slate-600">{h.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
