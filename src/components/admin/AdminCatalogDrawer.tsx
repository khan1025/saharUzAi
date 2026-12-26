import React, { useState, useEffect } from 'react';
import {
  X,
  LayoutDashboard,
  Package,
  Layers,
  ShoppingBag,
  Users,
  Settings,
  ShieldCheck,
  LogOut,
  Sparkles,
  Bell,
  BarChart3,
  Bot,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { authService } from '../../services/authService';
import { db } from '../../services/database';
import { AdminUser, Product } from '../../types';
import { AdminLoginModal } from './AdminLoginModal';
import { AdminDashboardTab } from './AdminDashboardTab';
import { AdminProductsTab } from './AdminProductsTab';
import { AdminCategoriesTab } from './AdminCategoriesTab';
import { AdminOrdersTab } from './AdminOrdersTab';
import { AdminCustomersTab } from './AdminCustomersTab';
import { AdminDeliverySettingsTab } from './AdminDeliverySettingsTab';
import { AdminPricingTab } from './AdminPricingTab';
import { InventoryAlertCenter } from './InventoryAlertCenter';
import { BusinessAnalyticsDashboard } from './BusinessAnalyticsDashboard';
import { AdminAiChat } from './AdminAiChat';
import { AdminTeamTab } from './AdminTeamTab';
import { AdminSystemSettingsTab } from './AdminSystemSettingsTab';
import { AdminBonusTab } from './AdminBonusTab';
import { AdminReferralView } from './AdminReferralView';
import { AdminPromotionsTab } from './AdminPromotionsTab';
import { AdminBundlesTab } from './AdminBundlesTab';
import { AdminReviewsTab } from './AdminReviewsTab';
import { AdminPaymentsTab } from './AdminPaymentsTab';
import { WarehouseInventoryCenter } from '../inventory/WarehouseInventoryCenter';
import { Gift, Flame, PackageCheck, Star, Clock, Barcode, CreditCard } from 'lucide-react';

interface AdminCatalogDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: AdminTab;
}

export type AdminTab =
  | 'dashboard'
  | 'inventory'
  | 'products'
  | 'payments'
  | 'promotions'
  | 'bundles'
  | 'pricing'
  | 'alerts'
  | 'analytics'
  | 'sahar_ai'
  | 'bonuses'
  | 'referrals'
  | 'reviews'
  | 'delivery_slots'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'team'
  | 'settings';

