import React from 'react';
import { useApp } from '../../context/AppContext';
import {
  MapPin,
  Heart,
  ShoppingBag,
  ArrowLeft,
  ChevronRight,
  Bell,
} from 'lucide-react';

interface HeaderProps {
  showBack?: boolean;
  title?: string;
  showSearch?: boolean;
  hideAddress?: boolean;
  isSticky?: boolean;
  className?: string;
}

export const Header: React.FC<HeaderProps> = ({
  showBack = false,
  title,
  hideAddress = false,
  isSticky = true,
  className = '',
}) => {
  const {
    language,
    currentScreen,
    goBack,
    navigate,
    selectedAddress,
    cartItemsCount,
    favoritesCount,
    unreadNotificationsCount,
    setIsNotificationCenterOpen,
    customer,
    isSuperAdmin,
    userRole,
    viewAsCustomer,
    t,
  } = useApp();

  const isHome = currentScreen === 'home';

  // PRO badge displayed for SUPER_ADMIN (operational mode) or customers with PRO / Gold / Platinum status
  const tierUpper = String(customer?.loyaltyTier || '').toUpperCase();
  const isProCustomer = Boolean(
    (customer as any)?.isPro ||
      (customer as any)?.is_pro ||
      (customer as any)?.pro_status === 'active' ||
      tierUpper === 'GOLD' ||
      tierUpper === 'PLATINUM'
  );
  const showProBadge = isProCustomer || (!viewAsCustomer && (isSuperAdmin || userRole === 'super_admin'));

  const addressDisplay = selectedAddress
    ? selectedAddress.fullAddress ||
      selectedAddress.address ||
      [selectedAddress.city, selectedAddress.street, selectedAddress.house].filter(Boolean).join(', ')
    : language === 'ru'
    ? 'Выберите адрес доставки'
    : 'Manzilni tanlang';

  return (
    <header
      className={`${
        isSticky
          ? 'sticky top-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-b border-stone-100 dark:border-stone-800'
          : 'relative bg-transparent border-b-0'
      } transition-colors pt-safe ${className}`}
    >
      {/* Top row */}
      <div className="px-4 pt-2.5 pb-2 flex items-center justify-between gap-2">
        {/* Left: Back button OR Brand Logo */}
        <div className="flex items-center gap-2 min-w-0">
          {showBack ? (
            <button
              id="header-back-btn"
              type="button"
              onClick={goBack}
              className="min-w-[40px] min-h-[40px] -ml-1.5 flex items-center justify-center text-stone-700 dark:text-stone-300 hover:text-red-600 active:scale-90 transition-transform rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              aria-label={t('back')}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
          ) : null}

          {title ? (
            <h1 className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-white truncate font-heading tracking-tight">
              {title}
            </h1>
          ) : (
            <div className="flex flex-col items-start select-none text-left">
              <div className="flex items-center gap-1.5">
                <button
                  id="brand-logo-btn"
                  type="button"
                  onClick={() => navigate('home')}
                  className="cursor-pointer group text-left"
                >
                  <span className="text-xl font-black tracking-tight font-heading text-red-600 group-hover:text-red-700 transition-colors">
                    SAHAR<span className="text-stone-900 dark:text-white font-black">.UZ</span>
                  </span>
                </button>
                {showProBadge && (
                  !viewAsCustomer && (isSuperAdmin || userRole === 'super_admin') ? (
                    <button
                      type="button"
                      onClick={() => navigate('profile')}
                      title="Super Admin Profili"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-black tracking-wider uppercase bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 rounded-lg border border-amber-300/80 shadow-2xs cursor-pointer active:scale-95 transition-all"
                    >
                      <span>👑</span>
                      <span>PRO</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-black tracking-wider uppercase bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 rounded-lg border border-amber-300/80 shadow-2xs">
                      <span>👑</span>
                      <span>PRO</span>
                    </span>
                  )
                )}
              </div>
              <span className="text-[10px] font-medium text-stone-500 dark:text-stone-400 -mt-0.5 tracking-tight">
                {language === 'uz' ? 'Sahardan arzon narxlar!' : 'Цены ниже с самого утра!'}
              </span>
            </div>
          )}
        </div>

        {/* Right side action icons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            id="header-notifications-btn"
            type="button"
            onClick={() => setIsNotificationCenterOpen(true)}
            className="relative w-10 h-10 flex items-center justify-center rounded-full text-stone-700 dark:text-stone-300 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors active:scale-95 cursor-pointer"
            aria-label={language === 'ru' ? 'Уведомления' : 'Bildirishnomalar'}
          >
            <Bell className="w-5 h-5 stroke-[2]" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-0.5 right-0.5 px-1 min-w-[17px] h-[17px] bg-red-600 text-white font-black text-[10px] rounded-full ring-2 ring-white dark:ring-stone-900 pointer-events-none flex items-center justify-center tabular-nums">
                {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            id="header-favorites-btn"
            type="button"
            onClick={() => navigate('favorites')}
            className={`relative w-10 h-10 flex items-center justify-center rounded-full transition-colors active:scale-95 cursor-pointer ${
              currentScreen === 'favorites'
                ? 'bg-red-50 dark:bg-red-950/40 text-red-600'
                : 'text-stone-700 dark:text-stone-300 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
            aria-label={t('favoritesTitle')}
          >
            <Heart
              className={`w-5 h-5 stroke-[2] ${
                favoritesCount > 0 && currentScreen === 'favorites' ? 'fill-red-600' : ''
              }`}
            />
            {favoritesCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] bg-red-600 text-white text-[9px] font-black rounded-full flex items-center justify-center px-1 ring-2 ring-white dark:ring-stone-900 pointer-events-none tabular-nums">
                {favoritesCount > 99 ? '99+' : favoritesCount}
              </span>
            )}
          </button>

          <button
            id="header-cart-btn"
            type="button"
            onClick={() => navigate('cart')}
            className={`relative w-10 h-10 flex items-center justify-center rounded-full transition-colors active:scale-95 cursor-pointer ${
              currentScreen === 'cart'
                ? 'bg-red-50 dark:bg-red-950/40 text-red-600'
                : 'text-stone-700 dark:text-stone-300 hover:text-red-600 hover:bg-stone-100 dark:hover:bg-stone-800'
            }`}
            aria-label={t('cartTitle')}
          >
            <ShoppingBag className="w-5 h-5 stroke-[2]" />
            {cartItemsCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[17px] h-[17px] bg-red-600 text-white text-[10px] font-black rounded-full flex items-center justify-center px-1 ring-2 ring-white dark:ring-stone-900 pointer-events-none tabular-nums">
                {cartItemsCount > 99 ? '99+' : cartItemsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Delivery Address Row */}
      {isHome && !hideAddress && (
        <div className="px-4 pb-2 -mt-0.5 flex items-center">
          <button
            type="button"
            onClick={() => navigate('address_manager')}
            className="flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 hover:text-red-600 transition-colors cursor-pointer group max-w-full min-h-[28px]"
          >
            <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0 fill-red-600/20" />
            <span className="font-bold text-xs text-stone-800 dark:text-stone-200 truncate group-hover:text-red-600">
              {addressDisplay}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-red-600 shrink-0" />
          </button>
        </div>
      )}
    </header>
  );
};
