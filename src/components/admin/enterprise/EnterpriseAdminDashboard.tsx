import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  EnterpriseAdminSidebar,
  ENTERPRISE_NAV_ITEMS,
} from './EnterpriseAdminSidebar';
import { EnterpriseGlobalHeader } from './EnterpriseGlobalHeader';
import { EnterpriseHeroBanner } from './EnterpriseHeroBanner';
import { EnterpriseKpiGrid } from './EnterpriseKpiGrid';
import { EnterpriseQuickActions } from './EnterpriseQuickActions';
import { EnterpriseSalesChart } from './EnterpriseSalesChart';
import { EnterpriseTopProducts } from './EnterpriseTopProducts';
import { EnterpriseOrderStatusDonut } from './EnterpriseOrderStatusDonut';
import { EnterpriseNotificationsPanel } from './EnterpriseNotificationsPanel';
import { EnterpriseActivityTimeline } from './EnterpriseActivityTimeline';
import { EnterpriseBranchSales } from './EnterpriseBranchSales';
import { EnterpriseMarketingBanner } from './EnterpriseMarketingBanner';
import { EnterpriseAdminProfileTab } from './EnterpriseAdminProfileTab';
import { AdminErrorBoundary } from '../AdminErrorBoundary';

// Modals
import { ProfessionalInboundModal } from '../../inventory/ProfessionalInboundModal';
import { UniversalBarcodeScannerModal } from '../../common/UniversalBarcodeScannerModal';
import { PriceLabelPrintModal } from '../PriceLabelPrintModal';
import { InventoryCountModal } from '../../warehouse/InventoryCountModal';
import { NotificationCenterModal } from '../../notification/NotificationCenterModal';
import { AdminEngineHubModal } from './AdminEngineHubModal';
import { QuickStockViewModal } from '../quick-operations/QuickStockViewModal';
import { QuickPriceManagementModal } from '../quick-operations/QuickPriceManagementModal';
import { QuickExpiryControlModal } from '../quick-operations/QuickExpiryControlModal';
import { QuickStockMovementsModal } from '../quick-operations/QuickStockMovementsModal';
import { QuickProductSearchModal } from '../quick-operations/QuickProductSearchModal';

// Module Components for the other 17 modules
import { AdminProductsTab } from '../AdminProductsTab';
import { WarehouseInventoryCenter } from '../../inventory/WarehouseInventoryCenter';
import { AdminCashbackPosView } from '../AdminCashbackPosView';
import { AdminOrdersTab } from '../AdminOrdersTab';
import { AdminCustomersTab } from '../AdminCustomersTab';
import { AdminCouriersTab } from '../AdminCouriersTab';
import { AdminDeliverySettingsTab } from '../AdminDeliverySettingsTab';
import { BusinessAnalyticsDashboard } from '../BusinessAnalyticsDashboard';
import { AdminPromotionsTab } from '../AdminPromotionsTab';
import { AdminBannersTab } from '../AdminBannersTab';
import { AdminPromoVouchersTab } from '../AdminPromoVouchersTab';
import { AdminBundlesTab } from '../AdminBundlesTab';
import { AdminTeamTab } from '../AdminTeamTab';
import { AdminPosEmployeesTab } from '../AdminPosEmployeesTab';
import { AdminLocationsTab } from '../AdminLocationsTab';
import { BranchManagementWorkspace } from '../branches/BranchManagementWorkspace';
import { AdminSystemSettingsTab } from '../AdminSystemSettingsTab';
import { AdminAiChat } from '../AdminAiChat';
import { AdminAuditLogsTab } from '../AdminAuditLogsTab';
import { AdminPaymentsTab } from '../AdminPaymentsTab';
import { AdminSecurityTab } from '../AdminSecurityTab';
import { AdminRolesTab } from '../AdminRolesTab';
import { AdminPricingTab } from '../AdminPricingTab';
import { AdminCategoriesTab } from '../AdminCategoriesTab';
import { AutomaticPrintMonitoringView } from './AutomaticPrintMonitoringView';
import { DailyExpensesModal } from '../expenses/DailyExpensesModal';
import { DailyExpensesWorkspace } from '../expenses/DailyExpensesWorkspace';
import { DailyCashModal } from '../daily-cash/DailyCashModal';
import { DailyCashWorkspace } from '../daily-cash/DailyCashWorkspace';
import { ReceiptsManagementWorkspace } from '../receipts/ReceiptsManagementWorkspace';
import { CashHistoryWorkspace } from '../cash/CashHistoryWorkspace';
import { CashbackLoyaltyWorkspace } from '../cashback/CashbackLoyaltyWorkspace';
import { DailyReportModal } from '../daily-report/DailyReportModal';
import { DailyReportWorkspace } from '../daily-report/DailyReportWorkspace';
import { AdminFinanceDashboard } from '../finance/AdminFinanceDashboard';
import { GrowthCoachHeroCard } from '../growth/GrowthCoachHeroCard';
import { BusinessGrowthWorkspace } from '../growth/BusinessGrowthWorkspace';
import { BusinessGrowthModal } from '../growth/BusinessGrowthModal';
import { SetGrowthTargetModal } from '../growth/SetGrowthTargetModal';
import { JarvisAssistantModal } from '../jarvis/JarvisAssistantModal';
import { growthCoachService, GrowthCoachPayload } from '../../../services/growthCoachService';

