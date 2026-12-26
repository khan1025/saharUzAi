import React, { useState, useMemo } from 'react';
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
  Printer,
  CreditCard,
  Globe,
  Bot,
  Sparkles,
  ArrowRight,
  ChevronRight,
  X,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Clock,
  CheckCircle2,
  SlidersHorizontal,
  Smartphone,
  ExternalLink,
  Banknote,
} from 'lucide-react';
import { AdminUser, QuickAccessDashboardStats } from '../../types';

export interface AdminEngineSectionItem {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor: string;
  badge?: string | number | null;
  badgeType?: 'danger' | 'warning' | 'info' | 'success' | 'neutral';
  requiredPermission?: string;
  isSuperAdminOnly?: boolean;
  isSuperEngineTab?: boolean; // opens in SuperAdminControlCenter
  targetTab: string;
  keywords: string[];
}

export interface AdminEngineCategory {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  items: AdminEngineSectionItem[];
}

interface AdminEngineViewProps {
  isSuperAdmin: boolean;
  adminSessionUser: AdminUser | null;
  effectiveTgId?: string;
  stats?: QuickAccessDashboardStats | null;
  ordersCount?: number;
  productsCount?: number;
  customersCount?: number;
  onNavigateTab: (tabKey: string, isSuperEngineTab?: boolean) => void;
  onBackToDashboard: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminEngineView: React.FC<AdminEngineViewProps> = ({
  isSuperAdmin,
  adminSessionUser,
  effectiveTgId,
  stats,
  ordersCount = 0,
  productsCount = 0,
  customersCount = 0,
  onNavigateTab,
  onBackToDashboard,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Role calculation
  const userRole = (adminSessionUser?.role || (isSuperAdmin ? 'super_admin' : 'admin')).toLowerCase().trim();
  const isCashier = userRole === 'cashier' || userRole === 'kassir';
  const isCourier = userRole === 'courier' || userRole === 'kuryer';
  const permissions = useMemo(() => adminSessionUser?.permissions || [], [adminSessionUser]);

  // Master definition of all 32+ Admin Engine sections across SAHAR.UZ
  const allCategories: AdminEngineCategory[] = useMemo(() => {
    const pendingOrders = stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0;
    const lowStock = stats?.lowStockCount ?? 0;
    const activeAlerts = (stats?.lowStockCount || 0) + (stats?.expiringSoonCount || 0);

    return [
      {
        id: 'core',
        title: 'ASOSIY BOSHQARUV',
        description: 'Tizimning markaziy boshqaruv bloklari va katalogi',
        icon: LayoutDashboard,
        items: [
          {
            id: 'dashboard',
            title: 'Boshqaruv paneli',
            subtitle: 'Bugungi tushum, asosiy KPI ko‘rsatkichlar va tezkor holat',
            icon: LayoutDashboard,
            accentColor: 'from-red-600 to-rose-700 text-white',
            targetTab: 'overview',
            keywords: ['dashboard', 'boshqaruv', 'panel', 'kpi', 'asosiy', 'holat'],
          },
          {
            id: 'orders',
            title: 'Buyurtmalar',
            subtitle: 'Yangi, tayyorlanayotgan va yetkazilayotgan buyurtmalar',
            icon: ShoppingCart,
            accentColor: 'from-orange-500 to-amber-600 text-white',
            badge: pendingOrders > 0 ? `${pendingOrders} yangi` : ordersCount > 0 ? ordersCount : null,
            badgeType: pendingOrders > 0 ? 'danger' : 'neutral',
            targetTab: 'orders',
            keywords: ['buyurtma', 'buyurtmalar', 'orders', 'zakaz', 'yangi', 'kutilmoqda'],
          },
          {
            id: 'products',
            title: 'Mahsulotlar katalogi',
            subtitle: 'Tovarlar ro‘yxati, narxlar, tannarx va birliklar',
            icon: Package,
            accentColor: 'from-blue-600 to-indigo-700 text-white',
            badge: productsCount > 0 ? `${productsCount} ta` : null,
            badgeType: 'neutral',
            targetTab: 'stock',
            keywords: ['mahsulot', 'tovar', 'katalog', 'products', 'narx', 'dona', 'kg'],
          },
          {
            id: 'categories',
            title: 'Kategoriyalar',
            subtitle: 'Mahsulot kategoriyalari daraxti va tartiblash',
            icon: FolderTree,
            accentColor: 'from-indigo-500 to-purple-600 text-white',
            isSuperEngineTab: true,
            targetTab: 'categories',
            keywords: ['kategoriya', 'bolim', 'categories', 'daraxt', 'turkum'],
          },
        ],
      },
      {
        id: 'operations',
        title: 'SAVDO VA OPERATSIYALAR',
        description: 'Kassa, ombor, tovar kirimi va moliyaviy smenalar',
        icon: Coins,
        items: [
          {
            id: 'cashback_pos',
            title: 'Kassa & Offline POS',
            subtitle: 'Kassa operatsiyalari, chek chop etish va keshbek hisobi',
            icon: Coins,
            accentColor: 'from-red-600 to-rose-600 text-white',
            targetTab: 'cashback_pos',
            keywords: ['kassa', 'pos', 'offline', 'chek', 'kassir', 'naqd', 'terminal'],
          },
          {
            id: 'daily_sales',
            title: 'Kunlik savdo yozuvlari',
            subtitle: 'Smena hisobotlari, naqd/karta tushumi va kassa kamomadi',
            icon: DollarSign,
            accentColor: 'from-emerald-600 to-teal-700 text-white',
            targetTab: 'daily_sales',
            keywords: ['smena', 'kunlik', 'savdo', 'tushum', 'kamomad', 'ortiqcha', 'pul'],
          },
          {
            id: 'inbound',
            title: 'Tovar kirimi',
            subtitle: 'Nakladnoy OCR, shtrix-kod skaneri yoki qo‘lda kirim',
            icon: QrCode,
            accentColor: 'from-blue-600 to-cyan-600 text-white',
            badge: '3 xil usul',
            badgeType: 'info',
            targetTab: 'inbound',
            keywords: ['kirim', 'tovar kirimi', 'inbound', 'nakladnoy', 'ocr', 'faktura'],
          },
          {
            id: 'product_import',
            title: 'Mahsulot Import & Duplikat',
            subtitle: 'Shtrix-kod, nom va hajm bo‘yicha tekshirish, stock oshirish va AI rasm qidirish',
            icon: Sparkles,
            accentColor: 'from-red-600 to-rose-700 text-white',
            badge: 'AI Vision',
            badgeType: 'danger',
            targetTab: 'stock',
            keywords: ['import', 'duplikat', 'duplicate', 'mahsulot import', 'shtrix-kod', 'rasm', 'ai vision'],
          },
          {
            id: 'stock',
            title: 'Ombor qoldig‘i',
            subtitle: 'Zaxiradagi tovarlar, minimal limitlar va ogohlantirish',
            icon: ShoppingCart,
            accentColor: 'from-amber-500 to-orange-600 text-white',
            badge: lowStock > 0 ? `${lowStock} kam qolgan` : null,
            badgeType: lowStock > 0 ? 'warning' : 'neutral',
            targetTab: 'stock',
            keywords: ['qoldiq', 'ombor', 'stock', 'zaxira', 'kam qoldi', 'inventory'],
          },
          {
            id: 'batches',
            title: 'Partiyalar va muddatlar',
            subtitle: 'FIFO partiyalari, yaroqlilik muddatlari va partiya tannarxi',
            icon: Layers,
            accentColor: 'from-slate-700 to-slate-900 text-white',
            targetTab: 'stock',
            keywords: ['partiya', 'batch', 'yaroqlilik', 'muddati', 'fifo', 'tannarx'],
          },
          {
            id: 'cashback',
            title: 'Keshbek va sodiqlik',
            subtitle: 'Mijozlarning to‘plangan keshbek ballari va hisob-kitobi',
            icon: Coins,
            accentColor: 'from-purple-600 to-pink-600 text-white',
            targetTab: 'cashback_pos',
            keywords: ['keshbek', 'cashback', 'sodiqlik', 'bonus ball', 'loyalty'],
          },
        ],
      },
      {
        id: 'delivery',
        title: 'MIJOZ VA YETKAZIB BERISH',
        description: 'Mijozlar bazasi, kuryerlar parki va yetkazish zonalari',
        icon: Truck,
        items: [
          {
            id: 'customers',
            title: 'Mijozlar bazasi',
            subtitle: 'Barcha xaridorlar, telefon, telegram va xaridlar tarixi',
            icon: Users,
            accentColor: 'from-teal-600 to-emerald-700 text-white',
            badge: customersCount > 0 ? `${customersCount} nafar` : null,
            badgeType: 'neutral',
            targetTab: 'customers',
            keywords: ['mijoz', 'mijozlar', 'customers', 'xaridor', 'telefon', 'profil'],
          },
          {
            id: 'couriers',
            title: 'Kuryerlar parki',
            subtitle: 'Do‘kon kuryerlari, faol yetkazishlar va reyting',
            icon: Truck,
            accentColor: 'from-sky-600 to-blue-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'couriers',
            keywords: ['kuryer', 'courier', 'haydovchi', 'yetkazuvchi', 'park'],
          },
          {
            id: 'delivery_orders',
            title: 'Yetkazib berish boshqaruvi',
            subtitle: 'Yo‘ldagi buyurtmalar, kuryerga biriktirish va yetkazish holati',
            icon: Truck,
            accentColor: 'from-indigo-600 to-blue-600 text-white',
            targetTab: 'orders',
            keywords: ['yetkazish', 'delivery', 'marshrut', 'topshirish', 'manzil'],
          },
          {
            id: 'addresses',
            title: 'Manzillar va hududlar',
            subtitle: 'Yetkazib berish zonalari, radiuslar va tariflar',
            icon: MapPin,
            accentColor: 'from-rose-500 to-red-600 text-white',
            isSuperEngineTab: true,
            targetTab: 'addresses',
            keywords: ['manzil', 'hudud', 'zona', 'geografiya', 'xarita', 'tarif'],
          },
        ],
      },
      {
        id: 'analytics',
        title: 'ANALITIKA VA HISOBOTLAR',
        description: 'Biznes ko‘rsatkichlari, savdo dinamikasi va hisobotlar',
        icon: BarChart3,
        items: [
          {
            id: 'daily_expenses',
            title: 'Kundalik xarajatlar',
            subtitle: 'Chiqimlar nazorati, toifalar, kassa ta’siri, davrlar taqqoslashi va audit',
            icon: Banknote,
            accentColor: 'from-rose-600 to-red-700 text-white',
            badge: 'Chiqimlar',
            badgeType: 'danger',
            targetTab: 'daily_expenses',
            keywords: ['xarajat', 'kundalik xarajat', 'chiqim', 'expense', 'transport', 'ijara', 'kommunal', 'oila'],
          },
          {
            id: 'finance',
            title: 'Moliya & Kassa boshqaruvi',
            subtitle: 'Kassa oqimi, tannarx, biznes va oilaviy xarajatlar, kassa balansi va sof foyda',
            icon: Banknote,
            accentColor: 'from-emerald-600 via-teal-600 to-indigo-700 text-white',
            badge: 'Moliya Moduli',
            badgeType: 'success',
            targetTab: 'finance',
            keywords: ['moliya', 'foyda', 'kassa', 'xarajat', 'daromad', 'oila', 'pul chiqarish', 'tannarx', 'cogs', 'cash flow', 'sof foyda'],
          },
          {
            id: 'stats',
            title: 'Biznes analitikasi',
            subtitle: 'Savdo, tushum, foyda, xarajatlar va biznes dinamikasini bir joyda tahlil qilish',
            icon: BarChart3,
            accentColor: 'from-emerald-600 via-teal-600 to-indigo-700 text-white',
            targetTab: 'analytics',
            keywords: ['statistika', 'analytics', 'dinamika', 'kpi', 'metrika', 'savdo', 'tushum', 'foyda', 'xarajat', 'cash flow'],
          },
          {
            id: 'product_analytics',
            title: 'Mahsulotlar tahlili',
            subtitle: 'TOP ko‘p va kam sotilgan mahsulotlar hamda marjalilik',
            icon: Package,
            accentColor: 'from-amber-600 to-orange-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'product_analytics',
            keywords: ['top mahsulot', 'kam sotilgan', 'tovar tahlili', 'marja'],
          },
          {
            id: 'search_analytics',
            title: 'Qidiruv intelligence',
            subtitle: 'Mijozlar nimani qidirmoqda va topilmagan mahsulotlar so‘rovi',
            icon: Search,
            accentColor: 'from-blue-600 to-indigo-600 text-white',
            isSuperEngineTab: true,
            targetTab: 'search_analytics',
            keywords: ['qidiruv', 'search', 'so‘rov', 'topilmadi', 'talab'],
          },
          {
            id: 'reports',
            title: 'Kunlik & oylik hisobotlar',
            subtitle: 'Buxgalteriya xulosasi, yalpi tushum va CSV eksport',
            icon: FileText,
            accentColor: 'from-slate-700 to-slate-900 text-white',
            isSuperEngineTab: true,
            targetTab: 'reports',
            keywords: ['hisobot', 'reports', 'buxgalteriya', 'eksport', 'csv', 'oylik'],
          },
        ],
      },
      {
        id: 'team',
        title: 'ADMIN VA XODIMLAR',
        description: 'Jamoa, RBAC rollari va xavfsizlik audit jurnali',
        icon: Crown,
        items: [
          {
            id: 'admins',
            title: 'Administratorlar',
            subtitle: 'Tizim adminlari ro‘yxati, qo‘shish va boshqaruv',
            icon: Crown,
            accentColor: 'from-amber-500 to-amber-700 text-white',
            targetTab: 'add_admin',
            keywords: ['admin', 'adminlar', 'super admin', 'boshqaruvchi', 'team'],
          },
          {
            id: 'operators',
            title: 'Operatorlar va xodimlar',
            subtitle: 'Buyurtma operatorlari, kadrlar va filial xodimlari',
            icon: Headphones,
            accentColor: 'from-teal-600 to-cyan-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'operators',
            keywords: ['operator', 'xodim', 'kassir', 'kadr', 'operatorlar'],
          },
          {
            id: 'roles',
            title: 'Rollar va permissions',
            subtitle: 'RBAC ruxsatlar matritsasi va xavfsizlik rollari',
            icon: Shield,
            accentColor: 'from-blue-600 to-slate-800 text-white',
            isSuperEngineTab: true,
            targetTab: 'roles',
            keywords: ['rol', 'huquq', 'permissions', 'rbac', 'ruxsat', 'xavfsizlik'],
          },
          {
            id: 'audit',
            title: 'Activity & Audit logs',
            subtitle: 'Tizimdagi barcha amallar, o‘zgarishlar va hodisalar jurnali',
            icon: Activity,
            accentColor: 'from-purple-700 to-indigo-900 text-white',
            isSuperEngineTab: true,
            targetTab: 'audit',
            keywords: ['audit', 'logs', 'amallar', 'jurnal', 'xavfsizlik tarixi'],
          },
        ],
      },
      {
        id: 'marketing',
        title: 'MARKETING VA AKSIYALAR',
        description: 'Promokodlar, bonuslar, aksiyalar va bildirishnomalar',
        icon: Ticket,
        items: [
          {
            id: 'promocodes',
            title: 'Promokodlar va vaucherlar',
            subtitle: 'Aksiya kodlari, foizli chegirmalar va vaucherlar',
            icon: Ticket,
            accentColor: 'from-rose-600 to-pink-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'promocodes',
            keywords: ['promokod', 'vaucher', 'kupon', 'chegirma', 'promo'],
          },
          {
            id: 'bonuses',
            title: 'Bonuslar va sovg‘alar',
            subtitle: 'Yangi xaridorlarga xush kelibsiz bonusi va aksiyalar',
            icon: Gift,
            accentColor: 'from-amber-500 to-orange-600 text-white',
            isSuperEngineTab: true,
            targetTab: 'bonuses',
            keywords: ['bonus', 'sovg‘a', 'aksiyalar', 'welcome bonus', 'rag‘bat'],
          },
          {
            id: 'notifications',
            title: 'Bildirishnomalar',
            subtitle: 'Telegram va ilova ichidagi ommaviy xabarnomalar yuborish',
            icon: Bell,
            accentColor: 'from-blue-600 to-indigo-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'notifications',
            keywords: ['xabarnoma', 'bildirishnoma', 'notification', 'push', 'broadcast'],
          },
          {
            id: 'alerts',
            title: 'Alertlar va ogohlantirishlar',
            subtitle: 'Kam qolgan tovarlar, muddati yaqinlar va yangi buyurtmalar',
            icon: AlertTriangle,
            accentColor: 'from-rose-600 to-red-700 text-white',
            badge: activeAlerts > 0 ? `${activeAlerts} ta` : null,
            badgeType: 'danger',
            targetTab: 'alerts',
            keywords: ['alert', 'ogohlantirish', 'muhim', 'muddati yaqin', 'kam qoldi'],
          },
        ],
      },
      {
        id: 'system',
        title: 'TIZIM VA XAVFSIZLIK',
        description: 'Tizim konfiguratsiyasi, to‘lov shlyuzlari va sozlamalar',
        icon: Settings,
        items: [
          {
            id: 'system_settings',
            title: 'Do‘kon & tizim sozlamalari',
            subtitle: 'Ish vaqti, do‘kon parametrlari, aloqa va asosiy konfiguratsiya',
            icon: Settings,
            accentColor: 'from-slate-700 to-slate-900 text-white',
            targetTab: 'settings',
            keywords: ['sozlamalar', 'settings', 'konfiguratsiya', 'ish vaqti', 'do‘kon'],
          },
          {
            id: 'security',
            title: 'Xavfsizlik va seanslar',
            subtitle: 'Super Admin shifrlangan seansi, TLS 1.3 va qurilmalar',
            icon: ShieldCheck,
            accentColor: 'from-emerald-700 to-slate-900 text-white',
            targetTab: 'security',
            keywords: ['xavfsizlik', 'security', 'seans', 'parol', 'token', 'tls'],
          },
          {
            id: 'printer',
            title: 'Printer va chek sozlamalari',
            subtitle: 'Termal kassa printeri, chek sarlavhasi va QR kod sozlamalari',
            icon: Printer,
            accentColor: 'from-blue-600 to-slate-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'settings',
            keywords: ['printer', 'chek', 'chop etish', 'termal', 'pos printer'],
          },
          {
            id: 'payments',
            title: 'To‘lov usullari',
            subtitle: 'Naqd, Click, Payme, Uzum va to‘lov shlyuzlari holati',
            icon: CreditCard,
            accentColor: 'from-purple-600 to-indigo-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'payments',
            keywords: ['to‘lov', 'payments', 'click', 'payme', 'uzum', 'karta'],
          },
          {
            id: 'languages',
            title: 'Tillar va mahalliylashtirish',
            subtitle: 'O‘zbek, Rus va boshqa til lug‘atlari boshqaruvi',
            icon: Globe,
            accentColor: 'from-teal-600 to-blue-700 text-white',
            isSuperEngineTab: true,
            targetTab: 'languages',
            keywords: ['til', 'languages', 'uz', 'ru', 'tarjima', 'mahalliylashtirish'],
          },
          {
            id: 'health',
            title: '24/7 Tizim holati & sinov',
            subtitle: 'Server operativ xotirasi, ma’lumotlar bazasi va diagnostika',
            icon: Activity,
            accentColor: 'from-emerald-600 to-teal-700 text-white',
            badge: '🟢 Barqaror',
            badgeType: 'success',
            isSuperEngineTab: true,
            targetTab: 'health',
            keywords: ['health', 'server', 'xotira', 'monitoring', 'holat', 'diagnostika'],
          },
        ],
      },
      {
        id: 'ai',
        title: 'AI BIZNES YORDAMCHI',
        description: 'Sun’iy intellekt asosida savdo tahlili va yordamchi',
        icon: Bot,
        items: [
          {
            id: 'sahar_ai',
            title: 'SAHAR AI — O‘zini-o‘zi O‘rganuvchi Boshqaruv Tizimi',
            subtitle: 'Biznes tahlili, doimiy xotira, Bilim Markazi, nakladnoylar va tasdiqlanuvchi amallar',
            icon: Bot,
            accentColor: 'from-purple-600 via-indigo-600 to-amber-500 text-white',
            badge: 'AI Powered',
            badgeType: 'info',
            targetTab: 'sahar_ai',
            keywords: ['ai', 'sahar ai', 'yordamchi', 'assistant', 'bot', 'maslahat', 'bilim markazi', 'xotira'],
          },
        ],
      },
    ];
  }, [stats, ordersCount, productsCount, customersCount]);

  // Permission filtering logic
  const filteredCategories = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return allCategories
      .map((cat) => {
        // Filter items within category by permission and search query
        const matchingItems = cat.items.filter((item) => {
          // 1. Role / Permission Check
          if (isSuperAdmin || userRole === 'super_admin') {
            // Super Admin has unrestricted access to everything
          } else if (isCashier) {
            // Cashier only has access to POS, Daily Sales, Inbound and Stock
            const cashierAllowed = ['cashback_pos', 'daily_sales', 'stock', 'products'];
            if (!cashierAllowed.includes(item.id)) return false;
          } else if (isCourier) {
            // Courier only has access to Delivery and Addresses
            const courierAllowed = ['delivery_orders', 'couriers', 'addresses'];
            if (!courierAllowed.includes(item.id)) return false;
          } else {
            // Regular Admin: check required permissions
            if (item.isSuperAdminOnly) return false;
            if (item.requiredPermission) {
              const hasStar = permissions.includes('*' as any);
              const hasExact = permissions.includes(item.requiredPermission as any);
              if (!hasStar && !hasExact) return false;
            }
          }

          // 2. Search Query Match
          if (!q) return true;
          const matchTitle = item.title.toLowerCase().includes(q);
          const matchSubtitle = item.subtitle.toLowerCase().includes(q);
          const matchKeywords = item.keywords.some((k) => k.toLowerCase().includes(q));
          return matchTitle || matchSubtitle || matchKeywords;
        });

        return {
          ...cat,
          items: matchingItems,
        };
      })
      .filter((cat) => {
        if (selectedCategory !== 'ALL' && cat.id !== selectedCategory) return false;
        return cat.items.length > 0;
      });
  }, [allCategories, searchQuery, selectedCategory, isSuperAdmin, userRole, isCashier, isCourier, permissions]);

