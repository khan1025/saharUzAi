import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingBag,
  Clock,
  CheckCircle2,
  PackageCheck,
  AlertCircle,
  Search,
  RefreshCw,
  Phone,
  MapPin,
  Check,
  Printer,
  Volume2,
  VolumeX,
  Sparkles,
  ArrowRight,
  Filter,
  CheckSquare,
  Square,
  CreditCard,
  Truck,
  User,
  X,
  FileText,
} from 'lucide-react';
import { Order, OrderItem, toCanonicalStatus } from '../../types';
import { authService } from '../../services/authService';
import { haptic } from '../../utils/haptic';
import { saharAudioService, SaharAudioOrderEvent } from '../../services/saharAudioService';

interface CashierOnlineOrdersViewProps {
  cashierName: string;
  cashierId: string;
  branchName: string;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info') => void;
  onSelectOrderForPos?: (order: Order) => void;
}

export const CashierOnlineOrdersView: React.FC<CashierOnlineOrdersViewProps> = ({
  cashierName,
  cashierId,
  branchName,
  showToast,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [counts, setCounts] = useState<{
    total: number;
    new: number;
    accepted: number;
    preparing: number;
    ready: number;
    courier_at_store: number;
    delivering: number;
    completed: number;
  }>({
    total: 0,
    new: 0,
    accepted: 0,
    preparing: 0,
    ready: 0,
    courier_at_store: 0,
    delivering: 0,
    completed: 0,
  });

  const [activeTab, setActiveTab] = useState<
    'all' | 'new' | 'accepted' | 'preparing' | 'ready' | 'courier_at_store' | 'delivering' | 'completed'
  >('new');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(() => saharAudioService.isSoundEnabled());
  const [audioStatus, setAudioStatus] = useState(() => saharAudioService.getStatus());
  const [isTestingSound, setIsTestingSound] = useState(false);
  const [latestIncomingOrder, setLatestIncomingOrder] = useState<SaharAudioOrderEvent | null>(null);

  // Subscribe to real-time audio service status updates
  useEffect(() => {
    const unsub = saharAudioService.subscribeStatus((st) => {
      setAudioStatus(st);
      setSoundEnabled(st.enabled);
    });
    return () => unsub();
  }, []);

  // Active Order Modal for preparation checklist
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderChecklist, setOrderChecklist] = useState<Record<string, boolean>>({});
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Reference to previous new count to trigger chime
  const prevNewCountRef = useRef<number>(0);

  const fetchOrders = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const res = await fetch(`/api/cashier/orders?branch=${encodeURIComponent(branchName)}&status=${activeTab}`, {
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.orders)) {
        setOrders(data.orders);
        if (data.counts) {
          setCounts(data.counts);

          // If new orders arrived via polling fallback
          if (data.counts.new > prevNewCountRef.current && prevNewCountRef.current !== 0) {
            const firstNewOrder = data.orders.find((o: Order) => o.status === 'Yangi' || o.status === 'PENDING');
            saharAudioService.playNewOrderSound({
              orderId: firstNewOrder?.id,
              branch: branchName,
            });
            if (showToast) {
              showToast('🔔 Yangi online buyurtma keldi!', 'info');
            }
          }
          prevNewCountRef.current = data.counts.new;
        }
      }
    } catch (err) {
      console.warn('[CashierOnlineOrdersView] fetch error:', err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    // Real-time zero-latency order event listener
    const unsubscribe = saharAudioService.connectOrderStream({
      branch: branchName,
      role: 'cashier',
      onOrder: (newOrderEvent) => {
        setLatestIncomingOrder(newOrderEvent);
        // Refresh list immediately
        fetchOrders(true);
        if (showToast) {
          showToast(`⚡️ Yangi buyurtma: #${newOrderEvent.orderNumber || newOrderEvent.orderId.slice(-4)} (${(newOrderEvent.total || 0).toLocaleString()} so‘m)`, 'info');
        }
      },
    });

    // Fast polling fallback: every 8 seconds
    const interval = setInterval(() => {
      fetchOrders(true);
    }, 8000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [activeTab, branchName]);

  // Handle Accept Order
  const handleAcceptOrder = async (orderId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.impact('medium');
    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/cashier/orders/${orderId}/accept`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({ cashierName, cashierId, branchName }),
      });
      const data = await res.json();
      if (data.success) {
        showToast?.('Buyurtma qabul qilindi! Endi yig‘ishni boshlashingiz mumkin.', 'success');
        fetchOrders(true);
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder(data.order);
        }
      } else {
        showToast?.(data.error || 'Qabul qilishda xatolik yuz berdi', 'warning');
        fetchOrders(true);
      }
    } catch (err) {
      showToast?.('Tarmoq xatosi', 'warning');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Handle Start Preparing
  const handleStartPreparing = async (orderId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.impact('light');
    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/cashier/orders/${orderId}/prepare`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({ cashierName, cashierId }),
      });
      const data = await res.json();
      if (data.success) {
        showToast?.('Buyurtmani yig‘ish boshlandi', 'info');
        fetchOrders(true);
        if (selectedOrder && selectedOrder.id === orderId) {
          setSelectedOrder(data.order);
        }
      } else {
        showToast?.(data.error || 'Xatolik yuz berdi', 'warning');
      }
    } catch (err) {
      showToast?.('Tarmoq xatosi', 'warning');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Handle Mark Ready
  const handleMarkReady = async (orderId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.notification('success');
    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/cashier/orders/${orderId}/ready`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({ cashierName, cashierId }),
      });
      const data = await res.json();
      if (data.success) {
        showToast?.('✅ Buyurtma to‘liq tayyor! Kuryerga berish mumkin.', 'success');
        fetchOrders(true);
        setSelectedOrder(null);
      } else {
        showToast?.(data.error || 'Xatolik yuz berdi', 'warning');
      }
    } catch (err) {
      showToast?.('Tarmoq xatosi', 'warning');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Handle Handover Order to Courier (COURIER_ARRIVED_AT_STORE -> PICKUP_CONFIRMED)
  const handleHandoverCourier = async (orderId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    haptic.impact('medium');
    setIsProcessingAction(true);
    try {
      const res = await fetch(`/api/cashier/orders/${encodeURIComponent(orderId)}/handover-courier`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        showToast?.('📦 Buyurtma kuryerga topshirildi! Kuryer yo‘lga chiqishga tayyor.', 'success');
        fetchOrders(true);
      } else {
        showToast?.(data.error || 'Xatolik yuz berdi', 'warning');
      }
    } catch (err: any) {
      showToast?.(err.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Toggle item in packing checklist
  const handleToggleChecklistItem = async (orderId: string, itemId: string) => {
    haptic.selection();
    const newChecklist = {
      ...orderChecklist,
      [itemId]: !orderChecklist[itemId],
    };
    setOrderChecklist(newChecklist);

    // Save to server in background
    try {
      await fetch(`/api/cashier/orders/${orderId}/checklist`, {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({ checklist: newChecklist }),
      });
    } catch {}
  };

  // Open order checklist modal
  const openOrderModal = (order: Order) => {
    setSelectedOrder(order);
    setOrderChecklist(order.checklist_items || {});
  };

  // Filtered orders list
  const filteredOrders = useMemo(() => {
    if (!searchQuery.trim()) return orders;
    const q = searchQuery.toLowerCase().trim();
    return orders.filter((o) => {
      const num = (o.order_number || o.id || '').toLowerCase();
      const name = (o.customer?.name || o.customerName || '').toLowerCase();
      const phone = (o.customer?.phone || o.customerPhone || '').toLowerCase();
      return num.includes(q) || name.includes(q) || phone.includes(q);
    });
  }, [orders, searchQuery]);

  // Calculate packing checklist completion
  const checklistStats = useMemo(() => {
    if (!selectedOrder || !selectedOrder.items || selectedOrder.items.length === 0) {
      return { total: 0, checked: 0, allChecked: true };
    }
    const total = selectedOrder.items.length;
    const checked = selectedOrder.items.filter((it) => orderChecklist[it.id || it.product_id]).length;
    return {
      total,
      checked,
      allChecked: checked === total,
    };
  }, [selectedOrder, orderChecklist]);

  // Status badge styling helper
  const getStatusBadge = (status: string) => {
    const canon = toCanonicalStatus(status);
    if (canon === 'NEW') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
          <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
          Yangi Buyurtma
        </span>
      );
    }
    if (canon === 'ACCEPTED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          <Clock className="w-3.5 h-3.5" />
          Qabul qilingan
        </span>
      );
    }
    if (canon === 'PREPARING') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
          <PackageCheck className="w-3.5 h-3.5 animate-pulse" />
          Tayyorlanmoqda
        </span>
      );
    }
    if (
      canon === 'READY' ||
      canon === 'ASSIGNED_TO_COURIER' ||
      canon === 'COURIER_ACCEPTED' ||
      canon === 'COURIER_GOING_TO_STORE'
    ) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Tayyor (Kuryer kutilmoqda)
        </span>
      );
    }
    if (canon === 'COURIER_ARRIVED_AT_STORE') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 animate-pulse">
          <Truck className="w-3.5 h-3.5 text-orange-600" />
          🚴 Kuryer do‘konda
        </span>
      );
    }
    if (canon === 'PICKUP_CONFIRMED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
          <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
          Kuryerga topshirildi
        </span>
      );
    }
    if (canon === 'OUT_FOR_DELIVERY' || canon === 'ON_THE_WAY' || canon === 'DELIVERING') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
          <Truck className="w-3.5 h-3.5" />
          Kuryer yo‘lda
        </span>
      );
    }
    if (canon === 'DELIVERED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
          <Check className="w-3.5 h-3.5" />
          Yetkazildi
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700">
        <Check className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  };

  // Thermal Receipt / Packing slip print trigger (no window.open — iframe-safe)
  const handlePrintPackingSlip = async (order: Order) => {
    haptic.impact('light');
    try {
      const res = await fetch('/api/printing/receipt', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getPosAuthHeaders(),
        body: JSON.stringify({
          idempotencyKey: `pack-slip-${order.id}-${Date.now()}`,
          receiptData: {
            receiptNumber: order.order_number || order.id,
            branch: branchName,
            cashierName,
            customerName: order.customer?.name || order.customerName || 'Mijoz',
            customerPhone: order.customer?.phone || order.customerPhone || '',
            createdAt: order.created_at,
            paymentMethod: order.payment_method || 'Naqd',
            subtotal: order.subtotal || order.total || 0,
            discountAmount: order.discount_amount || 0,
            netAmount: order.total || 0,
            items: (order.items || []).map((it) => ({
              name: it.product_name_snapshot || (it as any).product_name || (it as any).name || 'Mahsulot',
              quantity: it.quantity,
              price: it.price_snapshot ?? (it as any).price ?? 0,
              total: it.subtotal ?? ((it.price_snapshot ?? (it as any).price ?? 0) * it.quantity),
            })),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast?.(`Chek termoprinterga yuborildi (${data.printerName || 'Xprinter'})`, 'success');
        return;
      }
    } catch {
      // Fall through to hidden iframe browser print
    }

    const itemsHtml = (order.items || [])
      .map(
        (it, idx) => `
        <tr style="border-bottom: 1px dashed #ccc;">
          <td style="padding: 6px 0; font-size: 13px;">${idx + 1}. ${it.product_name_snapshot || (it as any).product_name || (it as any).name || 'Mahsulot'}</td>
          <td style="padding: 6px 0; font-size: 13px; text-align: center;">${it.quantity}</td>
          <td style="padding: 6px 0; font-size: 13px; text-align: right;">${(it.price_snapshot ?? (it as any).price ?? 0).toLocaleString()} so'm</td>
        </tr>
      `
      )
      .join('');

    const htmlDoc = `
      <html>
        <head>
          <title>SAHAR - Buyurtma #${order.order_number || order.id}</title>
          <style>
            body { font-family: monospace; padding: 12px; margin: 0; color: #000; width: 280px; }
            .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 8px; }
            .title { font-size: 18px; font-weight: bold; }
            .sub { font-size: 11px; }
            .info-row { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; }
            table { width: 100%; border-collapse: collapse; margin: 8px 0; }
            .footer { border-top: 2px solid #000; padding-top: 8px; margin-top: 8px; text-align: center; font-size: 11px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="title">SAHAR.UZ</div>
            <div class="sub">YIG'ISH VA TOPHIRISH VARAQASI</div>
            <div class="sub">${branchName}</div>
          </div>
          <div class="info-row"><span>Buyurtma #:</span> <b>${order.order_number || order.id}</b></div>
          <div class="info-row"><span>Sana:</span> <span>${new Date(order.created_at || Date.now()).toLocaleTimeString()}</span></div>
          <div class="info-row"><span>Mijoz:</span> <span>${order.customer?.name || order.customerName || 'Mijoz'}</span></div>
          <div class="info-row"><span>Telefon:</span> <b>${order.customer?.phone || order.customerPhone || '-'}</b></div>
          <div class="info-row"><span>Manzil:</span> <span>${(order.delivery_address_snapshot as any)?.full_address || (order.delivery_address as any)?.address || order.customerAddress || 'Olib ketish'}</span></div>
          <div class="info-row"><span>To'lov:</span> <span>${order.payment_method || 'Naqd'}</span></div>
          <hr style="border: 0; border-top: 1px solid #000;"/>
          <table>
            <thead>
              <tr style="border-bottom: 1px solid #000;">
                <th style="text-align: left; font-size: 12px;">Nomi</th>
                <th style="text-align: center; font-size: 12px;">Soni</th>
                <th style="text-align: right; font-size: 12px;">Summa</th>
              </tr>
            </thead>
            <tbody>${itemsHtml}</tbody>
          </table>
          <hr style="border: 0; border-top: 1px solid #000;"/>
          <div class="info-row" style="font-size: 14px; font-weight: bold;">
            <span>JAMI:</span>
            <span>${(order.total || 0).toLocaleString()} so'm</span>
          </div>
          <div class="footer">
            Kassir: ${cashierName}<br/>
            Sahar tezkor yetkazib berish xizmati
          </div>
        </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(htmlDoc);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1500);
      }, 250);
    } else {
      iframe.remove();
      window.print();
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Controls & Audio Toggle Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              Online Buyurtmalar Navbati
              {counts.new > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-red-600 text-white animate-pulse">
                  {counts.new} yangi
                </span>
              )}
            </h2>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              {branchName} filiali uchun qabul qilish va yig‘ish markazi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Sound Enabled Toggle */}
          <button
            id="sahar-sound-toggle-btn"
            onClick={async () => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              saharAudioService.setSoundEnabled(next);
              if (next) {
                await saharAudioService.unlockAudio();
                const testRes = await saharAudioService.playTestSound();
                showToast?.(testRes.message, testRes.success ? 'success' : 'warning');
              } else {
                showToast?.('🔇 Bildirishnoma ovozi o‘chirildi', 'info');
              }
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
              soundEnabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 shadow-sm'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-500 border-stone-200 dark:border-stone-700'
            }`}
            title="Ovozli bildirishnomani yoqish/o‘chirish"
          >
            {soundEnabled ? (
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              </span>
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>{soundEnabled ? (audioStatus.ready ? 'Ovoz faol' : 'Ovoz tayyorlanmoqda') : 'Ovoz o‘chirilgan'}</span>
          </button>

          {/* Explicit Sound Test Button: 🔊 Ovoz test */}
          <button
            id="sahar-sound-test-btn"
            disabled={isTestingSound}
            onClick={async () => {
              haptic.selection();
              setIsTestingSound(true);
              try {
                const res = await saharAudioService.playTestSound();
                showToast?.(res.message, res.success ? 'success' : 'warning');
              } catch (err: any) {
                console.error('[SAHAR AUDIO] Test button click error:', err);
                showToast?.('🔴 Ovoz testi xatoligi: ' + (err?.message || ''), 'warning');
              } finally {
                setTimeout(() => setIsTestingSound(false), 900);
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-all shadow-xs ${
              isTestingSound
                ? 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-300 scale-95'
                : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-750 active:scale-95'
            }`}
            title="Sahar.uz maxsus audio signalini test qilish"
          >
            <Volume2 className={`w-3.5 h-3.5 ${isTestingSound ? 'text-white animate-bounce' : 'text-amber-500'}`} />
            <span>{isTestingSound ? 'Ovoz test...' : 'Ovoz test'}</span>
          </button>

          <button
            id="sahar-refresh-orders-btn"
            onClick={() => fetchOrders(false)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-red-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Real-time New Order Highlight Banner */}
      {latestIncomingOrder && (
        <div className="flex items-center justify-between p-3 rounded-2xl bg-gradient-to-r from-amber-500/15 via-red-500/10 to-transparent border border-amber-500/30 dark:border-amber-400/20 text-stone-900 dark:text-stone-100 animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center gap-2.5">
            <span className="flex h-2.5 w-2.5 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
            </span>
            <div>
              <p className="text-xs font-bold flex items-center gap-1.5">
                <span>Yangi buyurtma qabul qilindi:</span>
                <span className="font-mono text-red-600 dark:text-red-400">#{latestIncomingOrder.orderNumber}</span>
                <span className="text-stone-500">({(latestIncomingOrder.total || 0).toLocaleString()} so‘m)</span>
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {latestIncomingOrder.customerName} • {latestIncomingOrder.itemsCount || 1} ta mahsulot
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setActiveTab('new');
                fetchOrders(false);
                setLatestIncomingOrder(null);
              }}
              className="px-3 py-1 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700 transition-colors"
            >
              Ko‘rish
            </button>
            <button
              onClick={() => setLatestIncomingOrder(null)}
              className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Status Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar">
          <button
            onClick={() => setActiveTab('new')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'new'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Yangi</span>
            {counts.new > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-blue-600 font-extrabold">
                {counts.new}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('accepted')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'accepted'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Qabul qilingan</span>
            {counts.accepted > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-amber-600 font-extrabold">
                {counts.accepted}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('preparing')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'preparing'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Tayyorlanmoqda</span>
            {counts.preparing > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-purple-600 font-extrabold">
                {counts.preparing}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('ready')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'ready'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Tayyor</span>
            {counts.ready > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-emerald-600 font-extrabold">
                {counts.ready}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('courier_at_store')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'courier_at_store'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>🚴 Kuryer do‘konda</span>
            {(counts.courier_at_store || 0) > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-orange-600 font-extrabold animate-pulse">
                {counts.courier_at_store}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('delivering')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'delivering'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Yo‘lda</span>
            {counts.delivering > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white text-sky-600 font-extrabold">
                {counts.delivering}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('completed')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'completed'
                ? 'bg-stone-800 text-white shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Yetkazildi</span>
          </button>

          <button
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
              activeTab === 'all'
                ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 shadow-sm'
                : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-800'
            }`}
          >
            <span>Barchasi ({counts.total})</span>
          </button>
        </div>

        {/* Search input */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buyurtma # yoki telefon..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-hidden focus:ring-2 focus:ring-red-500/30"
          />
        </div>
      </div>

      {/* Orders List / Grid */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-12 text-center shadow-xs">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center text-stone-400 mb-3">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 mb-1">
            Ushbu bo‘limda buyurtmalar yo‘q
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
            Yangi buyurtmalar kelishi bilan tizim avtomatik ravishda bildirishnoma beradi va navbatga qo‘shadi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredOrders.map((order) => {
            const canonStatus = toCanonicalStatus(order.status);
            const isNew = canonStatus === 'NEW';
            const isAccepted = canonStatus === 'ACCEPTED';
            const isPreparing = canonStatus === 'PREPARING';
            const isReady = canonStatus === 'READY';
            const isCourierAtStore = canonStatus === 'COURIER_ARRIVED_AT_STORE';
            const isPickupConfirmed = canonStatus === 'PICKUP_CONFIRMED';

            const itemsCount = order.items?.length || 0;
            const customerPhone = order.customer?.phone || order.customerPhone || '';
            const customerName = order.customer?.name || order.customerName || 'Mijoz';
            const courierName = order.courier_name || (order as any).courierName || '';
            const courierPhone = order.courier_phone || (order as any).courierPhone || '';
            const address =
              order.delivery_address?.address ||
              order.customerAddress ||
              (order.delivery_type === 'PICKUP' || (order as any).delivery_type === 'pickup'
                ? 'Filialdan olib ketish'
                : 'Yetkazib berish');

            return (
              <div
                key={order.id}
                onClick={() => openOrderModal(order)}
                className={`bg-white dark:bg-stone-900 border rounded-2xl p-4 shadow-xs hover:shadow-md transition-all cursor-pointer flex flex-col justify-between ${
                  isNew
                    ? 'border-blue-300 dark:border-blue-800 ring-2 ring-blue-500/20'
                    : isPreparing
                    ? 'border-purple-300 dark:border-purple-800'
                    : isCourierAtStore
                    ? 'border-orange-400 dark:border-orange-600 ring-2 ring-orange-500/30'
                    : isReady
                    ? 'border-emerald-300 dark:border-emerald-800'
                    : 'border-stone-200 dark:border-stone-800'
                }`}
              >
                {/* Header */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono font-bold text-stone-500 dark:text-stone-400">
                        #{order.order_number || order.id.slice(0, 8)}
                      </div>
                      <div className="text-sm font-black text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-stone-400" />
                        <span>{customerName}</span>
                      </div>
                    </div>
                    <div>{getStatusBadge(order.status)}</div>
                  </div>

                  {/* Courier details if courier is at store or assigned */}
                  {(isCourierAtStore || isPickupConfirmed || courierName) && (
                    <div className="flex items-center justify-between p-2 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800/60 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-orange-900 dark:text-orange-200">
                        <Truck className="w-3.5 h-3.5 text-orange-600 animate-bounce" />
                        <span>Kuryer: {courierName || 'Yetib keldi'}</span>
                      </div>
                      {courierPhone && (
                        <a
                          href={`tel:${courierPhone}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-orange-700 dark:text-orange-300 font-bold hover:underline flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          {courierPhone}
                        </a>
                      )}
                    </div>
                  )}

                  {/* Customer phone & address */}
                  <div className="space-y-1 text-xs text-stone-600 dark:text-stone-300 bg-stone-50 dark:bg-stone-800/60 p-2.5 rounded-xl">
                    {customerPhone && (
                      <div className="flex items-center justify-between">
                        <span className="text-stone-400">Telefon:</span>
                        <a
                          href={`tel:${customerPhone}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-bold text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
                        >
                          <Phone className="w-3 h-3" />
                          {customerPhone}
                        </a>
                      </div>
                    )}
                    <div className="flex items-start gap-1 text-[11px]">
                      <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{address}</span>
                    </div>
                  </div>

                  {/* Items Preview */}
                  <div className="text-xs text-stone-600 dark:text-stone-400 pt-1">
                    <div className="font-semibold text-stone-700 dark:text-stone-300 mb-1 flex items-center justify-between">
                      <span>Mahsulotlar ({itemsCount} xil):</span>
                      <span className="text-[11px] font-mono text-stone-500">
                        {new Date(order.created_at || Date.now()).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <ul className="space-y-0.5 text-[11px] line-clamp-3">
                      {(order.items || []).slice(0, 3).map((it, idx) => (
                        <li key={idx} className="flex items-center justify-between">
                          <span className="truncate max-w-[180px]">
                            • {it.product_name || it.name || 'Mahsulot'}
                          </span>
                          <span className="font-bold">x{it.quantity}</span>
                        </li>
                      ))}
                      {itemsCount > 3 && (
                        <li className="text-stone-400 text-[10px] font-medium">
                          + yana {itemsCount - 3} ta mahsulot
                        </li>
                      )}
                    </ul>
                  </div>
                </div>

                {/* Footer: Sum & Actions */}
                <div className="pt-3 mt-3 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-stone-400 font-medium">To‘lov ({order.payment_method || 'Naqd'})</div>
                      <div className="text-sm font-black text-stone-900 dark:text-stone-100">
                        {(order.total || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePrintPackingSlip(order);
                      }}
                      className="p-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 transition-colors"
                      title="Chek chiqarish"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Cashier Execution Workflow Buttons */}
                  {isNew && (
                    <button
                      onClick={(e) => handleAcceptOrder(order.id, e)}
                      disabled={isProcessingAction}
                      className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-98 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
                    >
                      <Check className="w-4 h-4" />
                      <span>Buyurtmani qabul qilish</span>
                    </button>
                  )}

                  {isAccepted && (
                    <button
                      onClick={(e) => handleStartPreparing(order.id, e)}
                      disabled={isProcessingAction}
                      className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-98 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
                    >
                      <PackageCheck className="w-4 h-4" />
                      <span>Yig‘ishni boshlash (Checklist)</span>
                    </button>
                  )}

                  {isPreparing && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openOrderModal(order);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 active:scale-98 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all"
                    >
                      <CheckSquare className="w-4 h-4" />
                      <span>Yig‘ishni tekshirish va yakunlash</span>
                    </button>
                  )}

                  {isReady && !isCourierAtStore && (
                    <div className="w-full py-2 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Tayyor (Kuryer kutilmoqda)</span>
                    </div>
                  )}

                  {isCourierAtStore && (
                    <button
                      onClick={(e) => handleHandoverCourier(order.id, e)}
                      disabled={isProcessingAction}
                      className="w-full py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 active:scale-98 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-orange-600/20 transition-all animate-pulse"
                    >
                      <Truck className="w-4 h-4" />
                      <span>Buyurtmani kuryerga topshirish</span>
                    </button>
                  )}

                  {isPickupConfirmed && (
                    <div className="w-full py-2 px-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 font-bold text-xs flex items-center justify-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-teal-600" />
                      <span>Kuryerga topshirildi (Yo‘lga chiqmoqda)</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Preparation & Checklist Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 bg-stone-50/70 dark:bg-stone-800/40">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-stone-500">
                    #{selectedOrder.order_number || selectedOrder.id.slice(0, 8)}
                  </span>
                  {getStatusBadge(selectedOrder.status)}
                </div>
                <h3 className="text-base font-black text-stone-900 dark:text-stone-100 mt-0.5">
                  Buyurtmani Yig‘ish va Tekshirish
                </h3>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-xl bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-300 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-4 overflow-y-auto">
              {/* Customer summary card */}
              <div className="bg-stone-100 dark:bg-stone-800/70 rounded-2xl p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between font-semibold">
                  <span className="text-stone-700 dark:text-stone-200">
                    Mijoz: {selectedOrder.customer?.name || selectedOrder.customerName || 'Mijoz'}
                  </span>
                  <a
                    href={`tel:${selectedOrder.customer?.phone || selectedOrder.customerPhone}`}
                    className="text-red-600 dark:text-red-400 font-bold flex items-center gap-1 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {selectedOrder.customer?.phone || selectedOrder.customerPhone || '-'}
                  </a>
                </div>
                <div className="text-stone-500 flex items-start gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {selectedOrder.delivery_address?.address ||
                      selectedOrder.customerAddress ||
                      'Do‘kondan olib ketish'}
                  </span>
                </div>
                {selectedOrder.comment && (
                  <div className="pt-1 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-2 rounded-xl border border-amber-200 dark:border-amber-800/50">
                    <b>Izoh:</b> {selectedOrder.comment}
                  </div>
                )}
              </div>

              {/* Checklist Progress */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-stone-700 dark:text-stone-300">Yig‘ilgan mahsulotlar:</span>
                  <span className={checklistStats.allChecked ? 'text-emerald-600' : 'text-stone-500'}>
                    {checklistStats.checked} / {checklistStats.total} ta
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{
                      width: `${checklistStats.total ? (checklistStats.checked / checklistStats.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>

              {/* Items checklist */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-stone-400">
                  Paketga solinadigan mahsulotlar
                </div>
                {(selectedOrder.items || []).map((item) => {
                  const itemId = item.id || item.product_id;
                  const isChecked = Boolean(orderChecklist[itemId]);

                  return (
                    <div
                      key={itemId}
                      onClick={() => handleToggleChecklistItem(selectedOrder.id, itemId)}
                      className={`flex items-center justify-between p-3 rounded-2xl border transition-all cursor-pointer select-none ${
                        isChecked
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800/60'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-stone-300'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                            isChecked
                              ? 'bg-emerald-600 text-white'
                              : 'border-2 border-stone-300 dark:border-stone-600'
                          }`}
                        >
                          {isChecked && <Check className="w-4 h-4 stroke-[3]" />}
                        </div>
                        <div>
                          <div
                            className={`text-xs font-bold ${
                              isChecked
                                ? 'line-through text-stone-400 dark:text-stone-500'
                                : 'text-stone-900 dark:text-stone-100'
                            }`}
                          >
                            {item.product_name || item.name || 'Mahsulot'}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {(item.price || 0).toLocaleString()} so‘m × {item.quantity} dona
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-xs font-black text-stone-900 dark:text-stone-100">
                          {((item.price || 0) * (item.quantity || 1)).toLocaleString()} so‘m
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Modal Footer Controls */}
            <div className="p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900 flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                onClick={() => handlePrintPackingSlip(selectedOrder)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 text-xs font-bold flex items-center justify-center gap-2 hover:bg-stone-100 transition-colors"
              >
                <Printer className="w-4 h-4" />
                <span>Chek chiqarish</span>
              </button>

              <div className="w-full sm:w-auto flex items-center gap-2">
                {((selectedOrder.status || '').toLowerCase() === 'yangi' ||
                  (selectedOrder.status || '').toLowerCase() === 'pending') && (
                  <button
                    onClick={() => handleAcceptOrder(selectedOrder.id)}
                    disabled={isProcessingAction}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-98 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Check className="w-4 h-4" />
                    <span>Qabul qilish</span>
                  </button>
                )}

                {((selectedOrder.status || '').toLowerCase() === 'qabul qilindi' ||
                  (selectedOrder.status || '').toLowerCase() === 'qabul qilingan' ||
                  (selectedOrder.status || '').toLowerCase() === 'confirmed') && (
                  <button
                    onClick={() => handleStartPreparing(selectedOrder.id)}
                    disabled={isProcessingAction}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-98 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
                  >
                    <PackageCheck className="w-4 h-4" />
                    <span>Tayyorlashga o‘tkazish</span>
                  </button>
                )}

                {((selectedOrder.status || '').toLowerCase() === 'tayyorlanmoqda' ||
                  (selectedOrder.status || '').toLowerCase() === 'preparing') && (
                  <button
                    onClick={() => handleMarkReady(selectedOrder.id)}
                    disabled={isProcessingAction}
                    className={`w-full sm:w-auto px-6 py-2.5 rounded-xl active:scale-98 text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-all ${
                      checklistStats.allChecked
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white animate-pulse'
                        : 'bg-stone-200 dark:bg-stone-700 text-stone-500 dark:text-stone-300'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>To‘liq Tayyor (Kuryerga topshirish)</span>
                  </button>
                )}

                {toCanonicalStatus(selectedOrder.status) === 'COURIER_ARRIVED_AT_STORE' && (
                  <button
                    onClick={() => {
                      handleHandoverCourier(selectedOrder.id);
                      setSelectedOrder(null);
                    }}
                    disabled={isProcessingAction}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 active:scale-98 text-white text-xs font-black flex items-center justify-center gap-2 shadow-md shadow-orange-600/20 transition-all animate-pulse"
                  >
                    <Truck className="w-4 h-4" />
                    <span>Buyurtmani kuryerga topshirish</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
