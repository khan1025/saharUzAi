import { useSupportPhone } from '../../hooks/useSupportPhone';
import React, { useState, useEffect, useMemo } from 'react';
import {
  ClipboardCheck,
  Package,
  Truck,
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  MapPin,
  Phone,
  HelpCircle,
  Send,
  Store,
  RefreshCw,
  ShoppingBag,
  ExternalLink,
} from 'lucide-react';
import { Order, OrderStatus, CanonicalOrderStatus, toCanonicalStatus, getOrderStatusDisplay } from '../../types';
import { formatTashkentDateTime, TASHKENT_TIMEZONE } from '../../utils/tashkentDate';
import { haptic } from '../../utils/haptic';
import { authService } from '../../services/authService';
import { telegramService } from '../../services/telegramService';

interface OrderTrackerProps {
  order: Order;
  language: 'uz' | 'ru';
  compact?: boolean;
  onOrderUpdated?: (updatedOrder: Order) => void;
}

interface TimelineStep {
  key: string;
  canonicals: CanonicalOrderStatus[];
  titleUz: string;
  titleRu: string;
  descUz: string;
  descRu: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TIMELINE_STEPS: TimelineStep[] = [
  {
    key: 'pending',
    canonicals: ['NEW'],
    titleUz: 'Yuborildi',
    titleRu: 'Отправлен',
    descUz: 'Buyurtmangiz yuborildi. Operatorimiz uni ko‘rib chiqishi kutilmoqda.',
    descRu: 'Ваш заказ отправлен. Ожидается рассмотрение оператором.',
    icon: Clock,
  },
  {
    key: 'accepted',
    canonicals: ['ACCEPTED'],
    titleUz: 'Qabul qilindi',
    titleRu: 'Принят',
    descUz: 'Buyurtmangiz operator tomonidan qabul qilindi. Tayyorlash boshlanishi kutilmoqda.',
    descRu: 'Ваш заказ принят оператором. Ожидается начало сборки.',
    icon: ClipboardCheck,
  },
  {
    key: 'preparing',
    canonicals: ['PREPARING'],
    titleUz: 'Tayyorlanmoqda',
    titleRu: 'Собирается',
    descUz: 'Buyurtmangiz tayyorlanmoqda. Mahsulotlar yig‘ilib, tekshirilmoqda.',
    descRu: 'Ваш заказ готовится. Товары собираются и проверяются.',
    icon: Package,
  },
  {
    key: 'ready',
    canonicals: ['READY', 'READY_FOR_COURIER'],
    titleUz: 'Tayyor',
    titleRu: 'Готов',
    descUz: 'Buyurtmangiz tayyor. Kuryerga topshirish kutilmoqda.',
    descRu: 'Ваш заказ готов. Ожидается передача курьеру.',
    icon: CheckCircle2,
  },
  {
    key: 'courier_assigned',
    canonicals: ['ASSIGNED_TO_COURIER', 'COURIER_ACCEPTED', 'COURIER_GOING_TO_STORE', 'COURIER_ARRIVED_AT_STORE'],
    titleUz: 'Kuryer tayinlandi',
    titleRu: 'Курьер назначен',
    descUz: 'Buyurtmangiz uchun kuryer tayinlandi.',
    descRu: 'Для вашего заказа назначен курьер.',
    icon: Truck,
  },
  {
    key: 'on_the_way',
    canonicals: ['PICKUP_CONFIRMED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ON_THE_WAY', 'DELIVERING'],
    titleUz: 'Kuryer yo‘lda',
    titleRu: 'Курьер в пути',
    descUz: 'Kuryeringiz yo‘lda. Yetib kelish vaqti muntazam yangilanadi.',
    descRu: 'Ваш курьер в пути. Время прибытия регулярно обновляется.',
    icon: Truck,
  },
  {
    key: 'delivered',
    canonicals: ['DELIVERED', 'COMPLETED'],
    titleUz: 'Yetkazildi',
    titleRu: 'Доставлен',
    descUz: 'Buyurtmangiz muvaffaqiyatli yetkazildi. SAHAR.UZ’ni tanlaganingiz uchun rahmat!',
    descRu: 'Ваш заказ успешно доставлен. Спасибо, что выбрали SAHAR.UZ!',
    icon: CheckCircle2,
  },
];

export const OrderTracker: React.FC<OrderTrackerProps> = ({
  order: initialOrder,
  language = 'uz',
  compact = false,
  onOrderUpdated,
}) => {
  const { cleanSupportPhone } = useSupportPhone();
  const [currentOrder, setCurrentOrder] = useState<Order>(initialOrder);
  const [isDetailsExpanded, setIsDetailsExpanded] = useState(false);
  const [isRealtimeActive, setIsRealtimeActive] = useState(false);

  // Sync internal state if prop updates
  useEffect(() => {
    setCurrentOrder(initialOrder);
  }, [initialOrder]);

  // Real-time synchronization via SSE & WebSocket (Section 5)
  useEffect(() => {
    if (!currentOrder?.id || ['CANCELLED','DELIVERED','COMPLETED','REFUNDED'].includes(toCanonicalStatus(currentOrder.status))) return;
    let polling = false;
    setIsRealtimeActive(false);

    let sse: EventSource | null = null;
    let ws: WebSocket | null = null;
    let isMounted = true;

    let latest = currentOrder;
    const acceptUpdate = (next?: Order) => {
      if (!isMounted || !next?.status || next.id !== latest.id) return;
      const statusChanged = next.status !== latest.status;
      const fields = ['payment_status','paymentStatus','paid_at','estimatedDeliveryTime', 'deliveryTimeSlot', 'deliverySlotLabel',
        'courier_phone', 'assigned_courier_phone', 'courierPhone', 'courier_name', 'courierName'] as const;
      if (!statusChanged && !fields.some(k => k in next && Reflect.get(next,k) !== Reflect.get(latest,k))) return;
      if (statusChanged) haptic.notification('success');
      latest = { ...latest, ...next };
      setCurrentOrder(latest);
      onOrderUpdated?.(latest);
    };

    // 1. Authenticated customer-scoped Server-Sent Events listener (strict order isolation)
    try {
      const sseParams = new URLSearchParams();
      sseParams.set('orderId', currentOrder.id);
      const custToken = authService.getCustomerToken();
      if (custToken) sseParams.set('customerToken', custToken);
      const tgInitData = (window as any).Telegram?.WebApp?.initData;
      if (typeof tgInitData === 'string' && tgInitData.trim()) {
        sseParams.set('initData', tgInitData.trim());
      }
      sse = new EventSource(`/api/realtime/orders?${sseParams.toString()}`);
      sse.onopen = () => {
        if (isMounted) setIsRealtimeActive(true);
      };
      sse.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          acceptUpdate(data.order);
        } catch {
          // Ignore parse errors
        }
      };
      sse.onerror = () => {
        if (isMounted) setIsRealtimeActive(false);
      };
    } catch {
      // Ignore SSE init errors
    }

    // 2. WebSocket listener fallback
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/tracking`);
      ws.onopen = () => {
        ws?.send(
          JSON.stringify({
            type: 'subscribe_order',
            orderId: currentOrder.id,
          })
        );
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'order_status_updated' || msg.type === 'status_update') {
            acceptUpdate(msg.order);
          }
        } catch {}
      };
    } catch {}

    // 3. Fast fallback polling every 6 seconds if status is active
    const activeCanon = toCanonicalStatus(currentOrder.status);
    const isCompleted = activeCanon === 'DELIVERED' || activeCanon === 'COMPLETED' || activeCanon === 'CANCELLED';

    let intervalId: any = null;
    if (!isCompleted) {
      intervalId = setInterval(async () => {
        if (!isMounted || document.hidden || polling) return;
        polling = true;
        const atStart = latest;
        try {
          const tgInitData = (window as any).Telegram?.WebApp?.initData || '';
          const res = await fetch(`/api/orders/${encodeURIComponent(currentOrder.id)}`, {
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              ...authService.getCustomerAuthHeaders(),
              ...telegramService.getInitDataHeaders(tgInitData),
            },
          });
          if (res.ok) {
            const data = await res.json();
            const fetched = data.order || data;
            if (latest === atStart) acceptUpdate(fetched);
          }
        } catch {} finally { polling = false; }
      }, 6000);
    }

    return () => {
      isMounted = false;
      if (sse) sse.close();
      if (ws) ws.close();
      if (intervalId) clearInterval(intervalId);
    };
  }, [currentOrder.id, currentOrder.status]);

  const canonStatus = toCanonicalStatus(currentOrder.status);
  const statusDisplay = getOrderStatusDisplay(currentOrder.status);
  const isCancelled = canonStatus === 'CANCELLED';
  const isException = canonStatus === 'EXCEPTION';

  // Map canonical status to vertical timeline index (0 to 6)
  const activeTimelineIndex = useMemo(() => {
    switch (canonStatus) {
      case 'NEW':
        return 0; // pending
      case 'ACCEPTED':
        return 1; // accepted
      case 'PREPARING':
        return 2; // preparing
      case 'READY':
      case 'READY_FOR_COURIER':
        return 3; // ready
      case 'ASSIGNED_TO_COURIER':
      case 'COURIER_ACCEPTED':
      case 'COURIER_GOING_TO_STORE':
      case 'COURIER_ARRIVED_AT_STORE':
        return 4; // courier_assigned
      case 'PICKUP_CONFIRMED':
      case 'PICKED_UP':
      case 'OUT_FOR_DELIVERY':
      case 'ON_THE_WAY':
      case 'DELIVERING':
        return 5; // on_the_way
      case 'DELIVERED':
      case 'COMPLETED':
        return 6; // delivered
      default:
        return 0;
    }
  }, [canonStatus]);

  // Format currency
  const formatMoney = (val?: number) => {
    return Math.round(val || 0).toLocaleString('uz-UZ').replace(/,/g, ' ');
  };

  const statusTime = currentOrder.status_changed_at || currentOrder.updated_at || currentOrder.created_at;

  const phone = String(currentOrder.courier_phone || currentOrder.assigned_courier_phone || (currentOrder as any).courierPhone || '').replace(/[\s()-]/g, '');
  const courierPhone = /^\+?\d{7,15}$/.test(phone) ? phone : undefined;
  const courierName = (currentOrder as any).courier_name || (currentOrder as any).courierName;
  const isCourierAssignedOrOnTheWay = activeTimelineIndex >= 4 && activeTimelineIndex < 6;

  return (
    <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-stone-800 shadow-sm space-y-4 transition-all">
      {/* 1. Top Hero Card: Current Authoritative Status & Time */}
      <div
        className={`p-4 rounded-2xl border ${statusDisplay.badgeBg} ${statusDisplay.badgeBorder} relative overflow-hidden transition-all`}
      >
        <div className="flex items-start justify-between gap-3 relative z-10">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-sm"
              style={{ backgroundColor: statusDisplay.accentColor, color: '#ffffff' }}
            >
              {isCancelled ? (
                <AlertCircle className="w-5 h-5 stroke-[2.4]" />
              ) : activeTimelineIndex === 6 ? (
                <CheckCircle2 className="w-5 h-5 stroke-[2.4]" />
              ) : (
                <Clock className="w-5 h-5 stroke-[2.4]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 aria-live="polite" className="font-heading font-black text-sm sm:text-base text-slate-900 dark:text-white tracking-tight">
                  {language === 'uz' ? statusDisplay.labelUz : statusDisplay.labelRu}
                </h3>
                {isRealtimeActive && !isCancelled && !isException && canonStatus !== 'REFUNDED' && activeTimelineIndex < 6 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/80 dark:bg-stone-800 text-slate-700 dark:text-stone-300 border border-slate-200 dark:border-stone-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 motion-safe:animate-pulse" />
                    <span>{language === 'uz' ? 'Jonli' : 'Онлайн'}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-stone-300 font-medium mt-1 leading-relaxed">
                {language === 'uz' ? statusDisplay.descriptionUz : statusDisplay.descriptionRu}
              </p>
              {statusTime && (
                <p className="text-[10px] text-slate-400 dark:text-stone-500 font-mono mt-1.5 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{formatTashkentDateTime(statusTime)}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cancelled / Exception Warning Banners */}
      {isCancelled && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold">Buyurtma bekor qilingan</p>
            <p className="text-[11px] text-rose-600 dark:text-rose-300 mt-0.5">
              To‘lov qaytarilishi yoki boshqa savollar bo‘lsa, iltimos qo‘llab-quvvatlash xizmatiga murojaat qiling.
            </p>
          </div>
        </div>
      )}

      {isException && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold">Operator aralashuvi kutilmoqda</p>
            <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
              Buyurtma bilan bog‘liq maxsus holat yuz berdi. Tez orada operatorimiz siz bilan bog‘lanadi.
            </p>
          </div>
        </div>
      )}

      {/* 3. Professional Vertical Timeline (Section 11.3) */}
      {!isCancelled && !isException && canonStatus !== 'REFUNDED' && (
        <div className="py-2 px-1 space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400 dark:text-stone-500 mb-3 px-1">
            {language === 'uz' ? 'Buyurtma bosqichlari' : 'Этапы заказа'}
          </div>

          <div className="relative pl-6 space-y-5">
            {/* Vertical Guide Line */}
            <div className="absolute left-2.75 top-3 bottom-3 w-0.5 bg-slate-200 dark:bg-stone-700" />

            {TIMELINE_STEPS.map((step, idx) => {
              const isCompleted = idx < activeTimelineIndex;
              const isCurrent = idx === activeTimelineIndex;
              const isUpcoming = idx > activeTimelineIndex;
              const stepNodeColor = isCompleted
                ? 'bg-emerald-600 text-white shadow-xs'
                : isCurrent
                ? idx === 0
                  ? 'bg-amber-500 text-white ring-4 ring-amber-100 dark:ring-amber-950/60 shadow-md scale-110'
                  : idx === 1 || idx === 2
                  ? 'bg-blue-600 text-white ring-4 ring-blue-100 dark:ring-blue-950/60 shadow-md scale-110'
                  : idx === 3
                  ? 'bg-teal-600 text-white ring-4 ring-teal-100 dark:ring-teal-950/60 shadow-md scale-110'
                  : idx === 4 || idx === 5
                  ? 'bg-purple-600 text-white ring-4 ring-purple-100 dark:ring-purple-950/60 shadow-md scale-110'
                  : 'bg-emerald-600 text-white ring-4 ring-emerald-100 dark:ring-emerald-950/60 shadow-md scale-110'
                : 'bg-white dark:bg-stone-800 border-2 border-slate-300 dark:border-stone-700 text-slate-400';

              const stepTextColor = !isCurrent
                ? isCompleted
                  ? 'text-slate-900 dark:text-stone-100'
                  : 'text-slate-400 dark:text-stone-600'
                : idx === 0
                ? 'text-amber-600 dark:text-amber-400 font-black'
                : idx === 1 || idx === 2
                ? 'text-blue-600 dark:text-blue-400 font-black'
                : idx === 3
                ? 'text-teal-600 dark:text-teal-400 font-black'
                : idx === 4 || idx === 5
                ? 'text-purple-600 dark:text-purple-400 font-black'
                : 'text-emerald-600 dark:text-emerald-400 font-black';

              const StepIcon = step.icon;
              return (
                <div key={step.key} className="relative flex items-start gap-3 group">
                  {/* Step Node */}
                  <div
                    key={isCurrent ? canonStatus : idx} aria-current={isCurrent ? 'step' : undefined}
                    className={`absolute -left-6 w-6 h-6 rounded-full flex items-center justify-center motion-safe:transition-all duration-300 z-10 ${stepNodeColor}`}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="w-3.5 h-3.5 stroke-[2.6]" />
                    ) : (
                      <StepIcon className="w-3 h-3 stroke-[2.2]" />
                    )}
                  </div>

                  {/* Step Content */}
                  <div className="min-w-0 flex-1 pl-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs font-bold transition-colors ${stepTextColor}`}>
                        {language === 'uz' ? step.titleUz : step.titleRu}
                      </p>
                      {isCurrent && (
                        <span className={`text-[10px] font-black animate-pulse ${stepTextColor}`}>
                          Joriy bosqich
                        </span>
                      )}
                      {isCompleted && (
                        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                          ✓ Bajarildi
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[11px] mt-0.5 leading-relaxed ${
                        isCurrent
                          ? 'text-slate-700 dark:text-stone-300 font-medium'
                          : isCompleted
                          ? 'text-slate-500 dark:text-stone-400'
                          : 'text-slate-400 dark:text-stone-600'
                      }`}
                    >
                      {language === 'uz' ? step.descUz : step.descRu}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Collapsible Order Content & Details Card */}
      <div className="pt-2 border-t border-slate-200/80 dark:border-stone-800">
        <button
          type="button"
          onClick={() => {
            haptic.selection();
            setIsDetailsExpanded(!isDetailsExpanded);
          }}
          className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-stone-800/60 hover:bg-slate-100 dark:hover:bg-stone-800 border border-slate-200/80 dark:border-stone-700 text-xs font-bold text-slate-800 dark:text-stone-200 cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-red-600" />
            <span>Buyurtma tarkibi va tafsilotlari</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-slate-900 dark:text-white font-black">
              {formatMoney(currentOrder.total)} so‘m
            </span>
            {isDetailsExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </div>
        </button>

        {isDetailsExpanded && (
          <div className="p-3.5 mt-2 rounded-2xl bg-slate-50/70 dark:bg-stone-800/40 border border-slate-200/60 dark:border-stone-800 space-y-3 animate-in fade-in duration-150">
            {/* Products List */}
            <div className="space-y-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                Mahsulotlar
              </span>
              <div className="divide-y divide-slate-200/60 dark:divide-stone-700/60">
                {(currentOrder.items || []).map((it, i) => (
                  <div key={i} className="py-1.5 flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-stone-300 font-medium truncate pr-2">
                      {it.nameUz || it.product_name_snapshot || 'Mahsulot'} × {it.quantity} {it.unit || 'dona'}
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                      {formatMoney(it.subtotal || it.total || (it.price * it.quantity))} so‘m
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Address Snapshot */}
            <div className="pt-2 border-t border-slate-200/60 dark:divide-stone-700/60">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 block mb-1">
                Yetkazib berish manzili
              </span>
              <p className="text-xs text-slate-700 dark:text-stone-300 flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                <span>
                  {(currentOrder as any).delivery_address_snapshot?.full_address ||
                    (currentOrder as any).destination_address ||
                    (currentOrder as any).full_address ||
                    'Manzil ko‘rsatilmagan'}
                </span>
              </p>
            </div>

            {/* Totals Breakdown */}
            <div className="pt-2 border-t border-slate-200/60 dark:divide-stone-700/60 space-y-1 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Mahsulotlar:</span>
                <span className="font-mono">{formatMoney(currentOrder.subtotal)} so‘m</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Yetkazib berish:</span>
                <span className="font-mono">
                  {currentOrder.delivery_fee ? `${formatMoney(currentOrder.delivery_fee)} so‘m` : 'Bepul'}
                </span>
              </div>
              {Boolean(currentOrder.discount_amount) && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Chegirma:</span>
                  <span className="font-mono">-{formatMoney(currentOrder.discount_amount)} so‘m</span>
                </div>
              )}
              <div className="flex justify-between text-slate-900 dark:text-white font-black text-sm pt-1 border-t border-slate-200 dark:border-stone-700">
                <span>Jami to‘lov:</span>
                <span className="font-mono text-red-600">{formatMoney(currentOrder.total)} so‘m</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Contact Buttons (Section 11.3 - Store, Courier, Support) */}
      <div className="pt-2 flex items-center gap-2 flex-wrap">
        {/* Call Store Button */}
        <a
          href={`tel:${cleanSupportPhone}`}
          className="flex-1 min-w-[130px] min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-98 dark:bg-stone-800 dark:hover:bg-stone-700 text-slate-800 dark:text-stone-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all text-center"
        >
          <Store className="w-4 h-4 text-slate-600 dark:text-stone-300" />
          <span>{language === 'uz' ? 'Do‘konga qo‘ng‘iroq' : 'Позвонить в магазин'}</span>
        </a>

        {/* Call Courier Button (only when courier is assigned or in transit) */}
        {isCourierAssignedOrOnTheWay && courierPhone && (
          <a
            href={`tel:${courierPhone}`}
            className="flex-1 min-w-[130px] min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-xs text-center"
          >
            <Phone className="w-4 h-4" />
            <span>Kuryerga qo‘ng‘iroq</span>
          </a>
        )}

        {/* Report Issue Button */}
        <a
          href="https://t.me/sahar_support"
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-98 dark:bg-stone-800 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-400 text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
          title="Muammo haqida xabar berish"
        >
          <HelpCircle className="w-4 h-4 text-amber-500" />
          <span className="hidden sm:inline">Muammo bormi?</span>
        </a>
      </div>
    </div>
  );
};
