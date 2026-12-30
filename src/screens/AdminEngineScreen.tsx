import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  FolderTree,
  Coins,
  DollarSign,
  QrCode,
  Layers,
  Users,
  Truck,
  MapPin,
  BarChart3,
  TrendingUp,
  Search,
  FileText,
  Crown,
  Headphones,
  Shield,
  Activity,
  Ticket,
  Gift,
  Bell,
  MessageSquare,
  Settings,
  Building2,
  Printer,
  CreditCard,
  Globe,
  Bot,
  Sparkles,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Clock,
  CheckCircle2,
  SlidersHorizontal,
  Smartphone,
  ExternalLink,
  LogOut,
  RefreshCw,
  Flame,
  Star,
  Check,
  Banknote,
  Receipt,
  BookOpen,
  Zap,
  Menu,
  Sun,
  Copy,
  Store,
  RotateCcw,
  Image as ImageIcon,
  GitCompare,
  Target,
  Award,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { authService } from '../services/authService';
import { db } from '../services/database';
import { AdminUser, Branch, Product, Order, Customer } from '../types';
import { quickAccessService } from '../services/quickAccessService';
import { GlobalFilterState } from '../services/superAdminEngineService';
import { appNotificationService } from '../services/appNotificationService';
import { adminMetricsService, AuthoritativeMetrics } from '../services/adminMetricsService';
import { saharAudioService } from '../services/saharAudioService';
import { telegramService } from '../services/telegramService';
import { haptic } from '../utils/haptic';

// Master Components
import { MasterAdminView } from '../components/admin/master/MasterAdminView';
const AdminProfileView = React.lazy(() => import('../components/admin/AdminProfileView').then(m => ({ default: m.AdminProfileView })));
import { SuperAdminProfile } from '../components/admin/SuperAdminProfile';

// Dedicated Products Ecosystem Modules
const AdminProductImagesPage = React.lazy(() => import('../components/admin/products/AdminProductImagesPage').then(m => ({ default: m.AdminProductImagesPage })));
const AdminProductMasterPage = React.lazy(() => import('../components/admin/products/AdminProductMasterPage').then(m => ({ default: m.AdminProductMasterPage })));
const AdminAiProductScannerPage = React.lazy(() => import('../components/admin/products/AdminAiProductScannerPage').then(m => ({ default: m.AdminAiProductScannerPage })));
const AdminBarcodeSkuTab = React.lazy(() => import('../components/admin/products/AdminBarcodeSkuTab').then(m => ({ default: m.AdminBarcodeSkuTab })));
const AdminInventoryAuditPage = React.lazy(() => import('../components/admin/inventory/AdminInventoryAuditPage').then(m => ({ default: m.AdminInventoryAuditPage })));
const AdminStockOutPage = React.lazy(() => import('../components/admin/inventory/AdminStockOutPage').then(m => ({ default: m.AdminStockOutPage })));
const AdminBatchManagementPage = React.lazy(() => import('../components/admin/inventory/AdminBatchManagementPage').then(m => ({ default: m.AdminBatchManagementPage })));
const AdminExpiryFefoPage = React.lazy(() => import('../components/admin/inventory/AdminExpiryFefoPage').then(m => ({ default: m.AdminExpiryFefoPage })));
const AdminQrIdentificationPage = React.lazy(() => import('../components/admin/customers/AdminQrIdentificationPage').then(m => ({ default: m.AdminQrIdentificationPage })));
const AdminSuppliersWorkspace = React.lazy(() => import('../components/admin/suppliers/AdminSuppliersWorkspace').then(m => ({ default: m.AdminSuppliersWorkspace })));

// Module Components
import { SuperEngineDashboard } from '../components/admin/super-engine/SuperEngineDashboard';
import { SuperEngineSalesAnalytics } from '../components/admin/super-engine/SuperEngineSalesAnalytics';
const SuperEngineProductAnalytics = React.lazy(() => import('../components/admin/super-engine/SuperEngineProductAnalytics').then(m => ({ default: m.SuperEngineProductAnalytics })));
const SuperEngineSearchAnalytics = React.lazy(() => import('../components/admin/super-engine/SuperEngineSearchAnalytics').then(m => ({ default: m.SuperEngineSearchAnalytics })));
import { SuperEngineCartAndViews } from '../components/admin/super-engine/SuperEngineCartAndViews';
import { SuperEngineInventoryControl } from '../components/admin/super-engine/SuperEngineInventoryControl';
const SuperEngineCustomerAnalytics = React.lazy(() => import('../components/admin/super-engine/SuperEngineCustomerAnalytics').then(m => ({ default: m.SuperEngineCustomerAnalytics })));
import { SuperEngineVisitorTraffic } from '../components/admin/super-engine/SuperEngineVisitorTraffic';
const SuperEnginePeakHours = React.lazy(() => import('../components/admin/super-engine/SuperEnginePeakHours').then(m => ({ default: m.SuperEnginePeakHours })));
import { SuperEngineOrderDelivery } from '../components/admin/super-engine/SuperEngineOrderDelivery';
import { SuperEnginePromosAndBonuses } from '../components/admin/super-engine/SuperEnginePromosAndBonuses';
import { SuperEngineAlertsAndAnomalies } from '../components/admin/super-engine/SuperEngineAlertsAndAnomalies';
const SuperEngineReportCenter = React.lazy(() => import('../components/admin/super-engine/SuperEngineReportCenter').then(m => ({ default: m.SuperEngineReportCenter })));
const SuperEngineSystemStatus = React.lazy(() => import('../components/admin/super-engine/SuperEngineSystemStatus').then(m => ({ default: m.SuperEngineSystemStatus })));

const AdminProductsTab = React.lazy(() => import('../components/admin/AdminProductsTab').then(m => ({ default: m.AdminProductsTab })));
const AdminOrdersTab = React.lazy(() => import('../components/admin/AdminOrdersTab').then(m => ({ default: m.AdminOrdersTab })));
const AdminCategoriesTab = React.lazy(() => import('../components/admin/AdminCategoriesTab').then(m => ({ default: m.AdminCategoriesTab })));
const AdminCustomersTab = React.lazy(() => import('../components/admin/AdminCustomersTab').then(m => ({ default: m.AdminCustomersTab })));
const AdminCouriersTab = React.lazy(() => import('../components/admin/AdminCouriersTab').then(m => ({ default: m.AdminCouriersTab })));
const AdminDeliverySettingsTab = React.lazy(() => import('../components/admin/AdminDeliverySettingsTab').then(m => ({ default: m.AdminDeliverySettingsTab })));
const AdminPricingTab = React.lazy(() => import('../components/admin/AdminPricingTab').then(m => ({ default: m.AdminPricingTab })));
const AdminPaymentsTab = React.lazy(() => import('../components/admin/AdminPaymentsTab').then(m => ({ default: m.AdminPaymentsTab })));
const AdminBonusTab = React.lazy(() => import('../components/admin/AdminBonusTab').then(m => ({ default: m.AdminBonusTab })));
const AdminPromoVouchersTab = React.lazy(() => import('../components/admin/AdminPromoVouchersTab').then(m => ({ default: m.AdminPromoVouchersTab })));
import { AdminPromotionsTab } from '../components/admin/AdminPromotionsTab';
const AdminBannersTab = React.lazy(() => import('../components/admin/AdminBannersTab').then(m => ({ default: m.AdminBannersTab })));
const AdminBundlesTab = React.lazy(() => import('../components/admin/AdminBundlesTab').then(m => ({ default: m.AdminBundlesTab })));
const AdminReviewsTab = React.lazy(() => import('../components/admin/AdminReviewsTab').then(m => ({ default: m.AdminReviewsTab })));
const AdminRolesTab = React.lazy(() => import('../components/admin/AdminRolesTab').then(m => ({ default: m.AdminRolesTab })));
const AdminSecurityTab = React.lazy(() => import('../components/admin/AdminSecurityTab').then(m => ({ default: m.AdminSecurityTab })));
const AdminSystemSettingsTab = React.lazy(() => import('../components/admin/AdminSystemSettingsTab').then(m => ({ default: m.AdminSystemSettingsTab })));
const AdminTeamTab = React.lazy(() => import('../components/admin/AdminTeamTab').then(m => ({ default: m.AdminTeamTab })));
const AdminNotificationsTab = React.lazy(() => import('../components/admin/AdminNotificationsTab').then(m => ({ default: m.AdminNotificationsTab })));
const AdminAuditLogsTab = React.lazy(() => import('../components/admin/AdminAuditLogsTab').then(m => ({ default: m.AdminAuditLogsTab })));
const AdminLanguagesTab = React.lazy(() => import('../components/admin/AdminLanguagesTab').then(m => ({ default: m.AdminLanguagesTab })));
const AdminLocationsTab = React.lazy(() => import('../components/admin/AdminLocationsTab').then(m => ({ default: m.AdminLocationsTab })));
const AdminOperatorsTab = React.lazy(() => import('../components/admin/AdminOperatorsTab').then(m => ({ default: m.AdminOperatorsTab })));
const AdminCashbackPosView = React.lazy(() => import('../components/admin/AdminCashbackPosView').then(m => ({ default: m.AdminCashbackPosView })));
const AdminPosEmployeesTab = React.lazy(() => import('../components/admin/AdminPosEmployeesTab').then(m => ({ default: m.AdminPosEmployeesTab })));
import { CashierManagementView } from '../components/admin/pos/CashierManagementView';
import { BusinessAnalyticsDashboard } from '../components/admin/BusinessAnalyticsDashboard';
const AdminFinanceDashboard = React.lazy(() => import('../components/admin/finance/AdminFinanceDashboard').then(m => ({ default: m.AdminFinanceDashboard })));
import { DailyExpensesWorkspace } from '../components/admin/expenses/DailyExpensesWorkspace';
import { DailyCashWorkspace } from '../components/admin/daily-cash/DailyCashWorkspace';
import { BusinessGrowthWorkspace } from '../components/admin/growth/BusinessGrowthWorkspace';
import { InventoryAlertCenter } from '../components/admin/InventoryAlertCenter';
import { WarehouseInventoryCenter } from '../components/inventory/WarehouseInventoryCenter';
import { StockIntakeWorkspace } from '../components/stock-intake/StockIntakeWorkspace';
import { ReceiptsManagementWorkspace } from '../components/admin/receipts/ReceiptsManagementWorkspace';
import { CashHistoryWorkspace } from '../components/admin/cash/CashHistoryWorkspace';
import { ReturnsManagementWorkspace } from '../components/admin/returns/ReturnsManagementWorkspace';
import { CashbackLoyaltyWorkspace } from '../components/admin/cashback/CashbackLoyaltyWorkspace';
const AdminAiChat = React.lazy(() => import('../components/admin/AdminAiChat').then(m => ({ default: m.AdminAiChat })));
import { UniversalPosScreen } from './UniversalPosScreen';
import { HqControlCenterOverview } from '../components/admin/hq/HqControlCenterOverview';
import { HqBranchComparisonView } from '../components/admin/hq/HqBranchComparisonView';
import { HqRankingAndTargetsView } from '../components/admin/hq/HqRankingAndTargetsView';
import { HqCentralInventoryView } from '../components/admin/hq/HqCentralInventoryView';
import { HqSmartAlertsView } from '../components/admin/hq/HqSmartAlertsView';
import { HqAiAnalystView } from '../components/admin/hq/HqAiAnalystView';
import { HqManagementReportsView } from '../components/admin/hq/HqManagementReportsView';
import { IntegrationCenterWorkspace } from '../components/admin/integrations/IntegrationCenterWorkspace';
import {
  INTEGRATION_SUB_PAGES,
  type IntegrationSubPage,
} from '../components/admin/integrations/IntegrationShared';

export interface AdminEngineModuleDef {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: 'core' | 'operations' | 'delivery' | 'analytics' | 'team' | 'marketing' | 'system' | 'ai' | 'finance' | 'pos' | 'products' | 'warehouse' | 'orders';
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  badge?: string | number | null;
  badgeType?: 'danger' | 'warning' | 'info' | 'success' | 'neutral';
  keywords: string[];
}

interface AdminEngineScreenProps {
  initialModule?: string;
  onExit: () => void;
}

