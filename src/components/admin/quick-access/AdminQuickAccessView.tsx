import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Crown,
  Package,
  ShoppingCart,
  Users,
  DollarSign,
  BarChart3,
  AlertTriangle,
  QrCode,
  Camera,
  Upload,
  Plus,
  Check,
  X,
  Edit2,
  Trash2,
  Search,
  Clock,
  Calendar,
  RefreshCw,
  ChevronRight,
  Shield,
  ShieldCheck,
  Eye,
  FileText,
  CheckCircle2,
  AlertCircle,
  Building2,
  Phone,
  Layers,
  ArrowRight,
  ExternalLink,
  SlidersHorizontal,
  ChevronDown,
  Download,
  History,
  Lock,
  Unlock,
  TrendingDown,
  TrendingUp,
  Coins,
  Bot,
  Sparkles,
  Truck,
  Tag,
  Filter,
  Settings,
  Bell,
  LogOut,
  Smartphone,
  BadgeCheck,
  UserCheck,
  CheckSquare,
  Home,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import {
  QuickAccessDashboardStats,
  DailySaleRecord,
  ProductBatch,
  InboundReceipt,
  InboundReceiptItem,
  Order,
  OrderStatus,
  toCanonicalStatus,
  toStandardUzbekStatus,
  Customer,
  AdminUser,
  Product,
} from '../../../types';
import { quickAccessService, QuickStockProduct, WaybillOcrResult } from '../../../services/quickAccessService';
import { db } from '../../../services/database';
import { optimizeImageForOcr } from '../../../utils/imageOptimizer';
import { orderService } from '../../../services/orderService';
import { saharAudioService } from '../../../services/saharAudioService';
import { authService } from '../../../services/authService';
import { DailySaleModal } from './DailySaleModal';
import { DailySaleAuditModal } from './DailySaleAuditModal';
import { DailySaleAnalyticsModal } from './DailySaleAnalyticsModal';
import { DailyReportModal } from '../daily-report/DailyReportModal';
import { ProfessionalInboundModal } from '../../inventory/ProfessionalInboundModal';
import { UniversalBarcodeScannerModal } from '../../common/UniversalBarcodeScannerModal';
import { AdminCashbackPosView } from '../AdminCashbackPosView';
import { BusinessAnalyticsDashboard } from '../BusinessAnalyticsDashboard';
import { AdminAiChat } from '../AdminAiChat';
import { AdminSecurityTab } from '../AdminSecurityTab';
import { AdminSystemSettingsTab } from '../AdminSystemSettingsTab';
import { getTashkentDateString, formatTashkentDateTime } from '../../../utils/tashkentDate';
import { SwipeToDelete } from '../../common/SwipeToDelete';

interface AdminQuickAccessViewProps {
  effectiveTgId: string;
  effectiveTgUsername: string;
  isSuperAdmin: boolean;
  adminSessionUser: AdminUser | null;
  onOpenAdminEngine: (tab?: string) => void;
  onSwitchToCustomerView?: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminQuickAccessView: React.FC<AdminQuickAccessViewProps> = ({
  effectiveTgId,
  effectiveTgUsername,
  isSuperAdmin,
  adminSessionUser,
  onOpenAdminEngine,
  onSwitchToCustomerView,
  showToast,
}) => {
  // Navigation active tab inside Quick Access
  const [activeTab, setActiveTab] = useState<
    'overview' | 'orders' | 'daily_sales' | 'cashback_pos' | 'inbound' | 'stock' | 'stats' | 'sahar_ai' | 'customers' | 'add_admin' | 'alerts'
  >('overview');

  // Live Data States
  const [stats, setStats] = useState<QuickAccessDashboardStats | null>(null);
  const [dailySales, setDailySales] = useState<DailySaleRecord[]>([]);
  const [stockProducts, setStockProducts] = useState<QuickStockProduct[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [batches, setBatches] = useState<ProductBatch[]>([]);
  const [adminsList, setAdminsList] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [isQuickScanOpen, setIsQuickScanOpen] = useState(false);

  // Modals
  const [showDailySaleModal, setShowDailySaleModal] = useState(false);
  const [editingSale, setEditingSale] = useState<DailySaleRecord | null>(null);
  const [showAuditModal, setShowAuditModal] = useState(false);

  // Strict RBAC Role Check: Cashier NEVER has access to Admin Engine
  const userRole = (adminSessionUser?.role || '').toLowerCase().trim();
  const isCashier = userRole === 'cashier' || userRole === 'kassir';
  const canAccessAdminEngine = (isSuperAdmin || userRole === 'super_admin' || userRole === 'admin') && !isCashier;

  const handleOpenAdminEngineSafe = (tab?: string) => {
    if (!canAccessAdminEngine) {
      showToast('Ruxsat etilmagan: Kassir roli Admin Engine ga kira olmaydi (403 Forbidden)', 'error');
      return;
    }
    onOpenAdminEngine(tab);
  };

  const [selectedAuditSale, setSelectedAuditSale] = useState<DailySaleRecord | null>(null);
  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [showInboundModal, setShowInboundModal] = useState(false);
  const [inboundMethod, setInboundMethod] = useState<
    'barcode' | 'manual' | 'ocr' | 'history' | 'reorder' | 'transfer' | 'purchase_orders'
  >('barcode');
  const [showAdminAddModal, setShowAdminAddModal] = useState(false);
  const [showDailyReportModal, setShowDailyReportModal] = useState(false);
  const [selectedProductForBatches, setSelectedProductForBatches] = useState<string | null>(null);

  // Daily Sales Branch & Staff (Dynamic from database)
  const [branches, setBranches] = useState<{ id: string; name: string }[]>(() => {
    return db.getBranches().map((b) => ({ id: b.id, name: b.name }));
  });
  const [employees, setEmployees] = useState<{ id: string; name: string; role: string; branch: string }[]>(() => {
    return db.getEmployees().map((e) => ({ id: e.id, name: e.name, role: e.role, branch: e.branch }));
  });

  // Daily Sales Filters & Search
  const [saleFilterBranch, setSaleFilterBranch] = useState<string>('ALL');
  const [saleFilterShift, setSaleFilterShift] = useState<string>('ALL');
  const [saleFilterStatus, setSaleFilterStatus] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [saleSearchDate, setSaleSearchDate] = useState<string>('');

  // Daily Sale Form State (Legacy fallback support)
  const [saleDate, setSaleDate] = useState(() => getTashkentDateString());
  const [saleCash, setSaleCash] = useState<number | ''>('');
  const [saleCard, setSaleCard] = useState<number | ''>('');
  const [saleElectronic, setSaleElectronic] = useState<number | ''>('');
  const [saleOther, setSaleOther] = useState<number | ''>('');
  const [saleBranch, setSaleBranch] = useState('Bosh do‘kon');
  const [saleNote, setSaleNote] = useState('');
  const [saleDuplicateWarning, setSaleDuplicateWarning] = useState<string | null>(null);
  const [saleSaving, setSaleSaving] = useState(false);

  // Inbound Form States
  // A. Barcode
  const [scannedBarcode, setScannedBarcode] = useState('');
  const [matchedBarcodeProduct, setMatchedBarcodeProduct] = useState<Product | null>(null);
  const [barcodeQty, setBarcodeQty] = useState<number | ''>(20);
  const [barcodeCost, setBarcodeCost] = useState<number | ''>('');
  const [barcodePrice, setBarcodePrice] = useState<number | ''>('');
  const [barcodeArrivalDate, setBarcodeArrivalDate] = useState(() => getTashkentDateString());
  const [barcodeExpiryDate, setBarcodeExpiryDate] = useState(new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10));
  const [barcodeBranch, setBarcodeBranch] = useState('Bosh do‘kon');
  const [barcodeSupplier, setBarcodeSupplier] = useState('');
  const [barcodeSaving, setBarcodeSaving] = useState(false);

  // B. Manual
  const [manualProdName, setManualProdName] = useState('');
  const [manualCategory, setManualCategory] = useState('Snack va Tez Tayyor');
  const [manualBarcode, setManualBarcode] = useState('');
  const [manualQty, setManualQty] = useState<number | ''>(20);
  const [manualCost, setManualCost] = useState<number | ''>(8000);
  const [manualPrice, setManualPrice] = useState<number | ''>(10000);
  const [manualArrivalDate, setManualArrivalDate] = useState(() => getTashkentDateString());
  const [manualExpiryDate, setManualExpiryDate] = useState(new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10));
  const [manualBranch, setManualBranch] = useState('Bosh do‘kon');
  const [manualSupplier, setManualSupplier] = useState('');
  const [manualIsNew, setManualIsNew] = useState(false);
  const [manualSelectedExistingId, setManualSelectedExistingId] = useState('');

  // C. Nakladnoy OCR
  const [ocrAnalyzing, setOcrAnalyzing] = useState(false);
  const [ocrResult, setOcrResult] = useState<WaybillOcrResult | null>(null);
  const [showOcrVerifyModal, setShowOcrVerifyModal] = useState(false);
  const [ocrFilePreview, setOcrFilePreview] = useState<string | null>(null);
  const [ocrSaving, setOcrSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Add Admin Form
  const [newAdminTgId, setNewAdminTgId] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminPhone, setNewAdminPhone] = useState('+998 ');
  const [newAdminRole, setNewAdminRole] = useState<'manager' | 'operator' | 'omborchi' | 'kassir'>('operator');
  const [newAdminBranch, setNewAdminBranch] = useState('Bosh do‘kon');
  const [newAdminPermissions, setNewAdminPermissions] = useState<string[]>([
    'orders.view',
    'orders.status',
    'catalog.view',
  ]);
  const [adminSaving, setAdminSaving] = useState(false);

