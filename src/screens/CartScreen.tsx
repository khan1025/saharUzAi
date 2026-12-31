import { storePhotos } from '../utils/storePhotos';
import { basketSavings, suggestForBasket } from '../utils/storeBasket';
import { ProductCard } from '../components/product/ProductCard';
import { toCanonicalStatus } from '../types';
import { StoreImage } from '../components/common/StoreImage';
import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Header } from '../components/common/Header';
import { QuantityControl } from '../components/product/QuantityControl';
import { BonusVoucherSelector } from '../components/bonus/BonusVoucherSelector';
import { formatUnit } from '../i18n/translations';
import { deliveryService } from '../services/deliveryService';
import { SwipeToDelete } from '../components/common/SwipeToDelete';
import {
  ShoppingBag,
  Trash2,
  ArrowRight,
  Truck,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Coins,
  Check,
  Gift,
  Minus,
  Plus,
  Tag,
} from 'lucide-react';

export const CartScreen: React.FC = () => {
  const {
    cart, products, orders, repeatOrder,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    subtotal,
    deliveryFee,
    total,
    freeDeliveryThreshold,
    isFreeDelivery,
    amountNeededForFreeDelivery,
    loyaltyBalance,
    redeemedPoints,
    applyLoyaltyPoints,
    clearLoyaltyPoints,
    appliedBonus,
    bonusDiscount,
    appliedPromo,
    promoDiscount,
    applyPromoCode,
    removePromoCode,
    formatMoney,
    navigate,
    language,
    cashbackRate,
    customer,
    t,
  } = useApp();

  const estimatedCashback = cashbackRate > 0 ? Math.round(subtotal * (cashbackRate / 100)) : 0;
  const tierUpper = String(customer?.loyaltyTier || '').toUpperCase();
  const isProCustomer = Boolean(
    (customer as any)?.isPro ||
      (customer as any)?.is_pro ||
      tierUpper === 'GOLD' ||
      tierUpper === 'PLATINUM'
  );

  const [showClearModal, setShowClearModal] = useState(false);
  const [promoInput, setPromoInput] = useState('');

  // Minimum order validation (calculated strictly on products subtotal)
  const deliveryConfig = React.useMemo(() => deliveryService.getConfig(), []);
  const minOrderAmount = deliveryConfig.minOrderAmount || 20000;
  const isMinOrderMet = subtotal >= minOrderAmount;
  const missingOrderAmount = Math.max(0, minOrderAmount - subtotal);
  const [usePointsToggle, setUsePointsToggle] = useState(redeemedPoints > 0);

  const maxRedeemable = Math.min(loyaltyBalance, subtotal);

  const handleTogglePoints = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setUsePointsToggle(checked);
    if (checked) {
      applyLoyaltyPoints(maxRedeemable);
    } else {
      clearLoyaltyPoints();
    }
  };

  // Free delivery percentage progress
  const progressPercent = isFreeDelivery ? 100 : freeDeliveryThreshold > 0
    ? Math.min(99, Math.floor((subtotal / freeDeliveryThreshold) * 100)) : 0;
  const suggestions = React.useMemo(() => suggestForBasket(cart,products), [cart,products]);
  const saved = basketSavings(cart);
  const lastOrder = orders.filter(o => (o.customer_id || o.customerId) === customer.id &&
    ['DELIVERED','COMPLETED'].includes(toCanonicalStatus(o.status)))
    .sort((a,b)=>Date.parse(b.created_at || b.createdAt) - Date.parse(a.created_at || a.createdAt))[0];

  if (cart.length === 0) {
    return (
      <div className="flex-1 flex flex-col pb-28">
        <Header title={t('cartTitle')} showBack={true} showSearch={false} />

        <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-6 space-y-5">
          <div className="relative">
            {/* Soft decorative glow */}
            <div className="w-28 h-28 rounded-full bg-linear-to-tr from-amber-100 via-orange-50 to-red-50 dark:from-amber-950/40 dark:to-red-950/20 text-red-600 flex items-center justify-center shadow-inner border border-amber-200/50 dark:border-amber-900/40 animate-pulse">
              <ShoppingBag className="w-14 h-14 stroke-[1.8] text-red-600" />
            </div>
            <div className="absolute -bottom-1 -right-1 bg-red-600 text-white p-2 rounded-full shadow-md animate-bounce">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="absolute -top-1 -left-1 bg-amber-400 text-stone-950 p-1.5 rounded-full shadow-xs">
              <Gift className="w-3.5 h-3.5" />
            </div>
          </div>

          <div className="space-y-2 max-w-xs">
            <h2 className="text-lg font-black font-heading text-stone-900 dark:text-stone-100">
              {t('emptyCartTitle')}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              {language === 'uz'
                ? 'Savatingiz hozircha bo‘sh. Sahar.uz arzon narxlar katalogidan eng yangi mahsulotlarni tanlang!'
                : 'Ваша корзина пуста. Выберите свежие продукты по низким ценам из каталога Sahar.uz!'}
            </p>
          </div>

          {lastOrder && <button type="button" className="min-h-11 rounded-xl bg-[#a42140] px-5 text-sm font-bold text-white"
            onClick={() => repeatOrder(lastOrder.id)}>
            {language === 'uz' ? 'Oxirgi xaridni takrorlash' : 'Повторить последнюю покупку'}
          </button>}
          <button
            id="cart-empty-catalog-btn"
            type="button"
            onClick={() => navigate('catalog')}
            className="px-6 py-3 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-all cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{language === 'uz' ? 'Katalogni ko‘rish' : 'Перейти в каталог'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col pb-[calc(5.5rem+env(safe-area-inset-bottom,16px))]">
      <Header title={t('cartTitle')} showBack={true} showSearch={false} />

      <main className="flex-1 px-4 py-3 space-y-4">
        {/* Free delivery goal banner */}
        <div className="bg-white p-3 rounded-2xl border border-stone-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <div className="flex items-center gap-1.5 text-stone-800">
              <Truck className="w-4 h-4 text-red-600" />
              <span>
                {isFreeDelivery
                  ? t('freeDeliveryUnlocked')
                  : t('freeDeliveryProgress', {
                      amount: formatMoney(amountNeededForFreeDelivery),
                    })}
              </span>
            </div>
            <span className="text-stone-500">{progressPercent}%</span>
          </div>

          {/* Progress bar */}
          <div role="progressbar" aria-label={language === 'uz' ? 'Bepul yetkazish' : 'Бесплатная доставка'} aria-valuenow={progressPercent} className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-linear-to-r from-[#a42140] to-[#ce9839] rounded-full origin-left motion-safe:transition-transform duration-300"
              style={{ transform: `scaleX(${progressPercent / 100})` }}
            />
          </div>
        </div>

        {/* Header row: Count & Clear Cart */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-stone-700">
            {cart.length} {t('itemsWord')}
          </span>
          <button
            onClick={() => setShowClearModal(true)}
            className="text-xs font-semibold text-stone-400 hover:text-red-600 flex items-center gap-1 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t('clearAll')}</span>
          </button>
        </div>

        {/* Cart Item Cards */}
        <div className="space-y-2.5">
          {cart.map((item) => {
            const product = item.product;
            const title = language === 'uz' ? product.nameUz : product.nameRu;
            const itemTotal = product.price * item.quantity;
            const prevQty = item.quantity;

            return (
              <SwipeToDelete
                key={`${item.productId}-${item.variantId || ''}`}
                itemId={`${item.productId}-${item.variantId || ''}`}
                scope="cart"
                roundedClassName="rounded-2xl"
                deleteLabel={language === 'uz' ? 'O‘chirish' : 'Удалить'}
                successMessage={language === 'uz' ? `${title} savatdan olib tashlandi` : `${title} удален из корзины`}
                onDelete={() => {
                  removeFromCart(item.productId, item.variantId);
                }}
                onUndo={() => {
                  const matchedVariant = item.variantId
                    ? product.variants?.find((v) => v.id === item.variantId)
                    : undefined;
                  addToCart(product, prevQty, matchedVariant);
                }}
              >
                <div
                  id={`cart-item-${item.productId}${item.variantId ? '-' + item.variantId : ''}`}
                  className="bg-white dark:bg-stone-900 rounded-2xl p-3 border border-stone-200/90 dark:border-stone-800 shadow-2xs grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3"
                >
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-stone-50 dark:bg-stone-800 shrink-0 flex items-center justify-center p-1">
                    <StoreImage
                      src={storePhotos(product, item.variant?.image)[0]}
                      alt={title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h4 className="text-xs font-bold text-stone-900 dark:text-white line-clamp-2 leading-snug">
                      {title}
                    </h4>
                    <div className="text-xs font-black text-red-600 font-heading mt-0.5">
                      {formatMoney(product.price)}
                    </div>
                  </div>

                  <div className="col-span-2 sm:col-span-1 flex items-center justify-between sm:flex-col sm:items-end gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className="flex items-center bg-stone-100 dark:bg-stone-800 rounded-xl p-0.5">
                        <button
                          onClick={() => updateCartQuantity(item.productId, item.quantity - 1, item.variantId)}
                          className="w-11 h-11 rounded-lg bg-white dark:bg-stone-700 text-stone-700 dark:text-stone-300 flex items-center justify-center shadow-2xs active:scale-90 cursor-pointer"
                          aria-label={(language === 'uz' ? 'Kamaytirish' : 'Уменьшить') + ' · ' + title}
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-black text-stone-900 dark:text-white">
                          <span key={item.quantity} className="block store-price-update">{item.quantity}</span>
                        </span>
                        <button
                          onClick={() => updateCartQuantity(item.productId, item.quantity + 1, item.variantId)}
                          className="w-11 h-11 rounded-lg bg-white dark:bg-stone-700 text-stone-700 dark:text-stone-300 flex items-center justify-center shadow-2xs active:scale-90 cursor-pointer"
                          aria-label={(language === 'uz' ? 'Ko‘paytirish' : 'Увеличить') + ' · ' + title}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        onClick={() => updateCartQuantity(item.productId, 0, item.variantId)}
                        className="w-11 h-11 grid place-items-center text-stone-500 hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                        aria-label={(language === 'uz' ? 'O‘chirish' : 'Удалить') + ' · ' + title}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="text-xs font-black text-stone-900 dark:text-white font-heading">
                      {formatMoney(itemTotal)}
                    </span>
                  </div>
                </div>
              </SwipeToDelete>
            );
          })}
        </div>

        {saved > 0 && <div role="status" className="flex justify-between items-center gap-2 bg-[#fdf5df] text-[#74440d] rounded-2xl px-4 py-3 text-xs">
          <span>{language === 'uz' ? 'Mahsulot chegirmalaridan tejaysiz' : 'Экономия на скидках'}</span>
          <strong className="tabular-nums shrink-0">{formatMoney(saved)}</strong>
        </div>}
        {/* Dynamic Cashback Info Banner */}
        {cashbackRate > 0 && estimatedCashback > 0 && (
          <div className="bg-linear-to-r from-amber-50 to-orange-50 border border-amber-200/90 rounded-2xl p-3 flex items-center justify-between text-xs shadow-2xs">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
                👑
              </div>
              <div>
                <div className="font-extrabold text-amber-950 text-xs tabular-nums">
                  +{formatMoney(estimatedCashback)} {language === 'uz' ? 'keshbek beriladi' : 'кешбэк за заказ'}
                </div>
                <div className="text-[10px] text-amber-800 font-medium">
                  {language === 'uz' ? 'Yetkazilgach hisobingizga tushadi' : 'Начислится после доставки'}
                </div>
              </div>
            </div>
            <span className="text-[10px] font-black bg-amber-200/90 text-amber-950 px-2 py-0.5 rounded-full shrink-0 tabular-nums">
              {cashbackRate}%{isProCustomer ? ' PRO' : ''}
            </span>
          </div>
        )}

        {/* Loyalty Points Redemption Box */}
        {loyaltyBalance > 0 && (
          <div className="bg-linear-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-black text-stone-900 flex items-center gap-1.5">
                    <span>{language === 'uz' ? 'Sahar Ballari bilan to‘lash' : 'Оплата баллами Sahar'}</span>
                  </div>
                  <div className="text-[10px] text-stone-500 font-medium">
                    {language === 'uz' ? 'Balans:' : 'Баланс:'}{' '}
                    <span className="font-bold text-amber-700">{loyaltyBalance.toLocaleString()} ball</span>
                  </div>
                </div>
              </div>

              {/* Toggle switch */}
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={usePointsToggle}
                  onChange={handleTogglePoints}
                  className="sr-only peer"
                />
                <div className="w-10 h-6 bg-stone-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            {usePointsToggle && (
              <div className="pt-2 border-t border-amber-200/60 flex items-center justify-between text-xs font-bold text-amber-900">
                <span>{language === 'uz' ? 'Yechiladigan ballar:' : 'Списание баллов:'}</span>
                <span className="font-mono text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-md">
                  -{formatMoney(redeemedPoints)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Maxsus Bonus Vouchers & Gifts (Phase 17) */}
        <BonusVoucherSelector />

        {/* Promokod Input Card matching Reference Screen 4 */}
        <div className="bg-white dark:bg-stone-900 rounded-2xl p-3.5 border border-stone-200/90 dark:border-stone-800 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-stone-900 dark:text-white">
            <div className="flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-red-600" />
              <span>{language === 'uz' ? 'Promokod' : 'Промокод'}</span>
            </div>
            {appliedPromo && (
              <button
                type="button"
                onClick={removePromoCode}
                className="text-[10px] font-bold text-red-600 hover:underline cursor-pointer"
              >
                {language === 'uz' ? 'O‘chirish' : 'Удалить'}
              </button>
            )}
          </div>

          {appliedPromo ? (
            <div className="flex items-center justify-between bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-2.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-black text-emerald-900 dark:text-emerald-200 uppercase font-mono">
                  {appliedPromo.code}
                </span>
              </div>
              <span className="text-xs font-black text-emerald-700 dark:text-emerald-300">
                -{formatMoney(promoDiscount)}
              </span>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (promoInput.trim()) {
                  applyPromoCode(promoInput.trim());
                  setPromoInput('');
                }
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value)}
                placeholder={language === 'uz' ? 'Promokodni kiriting...' : 'Введите промокод...'}
                className="flex-1 h-9 px-3 bg-stone-50 dark:bg-stone-850 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold text-stone-900 dark:text-white placeholder-stone-400 uppercase tracking-wider focus:outline-hidden focus:ring-1 focus:ring-red-500"
              />
              <button
                type="submit"
                disabled={!promoInput.trim()}
                className="h-9 px-3.5 bg-stone-900 dark:bg-stone-100 hover:bg-stone-800 active:scale-95 disabled:opacity-40 disabled:pointer-events-none text-white dark:text-stone-900 text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
              >
                {language === 'uz' ? 'Qo‘llash' : 'Применить'}
              </button>
            </form>
          )}
        </div>

        {/* Pricing Calculation Summary */}
        <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs space-y-2.5 text-xs">
          <div className="flex items-center justify-between text-stone-600">
            <span>{t('subtotal')}</span>
            <span className="font-bold text-stone-800">{formatMoney(subtotal)}</span>
          </div>

          <div className="flex items-center justify-between text-stone-600">
            <span className="flex items-center gap-1">
              <span>{t('deliveryFee')}</span>
              {isFreeDelivery && (
                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-1.5 py-0.2 rounded-md">
                  {t('freeDelivery')}
                </span>
              )}
            </span>
            <span className="font-bold text-stone-800">
              {isFreeDelivery ? '0 so‘m' : formatMoney(deliveryFee)}
            </span>
          </div>

          {appliedPromo && promoDiscount > 0 && (
            <div className="flex items-center justify-between text-emerald-600 font-bold bg-emerald-50/80 -mx-1 px-2 py-1 rounded-lg">
              <span>{language === 'uz' ? `Promokod (${appliedPromo.code})` : `Промокод (${appliedPromo.code})`}</span>
              <span>-{formatMoney(promoDiscount)}</span>
            </div>
          )}

          {redeemedPoints > 0 && (
            <div className="flex items-center justify-between text-emerald-600 font-bold">
              <span>{language === 'uz' ? 'Sahar Ballar chegirmasi' : 'Скидка баллами'}</span>
              <span>-{formatMoney(redeemedPoints)}</span>
            </div>
          )}

          {appliedBonus && bonusDiscount > 0 && (
            <div className="flex items-center justify-between text-red-600 font-bold bg-red-50/80 -mx-1 px-2 py-1 rounded-lg">
              <span className="flex items-center gap-1">
                <Gift className="w-3.5 h-3.5" />
                <span>{language === 'uz' ? appliedBonus.titleUz : appliedBonus.titleRu}</span>
              </span>
              <span>-{formatMoney(bonusDiscount)}</span>
            </div>
          )}

          <div className="pt-2.5 border-t border-stone-200 flex items-center justify-between font-extrabold text-sm text-stone-900">
            <span className="font-heading">{t('total')}</span>
            <span className="font-heading text-base text-red-600">{formatMoney(total)}</span>
          </div>
        </div>

        {/* Buyurtma berish tugmasi — To‘lov summasidan keyin to‘liq ko‘rinsin, Bottom navigation bilan overlap bo‘lmasin */}
        <div className="pt-1">
          <button
            id="proceed-to-checkout-btn"
            onClick={() => {
              if (!isMinOrderMet) {
                navigate('home');
              } else {
                navigate('checkout');
              }
            }}
            className={`w-full h-13 active:scale-[0.98] text-white font-extrabold text-sm sm:text-base rounded-2xl shadow-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
              !isMinOrderMet
                ? 'bg-linear-to-r from-amber-600 to-amber-700 shadow-amber-600/30'
                : 'bg-linear-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 shadow-red-600/35'
            }`}
          >
            {!isMinOrderMet ? (
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-200" />
                <span>
                  {language === 'uz'
                    ? `Yana ${formatMoney(missingOrderAmount)} qo‘shing`
                    : `Еще на ${formatMoney(missingOrderAmount)}`}
                </span>
              </div>
            ) : (
              <>
                <span>
                  {language === 'uz'
                    ? `Buyurtma berish • ${formatMoney(total)}`
                    : `Оформить заказ • ${formatMoney(total)}`}
                </span>
                <ArrowRight className="w-5 h-5 stroke-[2.5]" />
              </>
            )}
          </button>
        </div>

        {/* Minimal Order Validation Banner */}
        {!isMinOrderMet && (
          <div
            id="cart-min-order-warning"
            className="bg-amber-50 border-2 border-amber-400/80 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5 shadow-2xs"
          >
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="font-bold flex items-center justify-between flex-wrap gap-1">
                <span>{language === 'uz' ? 'Minimal buyurtma summasi:' : 'Минимальный заказ:'}</span>
                <span className="text-red-600 font-extrabold">{formatMoney(minOrderAmount)}</span>
              </div>
              <div className="text-[11px] text-amber-800 mt-1 font-medium leading-relaxed">
                {language === 'uz' ? (
                  <>
                    Hozirgi mahsulotlar summasi: <strong className="font-bold text-stone-900">{formatMoney(subtotal)}</strong>.
                    <br />
                    Buyurtma berish uchun yana kamida{' '}
                    <strong className="text-red-700 font-black underline underline-offset-2">
                      {formatMoney(missingOrderAmount)}
                    </strong>{' '}
                    lik mahsulot qo‘shishingiz kerak.
                  </>
                ) : (
                  <>
                    Сумма товаров: <strong className="font-bold text-stone-900">{formatMoney(subtotal)}</strong>.
                    <br />
                    Для оформления добавьте товаров еще на{' '}
                    <strong className="text-red-700 font-black underline underline-offset-2">
                      {formatMoney(missingOrderAmount)}
                    </strong>.
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Temporary Payment badge note */}
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">{t('paymentOnDeliveryBadge')}</div>
            <div className="text-[11px] text-amber-800 mt-0.5">
              {t('paymentOnDeliveryDesc')}
            </div>
          </div>
        </div>
        {!!suggestions.length && <section aria-labelledby="basket-ideas">
          <h2 id="basket-ideas" className="mb-3 text-sm font-bold">{language === 'uz' ? 'Savatingizga mos' : 'Подойдёт к покупкам'}</h2>
          <div className="grid grid-cols-2 gap-2">
            {suggestions.map(product => <ProductCard key={product.id} product={product}/>)}
          </div>
        </section>}
      </main>

      {/* Clear Cart Confirmation Modal */}
      {showClearModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 max-w-xs w-full text-center space-y-3 shadow-2xl">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-heading font-extrabold text-sm text-stone-900">
              {t('clearCartConfirmTitle')}
            </h3>
            <p className="text-xs text-stone-500">
              {t('clearCartConfirmDesc')}
            </p>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={() => setShowClearModal(false)}
                className="py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-xl text-xs"
              >
                {t('cancel')}
              </button>
              <button
                onClick={() => {
                  clearCart();
                  setShowClearModal(false);
                }}
                className="py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs"
              >
                {t('clearCartBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