import { AdminUser, Product, Order, Customer, QuickAccessDashboardStats } from '../../../types';
import { quickAccessService } from '../../../services/quickAccessService';
import { db } from '../../../services/database';
import { authService } from '../../../services/authService';
import { appNotificationService } from '../../../services/appNotificationService';
import { adminMetricsService } from '../../../services/adminMetricsService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import {
  ChevronLeft,
} from 'lucide-react';

export interface EnterpriseAdminDashboardProps {
  initialModule?: string;
  adminUser: AdminUser | null;
  effectiveTgId: string;
  effectiveTgUsername: string;
  isSuperAdmin: boolean;
  onExitToCustomerView?: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const EnterpriseAdminDashboard: React.FC<EnterpriseAdminDashboardProps> = ({
  initialModule = 'dashboard',
  adminUser,
  effectiveTgId,
  effectiveTgUsername,
  isSuperAdmin,
  onExitToCustomerView,
  showToast,
}) => {
  // Navigation state
  const [activeModule, setActiveModule] = useState<string>(initialModule);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Live Data States
  const [stats, setStats] = useState<QuickAccessDashboardStats | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTashkentDateString());
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');
  const [systemSettings, setSystemSettings] = useState(() => db.getSystemSettings());

  // Interactive Modals
  const [showInboundModal, setShowInboundModal] = useState(false);
  const [inboundMode, setInboundMode] = useState<'hub' | 'manual' | 'ocr' | 'barcode' | 'pdf_upload' | 'history'>('hub');
  const [showBarcodeScannerModal, setShowBarcodeScannerModal] = useState(false);
  const [showPriceLabelsModal, setShowPriceLabelsModal] = useState(false);
  const [showInventoryCountModal, setShowInventoryCountModal] = useState(false);
  const [showNotificationCenter, setShowNotificationCenter] = useState(false);
  const [showHubModal, setShowHubModal] = useState(false);
  const [selectedProductsForLabels, setSelectedProductsForLabels] = useState<Product[]>([]);
  const [showStockViewModal, setShowStockViewModal] = useState(false);
  const [showPriceManagementModal, setShowPriceManagementModal] = useState(false);
  const [showExpiryControlModal, setShowExpiryControlModal] = useState(false);
  const [showStockMovementsModal, setShowStockMovementsModal] = useState(false);
  const [showProductSearchModal, setShowProductSearchModal] = useState(false);
  const [showDailyExpensesModal, setShowDailyExpensesModal] = useState(false);
  const [dailyExpensesInitialTab, setDailyExpensesInitialTab] = useState<'expenses' | 'stock_out' | 'quick_out' | 'suppliers' | 'analytics' | 'audit'>('expenses');
  const [showDailyCashModal, setShowDailyCashModal] = useState(false);
  const [showDailyReportModal, setShowDailyReportModal] = useState(false);
  const [showGrowthModal, setShowGrowthModal] = useState(false);
  const [showSetTargetModal, setShowSetTargetModal] = useState(false);
  const [showJarvisModal, setShowJarvisModal] = useState(false);
  const [growthPayload, setGrowthPayload] = useState<GrowthCoachPayload>(() =>
    growthCoachService.getGrowthPayload()
  );
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(() =>
    adminMetricsService.getMetrics().badges.notifications
  );