export const AdminCatalogDrawer: React.FC<AdminCatalogDrawerProps> = ({
  isOpen,
  onClose,
  initialTab,
}) => {
  const { showToast, language, setUserRole, setAdminUser, setAppMode } = useApp();

  const [adminSession, setAdminSession] = useState<{
    isAuthenticated: boolean;
    user: AdminUser | null;
  }>(() => authService.getAdminSession());

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab || 'dashboard');
  const [openAddProductModalTrigger, setOpenAddProductModalTrigger] = useState(false);
  const [editingProductTarget, setEditingProductTarget] = useState<Product | null>(null);
  const [activeAlertsCount, setActiveAlertsCount] = useState<number>(
    () => db.getInventoryAlerts().filter((a) => a.status === 'ACTIVE').length
  );

  useEffect(() => {
    if (initialTab && isOpen) {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOpen]);

  useEffect(() => {
    const unsub = db.subscribe(() => {
      setActiveAlertsCount(db.getInventoryAlerts().filter((a) => a.status === 'ACTIVE').length);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (isOpen) {
      const session = authService.getAdminSession();
      setAdminSession(session);
      if (!session.isAuthenticated) {
        setIsLoginModalOpen(true);
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleLoginSuccess = (user: AdminUser) => {
    setAdminSession({ isAuthenticated: true, user });
    setAdminUser(user);
    const norm = String(user.role || 'admin').toLowerCase();
    setUserRole(
      norm === 'super_admin'
        ? 'super_admin'
        : norm === 'cashier'
        ? 'cashier'
        : 'admin'
    );
    setAppMode('ADMIN');
    setIsLoginModalOpen(false);
    showToast(
      language === 'uz'
        ? `Xush kelibsiz, ${user.name}!`
        : `Добро пожаловать, ${user.name}!`,
      'success'
    );
  };

  const handleLogout = () => {
    authService.logoutAdmin();
    setAdminSession({ isAuthenticated: false, user: null });
    setIsLoginModalOpen(true);
  };

  const handleOpenAddProduct = () => {
    setActiveTab('products');
    setEditingProductTarget(null);
    setOpenAddProductModalTrigger(true);
  };

  const handleEditProductFromDashboard = (prod: Product) => {
    setActiveTab('products');
    setEditingProductTarget(prod);
    setOpenAddProductModalTrigger(true);
  };

  if (!adminSession.isAuthenticated) {
    return isLoginModalOpen ? (
      <AdminLoginModal
        isOpen={isLoginModalOpen}
        onClose={onClose}
        onSuccess={handleLoginSuccess}
      />
    ) : null;
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-sm animate-fade-in flex justify-end">
      {/* Main Admin Drawer Sheet */}
      <div className="w-full max-w-4xl bg-zinc-50 dark:bg-zinc-950 h-full flex flex-col shadow-2xl overflow-hidden border-l border-zinc-200 dark:border-zinc-800">
        {/* Admin Header */}
        <div className="p-4 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-600 flex items-center justify-center text-white font-extrabold shadow-md shadow-red-600/30">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-extrabold text-base text-zinc-900 dark:text-zinc-100 leading-tight">
                  SAHAR.UZ Boshqaruv Paneli
                </h2>
                <span className="px-2 py-0.5 bg-red-100 dark:bg-red-950/80 text-red-600 text-[10px] font-extrabold rounded-full uppercase tracking-wider">
                  Admin Pro
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                {adminSession.user
                  ? `${adminSession.user.name} (${adminSession.user.username})`
                  : 'Sahardan arzon narxlar!'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {adminSession.isAuthenticated && (
              <button
                onClick={handleLogout}
                className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-red-50 hover:text-red-600 text-zinc-500 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                title="Chiqish"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Chiqish</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="w-9 h-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="px-4 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none shrink-0">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'dashboard'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
            <span>Ko‘rsatkichlar (Dashboard)</span>
          </button>

          <button
            onClick={() => setActiveTab('inventory')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'inventory'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Barcode className="w-4 h-4 text-emerald-400" />
            <span>📦 Ombor, Srok & Shtrix-kod</span>
          </button>

          <button
            onClick={() => setActiveTab('products')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'products'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Mahsulotlar (Katalog)</span>
          </button>

          <button
            onClick={() => setActiveTab('promotions')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'promotions'
                ? 'bg-orange-500 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Flame className="w-4 h-4 text-orange-400" />
            <span>🔥 Aksiyalar & Flash Sale (Phase 11)</span>
          </button>

          <button
            onClick={() => setActiveTab('bundles')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'bundles'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <PackageCheck className="w-4 h-4 text-indigo-400" />
            <span>📦 Komplektlar / Paketlar (Phase 9)</span>
          </button>

          <button
            onClick={() => setActiveTab('pricing')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'pricing'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>📈 Tannarx & Foyda (Phase 21)</span>
          </button>

          <button
            onClick={() => setActiveTab('alerts')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all relative ${
              activeTab === 'alerts'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Bell className="w-4 h-4 text-amber-400" />
            <span>🔔 Kam Qolganlar</span>
            {activeAlertsCount > 0 && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-black bg-red-500 text-white animate-pulse">
                {activeAlertsCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('analytics')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'analytics'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>📊 Biznes Tahlil (Phase 18)</span>
          </button>

          <button
            onClick={() => setActiveTab('sahar_ai')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'sahar_ai'
                ? 'bg-gradient-to-r from-purple-600 via-indigo-600 to-emerald-600 text-white shadow-md shadow-purple-500/25'
                : 'text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/40 border border-purple-200 dark:border-purple-800/60'
            }`}
          >
            <Bot className="w-4 h-4 text-purple-400" />
            <span>🤖 SAHAR AI</span>
            <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-purple-200/80 dark:bg-purple-800 text-purple-900 dark:text-purple-100 font-mono font-black">
              Universal
            </span>
          </button>

          <button
            onClick={() => setActiveTab('bonuses')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'bonuses'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Gift className="w-4 h-4 text-amber-300" />
            <span>🎁 Maxsus Bonuslar (Phase 17)</span>
          </button>

          <button
            onClick={() => setActiveTab('referrals')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'referrals'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Gift className="w-4 h-4 text-emerald-300" />
            <span>👥 Referral & Takliflar (Phase 13)</span>
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'reviews'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Star className="w-4 h-4 text-amber-300" />
            <span>⭐ Sharhlar & Baholar (Phase 7)</span>
          </button>

          <button
            onClick={() => setActiveTab('delivery_slots')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'delivery_slots'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Clock className="w-4 h-4 text-emerald-300" />
            <span>🕒 Vaqt Slotlari (Phase 6)</span>
          </button>

          <button
            onClick={() => setActiveTab('categories')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'categories'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Bo‘limlar</span>
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'orders'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Buyurtmalar</span>
          </button>

          <button
            onClick={() => setActiveTab('payments')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'payments'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <CreditCard className="w-4 h-4 text-emerald-300" />
            <span>💳 To‘lovlar (Click/Payme/Xazna/Paynet)</span>
          </button>

          <button
            onClick={() => setActiveTab('customers')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'customers'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Mijozlar</span>
          </button>

          <button
            onClick={() => setActiveTab('team')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'team'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-amber-300" />
            <span>🛡️ Adminlar & RBAC</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              activeTab === 'settings'
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>⚙️ Tizim Sozlamalari</span>
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
          {adminSession.isAuthenticated ? (
            <>
              {activeTab === 'dashboard' && (
                <AdminDashboardTab
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onOpenAddProduct={handleOpenAddProduct}
                  onEditProduct={handleEditProductFromDashboard}
                />
              )}

              {activeTab === 'inventory' && (
                <WarehouseInventoryCenter
                  showToast={(msg, type) =>
                    showToast(msg, type === 'error' ? 'warning' : (type as any))
                  }
                />
              )}

              {activeTab === 'products' && (
                <AdminProductsTab
                  initialOpenAddModal={openAddProductModalTrigger}
                  editingProductInitial={editingProductTarget}
                  onClearInitialModal={() => {
                    setOpenAddProductModalTrigger(false);
                    setEditingProductTarget(null);
                  }}
                />
              )}

              {activeTab === 'promotions' && <AdminPromotionsTab />}

              {activeTab === 'bundles' && <AdminBundlesTab />}

              {activeTab === 'pricing' && <AdminPricingTab />}

              {activeTab === 'alerts' && <InventoryAlertCenter />}

              {activeTab === 'analytics' && <BusinessAnalyticsDashboard />}

              {activeTab === 'sahar_ai' && (
                <AdminAiChat
                  onNavigateModule={(targetTab) => {
                    const map: Record<string, AdminTab> = {
                      overview: 'dashboard',
                      dashboard: 'dashboard',
                      inventory: 'inventory',
                      intake: 'inventory',
                      suppliers: 'inventory',
                      products: 'products',
                      payments: 'payments',
                      cash_register: 'payments',
                      promotions: 'promotions',
                      bundles: 'bundles',
                      pricing: 'pricing',
                      finance: 'pricing',
                      alerts: 'alerts',
                      analytics: 'analytics',
                      statistics: 'analytics',
                      bonuses: 'bonuses',
                      cashback: 'bonuses',
                      categories: 'categories',
                      orders: 'orders',
                      returns: 'orders',
                      customers: 'customers',
                      team: 'team',
                      staff: 'team',
                      settings: 'settings',
                      sahar_ai: 'sahar_ai',
                    };
                    const mapped = map[targetTab] || 'dashboard';
                    setActiveTab(mapped);
                  }}
                />
              )}

              {activeTab === 'bonuses' && <AdminBonusTab />}

              {activeTab === 'referrals' && adminSession.user && (
                <AdminReferralView currentAdmin={adminSession.user} language={language} />
              )}

              {activeTab === 'reviews' && (
                <AdminReviewsTab adminUser={adminSession.user} />
              )}

              {activeTab === 'delivery_slots' && (
                <AdminDeliverySettingsTab adminUser={adminSession.user} />
              )}

              {activeTab === 'categories' && <AdminCategoriesTab />}

              {activeTab === 'orders' && <AdminOrdersTab />}

              {activeTab === 'payments' && <AdminPaymentsTab />}

              {activeTab === 'customers' && <AdminCustomersTab />}

              {activeTab === 'team' && <AdminTeamTab />}

              {activeTab === 'settings' && <AdminSystemSettingsTab />}
            </>
          ) : (
            <div className="p-12 text-center text-zinc-400">
              <ShieldCheck className="w-12 h-12 mx-auto mb-3 opacity-30 text-red-500" />
              <p className="text-sm font-semibold">Tizimga kirish talab etiladi</p>
              <button
                onClick={() => setIsLoginModalOpen(true)}
                className="mt-4 px-4 py-2 bg-red-600 text-white text-xs font-bold rounded-xl"
              >
                Kirish oynasini ochish
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