export const AdminEngineScreen: React.FC<AdminEngineScreenProps> = ({
  initialModule = 'dashboard',
  onExit,
}) => {
  const {
    showToast,
    language,
    userRole,
    adminUser,
    isSuperAdmin: ctxIsSuperAdmin,
    refreshUserRoleAndProfile,
    navigate,
    goBack,
    screenParams,
    registerBackHandler,
    registerScrollContainer,
    customer,
    setViewAsCustomer,
    logoutCustomer,
  } = useApp();
  const mainViewportRef = useRef<HTMLElement | null>(null);

  const adminSession = useMemo(() => authService.getAdminSession(), [adminUser, userRole]);
  const normalizedContextRole = String(userRole || '').toLowerCase().trim();
  const normalizedAdminUserRole = String(adminUser?.role || adminSession?.user?.role || '').toLowerCase().trim();

  const isSuperAdmin = Boolean(
    ctxIsSuperAdmin ||
    normalizedContextRole === 'super_admin' ||
    normalizedAdminUserRole === 'super_admin'
  );

  const activeAdminUser: AdminUser | null =
    adminUser ||
    adminSession?.user ||
    ({
      id: isSuperAdmin ? 'adm-super' : 'adm-session',
      username: isSuperAdmin ? 'super_admin' : 'admin',
      name: isSuperAdmin ? 'Super Admin' : 'Administrator',
      phone: '',
      role: (isSuperAdmin ? 'super_admin' : (normalizedContextRole || 'customer')) as AdminUser['role'],
      branch: 'Bosh do‘kon',
      permissions: (isSuperAdmin ? ['*'] : []) as AdminUser['permissions'],
      is_active: true,
      status: 'Faol',
    } as AdminUser);

  const isBranchManager =
    !isSuperAdmin &&
    (normalizedContextRole === 'branch_manager' ||
      normalizedAdminUserRole === 'branch_manager' ||
      normalizedContextRole === 'manager' ||
      normalizedAdminUserRole === 'manager');
  const isWarehouseOperator =
    !isSuperAdmin &&
    (normalizedContextRole === 'warehouse_operator' || normalizedAdminUserRole === 'warehouse_operator');
  const isAccountant =
    !isSuperAdmin &&
    (normalizedContextRole === 'accountant' || normalizedAdminUserRole === 'accountant');
  const isDeliveryOperator =
    !isSuperAdmin &&
    (normalizedContextRole === 'delivery_operator' ||
      normalizedAdminUserRole === 'delivery_operator' ||
      normalizedContextRole === 'operator' ||
      normalizedAdminUserRole === 'operator');
  const isAdmin =
    !isSuperAdmin &&
    (normalizedContextRole === 'admin' ||
      normalizedAdminUserRole === 'admin' ||
      isBranchManager ||
      isWarehouseOperator ||
      isAccountant ||
      isDeliveryOperator);
  const isCashier = !isSuperAdmin && (normalizedContextRole === 'cashier' || normalizedContextRole === 'kassir' || normalizedAdminUserRole === 'cashier');
  const isCourier = !isSuperAdmin && (normalizedContextRole === 'courier' || normalizedAdminUserRole === 'courier');
  const isUnauthorizedRole = !isSuperAdmin && !isAdmin;

  const [availableBranches, setAvailableBranches] = useState<Branch[]>(() => db.getBranches());
  const [activeBranchId, setActiveBranchId] = useState<string>(() => authService.getActiveAdminBranchId());

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/branches', {
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json?.branches) return;
        const list = json.branches as Branch[];
        setAvailableBranches(list);
        if (!isSuperAdmin && list.length > 0 && (!activeBranchId || activeBranchId === 'ALL')) {
          const defaultAssigned = list[0].id;
          setActiveBranchId(defaultAssigned);
          authService.setActiveAdminBranchId(defaultAssigned);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin]);

  const handleSelectActiveBranch = useCallback(
    (nextBranchId: string) => {
      setActiveBranchId(nextBranchId);
      authService.setActiveAdminBranchId(nextBranchId);
      const label =
        nextBranchId === 'ALL'
          ? 'Barcha filiallar (Global)'
          : availableBranches.find((b) => b.id === nextBranchId)?.name || nextBranchId;
      showToast(`Faol filial konteksti: ${label}`, 'info');
      window.dispatchEvent(new CustomEvent('sahar:orders-updated'));
    },
    [availableBranches, showToast]
  );

  // Re-verify session with authoritative backend on Admin Engine entry to eliminate stale-session 403s
  useEffect(() => {
    refreshUserRoleAndProfile().catch(() => {});
  }, [refreshUserRoleAndProfile]);

  const hasAdminModuleAccess = useCallback(
    (modId: string): boolean => {
      if (isSuperAdmin) return true;
      if (!isAdmin) return false;
      const perms = Array.isArray(activeAdminUser?.permissions) ? activeAdminUser.permissions : [];
      if (perms.includes('*')) return true;
      const normalized = String(modId || '').toLowerCase().trim().replace(/-/g, '_');
      const hasAny = (...checks: string[]) =>
        perms.some((p) => {
          const key = String(p);
          return checks.some((c) => (c.endsWith('.') ? key.startsWith(c) : key === c));
        });

      if (normalized === 'dashboard' || normalized === 'overview' || normalized === 'profile' || normalized === 'notifications') {
        return true;
      }
      if (normalized === 'notification_settings') {
        return isBranchManager || hasAny('settings.read', 'settings.update', 'notifications.manage');
      }
      if (normalized === 'admins' || normalized === 'roles' || normalized === 'permissions') {
        return hasAny('admins.', 'permissions.manage');
      }
      if (normalized === 'pos_employees') {
        return hasAny('employees.read', 'cashiers.read');
      }
      if (normalized === 'security') {
        return hasAny('security.manage');
      }
      if (normalized === 'settings' || normalized === 'tizim_sozlamalari') {
        return hasAny('settings.read', 'settings.update');
      }
      if (normalized === 'audit' || normalized === 'audit_logs') {
        return hasAny('security.manage', 'admins.');
      }
      if (normalized === 'orders') {
        return isDeliveryOperator || hasAny('orders.');
      }
      if (['products', 'categories', 'pricing', 'barcode_sku', 'product_images', 'product_master', 'ai_product_scanner'].includes(normalized)) {
        return isWarehouseOperator || hasAny('products.', 'categories.', 'catalog.manage', 'pricing.');
      }
      if (['inventory', 'smart_receiving', 'invoice_scanner', 'stock_out', 'inventory_audit', 'batches', 'expiry_fefo'].includes(normalized)) {
        return isWarehouseOperator || hasAny('inventory.', 'warehouse.', 'products.update', 'catalog.manage');
      }
      if (['customers', 'cashback', 'customer_qr_scanner', 'customer_analytics'].includes(normalized)) {
        return isDeliveryOperator || hasAny('customers.', 'cashback.');
      }
      if (['branches', 'addresses', 'locations', 'branch_management'].includes(normalized)) {
        if (isCashier || isCourier || isAccountant) return false;
        return isBranchManager || isWarehouseOperator || hasAny('branches.', 'locations.', 'delivery.', 'orders.manage');
      }
      if (normalized === 'hq_comparison') {
        if (isCashier || isCourier || isBranchManager || isWarehouseOperator || isDeliveryOperator) return false;
        return hasAny('branches.', 'analytics.', 'statistics.');
      }
      if (['hq_dashboard', 'hq_inventory', 'hq_ai_analyst', 'hq_reports', 'hq_alerts', 'hq_targets', 'hq_ranking'].includes(normalized)) {
        if (isCashier || isCourier || isDeliveryOperator) return false;
        return isBranchManager || isAccountant || hasAny('branches.', 'analytics.', 'statistics.', 'dashboard.read', 'inventory.');
      }
      if (['delivery', 'couriers', 'delivery_settings'].includes(normalized)) {
        return isDeliveryOperator || hasAny('delivery.', 'couriers.', 'orders.manage');
      }
      if (['analytics', 'reports', 'product_analytics', 'search_analytics', 'peak_hours', 'growth', 'statistics'].includes(normalized)) {
        return isAccountant || hasAny('statistics.', 'analytics.', 'dashboard.read', 'profit.read');
      }
      if (['finance', 'daily_cash', 'daily_expenses', 'pos_receipts', 'cash_history', 'returns', 'suppliers', 'supplier_settlements', 'supplier_debts', 'supplier_payments', 'cashback_pos'].includes(normalized)) {
        return isAccountant || hasAny('finance.', 'cashier.', 'statistics.', 'cost_price.', 'profit.', 'orders.manage');
      }
      if (normalized === 'banners') {
        if (isCashier || isCourier || isWarehouseOperator || isAccountant || isDeliveryOperator) {
          return false;
        }
        const isPlainAdmin =
          normalizedContextRole === 'admin' || normalizedAdminUserRole === 'admin';
        return (
          isBranchManager ||
          isPlainAdmin ||
          hasAny('banners.', 'promotions.', 'marketing.')
        );
      }
      if (normalized === 'sahar_ai') {
        return hasAny('ai.', 'dashboard.read');
      }
      if (normalized === 'integration_center' || normalized.startsWith('ic_')) {
        if (isCashier || isCourier) return false;
        if (normalized === 'ic_settings' || normalized === 'ic_security') {
          return isBranchManager || hasAny('settings.', 'security.manage', 'integrations.');
        }
        return isBranchManager || isAccountant || hasAny('integrations.', 'branches.', 'finance.');
      }
      return hasAny('dashboard.read');
    },
    [
      isSuperAdmin,
      isAdmin,
      isBranchManager,
      isWarehouseOperator,
      isAccountant,
      isDeliveryOperator,
      isCashier,
      isCourier,
      normalizedContextRole,
      normalizedAdminUserRole,
      activeAdminUser?.permissions,
    ]
  );

  // Normalize initial module slug
  const normalizedInitialSlug = useMemo(() => {
    const raw = String(initialModule || '').toLowerCase().trim().replace(/^\//, '');
    if (raw === 'pos') return 'cashback_pos';
    if (
      raw === 'pos_employees' ||
      raw === 'pos-employees' ||
      raw === 'employees' ||
      raw === 'employees-cashiers' ||
      raw === 'employees_cashiers' ||
      raw === 'xodimlar' ||
      raw === 'xodimlar-va-kassirlar' ||
      raw === 'xodimlar_va_kassirlar' ||
      raw === 'kassirlar'
    ) {
      return 'pos_employees';
    }
    if (raw === 'daily-cash' || raw === 'kunlik-kassa' || raw === 'kunlik_kassa' || raw === 'daily_cash') return 'daily_cash';
    if (raw === 'cheklar' || raw === 'pos-receipts' || raw === 'receipts' || raw === 'pos_receipts') return 'pos_receipts';
    if (raw === 'kassa-tarixi' || raw === 'kassa_tarixi' || raw === 'cash-history' || raw === 'cash_history') return 'cash_history';
    if (raw === 'growth' || raw === 'growth_coach' || raw === 'osish-markazi' || raw === 'osish_markazi' || raw === 'o‘sish') return 'growth';
    if (raw === 'daily-expenses' || raw === 'expenses' || raw === 'kundalik-xarajatlar') return 'daily_expenses';
    if (raw === 'statistics') return 'analytics';
    if (raw === 'stock') return 'inventory';
    if (raw === 'overview') return 'dashboard';
    if (raw === 'audit-logs') return 'audit';
    if (raw === 'system-settings') return 'settings';
    if (raw === 'permissions') return 'roles';
    if (raw === 'product-analytics') return 'product_analytics';
    if (raw === 'search-analytics') return 'search_analytics';
    if (raw === 'peak-hours') return 'peak_hours';
    if (raw === 'sahar-ai' || raw === 'ai') return 'sahar_ai';
    if (raw === 'product-images' || raw === 'product_images' || raw === 'mahsulot-rasmlari' || raw === 'rasmlar') return 'product_images';
    if (raw === 'product-master' || raw === 'product_master' || raw === 'master') return 'product_master';
    if (raw === 'ai-product-scanner' || raw === 'ai_product_scanner' || raw === 'ai-skaner' || raw === 'skaner') return 'ai_product_scanner';
    if (raw === 'barcode-sku' || raw === 'barcode_sku' || raw === 'barcode' || raw === 'sku') return 'barcode_sku';
    if (raw === 'inventory-audit' || raw === 'inventory_audit' || raw === 'inventarizatsiya' || raw === 'taftish') return 'inventory_audit';
    if (raw === 'stock-out' || raw === 'stock_out' || raw === 'chiqim' || raw === 'tovar-chiqimi' || raw === 'spisaniye') return 'stock_out';
    if (raw === 'invoice-scanner' || raw === 'invoice_scanner' || raw === 'nakladnoy-skaneri' || raw === 'nakladnoy') return 'invoice_scanner';
    if (raw === 'batches' || raw === 'partiyalar' || raw === 'partiya') return 'batches';
    if (raw === 'expiry-fefo' || raw === 'expiry_fefo' || raw === 'fefo' || raw === 'yaroqlilik') return 'expiry_fefo';
    if (raw === 'qr-identifikatsiya' || raw === 'qr_identifikatsiya' || raw === 'qr-scanner' || raw === 'customer_qr_scanner' || raw === 'customer-qr-scanner' || raw === 'qr') return 'customer_qr_scanner';
    if (raw === 'customer-analytics' || raw === 'customer_analytics' || raw === 'mijozlar-statistikasi' || raw === 'mijozlar_statistikasi') return 'customer_analytics';
    if (raw === 'delivery-settings' || raw === 'delivery_settings') return 'delivery_settings';
    if (raw === 'suppliers' || raw === 'firmalar' || raw === 'yetkazib-beruvchilar' || raw === 'yetkazib_beruvchilar') return 'suppliers';
    if (raw === 'supplier-settlements' || raw === 'supplier_settlements' || raw === 'hisob-kitoblar' || raw === 'hisob_kitoblar') return 'supplier_settlements';
    if (raw === 'supplier-debts' || raw === 'supplier_debts' || raw === 'qarzlar') return 'supplier_debts';
    if (raw === 'supplier-payments' || raw === 'supplier_payments' || raw === 'tolovlar-tarixi' || raw === 'to‘lovlar-tarixi') return 'supplier_payments';
    if (raw === 'returns' || raw === 'qaytarishlar' || raw === 'qaytarish' || raw === 'refunds' || raw === 'refund') return 'returns';
    if (raw === 'branches' || raw === 'filiallar' || raw === 'branch-management' || raw === 'branch_management' || raw === 'locations' || raw === 'addresses' || raw === 'manzillar') return 'branches';
    if (raw === 'hq' || raw === 'hq-dashboard' || raw === 'hq_dashboard' || raw === 'umumiy-dashboard') return 'hq_dashboard';
    if (raw === 'hq-comparison' || raw === 'hq_comparison' || raw === 'filiallar-taqqoslash') return 'hq_comparison';
    if (raw === 'hq-inventory' || raw === 'hq_inventory' || raw === 'markaziy-ombor') return 'hq_inventory';
    if (raw === 'hq-ai-analyst' || raw === 'hq_ai_analyst' || raw === 'ai-analyst') return 'hq_ai_analyst';
    if (raw === 'hq-reports' || raw === 'hq_reports' || raw === 'hq-hisobotlar') return 'hq_reports';
    if (raw === 'hq-alerts' || raw === 'hq_alerts' || raw === 'hq-ogohlantirishlar') return 'hq_alerts';
    if (raw === 'hq-targets' || raw === 'hq_targets' || raw === 'rejalar-kpi' || raw === 'kpi') return 'hq_targets';
    if (raw === 'hq-ranking' || raw === 'hq_ranking' || raw === 'filiallar-reytingi') return 'hq_ranking';
    if (!raw || raw === 'hub' || raw === 'engine' || raw === 'engine_hub' || raw === 'admin-engine' || raw === 'admin_engine') {
      return 'dashboard';
    }
    return raw;
  }, [initialModule]);

  // Current active module inside Admin Engine (synced with AppContext single source of truth)
  const [activeModule, setActiveModuleState] = useState<string>(normalizedInitialSlug);
  const activeBranchDetailId =
    activeModule === 'branches' && screenParams?.branchId
      ? String(screenParams.branchId)
      : null;

  // Keep activeModule strictly synced when unified history changes (e.g. popstate / iOS swipe-back / BackButton)
  useEffect(() => {
    setActiveModuleState((prev) => (prev === normalizedInitialSlug ? prev : normalizedInitialSlug));
  }, [normalizedInitialSlug]);

  // Mobile sidebar drawer state
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  // Global search modal open state
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [globalSearchText, setGlobalSearchText] = useState('');
  // Stats
  const [stats, setStats] = useState<any>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Focused order deep-link (when clicking a new-order notification)
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);
  // Language menu state
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);

  // Global Engine Filter for analytics and KPI dashboard
  const [engineFilter, setEngineFilter] = useState<GlobalFilterState>({
    period: 'today',
    topLimit: 10,
    categoryId: 'ALL',
    deliveryType: 'all',
  });

  // Collapsed state of navigation sections
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const toggleSection = (secKey: string) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [secKey]: !prev[secKey],
    }));
  };

  // Authoritative Single Source of Truth metrics and counters
  const [authoritativeMetrics, setAuthoritativeMetrics] = useState<AuthoritativeMetrics>(() =>
    adminMetricsService.getMetrics()
  );

  // Dynamic unified notification counts (kept for legacy helper compatibility)
  const [notificationCounts, setNotificationCounts] = useState(() =>
    appNotificationService.getAdminCounts()
  );

  // Dynamic pending orders count
  const pendingOrdersCount = authoritativeMetrics.badges.orders;

  const syncDynamicCounters = useCallback(() => {
    const freshMetrics = adminMetricsService.getMetrics();
    setAuthoritativeMetrics(freshMetrics);
    setNotificationCounts(appNotificationService.getAdminCounts());
  }, []);

  // Load stats
  const fetchStats = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const s = await quickAccessService.getStats();
      if (s) setStats(s);
    } catch {
      // ignore
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
    syncDynamicCounters();
    adminMetricsService.syncWithServer(true);
    appNotificationService.syncWithServer();

    const handleOrderEvent = () => {
      fetchStats();
      adminMetricsService.syncWithServer(true);
      appNotificationService.syncWithServer();
      syncDynamicCounters();
    };

    const handleNotificationEvent = (e?: any) => {
      const detail = e?.detail;
      if (detail && typeof detail.unreadCount === 'number') {
        const nextUnread = Math.max(0, Number(detail.unreadCount) || 0);
        setNotificationCounts((prev) => ({
          totalCount: typeof detail.totalCount === 'number' ? detail.totalCount : prev.totalCount,
          unreadCount: nextUnread,
          readCount: typeof detail.readCount === 'number' ? detail.readCount : prev.readCount,
          archivedCount: typeof detail.archivedCount === 'number' ? detail.archivedCount : prev.archivedCount,
        }));
        setAuthoritativeMetrics((prev) => ({
          ...prev,
          notifications: {
            ...prev.notifications,
            total: typeof detail.totalCount === 'number' ? detail.totalCount : prev.notifications.total,
            unread: nextUnread,
            read: typeof detail.readCount === 'number' ? detail.readCount : prev.notifications.read,
            archived: typeof detail.archivedCount === 'number' ? detail.archivedCount : prev.notifications.archived,
          },
          badges: {
            ...prev.badges,
            notifications: nextUnread,
          },
        }));
      } else if (detail?.source !== 'optimistic') {
        adminMetricsService.syncWithServer(true);
        syncDynamicCounters();
      }
    };

    // Real-time Server-Sent Events (SSE) for ALL Admin Engine views (Dashboard, Orders, Bell)
    const unsubscribeSSE = saharAudioService.connectOrderStream({
      role: activeAdminUser?.role || 'admin',
      branch: activeAdminUser?.branch,
      onOrder: (orderEvt) => {
        fetchStats();
        adminMetricsService.syncWithServer(true);
        appNotificationService.syncWithServer();
        if (orderEvt.eventType === 'NEW_ORDER_CREATED') {
          showToast(
            `🛒 Yangi buyurtma #${orderEvt.orderNumber} — ${orderEvt.customerName || 'Mijoz'} (${Number(orderEvt.total || 0).toLocaleString('uz-UZ')} so‘m)`,
            'info'
          );
        }
      },
    });

    const unsubMetrics = adminMetricsService.subscribe((m) => {
      setAuthoritativeMetrics(m);
    });
    const unsubNotif = appNotificationService.subscribe(syncDynamicCounters);
    const unsubDb = db.subscribe(syncDynamicCounters);

    window.addEventListener('sahar:order-created', handleOrderEvent);
    window.addEventListener('sahar:order-status-changed', handleOrderEvent);
    window.addEventListener('sahar:orders-updated', handleOrderEvent);
    window.addEventListener('sahar:inventory-updated', handleOrderEvent);
    window.addEventListener('sahar:notifications-updated', handleNotificationEvent);
    window.addEventListener('focus', handleOrderEvent);

    const intervalTimer = setInterval(() => {
      fetchStats();
      adminMetricsService.syncWithServer();
      appNotificationService.syncWithServer();
      syncDynamicCounters();
    }, 15000);

    return () => {
      unsubscribeSSE();
      unsubMetrics();
      unsubNotif();
      unsubDb();
      window.removeEventListener('sahar:order-created', handleOrderEvent);
      window.removeEventListener('sahar:order-status-changed', handleOrderEvent);
      window.removeEventListener('sahar:orders-updated', handleOrderEvent);
      window.removeEventListener('sahar:inventory-updated', handleOrderEvent);
      window.removeEventListener('sahar:notifications-updated', handleNotificationEvent);
      window.removeEventListener('focus', handleOrderEvent);
      clearInterval(intervalTimer);
    };
  }, [fetchStats, syncDynamicCounters, activeAdminUser?.role, activeAdminUser?.branch, showToast]);

  // Register scrollable <main> viewport for unified scroll restoration
  useEffect(() => {
    registerScrollContainer(mainViewportRef.current);
    return () => registerScrollContainer(null);
  }, [registerScrollContainer]);

  // Intercept BackButton / edge-swipe to close local drawers/modals before popping the route
  useEffect(() => {
    return registerBackHandler(() => {
      if (isSearchOpen) {
        setIsSearchOpen(false);
        return true;
      }
      if (isMobileSidebarOpen) {
        setIsMobileSidebarOpen(false);
        return true;
      }
      if (isLangMenuOpen) {
        setIsLangMenuOpen(false);
        return true;
      }
      return false;
    });
  }, [registerBackHandler, isSearchOpen, isMobileSidebarOpen, isLangMenuOpen]);

  // Sync route URL & unified navigation history with active module
  const setActiveModule = useCallback((modKey: string, _addToHistory = true) => {
    const cleanKey = modKey.replace(/^\//, '');
    if (cleanKey === 'pos_workstation' || cleanKey === 'universal_pos') {
      navigate('pos');
      return;
    }
    setActiveModuleState(cleanKey);
    setIsMobileSidebarOpen(false); // Close mobile drawer when selecting module
    if (cleanKey === 'dashboard') {
      fetchStats();
    }
    navigate('admin_engine', { module: cleanKey });
  }, [navigate, fetchStats]);

  // Open Branch Profile as a tracked history entry inside Admin Engine -> Filiallar
  const openBranchDetailRoute = useCallback((branchId: string) => {
    setActiveModuleState('branches');
    setIsMobileSidebarOpen(false);
    navigate('admin_engine', { module: 'branches', branchId });
  }, [navigate]);

  // Unified back navigation (delegates strictly to AppContext single history stack)
  const handleEngineBack = useCallback(() => {
    haptic.impact('light');
    goBack();
  }, [goBack]);

  // Keyboard shortcut listener (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // 31+ Master Module Registry
  const allModules: AdminEngineModuleDef[] = useMemo(() => {
    const pendingOrders = stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0;
    const alerts = (stats?.lowStockCount || 0) + (stats?.expiringSoonCount || 0);

    return [
      // 1. Core & Enterprise HQ Control Center
      {
        id: 'dashboard',
        slug: 'dashboard',
        title: 'Boshqaruv paneli',
        subtitle: 'Bugungi tushum, KPI va biznes monitoring',
        category: 'core',
        icon: LayoutDashboard,
        accentColor: 'from-red-600 to-rose-700',
        keywords: ['dashboard', 'boshqaruv', 'panel', 'kpi', 'asosiy', 'monitoring'],
      },
      {
        id: 'hq_dashboard',
        slug: 'hq-dashboard',
        title: 'Umumiy dashboard',
        subtitle: 'Markaziy HQ KPI, dinamika va tarmoq nazorati',
        category: 'analytics',
        icon: LayoutDashboard,
        accentColor: 'from-slate-800 to-slate-950',
        badge: 'HQ Center',
        badgeType: 'info',
        keywords: ['hq', 'umumiy dashboard', 'control center', 'filial kpi', 'tarmoq'],
      },
      {
        id: 'hq_comparison',
        slug: 'hq-comparison',
        title: 'Filiallar taqqoslash',
        subtitle: 'Savdo, buyurtma, POS, mijozlar, ombor va foyda taqqoslash',
        category: 'analytics',
        icon: GitCompare,
        accentColor: 'from-blue-600 to-indigo-700',
        keywords: ['taqqoslash', 'filiallar taqqoslash', 'comparison', 'benchmark'],
      },
      {
        id: 'hq_inventory',
        slug: 'hq-inventory',
        title: 'Markaziy ombor nazorati',
        subtitle: 'Filiallar zaxirasi va transfer tavsiyalari',
        category: 'warehouse',
        icon: Layers,
        accentColor: 'from-teal-600 to-emerald-700',
        keywords: ['markaziy ombor', 'inventory intelligence', 'transfer tavsiya', 'zaxira'],
      },
      {
        id: 'hq_ai_analyst',
        slug: 'hq-ai-analyst',
        title: 'AI Business Analyst',
        subtitle: 'Haqiqiy DB asosidagi tasdiqlangan tahlil va tavsiyalar',
        category: 'ai',
        icon: Bot,
        accentColor: 'from-rose-600 to-red-700',
        badge: 'Read-Only AI',
        badgeType: 'info',
        keywords: ['ai analyst', 'business analyst', 'tahlil', 'ai maslahat'],
      },
      {
        id: 'hq_reports',
        slug: 'hq-reports',
        title: 'Hisobotlar',
        subtitle: '9 turdagi boshqaruv hisobotlari (CSV, Excel, PDF)',
        category: 'analytics',
        icon: FileText,
        accentColor: 'from-slate-700 to-slate-900',
        keywords: ['hisobotlar', 'excel', 'pdf', 'csv', 'management reports'],
      },
      {
        id: 'hq_alerts',
        slug: 'hq-alerts',
        title: 'Ogohlantirishlar',
        subtitle: 'Aqlli anomaliya nazorati va Telegram bildirishnomalar',
        category: 'analytics',
        icon: AlertTriangle,
        accentColor: 'from-amber-500 to-rose-600',
        keywords: ['ogohlantirishlar', 'alerts', 'anomaliya', 'cooldown'],
      },
      {
        id: 'hq_targets',
        slug: 'hq-targets',
        title: 'Rejalar va KPI',
        subtitle: 'Filiallar KPI rejalari va adolatli reyting tizimi',
        category: 'analytics',
        icon: Target,
        accentColor: 'from-emerald-600 to-teal-700',
        keywords: ['rejalar', 'kpi', 'targets', 'reyting', 'ranking'],
      },
      {
        id: 'hq_ranking',
        slug: 'hq-ranking',
        title: 'Adolatli filial reytingi',
        subtitle: 'Normallashtirilgan filial ballari va KPI vaznlari',
        category: 'analytics',
        icon: Award,
        accentColor: 'from-amber-500 to-orange-600',
        keywords: ['reyting', 'ranking', 'ball', 'kpi vazn'],
      },
      {
        id: 'profile',
        slug: 'profile',
        title: isSuperAdmin ? 'Super Admin Profili' : 'Admin Profili',
        subtitle: 'Shaxsiy ma’lumotlar, ruxsatlar va faoliyat',
        category: 'core',
        icon: Crown,
        accentColor: 'from-amber-500 to-yellow-600',
        keywords: ['profil', 'profile', 'admin', 'super admin', 'telefon', 'ism'],
      },
      {
        id: 'products',
        slug: 'products',
        title: 'Mahsulotlar katalogi',
        subtitle: 'Katalog, tovar qo‘shish, tahrirlash, narx va qoldiq',
        category: 'products',
        icon: Package,
        accentColor: 'from-blue-600 to-indigo-700',
        keywords: ['mahsulot', 'tovar', 'katalog', 'products', 'narx', 'dona', 'tahrirlash'],
      },
      {
        id: 'categories',
        slug: 'categories',
        title: 'Kategoriyalar',
        subtitle: 'Katalog ierarxiyasi va guruhlash',
        category: 'products',
        icon: FolderTree,
        accentColor: 'from-indigo-600 to-purple-700',
        keywords: ['kategoriya', 'katalog', 'bolim', 'guruh'],
      },
      {
        id: 'barcode_sku',
        slug: 'barcode-sku',
        title: 'Barcode / SKU Boshqaruvi',
        subtitle: 'Shtrixkodlar, SKU, EAN-13 generatsiya va yorliqlar chop etish',
        category: 'products',
        icon: QrCode,
        accentColor: 'from-indigo-600 to-blue-700',
        badge: 'Barcode Engine',
        badgeType: 'info',
        keywords: ['barcode', 'sku', 'shtrixkod', 'kod', 'ean', 'chop', 'etiketka'],
      },
      {
        id: 'product_images',
        slug: 'product-images',
        title: 'Mahsulot rasmlari',
        subtitle: 'Tovar rasmlari studiyasi, rasmsiz tovarlar va AI oq fon generatori',
        category: 'products',
        icon: ImageIcon,
        accentColor: 'from-sky-500 to-blue-600',
        badge: 'Studio AI',
        badgeType: 'info',
        keywords: ['rasm', 'rasmlar', 'fotosurat', 'images', 'oq fon', 'studiya', 'galereya'],
      },
      {
        id: 'product_master',
        slug: 'product-master',
        title: 'Product Master',
        subtitle: 'Yagona standartlashtirilgan tovar bazasi, dublikatlarni aniqlash va birlashtirish',
        category: 'products',
        icon: Sparkles,
        accentColor: 'from-amber-500 to-orange-600',
        badge: 'Master MDM',
        badgeType: 'warning',
        keywords: ['master', 'dublikat', 'standart', 'birlashtirish', 'tovar bazasi', 'mdm'],
      },
      {
        id: 'ai_product_scanner',
        slug: 'ai-product-scanner',
        title: 'AI mahsulot skaneri',
        subtitle: 'Kamera va foto orqali tovar qadog‘i va yorlig‘ini multimodal AI aniqlash',
        category: 'products',
        icon: Bot,
        accentColor: 'from-purple-600 to-indigo-700',
        badge: 'Gemini OCR',
        badgeType: 'danger',
        keywords: ['skaner', 'ai skaner', 'kamera', 'ocr', 'qadoq', 'tovar skaner', 'gemini'],
      },
      {
        id: 'orders',
        slug: 'orders',
        title: 'Buyurtmalar boshqaruvi',
        subtitle: 'Yangi, tayyorlanayotgan, yetkazilayotgan buyurtmalar',
        category: 'orders',
        icon: ShoppingCart,
        accentColor: 'from-orange-500 to-amber-600',
        badge: pendingOrders > 0 ? `${pendingOrders} yangi` : null,
        badgeType: 'danger',
        keywords: ['buyurtma', 'buyurtmalar', 'orders', 'zakaz', 'yangi', 'kutilmoqda'],
      },
      {
        id: 'smart_receiving',
        slug: 'smart-receiving',
        title: 'Tovar kirimi (Nakladnoy)',
        subtitle: 'AI skaner, shtrixkod va qo‘lda kirim',
        category: 'warehouse',
        icon: QrCode,
        accentColor: 'from-purple-600 to-indigo-700',
        badge: 'AI Nakladnoy',
        badgeType: 'info',
        keywords: ['kirim', 'nakladnoy', 'inbound', 'tovar kirimi', 'ocr', 'faktura', 'partiya'],
      },
      {
        id: 'invoice_scanner',
        slug: 'invoice-scanner',
        title: 'Nakladnoy skaneri (AI OCR)',
        subtitle: 'Faktura, nakladnoy va yuk xatlarini AI OCR orqali avtomatik qabul qilish',
        category: 'warehouse',
        icon: FileText,
        accentColor: 'from-blue-600 to-indigo-700',
        badge: 'AI Faktura',
        badgeType: 'info',
        keywords: ['nakladnoy', 'faktura', 'ocr', 'skaner', 'kirim', 'inbound'],
      },
      {
        id: 'inventory',
        slug: 'inventory',
        title: 'Qoldiq (Ombor balansi)',
        subtitle: 'Real-time qoldiqlar, FEFO, partiyalar va ombor balansi',
        category: 'warehouse',
        icon: Layers,
        accentColor: 'from-teal-600 to-emerald-700',
        badge: 'Real-time',
        badgeType: 'success',
        keywords: ['ombor', 'zaxira', 'qoldiq', 'inventarizatsiya', 'fefo', 'yaroqlilik', 'partiya'],
      },
      {
        id: 'stock_out',
        slug: 'stock-out',
        title: 'Tovar chiqimi & Spisaniye',
        subtitle: 'Shikastlangan, yaroqsiz, filialga o‘tkazilgan tovarlar hisobi',
        category: 'warehouse',
        icon: ArrowRight,
        accentColor: 'from-rose-600 to-red-700',
        badge: 'Spisaniye',
        badgeType: 'danger',
        keywords: ['chiqim', 'spisaniye', 'zarar', 'shikastlangan', 'filial', 'brak'],
      },
      {
        id: 'inventory_audit',
        slug: 'inventory-audit',
        title: 'Inventarizatsiya & Taftish',
        subtitle: 'Haqiqiy ombor qoldiqlarini sanash, kamomad va ortiqchalikni aniqlash',
        category: 'warehouse',
        icon: CheckCircle2,
        accentColor: 'from-emerald-600 to-teal-700',
        badge: 'Taftish',
        badgeType: 'success',
        keywords: ['inventarizatsiya', 'taftish', 'audit', 'kamomad', 'ortiqcha', 'qoldiq'],
      },
      {
        id: 'batches',
        slug: 'batches',
        title: 'Partiyalar & Partiya tarixi (Batch)',
        subtitle: 'Partiya raqamlari, seriyalar va partiyalar bo‘yicha tovar harakati',
        category: 'warehouse',
        icon: Layers,
        accentColor: 'from-indigo-600 to-purple-700',
        badge: 'Batch FEFO',
        badgeType: 'neutral',
        keywords: ['partiya', 'batch', 'seriya', 'partiyalar', 'ombor'],
      },
      {
        id: 'expiry_fefo',
        slug: 'expiry-fefo',
        title: 'Yaroqlilik muddati (FEFO)',
        subtitle: 'Muddati yaqinlashayotgan va o‘tgan tovarlar nazorati',
        category: 'warehouse',
        icon: Clock,
        accentColor: 'from-amber-600 to-orange-700',
        badge: 'FEFO Alert',
        badgeType: 'warning',
        keywords: ['fefo', 'yaroqlilik', 'muddati', 'srok', 'ogohlantirish'],
      },
      {
        id: 'customers',
        slug: 'customers',
        title: 'Mijozlar bazasi',
        subtitle: 'Mijozlar profili, xaridlar tarixi va segmentatsiya',
        category: 'marketing',
        icon: Users,
        accentColor: 'from-emerald-600 to-teal-700',
        keywords: ['mijoz', 'mijozlar', 'customers', 'telefon', 'baza'],
      },
      {
        id: 'customer_qr_scanner',
        slug: 'qr-identifikatsiya',
        title: 'QR Identifikatsiya (Mijozlar)',
        subtitle: 'Mijoz QR kodi orqali shaxsini aniqlash, keshbek balansi va bonus amallari',
        category: 'marketing',
        icon: QrCode,
        accentColor: 'from-rose-600 to-red-700',
        badge: 'QR Skaner',
        badgeType: 'danger',
        keywords: ['qr', 'identifikatsiya', 'mijoz', 'skaner', 'keshbek', 'bonus', 'tanib olish'],
      },
      {
        id: 'banners',
        slug: 'banners',
        title: 'Bannerlar va reklamalar',
        subtitle: 'Mini App bosh sahifa slider bannerlarini boshqarish',
        category: 'marketing',
        icon: ImageIcon,
        accentColor: 'from-rose-600 to-amber-600',
        badge: 'Slider',
        badgeType: 'info',
        keywords: ['banner', 'bannerlar', 'reklama', 'slider', 'hero', 'aksiya'],
      },
      {
        id: 'customer_analytics',
        slug: 'customer-analytics',
        title: 'Mijozlar statistikasi',
        subtitle: 'Faol mijozlar, xarid chastotasi, LTV va sodiqlik tahlili',
        category: 'analytics',
        icon: BarChart3,
        accentColor: 'from-blue-600 to-indigo-700',
        badge: 'Analytics',
        badgeType: 'info',
        keywords: ['mijozlar statistikasi', 'mijoz tahlili', 'ltv', 'chastota', 'segmentatsiya'],
      },
      {
        id: 'couriers',
        slug: 'couriers',
        title: 'Kuryerlar floti',
        subtitle: 'Yetkazib beruvchilar, GPS marshrut va topshiriqlar',
        category: 'delivery',
        icon: Truck,
        accentColor: 'from-blue-500 to-cyan-600',
        keywords: ['kuryer', 'couriers', 'yetkazish', 'mashina', 'haydovchi'],
      },
      {
        id: 'delivery',
        slug: 'delivery-settings',
        title: 'Yetkazib berish sozlamalari',
        subtitle: 'Tariflar, zonalar va bepul yetkazish shartlari',
        category: 'delivery',
        icon: MapPin,
        accentColor: 'from-cyan-600 to-blue-700',
        keywords: ['yetkazib berish', 'delivery', 'zona', 'narx', 'radius', 'shahar'],
      },
      {
        id: 'pos_workstation',
        slug: 'pos-terminal',
        title: 'Universal POS Terminal',
        subtitle: 'Desktop / Planshet / Mobil supermarket kassa tizimi',
        category: 'pos',
        icon: Store,
        accentColor: 'from-red-600 to-rose-700',
        badge: 'Universal POS',
        badgeType: 'danger',
        keywords: ['pos', 'supermarket', 'kassa', 'shtrixkod', 'chek', 'terminal', 'savdo'],
      },
      {
        id: 'cashiers',
        slug: 'cashiers',
        title: 'Kassirlar & Smenalar',
        subtitle: 'Kassir hisoblari, PIN kodlar, kassa biriktirish va Z-hisobotlar',
        category: 'pos',
        icon: Users,
        accentColor: 'from-amber-600 to-orange-700',
        badge: 'PIN & Smena',
        badgeType: 'info',
        keywords: ['kassir', 'pin', 'smena', 'z-hisobot', 'kassirlar', 'hisobot'],
      },
      {
        id: 'cashback_pos',
        slug: 'pos',
        title: 'Kassa (POS) & Keshbek',
        subtitle: 'Kassir monitori, QR skaner, keshbek yechish va berish',
        category: 'pos',
        icon: ShoppingCart,
        accentColor: 'from-rose-600 to-red-700',
        badge: 'Offline & Online',
        badgeType: 'danger',
        keywords: ['kassa', 'pos', 'keshbek', 'cashback', 'qr', 'skaner', 'sotuv'],
      },
      {
        id: 'pos_receipts',
        slug: 'cheklar',
        title: 'Cheklar & Kvitansiyalar',
        subtitle: 'Savdo cheklari, to‘lov kvitansiyalari, chop etish va PDF',
        category: 'pos',
        icon: Receipt,
        accentColor: 'from-red-600 to-rose-700',
        badge: 'Termal 80mm',
        badgeType: 'neutral',
        keywords: ['chek', 'cheklar', 'kvitansiya', 'receipts', 'printer', 'chop', 'savdo cheki'],
      },
      {
        id: 'cash_history',
        slug: 'kassa-tarixi',
        title: 'Kassa tarixi (Z-Hisobotlar)',
        subtitle: 'Kassa smenalari, Z-hisobot, X-hisobot va tushum balansi',
        category: 'pos',
        icon: BookOpen,
        accentColor: 'from-slate-700 to-slate-900',
        badge: 'Smena & Audit',
        badgeType: 'neutral',
        keywords: ['kassa tarixi', 'z-hisobot', 'x-hisobot', 'smena', 'tushum', 'balans', 'inkassatsiya'],
      },
      {
        id: 'returns',
        slug: 'qaytarishlar',
        title: 'Qaytarishlar (Returns Management)',
        subtitle: 'Mijoz va firmaga tovar qaytarish, hisob-kitob va inventar integratsiyasi',
        category: 'pos',
        icon: RotateCcw,
        accentColor: 'from-rose-600 to-red-700',
        badge: 'RMS v2.0',
        badgeType: 'neutral',
        keywords: ['qaytarish', 'qaytarishlar', 'returns', 'refund', 'mijoz qaytarishi', 'firma qaytarishi'],
      },
      {
        id: 'payments',
        slug: 'payments',
        title: 'To‘lov usullari',
        subtitle: 'Payme, Click, Uzum va Naqd integratsiyasi',
        category: 'finance',
        icon: CreditCard,
        accentColor: 'from-blue-600 to-indigo-700',
        keywords: ['to‘lov', 'payme', 'click', 'uzum', 'naqd', 'karta'],
      },
      {
        id: 'pricing',
        slug: 'pricing',
        title: 'Narxlar va ustamalar',
        subtitle: 'Ommaviy narx o‘zgartirish va marja boshqaruvi',
        category: 'finance',
        icon: DollarSign,
        accentColor: 'from-green-600 to-emerald-700',
        keywords: ['narx', 'marja', 'ustama', 'chegirma', 'dollar'],
      },
      {
        id: 'cashback',
        slug: 'cashback',
        title: 'Keshbek va sodiqlik',
        subtitle: 'Foiz stavkalari, bonus darajalari va sodiqlik dasturi',
        category: 'marketing',
        icon: Coins,
        accentColor: 'from-amber-500 to-orange-600',
        keywords: ['keshbek', 'cashback', 'sodiqlik', 'loyalty', 'ball'],
      },
      {
        id: 'daily_cash',
        slug: 'daily-cash',
        title: '💵 Kunlik Kassa & Tushum',
        subtitle: 'Kassadagi haqiqiy naqd, terminal tushumlari, pul olish va topshirish',
        category: 'finance',
        icon: DollarSign,
        accentColor: 'from-emerald-500 to-teal-700',
        badge: 'Kunlik Balans',
        badgeType: 'success',
        keywords: ['kassa', 'kunlik', 'tushum', 'naqd', 'kirim', 'chiqim', 'balans'],
      },
      {
        id: 'daily_expenses',
        slug: 'daily-expenses',
        title: '📉 Kundalik Xarajatlar',
        subtitle: 'Do‘kon, ijara, kommunal, shaxsiy va oilaviy xarajatlar auditi',
        category: 'finance',
        icon: TrendingUp,
        accentColor: 'from-rose-500 to-red-700',
        badge: 'Xarajat Auditi',
        badgeType: 'danger',
        keywords: ['xarajat', 'kundalik', 'chiqim', 'ijara', 'kommunal'],
      },
      {
        id: 'finance',
        slug: 'finance',
        title: '💰 Moliya & Foyda',
        subtitle: 'Kassa oqimi, tannarx, biznes va oilaviy xarajatlar, sof foyda va kassa auditi',
        category: 'finance',
        icon: Banknote,
        accentColor: 'from-emerald-600 via-teal-600 to-indigo-700',
        badge: 'Enterprise Moliya',
        badgeType: 'success',
        keywords: ['moliya', 'foyda', 'kassa', 'xarajat', 'daromad', 'sof foyda'],
      },
      {
        id: 'analytics',
        slug: 'analytics',
        title: 'Biznes analitikasi',
        subtitle: 'Savdo, tushum, foyda, xarajatlar va biznes dinamikasini bir joyda tahlil qilish',
        category: 'analytics',
        icon: BarChart3,
        accentColor: 'from-emerald-600 via-teal-600 to-indigo-700',
        badge: 'Yagona BI',
        badgeType: 'success',
        keywords: ['statistika', 'analytics', 'dinamika', 'kpi', 'savdo', 'tushum', 'foyda'],
      },
      {
        id: 'product_analytics',
        slug: 'product-analytics',
        title: 'Mahsulotlar tahlili',
        subtitle: 'TOP ko‘p sotilgan va kam sotilgan mahsulotlar',
        category: 'analytics',
        icon: Package,
        accentColor: 'from-amber-600 to-orange-700',
        keywords: ['top tovar', 'kam sotilgan', 'tahlil', 'mahsulot analitikasi'],
      },
      {
        id: 'search_analytics',
        slug: 'search-analytics',
        title: 'Qidiruv intelligence',
        subtitle: 'Mijozlar nimani qidirmoqda va topilmagan so‘rovlar',
        category: 'analytics',
        icon: Search,
        accentColor: 'from-blue-600 to-indigo-600',
        keywords: ['qidiruv', 'search', 'talab', 'so‘rov'],
      },
      {
        id: 'peak_hours',
        slug: 'peak-hours',
        title: 'Peak Hours (24h)',
        subtitle: 'Eng tig‘iz buyurtma soatlari va faollik xaritasi',
        category: 'analytics',
        icon: Clock,
        accentColor: 'from-purple-600 to-slate-800',
        keywords: ['peak hours', 'soat', 'tig‘iz', 'vaqt'],
      },
      {
        id: 'reports',
        slug: 'reports',
        title: 'Kunlik & oylik hisobotlar',
        subtitle: 'Buxgalteriya xulosasi, kassa yopilishi va CSV eksport',
        category: 'analytics',
        icon: FileText,
        accentColor: 'from-slate-700 to-slate-900',
        keywords: ['hisobot', 'reports', 'buxgalteriya', 'csv', 'eksport'],
      },
      {
        id: 'admins',
        slug: 'admins',
        title: 'Administratorlar',
        subtitle: 'Adminlar ro‘yxati, yangi admin qo‘shish va huquqlar',
        category: 'team',
        icon: Crown,
        accentColor: 'from-amber-500 to-amber-700',
        keywords: ['admin', 'adminlar', 'super admin', 'boshqaruvchi'],
      },
      {
        id: 'pos_employees',
        slug: 'pos_employees',
        title: 'Xodimlar va kassirlar',
        subtitle: 'Employees & Cashiers — kassirlar, PIN-kodlar, filiallar va POS nazorati',
        category: 'team',
        icon: Users,
        accentColor: 'from-red-600 to-rose-700',
        badge: 'POS',
        badgeType: 'danger',
        keywords: ['xodimlar', 'kassirlar', 'employees', 'cashiers', 'pin', 'kassa', 'pos', 'xodim'],
      },
      {
        id: 'roles',
        slug: 'permissions',
        title: 'Rollar va permissions',
        subtitle: 'RBAC ruxsatlar matritsasi va xavfsizlik darajalari',
        category: 'team',
        icon: Shield,
        accentColor: 'from-blue-600 to-slate-800',
        keywords: ['rol', 'rbac', 'permissions', 'ruxsat', 'huquq'],
      },
      {
        id: 'operators',
        slug: 'operators',
        title: 'Operatorlar va xodimlar',
        subtitle: 'Call-center, buyurtma qabul qiluvchi xodimlar',
        category: 'team',
        icon: Headphones,
        accentColor: 'from-teal-600 to-cyan-700',
        keywords: ['operator', 'operatorlar', 'xodim', 'call-center'],
      },
      {
        id: 'audit',
        slug: 'audit-logs',
        title: 'Audit & Activity logs',
        subtitle: 'Tizimdagi barcha amallar va o‘zgarishlar jurnali',
        category: 'team',
        icon: Activity,
        accentColor: 'from-purple-700 to-indigo-900',
        keywords: ['audit', 'logs', 'jurnal', 'tarix', 'amallar'],
      },
      {
        id: 'notifications',
        slug: 'notifications',
        title: 'Bildirishnomalar (Push)',
        subtitle: 'Telegram va ilova ichidagi xabarnomalar yuborish',
        category: 'marketing',
        icon: Bell,
        accentColor: 'from-blue-600 to-indigo-700',
        keywords: ['xabarnoma', 'bildirishnoma', 'push', 'broadcast'],
      },
      {
        id: 'notification_settings',
        slug: 'notification-settings',
        title: 'Notification Center Sozlamalari',
        subtitle: '13 kategoriya, kanallar, sokit soatlar, filial va tarix nazorati',
        category: 'system',
        icon: Bell,
        accentColor: 'from-red-600 to-rose-700',
        keywords: ['notification center', 'telegram', 'bildirishnoma sozlamalari', 'quiet hours', 'digest'],
      },
      {
        id: 'alerts',
        slug: 'alerts',
        title: 'Alertlar va ogohlantirishlar',
        subtitle: 'Kam qolgan tovarlar, muddati yaqinlar va xatolar',
        category: 'marketing',
        icon: AlertTriangle,
        accentColor: 'from-rose-600 to-red-700',
        badge: alerts > 0 ? `${alerts} ta` : null,
        badgeType: 'danger',
        keywords: ['alert', 'ogohlantirish', 'muhim', 'kam qoldi'],
      },
      {
        id: 'settings',
        slug: 'settings',
        title: 'Tizim va do‘kon sozlamalari',
        subtitle: 'Ish vaqti, do‘kon parametrlari va aloqa telefonlari',
        category: 'system',
        icon: Settings,
        accentColor: 'from-slate-700 to-slate-900',
        keywords: ['sozlamalar', 'settings', 'ish vaqti', 'do‘kon'],
      },
      {
        id: 'security',
        slug: 'security',
        title: 'Xavfsizlik va seanslar',
        subtitle: 'Super Admin shifrlangan seansi va xavfsizlik',
        category: 'system',
        icon: ShieldCheck,
        accentColor: 'from-emerald-700 to-slate-900',
        keywords: ['xavfsizlik', 'security', 'seans', 'parol', 'tls'],
      },
      {
        id: 'languages',
        slug: 'languages',
        title: 'Tillar va tarjimalar',
        subtitle: 'O‘zbek, Rus va boshqa til lug‘atlari',
        category: 'system',
        icon: Globe,
        accentColor: 'from-teal-600 to-blue-700',
        keywords: ['til', 'languages', 'uz', 'ru', 'tarjima'],
      },
      {
        id: 'branches',
        slug: 'branches',
        title: 'Filiallar',
        subtitle: 'Filiallar boshqaruvi',
        category: 'system',
        icon: Store,
        accentColor: 'from-indigo-600 to-blue-700',
        keywords: ['filial', 'filiallar', 'branch', 'branches', 'manzil', 'do‘kon', 'lokatsiya'],
      },
      {
        id: 'health',
        slug: 'health',
        title: '24/7 Tizim holati & sinov',
        subtitle: 'Server diagnostikasi, xotira va ma’lumotlar bazasi',
        category: 'system',
        icon: Activity,
        accentColor: 'from-emerald-600 to-teal-700',
        badge: '🟢 Barqaror',
        badgeType: 'success',
        keywords: ['health', 'server', 'xotira', 'monitoring', 'holat'],
      },
      {
        id: 'sahar_ai',
        slug: 'sahar-ai',
        title: 'SAHAR AI Yordamchi',
        subtitle: 'Sun’iy intellekt orqali savdo tahlili va amallar',
        category: 'ai',
        icon: Bot,
        accentColor: 'from-purple-600 to-indigo-700',
        badge: 'AI Smart',
        badgeType: 'info',
        keywords: ['ai', 'sahar ai', 'sun’iy intellekt', 'yordamchi', 'suhbat'],
      },
      {
        id: 'suppliers',
        slug: 'suppliers',
        title: 'Firmalar (Yetkazib beruvchilar)',
        subtitle: 'Kompaniyalar, STIR, xaridlar, qarzlar va avanslar boshqaruvi',
        category: 'finance',
        icon: Building2,
        accentColor: 'from-indigo-600 to-blue-700',
        badge: 'Accounts Payable',
        badgeType: 'info',
        keywords: ['firma', 'firmalar', 'yetkazib beruvchi', 'supplier', 'kontragent', 'stir', 'inn'],
      },
      {
        id: 'supplier_settlements',
        slug: 'supplier-settlements',
        title: 'Hisob-kitoblar & Solishtirma',
        subtitle: 'Yetkazib beruvchilar bilan hisob-kitoblar va Solishtirma Dalolatnomalari',
        category: 'finance',
        icon: DollarSign,
        accentColor: 'from-blue-600 to-indigo-700',
        keywords: ['hisob-kitob', 'solishtirma', 'akt', 'dalolatnoma', 'reconciliation', 'saldo'],
      },
      {
        id: 'supplier_debts',
        slug: 'supplier-debts',
        title: 'Qarzlar (Accounts Payable)',
        subtitle: 'Yetkazib beruvchilar oldidagi joriy va muddati o‘tgan qarzdorliklar',
        category: 'finance',
        icon: TrendingUp,
        accentColor: 'from-amber-600 to-rose-700',
        badge: 'AP Nazorati',
        badgeType: 'warning',
        keywords: ['qarz', 'qarzdorlik', 'accounts payable', 'debts', 'muddati o‘tgan'],
      },
      {
        id: 'supplier_payments',
        slug: 'supplier-payments',
        title: 'To‘lovlar tarixi (Yetkazib beruvchilarga)',
        subtitle: 'Yetkazib beruvchilarga amalga oshirilgan to‘lovlar va avanslar jurnali',
        category: 'finance',
        icon: CreditCard,
        accentColor: 'from-emerald-600 to-teal-700',
        keywords: ['tolov', 'to‘lov', 'to‘lovlar tarixi', 'supplier payments', 'avans'],
      },
      {
        id: 'integration_center',
        slug: 'integration-center',
        title: 'Integration Center',
        subtitle: 'Universal Multi-Bank, Payment, Fiscal va Hardware integratsiyalar markazi',
        category: 'system',
        icon: Globe,
        accentColor: 'from-slate-800 to-slate-900',
        keywords: ['integration', 'click', 'payme', 'paynet', 'sqb', 'uzcard', 'humo', 'ofd', 'fiscal', 'terminal'],
      },
      ...INTEGRATION_SUB_PAGES.map((p) => ({
        id: p.id,
        slug: p.id.replace(/_/g, '-'),
        title: p.label,
        subtitle: 'SAHAR.UZ Universal Integration Center',
        category: 'system' as const,
        icon: Globe,
        accentColor: 'from-slate-800 to-slate-900',
        keywords: ['integration', p.label.toLowerCase(), p.shortLabel.toLowerCase()],
      })),
    ];
  }, [stats, isSuperAdmin]);

  // Active module definition
  const currentModuleDef = useMemo(() => {
    const normalizedMod =
      activeModule === 'addresses' || activeModule === 'locations' ? 'branches' : activeModule;
    return (
      allModules.find(
        (m) =>
          m.id === normalizedMod ||
          m.slug === normalizedMod ||
          m.id.replace(/_/g, '-') === normalizedMod.replace(/_/g, '-')
      ) || allModules[0]
    );
  }, [allModules, activeModule]);

  // Sidebar 9 Categories exact navigation structure filtered by RBAC permissions:
  const sidebarNavSections = useMemo(
    () =>
      [
        {
          id: 'hq_control_sec',
          title: 'HQ Control Center',
          items: [
            { id: 'hq_dashboard', title: 'Umumiy dashboard', icon: LayoutDashboard },
            { id: 'branches', title: 'Filiallar', icon: Store },
            { id: 'hq_comparison', title: 'Filiallar taqqoslash', icon: GitCompare },
            { id: 'orders', title: 'Buyurtmalar', icon: ShoppingCart },
            { id: 'hq_inventory', title: 'Markaziy ombor nazorati', icon: Layers },
            { id: 'finance', title: 'Moliya', icon: Banknote },
            { id: 'pos_employees', title: 'Xodimlar', icon: Users },
            { id: 'hq_ai_analyst', title: 'AI Business Analyst', icon: Bot },
            { id: 'hq_reports', title: 'Hisobotlar', icon: FileText },
            { id: 'hq_alerts', title: 'Ogohlantirishlar', icon: AlertTriangle },
            { id: 'hq_targets', title: 'Rejalar va KPI', icon: Target },
            { id: 'settings', title: 'Sozlamalar', icon: Settings },
          ],
        },
        {
          id: 'boshqaruv_sec',
          title: 'Boshqaruv',
          items: [
            { id: 'dashboard', title: 'Boshqaruv paneli', icon: LayoutDashboard },
            { id: 'profile', title: 'Profil', icon: Crown },
            {
              id: 'notifications',
              title: 'Bildirishnomalar',
              icon: Bell,
              badge:
                authoritativeMetrics.badges.notifications > 0
                  ? authoritativeMetrics.badges.notifications > 99
                    ? '99+'
                    : String(authoritativeMetrics.badges.notifications)
                  : undefined,
              badgeColor: 'bg-red-600',
            },
            { id: 'sahar_ai', title: 'SAHAR AI', icon: Bot, badge: 'Yangi', badgeColor: 'bg-emerald-600' },
          ],
        },
        {
          id: 'savdo_sec',
          title: 'Savdo',
          items: [
            {
              id: 'orders',
              title: 'Buyurtmalar',
              icon: ShoppingCart,
              badge:
                authoritativeMetrics.badges.orders > 0
                  ? authoritativeMetrics.badges.orders > 99
                    ? '99+'
                    : String(authoritativeMetrics.badges.orders)
                  : undefined,
              badgeColor: 'bg-red-600',
            },
            { id: 'pos_workstation', title: 'Kassa (POS)', icon: Store, badge: 'Online', badgeColor: 'bg-emerald-600' },
            { id: 'pos_receipts', title: 'Sotuvlar tarixi', icon: Receipt },
            { id: 'cashback', title: 'Cashback', icon: Coins },
            {
              id: 'returns',
              title: 'Qaytarishlar',
              icon: RotateCcw,
              badge:
                authoritativeMetrics.badges.returns > 0
                  ? String(authoritativeMetrics.badges.returns)
                  : undefined,
              badgeColor: 'bg-amber-600',
            },
          ],
        },
        {
          id: 'mahsulotlar_sec',
          title: 'Mahsulotlar',
          items: [
            { id: 'products', title: 'Mahsulotlar', icon: Package },
            { id: 'categories', title: 'Kategoriyalar', icon: FolderTree },
            { id: 'pricing', title: 'Variantlar (O‘lcham, rang)', icon: SlidersHorizontal },
            { id: 'barcode_sku', title: 'Barcode / SKU', icon: QrCode },
            { id: 'product_images', title: 'Mahsulot rasmlari', icon: ImageIcon },
            { id: 'product_master', title: 'Product Master', icon: Sparkles },
            { id: 'ai_product_scanner', title: 'AI mahsulot skaneri', icon: Bot },
          ],
        },
        {
          id: 'ombor_sec',
          title: 'Ombor',
          items: [
            {
              id: 'smart_receiving',
              title: 'Tovar kirimi',
              icon: QrCode,
              badge:
                authoritativeMetrics.badges.smart_receiving > 0
                  ? String(authoritativeMetrics.badges.smart_receiving)
                  : undefined,
              badgeColor: 'bg-amber-600',
            },
            { id: 'invoice_scanner', title: 'Nakladnoy skaneri', icon: FileText },
            {
              id: 'inventory',
              title: 'Qoldiq (Ombor)',
              icon: Layers,
              badge:
                authoritativeMetrics.badges.inventory_alerts > 0
                  ? String(authoritativeMetrics.badges.inventory_alerts)
                  : undefined,
              badgeColor: 'bg-rose-600',
            },
            { id: 'stock_out', title: 'Tovar chiqimi', icon: ArrowRight },
            { id: 'inventory_audit', title: 'Inventarizatsiya', icon: CheckCircle2 },
            { id: 'batches', title: 'Partiyalar (Batch)', icon: Layers },
            { id: 'expiry_fefo', title: 'Yaroqlilik muddati (FEFO)', icon: Clock },
          ],
        },
        {
          id: 'mijozlar_sec',
          title: 'Mijozlar',
          items: [
            { id: 'customers', title: 'Mijozlar', icon: Users },
            { id: 'cashback', title: 'Loyalty & Cashback', icon: Coins },
            { id: 'customer_qr_scanner', title: 'QR identifikatsiya', icon: QrCode },
            { id: 'customer_analytics', title: 'Mijozlar statistikasi', icon: BarChart3 },
          ],
        },
        {
          id: 'marketing_sec',
          title: 'Marketing',
          items: [
            { id: 'banners', title: 'Bannerlar va reklamalar', icon: ImageIcon },
          ],
        },
        {
          id: 'yetkazib_sec',
          title: 'Yetkazib berish',
          items: [
            { id: 'delivery', title: 'Yetkazib berishlar', icon: Truck },
            { id: 'couriers', title: 'Kuryerlar', icon: Users },
            { id: 'addresses', title: 'Delivery zonalar', icon: MapPin },
            { id: 'delivery_settings', title: 'Sozlamalar', icon: Settings },
          ],
        },
        {
          id: 'analitika_sec',
          title: 'Analitika',
          items: [
            { id: 'analytics', title: 'Statistika', icon: BarChart3 },
            { id: 'finance', title: 'Foyda va moliya', icon: Banknote },
            { id: 'reports', title: 'Hisobotlar', icon: FileText },
            { id: 'product_analytics', title: 'TOP mahsulotlar', icon: Package },
          ],
        },
        {
          id: 'firmalar_sec',
          title: 'Firmalar',
          items: [
            { id: 'suppliers', title: 'Firmalar (Yetkazib beruvchilar)', icon: Building2 },
            { id: 'supplier_settlements', title: 'Hisob-kitoblar', icon: DollarSign },
            { id: 'supplier_debts', title: 'Qarzlar', icon: TrendingUp },
            { id: 'supplier_payments', title: 'To‘lovlar tarixi', icon: CreditCard },
          ],
        },
        {
          id: 'tizim_boshqaruv_sec',
          title: 'Boshqaruv',
          items: [
            { id: 'admins', title: 'Adminlar', icon: Crown },
            { id: 'pos_employees', title: 'Xodimlar va kassirlar', icon: Users },
            { id: 'roles', title: 'Rollar va ruxsatlar', icon: Shield },
            { id: 'branches', title: 'Filiallar', icon: Store },
            { id: 'settings', title: 'Tizim sozlamalari', icon: Settings },
          ],
        },
        {
          id: 'integration_center_sec',
          title: 'Integration Center',
          items: INTEGRATION_SUB_PAGES.map((p) => ({
            id: p.id,
            title: p.label,
            icon: Globe,
          })),
        },
      ]
        .map((sec) => ({
          ...sec,
          items: sec.items.filter((item) => hasAdminModuleAccess(item.id)),
        }))
        .filter((sec) => sec.items.length > 0),
    [authoritativeMetrics, hasAdminModuleAccess]
  );

  // Search filter list
  const searchResults = useMemo(() => {
    if (!globalSearchText.trim()) return [];
    const q = globalSearchText.toLowerCase().trim();
    return allModules.filter(
      (m) =>
        hasAdminModuleAccess(m.id) &&
        (m.title.toLowerCase().includes(q) ||
          m.subtitle.toLowerCase().includes(q) ||
          m.keywords.some((k) => k.toLowerCase().includes(q)))
    );
  }, [allModules, globalSearchText, hasAdminModuleAccess]);

  // Role Guard: Cashier, Courier & Customer cannot enter Admin Engine
  if (isCashier || isCourier || isUnauthorizedRole) {
    return (
      <div className="min-h-screen bg-stone-900 text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500 mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-1 max-w-md">
          <h1 className="text-lg font-black text-red-400 font-heading">
            403 Forbidden — Ruxsat Cheklangan
          </h1>
          <p className="text-xs text-stone-400 leading-relaxed">
            SAHAR.UZ Admin Engine faqat Bosh Administrator (Super Admin) va ruxsat berilgan Administratorlar uchun mo‘ljallangan.
          </p>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="min-h-[44px] px-5 py-2.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Profilga qaytish</span>
        </button>
      </div>
    );
  }

  // Render the selected module component
  const renderModuleContent = () => {
    if (!hasAdminModuleAccess(currentModuleDef.id)) {
      return (
        <div data-testid="access-denied" className="bg-white rounded-2xl border border-rose-200 p-6 text-center max-w-md mx-auto mt-8 space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-black text-slate-900">403 — Ruxsat cheklangan</h3>
          <p className="text-xs text-slate-500">
            Ushbu bo‘lim faqat Super Admin yoki maxsus ruxsat berilgan administratorlar uchun ochiq.
          </p>
          <button
            type="button"
            onClick={() => setActiveModule('dashboard')}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
          >
            Boshqaruv paneliga qaytish
          </button>
        </div>
      );
    }

    switch (currentModuleDef.id) {
      case 'profile': {
        const effTgId = String(
          activeAdminUser?.telegram_id ||
            telegramService.getTelegramUserId() ||
            customer?.telegram_user_id ||
            customer?.telegramId ||
            ''
        ).trim();
        const effTgUname = String(
          activeAdminUser?.username ||
            telegramService.getTelegramUsername() ||
            customer?.username ||
            customer?.telegramUsername ||
            ''
        ).trim();
        if (isSuperAdmin) {
          return (
            <SuperAdminProfile
              adminUser={activeAdminUser}
              effectiveTgId={effTgId}
              effectiveTgUsername={effTgUname}
              onNavigateToModule={setActiveModule}
              onOpenPos={() => navigate('pos')}
              onOpenHome={onExit}
              onLogout={logoutCustomer}
              showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
            />
          );
        }
        return (
          <AdminProfileView
            adminUser={activeAdminUser}
            effectiveTgId={effTgId}
            effectiveTgUsername={effTgUname}
            isSuperAdmin={false}
            onNavigateToModule={setActiveModule}
            onOpenPos={() => navigate('pos')}
            onSwitchToCustomerView={() => {
              setViewAsCustomer(true);
              onExit();
            }}
            onLogout={logoutCustomer}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      }
      case 'dashboard':
        return (
          <MasterAdminView
            adminUser={activeAdminUser}
            isSuperAdmin={isSuperAdmin}
            stats={stats}
            unreadNotificationsCount={authoritativeMetrics.badges.notifications}
            onNavigateModule={setActiveModule}
            onOpenAiWithPrompt={(prompt) => {
              setActiveModule('sahar_ai');
            }}
            onLogout={onExit}
            showToast={showToast}
            canAccessModule={hasAdminModuleAccess}
          />
        );
      case 'products':
        return <AdminProductsTab />;
      case 'barcode_sku':
      case 'barcode-sku':
        return <AdminBarcodeSkuTab />;
      case 'product_images':
      case 'product-images':
        return <AdminProductImagesPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'product_master':
      case 'product-master':
        return <AdminProductMasterPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'ai_product_scanner':
      case 'ai-product-scanner':
        return <AdminAiProductScannerPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'orders':
        return (
          <AdminOrdersTab
            initialOrderId={focusedOrderId}
            onInitialOrderHandled={() => setFocusedOrderId(null)}
          />
        );
      case 'categories':
        return <AdminCategoriesTab />;
      case 'smart_receiving':
      case 'smart-receiving':
      case 'receiving':
      case 'inbound_ocr':
      case 'intake':
      case 'tovar_kirimi':
        return <StockIntakeWorkspace initialTab="barcode" onExit={() => setActiveModule('inventory')} />;
      case 'invoice_scanner':
      case 'invoice-scanner':
      case 'nakladnoy_skaneri':
      case 'nakladnoy':
        return <StockIntakeWorkspace initialTab="ai" onExit={() => setActiveModule('inventory')} />;
      case 'stock_out':
      case 'stock-out':
      case 'chiqim':
      case 'tovar_chiqimi':
        return <AdminStockOutPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'inventory_audit':
      case 'inventory-audit':
      case 'inventarizatsiya':
      case 'taftish':
        return <AdminInventoryAuditPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'batches':
      case 'partiyalar':
      case 'batch':
        return <AdminBatchManagementPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'expiry_fefo':
      case 'expiry-fefo':
      case 'fefo':
      case 'yaroqlilik':
        return <AdminExpiryFefoPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'inventory':
      case 'ombor':
        return (
          <WarehouseInventoryCenter
            initialTab="PRODUCTS"
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'customers':
        return <AdminCustomersTab />;
      case 'customer_qr_scanner':
      case 'customer-qr-scanner':
      case 'qr_identifikatsiya':
      case 'qr-identifikatsiya':
      case 'qr_scanner':
      case 'qr':
        return <AdminQrIdentificationPage onNavigateModule={setActiveModule} showToast={showToast} />;
      case 'customer_analytics':
      case 'customer-analytics':
      case 'mijozlar_statistikasi':
      case 'mijozlar-statistikasi':
        return (
          <SuperEngineCustomerAnalytics
            filter={engineFilter}
            onFilterChange={setEngineFilter}
          />
        );
      case 'couriers':
        return <AdminCouriersTab />;
      case 'delivery':
        return <AdminDeliverySettingsTab />;
      case 'cashiers':
      case 'cashier_management':
        return <CashierManagementView onOpenPos={() => setActiveModule('pos_workstation')} />;
      case 'pos_workstation':
      case 'pos_terminal':
        return (
          <div className="w-full -m-3 sm:-m-5 lg:-m-6 min-h-[calc(100vh-120px)] bg-[#0F172A] rounded-2xl overflow-hidden shadow-2xl border border-slate-800">
            <UniversalPosScreen />
          </div>
        );
      case 'cashback_pos':
      case 'pos':
        return <AdminCashbackPosView />;
      case 'daily_cash':
      case 'daily-cash':
      case 'kunlik_kassa':
      case 'kunlik-kassa':
        return (
          <DailyCashWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'pos_receipts':
      case 'cheklar':
      case 'receipts':
      case 'kvitansiyalar':
        return (
          <ReceiptsManagementWorkspace
            onExit={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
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
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'returns':
      case 'qaytarishlar':
      case 'qaytarish':
      case 'refunds':
        return (
          <ReturnsManagementWorkspace
            onExit={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'payments':
        return <AdminPaymentsTab />;
      case 'pricing':
        return <AdminPricingTab />;
      case 'cashback':
      case 'loyalty':
      case 'sodiqlik':
        return (
          <CashbackLoyaltyWorkspace
            onExit={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'finance':
        return <AdminFinanceDashboard />;
      case 'suppliers':
      case 'firmalar':
      case 'yetkazib_beruvchilar':
      case 'yetkazib-beruvchilar':
        return <AdminSuppliersWorkspace initialTab="suppliers" showToast={showToast} />;
      case 'supplier_settlements':
      case 'supplier-settlements':
      case 'hisob_kitoblar':
      case 'hisob-kitoblar':
        return <AdminSuppliersWorkspace initialTab="settlements" showToast={showToast} />;
      case 'supplier_debts':
      case 'supplier-debts':
      case 'qarzlar':
        return <AdminSuppliersWorkspace initialTab="debts" showToast={showToast} />;
      case 'supplier_payments':
      case 'supplier-payments':
        return <AdminSuppliersWorkspace initialTab="payments" showToast={showToast} />;
      case 'daily_expenses':
      case 'expenses':
        return (
          <DailyExpensesWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'growth':
      case 'growth_coach':
      case 'osish_markazi':
      case 'o‘sish':
        return (
          <BusinessGrowthWorkspace
            onClose={() => setActiveModule('dashboard')}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
            onNavigateModule={(mod) => setActiveModule(mod)}
          />
        );
      case 'analytics':
      case 'sales':
        return <BusinessAnalyticsDashboard />;
      case 'product_analytics':
        return (
          <SuperEngineProductAnalytics
            filter={engineFilter}
            onFilterChange={setEngineFilter}
          />
        );
      case 'search_analytics':
        return (
          <SuperEngineSearchAnalytics
            filter={engineFilter}
            onFilterChange={setEngineFilter}
          />
        );
      case 'peak_hours':
        return <SuperEnginePeakHours />;
      case 'reports':
        return <SuperEngineReportCenter />;
      case 'admins':
        return <AdminTeamTab />;
      case 'pos_employees':
        return (
          <AdminPosEmployeesTab
            adminUser={activeAdminUser}
            isSuperAdmin={isSuperAdmin}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'roles':
        return <AdminRolesTab />;
      case 'operators':
        return <AdminOperatorsTab />;
      case 'audit':
        return <AdminAuditLogsTab />;
      case 'promocodes':
        return <AdminPromoVouchersTab />;
      case 'bonuses':
        return <AdminBonusTab />;
      case 'banners':
        return <AdminBannersTab />;
      case 'bundles':
        return <AdminBundlesTab />;
      case 'reviews':
        return <AdminReviewsTab />;
      case 'notifications':
        return (
          <AdminNotificationsTab
            onNavigateModule={(mod, opts) => {
              if (mod === 'orders' && opts?.entityId) {
                setFocusedOrderId(opts.entityId);
              }
              setActiveModule(mod);
            }}
          />
        );
      case 'notification_settings':
        return <AdminSystemSettingsTab initialCategory="notifications" />;
      case 'alerts':
        return <InventoryAlertCenter />;
      case 'delivery_settings':
      case 'delivery-settings':
        return <AdminSystemSettingsTab initialCategory="delivery" />;
      case 'settings':
      case 'tizim_sozlamalari':
      case 'tizim-sozlamalari':
        return <AdminSystemSettingsTab initialCategory="general" />;
      case 'security':
        return <AdminSecurityTab />;
      case 'languages':
        return <AdminLanguagesTab />;
      case 'branches':
      case 'addresses':
      case 'locations':
        return (
          <AdminLocationsTab
            adminUser={activeAdminUser}
            isSuperAdmin={isSuperAdmin}
            onNavigateModule={setActiveModule}
            detailBranchId={activeBranchDetailId}
            onOpenBranchDetail={openBranchDetailRoute}
            onBackFromBranchDetail={handleEngineBack}
            showToast={(msg, type) => showToast(msg, type === 'error' ? 'warning' : (type || 'info'))}
          />
        );
      case 'health':
        return <SuperEngineSystemStatus />;
      case 'sahar_ai':
        return <AdminAiChat />;
      case 'hq_dashboard':
        return (
          <HqControlCenterOverview
            isSuperAdmin={isSuperAdmin}
            onNavigateModule={setActiveModule}
            showToast={showToast}
          />
        );
      case 'hq_comparison':
        return (
          <HqBranchComparisonView
            isSuperAdmin={isSuperAdmin}
            onNavigateModule={setActiveModule}
            showToast={showToast}
          />
        );
      case 'hq_inventory':
        return (
          <HqCentralInventoryView
            onNavigateModule={setActiveModule}
            showToast={showToast}
          />
        );
      case 'hq_ai_analyst':
        return <HqAiAnalystView showToast={showToast} />;
      case 'hq_reports':
        return <HqManagementReportsView showToast={showToast} />;
      case 'hq_alerts':
        return <HqSmartAlertsView isSuperAdmin={isSuperAdmin} showToast={showToast} />;
      case 'hq_targets':
        return (
          <HqRankingAndTargetsView
            initialTab="targets"
            isSuperAdmin={isSuperAdmin}
            showToast={showToast}
          />
        );
      case 'hq_ranking':
        return (
          <HqRankingAndTargetsView
            initialTab="ranking"
            isSuperAdmin={isSuperAdmin}
            showToast={showToast}
          />
        );
      case 'integration_center':
      case 'ic_overview':
      case 'ic_payments':
      case 'ic_terminals':
      case 'ic_fiscal':
      case 'ic_hardware':
      case 'ic_marketplace':
      case 'ic_connectors':
      case 'ic_credentials':
      case 'ic_branch_manager':
      case 'ic_transactions':
      case 'ic_payment_recon':
      case 'ic_fiscal_recon':
      case 'ic_logs':
      case 'ic_webhooks':
      case 'ic_templates':
      case 'ic_health':
      case 'ic_security':
      case 'ic_settings': {
        const subId: IntegrationSubPage =
          currentModuleDef.id === 'integration_center'
            ? 'ic_overview'
            : (currentModuleDef.id as IntegrationSubPage);
        return (
          <IntegrationCenterWorkspace
            initialSubPage={subId}
            isSuperAdmin={isSuperAdmin}
            userBranchId={activeAdminUser?.branch_id}
            onSubPageChange={(next) => setActiveModule(next)}
            showToast={showToast}
          />
        );
      }
      default:
        return (
          <MasterAdminView
            adminUser={activeAdminUser}
            isSuperAdmin={isSuperAdmin}
            stats={stats}
            unreadNotificationsCount={authoritativeMetrics.badges.notifications}
            onNavigateModule={setActiveModule}
            onOpenAiWithPrompt={() => setActiveModule('sahar_ai')}
            onLogout={onExit}
            showToast={showToast}
            canAccessModule={hasAdminModuleAccess}
          />
        );
    }
  };

  const isDashboardView = activeModule === 'dashboard' || activeModule === 'engine';

  return (
    <div
      className="fixed inset-0 z-50 w-full h-[100dvh] max-h-[100dvh] bg-[#F5F6FA] flex flex-col overflow-hidden text-slate-900 select-none font-sans"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* ======================================================== */}
      {/* 1. GLOBAL TOP NAVIGATION — RED HEADER (#E51F2B)          */}
      {/* ======================================================== */}
      <header className="h-14 bg-[#E51F2B] border-b border-red-700/60 text-white px-3 sm:px-5 flex items-center justify-between shrink-0 z-30 shadow-md">
        {/* Left: Hamburger & Brand */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {/* Mobile Sidebar Toggle Button */}
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            className="lg:hidden p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
            title="Menyuni ochish"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Logo & Name */}
          <div
            onClick={() => setActiveModule('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-full bg-white text-[#E51F2B] flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <Crown className="w-4.5 h-4.5 fill-[#E51F2B]" />
            </div>
            <div>
              <div className="font-heading font-black text-sm sm:text-base leading-tight tracking-tight text-white flex items-center gap-1">
                <span>Sahar.uz</span>
              </div>
              <div className="text-[10px] text-white/80 font-medium tracking-wide">
                Admin Engine
              </div>
            </div>
          </div>
        </div>

        {/* Center: Global Search Bar with Cmd+K */}
        <div className="flex-1 max-w-md mx-3 sm:mx-6 hidden sm:block">
          <div
            onClick={() => setIsSearchOpen(true)}
            className="w-full bg-black/15 hover:bg-black/25 text-white/90 border border-white/20 rounded-full px-3.5 py-1.5 flex items-center justify-between text-xs cursor-pointer transition-all"
          >
            <div className="flex items-center gap-2 truncate">
              <Search className="w-4 h-4 text-white/70" />
              <span className="text-white/80 truncate">Tizim bo‘yicha tezkor qidiruv...</span>
            </div>
            <kbd className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono font-bold text-white shrink-0">
              ⌘K
            </kbd>
          </div>
        </div>

        {/* Right: Branch Switcher, Quick Tools, Notifications, Language, Avatar */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {availableBranches.length > 0 && (
            <div className="hidden md:flex items-center gap-1.5 bg-white/15 border border-white/25 rounded-xl px-2.5 py-1">
              <Building2 className="w-3.5 h-3.5 text-amber-200 shrink-0" />
              <select
                value={activeBranchId}
                onChange={(e) => handleSelectActiveBranch(e.target.value)}
                className="bg-transparent text-[11px] font-bold text-white focus:outline-none cursor-pointer max-w-[170px]"
                title="Faol filial konteksti"
              >
                {isSuperAdmin && (
                  <option value="ALL" className="text-slate-900">
                    Barcha filiallar (Global)
                  </option>
                )}
                {availableBranches.map((b) => (
                  <option key={b.id} value={b.id} className="text-slate-900">
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {/* Search icon on mobile */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="sm:hidden p-2 rounded-xl text-white/90 hover:bg-white/10 transition-all cursor-pointer"
            title="Qidiruv"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Notification bell with dynamic reactive badge */}
          <button
            type="button"
            onClick={() => setActiveModule('notifications')}
            className="relative p-2 rounded-xl text-white/90 hover:bg-white/10 transition-all cursor-pointer"
            title="Bildirishnomalar"
          >
            <Bell className="w-4.5 h-4.5" />
            {authoritativeMetrics.badges.notifications > 0 && (
              <span className="absolute top-1 right-1 min-w-4 h-4 px-1 bg-white text-[#E51F2B] rounded-full text-[9px] font-black flex items-center justify-center shadow-xs">
                {authoritativeMetrics.badges.notifications > 99 ? '99+' : authoritativeMetrics.badges.notifications}
              </span>
            )}
          </button>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={() => showToast('Tizim optimallashtirilgan yorug‘ rejimda', 'info')}
            className="p-2 rounded-xl text-white/90 hover:bg-white/10 transition-all cursor-pointer hidden xs:flex items-center justify-center"
            title="Mavzu"
          >
            <Sun className="w-4.5 h-4.5" />
          </button>

          {/* QR Tools */}
          <button
            type="button"
            onClick={() => setActiveModule('cashback_pos')}
            className="p-2 rounded-xl text-white/90 hover:bg-white/10 transition-all cursor-pointer hidden sm:flex items-center justify-center"
            title="Kassa & QR skaner"
          >
            <QrCode className="w-4.5 h-4.5" />
          </button>

          {/* Language Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsLangMenuOpen(!isLangMenuOpen)}
              className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 flex items-center gap-1 cursor-pointer transition-all"
            >
              <span>UZ</span>
              <ChevronDown className="w-3 h-3 text-white/80" />
            </button>
            {isLangMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-24 bg-white rounded-xl shadow-lg border border-slate-200 py-1 text-slate-800 text-xs font-bold z-50">
                <button
                  type="button"
                  onClick={() => setIsLangMenuOpen(false)}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-50 flex items-center justify-between"
                >
                  <span>O‘zbek</span>
                  <Check className="w-3 h-3 text-red-600" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsLangMenuOpen(false);
                    showToast('Rus tili sozlandi', 'info');
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-50 text-slate-500"
                >
                  Русский
                </button>
              </div>
            )}
          </div>

          {/* Admin Avatar */}
          <button
            type="button"
            onClick={() => setActiveModule('dashboard')}
            className="w-8 h-8 rounded-full bg-slate-900 border-2 border-white/80 flex items-center justify-center text-amber-400 font-bold text-xs shadow-xs hover:scale-105 transition-transform cursor-pointer ml-1"
            title="Boshqaruv paneli"
          >
            <Crown className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. BODY LAYOUT: LEFT SIDEBAR + MAIN CONTENT              */}
      {/* ======================================================== */}
      <div className="flex-1 min-w-0 w-full flex overflow-hidden relative">
        {/* Backdrop for mobile drawer */}
        {isMobileSidebarOpen && (
          <div
            onClick={() => setIsMobileSidebarOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs z-40 lg:hidden animate-in fade-in duration-200"
          />
        )}

        {/* LEFT SIDEBAR (#10182B Dark Navy) — Responsive Drawer on Mobile, Static on Desktop */}
        <aside
          className={`
            bg-[#10182B] text-slate-300 flex-col border-r border-slate-800/80 shadow-2xl lg:shadow-none
            ${
              isMobileSidebarOpen
                ? 'fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex animate-in slide-in-from-left duration-200'
                : 'hidden lg:flex lg:static lg:w-64 lg:shrink-0'
            }
          `}
        >
          {/* Mobile close header */}
          <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-800 text-xs font-bold text-slate-400 bg-[#0d1322]">
            <div className="flex items-center gap-2 text-white">
              <Crown className="w-4 h-4 text-amber-400" />
              <span>Admin Menyu</span>
            </div>
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Nav Sections */}
          <div className="flex-1 overflow-y-auto p-3 space-y-4 no-scrollbar">
            {sidebarNavSections.map((section) => {
              const isCollapsed = collapsedSections[section.id];
              return (
                <div key={section.id} className="space-y-1">
                  {/* Category Header */}
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    <span>{section.title}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        isCollapsed ? '-rotate-90' : 'rotate-0'
                      }`}
                    />
                  </button>

                  {/* Section Items */}
                  {!isCollapsed && (
                    <div className="space-y-0.5">
                      {section.items.map((item, idx) => {
                        const Icon = item.icon;
                        const isActive =
                          activeModule === item.id ||
                          (item.id === 'dashboard' && isDashboardView);

                        return (
                          <button
                            key={`${section.id}-${item.id}-${idx}`}
                            type="button"
                            onClick={() => {
                              setActiveModule(item.id);
                              setIsMobileSidebarOpen(false);
                            }}
                            className={`
                              w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer
                              ${
                                isActive
                                  ? 'bg-[#E51F2B] text-white font-bold shadow-sm'
                                  : 'text-slate-300 hover:bg-[#17233A] hover:text-white'
                              }
                            `}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                              <span className="truncate">{item.title}</span>
                            </div>

                            {item.badge && (
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-white shrink-0 ${
                                  item.badgeColor || 'bg-slate-700'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sidebar Footer */}
          <div className="p-3 border-t border-slate-800/80 bg-[#0d1322] flex items-center justify-between text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-semibold text-slate-300">v2.5 Master</span>
            </div>
            <button
              type="button"
              onClick={onExit}
              className="flex items-center gap-1 text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
              title="Do‘konga qaytish"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Chiqish</span>
            </button>
          </div>
        </aside>

        {/* MAIN VIEWPORT — Full width on mobile, fills remaining on desktop */}
        <main
          ref={mainViewportRef}
          className="flex-1 min-w-0 w-full flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain bg-[#F5F6FA]"
        >
          {/* Module Inner Header (Shown when inside a sub-module, not on the dashboard) */}
          {!isDashboardView && (
            <div className="bg-white border-b border-slate-200/90 px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between shrink-0 shadow-2xs sticky top-0 z-20 gap-2">
              <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={handleEngineBack}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden xs:inline">Boshqaruv</span>
                </button>

                <div className="min-w-0 border-l border-slate-200 pl-2 sm:pl-3 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-black font-heading text-slate-900 truncate">
                      {currentModuleDef.title}
                    </h2>
                    {currentModuleDef.badge && (
                      <span className="hidden md:inline-block px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-black uppercase font-mono shrink-0">
                        {currentModuleDef.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-slate-500 truncate hidden sm:block">
                    {currentModuleDef.subtitle}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onExit}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Chiqish</span>
                </button>
              </div>
            </div>
          )}

          {/* Module Content Viewport */}
          <div className="flex-1 min-w-0 w-full p-2 sm:p-4 lg:p-6">
            <React.Suspense fallback={<div role="status" className="p-6 text-center text-sm text-stone-500 motion-safe:animate-pulse">Yuklanmoqda…</div>}>
              {renderModuleContent()}
            </React.Suspense>
          </div>
        </main>
      </div>

      {/* ======================================================== */}
      {/* 3. GLOBAL SEARCH MODAL (CMD + K)                         */}
      {/* ======================================================== */}
      {isSearchOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center p-4 pt-16 sm:pt-24 animate-in fade-in duration-100">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[75vh]">
            {/* Search Input Bar */}
            <div className="p-3.5 border-b border-slate-200 flex items-center gap-3">
              <Search className="w-5 h-5 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={globalSearchText}
                onChange={(e) => setGlobalSearchText(e.target.value)}
                placeholder="Tizim bo‘yicha tezkor qidiruv (Buyurtmalar, tovarlar, sozlamalar)..."
                className="w-full text-sm font-semibold text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setGlobalSearchText('');
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Results or Suggestions */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {globalSearchText.trim() === '' ? (
                <div className="py-6 text-center text-xs text-slate-500 space-y-2">
                  <p className="font-bold text-slate-700">Tezkor o‘tishlar:</p>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-md mx-auto">
                    {['orders', 'products', 'smart_receiving', 'cashback_pos', 'daily_cash', 'sahar_ai', 'customers', 'settings'].map((slug) => {
                      const mod = allModules.find((m) => m.id === slug);
                      if (!mod) return null;
                      return (
                        <button
                          key={slug}
                          type="button"
                          onClick={() => {
                            setActiveModule(slug);
                            setIsSearchOpen(false);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-red-50 hover:text-red-600 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
                        >
                          {mod.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  <p className="font-bold text-slate-700">Hech qanday modul yoki amal topilmadi</p>
                  <p className="text-[11px] text-slate-400 mt-1">Boshqa so‘z bilan urinib ko‘ring</p>
                </div>
              ) : (
                searchResults.map((m) => {
                  const Icon = m.icon;
                  return (
                    <div
                      key={m.id}
                      onClick={() => {
                        setActiveModule(m.slug || m.id);
                        setIsSearchOpen(false);
                        setGlobalSearchText('');
                      }}
                      className="p-2.5 rounded-xl hover:bg-slate-50 border border-transparent hover:border-slate-200 flex items-center justify-between gap-3 cursor-pointer group transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 group-hover:bg-red-50 text-slate-600 group-hover:text-red-600 flex items-center justify-center shrink-0">
                          <Icon className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 group-hover:text-red-600 truncate">
                            {m.title}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {m.subtitle}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-[11px] text-slate-400">
              <span>ESC bilan yopish</span>
              <span>{allModules.length} ta modul</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminEngineScreen;
