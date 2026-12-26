import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Shield,
  Crown,
  Lock,
  Package,
  Users,
  ShoppingBag,
  FolderTree,
  Gift,
  BarChart3,
  MessageSquare,
  AlertTriangle,
  Activity,
  Plus,
  Search,
  RefreshCw,
  Eye,
  CheckCircle2,
  Clock,
  Truck,
  XCircle,
  Phone,
  Send,
  Database,
  Sliders,
  DollarSign,
  TrendingUp,
  MapPin,
  ExternalLink,
  Edit2,
  Trash2,
  ArrowRight,
  Server,
  Zap,
  Tag,
  Ticket,
  Coins,
  Radio,
  Bell,
  Globe,
  Headphones,
  FileText,
  CreditCard,
  Key,
  ChevronLeft,
  Bot,
  Archive,
  RotateCcw,
  EyeOff,
  Banknote,
} from 'lucide-react';
import { adminService, AdminDashboardStats, EnrichedCustomer, SystemHealthReport } from '../../services/adminService';
import { db } from '../../services/database';
import { Order, Product, Category, SupportTicket, UnitType, AdminUser, isSuperAdminIdentity } from '../../types';
import { AdminTeamTab } from './AdminTeamTab';
import { AdminBonusTab } from './AdminBonusTab';
import { AdminDeliverySettingsTab } from './AdminDeliverySettingsTab';
import { AdminCouriersTab } from './AdminCouriersTab';
import { AdminSystemSettingsTab } from './AdminSystemSettingsTab';
import { BusinessAnalyticsDashboard } from './BusinessAnalyticsDashboard';
import { AdminFinanceDashboard } from './finance/AdminFinanceDashboard';
import { DailyExpensesWorkspace } from './expenses/DailyExpensesWorkspace';
import { DailyCashWorkspace } from './daily-cash/DailyCashWorkspace';
import { AdminAiChat } from './AdminAiChat';
import { AdminRolesTab } from './AdminRolesTab';
import { AdminPromoVouchersTab } from './AdminPromoVouchersTab';
import { AdminNotificationsTab } from './AdminNotificationsTab';
import { AdminAuditLogsTab } from './AdminAuditLogsTab';
import { AdminSecurityTab } from './AdminSecurityTab';
import { AdminLocationsTab } from './AdminLocationsTab';
import { AdminLanguagesTab } from './AdminLanguagesTab';
import { AdminOperatorsTab } from './AdminOperatorsTab';
import { AdminPaymentsTab } from './AdminPaymentsTab';

// Super Admin Engine v3.0 Components
import { GlobalFilterState } from '../../services/superAdminEngineService';
import { SuperEngineDashboard } from './super-engine/SuperEngineDashboard';
import { SuperEngineSalesAnalytics } from './super-engine/SuperEngineSalesAnalytics';
import { SuperEngineAverageCheck } from './super-engine/SuperEngineAverageCheck';
import { SuperEngineProductAnalytics } from './super-engine/SuperEngineProductAnalytics';
import { SuperEngineSearchAnalytics } from './super-engine/SuperEngineSearchAnalytics';
import { SuperEngineCartAndViews } from './super-engine/SuperEngineCartAndViews';
import { SuperEngineInventoryControl } from './super-engine/SuperEngineInventoryControl';
import { SuperEngineCustomerAnalytics } from './super-engine/SuperEngineCustomerAnalytics';
import { SuperEngineVisitorTraffic } from './super-engine/SuperEngineVisitorTraffic';
import { SuperEngineOrderDelivery } from './super-engine/SuperEngineOrderDelivery';
import { SuperEnginePeakHours } from './super-engine/SuperEnginePeakHours';
import { SuperEnginePromosAndBonuses } from './super-engine/SuperEnginePromosAndBonuses';
import { SuperEngineAlertsAndAnomalies } from './super-engine/SuperEngineAlertsAndAnomalies';
import { SuperEngineReportCenter } from './super-engine/SuperEngineReportCenter';
import { SuperEngineSystemStatus } from './super-engine/SuperEngineSystemStatus';

interface SuperAdminControlCenterProps {
  onSwitchToCustomerView?: () => void;
}

export type AdminTab =
  | 'overview'
  | 'daily_cash'
  | 'daily_expenses'
  | 'finance'
  | 'sales'
  | 'product_analytics'
  | 'search_analytics'
  | 'cart_views'
  | 'inventory'
  | 'customer_analytics'
  | 'peak_hours'
  | 'reports'
  | 'alerts'
  | 'customers'
  | 'admins'
  | 'roles'
  | 'products'
  | 'orders'
  | 'promocodes'
  | 'bonuses'
  | 'vouchers'
  | 'delivery'
  | 'couriers'
  | 'addresses'
  | 'notifications'
  | 'notification_settings'
  | 'analytics'
  | 'sahar_ai'
  | 'settings'
  | 'languages'
  | 'operators'
  | 'security'
  | 'audit'
  | 'payments'
  | 'categories'
  | 'support'
  | 'health';

