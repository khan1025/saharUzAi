import React, { useState, useEffect, Suspense } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ScreenErrorBoundary } from './components/common/ScreenErrorBoundary';
import { MobileFrame } from './components/common/MobileFrame';
import { BottomNav } from './components/common/BottomNav';
import { StickyCartBar } from './components/common/StickyCartBar';
import { Toast } from './components/common/Toast';
import { GlobalSwipeUndoToast } from './components/common/SwipeToDelete';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { AppStartupScreen } from './components/common/AppStartupScreen';
import { SaharAdmin937Frame, SaharAdmin937Mode } from './components/common/SaharAdmin937Frame';

// Primary landing & high-frequency core screens: synchronous for immediate instant render (< 0.1s)
import { ShieldAlert } from 'lucide-react';
import { HomeScreen } from './screens/HomeScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { AdminProfileView } from './components/admin/AdminProfileView';
import { SuperAdminProfile } from './components/admin/SuperAdminProfile';
import { telegramService } from './services/telegramService';
import { navigationService } from './services/navigationService';

// Code-split secondary screens loaded on-demand (slashes initial bundle from 2.5MB down)
const CategoriesScreen = React.lazy(() => import('./screens/CategoriesScreen').then((m) => ({ default: m.CategoriesScreen })));
const CatalogScreen = React.lazy(() => import('./screens/CatalogScreen').then((m) => ({ default: m.CatalogScreen })));
const SearchScreen = React.lazy(() => import('./screens/SearchScreen').then((m) => ({ default: m.SearchScreen })));
const FavoritesScreen = React.lazy(() => import('./screens/FavoritesScreen').then((m) => ({ default: m.FavoritesScreen })));
const CartScreen = React.lazy(() => import('./screens/CartScreen').then((m) => ({ default: m.CartScreen })));
const CheckoutScreen = React.lazy(() => import('./screens/CheckoutScreen').then((m) => ({ default: m.CheckoutScreen })));
const DeliveryAddressScreen = React.lazy(() => import('./screens/DeliveryAddressScreen').then((m) => ({ default: m.DeliveryAddressScreen })));
const OrderConfirmationScreen = React.lazy(() => import('./screens/OrderConfirmationScreen').then((m) => ({ default: m.OrderConfirmationScreen })));
const MyOrdersScreen = React.lazy(() => import('./screens/MyOrdersScreen').then((m) => ({ default: m.MyOrdersScreen })));
const ProductDetailsScreen = React.lazy(() => import('./screens/ProductDetailsScreen').then((m) => ({ default: m.ProductDetailsScreen })));
const ReferralScreen = React.lazy(() => import('./components/referral/ReferralScreen').then((m) => ({ default: m.ReferralScreen })));
const FlashSalesScreen = React.lazy(() => import('./screens/FlashSalesScreen').then((m) => ({ default: m.FlashSalesScreen })));
const BundlesScreen = React.lazy(() => import('./screens/BundlesScreen').then((m) => ({ default: m.BundlesScreen })));
const CashierDashboardScreen = React.lazy(() => import('./screens/CashierDashboardScreen').then((m) => ({ default: m.CashierDashboardScreen })));
const CourierScreen = React.lazy(() => import('./screens/CourierScreen').then((m) => ({ default: m.CourierScreen })));
const PaymentResultScreen = React.lazy(() => import('./screens/PaymentResultScreen').then((m) => ({ default: m.PaymentResultScreen })));
const AdminEngineScreen = React.lazy(() => import('./screens/AdminEngineScreen').then((m) => ({ default: m.AdminEngineScreen })));
const ReceiptTransferScreen = React.lazy(() => import('./screens/ReceiptTransferScreen').then((m) => ({ default: m.ReceiptTransferScreen })));
const UniversalPosScreen = React.lazy(() => import('./screens/UniversalPosScreen').then((m) => ({ default: m.UniversalPosScreen })));

// Heavy Drawers & Modals (loaded strictly when triggered)
const AdminCatalogDrawer = React.lazy(() => import('./components/admin/AdminCatalogDrawer').then((m) => ({ default: m.AdminCatalogDrawer })));
const TelegramBridgeModal = React.lazy(() => import('./components/telegram/TelegramBridgeModal').then((m) => ({ default: m.TelegramBridgeModal })));
const BonusCenterModal = React.lazy(() => import('./components/bonus/BonusCenterModal').then((m) => ({ default: m.BonusCenterModal })));
const NotificationCenterModal = React.lazy(() => import('./components/notification/NotificationCenterModal').then((m) => ({ default: m.NotificationCenterModal })));
const NotificationSettingsModal = React.lazy(() => import('./components/notification/NotificationSettingsModal').then((m) => ({ default: m.NotificationSettingsModal })));

