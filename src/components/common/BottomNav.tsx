import React from 'react';
import { useApp } from '../../context/AppContext';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import {
  ScanBarcode,
  Home,
  LayoutGrid,
  ShoppingCart,
  ShoppingBag,
  Heart,
  LayoutDashboard,
  Truck,
  Compass,
  History,
  User,
  Crown,
} from 'lucide-react';
import { ScreenType } from '../../types';

interface BottomNavItem {
  id: ScreenType;
  params?: Record<string, any>;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  isActive: boolean;
}

export const BottomNav: React.FC = () => {
  const {
    currentScreen,
    screenParams,
    navigate,
    cartItemsCount,
    favoritesCount,
    language,
    t,
    isCashier,
    isAdminRole,
    isSuperAdmin,
    isCourier,
    viewAsCustomer,
    userRole,
    adminUser,
    showToast,
  } = useApp();

  const { isKeyboardOpen } = useVisualViewport();

  // Hide BottomNav strictly on full-screen checkout flows or when virtual keyboard is open
  const fullScreenViews: ScreenType[] = ['checkout', 'order_confirmation', 'address_manager', 'pos', 'pos_login'];
  if (fullScreenViews.includes(currentScreen) || isKeyboardOpen) {
    return null;
  }

  const normalizedRole = String(userRole || '').toLowerCase();
  const isSuperAdminMode = !viewAsCustomer && (isSuperAdmin || normalizedRole === 'super_admin');
  const isRegularAdminMode = !viewAsCustomer && !isSuperAdminMode && (isAdminRole || normalizedRole === 'admin');
  const isCashierMode = !viewAsCustomer && !isSuperAdminMode && !isRegularAdminMode && (isCashier || normalizedRole === 'cashier');
  const showCourierTab = !viewAsCustomer && !isSuperAdminMode && !isRegularAdminMode && !isCashierMode && isCourier;
  const isPosAuthorized = isSuperAdminMode || isCashierMode;
  let canRegularAdminUseEngine = false;

  // Customer Navigation: strictly 5 customer-focused tabs matching mockup:
  // 1. Bosh sahifa | 2. Katalog | 3. Savat | 4. Yoqtirishlar | 5. Profil
  let navItems: BottomNavItem[] = [
    {
      id: 'home',
      label: language === 'ru' ? 'Главная' : 'Bosh sahifa',
      icon: <Home className="w-5 h-5" />,
      isActive: currentScreen === 'home',
    },
    {
      id: 'catalog',
      label: language === 'ru' ? 'Каталог' : 'Katalog',
      icon: <LayoutGrid className="w-5 h-5" />,
      isActive: currentScreen === 'catalog' || currentScreen === 'categories' || currentScreen === 'search',
    },
    {
      id: 'cart',
      label: language === 'ru' ? 'Корзина' : 'Savat',
      icon: <ShoppingCart className="w-5 h-5" />,
      badge: cartItemsCount > 0 ? cartItemsCount : undefined,
      isActive: currentScreen === 'cart',
    },
    {
      id: 'favorites',
      label: language === 'ru' ? 'Избранное' : 'Yoqtirishlar',
      icon: <Heart className="w-5 h-5" />,
      badge: favoritesCount > 0 ? favoritesCount : undefined,
      isActive: currentScreen === 'favorites',
    },
    {
      id: 'profile',
      label: language === 'ru' ? 'Профиль' : 'Profil',
      icon: <User className="w-5 h-5" />,
      isActive: currentScreen === 'profile' || currentScreen === 'orders' || currentScreen === 'my_orders',
    },
  ];

  // 1. SUPER_ADMIN Navigation (Exact 5-item restored reference layout):
  // 1. Kassa | 2. Bosh sahifa | 3. Katalog | 4. Savat | 5. Admin Engine
  if (isSuperAdminMode) {
    navItems = [
      {
        id: 'pos',
        label: 'Kassa',
        icon: <ScanBarcode className="w-5 h-5" />,
        isActive: currentScreen === 'pos' || currentScreen === 'cashier' || currentScreen === 'pos_login',
      },
      {
        id: 'home',
        label: t('navHome') || 'Bosh sahifa',
        icon: <Home className="w-5 h-5" />,
        isActive: currentScreen === 'home',
      },
      {
        id: 'categories',
        label: t('navCategories') || 'Katalog',
        icon: <LayoutGrid className="w-5 h-5" />,
        isActive: currentScreen === 'categories' || currentScreen === 'catalog',
      },
      {
        id: 'cart',
        label: t('navCart') || 'Savat',
        icon: <ShoppingBag className="w-5 h-5" />,
        badge: cartItemsCount > 0 ? cartItemsCount : undefined,
        isActive: currentScreen === 'cart',
      },
      {
        id: 'admin_engine',
        params: { module: 'dashboard' },
        label: 'Admin Engine',
        icon: <LayoutDashboard className="w-5 h-5" />,
        isActive: currentScreen === 'admin_engine',
      },
    ];
  } else if (isRegularAdminMode) {
    // 2. ADMIN Navigation (Strictly permission-driven, separate from SUPER_ADMIN and CUSTOMER)
    const perms = Array.isArray(adminUser?.permissions) ? adminUser.permissions : [];
    const hasWildcard = perms.includes('*');
    const canAdminUsePos =
      hasWildcard ||
      perms.some((p) => {
        const key = String(p);
        return key.startsWith('cashier.') || key === 'sales.create' || key === 'orders.manage' || key === 'orders.update';
      });
    const canAdminUseEngine =
      hasWildcard ||
      perms.length === 0 ||
      perms.some((p) => {
        const key = String(p);
        return (
          key === 'dashboard.read' ||
          key.startsWith('orders.') ||
          key.startsWith('products.') ||
          key.startsWith('inventory.') ||
          key.startsWith('finance.') ||
          key.startsWith('statistics.')
        );
      });
    canRegularAdminUseEngine = canAdminUseEngine;

    navItems = [
      ...(canAdminUsePos
        ? [
            {
              id: 'pos' as ScreenType,
              label: 'Kassa',
              icon: <ScanBarcode className="w-5 h-5" />,
              isActive: currentScreen === 'pos' || currentScreen === 'cashier' || currentScreen === 'pos_login',
            },
          ]
        : []),
      {
        id: 'home',
        label: t('navHome') || 'Bosh sahifa',
        icon: <Home className="w-5 h-5" />,
        isActive: currentScreen === 'home',
      },
      {
        id: 'categories',
        label: t('navCategories') || 'Katalog',
        icon: <LayoutGrid className="w-5 h-5" />,
        isActive: currentScreen === 'categories' || currentScreen === 'catalog',
      },
      {
        id: 'cart',
        label: t('navCart') || 'Savat',
        icon: <ShoppingBag className="w-5 h-5" />,
        badge: cartItemsCount > 0 ? cartItemsCount : undefined,
        isActive: currentScreen === 'cart',
      },
      ...(!canAdminUsePos && canAdminUseEngine
        ? [
            {
              id: 'admin_engine' as ScreenType,
              params: { module: 'dashboard' },
              label: 'Boshqaruv',
              icon: <LayoutDashboard className="w-5 h-5" />,
              isActive: currentScreen === 'admin_engine',
            },
          ]
        : []),
      {
        id: 'profile',
        params: {},
        label: 'Admin Profil',
        icon: <Crown className="w-5 h-5" />,
        isActive: canAdminUseEngine ? currentScreen === 'admin_engine' : currentScreen === 'profile',
      },
    ];
  } else if (isCashierMode) {
    // 3. CASHIER Navigation
    navItems = [
      {
        id: 'pos',
        label: 'Kassa',
        icon: <ScanBarcode className="w-5 h-5" />,
        isActive: currentScreen === 'pos' || currentScreen === 'cashier' || currentScreen === 'pos_login',
      },
      {
        id: 'home',
        label: t('navHome') || 'Bosh sahifa',
        icon: <Home className="w-5 h-5" />,
        isActive: currentScreen === 'home',
      },
      {
        id: 'categories',
        label: t('navCategories') || 'Katalog',
        icon: <LayoutGrid className="w-5 h-5" />,
        isActive: currentScreen === 'categories' || currentScreen === 'catalog',
      },
      {
        id: 'cart',
        label: t('navCart') || 'Savat',
        icon: <ShoppingBag className="w-5 h-5" />,
        badge: cartItemsCount > 0 ? cartItemsCount : undefined,
        isActive: currentScreen === 'cart',
      },
      {
        id: 'profile',
        params: {},
        label: 'Profil',
        icon: <User className="w-5 h-5" />,
        isActive: currentScreen === 'profile',
      },
    ];
  } else if (showCourierTab) {
    // 4. COURIER Navigation
    const courierTab = screenParams?.tab;
    navItems = [
      {
        id: 'courier',
        params: { tab: 'active' },
        label: 'Yetkazish',
        icon: <Truck className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
        isActive: currentScreen === 'courier' && (courierTab === 'active' || !courierTab || courierTab === 'available'),
      },
      {
        id: 'courier',
        params: { tab: 'map' },
        label: 'GPS xarita',
        icon: <Compass className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
        isActive: currentScreen === 'courier' && courierTab === 'map',
      },
      {
        id: 'courier',
        params: { tab: 'history' },
        label: 'Tarix',
        icon: <History className="w-5 h-5 text-purple-600 dark:text-purple-400" />,
        isActive: currentScreen === 'courier' && courierTab === 'history',
      },
      {
        id: 'profile',
        params: {},
        label: 'Profil',
        icon: <User className="w-5 h-5" />,
        isActive: currentScreen === 'profile',
      },
    ];
  }

  const handleNavClick = (item: BottomNavItem) => {
    if (item.id === 'pos') {
      const canRegularAdminUsePos =
        isRegularAdminMode &&
        ((adminUser?.permissions || []).includes('*') ||
          (adminUser?.permissions || []).some((p) => {
            const key = String(p);
            return key.startsWith('cashier.') || key === 'sales.create' || key === 'orders.manage' || key === 'orders.update';
          }));
      if (isPosAuthorized || canRegularAdminUsePos) {
        navigate('pos');
      } else {
        navigate('home');
      }
      return;
    }

    if (item.id === 'admin_engine') {
      if ((isSuperAdminMode || isRegularAdminMode) && !viewAsCustomer) {
        if (currentScreen === 'admin_engine' && (!screenParams?.module || screenParams?.module === 'dashboard')) {
          return;
        }
        navigate('admin_engine', { module: 'dashboard' });
      } else {
        showToast('Ushbu bo‘lim faqat boshqaruv xodimlari uchun', 'warning');
      }
      return;
    }

    if (item.id === 'profile' && !viewAsCustomer && (isSuperAdminMode || (isRegularAdminMode && canRegularAdminUseEngine))) {
      if (currentScreen === 'admin_engine' && (!screenParams?.module || screenParams?.module === 'dashboard')) {
        return;
      }
      navigate('admin_engine', { module: 'dashboard' });
      return;
    }

    navigate(item.id, item.params || {});
  };

  const colClass = navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-5';

  return (
    <nav
      id="bottom-navigation-bar"
      aria-label="Asosiy navigatsiya"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-lg border-t border-stone-200 dark:border-stone-800 shadow-[0_-4px_20px_rgba(0,0,0,0.04)] pb-safe transition-colors select-none"
    >
      <div
        className={`max-w-md mx-auto grid ${colClass} h-16 items-center px-1`}
        style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
      >
        {navItems.map((item, index) => {
          const itemKey = `${item.id}-${item.params?.tab || index}`;
          return (
            <button
              key={itemKey}
              id={`nav-btn-${item.id}${item.params?.tab ? `-${item.params.tab}` : ''}`}
              type="button"
              onClick={() => handleNavClick(item)}
              aria-current={item.isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center h-full min-h-[44px] gap-1 transition-all duration-150 active:scale-95 cursor-pointer ${
                item.isActive
                  ? 'text-red-600 dark:text-red-500 font-bold'
                  : 'text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300 font-medium'
              }`}
            >
              <div className="relative">
                {item.icon}
                {item.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] bg-red-600 text-white text-[9px] font-black rounded-full flex items-center justify-center px-1 ring-2 ring-white dark:ring-stone-900 tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] tracking-tight leading-none truncate max-w-[72px]">
                {item.label}
              </span>
              {item.isActive && (
                <span className="absolute bottom-1 w-1.5 h-1.5 bg-red-600 rounded-full" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
