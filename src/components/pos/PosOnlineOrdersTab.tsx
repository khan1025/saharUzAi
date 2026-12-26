import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ShoppingBag,
  Search,
  RefreshCw,
  Check,
  X,
  Clock,
  Package,
  Truck,
  CheckCircle2,
  Printer,
  CreditCard,
  Banknote,
  Smartphone,
  Phone,
  MapPin,
  AlertTriangle,
  Volume2,
  VolumeX,
  CheckSquare,
  Square,
  Calendar,
} from 'lucide-react';
import { Order, toCanonicalStatus } from '../../types';
import { authService, safeParseJson } from '../../services/authService';
import { saharAudioService } from '../../services/saharAudioService';
import { posAudio } from './posAudio';

interface PosOnlineOrdersTabProps {
  cashierId: string;
  cashierName: string;
  branchName: string;
  registerId: string;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onOrdersCountChange?: (newCount: number) => void;
  onShiftMutated?: () => void;
}

const getTodayStr = () => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

export const PosOnlineOrdersTab: React.FC<PosOnlineOrdersTabProps> = ({
  cashierId,
  cashierName,
  branchName,
  registerId,
  showToast,
  onOrdersCountChange,
  onShiftMutated,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    new: 0,
    accepted: 0,
    preparing: 0,
    ready: 0,
    courier_at_store: 0,
    delivering: 0,
    completed: 0,
    cancelled: 0,
  });
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('ALL');
  const [dateScope, setDateScope] = useState<'today' | 'all' | 'custom'>('today');
  const [startDate, setStartDate] = useState<string>(getTodayStr());
  const [endDate, setEndDate] = useState<string>(getTodayStr());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => saharAudioService.isSoundEnabled());

  // Inline Reject & Payment Confirm states (never window.prompt/alert)
  const [rejectingOrderId, setRejectingOrderId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [payingOrder, setPayingOrder] = useState<Order | null>(null);
  const [payMethod, setPayMethod] = useState<'CASH' | 'CARD' | 'CLICK' | 'PAYME'>('CASH');

  const fetchOrders = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (branchName && branchName !== 'Barcha filiallar') {
          params.set('branch', branchName);
        }
        if (statusFilter && statusFilter !== 'all') {
          params.set('status', statusFilter);
        }
        if (paymentStatusFilter !== 'ALL') {
          params.set('paymentStatus', paymentStatusFilter);
        }
        if (dateScope === 'today') {
          const t = getTodayStr();
          params.set('startDate', t);
          params.set('endDate', t);
        } else if (dateScope === 'custom') {
          if (startDate) params.set('startDate', startDate);
          if (endDate) params.set('endDate', endDate);
        }
        if (searchQuery.trim()) {
          params.set('search', searchQuery.trim());
        }

        const res = await fetch(`/api/cashier/orders?${params.toString()}`, {
          credentials: 'include',
          headers: authService.getPosAuthHeaders(),
        });
        const parsed = await safeParseJson(res);
        const data = parsed.data;
        if (res.ok && data?.success && Array.isArray(data.orders)) {
          setOrders(data.orders);
          if (data.counts) {
            setCounts(data.counts);
            onOrdersCountChange?.(data.counts.new || 0);
          }
          setSelectedOrder((prev) =>
            prev ? data.orders.find((o: Order) => o.id === prev.id) || prev : null
          );
        }
      } catch {
        if (!silent) showToast?.('Buyurtmalarni yuklashda xatolik', 'warning');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [branchName, statusFilter, paymentStatusFilter, dateScope, startDate, endDate, searchQuery, onOrdersCountChange, showToast]
  );

  useEffect(() => {
    fetchOrders(false);
    const interval = setInterval(() => fetchOrders(true), 10000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  useEffect(() => {
    const unsub = saharAudioService.onOrderEvent(() => {
      fetchOrders(true);
    });
    return () => unsub();
  }, [fetchOrders]);

  useEffect(() => {
    const unsub = saharAudioService.subscribeStatus((st) => {
      setSoundEnabled(st.enabled);
    });
    return () => unsub();
  }, []);

  const runOrderAction = async (
    order: Order,
    endpoint: string,
    payload: Record<string, any> = {},
    successMsg: string
  ) => {
    setIsActing(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          expectedCurrentStatus: order.status,
          cashierId,
          cashierName,
          ...payload,
        }),
      });
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.status === 409) {
        posAudio.playError();
        showToast?.(data?.error || 'Buyurtma holati boshqa kassir tomonidan o‘zgartirilgan. Ro‘yxat yangilandi.', 'warning');
        await fetchOrders(true);
        return false;
      }
      if (!res.ok || !data?.success) {
        posAudio.playError();
        showToast?.(data?.error || 'Amalni bajarib bo‘lmadi', 'warning');
        return false;
      }
      posAudio.playScanBeep();
      showToast?.(successMsg, 'success');
      if (data.order) {
        setSelectedOrder(data.order);
      }
      await fetchOrders(true);
      onShiftMutated?.();
      return true;
    } catch {
      posAudio.playError();
      showToast?.('Tarmoq xatosi', 'warning');
      return false;
    } finally {
      setIsActing(false);
    }
  };

  const handleToggleChecklistItem = async (order: Order, itemKey: string) => {
    const next = { ...checklist, [itemKey]: !checklist[itemKey] };
    setChecklist(next);
    try {
      await fetch(`/api/cashier/orders/${encodeURIComponent(order.id)}/checklist`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({ checklist: next }),
      });
    } catch {}
  };

  const handlePrintOrder = async (order: Order) => {
    posAudio.playScanBeep();
    try {
      const res = await fetch('/api/printing/receipt', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          idempotencyKey: `pos-online-print-${order.id}-${Date.now()}`,
          receiptData: {
            receiptNumber: order.order_number || order.id,
            branch: order.branch_name || branchName,
            cashierName,
            customerName: order.customer?.name || order.customerName || order.customer_name || 'Mijoz',
            customerPhone: order.customer?.phone || order.customerPhone || order.customer_phone || '',
            createdAt: order.created_at,
            paymentMethod: order.payment_method || 'CASH',
            subtotal: order.subtotal || order.total || 0,
            discountAmount: order.discount_amount || 0,
            netAmount: order.total || 0,
            items: (order.items || []).map((it) => ({
              name: it.product_name_snapshot || (it as any).nameUz || (it as any).name || 'Mahsulot',
              quantity: it.quantity,
              price: it.realized_unit_price ?? it.price_snapshot ?? (it as any).price ?? 0,
              total: it.subtotal ?? ((it.price_snapshot ?? (it as any).price ?? 0) * it.quantity),
            })),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast?.(`Chek printerga yuborildi (${data.printerName || 'Xprinter'})`, 'success');
        return;
      }
    } catch {}

    // Safe hidden iframe print (no window.open)
    const itemsHtml = (order.items || [])
      .map(
        (it, i) =>
          `<tr><td>${i + 1}. ${it.product_name_snapshot || (it as any).nameUz || 'Mahsulot'}</td><td style="text-align:center">${it.quantity}</td><td style="text-align:right">${(it.subtotal ?? (it.price_snapshot || 0) * it.quantity).toLocaleString()}</td></tr>`
      )
      .join('');
    const html = `<html><head><style>body{font-family:monospace;font-size:12px;width:270px;padding:8px;color:#000}table{width:100%;border-collapse:collapse}td{padding:4px 0;border-bottom:1px dashed #999}</style></head><body><h3 style="text-align:center;margin:0">SAHAR.UZ</h3><p style="text-align:center;margin:2px 0">Online Buyurtma #${order.order_number || order.id}</p><p>Mijoz: ${order.customer?.name || order.customerName || 'Mijoz'} (${order.customer?.phone || order.customerPhone || ''})</p><p>Manzil: ${(order.delivery_address_snapshot as any)?.full_address || 'Olib ketish'}</p><table>${itemsHtml}</table><p style="font-weight:bold;font-size:14px">JAMI: ${(order.total || 0).toLocaleString()} so‘m</p><p>To‘lov: ${order.payment_method || '-'} (${order.payment_status || 'PENDING'})</p></body></html>`;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1200);
      }, 200);
    } else {
      iframe.remove();
      window.print();
    }
  };

  const statusTabs = useMemo(
    () => [
      { id: 'all', label: 'Barchasi', count: counts.total },
      { id: 'new', label: 'Yangi', count: counts.new },
      { id: 'accepted', label: 'Qabul qilingan', count: counts.accepted },
      { id: 'preparing', label: 'Tayyorlanmoqda', count: counts.preparing },
      { id: 'ready', label: 'Tayyor', count: counts.ready },
      { id: 'courier_at_store', label: 'Kuryer keldi', count: counts.courier_at_store },
      { id: 'delivering', label: 'Yo‘lda', count: counts.delivering },
      { id: 'completed', label: 'Yetkazildi', count: counts.completed },
    ],
    [counts]
  );

  const renderStatusLabel = (status: string) => {
    const canon = toCanonicalStatus(status);
    const map: Record<string, { text: string; cls: string }> = {
      NEW: { text: 'Yangi', cls: 'bg-blue-500/20 text-blue-300 border-blue-500/40' },
      ACCEPTED: { text: 'Qabul qilindi', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
      PREPARING: { text: 'Tayyorlanmoqda', cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
      READY: { text: 'Tayyor', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
      READY_FOR_COURIER: { text: 'Kuryer kutilmoqda', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
      ASSIGNED_TO_COURIER: { text: 'Kuryer biriktirildi', cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' },
      COURIER_ARRIVED_AT_STORE: { text: 'Kuryer do‘konda', cls: 'bg-orange-500/20 text-orange-300 border-orange-500/40' },
      PICKUP_CONFIRMED: { text: 'Topshirildi', cls: 'bg-teal-500/20 text-teal-300 border-teal-500/40' },
      OUT_FOR_DELIVERY: { text: 'Yo‘lda', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
      DELIVERED: { text: 'Yetkazildi', cls: 'bg-emerald-600/25 text-emerald-300 border-emerald-500/50' },
      CANCELLED: { text: 'Bekor qilindi', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
      REFUNDED: { text: 'Qaytarildi', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
    };
    const cfg = map[canon] || { text: status, cls: 'bg-slate-800 text-slate-300 border-slate-700' };
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${cfg.cls}`}>
        {cfg.text}
      </span>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0F172A] text-slate-100 p-4 gap-4 overflow-y-auto">
      {/* Top Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              Online Buyurtmalar (Telegram Mini App)
              {counts.new > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[11px] font-bold">
                  {counts.new} ta yangi
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              Filial: {branchName} • Kassir: {cashierName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date scope */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 text-xs">
            {[
              { id: 'today', label: 'Bugun' },
              { id: 'all', label: 'Barcha sanalar' },
              { id: 'custom', label: 'Oraliq' },
            ].map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDateScope(d.id as any)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition-colors ${
                  dateScope === d.id ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          {dateScope === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
              />
              <span className="text-slate-500">—</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
              />
            </div>
          )}

          {/* Payment status filter */}
          <select
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <option value="ALL">To‘lov: Barchasi</option>
            <option value="PAID">To‘langan (PAID)</option>
            <option value="PENDING">Kutilmoqda (PENDING)</option>
            <option value="PARTIALLY_REFUNDED">Qisman qaytarilgan</option>
            <option value="REFUNDED">Qaytarilgan</option>
          </select>

          <button
            type="button"
            onClick={async () => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              saharAudioService.setSoundEnabled(next);
              if (next) {
                await saharAudioService.unlockAudio();
                await saharAudioService.playTestSound();
              }
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              soundEnabled
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{soundEnabled ? 'Signal ON' : 'Signal OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchOrders(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* Status Filter Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {statusTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusFilter(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer flex items-center gap-1.5 ${
                statusFilter === t.id
                  ? 'bg-red-600 border-red-500 text-white'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span>{t.label}</span>
              <span className="font-mono text-[11px] opacity-80">({t.count})</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buyurtma #, mijoz, telefon..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-hidden focus:border-red-500"
          />
        </div>
      </div>

      {/* Main Split View: Orders Table/Grid + Detail Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        {/* Orders List */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          <div className="overflow-y-auto divide-y divide-slate-800/80 flex-1">
            {orders.length === 0 ? (
              <div className="py-16 text-center text-slate-400 space-y-2">
                <ShoppingBag className="w-10 h-10 mx-auto text-slate-600" />
                <p className="text-sm font-semibold">Tanlangan filtr bo‘yicha online buyurtma topilmadi</p>
              </div>
            ) : (
              orders.map((ord) => {
                const canon = toCanonicalStatus(ord.status);
                const isPaid =
                  ord.payment_status === 'PAID' || (ord as any).paymentStatus === 'paid';
                const isSelected = selectedOrder?.id === ord.id;

                return (
                  <div
                    key={ord.id}
                    onClick={() => {
                      setSelectedOrder(ord);
                      setChecklist(ord.checklist_items || {});
                    }}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-red-500/10 border-l-4 border-l-red-500' : 'hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-sm text-white">
                            #{ord.order_number || ord.id}
                          </span>
                          {renderStatusLabel(ord.status)}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              isPaid
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {isPaid ? 'TO‘LANGAN' : 'TO‘LOV KUTILMOQDA'} • {String(ord.payment_method || 'CASH').toUpperCase()}
                          </span>
                        </div>
                        <div className="text-xs text-slate-300 mt-1 flex flex-wrap items-center gap-3">
                          <span className="font-semibold">{ord.customer?.name || ord.customerName || ord.customer_name || 'Mijoz'}</span>
                          <span className="text-slate-400 font-mono">{ord.customer?.phone || ord.customerPhone || ord.customer_phone || '-'}</span>
                          <span className="text-slate-500 flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(ord.created_at || Date.now()).toLocaleTimeString('uz-UZ', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-mono font-black text-sm text-emerald-400">
                          {(ord.total || 0).toLocaleString()} so‘m
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {(ord.items || []).length} xil mahsulot
                        </div>
                      </div>
                    </div>

                    {/* Quick Action Bar */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      {canon === 'NEW' && (
                        <>
                          <button
                            type="button"
                            disabled={isActing}
                            onClick={() =>
                              runOrderAction(
                                ord,
                                `/api/cashier/orders/${encodeURIComponent(ord.id)}/accept`,
                                { branchName },
                                `Buyurtma #${ord.order_number || ord.id} qabul qilindi`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Qabul qilish</span>
                          </button>
                          <button
                            type="button"
                            disabled={isActing}
                            onClick={() => {
                              setRejectingOrderId(ord.id);
                              setRejectReason('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Rad etish</span>
                          </button>
                        </>
                      )}

                      {canon === 'ACCEPTED' && (
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() =>
                            runOrderAction(
                              ord,
                              `/api/cashier/orders/${encodeURIComponent(ord.id)}/prepare`,
                              { checklist },
                              'Tayyorlash boshlandi'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Package className="w-3.5 h-3.5" />
                          <span>Tayyorlashni boshlash</span>
                        </button>
                      )}

                      {(canon === 'ACCEPTED' || canon === 'PREPARING') && (
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() =>
                            runOrderAction(
                              ord,
                              `/api/cashier/orders/${encodeURIComponent(ord.id)}/ready`,
                              {},
                              'Buyurtma tayyor deb belgilandi'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tayyor (Yig‘ildi)</span>
                        </button>
                      )}

                      {canon === 'COURIER_ARRIVED_AT_STORE' && (
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() =>
                            runOrderAction(
                              ord,
                              `/api/cashier/orders/${encodeURIComponent(ord.id)}/handover-courier`,
                              {},
                              'Kuryerga topshirildi'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Kuryerga berish</span>
                        </button>
                      )}

                      {(canon === 'READY' || canon === 'READY_FOR_COURIER' || canon === 'ACCEPTED' || canon === 'PREPARING') && (
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() =>
                            runOrderAction(
                              ord,
                              `/api/cashier/orders/${encodeURIComponent(ord.id)}/deliver`,
                              {},
                              'Mijozga kassadan topshirildi (Yetkazildi)'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Kassadan topshirish</span>
                        </button>
                      )}

                      {!isPaid && canon !== 'CANCELLED' && canon !== 'REFUNDED' && (
                        <button
                          type="button"
                          disabled={isActing}
                          onClick={() => {
                            setPayingOrder(ord);
                            setPayMethod('CASH');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>To‘lovni tasdiqlash</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handlePrintOrder(ord)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Chek</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Order Detail Drawer */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
          {!selectedOrder ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 py-16 text-center">
              <Package className="w-10 h-10 mb-2 text-slate-700" />
              <p className="text-sm font-semibold">Tafsilotlarni ko‘rish va yig‘ish uchun buyurtmani tanlang</p>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black text-white font-mono">
                      #{selectedOrder.order_number || selectedOrder.id}
                    </h3>
                    {renderStatusLabel(selectedOrder.status)}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {new Date(selectedOrder.created_at || Date.now()).toLocaleString('uz-UZ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handlePrintOrder(selectedOrder)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Chop etish</span>
                </button>
              </div>

              {/* Customer & Delivery Info */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Mijoz:</span>
                  <span className="font-bold text-white">
                    {selectedOrder.customer?.name || selectedOrder.customerName || selectedOrder.customer_name || 'Mijoz'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1"><Phone className="w-3 h-3" /> Telefon:</span>
                  <span className="font-mono font-bold text-white">
                    {selectedOrder.customer?.phone || selectedOrder.customerPhone || selectedOrder.customer_phone || '-'}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1 shrink-0"><MapPin className="w-3 h-3" /> Manzil:</span>
                  <span className="text-right text-slate-200">
                    {(selectedOrder.delivery_address_snapshot as any)?.full_address ||
                      selectedOrder.customerAddress ||
                      'Do‘kondan olib ketish'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">To‘lov holati:</span>
                  <span className="font-bold text-emerald-400">
                    {selectedOrder.payment_status || 'PENDING'} ({selectedOrder.payment_method || 'CASH'})
                  </span>
                </div>
                {selectedOrder.comment && (
                  <div className="pt-1 border-t border-slate-800 text-amber-300">
                    Izoh: {selectedOrder.comment}
                  </div>
                )}
              </div>

              {/* Packing Checklist */}
              <div className="flex-1 overflow-y-auto space-y-2">
                <h4 className="text-xs font-bold uppercase text-slate-400">
                  Yig‘ish ro‘yxati ({(selectedOrder.items || []).length} ta mahsulot)
                </h4>
                {(selectedOrder.items || []).map((it) => {
                  const key = it.id || it.product_id;
                  const checked = Boolean(checklist[key]);
                  return (
                    <div
                      key={key}
                      onClick={() => handleToggleChecklistItem(selectedOrder, key)}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                          : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <div className="truncate">
                          <div className="text-xs font-bold truncate">
                            {it.product_name_snapshot || (it as any).nameUz || 'Mahsulot'}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {it.quantity} {it.unit_snapshot || 'dona'} × {(it.price_snapshot || 0).toLocaleString()} so‘m
                          </div>
                        </div>
                      </div>
                      <div className="font-mono text-xs font-bold shrink-0">
                        {(it.subtotal ?? (it.price_snapshot || 0) * it.quantity).toLocaleString()}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Totals & Actions */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Yetkazib berish:</span>
                  <span className="font-mono">{(selectedOrder.delivery_fee || 0).toLocaleString()} so‘m</span>
                </div>
                {(selectedOrder.discount_amount || 0) > 0 && (
                  <div className="flex justify-between text-rose-400">
                    <span>Chegirma / Keshbek:</span>
                    <span className="font-mono">-{(selectedOrder.discount_amount || 0).toLocaleString()} so‘m</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black text-white border-t border-slate-800 pt-1.5">
                  <span>JAMI SUMMA:</span>
                  <span className="font-mono text-emerald-400">{(selectedOrder.total || 0).toLocaleString()} so‘m</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Inline Reject Modal */}
      {rejectingOrderId && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                Buyurtmani bekor qilish / rad etish
              </h3>
              <button onClick={() => setRejectingOrderId(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="Majburiy sabab kiriting (masalan: mahsulot tugagan yoki mijoz bekor qildi)..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white focus:outline-hidden focus:border-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingOrderId(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Ortga
              </button>
              <button
                type="button"
                disabled={isActing || !rejectReason.trim()}
                onClick={async () => {
                  const target = orders.find((o) => o.id === rejectingOrderId);
                  if (!target) return;
                  const ok = await runOrderAction(
                    target,
                    `/api/cashier/orders/${encodeURIComponent(target.id)}/reject`,
                    { reason: rejectReason.trim() },
                    'Buyurtma bekor qilindi va zaxira tiklandi'
                  );
                  if (ok) {
                    setRejectingOrderId(null);
                    setRejectReason('');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                Bekor qilishni tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Confirm Payment Modal */}
      {payingOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                To‘lovni tasdiqlash — #{payingOrder.order_number || payingOrder.id}
              </h3>
              <button onClick={() => setPayingOrder(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex justify-between items-center">
              <span className="text-xs text-slate-400">To‘lov summasi:</span>
              <span className="text-base font-black font-mono text-emerald-400">
                {(payingOrder.total || 0).toLocaleString()} so‘m
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'CASH', label: 'Naqd', icon: Banknote },
                { id: 'CARD', label: 'Karta', icon: CreditCard },
                { id: 'CLICK', label: 'Click', icon: Smartphone },
                { id: 'PAYME', label: 'Payme', icon: Smartphone },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPayMethod(m.id as any)}
                  className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 cursor-pointer ${
                    payMethod === m.id
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  <m.icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayingOrder(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold text-slate-300 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isActing}
                onClick={async () => {
                  const ok = await runOrderAction(
                    payingOrder,
                    `/api/cashier/orders/${encodeURIComponent(payingOrder.id)}/confirm-payment`,
                    { method: payMethod, amount: payingOrder.total, branch: branchName, registerId },
                    'Online buyurtma to‘lovi tasdiqlandi'
                  );
                  if (ok) setPayingOrder(null);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                To‘lovni tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