  // Total available modules count
  const totalAvailableModules = useMemo(() => {
    return filteredCategories.reduce((acc, cat) => acc + cat.items.length, 0);
  }, [filteredCategories]);

  return (
    <div className="flex-1 flex flex-col bg-stone-100/90 min-h-screen pb-28 text-stone-900 font-sans">
      {/* ======================================================== */}
      {/* 1. PROFESSIONAL ADMIN ENGINE HEADER                      */}
      {/* ======================================================== */}
      <header className="bg-[#0A0F1D] text-white shadow-xl sticky top-0 z-40 border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 pt-3 pb-3 space-y-3">
          {/* Top Bar: Back button, Brand, Title & Badge */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={onBackToDashboard}
                className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer border border-slate-700/80 active:scale-95 shrink-0"
                title="Boshqaruv paneliga qaytish"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-heading font-black text-sm tracking-tight text-white flex items-center gap-1">
                    SAHAR.UZ
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                  </span>
                  <span className="bg-amber-400/20 text-amber-300 border border-amber-400/50 text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase tracking-wider">
                    ADMIN ENGINE
                  </span>
                  <span className="bg-slate-800 text-slate-300 border border-slate-700 font-mono text-[9px] px-1.5 py-0.5 rounded-md">
                    {totalAvailableModules} ta bo‘lim
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  Barcha boshqaruv modullari va xizmatlar katalogi
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onBackToDashboard}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-all cursor-pointer border border-slate-700 shrink-0"
            >
              Boshqaruv paneli
            </button>
          </div>

          {/* Search Box */}
          <div className="relative">
            <div className="relative flex items-center bg-slate-900/90 rounded-2xl border border-slate-700/80 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20 transition-all">
              <div className="pl-3.5 pr-2 text-slate-400 shrink-0">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Bo‘limni qidirish (masalan: Mahsulot, Kuryer, Kassa, Statistika)..."
                className="w-full py-2.5 pr-10 text-xs sm:text-sm font-medium bg-transparent text-white placeholder:text-slate-500 focus:outline-hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 p-1 rounded-full text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              Barchasi ({totalAvailableModules})
            </button>
            {allCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategory(c.id)}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                  selectedCategory === c.id
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {c.title}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. ADMIN ENGINE BODY CONTENT                             */}
      {/* ======================================================== */}
      <main className="flex-1 max-w-4xl mx-auto w-full px-3 sm:px-4 pt-4 pb-12 space-y-6">
        {/* Role & Access Info Banner */}
        <div className="p-3.5 bg-white rounded-2xl border border-stone-200 shadow-2xs flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center font-bold shrink-0">
              👑
            </div>
            <div className="min-w-0">
              <span className="font-bold text-stone-900 block truncate">
                {adminSessionUser?.name || 'Super Admin'}
              </span>
              <span className="text-[11px] text-stone-500">
                {isSuperAdmin ? 'Super Administrator — To‘liq ruxsat (Full RBAC)' : 'Administrator — Cheklangan ruxsatlar'}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Sessiya faol</span>
            </span>
          </div>
        </div>