  // Filters & Search
  const [stockSearchQuery, setStockSearchQuery] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'danger' | 'warning' | 'ok'>('all');
  const [stockCategoryFilter, setStockCategoryFilter] = useState<string>('all');
  const [categoriesList, setCategoriesList] = useState<{ id: string; name: string }[]>(() => {
    const cats = db.getCategories();
    return cats.map((c) => ({
      id: c.id,
      name: c.name_uz || (c as any).nameUz || (c as any).name || c.id,
    }));
  });
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockLastSyncTime, setStockLastSyncTime] = useState<Date>(new Date());
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [lastOrderSyncTime, setLastOrderSyncTime] = useState<Date>(new Date());

  // Command Center Header Navigation & Business Date
  const [headerNavTab, setHeaderNavTab] = useState<'dashboard' | 'profile' | 'security' | 'settings'>('dashboard');
  const [selectedBusinessDate, setSelectedBusinessDate] = useState<string>(() => getTashkentDateString());
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);

  // Universal Search states (Products, Orders, Customers, Admins, Categories, POS Sales, Barcodes, SKUs)
  const [universalSearchQuery, setUniversalSearchQuery] = useState('');
  const [isSearchingUniversal, setIsSearchingUniversal] = useState(false);
  const [showUniversalSearchResults, setShowUniversalSearchResults] = useState(false);
  const [universalResults, setUniversalResults] = useState<{
    products: Product[];
    orders: Order[];
    customers: Customer[];
    admins: AdminUser[];
    categories: any[];
    sales: any[];
  }>({
    products: [],
    orders: [],
    customers: [],
    admins: [],
    categories: [],
    sales: [],
  });

  // SAHAR AI Quick Action Prompt & Tasks
  const [saharAiInitialPrompt, setSaharAiInitialPrompt] = useState<string>('');
  const [todayTasks, setTodayTasks] = useState([
    { id: 't1', title: 'Yangi buyurtmalarni tekshirish va tasdiqlash', done: false, targetTab: 'orders' },
    { id: 't2', title: 'Kam qolgan tovarlarga nakladnoy / kirim qilish', done: false, targetTab: 'stock' },
    { id: 't3', title: 'Kassa smenasini va naqd/terminal tushumini tekshirish', done: false, targetTab: 'cashback_pos' },
    { id: 't4', title: 'Muddati yaqinlashgan tovarlar partiyasini ko‘rib chiqish', done: false, targetTab: 'alerts' },
    { id: 't5', title: 'Mijozlar bilan aloqa va keshbek operatsiyalari', done: false, targetTab: 'customers' },
  ]);

  const toggleTask = (id: string) => {
    setTodayTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const handleOpenSaharAiWithPrompt = (prompt: string) => {
    setSaharAiInitialPrompt(prompt);
    setActiveTab('sahar_ai');
  };

  // Client device detection
  const detectedDevice = useMemo(() => {
    if (typeof window === 'undefined') return 'iPhone';
    const tgPlatform = (window as any).Telegram?.WebApp?.platform;
    if (tgPlatform === 'ios') return 'iPhone';
    if (tgPlatform === 'android') return 'Android';
    if (tgPlatform === 'macos') return 'Mac';
    if (tgPlatform === 'tdesktop' || tgPlatform === 'web') return 'Desktop';
    const ua = navigator.userAgent;
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac/i.test(ua)) return 'Mac';
    if (/Windows/i.test(ua)) return 'Windows PC';
    return 'iPhone';
  }, []);

  // Reload stats whenever selectedBusinessDate changes
  useEffect(() => {
    quickAccessService.getStats(selectedBusinessDate).then((newStats) => {
      if (newStats) setStats(newStats);
    });
  }, [selectedBusinessDate]);

  // Debounced Universal Search Engine
  useEffect(() => {
    const q = universalSearchQuery.trim();
    if (!q) {
      setUniversalResults({
        products: [],
        orders: [],
        customers: [],
        admins: [],
        categories: [],
        sales: [],
      });
      setIsSearchingUniversal(false);
      return;
    }

    setIsSearchingUniversal(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/universal-search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.results) {
            setUniversalResults(data.results);
            setIsSearchingUniversal(false);
            return;
          }
        }
      } catch {}

      // Fast, resilient local fallback query from Central DB
      const qLower = q.toLowerCase();
      const matchedProducts = db.getProducts().filter((p) => {
        const nameUz = (p.name_uz || p.nameUz || '').toLowerCase();
        const nameRu = (p.name_ru || p.nameRu || '').toLowerCase();
        const sku = (p.sku || '').toLowerCase();
        const barcode = (p.barcode || '').toLowerCase();
        return nameUz.includes(qLower) || nameRu.includes(qLower) || sku.includes(qLower) || barcode.includes(qLower);
      }).slice(0, 8);

      const matchedOrders = db.getOrders().filter((o) => {
        const orderNum = (o.order_number || (o as any).orderNumber || '').toLowerCase();
        const id = (o.id || '').toLowerCase();
        const custName = (o.customer_name || (o as any).customerName || '').toLowerCase();
        const custPhone = (o.customer_phone || (o as any).customerPhone || '').toLowerCase();
        const tgId = (o.telegram_user_id || (o as any).telegramUserId || '').toLowerCase();
        return orderNum.includes(qLower) || id.includes(qLower) || custName.includes(qLower) || custPhone.includes(qLower) || tgId.includes(qLower);
      }).slice(0, 8);

      const matchedCustomers = db.getCustomers().filter((c) => {
        const name = (c.name || '').toLowerCase();
        const phone = (c.phone || '').toLowerCase();
        const tgId = (c.telegram_user_id || c.telegramId || '').toLowerCase();
        const tgUser = (c.telegramUsername || c.username || '').toLowerCase();
        return name.includes(qLower) || phone.includes(qLower) || tgId.includes(qLower) || tgUser.includes(qLower);
      }).slice(0, 8);

      const matchedAdmins = db.getAdmins().filter((a) => {
        const name = (a.name || '').toLowerCase();
        const user = (a.username || '').toLowerCase();
        const phone = (a.phone || '').toLowerCase();
        const tid = (a.telegram_id || '').toLowerCase();
        const role = (a.role || '').toLowerCase();
        return name.includes(qLower) || user.includes(qLower) || phone.includes(qLower) || tid.includes(qLower) || role.includes(qLower);
      }).slice(0, 5);

      const matchedCategories = db.getCategories().filter((c) => {
        const nameUz = (c.name_uz || c.nameUz || '').toLowerCase();
        const nameRu = (c.name_ru || c.nameRu || '').toLowerCase();
        const slug = (c.slug || '').toLowerCase();
        return nameUz.includes(qLower) || nameRu.includes(qLower) || slug.includes(qLower);
      }).slice(0, 5);

      const matchedSales = (db.exportState().offline_sales || []).filter((s) => {
        const rec = (s.receiptNumber || '').toLowerCase();
        const cName = (s.cashierName || '').toLowerCase();
        const cust = (s.customerName || '').toLowerCase();
        const bDate = (s.business_date || '').toLowerCase();
        return rec.includes(qLower) || cName.includes(qLower) || cust.includes(qLower) || bDate.includes(qLower);
      }).slice(0, 8);

      setUniversalResults({
        products: matchedProducts,
        orders: matchedOrders,
        customers: matchedCustomers,
        admins: matchedAdmins,
        categories: matchedCategories,
        sales: matchedSales,
      });
      setIsSearchingUniversal(false);
    }, 280);

    return () => clearTimeout(timer);
  }, [universalSearchQuery]);

  // Dedicated Live Orders Fetcher from Server API (Single Source of Truth)
  const fetchOrders = useCallback(async (silent = false) => {
    if (!silent) setOrdersLoading(true);
    try {
      const res = await quickAccessService.getOrders({
        status: orderStatusFilter !== 'all' ? orderStatusFilter : undefined,
      });
      if (res.success && Array.isArray(res.orders)) {
        setOrders(res.orders);
        setOrdersError(null);
        setLastOrderSyncTime(new Date());
      } else if (res.error) {
        setOrdersError(res.error);
      }
    } catch (e: any) {
      setOrdersError(e?.message || 'Tarmoq xatosi');
    } finally {
      if (!silent) setOrdersLoading(false);
    }
  }, [orderStatusFilter]);

  // Dedicated Live Stock Fetcher with resilient database fallback
  const fetchStockProducts = useCallback(async (silent = false) => {
    if (!silent) setStockLoading(true);
    setStockError(null);
    try {
      const items = await quickAccessService.getProductsStock();
      if (Array.isArray(items) && items.length > 0) {
        setStockProducts(items);
        setStockLastSyncTime(new Date());
      } else {
        // Fallback to local db active products
        const localProducts = db.getProducts().filter((p) => p.is_active !== false && p.status !== 'archived');
        const localBatches = db.getProductBatches();
        const localCategories = db.getCategories();
        const catMap = new Map(localCategories.map((c) => [c.id, c.name_uz || (c as any).nameUz || (c as any).name || c.id]));
        const mapped: QuickStockProduct[] = localProducts.map((p) => {
          const qty = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
          const prodBatches = localBatches.filter((b) => b.productId === p.id);
          let stockStatus: 'danger' | 'warning' | 'ok' = 'ok';
          if (qty <= 3) stockStatus = 'danger';
          else if (qty <= 10) stockStatus = 'warning';
          return {
            id: p.id,
            name: p.name_uz || (p as any).nameUz || (p as any).name || 'Nomsiz tovar',
            barcode: p.barcode || 'Mavjud emas',
            sku: (p as any).sku || p.barcode || p.id,
            stockQuantity: qty,
            current_stock: qty,
            available_stock: qty,
            reserved_stock: 0,
            unit: p.unit || 'dona',
            costPrice: p.cost_price || (p as any).costPrice || 0,
            price: p.price || 0,
            category: (p.category_id && catMap.get(p.category_id)) || (p as any).category || 'Umumiy',
            categoryId: p.category_id || '',
            stockStatus,
            batchesCount: prodBatches.length,
            soonestExpiryDate: prodBatches[0]?.expiryDate || null,
            image: p.image || db.getDefaultProductImageForCategory(p.category_id),
          };
        });
        setStockProducts(mapped);
        setStockLastSyncTime(new Date());
      }

      // Refresh categories list
      const cats = db.getCategories();
      if (cats && cats.length > 0) {
        setCategoriesList(
          cats.map((c) => ({
            id: c.id,
            name: c.name_uz || (c as any).nameUz || (c as any).name || c.id,
          }))
        );
      }
    } catch (err: any) {
      // Graceful fallback to local db on error
      const localProducts = db.getProducts().filter((p) => p.is_active !== false && p.status !== 'archived');
      if (localProducts.length > 0) {
        const localBatches = db.getProductBatches();
        const localCategories = db.getCategories();
        const catMap = new Map(localCategories.map((c) => [c.id, c.name_uz || (c as any).nameUz || (c as any).name || c.id]));
        const mapped: QuickStockProduct[] = localProducts.map((p) => {
          const qty = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
          let stockStatus: 'danger' | 'warning' | 'ok' = 'ok';
          if (qty <= 3) stockStatus = 'danger';
          else if (qty <= 10) stockStatus = 'warning';
          return {
            id: p.id,
            name: p.name_uz || (p as any).nameUz || (p as any).name || 'Nomsiz tovar',
            barcode: p.barcode || 'Mavjud emas',
            sku: (p as any).sku || p.barcode || p.id,
            stockQuantity: qty,
            current_stock: qty,
            available_stock: qty,
            reserved_stock: 0,
            unit: p.unit || 'dona',
            costPrice: p.cost_price || (p as any).costPrice || 0,
            price: p.price || 0,
            category: (p.category_id && catMap.get(p.category_id)) || (p as any).category || 'Umumiy',
            categoryId: p.category_id || '',
            stockStatus,
            batchesCount: localBatches.filter((b) => b.productId === p.id).length,
            soonestExpiryDate: localBatches.find((b) => b.productId === p.id)?.expiryDate || null,
            image: p.image || db.getDefaultProductImageForCategory(p.category_id),
          };
        });
        setStockProducts(mapped);
        setStockLastSyncTime(new Date());
      } else {
        setStockError(err?.message || 'Qoldiq ma’lumotlarini yuklashda xatolik');
      }
    } finally {
      if (!silent) setStockLoading(false);
    }
  }, []);

  // Action to navigate to Qoldiq / Stock tab
  const handleOpenStockTab = () => {
    setActiveTab('stock');
    if (stockProducts.length === 0) {
      fetchStockProducts();
    }
    setTimeout(() => {
      const el = document.getElementById('sahar-stock-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  };

  // Load all initial data with resilient Promise.allSettled
  const loadData = async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        quickAccessService.getStats(),
        quickAccessService.getDailySales(),
        quickAccessService.getProductsStock(),
        quickAccessService.getBatches(),
        quickAccessService.getInboundReceipts(),
        quickAccessService.getBranchesAndStaff(),
        quickAccessService.getOrders({
          status: orderStatusFilter !== 'all' ? orderStatusFilter : undefined,
        }),
      ]);

      const [stRes, slRes, prRes, btcRes, rcRes, bStaffRes, ordRes] = results;

      if (stRes.status === 'fulfilled' && stRes.value) {
        setStats(stRes.value);
      }
      if (slRes.status === 'fulfilled' && Array.isArray(slRes.value)) {
        setDailySales(slRes.value);
      }
      if (rcRes.status === 'fulfilled' && Array.isArray(rcRes.value)) {
        db.syncInboundReceipts(rcRes.value);
      }
      if (prRes.status === 'fulfilled' && Array.isArray(prRes.value) && prRes.value.length > 0) {
        setStockProducts(prRes.value);
        setStockLastSyncTime(new Date());
      } else {
        // Fallback to db
        const localProducts = db.getProducts().filter((p) => p.is_active !== false && p.status !== 'archived');
        const localBatches = db.getProductBatches();
        const localCategories = db.getCategories();
        const catMap = new Map(localCategories.map((c) => [c.id, c.name_uz || (c as any).nameUz || (c as any).name || c.id]));
        const mapped: QuickStockProduct[] = localProducts.map((p) => {
          const qty = p.stock_quantity ?? (p as any).stockQuantity ?? 0;
          let stockStatus: 'danger' | 'warning' | 'ok' = 'ok';
          if (qty <= 3) stockStatus = 'danger';
          else if (qty <= 10) stockStatus = 'warning';
          return {
            id: p.id,
            name: p.name_uz || (p as any).nameUz || (p as any).name || 'Nomsiz tovar',
            barcode: p.barcode || 'Mavjud emas',
            sku: (p as any).sku || p.barcode || p.id,
            stockQuantity: qty,
            current_stock: qty,
            available_stock: qty,
            reserved_stock: 0,
            unit: p.unit || 'dona',
            costPrice: p.cost_price || (p as any).costPrice || 0,
            price: p.price || 0,
            category: (p.category_id && catMap.get(p.category_id)) || (p as any).category || 'Umumiy',
            categoryId: p.category_id || '',
            stockStatus,
            batchesCount: localBatches.filter((b) => b.productId === p.id).length,
            soonestExpiryDate: localBatches.find((b) => b.productId === p.id)?.expiryDate || null,
            image: p.image || db.getDefaultProductImageForCategory(p.category_id),
          };
        });
        setStockProducts(mapped);
        setStockLastSyncTime(new Date());
      }

      if (btcRes.status === 'fulfilled' && Array.isArray(btcRes.value)) {
        setBatches(btcRes.value);
      } else {
        setBatches(db.getProductBatches());
      }

      if (bStaffRes.status === 'fulfilled' && bStaffRes.value) {
        if (bStaffRes.value.branches?.length) setBranches(bStaffRes.value.branches);
        if (bStaffRes.value.employees?.length) setEmployees(bStaffRes.value.employees);
      }

      if (ordRes.status === 'fulfilled' && ordRes.value?.success && Array.isArray(ordRes.value.orders)) {
        setOrders(ordRes.value.orders);
        setLastOrderSyncTime(new Date());
      } else {
        setOrders(db.getOrders());
      }

      setCustomers(db.getCustomers());
      setAdminsList(db.getAdmins());
    } catch {
      setOrders(db.getOrders());
      const localProducts = db.getProducts().filter((p) => p.is_active !== false && p.status !== 'archived');
      if (localProducts.length > 0 && stockProducts.length === 0) {
        fetchStockProducts(true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      setCustomers(db.getCustomers());
      setAdminsList(db.getAdmins());
    });
    return () => unsub();
  }, []);

  // Real-time synchronization: WebSocket + Resilient SSE + Reliable Polling
  useEffect(() => {
    // 1. Initial orders sync
    fetchOrders(true);

    // 2. Connect to live WebSocket delivery hub
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/tracking`;
    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;

    const connectWs = () => {
      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: 'subscribe_admin' }));
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'NEW_ORDER_CREATED') {
              if (msg.order && msg.order.id) {
                setOrders((prev) => [msg.order, ...prev.filter((o) => o.id !== msg.order.id)]);
                db.upsertOrder(msg.order);
              } else {
                fetchOrders(true);
              }
              saharAudioService.playNewOrderSound({ orderId: msg.orderId });
              showToast(`🔔 Yangi online buyurtma #${msg.orderNumber || msg.orderId}`, 'info');
              setLastOrderSyncTime(new Date());
            } else if (msg.type === 'order_status_updated') {
              if (msg.order && msg.order.id) {
                setOrders((prev) => prev.map((o) => (o.id === msg.orderId ? msg.order : o)));
                db.upsertOrder(msg.order);
              } else {
                fetchOrders(true);
              }
              setLastOrderSyncTime(new Date());
            }
          } catch {}
        };
        ws.onclose = () => {
          reconnectTimer = setTimeout(connectWs, 4000);
        };
      } catch {}
    };

    connectWs();

    // 3. Resilient Server-Sent Events (SSE) order stream
    const unsubscribeSSE = saharAudioService.connectOrderStream({
      role: 'admin',
      onOrder: (orderEvt) => {
        showToast(`🔔 Yangi online buyurtma #${orderEvt.orderNumber}`, 'info');
        saharAudioService.playNewOrderSound({ orderId: orderEvt.orderId });
        fetchOrders(true);
      },
    });

    // 4. Reliable Polling: Auto-refresh orders every 5 seconds when in orders tab (or 15s in background)
    const pollInterval = setInterval(() => {
      fetchOrders(true);
    }, activeTab === 'orders' ? 5000 : 15000);

    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        try {
          ws.close();
        } catch {}
      }
      clearInterval(pollInterval);
      unsubscribeSSE();
    };
  }, [fetchOrders, activeTab]);

  // Total daily sale calculation helper
  const computedDailyTotal = useMemo(() => {
    const c = Number(saleCash) || 0;
    const k = Number(saleCard) || 0;
    const e = Number(saleElectronic) || 0;
    const o = Number(saleOther) || 0;
    return c + k + e + o;
  }, [saleCash, saleCard, saleElectronic, saleOther]);

  // Barcode search effect
  useEffect(() => {
    if (!scannedBarcode.trim()) {
      setMatchedBarcodeProduct(null);
      return;
    }
    const clean = scannedBarcode.trim();
    const all = db.getProducts();
    const found = all.find((p) => p.barcode && String(p.barcode).trim() === clean);
    if (found) {
      setMatchedBarcodeProduct(found);
      setBarcodeCost(found.cost_price || found.costPrice || '');
      setBarcodePrice(found.price || '');
    } else {
      setMatchedBarcodeProduct(null);
    }
  }, [scannedBarcode]);

  // Handle Save Daily Sale
  const handleSaveDailySale = async (force: boolean = false) => {
    if (!saleDate) {
      showToast('Sana kiritilishi shart', 'error');
      return;
    }
    if (computedDailyTotal <= 0) {
      showToast('Kamida biror to‘lov turiga summa kiriting', 'error');
      return;
    }

    setSaleSaving(true);
    try {
      if (editingSale) {
        const res = await quickAccessService.updateDailySale(editingSale.id, {
          date: saleDate,
          cashAmount: Number(saleCash) || 0,
          cardAmount: Number(saleCard) || 0,
          electronicAmount: Number(saleElectronic) || 0,
          otherAmount: Number(saleOther) || 0,
          branch: saleBranch,
          note: saleNote,
        });
        if (res.success) {
          showToast('Savdo muvaffaqiyatli yangilandi!', 'success');
          setShowDailySaleModal(false);
          setEditingSale(null);
          loadData();
        } else {
          showToast(res.error || 'Yangilashda xatolik', 'error');
        }
      } else {
        const res = await quickAccessService.addDailySale({
          date: saleDate,
          cashAmount: Number(saleCash) || 0,
          cardAmount: Number(saleCard) || 0,
          electronicAmount: Number(saleElectronic) || 0,
          otherAmount: Number(saleOther) || 0,
          branch: saleBranch,
          notes: saleNote,
          force,
        });

        if (res.success) {
          showToast('Kunlik savdo muvaffaqiyatli saqlandi!', 'success');
          setShowDailySaleModal(false);
          resetDailySaleForm();
          loadData();
        } else if (res.warning === 'duplicate_date') {
          setSaleDuplicateWarning(res.message || 'Ushbu kunga savdo allaqachon kiritilgan');
        } else {
          showToast(res.message || 'Xatolik yuz berdi', 'error');
        }
      }
    } finally {
      setSaleSaving(false);
    }
  };

  const resetDailySaleForm = () => {
    setSaleDate(getTashkentDateString());
    setSaleCash('');
    setSaleCard('');
    setSaleElectronic('');
    setSaleOther('');
    setSaleBranch('Bosh do‘kon');
    setSaleNote('');
    setSaleDuplicateWarning(null);
    setEditingSale(null);
  };

  const openEditDailySale = (sale: DailySaleRecord) => {
    setEditingSale(sale);
    setSaleDate(sale.date);
    setSaleCash(sale.cashAmount || '');
    setSaleCard(sale.cardAmount || '');
    setSaleElectronic(sale.electronicAmount || '');
    setSaleOther(sale.otherAmount || '');
    setSaleBranch(sale.branch || 'Bosh do‘kon');
    setSaleNote(sale.note || '');
    setSaleDuplicateWarning(null);
    setShowDailySaleModal(true);
  };

  const archiveDailySaleViaApi = async (sale: DailySaleRecord) => {
    if (sale.isClosed && !isSuperAdmin) {
      throw new Error('Yopilgan smenani faqat Super Admin arxivlay oladi');
    }
    const res = await fetch(`/api/admin/quick-access/daily-sales/${encodeURIComponent(sale.id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Kunlik savdo yozuvini arxivlashda xatolik');
    }
    setDailySales((prev) => prev.filter((item) => item.id !== sale.id));
    showToast('Savdo yozuvi arxivlandi', 'info');
    loadData();
  };

  const restoreDailySaleViaApi = async (saleId: string) => {
    const res = await fetch(`/api/admin/quick-access/daily-sales/${encodeURIComponent(saleId)}/restore`, {
      method: 'POST',
      credentials: 'include',
      headers: authService.getAdminAuthHeaders(),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Savdo yozuvini tiklashda xatolik');
    }
    showToast('Savdo yozuvi qayta tiklandi', 'success');
    loadData();
  };

  const handleDeleteDailySale = async (id: string) => {
    if (!window.confirm('Haqiqatan ham ushbu kunlik savdo yozuvini arxivlamoqchimisiz?')) return;
    const sale = dailySales.find((s) => s.id === id);
    if (sale) {
      try {
        await archiveDailySaleViaApi(sale);
      } catch (e: any) {
        showToast(e?.message || 'Savdo yozuvini arxivlashda xatolik', 'error');
      }
      return;
    }
    const ok = await quickAccessService.deleteDailySale(id);
    if (ok) {
      showToast('Savdo yozuvi arxivlandi', 'info');
      loadData();
    }
  };

  // Open Audit Modal
  const handleOpenAuditModal = (sale: DailySaleRecord) => {
    setSelectedAuditSale(sale);
    setShowAuditModal(true);
  };

  // Toggle Shift Lock/Unlock
  const handleToggleShiftStatus = async (sale: DailySaleRecord) => {
    if (sale.isClosed) {
      if (!isSuperAdmin) {
        showToast('⛔️ Faqat Super Admin yopilgan smenani qayta ocha oladi!', 'error');
        return;
      }
      const ok = await quickAccessService.reopenShift(sale.id);
      if (ok) {
        showToast('Smena muvaffaqiyatli qayta ochildi', 'success');
        loadData();
      } else {
        showToast('Smenani qayta ochishda xatolik yuz berdi', 'error');
      }
    } else {
      const exp = sale.expectedCash ?? (sale.cashAmount || 0);
      const ok = await quickAccessService.closeShift(sale.id, exp);
      if (ok) {
        showToast('Smena muvaffaqiyatli yopildi va hisoboti tasdiqlandi', 'success');
        loadData();
      } else {
        showToast('Smenani yopishda xatolik yuz berdi', 'error');
      }
    }
  };

  // Export CSV
  const handleExportDailySalesCsv = async () => {
    try {
      const res = await fetch('/api/admin/quick-access/daily-sales/export', {
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sahar_daily_sales_${getTashkentDateString()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      showToast('CSV eksport qilishda xatolik yuz berdi', 'error');
    }
  };

  // Filtered Daily Sales List
  const filteredDailySales = useMemo(() => {
    return dailySales.filter((s) => {
      if (saleFilterBranch !== 'ALL' && s.branch !== saleFilterBranch) return false;
      if (saleFilterShift !== 'ALL' && s.shift !== saleFilterShift) return false;
      if (saleFilterStatus === 'OPEN' && s.isClosed) return false;
      if (saleFilterStatus === 'CLOSED' && !s.isClosed) return false;
      if (saleSearchDate && !s.date.includes(saleSearchDate)) return false;
      return true;
    });
  }, [dailySales, saleFilterBranch, saleFilterShift, saleFilterStatus, saleSearchDate]);

  // Aggregate Today / Selected Daily Sales summary
  const dailySalesSummary = useMemo(() => {
    const today = getTashkentDateString();
    const targetSet = saleSearchDate
      ? dailySales.filter((s) => s.date === saleSearchDate)
      : dailySales.filter((s) => s.date === today);

    const gross = targetSet.reduce((sum, s) => sum + (s.grossTotalAmount || s.totalAmount || 0), 0);
    const net = targetSet.reduce((sum, s) => sum + (s.netTotalAmount || s.totalAmount || 0), 0);
    const cash = targetSet.reduce((sum, s) => sum + (s.cashAmount || 0), 0);
    const nonCash = targetSet.reduce(
      (sum, s) => sum + (s.cardAmount || 0) + (s.electronicAmount || 0) + (s.otherAmount || 0),
      0
    );
    const expenses = targetSet.reduce((sum, s) => sum + (s.cashExpensesTotal || 0), 0);
    const returns = targetSet.reduce((sum, s) => sum + (s.returnsTotal || 0), 0);
    const discrepancy = targetSet.reduce((sum, s) => sum + (s.cashDiscrepancy || 0), 0);

    return { gross, net, cash, nonCash, expenses, returns, discrepancy, count: targetSet.length };
  }, [dailySales, saleSearchDate]);

  // Handle Save Inbound: Barcode
  const handleSaveBarcodeInbound = async () => {
    if (!scannedBarcode) {
      showToast('Shtrix-kodni kiriting yoki skaner qiling', 'error');
      return;
    }
    const qty = Number(barcodeQty);
    if (!qty || qty <= 0) {
      showToast('Kelgan miqdorni to‘g‘ri kiriting', 'error');
      return;
    }

    const prodName = matchedBarcodeProduct
      ? matchedBarcodeProduct.name_uz || matchedBarcodeProduct.nameUz || 'Tovar'
      : `Mahsulot (${scannedBarcode})`;

    setBarcodeSaving(true);
    try {
      const res = await quickAccessService.recordInbound({
        type: 'barcode',
        arrivalDate: barcodeArrivalDate,
        branch: barcodeBranch,
        supplier: barcodeSupplier || 'Ombor ta’minoti',
        items: [
          {
            productId: matchedBarcodeProduct?.id,
            productName: prodName,
            barcode: scannedBarcode,
            quantity: qty,
            costPrice: Number(barcodeCost) || 0,
            salePrice: Number(barcodePrice) || matchedBarcodeProduct?.price || 0,
            expiryDate: barcodeExpiryDate,
            isNewProduct: !matchedBarcodeProduct,
          },
        ],
      });

      if (res.success) {
        showToast(
          `Tovar kirimi muvaffaqiyatli saqlandi! Yangi qoldiq: ${(matchedBarcodeProduct?.stock_quantity || 0) + qty} dona`,
          'success'
        );
        setShowInboundModal(false);
        setScannedBarcode('');
        loadData();
      } else {
        showToast(res.error || 'Saqlashda xatolik', 'error');
      }
    } finally {
      setBarcodeSaving(false);
    }
  };

  // Handle Save Inbound: Manual
  const handleSaveManualInbound = async () => {
    const qty = Number(manualQty);
    if (!qty || qty <= 0) {
      showToast('Kelgan miqdorni to‘g‘ri kiriting', 'error');
      return;
    }
    let targetName = manualProdName.trim();
    let targetProdId: string | undefined = undefined;

    if (!manualIsNew && manualSelectedExistingId) {
      const p = db.getProducts().find((x) => x.id === manualSelectedExistingId);
      if (p) {
        targetName = p.name_uz || p.nameUz || p.id;
        targetProdId = p.id;
      }
    }

    if (!targetName) {
      showToast('Tovar nomini kiriting yoki tanlang', 'error');
      return;
    }

    setBarcodeSaving(true);
    try {
      const res = await quickAccessService.recordInbound({
        type: 'manual',
        arrivalDate: manualArrivalDate,
        branch: manualBranch,
        supplier: manualSupplier || 'Qo‘lda kiritish',
        items: [
          {
            productId: targetProdId,
            productName: targetName,
            barcode: manualBarcode || undefined,
            quantity: qty,
            costPrice: Number(manualCost) || 0,
            salePrice: Number(manualPrice) || 0,
            expiryDate: manualExpiryDate,
            isNewProduct: manualIsNew,
          },
        ],
      });

      if (res.success) {
        showToast('Tovar kirimi saqlandi va ombor qoldig‘i oshirildi!', 'success');
        setShowInboundModal(false);
        setManualProdName('');
        loadData();
      } else {
        showToast(res.error || 'Saqlashda xatolik', 'error');
      }
    } finally {
      setBarcodeSaving(false);
    }
  };

  // Handle Waybill OCR Upload
  const handleWaybillFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOcrAnalyzing(true);
    try {
      // Fast client-side canvas compression reduces 20MB to ~300KB
      const optResult = await optimizeImageForOcr(file, 1800, 0.82);
      setOcrFilePreview(optResult.dataUrl);

      const parsed = await quickAccessService.processWaybillOcr({
        imageBase64: optResult.dataUrl,
        mimeType: optResult.mimeType,
        fileName: file.name,
      });

      setOcrResult(parsed);
      setShowOcrVerifyModal(true);
      const timeStr = parsed.processingTimeMs ? ` (${(parsed.processingTimeMs / 1000).toFixed(1)}s)` : '';
      showToast(`Nakladnoy AI tomonidan o‘qildi${timeStr}: ${parsed.items.length} ta tovar topildi!`, 'success');
    } catch (err: any) {
      showToast('Nakladnoy tahlilida xatolik: ' + err.message, 'error');
    } finally {
      setOcrAnalyzing(false);
      e.target.value = '';
    }
  };

  // Save Confirmed OCR Inbound
  const handleConfirmOcrInbound = async () => {
    if (!ocrResult || !ocrResult.items || ocrResult.items.length === 0) {
      showToast('Tasdiqlash uchun tovarlar mavjud emas', 'error');
      return;
    }

    setOcrSaving(true);
    try {
      const formattedItems: InboundReceiptItem[] = ocrResult.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        barcode: it.barcode,
        quantity: Number(it.quantity) || 1,
        costPrice: Number(it.costPrice) || 0,
        salePrice: Number(it.salePrice) || 0,
        expiryDate: it.expiryDate,
        isNewProduct: it.isNewProduct,
      }));

      const res = await quickAccessService.recordInbound({
        type: 'waybill_ocr',
        arrivalDate: ocrResult.invoiceDate || getTashkentDateString(),
        branch: 'Bosh do‘kon',
        supplier: ocrResult.supplier || 'Nakladnoy ta’minotchi',
        items: formattedItems,
        photoUrl: ocrFilePreview || undefined,
      });

      if (res.success) {
        showToast(
          `Nakladnoy muvaffaqiyatli qabul qilindi! ${formattedItems.length} ta tovar omborga kiritildi.`,
          'success'
        );
        setShowOcrVerifyModal(false);
        setShowInboundModal(false);
        setOcrResult(null);
        setOcrFilePreview(null);
        loadData();
      } else {
        showToast(res.error || 'Qabul qilishda xatolik', 'error');
      }
    } finally {
      setOcrSaving(false);
    }
  };

  // Handle Add Admin
  const handleCreateAdmin = async () => {
    if (!newAdminName.trim()) {
      showToast('Admin ismini kiriting', 'error');
      return;
    }
    setAdminSaving(true);
    try {
      const res = await quickAccessService.addAdmin({
        telegram_id: newAdminTgId.trim() || undefined,
        name: newAdminName.trim(),
        phone: newAdminPhone.trim() || undefined,
        role: newAdminRole,
        branch: newAdminBranch,
        permissions: newAdminPermissions,
      });

      if (res.success) {
        showToast(`Yangi admin (${newAdminName}) qo‘shildi!`, 'success');
        setShowAdminAddModal(false);
        setNewAdminName('');
        setNewAdminTgId('');
        loadData();
      } else {
        showToast(res.error || 'Admin qo‘shishda xatolik', 'error');
      }
    } finally {
      setAdminSaving(false);
    }
  };

  // Filtered Stock Items with comprehensive search, category and status filtering
  const filteredStock = useMemo(() => {
    const q = (stockSearchQuery || '').toLowerCase().trim();
    return stockProducts.filter((p) => {
      const pName = (p.name || '').toLowerCase();
      const pBarcode = String(p.barcode || '').toLowerCase();
      const pSku = String(p.sku || '').toLowerCase();
      const matchQ =
        !q ||
        pName.includes(q) ||
        pBarcode.includes(q) ||
        pSku.includes(q);

      const matchStatus =
        stockStatusFilter === 'all' ||
        (stockStatusFilter === 'danger' && p.stockStatus === 'danger') ||
        (stockStatusFilter === 'warning' && p.stockStatus === 'warning') ||
        (stockStatusFilter === 'ok' && p.stockStatus === 'ok');

      const matchCat =
        stockCategoryFilter === 'all' ||
        p.categoryId === stockCategoryFilter ||
        p.category === stockCategoryFilter;

      return matchQ && matchStatus && matchCat;
    });
  }, [stockProducts, stockSearchQuery, stockStatusFilter, stockCategoryFilter]);

  // Real-time stock counts for status indicator badges
  const stockCounts = useMemo(() => {
    const danger = stockProducts.filter((p) => p.stockStatus === 'danger').length;
    const warning = stockProducts.filter((p) => p.stockStatus === 'warning').length;
    const ok = stockProducts.filter((p) => p.stockStatus === 'ok').length;
    return {
      all: stockProducts.length,
      danger,
      warning,
      ok,
    };
  }, [stockProducts]);

  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const handleQuickStatusChange = async (
    ord: Order,
    targetStatus: OrderStatus,
    expectedCurrentStatus?: string
  ) => {
    if (updatingOrderId) return;
    setUpdatingOrderId(ord.id);
    try {
      const res = await orderService.updateStatusOnline(ord.id, targetStatus, {
        expectedCurrentStatus: expectedCurrentStatus || ord.status,
        adminUser: adminSessionUser
          ? {
              id: adminSessionUser.id,
              name: adminSessionUser.name,
              role: adminSessionUser.role,
            }
          : undefined,
      });

      if (res.success && res.order) {
        const updated = res.order;
        setOrders((prev) => prev.map((o) => (o.id === ord.id ? updated : o)));
        const orderDisplayNum = updated.order_number || (updated as any).orderNumber || updated.id;
        showToast(`Buyurtma #${orderDisplayNum} -> ${updated.status}!`, 'success');
      } else {
        showToast(res.error || 'Holatni yangilab bo‘lmadi', 'error');
        fetchOrders(true);
      }
    } catch (e: any) {
      showToast(e?.message || 'Tarmoq xatosi', 'error');
      fetchOrders(true);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Filtered Orders (Always sorted by newest first: ORDER BY created_at DESC)
  const filteredOrders = useMemo(() => {
    let list = [...orders].sort((a, b) => {
      const timeA = new Date(a.created_at || (a as any).createdAt || 0).getTime();
      const timeB = new Date(b.created_at || (b as any).createdAt || 0).getTime();
      return timeB - timeA;
    });
    if (orderStatusFilter === 'all') return list;
    const filterCanon = toCanonicalStatus(orderStatusFilter);
    return list.filter((o) => toCanonicalStatus(o.status) === filterCanon);
  }, [orders, orderStatusFilter]);

  // Filtered Customers
  const filteredCustomers = useMemo(() => {
    if (!customerSearchQuery.trim()) return customers;
    const q = customerSearchQuery.toLowerCase();
    return customers.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.telegramUsername || '').toLowerCase().includes(q)
    );
  }, [customers, customerSearchQuery]);

  const handleLogout = async () => {
    try {
      await authService.logoutAdmin();
    } catch {}
    if (onSwitchToCustomerView) {
      onSwitchToCustomerView();
    }
    showToast('Admin tizimidan muvaffaqiyatli chiqildi', 'info');
  };

  const handleUniversalSelect = (type: 'product' | 'order' | 'customer' | 'admin' | 'sale' | 'category', item: any) => {
    setShowUniversalSearchResults(false);
    setUniversalSearchQuery('');
    if (type === 'product') {
      setActiveTab('stock');
      setStockSearchQuery(item.name_uz || item.nameUz || item.name || '');
    } else if (type === 'order') {
      setActiveTab('orders');
      setOrderStatusFilter('all');
    } else if (type === 'customer') {
      setActiveTab('customers');
      setCustomerSearchQuery(item.phone || item.name || '');
    } else if (type === 'admin') {
      setActiveTab('add_admin');
    } else if (type === 'sale') {
      setActiveTab('daily_sales');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-stone-100/80 min-h-screen pb-28 text-stone-900 font-sans">
      {/* ======================================================== */}
      {/* 1. PROFESSIONAL ADMIN COMMAND CENTER HEADER              */}
      {/* ======================================================== */}
      <header className="bg-[#0A0F1D] text-white shadow-xl sticky top-0 z-40 border-b border-slate-800">
        <div className="max-w-3xl mx-auto px-4 pt-3 pb-2.5 space-y-3">
          {/* Top row: Brand & Status & Header Actions */}
          <div className="flex items-center justify-between gap-3">
            {/* Brand Lockup */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-linear-to-br from-amber-400 via-amber-500 to-amber-600 flex items-center justify-center text-slate-950 font-black shadow-md shadow-amber-500/20 shrink-0">
                <Crown className="w-5 h-5 fill-slate-950 text-slate-950" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-heading font-black text-sm tracking-tight text-white flex items-center gap-1">
                    SAHAR.UZ
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                  </span>
                  {/* Verified Badge */}
                  <span className="inline-flex items-center gap-0.5 bg-blue-500/20 text-blue-300 border border-blue-400/40 text-[9px] font-black px-1.5 py-0.5 rounded-md">
                    <BadgeCheck className="w-3 h-3 text-blue-400 fill-blue-500/20" />
                    <span>VERIFIED</span>
                  </span>
                  {/* SUPER ADMIN Badge */}
                  <span className="bg-amber-400/20 text-amber-300 border border-amber-400/50 text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase tracking-wider">
                    SUPER ADMIN
                  </span>
                  {/* Telegram ID (dynamic from env variable or session) */}
                  <span className="bg-slate-800 text-slate-300 border border-slate-700 font-mono text-[9px] px-1.5 py-0.5 rounded-md">
                    ID: {effectiveTgId || adminSessionUser?.telegram_id || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Header Actions: Notifications, Settings, Logout */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Notifications */}
              <button
                type="button"
                onClick={() => {
                  setHeaderNavTab('dashboard');
                  setActiveTab('alerts');
                }}
                title="Xabarnomalar va ogohlantirishlar"
                className="relative p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer border border-slate-700/80 active:scale-95"
              >
                <Bell className="w-4 h-4" />
                {((stats?.lowStockCount || 0) > 0 || (stats?.newOrdersCount || 0) > 0) && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white rounded-full text-[9px] font-black flex items-center justify-center border-2 border-[#0A0F1D]">
                    {(stats?.lowStockCount || 0) + (stats?.newOrdersCount || 0)}
                  </span>
                )}
              </button>

              {/* Admin Engine Entry Point (Settings Icon) */}
              <button
                type="button"
                onClick={() => handleOpenAdminEngineSafe('dashboard')}
                title="SAHAR.UZ Admin Engine"
                className="p-2 rounded-xl transition-all cursor-pointer border active:scale-95 bg-linear-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white border-red-500 shadow-sm flex items-center gap-1.5"
                aria-label="Admin Engine"
              >
                <Settings className="w-4 h-4 animate-spin-slow" />
                <span className="hidden sm:inline text-[11px] font-black uppercase tracking-wider">Engine</span>
              </button>

              {/* Logout */}
              <button
                type="button"
                onClick={handleLogout}
                title="Chiqish (Logout)"
                className="p-2 rounded-xl bg-slate-800/80 hover:bg-rose-950/80 hover:text-rose-400 text-slate-300 transition-all cursor-pointer border border-slate-700/80 active:scale-95"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Middle row: Admin identity, Status, Last login, Device */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-white text-xs sm:text-sm tracking-tight">
                {adminSessionUser?.name || 'Super Admin'}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Onlayn</span>
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] text-slate-400 font-medium">
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-500" />
                <span>Oxirgi kirish: Bugun 09:39</span>
              </span>
              <span className="flex items-center gap-1">
                <Smartphone className="w-3 h-3 text-slate-500" />
                <span>{detectedDevice}</span>
              </span>
            </div>
          </div>

          {/* Bottom row: Header Navigation Tabs [Boshqaruv paneli], [Profil], [Xavfsizlik], [Sozlamalar] */}
          <nav className="flex items-center gap-1.5 pt-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setHeaderNavTab('dashboard')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                headerNavTab === 'dashboard'
                  ? 'bg-red-600 text-white shadow-sm shadow-red-600/30'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              Boshqaruv paneli
            </button>

            <button
              type="button"
              onClick={() => setHeaderNavTab('profile')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                headerNavTab === 'profile'
                  ? 'bg-red-600 text-white shadow-sm shadow-red-600/30'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              Profil
            </button>

            <button
              type="button"
              onClick={() => setHeaderNavTab('security')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                headerNavTab === 'security'
                  ? 'bg-red-600 text-white shadow-sm shadow-red-600/30'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              Xavfsizlik
            </button>

            <button
              type="button"
              onClick={() => setHeaderNavTab('settings')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                headerNavTab === 'settings'
                  ? 'bg-red-600 text-white shadow-sm shadow-red-600/30'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              Sozlamalar
            </button>
          </nav>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 px-3 sm:px-4 pt-3.5 pb-6 space-y-4 max-w-3xl mx-auto w-full">
        {/* ======================================================== */}
        {/* SUB-VIEW 1: PROFIL TAB                                   */}
        {/* ======================================================== */}
        {headerNavTab === 'profile' && (
          <div className="bg-white rounded-3xl p-5 border border-stone-200 shadow-sm space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400 text-amber-900 flex items-center justify-center font-black text-xl">
                  👑
                </div>
                <div>
                  <h3 className="font-heading font-black text-base text-stone-900">
                    {adminSessionUser?.name || 'Super Admin'}
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-md text-[10px] font-black uppercase">
                      Super Admin
                    </span>
                    <span className="text-xs text-stone-400 font-medium">Boshqaruvchi</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHeaderNavTab('dashboard')}
                className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition-all cursor-pointer"
              >
                Panelga qaytish
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-1">
                <span className="text-stone-400 text-[10px] font-bold uppercase tracking-wider">Telegram ID</span>
                <p className="font-mono font-bold text-stone-900 text-sm">
                  {effectiveTgId || adminSessionUser?.telegram_id || '—'}
                </p>
              </div>

              <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-1">
                <span className="text-stone-400 text-[10px] font-bold uppercase tracking-wider">Username</span>
                <p className="font-bold text-stone-900 text-sm">
                  {effectiveTgUsername || (adminSessionUser?.username ? `@${String(adminSessionUser.username).replace(/^@+/, '')}` : '—')}
                </p>
              </div>

              <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-1">
                <span className="text-stone-400 text-[10px] font-bold uppercase tracking-wider">Aloqa telefoni</span>
                <p className="font-mono font-bold text-stone-900 text-sm">
                  {adminSessionUser?.phone || '—'}
                </p>
              </div>

              <div className="p-3.5 bg-stone-50 rounded-2xl border border-stone-200 space-y-1">
                <span className="text-stone-400 text-[10px] font-bold uppercase tracking-wider">Filial & Manzil</span>
                <p className="font-bold text-stone-900 text-sm">
                  {adminSessionUser?.branch || 'Bosh do‘kon (Toshkent)'}
                </p>
              </div>
            </div>

            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 flex items-center gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                Sizda to‘liq Super Administrator ruxsatlari (Full RBAC Access) mavjud. Barcha moliyaviy hisobotlar va tizim xizmatlari ochiq.
              </span>
            </div>

            <div className="flex items-center gap-2 pt-2">
              {onSwitchToCustomerView && (
                <button
                  type="button"
                  onClick={onSwitchToCustomerView}
                  className="flex-1 py-2.5 px-4 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Mijoz ko‘rinishiga o‘tish</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="py-2.5 px-4 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-rose-200"
              >
                <LogOut className="w-4 h-4" />
                <span>Chiqish</span>
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* SUB-VIEW 2: XAVFSIZLIK TAB                               */}
        {/* ======================================================== */}
        {headerNavTab === 'security' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between px-1">
              <h3 className="font-heading font-black text-sm text-stone-900">
                Xavfsizlik va RBAC Huquqlari
              </h3>
              <button
                type="button"
                onClick={() => setHeaderNavTab('dashboard')}
                className="text-xs font-bold text-red-600 hover:text-red-700 cursor-pointer"
              >
                Boshqaruv paneliga qaytish
              </button>
            </div>
            <AdminSecurityTab />
          </div>
        )}

        {/* ======================================================== */}
        {/* SUB-VIEW 3: SOZLAMALAR TAB                               */}
        {/* ======================================================== */}
        {headerNavTab === 'settings' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between px-1">
              <h3 className="font-heading font-black text-sm text-stone-900">
                Tizim va Do‘kon Sozlamalari
              </h3>
              <button
                type="button"
                onClick={() => setHeaderNavTab('dashboard')}
                className="text-xs font-bold text-red-600 hover:text-red-700 cursor-pointer"
              >
                Boshqaruv paneliga qaytish
              </button>
            </div>
            <AdminSystemSettingsTab />
          </div>
        )}

        {/* ======================================================== */}
        {/* PRIMARY VIEW: BOSHQARUV PANEL                            */}
        {/* ======================================================== */}
        {headerNavTab === 'dashboard' && (
          <>
            {/* ======================================================== */}
            {/* 2. UNIVERSAL SEARCH ENGINE                               */}
            {/* ======================================================== */}
            <div className="relative z-30">
              <div className="relative flex items-center bg-white rounded-2xl border border-stone-200/90 shadow-2xs hover:border-stone-300 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-100 transition-all">
                <div className="pl-3.5 pr-2 text-red-500 shrink-0">
                  <Search className="w-4 h-4 stroke-[2.5]" />
                </div>
                <input
                  type="text"
                  value={universalSearchQuery}
                  onChange={(e) => {
                    setUniversalSearchQuery(e.target.value);
                    setShowUniversalSearchResults(true);
                  }}
                  onFocus={() => setShowUniversalSearchResults(true)}
                  placeholder="SAHAR.UZ bo‘yicha qidirish..."
                  className="w-full py-3 pr-10 text-xs sm:text-sm font-semibold bg-transparent focus:outline-hidden text-stone-900 placeholder:text-stone-400"
                />
                {universalSearchQuery ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUniversalSearchQuery('');
                      setShowUniversalSearchResults(false);
                    }}
                    className="absolute right-3 p-1 rounded-full text-stone-400 hover:text-stone-600 hover:bg-stone-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : isSearchingUniversal ? (
                  <div className="absolute right-3.5 text-stone-400">
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  </div>
                ) : null}
              </div>

              {/* Universal Search Results Dropdown Panel */}
              {showUniversalSearchResults && universalSearchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-3xl p-4 border border-stone-200 shadow-xl max-h-[75vh] overflow-y-auto z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between pb-2 border-b border-stone-100">
                    <span className="text-xs font-bold text-stone-500">
                      «<span className="text-stone-900 font-extrabold">{universalSearchQuery}</span>» bo‘yicha natijalar:
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowUniversalSearchResults(false)}
                      className="text-xs font-bold text-red-600 hover:text-red-700"
                    >
                      Yopish
                    </button>
                  </div>

                  {/* 1. Products */}
                  {universalResults.products.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-black uppercase text-stone-400 tracking-wider flex items-center justify-between">
                        <span>Mahsulotlar ({universalResults.products.length})</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {universalResults.products.map((p) => (
                          <div
                            key={p.id}
                            onClick={() => handleUniversalSelect('product', p)}
                            className="p-2.5 bg-stone-50 hover:bg-red-50/50 rounded-xl border border-stone-200/80 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="text-xs font-bold text-stone-900 truncate">{p.name_uz || p.nameUz}</p>
                              <div className="flex items-center gap-2 text-[10px] text-stone-500 mt-0.5 font-mono">
                                <span>{(p.price || 0).toLocaleString()} so‘m</span>
                                {p.barcode && <span>• Barcode: {p.barcode}</span>}
                              </div>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 bg-white border border-stone-200 rounded-md text-stone-700 shrink-0">
                              Qoldiq: {p.stock_quantity ?? (p as any).stockQuantity ?? 0}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 2. Orders */}
                  {universalResults.orders.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-stone-100">
                      <div className="text-[11px] font-black uppercase text-stone-400 tracking-wider">
                        Buyurtmalar ({universalResults.orders.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {universalResults.orders.map((o) => (
                          <div
                            key={o.id}
                            onClick={() => handleUniversalSelect('order', o)}
                            className="p-2.5 bg-blue-50/60 hover:bg-blue-100/60 rounded-xl border border-blue-200/70 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 pr-2">
                              <p className="text-xs font-bold text-blue-950">
                                Buyurtma #{o.order_number || (o as any).orderNumber || o.id.slice(-5)}
                              </p>
                              <p className="text-[10px] text-blue-700 truncate mt-0.5">
                                {o.customer_name || (o as any).customerName || 'Mijoz'} • {o.customer_phone || (o as any).customerPhone}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="text-xs font-black text-blue-950">{(o.total || 0).toLocaleString()} so‘m</span>
                              <span className="block text-[9px] font-bold text-blue-600">{o.status}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 3. Customers */}
                  {universalResults.customers.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-stone-100">
                      <div className="text-[11px] font-black uppercase text-stone-400 tracking-wider">
                        Mijozlar ({universalResults.customers.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {universalResults.customers.map((c) => (
                          <div
                            key={c.id}
                            onClick={() => handleUniversalSelect('customer', c)}
                            className="p-2.5 bg-emerald-50/60 hover:bg-emerald-100/60 rounded-xl border border-emerald-200/70 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-emerald-950">{c.name || 'Mijoz'}</p>
                              <p className="text-[10px] text-emerald-700 font-mono mt-0.5">{c.phone}</p>
                            </div>
                            {c.telegramUsername && (
                              <span className="text-[10px] font-bold text-emerald-800 bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                                @{c.telegramUsername}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 4. Admins */}
                  {universalResults.admins.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-stone-100">
                      <div className="text-[11px] font-black uppercase text-stone-400 tracking-wider">
                        Adminlar ({universalResults.admins.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {universalResults.admins.map((a) => (
                          <div
                            key={a.id}
                            onClick={() => handleUniversalSelect('admin', a)}
                            className="p-2.5 bg-amber-50/60 hover:bg-amber-100/60 rounded-xl border border-amber-200/70 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-amber-950">{a.name}</p>
                              <p className="text-[10px] text-amber-700 mt-0.5">{a.role} • {a.phone}</p>
                            </div>
                            <span className="text-[10px] font-bold bg-white text-amber-800 px-2 py-0.5 rounded-md border border-amber-200">
                              {a.status || 'Faol'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 5. Offline Sales */}
                  {universalResults.sales.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-stone-100">
                      <div className="text-[11px] font-black uppercase text-stone-400 tracking-wider">
                        Kassa operatsiyalari ({universalResults.sales.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {universalResults.sales.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => handleUniversalSelect('sale', s)}
                            className="p-2.5 bg-purple-50/60 hover:bg-purple-100/60 rounded-xl border border-purple-200/70 flex items-center justify-between cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-purple-950">Chek #{s.receiptNumber || s.id.slice(-5)}</p>
                              <p className="text-[10px] text-purple-700 mt-0.5">Kassir: {s.cashierName || 'Kassir'}</p>
                            </div>
                            <div className="text-right">
                              <span className="text-xs font-black text-purple-950">
                                {(s.totalAmount || s.paidAmount || 0).toLocaleString()} so‘m
                              </span>
                              <span className="block text-[9px] font-mono text-purple-600">{s.business_date || s.date}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* No results */}
                  {universalResults.products.length === 0 &&
                    universalResults.orders.length === 0 &&
                    universalResults.customers.length === 0 &&
                    universalResults.admins.length === 0 &&
                    universalResults.sales.length === 0 && (
                      <div className="p-6 text-center text-stone-500 text-xs">
                        Ushbu so‘rov bo‘yicha hech qanday ma’lumot topilmadi.
                      </div>
                    )}
                </div>
              )}
            </div>

            {/* ======================================================== */}
            {/* 3. BUGUNGI BIZNES HOLATI (KPI DASHBOARD)                 */}
            {/* ======================================================== */}
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200 shadow-sm relative overflow-hidden space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-stone-800 font-heading">
                    BUGUNGI BIZNES HOLATI
                  </h2>
                </div>

                {/* Date Selector with Uzbekistan/Tashkent timezone */}
                <div className="flex items-center gap-2">
                  <div className="relative flex items-center bg-stone-100 hover:bg-stone-200/70 border border-stone-200 rounded-xl px-2.5 py-1 text-xs font-bold text-stone-700 transition-all">
                    <Calendar className="w-3.5 h-3.5 text-stone-500 mr-1.5 shrink-0" />
                    <input
                      type="date"
                      value={selectedBusinessDate}
                      onChange={(e) => setSelectedBusinessDate(e.target.value)}
                      className="bg-transparent text-xs font-mono font-bold text-stone-900 focus:outline-hidden cursor-pointer"
                    />
                    <span className="ml-1.5 text-[10px] text-stone-500 font-medium bg-stone-200/80 px-1.5 py-0.5 rounded-md">
                      (Toshkent)
                    </span>
                  </div>
                </div>
              </div>

              {/* 6 Full KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 text-left">
                {/* 1. Jami savdo */}
                <div className="bg-linear-to-br from-emerald-50 via-emerald-50/60 to-white p-3.5 rounded-2xl border border-emerald-200/80 shadow-2xs space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center font-bold">
                          <DollarSign className="w-4 h-4" />
                        </div>
                        <span>Jami savdo</span>
                      </div>
                      {stats?.salesChangePercent !== null && stats?.salesChangePercent !== undefined ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 ${
                            stats.salesChangePercent >= 0
                              ? 'text-emerald-700 bg-emerald-100/90'
                              : 'text-rose-700 bg-rose-100/90'
                          }`}
                        >
                          {stats.salesChangePercent >= 0 ? (
                            <ArrowUpRight className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3 text-rose-600" />
                          )}
                          <span>{stats.salesChangePercent >= 0 ? '+' : ''}{stats.salesChangePercent}%</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full">
                          Bugungi
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-xl font-black font-heading text-emerald-950 mt-1.5 truncate">
                      {(stats?.todaySalesTotal || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-emerald-100 flex items-center justify-between text-[10px] text-emerald-700">
                    <span>Offline: {(stats?.inStoreSalesTotal || 0).toLocaleString()}</span>
                    <span>Online: {(stats?.onlineSalesTotal || 0).toLocaleString()}</span>
                  </div>
                </div>

                {/* 2. Buyurtmalar */}
                <div className="bg-linear-to-br from-blue-50 via-blue-50/60 to-white p-3.5 rounded-2xl border border-blue-200/80 shadow-2xs space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-blue-800 flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-xl bg-blue-500/15 text-blue-600 flex items-center justify-center font-bold">
                          <Package className="w-4 h-4" />
                        </div>
                        <span>Buyurtmalar</span>
                      </div>
                      {stats?.ordersChangePercent !== null && stats?.ordersChangePercent !== undefined ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 ${
                            stats.ordersChangePercent >= 0
                              ? 'text-blue-700 bg-blue-100/90'
                              : 'text-rose-700 bg-rose-100/90'
                          }`}
                        >
                          {stats.ordersChangePercent >= 0 ? (
                            <ArrowUpRight className="w-3 h-3 text-blue-600" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3 text-rose-600" />
                          )}
                          <span>{stats.ordersChangePercent >= 0 ? '+' : ''}{stats.ordersChangePercent}%</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-full">
                          Bugungi
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-xl font-black font-heading text-blue-950 mt-1.5">
                      {stats?.todayOrdersCount || 0} <span className="text-xs font-normal">ta</span>
                    </div>
                  </div>
                  <div className="pt-1 flex items-center gap-1 flex-wrap text-[9px] font-bold">
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800" title="Pending">
                      Kutilmoqda: {stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800" title="Preparing">
                      Tayyorlanmoqda: {stats?.orderStatusCounts?.preparing ?? 0}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-800" title="Delivery">
                      Yetkazishda: {stats?.orderStatusCounts?.delivery ?? 0}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800" title="Completed">
                      Yetkazildi: {stats?.orderStatusCounts?.completed ?? 0}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800" title="Cancelled">
                      Bekor: {stats?.orderStatusCounts?.cancelled ?? 0}
                    </span>
                  </div>
                </div>

                {/* 3. Mijozlar */}
                <div className="bg-linear-to-br from-amber-50 via-amber-50/60 to-white p-3.5 rounded-2xl border border-amber-200/80 shadow-2xs space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center font-bold">
                          <Users className="w-4 h-4" />
                        </div>
                        <span>Mijozlar</span>
                      </div>
                      {stats?.customersChangePercent !== null && stats?.customersChangePercent !== undefined ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 ${
                            stats.customersChangePercent >= 0
                              ? 'text-amber-800 bg-amber-100/90'
                              : 'text-rose-700 bg-rose-100/90'
                          }`}
                        >
                          {stats.customersChangePercent >= 0 ? (
                            <ArrowUpRight className="w-3 h-3 text-amber-700" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3 text-rose-600" />
                          )}
                          <span>{stats.customersChangePercent >= 0 ? '+' : ''}{stats.customersChangePercent}%</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-amber-700 bg-amber-100/70 px-2 py-0.5 rounded-full">
                          Xaridorlar
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-xl font-black font-heading text-amber-950 mt-1.5">
                      {stats?.todayCustomersCount || 0} <span className="text-xs font-normal">nafar</span>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-amber-100 flex items-center justify-between text-[10px] text-amber-800">
                    <span>Xaridorlar: {stats?.todayCustomersCount || 0}</span>
                    <span className="font-semibold text-amber-900">Yangi: {stats?.todayNewCustomersCount || 0}</span>
                  </div>
                </div>

                {/* 4. Foyda */}
                <div className="bg-linear-to-br from-purple-50 via-purple-50/60 to-white p-3.5 rounded-2xl border border-purple-200/80 shadow-2xs space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-purple-800 flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-xl bg-purple-500/15 text-purple-600 flex items-center justify-center font-bold">
                          <TrendingUp className="w-4 h-4" />
                        </div>
                        <span>Foyda</span>
                      </div>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded-full">
                        Real hisob
                      </span>
                    </div>
                    <div className="text-sm sm:text-lg font-black font-heading text-purple-950 mt-1.5 truncate">
                      {stats?.todayProfitAmount !== null && stats?.todayProfitAmount !== undefined ? (
                        <>
                          {stats.todayProfitAmount.toLocaleString()} <span className="text-xs font-normal">so‘m</span>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-stone-500">Ma'lumot mavjud emas</span>
                      )}
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-purple-100 text-[10px] text-purple-700">
                    Sotuv minus tannarx
                  </div>
                </div>

                {/* 5. Sotilgan tovarlar */}
                <div className="bg-linear-to-br from-rose-50 via-rose-50/60 to-white p-3.5 rounded-2xl border border-rose-200/80 shadow-2xs space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center font-bold">
                          <ShoppingCart className="w-4 h-4" />
                        </div>
                        <span>Sotilgan tovarlar</span>
                      </div>
                      {stats?.soldItemsChangePercent !== null && stats?.soldItemsChangePercent !== undefined ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 ${
                            stats.soldItemsChangePercent >= 0
                              ? 'text-rose-800 bg-rose-100/90'
                              : 'text-rose-700 bg-rose-100/90'
                          }`}
                        >
                          {stats.soldItemsChangePercent >= 0 ? (
                            <ArrowUpRight className="w-3 h-3 text-rose-600" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3 text-rose-600" />
                          )}
                          <span>{stats.soldItemsChangePercent >= 0 ? '+' : ''}{stats.soldItemsChangePercent}%</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-rose-700 bg-rose-100/70 px-2 py-0.5 rounded-full">
                          Jami hajm
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-xl font-black font-heading text-rose-950 mt-1.5">
                      {(stats?.todaySoldItemsCount || 0).toLocaleString()} <span className="text-xs font-normal">dona/birlik</span>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-rose-100 text-[10px] text-rose-700">
                    Barcha toifalar bo‘yicha
                  </div>
                </div>

                {/* 6. O‘rtacha chek */}
                <div className="bg-linear-to-br from-indigo-50 via-indigo-50/60 to-white p-3.5 rounded-2xl border border-indigo-200/80 shadow-2xs space-y-1.5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                        <div className="w-7 h-7 rounded-xl bg-indigo-500/15 text-indigo-600 flex items-center justify-center font-bold">
                          <Coins className="w-4 h-4" />
                        </div>
                        <span>O‘rtacha chek</span>
                      </div>
                      {stats?.averageCheckChangePercent !== null && stats?.averageCheckChangePercent !== undefined ? (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-0.5 ${
                            stats.averageCheckChangePercent >= 0
                              ? 'text-indigo-800 bg-indigo-100/90'
                              : 'text-rose-700 bg-rose-100/90'
                          }`}
                        >
                          {stats.averageCheckChangePercent >= 0 ? (
                            <ArrowUpRight className="w-3 h-3 text-indigo-600" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3 text-rose-600" />
                          )}
                          <span>{stats.averageCheckChangePercent >= 0 ? '+' : ''}{stats.averageCheckChangePercent}%</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100/70 px-2 py-0.5 rounded-full">
                          Chek
                        </span>
                      )}
                    </div>
                    <div className="text-base sm:text-xl font-black font-heading text-indigo-950 mt-1.5 truncate">
                      {(stats?.averageCheck || 0).toLocaleString()} <span className="text-xs font-normal">so‘m</span>
                    </div>
                  </div>
                  <div className="pt-1.5 border-t border-indigo-100 text-[10px] text-indigo-700">
                    Faqat yetkazilgan cheklar
                  </div>
                </div>
              </div>
            </div>

        {/* ======================================================== */}
        {/* 16. MUHIM OGOHLANTIRISHLAR (TOP NOTICES)                 */}
        {/* ======================================================== */}
        {(stats?.lowStockCount || 0) > 0 || (stats?.expiringSoonCount || 0) > 0 || (stats?.newOrdersCount || 0) > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-black uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                <span>Muhim ogohlantirishlar</span>
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('alerts')}
                className="text-[11px] font-bold text-stone-500 hover:text-stone-700 cursor-pointer"
              >
                Barchasi
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {/* Kam qolgan tovarlar */}
              {(stats?.lowStockCount || 0) > 0 && (
                <div
                  onClick={() => {
                    setActiveTab('stock');
                    setStockStatusFilter('danger');
                  }}
                  className="bg-red-50 hover:bg-red-100/80 p-2.5 rounded-2xl border border-red-200/90 flex items-center justify-between cursor-pointer transition-all shadow-2xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold text-xs">
                      🔴
                    </div>
                    <div>
                      <div className="text-xs font-bold text-red-900">
                        {stats?.lowStockCount} ta tovar kam qoldi
                      </div>
                      <div className="text-[10px] text-red-600">Qoldiq 3 tadan kam</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-red-400" />
                </div>
              )}

              {/* Muddati yaqin tovarlar */}
              {(stats?.expiringSoonCount || 0) > 0 && (
                <div
                  onClick={() => setActiveTab('alerts')}
                  className="bg-amber-50 hover:bg-amber-100/80 p-2.5 rounded-2xl border border-amber-200/90 flex items-center justify-between cursor-pointer transition-all shadow-2xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold text-xs">
                      🟠
                    </div>
                    <div>
                      <div className="text-xs font-bold text-amber-900">
                        {stats?.expiringSoonCount} ta muddati yaqin
                      </div>
                      <div className="text-[10px] text-amber-700">30 kundan kam qoldi</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-amber-400" />
                </div>
              )}

              {/* Yangi Buyurtmalar */}
              {(stats?.newOrdersCount || 0) > 0 && (
                <div
                  onClick={() => {
                    setActiveTab('orders');
                    setOrderStatusFilter('Yangi');
                  }}
                  className="bg-blue-50 hover:bg-blue-100/80 p-2.5 rounded-2xl border border-blue-200/90 flex items-center justify-between cursor-pointer transition-all shadow-2xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                      🔵
                    </div>
                    <div>
                      <div className="text-xs font-bold text-blue-900">
                        {stats?.newOrdersCount} ta yangi buyurtma
                      </div>
                      <div className="text-[10px] text-blue-600">Kutilmoqda</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-blue-400" />
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* ======================================================== */}
        {/* 4. TEZKOR AMALLAR (QUICK ACCESS 8 CARDS GRID)           */}
        {/* ======================================================== */}
        <div className="bg-white rounded-3xl p-3.5 sm:p-4 border border-stone-200 shadow-sm space-y-2.5">
          <div className="text-[11px] font-black uppercase tracking-wider text-stone-500 px-1 flex items-center justify-between">
            <span>TEZKOR AMALLAR (QUICK ACCESS)</span>
            <span className="text-[10px] text-stone-400">8 ta tezkor amal</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {/* 1. 📦 Buyurtmalar */}
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer relative ${
                activeTab === 'orders'
                  ? 'bg-orange-500 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-orange-50/70 text-stone-700'
              }`}
            >
              {(stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0) > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 bg-red-500 text-white font-black text-[9px] rounded-full border-2 border-white shadow-xs">
                  {stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0}
                </span>
              )}
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'orders' ? 'bg-white/20 text-white' : 'bg-orange-100 text-orange-600'
                }`}
              >
                <Package className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Buyurtmalar</span>
              <span className="text-[9px] opacity-75 font-mono">
                {orders.length} ta
              </span>
            </button>

            {/* 2. ▣ Tovar kirimi */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('inbound');
                setShowInboundModal(true);
              }}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer ${
                activeTab === 'inbound'
                  ? 'bg-blue-600 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-blue-50/70 text-stone-700'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'inbound' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-600'
                }`}
              >
                <QrCode className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Tovar kirimi</span>
              <span className="text-[9px] opacity-75">3 xil usul</span>
            </button>

            {/* 3. 🛒 Qoldiq */}
            <button
              type="button"
              id="quick-access-qoldiq-card"
              onClick={handleOpenStockTab}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer relative ${
                activeTab === 'stock'
                  ? 'bg-red-600 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-red-50/70 text-stone-700'
              }`}
              title="Ombor qoldig‘i va tovarlarni boshqarish"
            >
              {(stats?.lowStockCount || 0) > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 bg-red-600 text-white font-black text-[9px] rounded-full border-2 border-white shadow-xs">
                  {stats?.lowStockCount}
                </span>
              )}
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'stock' ? 'bg-white/20 text-white' : 'bg-red-100 text-red-600'
                }`}
              >
                <ShoppingCart className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Qoldiq</span>
              <span className="text-[9px] opacity-75 font-mono">
                {stockProducts.length} tovar
              </span>
            </button>

            {/* 4. 📊 Statistika */}
            <button
              type="button"
              onClick={() => setActiveTab('stats')}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer ${
                activeTab === 'stats'
                  ? 'bg-indigo-600 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-indigo-50/70 text-stone-700'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'stats' ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-600'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Statistika</span>
              <span className="text-[9px] opacity-75">TOP mahsulot</span>
            </button>

            {/* 5. 👥 Mijozlar */}
            <button
              type="button"
              onClick={() => setActiveTab('customers')}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer ${
                activeTab === 'customers'
                  ? 'bg-teal-600 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-teal-50/70 text-stone-700'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'customers' ? 'bg-white/20 text-white' : 'bg-teal-100 text-teal-600'
                }`}
              >
                <Users className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Mijozlar</span>
              <span className="text-[9px] opacity-75 font-mono">
                {customers.length} nafar
              </span>
            </button>

            {/* 6. 🚚 Yetkazib berish */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('orders');
                setOrderStatusFilter('Yetkazib berilmoqda');
              }}
              className="p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer bg-stone-50 hover:bg-sky-50/70 text-stone-700"
            >
              <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 bg-sky-100 text-sky-600">
                <Truck className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Yetkazib berish</span>
              <span className="text-[9px] opacity-75 font-mono">
                {stats?.orderStatusCounts?.delivery ?? 0} ta yo‘lda
              </span>
            </button>

            {/* 7. ⚠️ Alertlar */}
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer relative ${
                activeTab === 'alerts'
                  ? 'bg-rose-600 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-rose-50/70 text-stone-700'
              }`}
            >
              {((stats?.lowStockCount || 0) + (stats?.expiringSoonCount || 0)) > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 bg-rose-600 text-white font-black text-[9px] rounded-full border-2 border-white shadow-xs">
                  {(stats?.lowStockCount || 0) + (stats?.expiringSoonCount || 0)}
                </span>
              )}
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'alerts' ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-600'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Alertlar</span>
              <span className="text-[9px] opacity-75">
                {(stats?.lowStockCount || 0) + (stats?.expiringSoonCount || 0)} ta
              </span>
            </button>

            {/* 8. 👑 Adminlar */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('add_admin');
                setShowAdminAddModal(true);
              }}
              className={`p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer ${
                activeTab === 'add_admin'
                  ? 'bg-amber-600 text-white shadow-md scale-105'
                  : 'bg-stone-50 hover:bg-amber-50/70 text-stone-700'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 ${
                  activeTab === 'add_admin' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-700'
                }`}
              >
                <Crown className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Adminlar</span>
              <span className="text-[9px] opacity-75 font-mono">
                {adminsList.length > 0 ? `${adminsList.length} ta` : 'Qo‘shish +'}
              </span>
            </button>

            {/* 9. 📊 Kunlik hisobot */}
            <button
              type="button"
              onClick={() => setShowDailyReportModal(true)}
              className="p-2.5 rounded-2xl transition-all flex flex-col items-center justify-center cursor-pointer bg-stone-50 hover:bg-emerald-50/70 text-stone-700"
              title="Kunlik hisobot, firmalar balansi va kassa tekshiruvi"
            >
              <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-1.5 bg-emerald-100 text-emerald-700">
                <FileText className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold leading-tight">Kunlik hisobot</span>
              <span className="text-[9px] opacity-75 font-mono">Firma & Kassa</span>
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* OVERVIEW SECTION: SAHAR AI, TASKS, RECENT & SECURITY    */}
        {/* ======================================================== */}
        {activeTab === 'overview' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            {/* 5. SAHAR AI UNIVERSAL BUSINESS ASSISTANT CARD */}
            <div className="bg-gradient-to-br from-[#1E1435] via-[#161226] to-[#0D1527] text-white rounded-3xl p-4 sm:p-5 border border-purple-500/30 shadow-lg relative overflow-hidden space-y-3.5">
              <div className="absolute top-0 right-0 w-64 h-64 bg-radial from-purple-500/15 via-indigo-500/5 to-transparent blur-2xl pointer-events-none" />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-10">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-purple-600 via-indigo-600 to-amber-500 flex items-center justify-center text-white shadow-md shadow-purple-600/30 shrink-0">
                    <Bot className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-heading font-black text-base text-white">SAHAR AI</h3>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/30">
                        Universal Business Assistant
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/80 mt-0.5">
                      Savdo, mahsulotlar, qoldiqlar, mijozlar va biznes jarayonlari bo‘yicha yordamchingiz.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSaharAiInitialPrompt('');
                    setActiveTab('sahar_ai');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-linear-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-bold transition-all shadow-md shrink-0 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <span>AI bilan suhbat</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Quick action prompt chips */}
              <div className="pt-2 border-t border-purple-500/20 relative z-10">
                <div className="text-[10px] font-bold text-purple-300 uppercase tracking-wider mb-2">
                  Tezkor so‘rovlar:
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenSaharAiWithPrompt('Bugungi savdoni tahlil qil va asosiy ko‘rsatkichlarni ayt')}
                    className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-semibold text-purple-100 transition-all flex items-center gap-2 cursor-pointer hover:border-purple-400/40 active:scale-95"
                  >
                    <span className="text-sm shrink-0">📊</span>
                    <span className="truncate">Bugungi savdoni tahlil qil</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSaharAiWithPrompt('Qaysi mahsulot kam qoldi va tezda zaxira qilinishi kerak?')}
                    className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-semibold text-purple-100 transition-all flex items-center gap-2 cursor-pointer hover:border-purple-400/40 active:scale-95"
                  >
                    <span className="text-sm shrink-0">📦</span>
                    <span className="truncate">Qaysi mahsulot kam?</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSaharAiWithPrompt('Bugungi tushumdan tannarxni ayirib sof foydani hisobla')}
                    className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-semibold text-purple-100 transition-all flex items-center gap-2 cursor-pointer hover:border-purple-400/40 active:scale-95"
                  >
                    <span className="text-sm shrink-0">💰</span>
                    <span className="truncate">Foydani hisobla</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSaharAiWithPrompt('Bugungi va oxirgi kunlardagi TOP sotilgan mahsulotlarni ko‘rsat')}
                    className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-left text-xs font-semibold text-purple-100 transition-all flex items-center gap-2 cursor-pointer hover:border-purple-400/40 active:scale-95"
                  >
                    <span className="text-sm shrink-0">📈</span>
                    <span className="truncate">TOP mahsulotlar</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 6. TODAY'S TASKS (BUGUNGI VAZIFALAR) */}
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-indigo-500/15 text-indigo-600 flex items-center justify-center font-bold">
                    <CheckSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-xs sm:text-sm text-stone-900 uppercase tracking-wider">
                      BUGUNGI VAZIFALAR
                    </h3>
                    <p className="text-[10px] text-stone-400">
                      Operatsion jarayonlar va kundalik tekshiruvlar
                    </p>
                  </div>
                </div>
                <span className="text-xs font-bold text-stone-600 bg-stone-100 px-2.5 py-1 rounded-full">
                  {todayTasks.filter((t) => t.done).length} / {todayTasks.length} bajarildi
                </span>
              </div>

              <div className="space-y-2">
                {todayTasks.map((task) => (
                  <div
                    key={task.id}
                    className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                      task.done
                        ? 'bg-stone-50/70 border-stone-200 text-stone-400'
                        : 'bg-white border-stone-200/90 text-stone-900 shadow-2xs hover:border-indigo-200'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => toggleTask(task.id)}
                        className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"
                      />
                      <span className={`text-xs font-semibold truncate ${task.done ? 'line-through text-stone-400' : ''}`}>
                        {task.title}
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => setActiveTab(task.targetTab as any)}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700 shrink-0 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 transition-colors"
                    >
                      Bajarish →
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* 7. RECENT ACTIVITY (SO‘NGGI AMALLAR) */}
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center font-bold">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-xs sm:text-sm text-stone-900 uppercase tracking-wider">
                      SO‘NGGI AMALLAR VA HARAKATLAR
                    </h3>
                    <p className="text-[10px] text-stone-400">
                      Real vaqt rejimidagi savdo va tizim yozuvlari
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-xs font-bold text-red-600 hover:text-red-700"
                >
                  Barcha buyurtmalar &gt;
                </button>
              </div>

              <div className="space-y-2">
                {orders.slice(0, 4).map((ord) => (
                  <div
                    key={ord.id}
                    onClick={() => {
                      setActiveTab('orders');
                      setOrderStatusFilter('all');
                    }}
                    className="p-3 bg-stone-50/70 hover:bg-stone-100/80 rounded-2xl border border-stone-200/80 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-xs text-stone-900">
                            #{ord.order_number || (ord as any).orderNumber || ord.id.slice(-5)}
                          </span>
                          <span className="text-[10px] text-stone-400 font-medium">
                            {ord.created_at ? new Date(ord.created_at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }) : 'Bugun'}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 truncate mt-0.5">
                          {ord.customer_name || (ord as any).customerName || 'Mijoz'} • {(ord.total || 0).toLocaleString()} so‘m
                        </p>
                      </div>
                    </div>

                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                      {ord.status}
                    </span>
                  </div>
                ))}

                {dailySales.slice(0, 2).map((sale) => (
                  <div
                    key={sale.id}
                    onClick={() => setActiveTab('daily_sales')}
                    className="p-3 bg-stone-50/70 hover:bg-stone-100/80 rounded-2xl border border-stone-200/80 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                        <DollarSign className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-xs text-stone-900">
                            Chek #{(sale as any).receiptNumber || sale.id.slice(-5)}
                          </span>
                          <span className="text-[10px] text-stone-400 font-medium font-mono">
                            {sale.date}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-600 truncate mt-0.5">
                          Kassir: {sale.cashierName || 'Kassir'} • {(sale.totalAmount || (sale as any).paidAmount || 0).toLocaleString()} so‘m
                        </p>
                      </div>
                    </div>

                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                      Offline Savdo
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* 8. SECURITY & SESSION (XAVFSIZLIK VA SESSIYA) */}
            <div className="bg-white rounded-3xl p-4 sm:p-5 border border-stone-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-xs sm:text-sm text-stone-900 uppercase tracking-wider">
                      XAVFSIZLIK VA SESSIYA
                    </h3>
                    <p className="text-[10px] text-stone-400">
                      Shifrlangan himoyalangan boshqaruv seansi
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setHeaderNavTab('security')}
                  className="text-xs font-bold text-red-600 hover:text-red-700"
                >
                  Xavfsizlik &gt;
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200/80">
                  <span className="text-[10px] font-bold uppercase text-stone-400 block mb-0.5">
                    Himoya darajasi
                  </span>
                  <span className="font-extrabold text-emerald-600 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>TLS 1.3 / HMAC</span>
                  </span>
                </div>

                <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200/80">
                  <span className="text-[10px] font-bold uppercase text-stone-400 block mb-0.5">
                    Faol qurilma
                  </span>
                  <span className="font-bold text-stone-900 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-stone-500" />
                    <span>{detectedDevice}</span>
                  </span>
                </div>

                <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200/80">
                  <span className="text-[10px] font-bold uppercase text-stone-400 block mb-0.5">
                    Ruxsatlar
                  </span>
                  <span className="font-bold text-amber-700 flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" />
                    <span>Super Admin RBAC</span>
                  </span>
                </div>

                <div className="p-3 bg-stone-50 rounded-2xl border border-stone-200/80">
                  <span className="text-[10px] font-bold uppercase text-stone-400 block mb-0.5">
                    Sessiya holati
                  </span>
                  <span className="font-bold text-emerald-700 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Faol va tekshirilgan</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 1: BUYURTMALAR (ORDERS)                             */}
        {/* ======================================================== */}
        {activeTab === 'orders' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black font-heading text-stone-900">
                  🧾 Buyurtmalar ({filteredOrders.length})
                </h3>
                <button
                  type="button"
                  onClick={() => fetchOrders(false)}
                  disabled={ordersLoading}
                  className="px-2 py-1 rounded-lg text-stone-500 hover:text-stone-800 hover:bg-stone-200/60 transition-all cursor-pointer flex items-center gap-1 text-[11px] font-bold"
                  title="Serverdan yangilash"
                >
                  <RefreshCw className={`w-3 h-3 ${ordersLoading ? 'animate-spin text-red-600' : ''}`} />
                  <span className="hidden sm:inline">Yangilash</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-stone-400">
                  {lastOrderSyncTime.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>
            </div>

            {/* Status Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              {[
                { id: 'all', label: 'Barchasi' },
                { id: 'Yangi', label: '🔵 Yangi' },
                { id: 'Tayyorlanmoqda', label: '🟡 Tayyorlanmoqda' },
                { id: 'Yetkazib berilmoqda', label: '🚚 Yetkazilmoqda' },
                { id: 'Yetkazildi', label: '🟢 Yetkazildi' },
                { id: 'Bekor qilindi', label: '🔴 Bekor qilindi' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setOrderStatusFilter(t.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer ${
                    orderStatusFilter === t.id
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-white text-stone-600 hover:bg-stone-50 border border-stone-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Orders List */}
            <div className="space-y-2">
              {ordersError && filteredOrders.length === 0 ? (
                <div className="bg-red-50 rounded-2xl p-6 text-center border border-red-200 space-y-2">
                  <div className="text-xs text-red-700 font-bold">{ordersError}</div>
                  <button
                    type="button"
                    onClick={() => fetchOrders(false)}
                    className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Qayta urinish
                  </button>
                </div>
              ) : filteredOrders.length === 0 ? (
                <div className="bg-white rounded-2xl p-6 text-center text-stone-400 text-xs border border-stone-200">
                  Ushbu holatda buyurtma topilmadi
                </div>
              ) : (
                filteredOrders.slice(0, 50).map((ord) => (
                  <div
                    key={ord.id}
                    className="bg-white rounded-2xl p-3.5 border border-stone-200 shadow-2xs space-y-2 hover:border-stone-300 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs text-stone-900">
                          #{ord.order_number || (ord as any).orderNumber || (ord.id.startsWith('ord-') ? ord.id.replace(/^ord-/, '').toUpperCase() : ord.id)}
                        </span>
                        <span className="text-[11px] text-stone-400">
                          {ord.created_at ? new Date(ord.created_at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }) : ''}
                        </span>
                      </div>

                      {(() => {
                        const canon = toCanonicalStatus(ord.status);
                        return (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              canon === 'NEW'
                                ? 'bg-blue-50 text-blue-600 border border-blue-200'
                                : canon === 'PREPARING'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : canon === 'DELIVERED'
                                ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                                : canon === 'CANCELLED'
                                ? 'bg-red-50 text-red-600 border border-red-200'
                                : 'bg-purple-50 text-purple-600 border border-purple-200'
                            }`}
                          >
                            {ord.status}
                          </span>
                        );
                      })()}
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <div className="font-bold text-stone-800">
                          {ord.customer_name || (ord as any).customerName || 'Mijoz'}
                        </div>
                        <div className="text-[11px] text-stone-500 font-mono">
                          {ord.customer_phone || (ord as any).customerPhone || ''}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-sm text-stone-900">
                          {(ord.total || 0).toLocaleString()} so‘m
                        </div>
                        <div className="text-[10px] text-stone-400">
                          {ord.items?.length || 0} xil mahsulot
                        </div>
                      </div>
                    </div>

                    {/* Quick Status Action Buttons */}
                    {(() => {
                      const canon = toCanonicalStatus(ord.status);
                      const isUpdating = updatingOrderId === ord.id;
                      return (
                        <div className="pt-2 border-t border-stone-100 flex items-center gap-1.5 justify-end">
                          {canon === 'NEW' && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleQuickStatusChange(ord, 'Tayyorlanmoqda', ord.status)}
                              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 shadow-2xs"
                            >
                              {isUpdating ? <RefreshCw className="w-3 h-3 animate-spin" /> : null}
                              <span>Tayyorlash</span>
                            </button>
                          )}
                          {canon === 'PREPARING' && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleQuickStatusChange(ord, 'Yetkazib berilmoqda', ord.status)}
                              className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 shadow-2xs"
                            >
                              {isUpdating ? <RefreshCw className="w-3 h-3 animate-spin" /> : null}
                              <span>Yetkazib berish</span>
                            </button>
                          )}
                          {canon === 'DELIVERING' && (
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleQuickStatusChange(ord, 'Yetkazildi', ord.status)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold cursor-pointer transition-all flex items-center gap-1 shadow-2xs"
                            >
                              {isUpdating ? <RefreshCw className="w-3 h-3 animate-spin" /> : null}
                              <span>Yetkazildi</span>
                            </button>
                          )}
                          {canon === 'DELIVERED' && (
                            <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Yetkazilgan
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 1.5: KASSA & OFFLINE KESHBEK (POS)                   */}
        {/* ======================================================== */}
        {activeTab === 'cashback_pos' && (
          <AdminCashbackPosView
            cashierName={adminSessionUser?.name || 'Kassir'}
            cashierId={adminSessionUser?.id || 'kassir-1'}
            showToast={showToast}
          />
        )}

        {/* ======================================================== */}
        {/* TAB 2: KUNLIK SAVDO VA KASSA NAZORATI                   */}
        {/* ======================================================== */}
        {activeTab === 'daily_sales' && (
          <div className="space-y-3.5">
            {/* Header & Quick Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-1">
              <div>
                <h3 className="text-sm font-black font-heading text-stone-900 flex items-center gap-1.5">
                  <span>💰 Kunlik savdo va Kassa nazorati</span>
                </h3>
                <p className="text-[11px] text-stone-500">
                  Smenalar, to‘lov turlari, kassa chiqimlari va qaytarishlar hisobi
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAnalyticsModal(true)}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Grafiklar</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportDailySalesCsv}
                  className="px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  <span>Eksport CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingSale(null);
                    setShowDailySaleModal(true);
                  }}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yangi savdo</span>
                </button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="bg-white p-2.5 rounded-2xl border border-stone-200 shadow-2xs">
                <span className="text-[10px] text-stone-400 font-bold uppercase block">
                  {saleSearchDate ? `${saleSearchDate} yalpi` : 'Bugungi yalpi'}
                </span>
                <span className="text-xs sm:text-sm font-black text-stone-900 block font-heading">
                  {dailySalesSummary.gross.toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-emerald-600 font-semibold">
                  Sof: {dailySalesSummary.net.toLocaleString()} so‘m
                </span>
              </div>

              <div className="bg-white p-2.5 rounded-2xl border border-stone-200 shadow-2xs">
                <span className="text-[10px] text-stone-400 font-bold uppercase block">Naqd tushum</span>
                <span className="text-xs sm:text-sm font-black text-emerald-700 block font-heading">
                  {dailySalesSummary.cash.toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-stone-400">
                  {dailySalesSummary.count} ta smena yozuvi
                </span>
              </div>

              <div className="bg-white p-2.5 rounded-2xl border border-stone-200 shadow-2xs">
                <span className="text-[10px] text-stone-400 font-bold uppercase block">Terminal & Elektron</span>
                <span className="text-xs sm:text-sm font-black text-blue-700 block font-heading">
                  {dailySalesSummary.nonCash.toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-purple-600 font-semibold">Karta va ilovalar</span>
              </div>

              <div className="bg-white p-2.5 rounded-2xl border border-stone-200 shadow-2xs">
                <span className="text-[10px] text-stone-400 font-bold uppercase block">Kassa chiqimlari</span>
                <span className="text-xs sm:text-sm font-black text-red-600 block font-heading">
                  -{dailySalesSummary.expenses.toLocaleString()} so‘m
                </span>
                <span className="text-[10px] text-amber-600 font-semibold">
                  Vozvrat: -{dailySalesSummary.returns.toLocaleString()}
                </span>
              </div>

              <div className="bg-white p-2.5 rounded-2xl border border-stone-200 shadow-2xs col-span-2 sm:col-span-1">
                <span className="text-[10px] text-stone-400 font-bold uppercase block">Kassa farqi</span>
                {dailySalesSummary.discrepancy === 0 ? (
                  <span className="text-xs font-black text-emerald-600 block font-heading mt-0.5">
                    ✅ Muvozanatda
                  </span>
                ) : dailySalesSummary.discrepancy < 0 ? (
                  <span className="text-xs font-black text-red-600 block font-heading mt-0.5">
                    ⚠️ {Math.abs(dailySalesSummary.discrepancy).toLocaleString()} so‘m kamomad
                  </span>
                ) : (
                  <span className="text-xs font-black text-blue-600 block font-heading mt-0.5">
                    ℹ️ +{dailySalesSummary.discrepancy.toLocaleString()} so‘m ortiqcha
                  </span>
                )}
                <span className="text-[10px] text-stone-400">Reconciled status</span>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="bg-white p-2.5 rounded-2xl border border-stone-200 shadow-2xs grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[9px] font-bold text-stone-400 uppercase mb-0.5">Filial</label>
                <select
                  value={saleFilterBranch}
                  onChange={(e) => setSaleFilterBranch(e.target.value)}
                  className="w-full px-2 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                >
                  <option value="ALL">Barcha filiallar</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[9px] font-bold text-stone-400 uppercase mb-0.5">Smena</label>
                <select
                  value={saleFilterShift}
                  onChange={(e) => setSaleFilterShift(e.target.value)}
                  className="w-full px-2 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                >
                  <option value="ALL">Barcha smenalar</option>
                  <option value="1-smena">1-smena (08:00–16:00)</option>
                  <option value="2-smena">2-smena (16:00–23:00)</option>
                  <option value="3-smena">3-smena (Tungi)</option>
                </select>
              </div>

              <div>
                <label className="block text-[9px] font-bold text-stone-400 uppercase mb-0.5">Holati</label>
                <select
                  value={saleFilterStatus}
                  onChange={(e) => setSaleFilterStatus(e.target.value as any)}
                  className="w-full px-2 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                >
                  <option value="ALL">Barcha holatlar</option>
                  <option value="OPEN">Ochiq smenalar</option>
                  <option value="CLOSED">Yopilgan smenalar</option>
                </select>
              </div>

              <div>
                <label className="block text-[9px] font-bold text-stone-400 uppercase mb-0.5">Sana bo‘yicha</label>
                <div className="flex items-center gap-1">
                  <input
                    type="date"
                    value={saleSearchDate}
                    onChange={(e) => setSaleSearchDate(e.target.value)}
                    className="w-full px-2 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                  />
                  {saleSearchDate && (
                    <button
                      type="button"
                      onClick={() => setSaleSearchDate('')}
                      className="p-1 text-stone-400 hover:text-stone-600 rounded-lg"
                      title="Tozalash"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Daily Sales List */}
            <div className="space-y-2.5">
              {filteredDailySales.length === 0 ? (
                <div className="bg-white rounded-2xl p-8 text-center text-stone-400 text-xs border border-stone-200 space-y-2">
                  <DollarSign className="w-8 h-8 text-stone-300 mx-auto" />
                  <p className="font-semibold text-stone-500">
                    Tanlangan filtrlar bo‘yicha savdo yozuvlari topilmadi
                  </p>
                  <p className="text-[11px] text-stone-400">
                    Filtrni tozalang yoki yuqoridagi tugma orqali yangi kunlik savdoni kiriting.
                  </p>
                </div>
              ) : (
                filteredDailySales.map((sale) => {
                  const gross = sale.grossTotalAmount || sale.totalAmount || 0;
                  const net = sale.netTotalAmount || sale.totalAmount || 0;
                  const discrepancy = sale.cashDiscrepancy ?? 0;

                  return (
                    <SwipeToDelete
                      key={sale.id}
                      itemId={sale.id}
                      scope="quick-access-daily-sales"
                      disabled={Boolean(sale.isClosed && !isSuperAdmin)}
                      confirmRequired
                      isSoftDelete
                      confirmTitle="Kunlik savdoni arxivlash"
                      confirmMessage={`${sale.date} (${sale.branch}) kunlik savdo yozuvini arxivlamoqchimisiz? Moliyaviy tarix xavfsiz saqlanadi.`}
                      deleteLabel="Arxivlash"
                      successMessage="Kunlik savdo yozuvi arxivlandi"
                      roundedClassName="rounded-2xl"
                      onDelete={() => archiveDailySaleViaApi(sale)}
                      onUndo={() => restoreDailySaleViaApi(sale.id)}
                    >
                    <div
                      className="bg-white rounded-2xl p-4 border border-stone-200 shadow-2xs space-y-3 hover:border-emerald-200 transition-colors"
                    >
                      {/* Top Header Row */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-100">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-xs text-stone-900 flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                            {sale.date}
                          </span>

                          <span className="text-[10px] bg-stone-100 text-stone-700 px-2 py-0.5 rounded-lg font-bold flex items-center gap-1">
                            <Building2 className="w-3 h-3 text-stone-400" />
                            {sale.branch}
                          </span>

                          <span className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-lg font-bold flex items-center gap-1">
                            <Clock className="w-3 h-3 text-blue-500" />
                            {sale.shift || '1-smena'}
                          </span>

                          <span className="text-[10px] bg-stone-100 text-stone-600 px-2 py-0.5 rounded-lg font-semibold">
                            {sale.cashierName || 'Kassir'}
                          </span>

                          {/* Shift status badge */}
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold flex items-center gap-1 ${
                              sale.isClosed
                                ? 'bg-stone-200 text-stone-700'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {sale.isClosed ? (
                              <>
                                <Lock className="w-3 h-3" />
                                <span>Yopilgan</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" />
                                <span>Ochiq</span>
                              </>
                            )}
                          </span>
                        </div>

                        {/* Action buttons */}
                        <div className="flex items-center gap-1.5 self-end sm:self-auto">
                          {/* Audit history */}
                          <button
                            type="button"
                            onClick={() => handleOpenAuditModal(sale)}
                            className="p-1.5 text-stone-500 hover:text-blue-600 hover:bg-blue-50 rounded-xl cursor-pointer transition-colors"
                            title="Audit loglari"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>

                          {/* Toggle Shift lock/reopen */}
                          <button
                            type="button"
                            onClick={() => handleToggleShiftStatus(sale)}
                            className={`p-1.5 rounded-xl cursor-pointer transition-colors ${
                              sale.isClosed
                                ? 'text-stone-400 hover:text-amber-600 hover:bg-amber-50'
                                : 'text-stone-500 hover:text-purple-600 hover:bg-purple-50'
                            }`}
                            title={
                              sale.isClosed
                                ? 'Smenani qayta ochish (Super Admin)'
                                : 'Smenani yopish va kassa hisobotini tasdiqlash'
                            }
                          >
                            {sale.isClosed ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {/* Edit sale */}
                          <button
                            type="button"
                            onClick={() => {
                              if (sale.isClosed && !isSuperAdmin) {
                                showToast('⛔️ Yopilgan smenani faqat Super Admin tahrirlay oladi!', 'error');
                                return;
                              }
                              setEditingSale(sale);
                              setShowDailySaleModal(true);
                            }}
                            className="p-1.5 text-stone-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl cursor-pointer transition-colors"
                            title="Tahrirlash"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete sale */}
                          <button
                            type="button"
                            onClick={() => {
                              if (sale.isClosed && !isSuperAdmin) {
                                showToast('⛔️ Yopilgan smenani faqat Super Admin o‘chira oladi!', 'error');
                                return;
                              }
                              handleDeleteDailySale(sale.id);
                            }}
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-xl cursor-pointer transition-colors"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Payment Types Breakdown */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-stone-50 p-2.5 rounded-xl text-xs">
                        <div>
                          <span className="text-[10px] text-stone-400 block">Naqd savdo</span>
                          <span className="font-black text-stone-800">
                            {(sale.cashAmount || 0).toLocaleString()} so‘m
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-stone-400 block">Terminal (Karta)</span>
                          <span className="font-bold text-stone-800">
                            {(sale.cardAmount || 0).toLocaleString()} so‘m
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-stone-400 block">Click / Payme / Uzum</span>
                          <span className="font-bold text-stone-800">
                            {(sale.electronicAmount || 0).toLocaleString()} so‘m
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-stone-400 block">Boshqa to‘lovlar</span>
                          <span className="font-bold text-stone-800">
                            {(sale.otherAmount || 0).toLocaleString()} so‘m
                          </span>
                        </div>
                      </div>

                      {/* Cash Reconciliation Row (Kutilgan vs Haqiqiy kassa va Farq) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-stone-100 bg-stone-50/70 text-xs">
                        <div className="flex items-center gap-3">
                          <div>
                            <span className="text-[9px] text-stone-400 uppercase block">Kutilgan kassa</span>
                            <span className="font-bold text-stone-700">
                              {(sale.expectedCash ?? (sale.cashAmount || 0)).toLocaleString()} so‘m
                            </span>
                          </div>
                          <div>
                            <span className="text-[9px] text-stone-400 uppercase block">Haqiqiy kassa</span>
                            <span className="font-bold text-stone-900">
                              {(sale.actualCash ?? sale.expectedCash ?? (sale.cashAmount || 0)).toLocaleString()} so‘m
                            </span>
                          </div>
                          <div>
                            <span className="text-[9px] text-stone-400 uppercase block">Kassa farqi</span>
                            {discrepancy === 0 ? (
                              <span className="text-[11px] font-bold text-emerald-600">
                                ✅ Muvozanatda
                              </span>
                            ) : discrepancy < 0 ? (
                              <span className="text-[11px] font-bold text-red-600">
                                ⚠️ {Math.abs(discrepancy).toLocaleString()} so‘m kamomad
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-blue-600">
                                ℹ️ +{discrepancy.toLocaleString()} so‘m ortiqcha
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Grand Totals */}
                        <div className="flex items-center gap-3">
                          {sale.cashExpensesTotal && sale.cashExpensesTotal > 0 ? (
                            <div className="text-right">
                              <span className="text-[9px] text-stone-400 uppercase block">Chiqimlar</span>
                              <span className="font-bold text-red-600">
                                -{sale.cashExpensesTotal.toLocaleString()}
                              </span>
                            </div>
                          ) : null}

                          <div className="text-right">
                            <span className="text-[9px] text-stone-400 uppercase block">Yalpi savdo</span>
                            <span className="text-xs font-bold text-stone-700">
                              {gross.toLocaleString()} so‘m
                            </span>
                          </div>

                          <div className="text-right pl-2 border-l border-stone-200">
                            <span className="text-[9px] text-emerald-700 font-bold uppercase block">Sof savdo</span>
                            <span className="text-sm font-black text-emerald-700 font-heading">
                              {net.toLocaleString()} so‘m
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Optional Notes & Discrepancy Reason */}
                      {(sale.discrepancyReason || sale.note) && (
                        <div className="text-[11px] space-y-1 bg-stone-50/50 p-2 rounded-xl text-stone-600">
                          {sale.discrepancyReason && (
                            <p className="font-semibold text-amber-800">
                              🔍 Farq sababi: {sale.discrepancyReason}
                            </p>
                          )}
                          {sale.note && <p className="italic">Izoh: {sale.note}</p>}
                        </div>
                      )}
                    </div>
                    </SwipeToDelete>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2.5: TOVAR KIRIMI (INBOUND CONTROL HUB)             */}
        {/* ======================================================== */}
        {activeTab === 'inbound' && (
          <div className="space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
              <div>
                <h3 className="text-sm font-black font-heading text-stone-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-purple-600" />
                  <span>📥 Tovar Kirimi va Ombor Qabul (Asosiy: Nakladnoy ~90–95%)</span>
                </h3>
                <p className="text-[11px] text-stone-500">
                  1. 🧾 Nakladnoy (Asosiy), 2. ✍️ Qo‘lda kiritish, 3. 📷 Shtrix-kod skanerlash
                </p>
              </div>

              {/* Primary action defaults to Nakladnoy OCR */}
              <button
                type="button"
                onClick={() => {
                  setInboundMethod('ocr');
                  setShowInboundModal(true);
                }}
                className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs transition-all self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5 text-amber-300" />
                <span>🧾 Nakladnoy orqali kiritish</span>
              </button>
            </div>

            {/* 3 Main Inbound Modes - Ordered by Business Priority */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* 1. PRIMARY: NAKLADNOY AI OCR (90-95%) */}
              <button
                type="button"
                onClick={() => {
                  setInboundMethod('ocr');
                  setShowInboundModal(true);
                }}
                className="bg-purple-50/40 p-3.5 rounded-2xl border-2 border-purple-400/80 shadow-2xs hover:border-purple-600 hover:shadow-xs transition-all text-left group cursor-pointer relative overflow-hidden"
              >
                <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-purple-600 text-white text-[9px] font-black uppercase tracking-wider">
                  90–95% Kirim
                </div>
                <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform shadow-xs">
                  <Camera className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-black text-purple-950 mb-0.5">1. 🧾 Nakladnoy AI OCR (Asosiy)</h4>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  Qog‘oz rasm yoki PDF nakladnoyni yuklang, sun’iy intellekt jadvalni avtomatik aniqlaydi.
                </p>
                <span className="mt-2 text-[10px] font-black text-purple-700 inline-flex items-center gap-1">
                  Nakladnoyni ochish &rarr;
                </span>
              </button>

              {/* 2. SECONDARY: QO'LDA KIRITISH */}
              <button
                type="button"
                onClick={() => {
                  setInboundMethod('manual');
                  setShowInboundModal(true);
                }}
                className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs hover:border-emerald-400 hover:shadow-xs transition-all text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                  <Edit2 className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-black text-stone-900 mb-0.5">2. ✍️ Qo‘lda kiritish (Bozor)</h4>
                <p className="text-[11px] text-stone-500 leading-relaxed">
                  Bozordan yoki nakladnoysiz keladigan tovarlar: Kartoshka, piyoz, sabzavotlar, tarozili tovarlar.
                </p>
                <span className="mt-2 text-[10px] font-bold text-emerald-600 inline-flex items-center gap-1">
                  Qo‘lda kiritish &rarr;
                </span>
              </button>

              {/* 3. ALTERNATIVE: SHTRIX-KOD SKANER */}
              <button
                type="button"
                onClick={() => {
                  setInboundMethod('barcode');
                  setShowInboundModal(true);
                }}
                className="bg-white p-3.5 rounded-2xl border border-stone-200 shadow-2xs hover:border-blue-400 hover:shadow-xs transition-all text-left group cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                  <QrCode className="w-5 h-5" />
                </div>
                <h4 className="text-xs font-black text-stone-900 mb-0.5">3. 📷 Shtrix-kod skaner</h4>
                <p className="text-[11px] text-stone-500 leading-relaxed">
                  Kamera orqali EAN-13/UPC skaner qiling, mavjud tovarni tekshiring yoki lazer bilan o‘qing.
                </p>
                <span className="mt-2 text-[10px] font-bold text-blue-600 inline-flex items-center gap-1">
                  Skanerni ochish &rarr;
                </span>
              </button>
            </div>

            {/* Quick Operations Row */}
            <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setInboundMethod('history');
                  setShowInboundModal(true);
                }}
                className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-700 hover:bg-stone-100 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <History className="w-3.5 h-3.5 text-stone-500" />
                <span>Nakladnoy arxivi & Bekor qilish</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInboundMethod('reorder');
                  setShowInboundModal(true);
                }}
                className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold text-amber-800 hover:bg-amber-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Buyurtma tavsiyalari (30 kunlik tezlik)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInboundMethod('transfer');
                  setShowInboundModal(true);
                }}
                className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold text-blue-700 hover:bg-blue-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Filiallararo ko‘chirish</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInboundMethod('purchase_orders');
                  setShowInboundModal(true);
                }}
                className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold text-indigo-700 hover:bg-indigo-50 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Truck className="w-3.5 h-3.5 text-indigo-600" />
                <span>Xarid buyurtmalari (B2B)</span>
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: TOVAR QOLDIG‘I (STOCK OVERVIEW & INVENTORY)       */}
        {/* ======================================================== */}
        {activeTab === 'stock' && (
          <div id="sahar-stock-section" className="space-y-3.5 scroll-mt-20">
            {/* Header with Title, Actions and Full Inventory link */}
            <div className="bg-white rounded-3xl p-4 border border-stone-200 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-black font-heading text-stone-900 flex items-center gap-1.5">
                      <span>📦</span>
                      <span>Tovarlar va Ombor qoldig‘i</span>
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-mono text-[11px] font-bold">
                      {stockProducts.length} tovar
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Qoldiq statusi: 🔴 Qizil (≤3 dona) • 🟡 Sariq (≤10 dona) • 🟢 Yashil (&gt;10 dona)
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => fetchStockProducts(false)}
                    disabled={stockLoading}
                    className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border border-stone-200"
                    title="Ombor qoldig‘ini yangilash"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${stockLoading ? 'animate-spin text-red-600' : ''}`} />
                    <span className="hidden sm:inline">Yangilash</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowInboundModal(true);
                      setInboundMethod('barcode');
                    }}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Kirim qilish</span>
                  </button>
                </div>
              </div>

              {/* Live sync timestamp indicator */}
              <div className="flex items-center justify-between text-[10px] text-stone-400 pt-1 border-t border-stone-100">
                <span>So‘nggi sinxronizatsiya: {stockLastSyncTime.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                <span className="font-mono">Ko‘rsatilmoqda: {filteredStock.length} / {stockProducts.length} tovar</span>
              </div>
            </div>

            {/* Search Bar & Barcode Scanner */}
            <div className="bg-white rounded-2xl p-2.5 border border-stone-200 shadow-2xs space-y-2">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Tovar nomi, shtrix-kod yoki SKU bo‘yicha qidirish..."
                  value={stockSearchQuery}
                  onChange={(e) => setStockSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-16 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-red-500 focus:bg-white transition-all"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  {stockSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setStockSearchQuery('')}
                      className="p-1 text-stone-400 hover:text-stone-700 transition-colors cursor-pointer"
                      title="Qidiruvni tozalash"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsQuickScanOpen(true)}
                    className="p-1.5 text-stone-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    title="Kamera bilan shtrix-kodni skanerlash"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Category Filter Pills (Horizontal Scroll) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
                <span className="text-[11px] font-bold text-stone-500 shrink-0 flex items-center gap-1 mr-1">
                  <Tag className="w-3 h-3 text-stone-400" />
                  <span>Kategoriya:</span>
                </span>

                <button
                  type="button"
                  onClick={() => setStockCategoryFilter('all')}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-xs ${
                    stockCategoryFilter === 'all'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200 text-stone-600'
                  }`}
                >
                  Hammasi ({stockProducts.length})
                </button>

                {categoriesList.map((cat) => {
                  const countInCat = stockProducts.filter(
                    (p) => p.categoryId === cat.id || p.category === cat.name
                  ).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setStockCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-xs ${
                        stockCategoryFilter === cat.id
                          ? 'bg-red-600 text-white shadow-xs'
                          : 'bg-stone-100 hover:bg-stone-200 text-stone-600'
                      }`}
                    >
                      {cat.name} ({countInCat})
                    </button>
                  );
                })}
              </div>

              {/* Stock Status Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pt-1 border-t border-stone-100 text-xs no-scrollbar">
                <span className="text-[11px] font-bold text-stone-500 shrink-0 flex items-center gap-1 mr-1">
                  <Filter className="w-3 h-3 text-stone-400" />
                  <span>Status:</span>
                </span>

                <button
                  type="button"
                  onClick={() => setStockStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-xs ${
                    stockStatusFilter === 'all'
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-stone-100 hover:bg-stone-200 text-stone-600'
                  }`}
                >
                  Hammasi ({stockCounts.all})
                </button>

                <button
                  type="button"
                  onClick={() => setStockStatusFilter('danger')}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-xs flex items-center gap-1 ${
                    stockStatusFilter === 'danger'
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'bg-red-50 text-red-700 hover:bg-red-100 border border-red-200'
                  }`}
                >
                  <span>🔴 Kam qolgan (≤3)</span>
                  <span className="opacity-90 font-mono">({stockCounts.danger})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStockStatusFilter('warning')}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-xs flex items-center gap-1 ${
                    stockStatusFilter === 'warning'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200'
                  }`}
                >
                  <span>🟡 O‘rtacha (≤10)</span>
                  <span className="opacity-90 font-mono">({stockCounts.warning})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setStockStatusFilter('ok')}
                  className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-xs flex items-center gap-1 ${
                    stockStatusFilter === 'ok'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                  }`}
                >
                  <span>🟢 Yetarli (&gt;10)</span>
                  <span className="opacity-90 font-mono">({stockCounts.ok})</span>
                </button>
              </div>
            </div>

            {/* Error Message with Retry */}
            {stockError && (
              <div className="bg-red-50 rounded-2xl p-5 text-center border border-red-200 space-y-2.5">
                <AlertTriangle className="w-8 h-8 text-red-500 mx-auto" />
                <div className="text-xs font-bold text-red-800">{stockError}</div>
                <div className="text-[11px] text-red-600">Ombor ma’lumotlarini yuklashda xatolik yuz berdi</div>
                <button
                  type="button"
                  onClick={() => fetchStockProducts(false)}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Qayta urinish (Retry)</span>
                </button>
              </div>
            )}

            {/* Loading Skeletons */}
            {stockLoading && stockProducts.length === 0 && (
              <div className="space-y-2.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="bg-white rounded-2xl p-3.5 border border-stone-200 shadow-2xs animate-pulse flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-stone-200 shrink-0" />
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="h-3.5 bg-stone-200 rounded-md w-2/3" />
                        <div className="h-2.5 bg-stone-100 rounded-md w-1/3" />
                        <div className="h-2.5 bg-stone-100 rounded-md w-1/2" />
                      </div>
                    </div>
                    <div className="w-24 h-8 bg-stone-200 rounded-full shrink-0" />
                  </div>
                ))}
              </div>
            )}

            {/* Empty State */}
            {!stockLoading && filteredStock.length === 0 && !stockError && (
              <div className="bg-white rounded-3xl p-8 text-center border border-stone-200 shadow-2xs space-y-3">
                <Package className="w-12 h-12 text-stone-300 mx-auto stroke-1" />
                <div className="text-sm font-bold text-stone-800">
                  {stockSearchQuery || stockStatusFilter !== 'all' || stockCategoryFilter !== 'all'
                    ? 'Ushbu filtr bo‘yicha tovar topilmadi'
                    : 'Omborda mahsulotlar mavjud emas'}
                </div>
                <p className="text-xs text-stone-500 max-w-sm mx-auto">
                  {stockSearchQuery || stockStatusFilter !== 'all' || stockCategoryFilter !== 'all'
                    ? 'Qidiruv so‘zini o‘zgartiring yoki filtrlarni tozalab qayta urinib ko‘ring'
                    : 'Yangi tovar qo‘shish yoki kirim qilish orqali ombor qoldig‘ini to‘ldiring'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-2">
                  {stockSearchQuery || stockStatusFilter !== 'all' || stockCategoryFilter !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStockSearchQuery('');
                        setStockStatusFilter('all');
                        setStockCategoryFilter('all');
                      }}
                      className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold transition-all cursor-pointer border border-stone-200"
                    >
                      Barcha filtrlarni tozalash
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setShowInboundModal(true);
                        setInboundMethod('barcode');
                      }}
                      className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Kirim qilish</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Stock Products List */}
            {filteredStock.length > 0 && (
              <div className="space-y-2.5">
                {filteredStock.map((prod) => (
                  <div
                    key={prod.id}
                    className="bg-white rounded-2xl p-3 sm:p-3.5 border border-stone-200 shadow-2xs hover:border-stone-300 hover:shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    {/* Left: Product Image & Details */}
                    <div
                      onClick={() => setSelectedProductForBatches(prod.id)}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl bg-stone-100 overflow-hidden shrink-0 flex items-center justify-center border border-stone-200">
                        <img
                          src={prod.image || db.getDefaultProductImageForCategory(prod.categoryId || prod.category)}
                          alt={prod.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.src = db.getDefaultProductImageForCategory(prod.categoryId || prod.category);
                          }}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-stone-900 truncate">
                            {prod.name}
                          </span>
                          <span className="px-1.5 py-0.2 rounded-md bg-stone-100 text-stone-600 text-[10px] font-medium border border-stone-200">
                            {prod.category}
                          </span>
                        </div>

                        <div className="text-[10px] text-stone-400 font-mono mt-0.5">
                          Barcode: {prod.barcode || 'Yo‘q'} • SKU: {prod.sku || prod.id}
                        </div>

                        <div className="text-[11px] text-stone-600 mt-1 flex items-center gap-2 flex-wrap">
                          <span>
                            Sotish: <strong className="text-stone-900 font-bold">{prod.price.toLocaleString()} so‘m</strong>
                          </span>
                          {prod.costPrice > 0 && (
                            <span className="text-stone-400 text-[10px]">
                              (Kelish: {prod.costPrice.toLocaleString()})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Stock Badges & Quick Action */}
                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-stone-100 shrink-0">
                      {/* Detailed Qoldiq Display */}
                      <div className="text-left sm:text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black ${
                            prod.stockStatus === 'danger'
                              ? 'bg-red-100 text-red-700 border border-red-300'
                              : prod.stockStatus === 'warning'
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          }`}
                        >
                          <span>
                            {prod.stockStatus === 'danger'
                              ? '🔴'
                              : prod.stockStatus === 'warning'
                              ? '🟡'
                              : '🟢'}
                          </span>
                          <span>
                            Qoldiq: {prod.stockQuantity} {prod.unit || 'dona'}
                          </span>
                        </span>

                        <div className="text-[10px] text-stone-500 mt-1 flex items-center sm:justify-end gap-1.5">
                          <span>Mavjud: <strong>{prod.available_stock ?? prod.stockQuantity}</strong></span>
                          <span>•</span>
                          <span>Band: <strong>{prod.reserved_stock || 0}</strong></span>
                        </div>
                      </div>

                      {/* Batches count badge & Quick Kirim Button */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedProductForBatches(prod.id)}
                          className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-[11px] font-bold transition-all cursor-pointer border border-stone-200 flex items-center gap-1"
                          title="Partiyalarni ko‘rish"
                        >
                          <Layers className="w-3 h-3 text-stone-500" />
                          <span>{prod.batchesCount > 0 ? `${prod.batchesCount} partiya` : 'Partiya'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowInboundModal(true);
                            setInboundMethod('barcode');
                          }}
                          className="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-[11px] font-bold transition-all cursor-pointer border border-red-200 flex items-center gap-1"
                          title="Ushbu tovarga kirim qilish"
                        >
                          <Plus className="w-3 h-3" />
                          <span className="hidden sm:inline">Kirim</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: BUGUNGI STATISTIKA (ANALYTICS SUMMARY & BI SUITE) */}
        {/* ======================================================== */}
        {activeTab === 'stats' && (
          <div className="space-y-4">
            <BusinessAnalyticsDashboard />
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB: SAHAR AI (UNIVERSAL BUSINESS ASSISTANT)             */}
        {/* ======================================================== */}
        {activeTab === 'sahar_ai' && (
          <div className="space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center justify-between px-1">
              <h3 className="text-sm font-black font-heading text-stone-900 flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-purple-600" />
                <span>SAHAR AI — Universal Business Assistant</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="text-xs font-bold text-red-600 hover:text-red-700 cursor-pointer"
              >
                Panelga qaytish &gt;
              </button>
            </div>
            <AdminAiChat
              initialPrompt={saharAiInitialPrompt}
              onBackToDashboard={() => setActiveTab('overview')}
            />
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 5: MIJOZLAR (CUSTOMERS LIST)                        */}
        {/* ======================================================== */}
        {activeTab === 'customers' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div>
                <h3 className="text-sm font-black font-heading text-stone-900">
                  👥 Mijozlar ({filteredCustomers.length})
                </h3>
                <p className="text-[11px] text-stone-500">
                  Do‘kon mijozlari bilan tezkor aloqa
                </p>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Mijoz ismi, telefon yoki username..."
                value={customerSearchQuery}
                onChange={(e) => setCustomerSearchQuery(e.target.value)}
                className="w-full pl-8.5 pr-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-red-500"
              />
            </div>

            {/* Customers list */}
            <div className="space-y-2">
              {filteredCustomers.slice(0, 20).map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl p-3 border border-stone-200 shadow-2xs flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white font-black text-sm flex items-center justify-center shadow-xs">
                      {c.name ? c.name[0]?.toUpperCase() : 'M'}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-stone-900">
                        {c.name || 'Nomsiz mijoz'}
                      </div>
                      <div className="text-[11px] text-stone-500 font-mono">
                        {c.phone || 'Telefon yo‘q'}
                      </div>
                      {c.telegramUsername && (
                        <div className="text-[10px] text-sky-600 font-medium">
                          @{c.telegramUsername}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs font-black text-stone-900">
                      {(c.totalSpent || 0).toLocaleString()} so‘m
                    </div>
                    <div className="text-[10px] text-stone-400">
                      {c.orderCount || 0} ta buyurtma
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 6: ADMIN QO‘SHISH (ADD ADMIN LIST)                  */}
        {/* ======================================================== */}
        {activeTab === 'add_admin' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div>
                <h3 className="text-sm font-black font-heading text-stone-900">
                  👤 Adminlar va Xodimlar
                </h3>
                <p className="text-[11px] text-stone-500">
                  Faqat Super Admin yoki mas’ul adminlar boshqara oladi
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowAdminAddModal(true)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Admin qo‘shish</span>
              </button>
            </div>

            <div className="bg-white rounded-3xl p-3 border border-stone-200 shadow-2xs divide-y divide-stone-100">
              {adminsList.map((adm) => (
                <div key={adm.id} className="py-3 flex items-center justify-between first:pt-1 last:pb-1">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-2xl bg-stone-900 text-amber-400 font-black text-xs flex items-center justify-center">
                      {adm.role === 'super_admin' ? <Crown className="w-4 h-4 fill-amber-400" /> : adm.name[0]?.toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                        <span>{adm.name}</span>
                        {adm.role === 'super_admin' && (
                          <span className="bg-amber-100 text-amber-800 text-[9px] font-black px-1.5 py-0.5 rounded-full">
                            SUPER
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-stone-400 font-mono">
                        TG ID: {adm.telegram_id || 'Bog‘lanmagan'} • {adm.phone || ''}
                      </div>
                    </div>
                  </div>

                  <span className="px-2 py-0.5 bg-stone-100 text-stone-700 rounded-md text-[10px] font-bold uppercase">
                    {adm.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 7: BARCHA ALERT VA OGOHLANTIRISHLAR                 */}
        {/* ======================================================== */}
        {activeTab === 'alerts' && (
          <div className="space-y-3">
            <div className="px-1">
              <h3 className="text-sm font-black font-heading text-stone-900">
                ⚠️ Muhim ogohlantirishlar va Yaroqlilik nazorati
              </h3>
              <p className="text-[11px] text-stone-500">
                Muddati o‘tgan, yaqin qolgan va kam qolgan tovarlar ro‘yxati
              </p>
            </div>

            <div className="space-y-2">
              {/* Expiring Soon Items from Batches */}
              {batches
                .filter((b) => {
                  const diff = new Date(b.expiryDate).getTime() - Date.now();
                  const days = Math.ceil(diff / (1000 * 3600 * 24));
                  return days <= 30;
                })
                .map((b) => {
                  const days = Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / (1000 * 3600 * 24));
                  const isExpired = days <= 0;

                  return (
                    <div
                      key={b.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between ${
                        isExpired
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-xs">
                          {isExpired ? '🔴 Muddati o‘tgan: ' : '🟠 Muddati yaqin: '} {b.productName}
                        </div>
                        <div className="text-[10px] opacity-80">
                          Partiya: {b.batchNumber} • Qoldiq: {b.remainingQuantity} dona
                        </div>
                        <div className="text-[10px] font-mono mt-0.5">
                          Yaroqlilik sanasi: {b.expiryDate} ({days <= 0 ? 'Muddati tugagan!' : `${days} kun qoldi`})
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setShowInboundModal(true);
                          setInboundMethod('barcode');
                        }}
                        className="px-2.5 py-1 bg-white border rounded-xl text-[11px] font-bold shadow-xs cursor-pointer shrink-0"
                      >
                        Yangilash
                      </button>
                    </div>
                  );
                })}

              {/* Low stock alerts */}
              {stockProducts
                .filter((p) => p.stockStatus === 'danger')
                .map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-2xl border bg-red-50 border-red-200 text-red-900 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-xs">
                        🔴 Kam qolgan: {p.name}
                      </div>
                      <div className="text-[10px] text-red-700">
                        Omborda atigi {p.stockQuantity} {p.unit} qoldi
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setShowInboundModal(true);
                        setInboundMethod('barcode');
                        setScannedBarcode(p.barcode || '');
                      }}
                      className="px-2.5 py-1 bg-red-600 text-white rounded-xl text-[11px] font-bold cursor-pointer shrink-0"
                    >
                      Kirim qilish
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}
          </>
        )}
      </main>

      {/* ======================================================== */}
      {/* MODAL 1: KUNLIK SAVDO VA KASSA MODALI (TWO-STEP)         */}
      {/* ======================================================== */}
      <DailySaleModal
        isOpen={showDailySaleModal}
        onClose={() => {
          setShowDailySaleModal(false);
          setEditingSale(null);
        }}
        onSaved={loadData}
        editingSale={editingSale}
        branches={branches}
        employees={employees}
        isSuperAdmin={isSuperAdmin}
        currentUserName={adminSessionUser?.name || effectiveTgUsername || 'Admin'}
        products={db.getProducts()}
        showToast={showToast}
      />

      {/* MODAL: AUDIT LOGLARI VA TARIX                           */}
      <DailySaleAuditModal
        isOpen={showAuditModal}
        onClose={() => {
          setShowAuditModal(false);
          setSelectedAuditSale(null);
        }}
        sale={selectedAuditSale}
      />

      {/* MODAL: TAHLIL VA GRAFIKLAR                              */}
      <DailySaleAnalyticsModal
        isOpen={showAnalyticsModal}
        onClose={() => setShowAnalyticsModal(false)}
      />

      {/* ======================================================== */}
      {/* MODAL 2: TOVAR KIRIMI (PROFESSIONAL 3-IN-1 INVENTORY)   */}
      {/* ======================================================== */}
      <ProfessionalInboundModal
        isOpen={showInboundModal}
        onClose={() => {
          setShowInboundModal(false);
          loadData();
        }}
        showToast={showToast}
        onSuccess={() => {
          loadData();
        }}
        initialMethod={inboundMethod}
      />

      {/* ======================================================== */}
      {/* MODAL: KUNLIK HISOBOT & FIRMALAR HISOB-KITOBI           */}
      {/* ======================================================== */}
      <DailyReportModal
        isOpen={showDailyReportModal}
        onClose={() => setShowDailyReportModal(false)}
        showToast={showToast}
      />

      {/* ======================================================== */}
      {/* MODAL 4: ADMIN QO‘SHISH                                  */}
      {/* ======================================================== */}
      {showAdminAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-5 max-w-md w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <h3 className="font-heading font-black text-sm text-stone-900 flex items-center gap-1.5">
                <Crown className="w-4 h-4 text-amber-500" />
                <span>Yangi Admin / Xodim qo‘shish</span>
              </h3>
              <button
                onClick={() => setShowAdminAddModal(false)}
                className="p-1 text-stone-400 hover:text-stone-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCreateAdmin();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                  Telegram User ID (Raqamli ID) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Telegram User ID raqamini kiriting"
                  value={newAdminTgId}
                  onChange={(e) => setNewAdminTgId(e.target.value)}
                  className="sahar-form-input w-full px-3 py-2 bg-white border border-[#D1D5DB] rounded-xl text-xs font-mono font-bold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B]"
                  style={{ color: '#111827', backgroundColor: '#FFFFFF', WebkitTextFillColor: '#111827' }}
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                  Ism va Familiya *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: Jasurbek Omonov"
                  value={newAdminName}
                  onChange={(e) => setNewAdminName(e.target.value)}
                  className="sahar-form-input w-full px-3 py-2 bg-white border border-[#D1D5DB] rounded-xl text-xs font-semibold text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#F59E0B]"
                  style={{ color: '#111827', backgroundColor: '#FFFFFF', WebkitTextFillColor: '#111827' }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Telefon
                  </label>
                  <input
                    type="text"
                    value={newAdminPhone}
                    onChange={(e) => setNewAdminPhone(e.target.value)}
                    className="sahar-form-input w-full px-3 py-2 bg-white border border-[#D1D5DB] rounded-xl text-xs font-mono text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none"
                    style={{ color: '#111827', backgroundColor: '#FFFFFF', WebkitTextFillColor: '#111827' }}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                    Rol *
                  </label>
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value as any)}
                    className="sahar-form-input w-full px-3 py-2 bg-white border border-[#D1D5DB] rounded-xl text-xs font-bold text-[#111827] focus:outline-none"
                    style={{ color: '#111827', backgroundColor: '#FFFFFF', WebkitTextFillColor: '#111827' }}
                  >
                    <option value="manager">Manager</option>
                    <option value="operator">Operator</option>
                    <option value="omborchi">Omborchi</option>
                    <option value="kassir">Kassir</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                  Filial
                </label>
                <select
                  value={newAdminBranch}
                  onChange={(e) => setNewAdminBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Permissions checkboxes */}
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1.5">
                  Ruxsatlar (Permissions)
                </label>
                <div className="space-y-1.5 bg-stone-50 p-2.5 rounded-2xl border border-stone-200 text-xs">
                  {[
                    { id: 'orders.view', label: 'Buyurtmalarni ko‘rish' },
                    { id: 'orders.status', label: 'Buyurtma holatini o‘zgartirish' },
                    { id: 'catalog.view', label: 'Katalog va tovarlarni ko‘rish' },
                    { id: 'catalog.edit', label: 'Tovarlarni tahrirlash va kirim' },
                    { id: 'analytics.view', label: 'Statistika ko‘rish' },
                  ].map((perm) => (
                    <label key={perm.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newAdminPermissions.includes(perm.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setNewAdminPermissions([...newAdminPermissions, perm.id]);
                          } else {
                            setNewAdminPermissions(newAdminPermissions.filter((p) => p !== perm.id));
                          }
                        }}
                        className="rounded text-amber-600 focus:ring-amber-500"
                      />
                      <span className="text-stone-700">{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAdminAddModal(false)}
                  className="px-4 py-2 bg-stone-100 text-stone-600 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={adminSaving}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black cursor-pointer shadow-sm flex items-center gap-1.5"
                >
                  {adminSaving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Qo‘shish</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 5: PARTIYA / BATCH KO‘RISH MODALI                 */}
      {/* ======================================================== */}
      {selectedProductForBatches && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-3xl p-5 max-w-md w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <div>
                <h3 className="font-heading font-black text-sm text-stone-900">
                  📦 Partiyalar tarixi (Batch Control)
                </h3>
                <div className="text-[11px] text-stone-500">
                  Mahsulot partiyalari va yaroqlilik muddatlari
                </div>
              </div>
              <button
                onClick={() => setSelectedProductForBatches(null)}
                className="p-1 text-stone-400 hover:text-stone-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {batches.filter((b) => b.productId === selectedProductForBatches).length === 0 ? (
                <div className="text-stone-400 text-xs text-center py-6">
                  Ushbu tovar uchun alohida partiyalar topilmadi
                </div>
              ) : (
                batches
                  .filter((b) => b.productId === selectedProductForBatches)
                  .map((b) => {
                    const days = Math.ceil((new Date(b.expiryDate).getTime() - Date.now()) / (1000 * 3600 * 24));
                    return (
                      <div key={b.id} className="p-3 bg-stone-50 rounded-2xl border border-stone-200 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-stone-900 font-mono">
                            {b.batchNumber}
                          </span>
                          <span className="px-2 py-0.5 bg-white border border-stone-200 rounded-full font-black text-stone-800">
                            {b.remainingQuantity} dona
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-500">
                          Kelgan: {b.arrivalDate} • Filial: {b.branch}
                        </div>
                        <div className="text-[11px] font-mono">
                          Yaroqlilik: <b className={days <= 30 ? 'text-amber-600' : 'text-emerald-700'}>{b.expiryDate}</b> ({days} kun qoldi)
                        </div>
                        {b.costPrice > 0 && (
                          <div className="text-[10px] text-stone-400">
                            Kelish narxi: {b.costPrice.toLocaleString()} so‘m
                          </div>
                        )}
                      </div>
                    );
                  })
              )}
            </div>

            <div className="pt-2 text-right">
              <button
                type="button"
                onClick={() => setSelectedProductForBatches(null)}
                className="px-4 py-2 bg-stone-100 text-stone-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK CAMERA SCANNER FOR STOCK VERIFICATION */}
      <UniversalBarcodeScannerModal
        isOpen={isQuickScanOpen}
        onClose={() => setIsQuickScanOpen(false)}
        mode="check"
        title="📷 Mahsulot shtrix-kodini skanerlash"
        subtitle="Ombor tovarini qidirish uchun kamerani shtrix-kodga to‘g‘rilang"
        onScan={(barcode) => {
          setStockSearchQuery(barcode);
          setIsQuickScanOpen(false);
          showToast(`Shtrix-kod skaner qilindi: ${barcode}`, 'success');
        }}
      />

      {/* ======================================================== */}
      {/* BOTTOM NAVIGATION (COMMAND CENTER BOTTOM BAR)            */}
      {/* ======================================================== */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-stone-200 py-1.5 px-3 shadow-lg">
        <div className="max-w-md mx-auto grid grid-cols-5 gap-1 text-center">
          {/* 1. Boshqaruv (Overview) */}
          <button
            type="button"
            onClick={() => {
              setHeaderNavTab('dashboard');
              setActiveTab('overview');
            }}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer ${
              headerNavTab === 'dashboard' && activeTab === 'overview'
                ? 'text-red-600 font-bold'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Home className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Bosh sahifa</span>
          </button>

          {/* 2. Buyurtmalar */}
          <button
            type="button"
            onClick={() => {
              setHeaderNavTab('dashboard');
              setActiveTab('orders');
            }}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer relative ${
              headerNavTab === 'dashboard' && activeTab === 'orders'
                ? 'text-red-600 font-bold'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            {(stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0) > 0 && (
              <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-red-500" />
            )}
            <Package className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Buyurtmalar</span>
          </button>

          {/* 3. Qoldiq / Tovarlar */}
          <button
            type="button"
            onClick={() => {
              setHeaderNavTab('dashboard');
              setActiveTab('stock');
            }}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer relative ${
              headerNavTab === 'dashboard' && activeTab === 'stock'
                ? 'text-red-600 font-bold'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            {(stats?.lowStockCount || 0) > 0 && (
              <span className="absolute top-1 right-2 w-2 h-2 rounded-full bg-amber-500" />
            )}
            <ShoppingCart className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Qoldiq</span>
          </button>

          {/* 4. Kassa / POS */}
          <button
            type="button"
            onClick={() => {
              setHeaderNavTab('dashboard');
              setActiveTab('cashback_pos');
            }}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer ${
              headerNavTab === 'dashboard' && activeTab === 'cashback_pos'
                ? 'text-red-600 font-bold'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Coins className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Kassa</span>
          </button>

          {/* 5. Mijozlar */}
          <button
            type="button"
            onClick={() => {
              setHeaderNavTab('dashboard');
              setActiveTab('customers');
            }}
            className={`py-1.5 px-1 rounded-xl flex flex-col items-center justify-center transition-all cursor-pointer ${
              headerNavTab === 'dashboard' && activeTab === 'customers'
                ? 'text-red-600 font-bold'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Users className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Mijozlar</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
