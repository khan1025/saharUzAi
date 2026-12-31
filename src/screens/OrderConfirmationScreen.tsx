import { paymentLabel } from '../utils/paymentLabel';
import { exactOrder } from '../utils/storeBasket';
import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { formatUnit, formatOrderStatus } from '../i18n/translations';
import { toCanonicalStatus } from '../types';
import {
  CheckCircle2,
  Package,
  MapPin,
  Clock,
  Send,
  ArrowRight,
  Home,
  ShieldCheck,
  Truck,
  PhoneCall,
  Sparkles,
  Compass,
  Phone,
  CreditCard,
  Banknote,
  Store,
  AlertTriangle,
  RotateCcw,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { MapNavigationModal } from '../components/common/MapNavigationModal';
import { DeliveryTrackingMap } from '../components/order/DeliveryTrackingMap';
import { OrderTracker } from '../components/orders/OrderTracker';
import { db } from '../services/database';
import { useSupportPhone } from '../hooks/useSupportPhone';

type ScreenLifecycleState =
  | { status: 'loading' }
  | { status: 'success'; order: any }
  | { status: 'not_found' }
  | { status: 'error'; message: string }
  | { status: 'unauthorized' };

export const OrderConfirmationScreen: React.FC = () => {
  const {
    orders,
    screenParams,
    navigate,
    formatMoney,
    language,
    openTelegramBot,
    customer,
    t,
    fetchOrderById,
  } = useApp();

  const { supportPhone, cleanSupportPhone } = useSupportPhone();
  const ownOrders = useMemo(() => orders.filter(o =>
    (customer.id && (o.customer_id || o.customerId) === customer.id) ||
    (customer.telegram_user_id && String(o.telegram_user_id) === String(customer.telegram_user_id))
  ), [customer.id, customer.telegram_user_id, orders]);
  const [showMapModal, setShowMapModal] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  // Extract order identifier from screenParams or URL
  const targetId = React.useMemo(() => {
    const raw =
      screenParams?.orderId ||
      screenParams?.id ||
      screenParams?.orderNumber ||
      screenParams?.order_number ||
      (typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('orderId') ||
          new URLSearchParams(window.location.search).get('order_id') ||
          new URLSearchParams(window.location.search).get('id') ||
          new URLSearchParams(window.location.search).get('orderNumber') ||
          new URLSearchParams(window.location.search).get('num')
        : '');
    if (!raw) return '';
    let cleaned = String(raw).trim();
    try {
      cleaned = decodeURIComponent(cleaned).trim();
    } catch {}
    return cleaned.replace(/^(?:[#№]|no\.?)\s*/i, '').trim();
  }, [screenParams]);

  // Initial instant synchronous resolution if order already exists in memory or local DB
  const [lifecycle, setLifecycle] = useState<ScreenLifecycleState>(() => {
    if (targetId) {
      const existing = exactOrder(ownOrders,targetId);
      if (existing) {
        return { status: 'success', order: existing };
      }
      return { status: 'loading' };
    }
    if (ownOrders.length > 0) {
      return { status: 'success', order: ownOrders[0] };
    }
    return { status: 'loading' };
  });

  const memoryOrder = targetId ? exactOrder(ownOrders, targetId) : ownOrders[0];

  // Asynchronous network synchronization with timeout safeguard
  useEffect(() => {
    let isCancelled = false;

    if (memoryOrder) {
      setLifecycle({ status: 'success', order: memoryOrder });
      return;
    }

    setLifecycle({ status: 'loading' });

    // Strict 6.5s timeout safeguard against infinite spinners
    const timeoutTimer = setTimeout(() => {
      if (!isCancelled) {
        setLifecycle((prev) => {
          if (prev.status === 'loading') {
            return {
              status: 'error',
              message: language === 'uz'
                ? 'Serverdan javob kutish vaqti tugadi (Timeout). Iltimos, qayta urinib ko‘ring.'
                : 'Время ожидания ответа сервера истекло. Пожалуйста, попробуйте еще раз.',
            };
          }
          return prev;
        });
      }
    }, 6500);

    const lookupTarget = targetId;
    if (!lookupTarget) {
      clearTimeout(timeoutTimer);
      setLifecycle({ status: 'not_found' });
      return;
    }

    fetchOrderById(lookupTarget)
      .then((order) => {
        if (isCancelled) return;
        clearTimeout(timeoutTimer);
        if (order) {
          setLifecycle({ status: 'success', order });
        } else {
          setLifecycle({ status: 'not_found' });
        }
      })
      .catch((err: any) => {
        if (isCancelled) return;
        clearTimeout(timeoutTimer);
        if (err?.message === 'UNAUTHORIZED') {
          setLifecycle({ status: 'unauthorized' });
        } else {
          setLifecycle({
            status: 'error',
            message: err?.message || (language === 'uz' ? 'Tarmoqda xatolik yuz berdi' : 'Ошибка сети'),
          });
        }
      });

    return () => {
      isCancelled = true;
      clearTimeout(timeoutTimer);
    };
  }, [targetId, retryNonce, fetchOrderById, memoryOrder, language]);

  // 1. LOADING STATE (Guaranteed to terminate, never hangs forever)
  if (lifecycle.status === 'loading') {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header
          title={language === 'uz' ? 'Buyurtma holati' : 'Статус заказа'}
          showBack={true}
          showSearch={false}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-sm mx-auto my-auto">
          <div className="w-12 h-12 border-3 border-red-600 border-t-transparent rounded-full animate-spin"></div>
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-stone-900">
              {language === 'uz' ? 'Buyurtma ma’lumotlari yuklanmoqda...' : 'Загрузка данных заказа...'}
            </h3>
            <p className="text-xs text-stone-500 font-medium">
              {language === 'uz'
                ? 'Iltimos kuting, tizim buyurtma holatini tekshirmoqda'
                : 'Пожалуйста подождите, система проверяет статус заказа'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 2. NOT FOUND STATE
  if (lifecycle.status === 'not_found') {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header
          title={language === 'uz' ? 'Buyurtma topilmadi' : 'Заказ не найден'}
          showBack={true}
          showSearch={false}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-sm mx-auto my-auto">
          <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto shadow-inner border border-amber-200">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black font-heading text-stone-900">
              {language === 'uz' ? 'Buyurtma topilmadi' : 'Заказ не найден'}
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              {targetId
                ? (() => {
                    const cleanNum = targetId.match(/shr-(\d+)/i) ? `SHR-${targetId.match(/shr-(\d+)/i)![1]}` : targetId;
                    return language === 'uz'
                      ? `№ ${cleanNum} raqamli buyurtma tizimda topilmadi. Raqam to‘g‘riligini tekshiring yoki Buyurtmalarim bo‘limidan ko‘ring.`
                      : `Заказ с номером № ${cleanNum} не найден в системе. Проверьте правильность номера или перейдите в Мои заказы.`;
                  })()
                : language === 'uz'
                ? 'Buyurtma topilmadi yoki hali rasmiylashtirilmagan.'
                : 'Заказ не найден или еще не оформлен.'}
            </p>
          </div>
          <div className="w-full flex flex-col gap-2 pt-2">
            <button
              onClick={() => navigate('orders')}
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20 active:scale-95 transition-all cursor-pointer"
            >
              {t('viewMyOrdersBtn')}
            </button>
            <button
              onClick={() => navigate('home')}
              className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold active:scale-95 transition-all cursor-pointer"
            >
              {t('backToHomeBtn')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. UNAUTHORIZED STATE (403)
  if (lifecycle.status === 'unauthorized') {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header
          title={language === 'uz' ? 'Kirish taqiqlangan' : 'Доступ запрещен'}
          showBack={true}
          showSearch={false}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-sm mx-auto my-auto">
          <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto shadow-inner border border-red-200">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black font-heading text-stone-900">
              {language === 'uz' ? 'Ruxsat yo‘q' : 'Доступ ограничен'}
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              {language === 'uz'
                ? 'Ushbu buyurtma boshqa mijozga tegishli bo‘lgani sababli uni ko‘rishga ruxsat berilmagan.'
                : 'Этот заказ принадлежит другому клиенту, поэтому доступ ограничен.'}
            </p>
          </div>
          <div className="w-full flex flex-col gap-2 pt-2">
            <button
              onClick={() => navigate('orders')}
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20 active:scale-95 transition-all cursor-pointer"
            >
              {t('viewMyOrdersBtn')}
            </button>
            <button
              onClick={() => navigate('home')}
              className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold active:scale-95 transition-all cursor-pointer"
            >
              {t('backToHomeBtn')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. ERROR STATE (Network disconnect, 500, or timeout - with active Retry button)
  if (lifecycle.status === 'error') {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header
          title={language === 'uz' ? 'Ulanishda xatolik' : 'Ошибка соединения'}
          showBack={true}
          showSearch={false}
        />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-sm mx-auto my-auto">
          <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto shadow-inner border border-red-200">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black font-heading text-stone-900">
              {language === 'uz' ? 'Aloqa uzildi yoki xatolik yuz berdi' : 'Ошибка соединения'}
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              {lifecycle.message || (language === 'uz'
                ? 'Server bilan bog‘lanishda muammo yuz berdi. Internet aloqangizni tekshirib qayta urinib ko‘ring.'
                : 'Возникла проблема при подключении к серверу. Проверьте интернет и повторите попытку.')}
            </p>
          </div>
          <div className="w-full flex flex-col gap-2 pt-2">
            <button
              onClick={() => setRetryNonce((v) => v + 1)}
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20 active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{language === 'uz' ? 'Qayta urinish' : 'Повторить'}</span>
            </button>
            <button
              onClick={() => navigate('home')}
              className="w-full py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold active:scale-95 transition-all cursor-pointer"
            >
              {t('backToHomeBtn')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. SUCCESS STATE: Order loaded!
  const currentOrder = lifecycle.order;

  // Safe property resolution with bulletproof fallbacks
  const orderNumber =
    currentOrder.orderNumber ||
    currentOrder.order_number ||
    `SHR-${currentOrder.id || '10001'}`;

  const isPickup =
    currentOrder.deliveryType === 'PICKUP' ||
    (currentOrder as any).delivery_type === 'PICKUP' ||
    currentOrder.deliveryMethod === 'pickup' ||
    currentOrder.delivery_method === 'pickup';

  const address =
    currentOrder.deliveryAddress ||
    currentOrder.delivery_address ||
    (currentOrder.address_id ? db.getAddressById(currentOrder.address_id) : null);

  const city = address?.city || 'Toshkent shahri';
  const street = address?.street || 'Markaziy ko‘cha';
  const house = address?.house || '1';
  const apartment = address?.apartment ? `, xonadon ${address.apartment}` : '';
  const landmark = address?.landmark ? ` (Mo‘ljal: ${address.landmark})` : '';
  const formattedAddress = `${city}, ${street}, ${house}${apartment}${landmark}`;



  const recipientCustomerPhone =
    currentOrder.customerPhone ||
    currentOrder.customer?.phone ||
    customer?.phone ||
    '';

  const canon = toCanonicalStatus(currentOrder.status);
  const placed = screenParams?.placedNow === true && !['CANCELLED','EXCEPTION','REFUNDED'].includes(canon);
  const deliveryTime = currentOrder.estimatedDeliveryTime || currentOrder.deliveryTimeSlot ||
    currentOrder.deliverySlotLabel || (language === 'uz' ? 'Vaqt aniqlanmoqda' : 'Время уточняется');

  const method = String(currentOrder.payment_method || currentOrder.paymentMethod || '').toLowerCase();
  const online = ['click','payme','xazna','paynet'].includes(method);
  const paymentMethodDisplay = online ? method.toUpperCase() : method.includes('card')
    ? (language === 'uz' ? 'Kuryer terminalida' : 'Картой у курьера')
    : (language === 'uz' ? 'Naqd pulda' : 'Наличными');
  const paymentState = currentOrder.payment_status || currentOrder.paymentStatus;

  const statusObj = formatOrderStatus(currentOrder.status || 'Yangi', language);
  const items = Array.isArray(currentOrder.items) ? currentOrder.items : [];

  return (
    <div className="flex-1 flex flex-col pb-28">
      <Header
        title={language === 'uz' ? `Buyurtma #${orderNumber}` : `Заказ #${orderNumber}`}
        showBack={true}
        showSearch={false}
      />

      <main className="flex-1 px-4 py-4 space-y-4 max-w-lg mx-auto w-full">
        {/* Success Card */}
        <div className="bg-white rounded-3xl p-5 border border-stone-200 shadow-sm text-center space-y-3 relative overflow-hidden">
          {placed && <div className="sahar-confirm w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-inner border border-emerald-200 animate-in zoom-in-50 duration-300">
            <CheckCircle2 className="w-9 h-9 stroke-[2.5]" />
          </div>}

          <div className="space-y-1">
            <div className="inline-block bg-red-50 text-red-700 text-xs font-extrabold px-3 py-1 rounded-full border border-red-200">
              № {orderNumber}
            </div>
            <h2 className="text-xl font-black font-heading text-stone-900">
              {placed ? t('orderConfirmedTitle') + '!' : statusObj.label}
            </h2>
            <p className="text-xs text-stone-500 max-w-xs mx-auto">
              {placed ? t('orderPlacedSuccessMsg') : null}
            </p>
          </div>

          {/* Status Badge */}
          <div className="pt-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${statusObj.bg} ${statusObj.color}`}
            >
              <span className="w-2 h-2 rounded-full bg-current" />
              <span>{statusObj.label}</span>
            </span>
          </div>
        </div>

        {/* 4-Step Order Status Timeline matching Reference Screen 6 */}
        <OrderTracker key={currentOrder.id} order={currentOrder} language={language}
          onOrderUpdated={order => setLifecycle(prev => prev.status === 'success' && prev.order.id === order.id
            ? {status:'success', order:{...prev.order, ...order}} : prev)} />

        {/* Interactive Delivery Route Map & Courier Status (Only rendered when courier is on the way with active delivery) */}
        {(() => {
          const canon = toCanonicalStatus(currentOrder.status);
          const isOnTheWay =
            canon === 'OUT_FOR_DELIVERY' ||
            canon === 'ON_THE_WAY' ||
            canon === 'DELIVERING' ||
            canon === 'PICKED_UP';
          return isOnTheWay ? (
            <DeliveryTrackingMap
              order={currentOrder}
              customerAddress={formattedAddress}
            />
          ) : null;
        })()}

        {/* Telegram Bot Notification Pill */}
        <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 flex items-start gap-3 shadow-2xs">
          <div className="w-9 h-9 rounded-xl bg-[#0088cc] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Send className="w-4 h-4 -translate-x-0.5 translate-y-0.5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-extrabold text-sky-950 flex items-center gap-1">
              <span>Telegram Bot: @SaharUz_bot</span>
            </div>
            <p className="text-[11px] text-sky-800 mt-0.5 leading-tight">
              {language === 'uz'
                ? 'Buyurtma tafsilotlari va kuryer holati @SaharUz_bot orqali yuborildi.'
                : 'Детали заказа и статус курьера отправлены через бота @SaharUz_bot.'}
            </p>
            <button
              onClick={openTelegramBot}
              className="mt-2 text-xs font-bold text-[#0088cc] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>{language === 'uz' ? 'Botda ko‘rish' : 'Открыть в боте'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Delivery Details Card */}
        <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-heading font-extrabold text-xs text-stone-900 uppercase tracking-wider">
              {t('deliveryDetails')}
            </h3>
            <button
              type="button"
              onClick={() => setShowMapModal(true)}
              className="text-xs font-bold text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Xaritada ko‘rish</span>
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            {/* Address or Pickup Branch */}
            <div className="flex items-start gap-2.5 text-stone-700">
              {isPickup ? (
                <Store className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <MapPin className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-bold text-stone-900">
                  {isPickup
                    ? `${currentOrder.pickupBranchName || 'Sahar.uz Filiali'} (${currentOrder.pickupBranchAddress || 'Toshkent sh.'})`
                    : formattedAddress}
                </div>
                <div className="text-[10px] text-stone-400">
                  {isPickup ? 'Olib ketish manzili (Filial)' : 'Yetkazib berish manzili'}
                </div>
              </div>
            </div>

            {/* Estimated Delivery Time */}
            <div className="flex items-center gap-2.5 text-stone-700">
              <Clock className="w-4 h-4 text-amber-500 shrink-0" />
              <div>
                <span className="font-bold text-stone-900">{deliveryTime}</span>
                <span className="text-[10px] text-stone-400 block">Kutilayotgan yetkazish vaqti</span>
              </div>
            </div>

            {/* Store Support & Contact Phone */}
            <div className="flex items-center gap-2.5 text-stone-700">
              <PhoneCall className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <a
                    href={`tel:${cleanSupportPhone}`}
                    className="font-bold text-stone-900 font-mono hover:text-red-600 transition-colors"
                  >
                    {supportPhone}
                  </a>
                  <a
                    href={`tel:${cleanSupportPhone}`}
                    className="px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 rounded-md border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors"
                  >
                    {language === 'uz' ? 'Qo‘ng‘iroq' : 'Позвонить'}
                  </a>
                </div>
                <span className="text-[10px] text-stone-400 block">
                  {language === 'uz' ? 'Bog‘lanish telefoni' : 'Телефон для связи'}
                </span>
              </div>
            </div>

            {/* Recipient Customer Phone */}
            <div className="flex items-center gap-2.5 text-stone-700">
              <Phone className="w-4 h-4 text-sky-600 shrink-0" />
              <div>
                <span className="font-bold text-stone-900 font-mono">
                  {recipientCustomerPhone || (language === 'uz' ? 'Kiritilmagan' : 'Не указан')}
                </span>
                <span className="text-[10px] text-stone-400 block">
                  {language === 'uz' ? 'Qabul qiluvchi (mijoz) telefoni' : 'Телефон получателя (клиента)'}
                </span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="flex items-center gap-2.5 text-stone-700">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <div>
                <span className="font-bold text-stone-900">{paymentMethodDisplay}</span>
                <span role="status" className="text-xs text-stone-600 block">
                  {online || String(paymentState).toUpperCase() === 'PAID'
                    ? paymentLabel(paymentState,language === 'uz')
                    : language === 'uz' ? 'Qabul qilganda to‘lash' : 'Оплата при получении'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Items List */}
        {items.length > 0 && (
          <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs space-y-3">
            <h3 className="font-heading font-extrabold text-xs text-stone-900 uppercase tracking-wider">
              {t('orderedItems')} ({items.length})
            </h3>

            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {items.map((item, idx) => {
                const name =
                  language === 'uz'
                    ? item.nameUz || (item as any).name_uz || 'Mahsulot'
                    : item.nameRu || (item as any).name_ru || 'Товар';
                const unit = formatUnit(item.unit || 'dona', language);
                return (
                  <div
                    key={item.id || idx}
                    className="flex items-center justify-between text-xs text-stone-800"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt=""
                          className="w-7 h-7 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                          <Package className="w-4 h-4 text-stone-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-bold truncate max-w-[170px]">{name}</div>
                        <div className="text-[10px] text-stone-400">
                          {item.quantity} {unit} × {formatMoney(item.price)}
                        </div>
                      </div>
                    </div>
                    <span className="font-extrabold text-stone-900">
                      {formatMoney(item.total || item.price * item.quantity)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-2.5 border-t border-stone-200 flex items-center justify-between text-sm font-black text-stone-900">
              <span className="font-heading">{t('total')}</span>
              <span className="text-red-600 font-heading text-base">
                {formatMoney(currentOrder?.total ?? 0)}
              </span>
            </div>
          </div>
        )}

        {/* Support Help Card matching Reference Screen 6 */}
        <div className="bg-stone-50 dark:bg-stone-850 rounded-2xl p-3.5 border border-stone-200/80 dark:border-stone-800 flex items-center justify-between text-xs shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-100 dark:bg-red-950/60 text-red-600 flex items-center justify-center shrink-0 shadow-xs">
              <PhoneCall className="w-4 h-4" />
            </div>
            <div>
              <div className="font-extrabold text-stone-900 dark:text-white">
                {language === 'uz' ? 'Yordam kerakmi?' : 'Нужна помощь?'}
              </div>
              <div className="text-[10px] text-stone-500 dark:text-stone-400 font-medium flex items-center gap-1.5">
                <span>{language === 'uz' ? 'Qo‘llab-quvvatlash:' : 'Поддержка:'}</span>
                <span className="font-bold font-mono text-stone-700 dark:text-stone-300">{supportPhone}</span>
              </div>
            </div>
          </div>
          <a
            href={`tel:${cleanSupportPhone}`}
            className="px-3.5 py-1.5 bg-white dark:bg-stone-800 hover:bg-stone-100 text-red-600 font-bold text-xs rounded-xl border border-stone-200 dark:border-stone-700 shadow-2xs active:scale-95 transition-all flex items-center gap-1"
            title={`${language === 'uz' ? 'Qo‘ng‘iroq qilish' : 'Позвонить'}: ${supportPhone}`}
          >
            <Phone className="w-3 h-3" />
            <span>{language === 'uz' ? 'Qo‘ng‘iroq' : 'Позвонить'}</span>
          </a>
        </div>

        {/* Action Buttons: Requirements: My Orders + Home */}
        <div className="space-y-2 pt-2">
          <button
            id="view-my-orders-btn"
            onClick={() => navigate('orders')}
            className="w-full py-3.5 bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Package className="w-4 h-4" />
            <span>{t('viewMyOrdersBtn')}</span>
          </button>

          <button
            id="back-to-home-btn"
            onClick={() => navigate('home')}
            className="w-full py-3 bg-white hover:bg-stone-50 active:scale-[0.98] text-stone-800 font-bold text-xs rounded-xl border border-stone-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>{t('backToHomeBtn')}</span>
          </button>
        </div>
      </main>

      {/* Map Navigation Modal */}
      <MapNavigationModal
        isOpen={showMapModal}
        onClose={() => setShowMapModal(false)}
        locationSource={currentOrder || {}}
        orderNumber={orderNumber}
        recipientName={currentOrder?.customerName || ''}
        recipientPhone={recipientCustomerPhone}
        isCourierMode={false}
      />
    </div>
  );
};