const ScreenFallback: React.FC = () => (
  <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] p-6 text-center animate-pulse">
    <div className="w-10 h-10 border-3 border-red-600 border-t-transparent rounded-full animate-spin mb-3"></div>
    <span className="text-xs font-semibold text-stone-500">Yuklanmoqda...</span>
  </div>
);

const MainAppContent: React.FC = () => {
  const {
    currentScreen,
    screenParams,
    customer,
    language,
    navigate,
    activeProductModal,
    openProductDetails,
    closeProductDetails,
    isBonusCenterOpen,
    setIsBonusCenterOpen,
    bonusCenterInitialTab,
    isNotificationCenterOpen,
    setIsNotificationCenterOpen,
    isNotificationSettingsOpen,
    setIsNotificationSettingsOpen,
    lifecyclePhase,
    lifecycleError,
    isRoleResolved,
    retryLifecycle,
    continueAsGuest,
    isAdminRole,
    isSuperAdmin,
    userRole,
    adminUser,
    viewAsCustomer,
    setViewAsCustomer,
    logoutCustomer,
    showToast,
  } = useApp();
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [adminInitialTab, setAdminInitialTab] = useState<any>('dashboard');
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [useLegacyUi, setUseLegacyUi] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('legacy') === '1';
  });

  const resolveSahar937Mode = (screen: string, moduleParam?: string): SaharAdmin937Mode => {
    if (screen === 'cashier' || screen === 'pos' || screen === 'pos_login') return 'kassa';
    if (screen === 'profile' && userRole === 'cashier') return 'kassa';
    const mod = String(moduleParam || '').toLowerCase().trim().replace(/-/g, '_');
    if (mod === 'pos' || mod === 'pos_workstation' || mod === 'universal_pos' || mod === 'cashback_pos') return 'kassa';
    if (mod === 'pos_employees' || mod === 'kassirlar') return 'kassirlar';
    if (mod === 'hq_targets' || mod === 'kpi') return 'kpi';
    if (mod === 'nazorat' || mod === 'security' || mod === 'audit' || mod === 'audit_logs') return 'nazorat';
    if (mod === 'smena' || mod === 'cashiers' || mod === 'daily_cash') return 'smena';
    return 'home';
  };

  // Hydrate authoritative Fixed SAHAR.UZ Store Origin GPS once on app startup
  useEffect(() => {
    navigationService.syncStoreOriginFromServer().catch(() => {});
  }, []);

  const handleOpenAdmin = (initialTab?: string) => {
    if (initialTab) {
      setAdminInitialTab(initialTab);
    }
    setIsAdminOpen(true);
  };

  const renderScreen = () => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname.startsWith('/payment/result')) {
        return (
          <Suspense fallback={<ScreenFallback />}>
            <PaymentResultScreen />
          </Suspense>
        );
      }

      const urlParams = new URLSearchParams(window.location.search);
      const receiptToken =
        urlParams.get('receipt_token') ||
        (window.location.pathname.startsWith('/receipt-transfer/')
          ? window.location.pathname.replace('/receipt-transfer/', '')
          : null) ||
        (window.location.hash.startsWith('#/receipt/')
          ? window.location.hash.replace('#/receipt/', '')
          : null);

      if (receiptToken) {
        return (
          <Suspense fallback={<ScreenFallback />}>
            <ReceiptTransferScreen
              token={receiptToken}
              onBack={() => {
                if (window.history.pushState) {
                  const preservedHash = window.location.hash && window.location.hash.includes('tgWebAppData')
                    ? window.location.hash
                    : '';
                  window.history.replaceState({}, '', `/${preservedHash}`);
                }
                navigate('home');
              }}
            />
          </Suspense>
        );
      }
    }
    switch (currentScreen) {
      case 'home':
        return <HomeScreen />;
      case 'categories':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <CategoriesScreen />
          </Suspense>
        );
      case 'catalog':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <CatalogScreen />
          </Suspense>
        );
      case 'search':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <SearchScreen />
          </Suspense>
        );
      case 'favorites':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <FavoritesScreen />
          </Suspense>
        );
      case 'cart':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <CartScreen />
          </Suspense>
        );
      case 'checkout':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <CheckoutScreen />
          </Suspense>
        );
      case 'address_manager':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <DeliveryAddressScreen />
          </Suspense>
        );
      case 'order_confirmation':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <OrderConfirmationScreen />
          </Suspense>
        );
      case 'orders':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <MyOrdersScreen />
          </Suspense>
        );
      case 'referral':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <ReferralScreen
              customer={customer}
              language={language}
              onBack={() => navigate('profile')}
              onNavigateToCatalog={() => navigate('catalog')}
            />
          </Suspense>
        );
      case 'flash_sales':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <FlashSalesScreen
              onBack={() => navigate('home')}
              onSelectProduct={openProductDetails}
            />
          </Suspense>
        );
      case 'bundles':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <BundlesScreen
              onBack={() => navigate('home')}
              onSelectProduct={openProductDetails}
            />
          </Suspense>
        );
      case 'profile': {
        const effTgId = String(
          telegramService.getTelegramUserId() ||
            customer?.telegram_user_id ||
            customer?.telegramId ||
            adminUser?.telegram_id ||
            ''
        ).trim();
        const effTgUname = String(
          telegramService.getTelegramUsername() ||
            customer?.telegramUsername ||
            customer?.username ||
            adminUser?.username ||
            ''
        ).trim();

        if (!viewAsCustomer && (isSuperAdmin || userRole === 'super_admin')) {
          return (
            <SuperAdminProfile
              adminUser={adminUser}
              effectiveTgId={effTgId}
              effectiveTgUsername={effTgUname}
              onNavigateToModule={(mod) => navigate('admin_engine', { module: mod })}
              onOpenPos={() => navigate('pos')}
              onOpenHome={() => navigate('home')}
              onLogout={logoutCustomer}
              showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
            />
          );
        }

        if (!viewAsCustomer && (userRole === 'admin' || (isAdminRole && !isSuperAdmin))) {
          return (
            <AdminProfileView
              adminUser={adminUser}
              effectiveTgId={effTgId}
              effectiveTgUsername={effTgUname}
              isSuperAdmin={false}
              onNavigateToModule={(mod) => navigate('admin_engine', { module: mod })}
              onOpenPos={() => navigate('pos')}
              onSwitchToCustomerView={() => setViewAsCustomer(true)}
              onLogout={logoutCustomer}
              showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
            />
          );
        }

        if (!viewAsCustomer && userRole === 'cashier') {
          return (
            <Suspense fallback={<ScreenFallback />}>
              <UniversalPosScreen />
            </Suspense>
          );
        }

        if (userRole === 'customer' || userRole === 'courier' || viewAsCustomer) {
          return (
            <ProfileScreen
              onOpenAdmin={handleOpenAdmin}
              onOpenTelegramBridge={() => setIsTelegramModalOpen(true)}
            />
          );
        }

        return (
          <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-base font-black text-stone-900 dark:text-white">
              Foydalanuvchi roli aniqlanmadi
            </h2>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Bosh sahifaga qaytish
            </button>
          </div>
        );
      }
      case 'cashier':
      case 'pos':
      case 'pos_login':
        if (!isAdminRole && !isSuperAdmin && userRole !== 'admin' && userRole !== 'super_admin' && userRole !== 'cashier') {
          return (
            <div data-testid="access-denied" className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h1 className="text-lg font-black text-stone-900 dark:text-white">
                  403 — Access Denied
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Kassa (POS) bo‘limiga kirish uchun xodim ruxsati talab qilinadi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('home')}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Bosh sahifaga qaytish
              </button>
            </div>
          );
        }
        return (
          <Suspense fallback={<ScreenFallback />}>
            <UniversalPosScreen />
          </Suspense>
        );
      case 'courier':
        if (userRole !== 'courier' && !isAdminRole && !isSuperAdmin) {
          return <HomeScreen />;
        }
        return (
          <Suspense fallback={<ScreenFallback />}>
            <CourierScreen onBack={() => navigate('profile')} />
          </Suspense>
        );
      case 'payment_result':
        return (
          <Suspense fallback={<ScreenFallback />}>
            <PaymentResultScreen />
          </Suspense>
        );
      case 'admin_engine':
      case 'warehouse':
        if (!isAdminRole && !isSuperAdmin && userRole !== 'admin' && userRole !== 'super_admin') {
          return (
            <div data-testid="access-denied" className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-3xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                <ShieldAlert className="w-8 h-8" />
              </div>
              <div className="space-y-1 max-w-sm">
                <h1 className="text-lg font-black text-stone-900 dark:text-white">
                  403 — Access Denied
                </h1>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Ushbu boshqaruv sahifasi faqat Super Admin va ruxsat etilgan Administratorlar uchun ochiq.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('home')}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Bosh sahifaga qaytish
              </button>
            </div>
          );
        }
        return (
          <Suspense fallback={<ScreenFallback />}>
            <AdminEngineScreen
              initialModule={currentScreen === 'warehouse' ? 'inventory' : (screenParams?.module || 'dashboard')}
              onExit={() => navigate('home')}
            />
          </Suspense>
        );
      default:
        return <HomeScreen />;
    }
  };

  if (lifecyclePhase !== 'READY' || !isRoleResolved) {
    return (
      <AppStartupScreen
        phase={lifecyclePhase === 'READY' ? 'AUTHENTICATING' : lifecyclePhase}
        error={lifecycleError}
        onRetry={retryLifecycle}
        onContinueGuest={continueAsGuest}
      />
    );
  }

  // Full-viewport Sahar.uz 9.3.7 UI for Admin & Kassa (POS) — bypasses MobileFrame
  const isStaffAdminScreen = currentScreen === 'admin_engine' || currentScreen === 'warehouse';
  const isStaffPosScreen =
    currentScreen === 'cashier' ||
    currentScreen === 'pos' ||
    currentScreen === 'pos_login' ||
    (currentScreen === 'profile' && !viewAsCustomer && userRole === 'cashier');
  const hasAdminAccess = isAdminRole || isSuperAdmin || userRole === 'admin' || userRole === 'super_admin';
  const hasPosAccess = hasAdminAccess || userRole === 'cashier';

  const hasReceiptOrPaymentOverride =
    typeof window !== 'undefined' &&
    (window.location.pathname.startsWith('/payment/result') ||
      window.location.pathname.startsWith('/receipt-transfer/') ||
      window.location.hash.startsWith('#/receipt/') ||
      new URLSearchParams(window.location.search).has('receipt_token'));

  if (
    !useLegacyUi &&
    !hasReceiptOrPaymentOverride &&
    ((isStaffAdminScreen && hasAdminAccess) || (isStaffPosScreen && hasPosAccess))
  ) {
    const mode = resolveSahar937Mode(currentScreen, screenParams?.module);
    return (
      <>
        <SaharAdmin937Frame
          mode={mode}
          onExit={() => {
            if (isStaffPosScreen && currentScreen === 'profile' && userRole === 'cashier') {
              setViewAsCustomer(true);
            } else {
              navigate('home');
            }
          }}
          onOpenLegacy={() => setUseLegacyUi(true)}
        />
        <Toast />
      </>
    );
  }

  return (
    <MobileFrame>
      <div className="relative min-h-full w-full max-w-full flex flex-col bg-[#FDFBF7] dark:bg-stone-900 text-stone-900 dark:text-stone-100 transition-colors overflow-x-hidden box-border">
        {/* Offline Connection Status Indicator */}
        <OfflineIndicator />

        {/* Active Screen */}
        <ScreenErrorBoundary
          screenName={currentScreen}
          onNavigateHome={() => navigate('home')}
        >
          {renderScreen()}
        </ScreenErrorBoundary>

        {/* Global Product Details Modal / Sheet */}
        {activeProductModal && (
          <Suspense fallback={null}>
            <ProductDetailsScreen key={activeProductModal.id}
              product={activeProductModal}
              onClose={closeProductDetails}
            />
          </Suspense>
        )}

        {/* Admin Catalog & Orders Management Drawer (strictly staff-only) */}
        {isAdminOpen && (isAdminRole || isSuperAdmin || userRole === 'admin' || userRole === 'super_admin') && (
          <Suspense fallback={null}>
            <AdminCatalogDrawer
              isOpen={isAdminOpen}
              onClose={() => setIsAdminOpen(false)}
              initialTab={adminInitialTab}
            />
          </Suspense>
        )}

        {/* Telegram Mini App Bridge Preview Modal */}
        {isTelegramModalOpen && (
          <Suspense fallback={null}>
            <TelegramBridgeModal
              isOpen={isTelegramModalOpen}
              onClose={() => setIsTelegramModalOpen(false)}
            />
          </Suspense>
        )}

        {/* Bonus Center Modal (Phase 17) */}
        {isBonusCenterOpen && (
          <Suspense fallback={null}>
            <BonusCenterModal
              isOpen={isBonusCenterOpen}
              onClose={() => setIsBonusCenterOpen(false)}
              initialTab={bonusCenterInitialTab}
            />
          </Suspense>
        )}

        {/* Notification Center Modal */}
        {isNotificationCenterOpen && (
          <Suspense fallback={null}>
            <NotificationCenterModal
              isOpen={isNotificationCenterOpen}
              onClose={() => setIsNotificationCenterOpen(false)}
              onOpenBonuses={() => setIsBonusCenterOpen(true)}
            />
          </Suspense>
        )}

        {/* Notification Settings Modal */}
        {isNotificationSettingsOpen && (
          <Suspense fallback={null}>
            <NotificationSettingsModal
              isOpen={isNotificationSettingsOpen}
              onClose={() => setIsNotificationSettingsOpen(false)}
            />
          </Suspense>
        )}

        {/* Floating Sticky Cart Summary Bar */}
        <StickyCartBar />

        {/* Persistent Bottom Navigation */}
        <BottomNav />

        {/* Notification Toast Stack */}
        <Toast />
      </div>
    </MobileFrame>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <MainAppContent />
        <GlobalSwipeUndoToast />
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;
