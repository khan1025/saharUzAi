import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { Order, toCanonicalStatus } from '../types';
import { formatOrderStatus, formatUnit } from '../i18n/translations';
import {
  Package,
  Clock,
  MapPin,
  RotateCcw,
  ChevronRight,
  Send,
  ArrowRight,
  ShoppingBag,
  X,
  CheckCircle2,
  Compass,
  Navigation,
  Star,
  PhoneCall,
  Phone,
} from 'lucide-react';
import { MapNavigationModal } from '../components/common/MapNavigationModal';
import { OrderTracker } from '../components/orders/OrderTracker';
import { OrderRatingModal } from '../components/orders/OrderRatingModal';
import { reviewService } from '../services/reviewService';
import { formatTashkentDateTime, TASHKENT_TIMEZONE } from '../utils/tashkentDate';
import { useSupportPhone } from '../hooks/useSupportPhone';

export const MyOrdersScreen: React.FC = () => {
  const {
    orders,
    formatMoney,
    repeatOrder,
    navigate,
    language,
    openTelegramBot,
    customer,
    t,
  } = useApp();

  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'completed'>('all');
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<Order | null>(null);
  const [activeMapOrder, setActiveMapOrder] = useState<Order | null>(null);
  const [ratingOrder, setRatingOrder] = useState<Order | null>(null);

  const { supportPhone, cleanSupportPhone } = useSupportPhone();

  const customerOrders = React.useMemo(() => {
    if (!customer?.id && !customer?.phone) return orders;
    const cleanUserPhone = (customer?.phone || '').replace(/\D/g, '');
    const userTgId = customer?.telegram_user_id || customer?.telegramId;

    const matched = orders.filter((o) => {
      const orderCustId = o.customer_id || o.customerId;
      const orderTgId = o.customer?.telegram_user_id || o.customer?.telegramId;
      const orderPhone = (o.customerPhone || o.customer?.phone || '').replace(/\D/g, '');

      return (
        orderCustId === customer.id ||
        (userTgId && orderTgId === userTgId) ||
        (cleanUserPhone.length >= 9 && orderPhone.length >= 9 && orderPhone.endsWith(cleanUserPhone.slice(-9)))
      );
    });

    // If filter yielded empty but orders exist and user just ordered, fallback to showing all orders
    return matched.length > 0 ? matched : orders;
  }, [orders, customer?.id, customer?.telegram_user_id, customer?.telegramId, customer?.phone]);

  const isOrderActive = (order: Order) => {
    const canon = toCanonicalStatus(order.status);
    return !['DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED'].includes(canon);
  };

  const isOrderCompleted = (order: Order) => {
    const canon = toCanonicalStatus(order.status);
    return ['DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED'].includes(canon);
  };

  const filteredOrders = customerOrders.filter((o) => {
    if (filterTab === 'active') {
      return isOrderActive(o);
    }
    if (filterTab === 'completed') {
      return isOrderCompleted(o);
    }
    return true;
  });

  return (
    <div className="flex-1 flex flex-col pb-28">
      <Header title={t('ordersTitle')} showSearch={false} />

      <main className="flex-1 px-4 py-3 space-y-4">
        {/* Status Filter Tabs */}
        <div className="grid grid-cols-3 bg-stone-100 p-1 rounded-2xl text-xs font-bold text-stone-600">
          <button
            onClick={() => setFilterTab('all')}
            className={`py-2 rounded-xl transition-all ${
              filterTab === 'all' ? 'bg-white text-stone-950 shadow-xs' : 'hover:text-stone-900'
            }`}
          >
            {t('all')} ({customerOrders.length})
          </button>
          <button
            onClick={() => setFilterTab('active')}
            className={`py-2 rounded-xl transition-all ${
              filterTab === 'active' ? 'bg-white text-red-600 shadow-xs' : 'hover:text-stone-900'
            }`}
          >
            {language === 'uz' ? 'Faol' : 'Активные'} ({customerOrders.filter(isOrderActive).length})
          </button>
          <button
            onClick={() => setFilterTab('completed')}
            className={`py-2 rounded-xl transition-all ${
              filterTab === 'completed'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'hover:text-stone-900'
            }`}
          >
            {language === 'uz' ? 'Yetkazilgan' : 'Завершенные'} ({customerOrders.filter(isOrderCompleted).length})
          </button>
        </div>

        {/* Orders List */}
        {filteredOrders.length > 0 ? (
          <div className="space-y-3">
            {filteredOrders.map((order) => {
              const statusObj = formatOrderStatus(order.status, language);
              return (
                <div
                  key={order.id}
                  id={`order-card-${order.id}`}
                  className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs space-y-3"
                >
                  {/* Top row: Order number & status badge */}
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-extrabold font-heading text-stone-900 text-sm">
                        {order.orderNumber}
                      </span>
                      <div className="text-[10px] text-stone-400 font-medium">
                        {new Intl.DateTimeFormat(language === 'uz' ? 'uz-UZ' : 'ru-RU', {
                          timeZone: TASHKENT_TIMEZONE,
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(order.createdAt))}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full ${statusObj.bg} ${statusObj.color}`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      <span>{statusObj.label}</span>
                    </span>
                  </div>

                  {/* Real-time Visual Order Tracking for Active Orders */}
                  {isOrderActive(order) && (
                    <OrderTracker order={order} language={language} />
                  )}

                  {/* Product thumbnails preview */}
                  <div className="flex items-center gap-2 overflow-x-auto py-1">
                    {order.items.slice(0, 4).map((item) => (
                      <div
                        key={item.productId}
                        className="relative w-12 h-12 rounded-xl overflow-hidden bg-stone-100 shrink-0 border border-stone-200"
                      >
                        <img
                          src={item.image}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-0 right-0 bg-stone-900/80 text-white text-[9px] font-bold px-1 rounded-tl-md">
                          {item.quantity}
                        </span>
                      </div>
                    ))}
                    {order.items.length > 4 && (
                      <div className="w-12 h-12 rounded-xl bg-stone-100 border border-stone-200 flex items-center justify-center text-xs font-bold text-stone-500 shrink-0">
                        +{order.items.length - 4}
                      </div>
                    )}
                  </div>

                  {/* Summary & Actions */}
                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-stone-400 font-bold uppercase">
                        {t('total')}
                      </div>
                      <div className="text-sm font-extrabold font-heading text-stone-900">
                        {formatMoney(order.total)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveMapOrder(order)}
                        className="p-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl transition-colors"
                        title="Xaritada ko‘rish"
                      >
                        <Compass className="w-4 h-4 text-red-600" />
                      </button>

                      <button
                        onClick={() => setSelectedOrderDetails(order)}
                        className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl"
                      >
                        {t('orderDetails')}
                      </button>

                      {order.status === 'Yetkazildi' ? (
                        <button
                          onClick={() => repeatOrder(order.id)}
                          className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs rounded-xl border border-red-200 flex items-center gap-1 active:scale-95 transition-all shadow-2xs"
                        >
                          <RotateCcw className="w-3 h-3 text-red-600" />
                          <span>{t('repeatOrderBtn')}</span>
                        </button>
                      ) : (
                        <button
                          disabled
                          className="px-3 py-1.5 bg-stone-100 text-stone-400 font-bold text-[11px] rounded-xl cursor-not-allowed flex items-center gap-1"
                          title={t('reorderIneligibleActive')}
                        >
                          <RotateCcw className="w-3 h-3 opacity-40" />
                          <span>{t('repeatOrderBtn')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Rating Prompt Banner for Delivered Orders */}
                  {order.status === 'Yetkazildi' && (() => {
                    const existingOrderReviews = reviewService.getReviewsByOrder(order.id);
                    const isOrderRated = existingOrderReviews.length > 0;
                    return (
                      <div className="mt-2 p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-amber-400 text-amber-950 flex items-center justify-center shrink-0">
                            <Star className="w-4 h-4 fill-amber-950 text-amber-950" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-amber-950 truncate">
                              {isOrderRated ? 'Buyurtmangiz baholangan ⭐' : 'Xaridingiz qanday o‘tdi?'}
                            </div>
                            <div className="text-[10px] text-amber-800 truncate">
                              {isOrderRated
                                ? 'Fikr va baholaringiz saqlangan'
                                : 'Mahsulotlarni baholang va xizmatimizni yaxshilang'}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          id={`rate-order-btn-${order.id}`}
                          onClick={() => setRatingOrder(order)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 flex items-center gap-1 cursor-pointer ${
                            isOrderRated
                              ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                              : 'bg-amber-500 hover:bg-amber-600 text-white shadow-xs'
                          }`}
                        >
                          <Star className="w-3 h-3 fill-current" />
                          <span>{isOrderRated ? 'Ko‘rish' : 'Baholash'}</span>
                        </button>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        ) : (
          /* Empty Orders */
          <div className="text-center py-20 px-6 space-y-4">
            <div className="w-16 h-16 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
              <Package className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h3 className="font-heading font-extrabold text-stone-800 text-base">
                {t('noOrdersYet')}
              </h3>
              <p className="text-xs text-stone-400 max-w-xs mx-auto">
                {language === 'uz'
                  ? 'Sizda hozircha buyurtmalar yo‘q. Yangi xaridlarni boshlang!'
                  : 'У вас пока нет заказов. Начните покупки прямо сейчас!'}
              </p>
            </div>
            <button
              onClick={() => navigate('categories')}
              className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-600/20"
            >
              {t('startShoppingBtn')}
            </button>
          </div>
        )}
      </main>

      {/* Order Details Modal */}
      {selectedOrderDetails && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-3xl p-5 overflow-y-auto space-y-4 shadow-2xl animate-in slide-in-from-bottom duration-300">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <div>
                <h3 className="font-heading font-black text-stone-900 text-base">
                  {selectedOrderDetails.orderNumber}
                </h3>
                <span className="text-xs text-stone-400">
                  {formatTashkentDateTime(selectedOrderDetails.createdAt)}
                </span>
              </div>
              <button
                onClick={() => setSelectedOrderDetails(null)}
                className="p-1.5 rounded-full bg-stone-100 text-stone-500 hover:text-stone-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Real-time Order Tracker in Details Modal */}
            <OrderTracker order={selectedOrderDetails} language={language} />

            {/* Address */}
            <div className="space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-stone-900">{t('deliveryAddressSection')}</span>
                <button
                  type="button"
                  onClick={() => setActiveMapOrder(selectedOrderDetails)}
                  className="text-xs font-bold text-red-600 hover:underline flex items-center gap-1"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Xaritada ochish</span>
                </button>
              </div>
              <div className="text-stone-600 bg-stone-50 p-2.5 rounded-xl border border-stone-200 flex items-start justify-between gap-2">
                <div>
                  {selectedOrderDetails.deliveryAddress.city},{' '}
                  {selectedOrderDetails.deliveryAddress.street},{' '}
                  {selectedOrderDetails.deliveryAddress.house}
                  {selectedOrderDetails.deliveryAddress.apartment
                    ? `, xonadon ${selectedOrderDetails.deliveryAddress.apartment}`
                    : ''}
                </div>
              </div>
            </div>

            {/* Phone Numbers: Store Support + Customer Recipient */}
            <div className="space-y-1.5 text-xs">
              <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                  <div>
                    <span className="font-bold text-stone-900 font-mono block text-xs">{supportPhone}</span>
                    <span className="text-[10px] text-stone-400 block">Bog‘lanish telefoni (Qo‘llab-quvvatlash)</span>
                  </div>
                </div>
                <a
                  href={`tel:${cleanSupportPhone}`}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-2xs transition-all"
                  title="Qo‘ng‘iroq qilish"
                >
                  <Phone className="w-3 h-3" />
                  <span>Qo‘ng‘iroq</span>
                </a>
              </div>

              {(selectedOrderDetails.customerPhone || selectedOrderDetails.customer?.phone) && (
                <div className="bg-stone-50 p-2 rounded-xl border border-stone-200 flex items-center gap-2 text-stone-600">
                  <Phone className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <div>
                    <span className="font-bold text-stone-900 font-mono block text-xs">
                      {selectedOrderDetails.customerPhone || selectedOrderDetails.customer?.phone}
                    </span>
                    <span className="text-[10px] text-stone-400 block">Qabul qiluvchi (mijoz) telefoni</span>
                  </div>
                </div>
              )}
            </div>

            {/* Items */}
            <div className="space-y-2 text-xs">
              <div className="font-bold text-stone-900">{t('orderedItems')}</div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {selectedOrderDetails.items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between p-2 bg-stone-50 rounded-xl"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img src={item.image} alt="" className="w-8 h-8 rounded-lg object-cover" />
                      <div className="min-w-0">
                        <div className="font-bold text-stone-900 truncate max-w-[170px]">
                          {language === 'uz' ? item.nameUz : item.nameRu}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          {item.quantity} {formatUnit(item.unit, language)} ×{' '}
                          {formatMoney(item.price)}
                        </div>
                      </div>
                    </div>
                    <span className="font-extrabold text-stone-900">
                      {formatMoney(item.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Total */}
            <div className="pt-2 border-t border-stone-200 flex items-center justify-between font-black text-sm">
              <span>{t('total')}</span>
              <span className="text-red-600 text-base">
                {formatMoney(selectedOrderDetails.total)}
              </span>
            </div>

            {/* Actions */}
            <div className="space-y-2 pt-2">
              {selectedOrderDetails.status === 'Yetkazildi' && (
                <button
                  type="button"
                  id="modal-rate-order-btn"
                  onClick={() => {
                    setRatingOrder(selectedOrderDetails);
                    setSelectedOrderDetails(null);
                  }}
                  className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs"
                >
                  <Star className="w-4 h-4 fill-white" />
                  <span>Buyurtmangizni baholang</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                {selectedOrderDetails.status === 'Yetkazildi' ? (
                  <button
                    onClick={() => {
                      repeatOrder(selectedOrderDetails.id);
                      setSelectedOrderDetails(null);
                    }}
                    className="py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('repeatOrderBtn')}</span>
                  </button>
                ) : (
                  <button
                    disabled
                    className="py-2.5 bg-stone-100 text-stone-400 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-not-allowed"
                    title={t('reorderIneligibleActive')}
                  >
                    <RotateCcw className="w-3.5 h-3.5 opacity-40" />
                    <span>{t('repeatOrderBtn')}</span>
                  </button>
                )}

                <button
                  onClick={openTelegramBot}
                  className="py-2.5 bg-sky-600 hover:bg-sky-700 active:scale-95 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Telegram Bot</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Map Navigation Modal */}
      <MapNavigationModal
        isOpen={Boolean(activeMapOrder)}
        onClose={() => setActiveMapOrder(null)}
        locationSource={activeMapOrder}
        orderNumber={activeMapOrder?.orderNumber}
        isCourierMode={false}
      />

      {/* Order Rating Modal */}
      {ratingOrder && (
        <OrderRatingModal
          order={ratingOrder}
          isOpen={Boolean(ratingOrder)}
          onClose={() => setRatingOrder(null)}
        />
      )}
    </div>
  );
};