  const refreshGrowth = useCallback(() => {
    setGrowthPayload(growthCoachService.getGrowthPayload(true));
  }, []);

  // Synchronize unread notifications from centralized SSOT and backend growth targets
  useEffect(() => {
    const updateNotifs = (e?: any) => {
      if (e?.detail && typeof e.detail.unreadCount === 'number') {
        setUnreadNotificationsCount(Math.max(0, Number(e.detail.unreadCount) || 0));
      } else {
        setUnreadNotificationsCount(adminMetricsService.getMetrics().badges.notifications);
      }
    };
    const unsubMetrics = adminMetricsService.subscribe((m) => {
      setUnreadNotificationsCount(m.badges.notifications);
    });
    const unsubNotif = appNotificationService.subscribe(() => {
      setUnreadNotificationsCount(appNotificationService.getAdminCounts().unreadCount);
    });
    window.addEventListener('sahar:notifications-updated', updateNotifs);
    growthCoachService.fetchTargetsFromServer().then(() => refreshGrowth()).catch(() => {});
    return () => {
      unsubMetrics();
      unsubNotif();
      window.removeEventListener('sahar:notifications-updated', updateNotifs);
    };
  }, [refreshGrowth]);

  // Load stats
  const fetchDashboardStats = useCallback(async () => {
    try {
      const s = await quickAccessService.getStats(selectedDate);
      if (s) setStats(s);
    } catch {
      // fallback
    }
  }, [selectedDate]);

  useEffect(() => {
    fetchDashboardStats();
  }, [fetchDashboardStats]);

  // Sync system settings
  useEffect(() => {
    setSystemSettings(db.getSystemSettings());
    const unsub = db.subscribe(() => {
      setSystemSettings(db.getSystemSettings());
    });
    return () => unsub();
  }, []);