export const SuperAdminControlCenter: React.FC<SuperAdminControlCenterProps> = ({
  onSwitchToCustomerView,
}) => {
  // Strict RBAC Guard: Cashier or non-admin cannot access Admin Engine
  const adminSession = db.getSettings()?.adminSession;
  const sessionUser = adminSession?.user;
  const sessionRole = (sessionUser?.role || '').toLowerCase().trim();
  const isSuper =
    sessionRole === 'super_admin' ||
    isSuperAdminIdentity({ telegramId: sessionUser?.telegram_id, username: sessionUser?.username });
  const isAdminUser = isSuper || sessionRole === 'admin' || sessionRole === 'branch_manager' || sessionRole === 'manager';
  const isForbiddenRole = !isAdminUser || sessionRole === 'cashier' || sessionRole === 'kassir';

  if (isForbiddenRole) {
    return (
      <div className="min-h-screen bg-stone-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-3xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500 mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-1 max-w-md">
          <h1 className="text-lg font-black text-red-400 font-heading">403 Forbidden — Ruxsat Cheklangan</h1>
          <p className="text-xs text-stone-400 leading-relaxed">
            Admin Engine faqat Bosh Administrator (Super Admin) va Administratorlar uchun ruxsat etilgan. Kassir (CASHIER) roli ushbu bo‘limga kira olmaydi.
          </p>
        </div>
        {onSwitchToCustomerView && (
          <button
            type="button"
            onClick={onSwitchToCustomerView}
            className="px-4 py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            Orqaga qaytish
          </button>
        )}
      </div>
    );
  }

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [engineFilter, setEngineFilter] = useState<GlobalFilterState>({
    period: 'today',
    topLimit: 10,
    categoryId: 'ALL',
    deliveryType: 'all',
  });
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<EnrichedCustomer[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>(() => db.getAdmins());
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [healthReport, setHealthReport] = useState<SystemHealthReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Orders Tab filters
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('ALL');
  const [orderSearchQuery, setOrderSearchQuery] = useState<string>('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Customers Tab filters
  const [customerSearchQuery, setCustomerSearchQuery] = useState<string>('');
  const [selectedCustomer, setSelectedCustomer] = useState<EnrichedCustomer | null>(null);

  // Products Tab filters & modals
  const [productSearchQuery, setProductSearchQuery] = useState<string>('');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('ALL');
  const [showProductModal, setShowProductModal] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productFormData, setProductFormData] = useState({
    name_uz: '',
    name_ru: '',
    price: '',
    old_price: '',
    cost_price: '',
    category_id: '',
    unit: 'dona' as UnitType,
    stock_quantity: '100',
    image: '',
    is_available: true,
    is_popular: false,
    description_uz: '',
  });

  // Support phone state
  const [supportPhone, setSupportPhone] = useState<string>(() => db.getSystemSettings()?.support_phone || '');
  const [supportPhoneSaved, setSupportPhoneSaved] = useState<boolean>(false);

  // Manual bonus grant modal
  const [showBonusModal, setShowBonusModal] = useState<boolean>(false);
  const [bonusTargetCustomer, setBonusTargetCustomer] = useState<string>('');
  const [bonusAmount, setBonusAmount] = useState<string>('15000');
  const [bonusReason, setBonusReason] = useState<string>('Super Admin maxsus sovg‘asi');

  // Load all data
  const loadAllData = async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const [
        loadedStats,
        loadedOrders,
        loadedCustomers,
        loadedTickets,
        loadedHealth,
      ] = await Promise.all([
        adminService.fetchAuthoritativeStats(),
        adminService.fetchOrders(),
        adminService.fetchCustomers(),
        adminService.fetchSupportTickets(),
        adminService.fetchSystemHealth(),
      ]);

      setStats(loadedStats);
      setOrders(loadedOrders);
      setCustomers(loadedCustomers);
      setAdmins(db.getAdmins());
      setProducts(db.getProducts());
      setCategories(db.getCategories());
      setSupportTickets(loadedTickets);
      setHealthReport(loadedHealth);

      const sys = db.getSystemSettings();
      if (sys?.support_phone) {
        setSupportPhone(sys.support_phone);
      }
    } catch (err) {
      console.error('Error loading admin data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadAllData();
    const unsub = db.subscribe(() => {
      setAdmins(db.getAdmins());
      setProducts(db.getProducts());
      setCategories(db.getCategories());
    });
    return () => unsub();
  }, []);

  const triggerNotify = (msg: string) => {
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 3500);
  };

  // 1-click status updater
  const handleUpdateOrderStatus = async (orderId: string, newStatus: string) => {
    await adminService.updateOrderStatus(orderId, newStatus, `Super Admin tomonidan ${newStatus} ga o‘tkazildi`);
    triggerNotify(`Buyurtma holati "${newStatus}" ga o‘zgartirildi`);
    loadAllData();
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder({ ...selectedOrder, status: newStatus as any });
    }
  };

  // Toggle in-stock
  const handleToggleProductStock = async (product: Product) => {
    const nextVal = !(product.is_available ?? product.inStock ?? true);
    await adminService.updateProduct(product.id, {
      is_available: nextVal,
      inStock: nextVal,
    });
    triggerNotify(`${product.name_uz || product.nameUz}: ${nextVal ? 'Sotuvda mavjud' : 'Sotuvdan olindi'}`);
    loadAllData();
  };

  // SAHAR.UZ Data Retention Policy: Physical deletion is strictly prohibited (even for Super Admin)!
  // Action safely archives the product (hides from customer catalog, stays in database forever).
  const handleArchiveProduct = async (id: string, name: string) => {
    if (
      confirm(
        `Mahsulot o‘chirilmaydi. U faqat mijozlar katalogidan yashiriladi. Keyinchalik qayta faollashtirish mumkin.\n\n"${name}" mahsulotini arxivlashni tasdiqlaysizmi?`
      )
    ) {
      await adminService.archiveProduct(id);
      triggerNotify(`Mahsulot arxivlandi (katalogdan yashirildi): ${name}`);
      loadAllData();
    }
  };

  const handleRestoreProduct = async (id: string, name: string) => {
    await adminService.restoreProduct(id);
    triggerNotify(`Mahsulot arxivdan muvaffaqiyatli tiklandi: ${name}`);
    loadAllData();
  };

  const handleToggleProductVisibility = async (prod: Product) => {
    const current = prod.customer_visibility || prod.customerVisibility || 'VISIBLE';
    const nextVis = current === 'VISIBLE' ? 'HIDDEN' : 'VISIBLE';
    await adminService.setProductVisibility(prod.id, nextVis);
    triggerNotify(
      `${prod.name_uz || prod.nameUz}: ${
        nextVis === 'VISIBLE' ? 'Mijozlarga ko‘rsatildi' : 'Mijozlardan yashirildi'
      }`
    );
    loadAllData();
  };

  // Open add product modal
  const handleOpenAddProduct = () => {
    setEditingProduct(null);
    setProductFormData({
      name_uz: '',
      name_ru: '',
      price: '',
      old_price: '',
      cost_price: '',
      category_id: categories[0]?.id || '',
      unit: 'dona',
      stock_quantity: '100',
      image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&q=80',
      is_available: true,
      is_popular: false,
      description_uz: '',
    });
    setShowProductModal(true);
  };

  // Open edit product modal
  const handleOpenEditProduct = (prod: Product) => {
    setEditingProduct(prod);
    setProductFormData({
      name_uz: prod.name_uz || prod.nameUz || '',
      name_ru: prod.name_ru || prod.nameRu || '',
      price: String(prod.price || ''),
      old_price: String(prod.old_price || prod.oldPrice || ''),
      cost_price: String(prod.cost_price || prod.costPrice || ''),
      category_id: prod.category_id || prod.categoryId || '',
      unit: prod.unit || 'dona',
      stock_quantity: String(prod.stock_quantity ?? prod.stockQuantity ?? 100),
      image: prod.image || '',
      is_available: prod.is_available ?? prod.inStock ?? true,
      is_popular: prod.is_popular ?? prod.isPopular ?? false,
      description_uz: prod.description_uz || prod.descriptionUz || '',
    });
    setShowProductModal(true);
  };

  // Save product (Add or Edit)
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productFormData.name_uz || !productFormData.price) {
      alert('Mahsulot nomi va narxini kiritish shart!');
      return;
    }

    const payload: Partial<Product> = {
      name_uz: productFormData.name_uz,
      nameUz: productFormData.name_uz,
      name_ru: productFormData.name_ru || productFormData.name_uz,
      nameRu: productFormData.name_ru || productFormData.name_uz,
      price: Number(productFormData.price),
      old_price: productFormData.old_price ? Number(productFormData.old_price) : undefined,
      oldPrice: productFormData.old_price ? Number(productFormData.old_price) : undefined,
      cost_price: productFormData.cost_price ? Number(productFormData.cost_price) : undefined,
      costPrice: productFormData.cost_price ? Number(productFormData.cost_price) : undefined,
      category_id: productFormData.category_id,
      categoryId: productFormData.category_id,
      unit: productFormData.unit,
      stock_quantity: Number(productFormData.stock_quantity) || 0,
      stockQuantity: Number(productFormData.stock_quantity) || 0,
      image: productFormData.image || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&q=80',
      is_available: productFormData.is_available,
      inStock: productFormData.is_available,
      is_popular: productFormData.is_popular,
      isPopular: productFormData.is_popular,
      description_uz: productFormData.description_uz,
      descriptionUz: productFormData.description_uz,
    };

    if (editingProduct) {
      await adminService.updateProduct(editingProduct.id, payload);
      triggerNotify(`Mahsulot yangilandi: ${productFormData.name_uz}`);
    } else {
      await adminService.createProduct(payload);
      triggerNotify(`Yangi mahsulot qo‘shildi: ${productFormData.name_uz}`);
    }

    setShowProductModal(false);
    loadAllData();
  };

  // Save support phone
  const handleSaveSupportPhone = async () => {
    if (!supportPhone.trim()) {
      triggerNotify('Telefon raqami bo‘sh bo‘lishi mumkin emas');
      return;
    }
    try {
      const cleanPhone = supportPhone.trim();
      const res = await adminService.updateSystemSettings({ support_phone: cleanPhone });
      if (res.success) {
        setSupportPhone(cleanPhone);
        setSupportPhoneSaved(true);
        triggerNotify('Mijozlarni qo‘llab-quvvatlash telefon raqami muvaffaqiyatli saqlandi');
        setTimeout(() => setSupportPhoneSaved(false), 3000);
      } else {
        triggerNotify(res.error || 'Sozlamalarni saqlashda xatolik yuz berdi');
      }
    } catch {
      triggerNotify('Xatolik yuz berdi');
    }
  };

  // Grant manual bonus
  const handleGrantBonus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bonusTargetCustomer || !bonusAmount) return;
    const cust = customers.find((c) => c.id === bonusTargetCustomer);
    if (!cust) return;

    const amt = Number(bonusAmount);
    db.insertBonusTransaction({
      customer_id: cust.id,
      telegram_user_id: cust.telegram_user_id,
      amount: amt,
      transaction_type: 'CREDIT',
      source: 'ADMIN_GRANT',
      description: bonusReason || 'Super Admin sovg‘asi',
      status: 'CONFIRMED',
    });

    triggerNotify(`${cust.name} ga ${amt.toLocaleString()} so‘m bonus berildi!`);
    setShowBonusModal(false);
    loadAllData();
  };

  // Trigger instant DB backup
  const handleTriggerBackup = async () => {
    const success = await adminService.triggerDatabaseBackup();
    if (success) {
      triggerNotify('Central DB to‘liq zaxira nusxasi (backup) muvaffaqiyatli saqlandi!');
      loadAllData();
    } else {
      triggerNotify('Zaxira yaratishda xatolik yuz berdi');
    }
  };

  // Filtered orders
  const filteredOrders = orders.filter((o) => {
    const matchStatus = orderStatusFilter === 'ALL' || o.status === orderStatusFilter;
    const matchQ =
      !orderSearchQuery ||
      (o.id && o.id.toLowerCase().includes(orderSearchQuery.toLowerCase())) ||
      (o.order_number && o.order_number.toLowerCase().includes(orderSearchQuery.toLowerCase())) ||
      (o.customer_name && o.customer_name.toLowerCase().includes(orderSearchQuery.toLowerCase())) ||
      (o.customer_phone && o.customer_phone.includes(orderSearchQuery));
    return matchStatus && matchQ;
  });

  // Filtered customers
  const filteredCustomers = customers.filter((c) => {
    if (!customerSearchQuery) return true;
    const q = customerSearchQuery.toLowerCase();
    return (
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.phone && c.phone.includes(q)) ||
      (c.username && c.username.toLowerCase().includes(q)) ||
      (c.telegram_user_id && c.telegram_user_id.includes(q))
    );
  });

  // Filtered products
  const filteredProducts = products.filter((p) => {
    const matchCat =
      productCategoryFilter === 'ALL' ||
      p.category_id === productCategoryFilter ||
      p.categoryId === productCategoryFilter;
    const matchQ =
      !productSearchQuery ||
      (p.name_uz && p.name_uz.toLowerCase().includes(productSearchQuery.toLowerCase())) ||
      (p.nameUz && p.nameUz.toLowerCase().includes(productSearchQuery.toLowerCase())) ||
      (p.name_ru && p.name_ru.toLowerCase().includes(productSearchQuery.toLowerCase()));
    return matchCat && matchQ;
  });

  // Loading state
  if (loading && !stats) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-6 text-white text-center">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mb-4" />
        <h2 className="text-xl font-bold tracking-tight">SAHAR.UZ Boshqaruv Markazi yuklanmoqda...</h2>
        <p className="text-slate-400 text-sm mt-1">Super Admin xavfsizlik autentifikatsiyasi tekshirilmoqda</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-28 font-sans selection:bg-emerald-500 selection:text-white">
      {/* Toast notification */}
      {actionSuccess && (
        <div className="fixed top-4 left-4 right-4 z-50 flex items-center justify-center animate-fade-in pointer-events-none">
          <div className="bg-emerald-600 text-white font-medium text-sm px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        </div>
      )}

      {/* TOP HEADER */}
      <header className="sticky top-0 z-40 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-4 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          {/* Logo & Super Admin badge */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-400 flex items-center justify-center text-white shadow-lg shadow-emerald-950/50 flex-shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-black tracking-wider text-base text-white uppercase">SAHAR.UZ</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  👑 SUPER ADMIN{sessionUser?.telegram_id ? ` (${sessionUser.telegram_id})` : ''}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Admin Control Center • Sahardan arzon narxlar!
              </p>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              onClick={() => loadAllData(true)}
              disabled={refreshing}
              title="Statistikalarni qayta yangilash"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-emerald-400' : ''}`} />
            </button>

            {onSwitchToCustomerView && (
              <button
                onClick={onSwitchToCustomerView}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs font-semibold transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mijoz ko‘rinishi</span>
              </button>
            )}
          </div>
        </div>

        {/* HORIZONTAL SCROLLABLE TAB NAVIGATION */}
        <div className="max-w-7xl mx-auto mt-3 -mb-1 flex gap-1.5 overflow-x-auto pb-1.5 no-scrollbar scroll-smooth">
          {[
            { id: 'overview', label: '👑 Super Engine', icon: Crown },
            { id: 'daily_cash', label: '💰 Kunlik Kassa', icon: Coins },
            { id: 'daily_expenses', label: '💸 Kundalik Xarajatlar', icon: Banknote },
            { id: 'finance', label: '💰 Moliya', icon: Banknote },
            { id: 'analytics', label: '📊 Biznes Analitikasi', icon: BarChart3 },
            { id: 'product_analytics', label: '🛍️ Mahsulot Tahlili', icon: ShoppingBag },
            { id: 'search_analytics', label: '🔍 Qidiruv Intelligence', icon: Search },
            { id: 'inventory', label: '📦 Zaxira & Restock', icon: Package },
            { id: 'customer_analytics', label: '👥 Mijozlar Tahlili', icon: Users },
            { id: 'peak_hours', label: '⏰ Peak Hours (24h)', icon: Clock },
            { id: 'alerts', label: '🚨 Alert Center', icon: AlertTriangle },
            { id: 'health', label: '🟢 24/7 Tizim Holati & Sinov', icon: Activity },
            { id: 'reports', label: '📑 Kunlik Hisobot', icon: FileText },
            { id: 'sahar_ai', label: '🤖 SAHAR AI', icon: Bot },
            { id: 'orders', label: `Buyurtmalar (${orders.length})`, icon: ShoppingBag },
            { id: 'payments', label: '💳 To‘lovlar & Shlyuz', icon: CreditCard },
            { id: 'products', label: `Katalog (${products.length})`, icon: Package },
            { id: 'customers', label: `Mijozlar (${customers.length})`, icon: Users },
            { id: 'admins', label: `Adminlar (${admins.length})`, icon: ShieldCheck },
            { id: 'roles', label: 'Rollar & Huquqlar', icon: Shield },
            { id: 'categories', label: `Kategoriyalar (${categories.length})`, icon: FolderTree },
            { id: 'promocodes', label: 'Promokod & Vaucher', icon: Ticket },
            { id: 'bonuses', label: 'Bonuslar', icon: Gift },
            { id: 'delivery', label: 'Yetkazish', icon: Truck },
            { id: 'couriers', label: '🛵 Kuryerlar Parki', icon: Truck },
            { id: 'addresses', label: 'Zonalar & Manzillar', icon: MapPin },
            { id: 'notifications', label: 'Xabarnomalar', icon: Bell },
            { id: 'operators', label: 'Operatorlar', icon: Headphones },
            { id: 'settings', label: 'Tizim Sozlamalari', icon: Sliders },
            { id: 'languages', label: 'Tillar', icon: Globe },
            { id: 'security', label: 'Xavfsizlik', icon: Lock },
            { id: 'audit', label: 'Audit Jurnali', icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AdminTab)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all flex-shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/20'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white border border-slate-700/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <main className="max-w-7xl mx-auto px-4 pt-4">
        {/* Back breadcrumb for sub-tabs */}
        {activeTab !== 'overview' && (
          <div className="mb-4 flex items-center justify-between">
            <button
              onClick={() => setActiveTab('overview')}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-amber-400" />
              <span>Boshqaruv Markaziga qaytish</span>
            </button>
            <div className="text-xs text-slate-500 font-mono hidden sm:block">
              Super Admin Engine{sessionUser?.telegram_id ? ` • Telegram ID: ${sessionUser.telegram_id}` : ''}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 1: OVERVIEW / BOSHQARUV (SUPER ADMIN ENGINE v3.0)
        ======================================================== */}
        {activeTab === 'overview' && (
          <div className="space-y-6 animate-fade-in">
            {/* SUPER ADMIN ENGINE v3.0 - INTELLIGENCE & KPI CONTROL CENTER */}
            <SuperEngineDashboard
              filter={engineFilter}
              onFilterChange={setEngineFilter}
              onNavigateTab={(tab) => setActiveTab(tab as AdminTab)}
            />

            {/* SUPER ADMIN MANAGEMENT CARDS / MENU (17 MODULES) */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Boshqaruv Bo‘limlari (17 ta modul)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Kerakli bo‘limga o‘tish uchun uning kartasini bosing
                  </p>
                </div>
                <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-xl">
                  Super Admin Exclusive
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {[
                  {
                    id: 'customers',
                    title: '👥 Users',
                    desc: 'Mijozlar bazasi, bloklash, keshbek va buyurtmalar tarixi',
                    badge: `${customers.length} ta foydalanuvchi`,
                    badgeColor: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
                    icon: Users,
                    iconColor: 'text-blue-400',
                  },
                  {
                    id: 'admins',
                    title: '👨‍💼 Adminlar',
                    desc: 'Super Admin, admin va operatorlar jamoasini boshqarish',
                    badge: `${admins.length} ta admin`,
                    badgeColor: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
                    icon: ShieldCheck,
                    iconColor: 'text-purple-400',
                  },
                  {
                    id: 'roles',
                    title: '🛡 Roles & Permissions',
                    desc: 'Ruxsat matritsasi va huquqlar ierarxiyasi',
                    badge: '4 ta daraja',
                    badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
                    icon: Shield,
                    iconColor: 'text-amber-400',
                  },
                  {
                    id: 'products',
                    title: '🛍 Products',
                    desc: 'Mahsulotlar katalogi, narxlar, tannarx va qoldiqlar',
                    badge: `${products.length} ta tovar`,
                    badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                    icon: ShoppingBag,
                    iconColor: 'text-emerald-400',
                  },
                  {
                    id: 'orders',
                    title: '📦 Orders',
                    desc: 'Buyurtmalar oqimi, 1-bosishda holatlarni yangilash',
                    badge: `${orders.length} ta buyurtma`,
                    badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
                    icon: Package,
                    iconColor: 'text-amber-400',
                  },
                  {
                    id: 'promocodes',
                    title: '🎟 Promocodes',
                    desc: 'Chegirma promokodlari generatori va faollashtirish',
                    badge: 'Aksiyalar',
                    badgeColor: 'text-pink-400 bg-pink-500/10 border-pink-500/20',
                    icon: Ticket,
                    iconColor: 'text-pink-400',
                  },
                  {
                    id: 'bonuses',
                    title: '🎁 Bonuses',
                    desc: 'Keshbek stavkalari va mijozlarga shaxsiy bonus ajratish',
                    badge: 'Keshbek & Sovg‘a',
                    badgeColor: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
                    icon: Gift,
                    iconColor: 'text-rose-400',
                  },
                  {
                    id: 'vouchers',
                    title: '💰 Vouchers',
                    desc: 'Shaxsiy va ommaviy sovg‘a vaucherlari emissiyasi',
                    badge: 'Vaucherlar',
                    badgeColor: 'text-teal-400 bg-teal-500/10 border-teal-500/20',
                    icon: Coins,
                    iconColor: 'text-teal-400',
                  },
                  {
                    id: 'delivery',
                    title: '🚚 Delivery',
                    desc: 'Yetkazib berish stavkalari, bepul chegara va vaqt slotlari',
                    badge: 'Toshkent & 30 min',
                    badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                    icon: Truck,
                    iconColor: 'text-emerald-400',
                  },
                  {
                    id: 'addresses',
                    title: '📍 Addresses / Locations',
                    desc: 'Toshkent shahri 12 ta tumani va saqlangan manzillar',
                    badge: '12 ta tuman',
                    badgeColor: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20',
                    icon: MapPin,
                    iconColor: 'text-indigo-400',
                  },
                  {
                    id: 'notifications',
                    title: '🔔 Notifications',
                    desc: 'Barcha yoki alohida mijozga real vaqtda push tarqatish',
                    badge: 'Push & Broadcast',
                    badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
                    icon: Bell,
                    iconColor: 'text-amber-400',
                  },
                  {
                    id: 'finance',
                    title: '💰 Moliya & Kassa',
                    desc: 'Kassa oqimi, sof foyda, tannarx, biznes va oilaviy xarajatlar tahlili',
                    badge: 'Moliya Moduli',
                    badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                    icon: Banknote,
                    iconColor: 'text-emerald-400',
                  },
                  {
                    id: 'analytics',
                    title: '📊 Biznes Analitikasi',
                    desc: 'Savdo, tushum, foyda, xarajatlar va biznes dinamikasini bir joyda tahlil qilish',
                    badge: 'Yagona BI',
                    badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                    icon: BarChart3,
                    iconColor: 'text-emerald-400',
                  },
                  {
                    id: 'sahar_ai',
                    title: '🤖 SAHAR AI',
                    desc: 'Universal biznes yordamchisi: savdo, ombor, foyda tahlili va marketing',
                    badge: 'Universal AI',
                    badgeColor: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
                    icon: Bot,
                    iconColor: 'text-purple-400',
                  },
                  {
                    id: 'settings',
                    title: '⚙️ System Settings',
                    desc: 'Mini App ish vaqti, texnik tanaffus va ma’lumotlar bazasi zaxirasi',
                    badge: 'Konfiguratsiya',
                    badgeColor: 'text-slate-300 bg-slate-800 border-slate-700',
                    icon: Sliders,
                    iconColor: 'text-slate-300',
                  },
                  {
                    id: 'languages',
                    title: '🌐 Languages',
                    desc: 'O‘zbekcha va Ruscha lokalizatsiya va matnlar lug‘ati',
                    badge: 'UZ / RU',
                    badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
                    icon: Globe,
                    iconColor: 'text-emerald-400',
                  },
                  {
                    id: 'operators',
                    title: '📞 Operators',
                    desc: 'Call-center operatorlari va foydalanuvchilar murojaatlari',
                    badge: `${admins.filter((a) => a.role === 'operator' || a.role === 'admin' || a.role === 'super_admin').length} operator`,
                    badgeColor: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
                    icon: Headphones,
                    iconColor: 'text-sky-400',
                  },
                  {
                    id: 'security',
                    title: '🔐 Security',
                    desc: 'Super Admin eksklyuziv himoyasi va sessiya shifrlash',
                    badge: 'RBAC Himoya',
                    badgeColor: 'text-amber-400 bg-amber-500/20 border-amber-500/30 font-mono',
                    icon: Lock,
                    iconColor: 'text-amber-400',
                  },
                  {
                    id: 'audit',
                    title: '📝 Audit Logs',
                    desc: 'Tizimdagi har bir admin harakatining to‘liq tekshiruv jurnali',
                    badge: 'Xavfsizlik audit',
                    badgeColor: 'text-slate-300 bg-slate-800 border-slate-700',
                    icon: FileText,
                    iconColor: 'text-slate-300',
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      onClick={() => setActiveTab(card.id as AdminTab)}
                      className="bg-slate-900 hover:bg-slate-800/90 border border-slate-800 hover:border-slate-700 p-4 rounded-2xl text-left transition-all group flex flex-col justify-between gap-3 cursor-pointer shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2 w-full">
                        <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                          <Icon className={`w-5 h-5 ${card.iconColor}`} />
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${card.badgeColor}`}>
                          {card.badge}
                        </span>
                      </div>

                      <div>
                        <h4 className="font-bold text-sm text-white group-hover:text-amber-300 transition-colors">
                          {card.title}
                        </h4>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400 group-hover:text-white font-medium">
                        <span>Ochish</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SECONDARY METRICS GRID */}
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Batafsil Tizim Ko‘rsatkichlari (Real Ma’lumotlar)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                <div className="bg-slate-900 border border-slate-800/60 p-3 rounded-xl">
                  <div className="text-[11px] text-slate-400">Jami tushum</div>
                  <div className="text-sm font-bold text-white mt-0.5 truncate">
                    {(stats.totalSalesAmount || 0).toLocaleString()} so‘m
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800/60 p-3 rounded-xl">
                  <div className="text-[11px] text-slate-400">O‘rtacha chek (AOV)</div>
                  <div className="text-sm font-bold text-white mt-0.5 truncate">
                    {(stats.averageOrderValue || 0).toLocaleString()} so‘m
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800/60 p-3 rounded-xl">
                  <div className="text-[11px] text-slate-400">Kutilayotgan (Yangi)</div>
                  <div className="text-sm font-bold text-amber-400 mt-0.5">
                    {stats.pendingOrdersCount || 0} ta
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800/60 p-3 rounded-xl">
                  <div className="text-[11px] text-slate-400">Bajarilgan</div>
                  <div className="text-sm font-bold text-emerald-400 mt-0.5">
                    {stats.completedOrdersCount || 0} ta
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800/60 p-3 rounded-xl">
                  <div className="text-[11px] text-slate-400">Bekor qilingan</div>
                  <div className="text-sm font-bold text-rose-400 mt-0.5">
                    {stats.cancelledOrdersCount || 0} ta
                  </div>
                </div>

                <div className="bg-slate-900 border border-slate-800/60 p-3 rounded-xl">
                  <div className="text-[11px] text-slate-400">Kam qolgan tovarlar</div>
                  <div className="text-sm font-bold text-orange-400 mt-0.5">
                    {stats.lowStockProductsCount || 0} ta
                  </div>
                </div>
              </div>
            </div>

            {/* QUICK ACTIONS BAR */}
            <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Tezkor Super Admin Harakatlari
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  onClick={handleOpenAddProduct}
                  className="flex items-center justify-center gap-2 p-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Yangi mahsulot</span>
                </button>

                <button
                  onClick={() => {
                    setActiveTab('orders');
                    setOrderStatusFilter('Yangi');
                  }}
                  className="flex items-center justify-center gap-2 p-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition-colors border border-slate-700"
                >
                  <Package className="w-4 h-4 text-amber-400" />
                  <span>Yangi buyurtmalar</span>
                </button>

                <button
                  onClick={handleTriggerBackup}
                  className="flex items-center justify-center gap-2 p-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition-colors border border-slate-700"
                >
                  <Database className="w-4 h-4 text-teal-400" />
                  <span>Zaxira nusxa (Backup)</span>
                </button>

                <button
                  onClick={() => {
                    setShowBonusModal(true);
                  }}
                  className="flex items-center justify-center gap-2 p-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition-colors border border-slate-700"
                >
                  <Gift className="w-4 h-4 text-pink-400" />
                  <span>Bonus ajratish</span>
                </button>
              </div>
            </div>

            {/* RECENT ORDERS TABLE */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Oxirgi Buyurtmalar (Eng yangilari)
                </h3>
                <button
                  onClick={() => setActiveTab('orders')}
                  className="text-xs text-emerald-400 hover:underline flex items-center gap-1 font-medium"
                >
                  Barchasini ko‘rish <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              {orders.length === 0 ? (
                <div className="p-6 text-center text-slate-500 text-xs">Hozircha buyurtmalar yo‘q</div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {orders.slice(0, 5).map((order) => (
                    <div key={order.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">#{order.order_number || order.id.slice(-6)}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              order.status === 'Yangi'
                                ? 'bg-amber-500/20 text-amber-300'
                                : order.status === 'Yetkazildi'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : order.status === 'Bekor qilindi'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-blue-500/20 text-blue-300'
                            }`}
                          >
                            {order.status}
                          </span>
                        </div>
                        <p className="text-slate-400 mt-0.5 truncate">
                          {order.customer_name || 'Mijoz'} • {order.customer_phone || 'Telefon yo‘q'}
                        </p>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <div className="font-bold text-emerald-400">
                          {(order.total || 0).toLocaleString()} so‘m
                        </div>
                        <button
                          onClick={() => {
                            setSelectedOrder(order);
                            setActiveTab('orders');
                          }}
                          className="text-[11px] text-slate-400 hover:text-white underline mt-0.5"
                        >
                          Batafsil
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================
            SUPER ADMIN ENGINE v3.0 SPECIALIZED INTELLIGENCE TABS
        ======================================================== */}
        {activeTab === 'sales' && (
          <div className="space-y-4 animate-fade-in">
            <BusinessAnalyticsDashboard />
          </div>
        )}

        {activeTab === 'product_analytics' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineProductAnalytics
              filter={engineFilter}
              onFilterChange={setEngineFilter}
            />
          </div>
        )}

        {activeTab === 'search_analytics' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineSearchAnalytics
              filter={engineFilter}
              onFilterChange={setEngineFilter}
            />
          </div>
        )}

        {activeTab === 'cart_views' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineCartAndViews
              filter={engineFilter}
              onFilterChange={setEngineFilter}
            />
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineInventoryControl />
          </div>
        )}

        {activeTab === 'customer_analytics' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineCustomerAnalytics
              filter={engineFilter}
              onFilterChange={setEngineFilter}
            />
          </div>
        )}

        {activeTab === 'peak_hours' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEnginePeakHours />
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineReportCenter />
          </div>
        )}

        {activeTab === 'alerts' && (
          <div className="space-y-4 animate-fade-in">
            <SuperEngineAlertsAndAnomalies
              onNavigateTab={(t) => setActiveTab(t as AdminTab)}
            />
          </div>
        )}

        {/* ========================================================
            TAB 2: ORDERS MANAGEMENT
        ======================================================== */}
        {activeTab === 'orders' && (
          <div className="space-y-4 animate-fade-in">
            {/* Search & Filter Bar */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buyurtma ID, mijoz ismi yoki telefon bo‘yicha qidirish..."
                  value={orderSearchQuery}
                  onChange={(e) => setOrderSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Status Filters */}
              <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {[
                  { id: 'ALL', label: 'Barchasi' },
                  { id: 'Yangi', label: 'Yangi' },
                  { id: 'Qabul qilingan', label: 'Qabul qilingan' },
                  { id: 'Tayyorlanmoqda', label: 'Tayyorlanmoqda' },
                  { id: 'Yetkazib berilmoqda', label: 'Yetkazilmoqda' },
                  { id: 'Yetkazildi', label: 'Yetkazildi' },
                  { id: 'Bekor qilindi', label: 'Bekor qilindi' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setOrderStatusFilter(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex-shrink-0 ${
                      orderStatusFilter === st.id
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Orders List */}
            {filteredOrders.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-400 text-sm">
                Bunday buyurtma topilmadi
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const addr = typeof order.delivery_address === 'string' ? order.delivery_address : order.delivery_address?.address || 'Manzil ko‘rsatilmagan';
                  return (
                    <div
                      key={order.id}
                      className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm hover:border-slate-700 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3 mb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-white text-sm">
                              #{order.order_number || order.id.slice(-6)}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                order.status === 'Yangi'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                  : order.status === 'Yetkazildi'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : order.status === 'Bekor qilindi'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                  : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              }`}
                            >
                              {order.status}
                            </span>
                          </div>
                          <p className="text-slate-400 text-[11px] mt-0.5">
                            {order.created_at ? new Date(order.created_at).toLocaleString('uz-UZ') : 'Yaqinda'}
                          </p>
                        </div>

                        <div className="text-left sm:text-right">
                          <div className="text-base font-black text-emerald-400">
                            {(order.total || 0).toLocaleString()} so‘m
                          </div>
                          <div className="text-[11px] text-slate-400">
                            To‘lov: {order.payment_method || 'Naqd pul'}
                          </div>
                        </div>
                      </div>

                      {/* Customer & Address Details */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs mb-3">
                        <div className="flex items-center gap-2 text-slate-300">
                          <Users className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          <span className="font-semibold">{order.customer_name || 'Mijoz'}</span>
                          {order.customer_phone && (
                            <a
                              href={`tel:${order.customer_phone}`}
                              className="text-emerald-400 hover:underline flex items-center gap-1"
                            >
                              <Phone className="w-3 h-3" />
                              {order.customer_phone}
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                          <span className="truncate">{addr}</span>
                        </div>
                      </div>

                      {/* Items Preview */}
                      {order.items && order.items.length > 0 && (
                        <div className="bg-slate-950/60 rounded-xl p-2.5 mb-3 text-xs space-y-1">
                          {order.items.map((item, idx) => (
                            <div key={idx} className="flex justify-between text-slate-300 text-[11px]">
                              <span>
                                {item.product_name || item.name || 'Mahsulot'} × {item.quantity}
                              </span>
                              <span className="font-medium text-slate-200">
                                {((item.price || 0) * (item.quantity || 1)).toLocaleString()} so‘m
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* 1-Click Status Transitions for Super Admin */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] text-slate-400 mr-1">Holatni o‘zgartirish:</span>
                        {order.status !== 'Qabul qilingan' && order.status !== 'Yetkazildi' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'Qabul qilingan')}
                            className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/40 text-blue-300 text-[11px] font-medium border border-blue-500/30"
                          >
                            Qabul qilish
                          </button>
                        )}
                        {order.status !== 'Tayyorlanmoqda' && order.status !== 'Yetkazildi' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'Tayyorlanmoqda')}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 text-[11px] font-medium border border-indigo-500/30"
                          >
                            Tayyorlanmoqda
                          </button>
                        )}
                        {order.status !== 'Yetkazib berilmoqda' && order.status !== 'Yetkazildi' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'Yetkazib berilmoqda')}
                            className="px-2.5 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600/40 text-amber-300 text-[11px] font-medium border border-amber-500/30"
                          >
                            Yetkazishga berish
                          </button>
                        )}
                        {order.status !== 'Yetkazildi' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'Yetkazildi')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                          >
                            Yetkazildi (Bajarildi)
                          </button>
                        )}
                        {order.status !== 'Bekor qilindi' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'Bekor qilindi')}
                            className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 text-[11px] font-medium border border-rose-500/30"
                          >
                            Bekor qilish
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB 3: CUSTOMERS DIRECTORY
        ======================================================== */}
        {activeTab === 'customers' && (
          <div className="space-y-4 animate-fade-in">
            {/* Search */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Mijoz ismi, telefon raqami, username yoki Telegram ID..."
                  value={customerSearchQuery}
                  onChange={(e) => setCustomerSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Customers Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredCustomers.map((customer) => (
                <div
                  key={customer.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-slate-800 to-slate-700 border border-slate-600 flex items-center justify-center text-sm font-bold text-emerald-400">
                        {(customer.name || 'M')[0].toUpperCase()}
                      </div>
                      <div>
                        <h4 className="font-bold text-white text-sm flex items-center gap-1.5">
                          {customer.name}
                          {isSuperAdminIdentity({ telegramId: customer.telegram_user_id, username: customer.username }) && (
                            <span className="text-[10px] bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded font-semibold">
                              Super Admin
                            </span>
                          )}
                        </h4>
                        <div className="text-[11px] text-slate-400">
                          {customer.phone || 'Telefon kiritilmagan'}
                        </div>
                        {customer.telegram_user_id && (
                          <div className="text-[10px] text-slate-500">
                            TG ID: <span className="font-mono text-slate-400">{customer.telegram_user_id}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-xs font-bold text-emerald-400">
                        {(customer.totalSpent || 0).toLocaleString()} so‘m
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {customer.ordersCount || 0} ta buyurtma
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                    <span className="text-slate-400">
                      Bonus: <strong className="text-white">{customer.bonusBalance || 0} ball</strong>
                    </span>
                    <button
                      onClick={() => {
                        setBonusTargetCustomer(customer.id);
                        setShowBonusModal(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-semibold"
                    >
                      + Bonus berish
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 4: PRODUCTS CATALOG MANAGEMENT
        ======================================================== */}
        {activeTab === 'products' && (
          <div className="space-y-4 animate-fade-in">
            {/* Header + Add Product */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="flex gap-2 flex-1">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Mahsulot qidirish (nomi bo‘yicha)..."
                    value={productSearchQuery}
                    onChange={(e) => setProductSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <select
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="ALL">Barcha toifalar</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_uz || c.nameUz || c.id}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={handleOpenAddProduct}
                className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi mahsulot qo‘shish</span>
              </button>
            </div>

            {/* Data Retention Banner (Requirement 7 & 20) */}
            <div className="p-3 rounded-xl bg-slate-900 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-slate-300">
                  <strong className="text-white">SAHAR.UZ Data Retention Policy:</strong> Mahsulotlar va ma'lumotlarni fizik o‘chirish qat'iy taqiqlangan. Super Admin mahsulotlarni arxivlaydi, tiklaydi yoki mijozlardan yashiradi.
                </span>
              </div>
              <span className="text-[11px] text-emerald-400 font-bold px-2 py-0.5 bg-emerald-500/10 rounded-md shrink-0">
                🛡️ Physical Delete = Blocked
              </span>
            </div>

            {/* Products Table / Cards */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="divide-y divide-slate-800">
                {filteredProducts.map((prod) => {
                  const isArchived = prod.lifecycle_status === 'ARCHIVED' || prod.status === 'archived';
                  const isHidden = prod.customer_visibility === 'HIDDEN' || prod.customerVisibility === 'HIDDEN';
                  const stock = prod.stock_quantity ?? prod.stockQuantity ?? 0;
                  const isAvailable = (prod.is_available ?? prod.inStock ?? true) && stock > 0 && !isArchived;
                  const cat = categories.find((c) => c.id === prod.category_id || c.id === prod.categoryId);
                  const pName = prod.name_uz || prod.nameUz || 'Mahsulot';

                  return (
                    <div key={prod.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={prod.image}
                          alt={pName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover bg-slate-800 border border-slate-700 flex-shrink-0"
                          onError={(e) => {
                            (e.target as any).src = 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=500&q=80';
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="font-bold text-white text-sm truncate">
                              {pName}
                            </h4>
                            {isArchived ? (
                              <span className="px-1.5 py-0.2 bg-purple-500/20 text-purple-300 text-[10px] font-bold rounded-md flex items-center gap-1">
                                <Archive className="w-2.5 h-2.5" /> Arxivlangan
                              </span>
                            ) : stock <= 0 ? (
                              <span className="px-1.5 py-0.2 bg-amber-500/20 text-amber-300 text-[10px] font-bold rounded-md">
                                Tugagan (0)
                              </span>
                            ) : isHidden ? (
                              <span className="px-1.5 py-0.2 bg-slate-700 text-slate-300 text-[10px] font-bold rounded-md flex items-center gap-1">
                                <EyeOff className="w-2.5 h-2.5" /> Yashirilgan
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 text-[10px] font-bold rounded-md">
                                Faol
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                            <span>{cat?.name_uz || cat?.nameUz || 'Kategoriya'}</span>
                            <span>•</span>
                            <span>Qoldiq: <strong className="text-slate-200">{stock} {prod.unit || 'dona'}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 flex-shrink-0 justify-between sm:justify-end border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-800">
                        <div className="text-right">
                          <div className="font-extrabold text-emerald-400 text-sm">
                            {prod.price.toLocaleString()} so‘m
                          </div>
                          {prod.old_price && (
                            <div className="text-[11px] text-slate-500 line-through">
                              {prod.old_price.toLocaleString()} so‘m
                            </div>
                          )}
                        </div>

                        {/* Customer Visibility Toggle (Requirement 7) */}
                        <button
                          type="button"
                          onClick={() => handleToggleProductVisibility(prod)}
                          title={isHidden ? 'Mijozlarga ko‘rsatish' : 'Mijozlardan yashirish'}
                          className={`p-1.5 rounded-lg transition-colors ${
                            isHidden
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-500'
                              : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'
                          }`}
                        >
                          {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>

                        {/* Stock toggle */}
                        <button
                          onClick={() => handleToggleProductStock(prod)}
                          title="Sotuv holatini o‘zgartirish"
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                            isAvailable
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {isAvailable ? 'Sotuvda' : 'Tugagan'}
                        </button>

                        {/* Edit */}
                        <button
                          onClick={() => handleOpenEditProduct(prod)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                          title="Tahrirlash"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Archive / Restore (Super Admin physical delete is strictly blocked!) */}
                        {isArchived ? (
                          <button
                            onClick={() => handleRestoreProduct(prod.id, pName)}
                            className="p-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400"
                            title="Arxivdan qayta tiklash"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleArchiveProduct(prod.id, pName)}
                            className="p-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-300"
                            title="Arxivlash / Katalogdan yashirish (O‘chirish bloklangan)"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 5: CATEGORIES
        ======================================================== */}
        {activeTab === 'categories' && (
          <div className="space-y-4 animate-fade-in">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {categories.map((cat) => {
                const count = products.filter((p) => p.category_id === cat.id || p.categoryId === cat.id).length;
                return (
                  <div
                    key={cat.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-4 text-center hover:border-slate-700 transition-colors"
                  >
                    <div className="w-12 h-12 mx-auto rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-xl mb-2">
                      {cat.icon || '📁'}
                    </div>
                    <h4 className="font-bold text-white text-sm">{cat.name_uz || cat.nameUz}</h4>
                    <p className="text-[11px] text-slate-400 mt-1">{count} ta mahsulot</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 6: BONUSES & PROMO CODES
        ======================================================== */}
        {activeTab === 'bonuses' && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Mijozga Maxsus Bonus Ajratish
                </h3>
              </div>

              <form onSubmit={handleGrantBonus} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 text-xs block mb-1">Mijozni tanlang:</label>
                  <select
                    value={bonusTargetCustomer}
                    onChange={(e) => setBonusTargetCustomer(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">-- Mijozni tanlang --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone || c.telegram_user_id || c.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 text-xs block mb-1">Bonus summasi (so‘m):</label>
                  <input
                    type="number"
                    value={bonusAmount}
                    onChange={(e) => setBonusAmount(e.target.value)}
                    required
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-sm transition-colors"
                  >
                    Bonusni o‘tkazish
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB: DAILY CASH (KUNLIK KASSA)
        ======================================================== */}
        {activeTab === 'daily_cash' && (
          <div className="space-y-4 animate-fade-in">
            <DailyCashWorkspace />
          </div>
        )}

        {/* ========================================================
            TAB: DAILY EXPENSES (KUNDALIK XARAJATLAR)
        ======================================================== */}
        {activeTab === 'daily_expenses' && (
          <div className="space-y-4 animate-fade-in">
            <DailyExpensesWorkspace />
          </div>
        )}

        {/* ========================================================
            TAB: FINANCE (PROFESSIONAL MOLIYA & FOYDA)
        ======================================================== */}
        {activeTab === 'finance' && (
          <div className="space-y-4 animate-fade-in">
            <AdminFinanceDashboard />
          </div>
        )}

        {/* ========================================================
            TAB 7: ANALYTICS
        ======================================================== */}
        {activeTab === 'analytics' && (
          <div className="space-y-4 animate-fade-in">
            <BusinessAnalyticsDashboard />
          </div>
        )}

        {/* ========================================================
            TAB: SAHAR AI (UNIVERSAL BUSINESS ASSISTANT)
        ======================================================== */}
        {activeTab === 'sahar_ai' && (
          <div className="space-y-4 animate-fade-in">
            <AdminAiChat
              onNavigateModule={(targetTab) => {
                const map: Record<string, AdminTab> = {
                  overview: 'overview',
                  daily_cash: 'daily_cash',
                  cash_register: 'daily_cash',
                  daily_expenses: 'daily_expenses',
                  finance: 'finance',
                  sales: 'sales',
                  statistics: 'analytics',
                  analytics: 'analytics',
                  product_analytics: 'product_analytics',
                  inventory: 'inventory',
                  intake: 'inventory',
                  suppliers: 'inventory',
                  products: 'products',
                  pricing: 'products',
                  orders: 'orders',
                  returns: 'orders',
                  customers: 'customers',
                  admins: 'admins',
                  staff: 'admins',
                  bonuses: 'bonuses',
                  cashback: 'bonuses',
                  categories: 'categories',
                  payments: 'payments',
                  audit: 'audit',
                  reports: 'reports',
                  alerts: 'alerts',
                  sahar_ai: 'sahar_ai',
                };
                const mapped = map[targetTab] || 'overview';
                setActiveTab(mapped);
              }}
            />
          </div>
        )}

        {/* ========================================================
            TAB 8: SUPPORT & SETTINGS
        ======================================================== */}
        {activeTab === 'support' && (
          <div className="space-y-4 animate-fade-in">
            {/* Dynamic Support Phone Editor */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Mijozlar Qo‘llab-quvvatlash Telefon Raqami
              </h3>
              <p className="text-xs text-slate-400 mb-3">
                Bu telefon raqami butun Mini App bo‘ylab mijozlarga murojaat qilish uchun ko‘rsatiladi.
              </p>
              <div className="flex gap-2 max-w-md">
                <input
                  type="text"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                />
                <button
                  onClick={handleSaveSupportPhone}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl"
                >
                  {supportPhoneSaved ? 'Saqlandi!' : 'Saqlash'}
                </button>
              </div>
            </div>

            {/* Support Tickets */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Foydalanuvchilar Murojaatlari ({supportTickets.length})
              </h3>
              <div className="divide-y divide-slate-800">
                {supportTickets.map((ticket) => (
                  <div key={ticket.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between mb-1">
                      <strong className="text-white">{ticket.name} ({ticket.phone})</strong>
                      <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-semibold">
                        {ticket.status}
                      </span>
                    </div>
                    <div className="text-emerald-400 font-semibold mb-1">{ticket.subject}</div>
                    <p className="text-slate-300 bg-slate-950 p-2 rounded-lg">{ticket.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 9: INVENTORY ALERTS
        ======================================================== */}
        {activeTab === 'alerts' && stats && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Kam Qolgan Mahsulotlar Ro‘yxati
              </h3>
              {stats.lowStockProducts.length === 0 ? (
                <p className="text-slate-500 text-xs">Barcha tovarlar zaxirasi yetarli</p>
              ) : (
                <div className="divide-y divide-slate-800">
                  {stats.lowStockProducts.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-white">{p.name_uz || p.nameUz}</strong>
                        <div className="text-orange-400 text-[11px] font-semibold mt-0.5">
                          Qoldiq: {p.stock_quantity ?? p.stockQuantity ?? 0} {p.unit || 'dona'} (Chegara: {p.low_stock_threshold || 10})
                        </div>
                      </div>
                      <button
                        onClick={() => handleOpenEditProduct(p)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 font-semibold text-xs"
                      >
                        Qoldiqni to‘ldirish
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 10: 24/7 SYSTEM STATUS & HIGH AVAILABILITY
        ======================================================== */}
        {activeTab === 'health' && (
          <div className="animate-fade-in">
            <SuperEngineSystemStatus />
          </div>
        )}

        {/* ========================================================
            TAB 11: ADMIN TEAM MANAGEMENT
        ======================================================== */}
        {activeTab === 'admins' && (
          <div className="space-y-4 animate-fade-in">
            <AdminTeamTab />
          </div>
        )}

        {/* ========================================================
            TAB 12: ROLES & PERMISSIONS
        ======================================================== */}
        {activeTab === 'roles' && (
          <div className="space-y-4 animate-fade-in">
            <AdminRolesTab />
          </div>
        )}

        {/* ========================================================
            TAB 13: PROMOCODES
        ======================================================== */}
        {activeTab === 'promocodes' && (
          <div className="space-y-4 animate-fade-in">
            <AdminPromoVouchersTab initialTab="promos" />
          </div>
        )}

        {/* ========================================================
            TAB 14: VOUCHERS
        ======================================================== */}
        {activeTab === 'vouchers' && (
          <div className="space-y-4 animate-fade-in">
            <AdminPromoVouchersTab initialTab="vouchers" />
          </div>
        )}

        {/* ========================================================
            TAB 15: DELIVERY MANAGEMENT
        ======================================================== */}
        {activeTab === 'delivery' && (
          <div className="space-y-4 animate-fade-in">
            <AdminDeliverySettingsTab
              adminUser={
                sessionUser || {
                  id: 'adm-super',
                  username: 'super_admin',
                  name: 'Super Admin',
                  phone: supportPhone || '',
                  role: 'super_admin',
                  status: 'Faol',
                  permissions: ['all'],
                  created_at: new Date().toISOString(),
                }
              }
            />
          </div>
        )}

        {/* ========================================================
            TAB: COURIER MANAGEMENT & LIVE GPS TRACKING
        ======================================================== */}
        {activeTab === 'couriers' && (
          <div className="space-y-4 animate-fade-in">
            <AdminCouriersTab />
          </div>
        )}

        {/* ========================================================
            TAB 16: ADDRESSES & DELIVERY LOCATIONS
        ======================================================== */}
        {activeTab === 'addresses' && (
          <div className="space-y-4 animate-fade-in">
            <AdminLocationsTab />
          </div>
        )}

        {/* ========================================================
            TAB 17: NOTIFICATIONS (PUSH & BROADCAST)
        ======================================================== */}
        {activeTab === 'notifications' && (
          <div className="space-y-4 animate-fade-in">
            <AdminNotificationsTab
              onNavigateModule={(mod) =>
                setActiveTab((mod === 'notification_settings' ? 'notification_settings' : mod) as AdminTab)
              }
            />
          </div>
        )}

        {activeTab === 'notification_settings' && (
          <div className="space-y-4 animate-fade-in">
            <AdminSystemSettingsTab initialCategory="notifications" />
          </div>
        )}

        {/* ========================================================
            TAB 18: OPERATORS & CALL-CENTER
        ======================================================== */}
        {activeTab === 'operators' && (
          <div className="space-y-4 animate-fade-in">
            <AdminOperatorsTab />
          </div>
        )}

        {/* ========================================================
            TAB 19: SYSTEM SETTINGS
        ======================================================== */}
        {activeTab === 'settings' && (
          <div className="space-y-4 animate-fade-in">
            <AdminSystemSettingsTab />
          </div>
        )}

        {/* ========================================================
            TAB 20: LANGUAGES & LOCALIZATION
        ======================================================== */}
        {activeTab === 'languages' && (
          <div className="space-y-4 animate-fade-in">
            <AdminLanguagesTab />
          </div>
        )}

        {/* ========================================================
            TAB 21: SECURITY RBAC
        ======================================================== */}
        {activeTab === 'security' && (
          <div className="space-y-4 animate-fade-in">
            <AdminSecurityTab />
          </div>
        )}

        {/* ========================================================
            TAB 22: AUDIT LOGS
        ======================================================== */}
        {activeTab === 'audit' && (
          <div className="space-y-4 animate-fade-in">
            <AdminAuditLogsTab />
          </div>
        )}

        {/* ========================================================
            TAB 23: PAYMENTS & GATEWAY MONITORING
        ======================================================== */}
        {activeTab === 'payments' && (
          <div className="space-y-4 animate-fade-in">
            <AdminPaymentsTab />
          </div>
        )}
      </main>

      {/* ========================================================
          ADD / EDIT PRODUCT MODAL
      ======================================================== */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg p-5 shadow-2xl text-slate-100 my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="font-bold text-base text-white">
                {editingProduct ? 'Mahsulotni tahrirlash' : 'Yangi mahsulot qo‘shish'}
              </h3>
              <button
                onClick={() => setShowProductModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Mahsulot nomi (O‘zbekcha) *</label>
                <input
                  type="text"
                  required
                  value={productFormData.name_uz}
                  onChange={(e) => setProductFormData({ ...productFormData, name_uz: e.target.value })}
                  placeholder="Masalan: Go‘shtli non, 500g"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Sotuv narxi (so‘m) *</label>
                  <input
                    type="number"
                    required
                    value={productFormData.price}
                    onChange={(e) => setProductFormData({ ...productFormData, price: e.target.value })}
                    placeholder="25000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Eski narx / Chegirma</label>
                  <input
                    type="number"
                    value={productFormData.old_price}
                    onChange={(e) => setProductFormData({ ...productFormData, old_price: e.target.value })}
                    placeholder="30000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Tannarx (so‘m)</label>
                  <input
                    type="number"
                    value={productFormData.cost_price}
                    onChange={(e) => setProductFormData({ ...productFormData, cost_price: e.target.value })}
                    placeholder="20000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Qoldiq</label>
                  <input
                    type="number"
                    value={productFormData.stock_quantity}
                    onChange={(e) => setProductFormData({ ...productFormData, stock_quantity: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Birlik</label>
                  <select
                    value={productFormData.unit}
                    onChange={(e) => setProductFormData({ ...productFormData, unit: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="dona">dona</option>
                    <option value="kg">kg</option>
                    <option value="litr">litr</option>
                    <option value="pachka">pachka</option>
                    <option value="gramm">gramm</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Kategoriya</label>
                <select
                  value={productFormData.category_id}
                  onChange={(e) => setProductFormData({ ...productFormData, category_id: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_uz || c.nameUz}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Rasm URL</label>
                <input
                  type="text"
                  value={productFormData.image}
                  onChange={(e) => setProductFormData({ ...productFormData, image: e.target.value })}
                  placeholder="https://..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-4 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productFormData.is_available}
                    onChange={(e) => setProductFormData({ ...productFormData, is_available: e.target.checked })}
                    className="rounded text-emerald-600 focus:ring-0"
                  />
                  <span>Sotuvda mavjud</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={productFormData.is_popular}
                    onChange={(e) => setProductFormData({ ...productFormData, is_popular: e.target.checked })}
                    className="rounded text-emerald-600 focus:ring-0"
                  />
                  <span>Ommabop mahsulot</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MANUAL BONUS MODAL
      ======================================================== */}
      {showBonusModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-5 shadow-2xl text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <h3 className="font-bold text-base text-white">Bonus ajratish</h3>
              <button
                onClick={() => setShowBonusModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleGrantBonus} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Mijoz</label>
                <select
                  value={bonusTargetCustomer}
                  onChange={(e) => setBonusTargetCustomer(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500"
                >
                  <option value="">-- Mijozni tanlang --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone || c.telegram_user_id || c.id})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Bonus summasi (so‘m)</label>
                <input
                  type="number"
                  required
                  value={bonusAmount}
                  onChange={(e) => setBonusAmount(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Sabab / Tavsif</label>
                <input
                  type="text"
                  value={bonusReason}
                  onChange={(e) => setBonusReason(e.target.value)}
                  placeholder="Masalan: Super Admin maxsus rag‘bati"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBonusModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow"
                >
                  Bonusni berish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
