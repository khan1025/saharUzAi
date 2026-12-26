import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  History,
  Search,
  RefreshCw,
  Eye,
  Printer,
  RotateCcw,
  X,
  Store,
  Globe,
} from 'lucide-react';
import { UnifiedSaleView } from '../../types';
import { authService, safeParseJson } from '../../services/authService';
import { posAudio } from './posAudio';
import { SwipeToDelete } from '../common/SwipeToDelete';

interface PosSalesHistoryTabProps {
  branchName: string;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onStartReturn?: (sale: UnifiedSaleView) => void;
}

const getTashkentDate = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
};

export const PosSalesHistoryTab: React.FC<PosSalesHistoryTabProps> = ({
  branchName,
  showToast,
  onStartReturn,
}) => {
  const [sales, setSales] = useState<UnifiedSaleView[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [preset, setPreset] = useState<'today' | 'yesterday' | '7d' | '30d' | 'custom'>('today');
  const [startDate, setStartDate] = useState(getTashkentDate(0));
  const [endDate, setEndDate] = useState(getTashkentDate(0));
  const [channel, setChannel] = useState<'ALL' | 'OFFLINE' | 'ONLINE'>('ALL');
  const [paymentMethod, setPaymentMethod] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [detailSale, setDetailSale] = useState<UnifiedSaleView | null>(null);

  const applyPreset = (p: typeof preset) => {
    setPreset(p);
    if (p === 'today') {
      const t = getTashkentDate(0);
      setStartDate(t);
      setEndDate(t);
    } else if (p === 'yesterday') {
      const y = getTashkentDate(-1);
      setStartDate(y);
      setEndDate(y);
    } else if (p === '7d') {
      setStartDate(getTashkentDate(-6));
      setEndDate(getTashkentDate(0));
    } else if (p === '30d') {
      setStartDate(getTashkentDate(-29));
      setEndDate(getTashkentDate(0));
    }
  };

  const fetchHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (channel !== 'ALL') params.set('channel', channel);
      if (paymentMethod !== 'ALL') params.set('paymentMethod', paymentMethod);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await fetch(`/api/pos/sales-history?${params.toString()}`, {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success) {
        setSales(parsed.data.sales || []);
      }
    } catch {
      showToast?.('Savdolar tarixini yuklashda xatolik', 'warning');
    } finally {
      setIsLoading(false);
    }
  }, [startDate, endDate, channel, paymentMethod, statusFilter, searchQuery, showToast]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const adminRole = authService.getAdminSession().user?.role;
  const canArchiveSales =
    authService.isSuperAdmin() || adminRole === 'admin' || adminRole === 'manager';

  const handleArchiveSale = async (sale: UnifiedSaleView) => {
    const res = await fetch(
      `/api/pos/sales/${encodeURIComponent(sale.id)}?channel=${encodeURIComponent(sale.channel)}`,
      {
        method: 'DELETE',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      throw new Error(data.error || 'Savdo yozuvini arxivlab bo‘lmadi');
    }
    setSales((prev) => prev.filter((item) => !(item.id === sale.id && item.channel === sale.channel)));
    if (detailSale?.id === sale.id) setDetailSale(null);
  };

  const handleRestoreSale = async (sale: UnifiedSaleView) => {
    const res = await fetch(
      `/api/pos/sales/${encodeURIComponent(sale.id)}/restore?channel=${encodeURIComponent(sale.channel)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      }
    );
    if (res.ok) {
      fetchHistory();
    }
  };

  const summary = useMemo(() => {
    const realized = sales.reduce((acc, s) => acc + (s.netRealizedAmount || 0), 0);
    const refunded = sales.reduce((acc, s) => acc + (s.refundedAmount || 0), 0);
    const offlineCount = sales.filter((s) => s.channel === 'OFFLINE').length;
    const onlineCount = sales.filter((s) => s.channel === 'ONLINE').length;
    return { realized, refunded, offlineCount, onlineCount };
  }, [sales]);

  const handleReprint = async (sale: UnifiedSaleView) => {
    posAudio.playScanBeep();
    try {
      const res = await fetch('/api/printing/receipt', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          idempotencyKey: `reprint-${sale.id}-${Date.now()}`,
          receiptData: {
            receiptNumber: sale.documentNumber,
            branch: sale.branch || branchName,
            cashierName: sale.cashierName,
            customerName: sale.customerName,
            customerPhone: sale.customerPhone,
            createdAt: sale.createdAt,
            paymentMethod: sale.paymentMethod,
            subtotal: sale.grossAmount,
            discountAmount: sale.discountAmount,
            cashbackRedeemed: sale.cashbackRedeemed,
            cashbackEarned: sale.cashbackEarned,
            netAmount: sale.netRealizedAmount || sale.grossAmount,
            items: sale.items.map((it) => ({
              name: it.productName,
              quantity: it.quantity,
              price: it.price,
              total: it.total,
            })),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast?.('Chek qayta chop etishga yuborildi', 'success');
        return;
      }
    } catch {}
    window.print();
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 p-4 gap-4 overflow-y-auto">
      {/* Header & Summary */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white">Yagona Savdolar Tarixi (Offline + Online)</h2>
            <p className="text-xs text-slate-400">
              Offline: {summary.offlineCount} ta • Online: {summary.onlineCount} ta • Haqiqiy tushum:{' '}
              <span className="text-emerald-400 font-mono font-bold">{summary.realized.toLocaleString()} so‘m</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 text-xs">
            {[
              { id: 'today', label: 'Bugun' },
              { id: 'yesterday', label: 'Kecha' },
              { id: '7d', label: '7 kun' },
              { id: '30d', label: '30 kun' },
              { id: 'custom', label: 'Oraliq' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as any)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  preset === p.id ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
              />
            </div>
          )}

          <button
            type="button"
            onClick={fetchHistory}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Chek #, buyurtma #, mijoz, tel..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500"
          />
        </div>

        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as any)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <option value="ALL">Kanal: Barchasi</option>
          <option value="OFFLINE">Faqat Offline POS</option>
          <option value="ONLINE">Faqat Online Buyurtmalar</option>
        </select>

        <select
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <option value="ALL">To‘lov turi: Barchasi</option>
          <option value="CASH">Naqd (CASH)</option>
          <option value="CARD">Karta / Terminal</option>
          <option value="CLICK">Click</option>
          <option value="PAYME">Payme</option>
          <option value="SPLIT">Aralash (Split)</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <option value="ALL">Holat: Barchasi</option>
          <option value="PAID">To‘langan (PAID)</option>
          <option value="PENDING">Kutilmoqda (PENDING)</option>
          <option value="PARTIALLY_REFUNDED">Qisman qaytarilgan</option>
          <option value="REFUNDED">Qaytarilgan</option>
          <option value="CANCELLED">Bekor qilingan</option>
        </select>
      </div>

      {/* Unified Sales List (Responsive Swipeable Rows) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex-1 flex flex-col">
        <div className="hidden lg:grid lg:grid-cols-12 bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 py-3 px-3 gap-2">
          <div className="col-span-2">Kanal / Hujjat</div>
          <div className="col-span-2">Sana va Vaqt</div>
          <div className="col-span-2">Mijoz</div>
          <div className="col-span-1">Kassir</div>
          <div className="col-span-1">To‘lov</div>
          <div className="col-span-1">Holat</div>
          <div className="col-span-2 text-right">Summa</div>
          <div className="col-span-1 text-right">Amallar</div>
        </div>
        <div className="divide-y divide-slate-800/70 flex-1 overflow-y-auto">
          {sales.length === 0 ? (
            <div className="py-14 text-center text-slate-500 text-xs">
              Tanlangan davr uchun savdolar topilmadi
            </div>
          ) : (
            sales.map((s) => (
              <SwipeToDelete
                key={`${s.channel}-${s.id}`}
                itemId={`${s.channel}-${s.id}`}
                scope="pos-sales-history"
                disabled={!canArchiveSales}
                confirmRequired
                isSoftDelete
                confirmTitle="Savdoni arxivlash"
                confirmMessage={`#${s.documentNumber} (${s.channel}) savdo yozuvini ro‘yxatdan arxivlamoqchimisiz? Moliyaviy balans va kassa hisoboti o‘zgarmaydi.`}
                confirmLabel="Arxivlash"
                deleteLabel="Arxivlash"
                successMessage={`#${s.documentNumber} arxivlandi`}
                roundedClassName="rounded-none"
                onDelete={() => handleArchiveSale(s)}
                onUndo={() => handleRestoreSale(s)}
              >
                <div className="bg-slate-900 hover:bg-slate-800/40 transition-colors py-2.5 px-3 grid grid-cols-1 lg:grid-cols-12 items-center gap-2 text-xs">
                  <div className="lg:col-span-2 flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                        s.channel === 'OFFLINE'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      }`}
                    >
                      {s.channel === 'OFFLINE' ? <Store className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                      {s.channel}
                    </span>
                    <span className="font-mono font-bold text-white truncate">#{s.documentNumber}</span>
                  </div>

                  <div className="lg:col-span-2 font-mono text-slate-300 text-[11px]">
                    {new Date(s.createdAt).toLocaleString('uz-UZ', {
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>

                  <div className="lg:col-span-2 min-w-0">
                    <div className="font-semibold text-white truncate">{s.customerName}</div>
                    {s.customerPhone && (
                      <div className="text-[11px] text-slate-400 font-mono truncate">{s.customerPhone}</div>
                    )}
                  </div>

                  <div className="lg:col-span-1 text-slate-300 truncate">{s.cashierName}</div>

                  <div className="lg:col-span-1">
                    <span className="font-mono font-bold text-slate-200">{s.paymentMethod}</span>
                    <div className="text-[10px] text-slate-400">{s.paymentStatus}</div>
                  </div>

                  <div className="lg:col-span-1">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border inline-block ${
                        s.paymentStatus === 'REFUNDED' || s.saleStatus === 'Bekor qilindi'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : s.paymentStatus === 'PAID'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {s.saleStatus}
                    </span>
                  </div>

                  <div className="lg:col-span-2 lg:text-right font-mono">
                    <div className="font-black text-emerald-400">{s.netRealizedAmount.toLocaleString()} so‘m</div>
                    {s.refundedAmount > 0 && (
                      <div className="text-[10px] text-rose-400">-{s.refundedAmount.toLocaleString()} qaytarildi</div>
                    )}
                  </div>

                  <div className="lg:col-span-1 flex items-center lg:justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setDetailSale(s)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      title="Tafsilot"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReprint(s)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      title="Chek chiqarish"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    {onStartReturn && s.paymentStatus !== 'REFUNDED' && s.saleStatus !== 'Bekor qilindi' && (
                      <button
                        type="button"
                        onClick={() => onStartReturn(s)}
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                        title="Qaytarish"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </SwipeToDelete>
            ))
          )}
        </div>
      </div>

      {/* Sale Detail Modal */}
      {detailSale && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-black text-white">
                  {detailSale.channel} Savdo #{detailSale.documentNumber}
                </h3>
                <p className="text-xs text-slate-400">
                  {new Date(detailSale.createdAt).toLocaleString('uz-UZ')} • {detailSale.cashierName}
                </p>
              </div>
              <button onClick={() => setDetailSale(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2 flex-1">
              {detailSale.items.map((it, idx) => (
                <div key={idx} className="p-2.5 bg-slate-950 border border-slate-800 rounded-xl flex justify-between text-xs">
                  <div>
                    <div className="font-bold text-white">{it.productName}</div>
                    <div className="text-slate-400 font-mono">
                      {it.quantity} {it.unit || 'dona'} × {it.price.toLocaleString()} so‘m
                      {(it.refundedQuantity || 0) > 0 && (
                        <span className="text-rose-400 ml-2">(qaytarilgan: {it.refundedQuantity})</span>
                      )}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-emerald-400">{it.total.toLocaleString()}</div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-800 pt-3 space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Jami summa:</span>
                <span className="font-mono text-white">{detailSale.grossAmount.toLocaleString()} so‘m</span>
              </div>
              {detailSale.refundedAmount > 0 && (
                <div className="flex justify-between text-rose-400">
                  <span>Qaytarilgan summa:</span>
                  <span className="font-mono">-{detailSale.refundedAmount.toLocaleString()} so‘m</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-black text-white">
                <span>Haqiqiy tushum:</span>
                <span className="font-mono text-emerald-400">{detailSale.netRealizedAmount.toLocaleString()} so‘m</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