  // Handle Banner Update
  const handleUpdateBanner = async (imageBase64: string, quote: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/admin/banner-upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authService.getAdminToken()}`,
          'X-Telegram-Id': effectiveTgId,
        },
        body: JSON.stringify({ imageBase64, quote }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setSystemSettings(db.getSystemSettings());
          return true;
        }
      }
    } catch {
      // fallback to local db
    }

    const updated = db.updateSystemSettings({
      admin_banner_image: imageBase64 || undefined,
      admin_banner_quote: quote || undefined,
    });
    setSystemSettings(updated);
    return true;
  };

  // Handle Admin Profile Update
  const handleUpdateAdminProfile = async (updated: Partial<AdminUser>): Promise<boolean> => {
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authService.getAdminToken()}`,
          ...(effectiveTgId ? { 'X-Telegram-User-Id': effectiveTgId } : {}),
        },
        body: JSON.stringify(updated),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          db.setAdminSession(true, data.user);
          return true;
        }
      }
    } catch {
      // fallback to local db
    }

    if (adminUser?.id) {
      try {
        db.updateAdmin(adminUser.id, updated as any);
        const refreshed = db.getAdminById(adminUser.id);
        if (refreshed) {
          db.setAdminSession(true, refreshed);
        }
        return true;
      } catch {}
    }
    return true;
  };

  // Handle Logout
  const handleLogout = async () => {
    await authService.logoutAdmin();
    showToast('Tizimdan chiqildi', 'info');
    onExitToCustomerView?.();
  };

  // Quick Action Handlers
  const handleOpenInboundManual = () => {
    setInboundMode('manual');
    setShowInboundModal(true);
  };

  const handleOpenInboundOcr = () => {
    setInboundMode('ocr');
    setShowInboundModal(true);
  };

  const handleOpenBarcodeScanner = () => {
    setShowBarcodeScannerModal(true);
  };

  const handleOpenAddProduct = () => {
    setActiveModule('products');
  };

  const handleOpenPriceLabels = () => {
    const allProds = db.getProducts();
    setSelectedProductsForLabels(allProds.slice(0, 8));
    setShowPriceLabelsModal(true);
  };

  const handleOpenInventoryCount = () => {
    setShowInventoryCountModal(true);
  };

  // Search Selection Handler
  const handleSelectSearchResult = (type: string, item: any) => {
    if (type === 'product') {
      setActiveModule('products');
    } else if (type === 'order') {
      setActiveModule('orders');
    } else if (type === 'customer') {
      setActiveModule('customers');
    } else if (type === 'inbound') {
      setInboundMode('manual');
      setShowInboundModal(true);
    } else if (type === 'admin') {
      setActiveModule('admins');
    } else if (type === 'sale') {
      setActiveModule('pos');
    }
  };

  const pendingOrders = stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0;

  // Render Content Based on Active Module
  const renderMainContent = () => {
    switch (activeModule) {
      case 'profile':
        return (
          <EnterpriseAdminProfileTab
            adminUser={adminUser}
            effectiveTgId={effectiveTgId}
            effectiveTgUsername={effectiveTgUsername}
            isSuperAdmin={isSuperAdmin}
            onUpdateProfile={handleUpdateAdminProfile}
            onLogout={handleLogout}
            onSwitchToCustomerView={onExitToCustomerView}
            onOpenSecurity={() => setActiveModule('security')}
            onOpenGrowth={() => setShowGrowthModal(true)}
            showToast={showToast}
          />
        );

      case 'dashboard':
        return (
          <div className="space-y-4 animate-in fade-in duration-150">
            {/* 1. Hero Welcome Banner matching reference */}
            <EnterpriseHeroBanner
              adminUser={adminUser}
              isSuperAdmin={isSuperAdmin}
              selectedBranch={selectedBranch}
              onSelectBranch={setSelectedBranch}
              onOpenQuickScan={handleOpenBarcodeScanner}
              onOpenEditProfile={() => setActiveModule('profile')}
              customBannerImage={systemSettings?.admin_banner_image}
              customQuote={systemSettings?.admin_banner_quote}
              onUpdateBanner={handleUpdateBanner}
              showToast={showToast}
            />

            {/* 2. Top Professional Growth Coach Hero Card (Section 1 & 2) */}
            <GrowthCoachHeroCard
              summary={growthPayload.summary}
              primaryRecommendation={growthPayload.topThreeRecommendations[0]}
              onOpenDetails={() => setShowGrowthModal(true)}
              onEditTarget={() => setShowSetTargetModal(true)}
              onExecuteRecommendation={(rec) => {
                if (rec.actionLink?.module) {
                  setActiveModule(rec.actionLink.module);
                }
              }}
            />

            {/* 3. Bugungi biznes holati (4 KPI Cards) */}
            <EnterpriseKpiGrid
              stats={stats}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onNavigateToTab={setActiveModule}
            />

            {/* 4. Tezkor amallar (8 Colored Squircle Cards) */}
            <EnterpriseQuickActions
              onOpenDailyCash={() => setShowDailyCashModal(true)}
              onOpenDailyReport={() => setShowDailyReportModal(true)}
              onOpenInbound={() => {
                setInboundMode('hub');
                setShowInboundModal(true);
              }}
              onOpenStockOut={() => {
                setDailyExpensesInitialTab('stock_out');
                setShowDailyExpensesModal(true);
              }}
              onOpenDailyExpenses={() => {
                setDailyExpensesInitialTab('expenses');
                setShowDailyExpensesModal(true);
              }}
              onOpenStockView={() => setShowStockViewModal(true)}
              onOpenCouriers={() => setActiveModule('couriers')}
              onOpenOrders={() => setActiveModule('orders')}
              onOpenPriceManagement={() => setShowPriceManagementModal(true)}
              onOpenProductSearch={() => setShowProductSearchModal(true)}
              onOpenPriceLabels={handleOpenPriceLabels}
              onViewAll={() => setShowHubModal(true)}
            />

            {/* 4. Sotuv grafigi (Spline Area Curve) */}
            <EnterpriseSalesChart
              data={stats?.dailySalesPoints}
              totalSales={stats?.todaySalesTotal ?? 0}
              salesGrowthPercent={stats?.salesChangePercent ?? null}
            />

            {/* 5. Dual Row 1: Top mahsulotlar & Buyurtmalar holati (Responsive 1-col on mobile, 2-col on desktop) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4 w-full min-w-0">
              <EnterpriseTopProducts
                products={stats?.topSellingProducts}
                onViewAll={() => setShowHubModal(true)}
                onSelectProduct={() => setActiveModule('products')}
              />
              <EnterpriseOrderStatusDonut
                counts={stats?.orderStatusCounts}
                onSelectStatus={() => setActiveModule('orders')}
              />
            </div>

            {/* 6. Dual Row 2: Bildirishnomalar & So‘nggi faoliyat (Responsive 1-col on mobile, 2-col on desktop) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4 w-full min-w-0">
              <EnterpriseNotificationsPanel
                notifications={appNotificationService.getNotifications()}
                onViewAll={() => setShowNotificationCenter(true)}
                onSelectNotification={() => setShowNotificationCenter(true)}
              />
              <EnterpriseActivityTimeline
                logs={db.getAuditLogs()}
                onViewAll={() => setActiveModule('audit')}
                onSelectActivity={() => setActiveModule('audit')}
              />
            </div>

            {/* 7. Filiallar bo‘yicha savdo */}
            <EnterpriseBranchSales
              branches={stats?.branchSales}
              onSelectBranch={(bId) => {
                setSelectedBranch(bId);
                showToast(`Filial tanlandi: ${bId}`, 'info');
              }}
            />

            {/* 8. Marketing Banner */}
            <EnterpriseMarketingBanner
              onOpenPromotions={() => setActiveModule('marketing')}
            />
          </div>
        );

      case 'products':
        return <AdminProductsTab />;
      case 'categories':
        return <AdminCategoriesTab />;
      case 'inventory':
      case 'ombor':
        return (
          <WarehouseInventoryCenter
            initialTab="PRODUCTS"
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : (type === 'success' ? 'success' : 'info'))}
          />
        );
      case 'pos':
      case 'cashback_pos':
        return <AdminCashbackPosView />;
      case 'pos_receipts':
      case 'cheklar':
      case 'receipts':
      case 'kvitansiyalar':
        return (
          <ReceiptsManagementWorkspace
            onExit={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : (type === 'success' ? 'success' : 'info'))}
          />
        );
      case 'cash_history':
      case 'kassa-tarixi':
      case 'kassa_tarixi':
      case 'z-reports':
      case 'z_reports':
        return (
          <CashHistoryWorkspace
            onExit={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : (type === 'success' ? 'success' : 'info'))}
          />
        );
      case 'pricing':
        return <AdminPricingTab />;
      case 'payments':
        return <AdminPaymentsTab />;
      case 'cashback':
      case 'loyalty':
      case 'sodiqlik':
        return (
          <CashbackLoyaltyWorkspace
            onExit={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : (type === 'success' ? 'success' : 'info'))}
          />
        );
      case 'orders':
        return <AdminOrdersTab />;
      case 'auto_printing':
      case 'printing':
      case 'print_monitoring':
        return (
          <AutomaticPrintMonitoringView
            showToast={(msg, type) => showToast(msg, type === 'warning' ? 'info' : type)}
          />
        );
      case 'customers':
        return <AdminCustomersTab />;
      case 'couriers':
        return <AdminCouriersTab />;
      case 'delivery':
        return <AdminDeliverySettingsTab />;
      case 'smart_receiving':
      case 'inbound_ocr':
        return (
          <WarehouseInventoryCenter
            initialTab="RECEIVING"
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : (type === 'success' ? 'success' : 'info'))}
          />
        );
      case 'labels':
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between bg-white p-4 rounded-2xl border border-slate-200">
              <div>
                <h3 className="font-heading font-black text-slate-900 text-sm">
                  Narx yorliqlari tizimi
                </h3>
                <p className="text-xs text-slate-500">
                  Shtrix-kodli narx yorliqlarini chop etish va konfiguratsiya
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenPriceLabels}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                <span>Chop etish oynasini ochish</span>
                <span>➔</span>
              </button>
            </div>
            <AdminProductsTab />
          </div>
        );
      case 'daily_expenses':
      case 'expenses':
        return (
          <DailyExpensesWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={showToast}
          />
        );
      case 'daily_cash':
      case 'daily-cash':
      case 'kunlik_kassa':
      case 'kunlik-kassa':
        return (
          <DailyCashWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={showToast}
          />
        );
      case 'daily_report':
      case 'daily-report':
      case 'kunlik_hisobot':
      case 'kunlik-hisobot':
      case 'supplier_ledger':
      case 'qarzlar':
        return (
          <DailyReportWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={showToast}
          />
        );
      case 'finance':
        return <AdminFinanceDashboard />;
      case 'growth':
      case 'growth_coach':
      case 'osish_markazi':
      case 'o‘sish':
        return (
          <BusinessGrowthWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={showToast}
            onNavigateModule={(mod) => setActiveModule(mod)}
          />
        );
      case 'analytics':
      case 'sales':
      case 'product_analytics':
      case 'search_analytics':
      case 'peak_hours':
        return <BusinessAnalyticsDashboard />;
      case 'marketing':
      case 'promotions':
        return <AdminPromotionsTab />;
      case 'banners':
        return <AdminBannersTab />;
      case 'promo_vouchers':
        return <AdminPromoVouchersTab />;
      case 'bundles':
        return <AdminBundlesTab />;
      case 'admins':
        return <AdminTeamTab />;
      case 'pos_employees':
      case 'employees':
      case 'xodimlar':
      case 'kassirlar':
        return (
          <AdminPosEmployeesTab
            adminUser={adminUser}
            isSuperAdmin={isSuperAdmin}
            showToast={showToast}
          />
        );
      case 'roles':
        return <AdminRolesTab />;
      case 'branches':
        return <BranchManagementWorkspace adminUser={adminUser} isSuperAdmin={isSuperAdmin} showToast={showToast} />;
      case 'settings':
      case 'languages':
      case 'health':
        return <AdminSystemSettingsTab />;
      case 'sahar_ai':
        return <AdminAiChat />;
      case 'audit':
        return <AdminAuditLogsTab />;
      case 'integrations':
        return <AdminPaymentsTab />;
      case 'security':
        return <AdminSecurityTab />;
      case 'engine':
      case 'hub':
      case 'engine_hub':
      case 'admin_engine':
        return (
          <AdminEngineHubModal
            isOpen={true}
            onClose={() => setActiveModule('dashboard')}
            onSelectModule={(mod) => setActiveModule(mod)}
            activeModule={activeModule}
            adminUser={adminUser}
            isSuperAdmin={isSuperAdmin}
            stats={stats}
            onExitToCustomerView={onExitToCustomerView}
          />
        );
      default:
        return (
          <div className="space-y-4 animate-in fade-in duration-150">
            <EnterpriseHeroBanner
              adminUser={adminUser}
              isSuperAdmin={isSuperAdmin}
              selectedBranch={selectedBranch}
              onSelectBranch={setSelectedBranch}
              onOpenQuickScan={handleOpenBarcodeScanner}
              onOpenEditProfile={() => setActiveModule('profile')}
              customBannerImage={systemSettings?.admin_banner_image}
              customQuote={systemSettings?.admin_banner_quote}
              onUpdateBanner={handleUpdateBanner}
              showToast={showToast}
            />
            <EnterpriseKpiGrid
              stats={stats}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onNavigateToTab={setActiveModule}
            />
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex font-sans antialiased selection:bg-red-500 selection:text-white w-full max-w-full overflow-x-hidden box-border">
      {/* 1. Left Dark Red / Navy Sidebar (Desktop & Mobile Drawer) */}
      <EnterpriseAdminSidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        pendingOrdersCount={pendingOrders}
        adminUser={adminUser}
        isSuperAdmin={isSuperAdmin}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onLogout={handleLogout}
      />

      {/* 2. Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0 w-full max-w-full pb-28 lg:pb-8 overflow-x-hidden box-border">
        {/* Global Red Header with Universal Search */}
        <EnterpriseGlobalHeader
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          unreadNotificationsCount={unreadNotificationsCount}
          onOpenNotifications={() => setShowNotificationCenter(true)}
          onOpenJarvis={() => setShowJarvisModal(true)}
          onOpenMessages={() => setShowJarvisModal(true)}
          onOpenMobileMenu={() => setShowHubModal(true)}
          onOpenHub={() => setShowHubModal(true)}
          onSelectSearchResult={handleSelectSearchResult}
          onNavigateToProfile={() => setActiveModule('profile')}
        />

        {/* Main Central Viewport */}
        <main className="flex-1 px-2.5 sm:px-6 pt-3 sm:pt-4 max-w-7xl w-full mx-auto min-w-0 box-border">
          {/* Quick return bar to Admin Engine Hub when in sub-module */}
          {activeModule !== 'dashboard' && activeModule !== 'profile' && (
            <div className="mb-3 flex items-center justify-between bg-white rounded-2xl px-3.5 py-2 border border-slate-200/90 shadow-2xs">
              <button
                type="button"
                onClick={() => setShowHubModal(true)}
                className="flex items-center gap-1.5 text-xs font-black text-red-600 hover:text-red-700 active:scale-95 transition-all cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                <span>Admin Engine (Barcha 31+ Modul)</span>
              </button>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="capitalize">{activeModule.replace(/_/g, ' ')}</span>
              </div>
            </div>
          )}
          <AdminErrorBoundary
            fallbackTitle="Admin modulini yuklashda xatolik yuz berdi"
            onExitToCustomerView={onExitToCustomerView}
          >
            {renderMainContent()}
          </AdminErrorBoundary>
        </main>
      </div>

      {/* ======================================================== */}
      {/* 4. MODALS ATTACHMENTS                                    */}
      {/* ======================================================== */}

      {/* Admin Engine Hub (Requirement 8: All 31+ Modules Hub Full Screen) */}
      {showHubModal && (
        <AdminEngineHubModal
          isOpen={showHubModal}
          onClose={() => setShowHubModal(false)}
          onSelectModule={(mod) => {
            setActiveModule(mod);
            setShowHubModal(false);
          }}
          activeModule={activeModule}
          adminUser={adminUser}
          isSuperAdmin={isSuperAdmin}
          stats={stats}
          onExitToCustomerView={onExitToCustomerView}
        />
      )}

      {/* Professional Inbound / Nakladnoy Reception & OCR Modal */}
      {showInboundModal && (
        <ProfessionalInboundModal
          isOpen={showInboundModal}
          initialMethod={inboundMode}
          onClose={() => setShowInboundModal(false)}
          onSuccess={() => {
            setShowInboundModal(false);
            fetchDashboardStats();
            showToast('Tovar qabul qilindi va omborga kiritildi!', 'success');
          }}
          showToast={(msg, type) => showToast(msg, type === 'error' ? 'error' : 'success')}
        />
      )}

      {/* Universal Barcode Scanner Modal */}
      {showBarcodeScannerModal && (
        <UniversalBarcodeScannerModal
          isOpen={showBarcodeScannerModal}
          onClose={() => setShowBarcodeScannerModal(false)}
          onScanSuccess={(barcode) => {
            setShowBarcodeScannerModal(false);
            showToast(`Shtrix-kod o‘qildi: ${barcode}`, 'success');
            setActiveModule('products');
          }}
        />
      )}

      {/* Price Label Print Modal */}
      {showPriceLabelsModal && (
        <PriceLabelPrintModal
          isOpen={showPriceLabelsModal}
          onClose={() => setShowPriceLabelsModal(false)}
          productsToPrint={selectedProductsForLabels}
          showToast={showToast}
        />
      )}

      {/* Inventory Count Modal */}
      {showInventoryCountModal && (
        <InventoryCountModal
          onClose={() => setShowInventoryCountModal(false)}
          showToast={showToast}
        />
      )}

      {/* Notification Center Modal */}
      {showNotificationCenter && (
        <NotificationCenterModal
          isOpen={showNotificationCenter}
          onClose={() => setShowNotificationCenter(false)}
        />
      )}

      {/* 6 Quick Operations Modals per Section 7 */}
      {showStockViewModal && (
        <QuickStockViewModal
          onClose={() => setShowStockViewModal(false)}
        />
      )}

      {showPriceManagementModal && (
        <QuickPriceManagementModal
          onClose={() => setShowPriceManagementModal(false)}
          showToast={showToast}
        />
      )}

      {showExpiryControlModal && (
        <QuickExpiryControlModal
          onClose={() => setShowExpiryControlModal(false)}
          showToast={showToast}
        />
      )}

      {showStockMovementsModal && (
        <QuickStockMovementsModal
          onClose={() => setShowStockMovementsModal(false)}
        />
      )}

      {showProductSearchModal && (
        <QuickProductSearchModal
          onClose={() => setShowProductSearchModal(false)}
          onSelectProduct={() => {
            setShowProductSearchModal(false);
            setActiveModule('products');
          }}
        />
      )}

      {/* Daily Expenses Professional Modal (Section 1) */}
      {showDailyExpensesModal && (
        <DailyExpensesModal
          isOpen={showDailyExpensesModal}
          initialTab={dailyExpensesInitialTab}
          onClose={() => setShowDailyExpensesModal(false)}
          showToast={showToast}
        />
      )}

      {/* Daily Cash (Kunlik Kassa) Professional Modal */}
      {showDailyCashModal && (
        <DailyCashModal
          isOpen={showDailyCashModal}
          onClose={() => setShowDailyCashModal(false)}
          showToast={showToast}
        />
      )}

      {/* Daily Report & Supplier Ledger (Kunlik Hisobot) Professional Modal */}
      {showDailyReportModal && (
        <DailyReportModal
          isOpen={showDailyReportModal}
          onClose={() => setShowDailyReportModal(false)}
          showToast={showToast}
        />
      )}

      {/* Business Growth Intelligence (O‘sish Markazi) Full Modal */}
      {showGrowthModal && (
        <BusinessGrowthModal
          isOpen={showGrowthModal}
          onClose={() => {
            setShowGrowthModal(false);
            refreshGrowth();
          }}
          showToast={showToast}
          onNavigateModule={(mod) => {
            setShowGrowthModal(false);
            setActiveModule(mod);
          }}
        />
      )}

      {/* Set / Change Daily Target Modal */}
      {showSetTargetModal && (
        <SetGrowthTargetModal
          isOpen={showSetTargetModal}
          onClose={() => {
            setShowSetTargetModal(false);
            refreshGrowth();
          }}
          summary={growthPayload.summary}
          onSaveTarget={async (newTarget) => {
            await growthCoachService.updateDailyTargetAsync(growthPayload.summary.date, newTarget, adminUser?.name || 'Admin');
            refreshGrowth();
          }}
          showToast={showToast}
        />
      )}

      {/* JARVIS Personal AI Assistant Modal */}
      {showJarvisModal && (
        <JarvisAssistantModal
          isOpen={showJarvisModal}
          onClose={() => setShowJarvisModal(false)}
          adminName={adminUser?.name || 'Janob'}
          onNavigateToModule={(mod) => {
            setShowJarvisModal(false);
            setActiveModule(mod);
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
};