        {/* Categories List */}
        {filteredCategories.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center text-stone-400 text-xs border border-stone-200 space-y-2">
            <Search className="w-8 h-8 text-stone-300 mx-auto" />
            <p className="font-bold text-stone-600 text-sm">
              «{searchQuery}» so‘rovi bo‘yicha bo‘lim topilmadi
            </p>
            <p className="text-stone-400">
              Boshqa kalit so‘z bilan izlab ko‘ring yoki filtrni tozalang
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('ALL');
              }}
              className="mt-2 px-4 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-bold transition-all"
            >
              Qidiruvni tozalash
            </button>
          </div>
        ) : (
          filteredCategories.map((cat) => (
            <section key={cat.id} className="space-y-2.5">
              {/* Category Header */}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-stone-200/80 text-stone-700 flex items-center justify-center font-bold text-xs">
                    <cat.icon className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h2 className="text-xs sm:text-sm font-black font-heading tracking-wider uppercase text-stone-800">
                      {cat.title}
                    </h2>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-stone-500 bg-stone-200/70 px-2 py-0.5 rounded-md">
                  {cat.items.length} ta modul
                </span>
              </div>

              {/* Items Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {cat.items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => {
                      onNavigateTab(item.targetTab, item.isSuperEngineTab);
                      showToast(`"${item.title}" bo‘limi ochildi`, 'info');
                    }}
                    className="p-3.5 bg-white hover:bg-stone-50/90 active:scale-[0.99] rounded-2xl border border-stone-200 hover:border-stone-300 shadow-2xs transition-all flex items-center justify-between gap-3 cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-2xl bg-linear-to-br ${item.accentColor} flex items-center justify-center shadow-xs shrink-0 group-hover:scale-105 transition-transform`}
                      >
                        <item.icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-heading font-bold text-xs sm:text-sm text-stone-900 group-hover:text-red-600 transition-colors truncate">
                            {item.title}
                          </h3>
                          {item.badge && (
                            <span
                              className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                                item.badgeType === 'danger'
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : item.badgeType === 'warning'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : item.badgeType === 'success'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : item.badgeType === 'info'
                                  ? 'bg-blue-100 text-blue-700 border border-blue-200'
                                  : 'bg-stone-100 text-stone-700 border border-stone-200'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500 line-clamp-1 mt-0.5">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="text-stone-400 group-hover:text-red-500 group-hover:translate-x-0.5 transition-all shrink-0">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </main>
    </div>
  );
};
