import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  LayoutDashboard,
  Coins,
  Package,
  ShoppingCart,
  FolderTree,
  Layers,
  FileText,
  Tag,
  DollarSign,
  CreditCard,
  Users,
  Truck,
  MapPin,
  BarChart3,
  TrendingUp,
  Clock,
  Sparkles,
  Ticket,
  Gift,
  Image as ImageIcon,
  Shield,
  ShieldCheck,
  Activity,
  Settings,
  Globe,
  Bot,
  ChevronRight,
  ChevronLeft,
  LogOut,
  ExternalLink,
  Printer,
  Banknote,
  Receipt,
  BookOpen,
  Zap,
  UserCheck,
} from 'lucide-react';
import { AdminUser, QuickAccessDashboardStats } from '../../../types';
import { PremiumReceiptModal } from '../pos/PremiumReceiptModal';

export interface AdminEngineHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectModule: (moduleSlug: string) => void;
  activeModule: string;
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  stats?: QuickAccessDashboardStats | null;
  onExitToCustomerView?: () => void;
}

export interface HubModuleItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  category:
    | 'core'
    | 'pos'
    | 'finance'
    | 'products'
    | 'orders'
    | 'delivery'
    | 'customers'
    | 'analytics'
    | 'marketing'
    | 'system'
    | 'ai';
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  badge?: string | number | null;
  badgeColor?: string;
  isSuperAdminOnly?: boolean;
}

export const AdminEngineHubModal: React.FC<AdminEngineHubModalProps> = ({
  isOpen,
  onClose,
  onSelectModule,
  activeModule,
  adminUser,
  isSuperAdmin,
  stats,
  onExitToCustomerView,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showReceiptStudio, setShowReceiptStudio] = useState(false);

  const pendingOrders = stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0;
  const lowStock = stats?.lowStockCount ?? 0;

  const categories = [
    { id: 'all', label: 'Barchasi (32+)' },
    { id: 'core', label: 'Boshqaruv' },
    { id: 'finance', label: '💰 Moliya' },
    { id: 'pos', label: 'Kassa & Savdo' },
    { id: 'products', label: 'Mahsulot & Ombor' },
    { id: 'orders', label: 'Buyurtmalar' },
    { id: 'delivery', label: 'Yetkazib berish' },
    { id: 'customers', label: 'Mijozlar & CRM' },
    { id: 'analytics', label: 'Analitika & KPI' },
    { id: 'marketing', label: 'Marketing' },
    { id: 'system', label: 'Tizim & Xavfsizlik' },
    { id: 'ai', label: 'SAHAR AI' },
  ];

  const modules: HubModuleItem[] = useMemo(
    () => [
      // CORE
      {
        id: 'dashboard',
        slug: 'dashboard',
        title: 'Boshqaruv paneli',
        description: 'Bugungi tushum, KPI va asosiy monitoring',
        category: 'core',
        icon: LayoutDashboard,
        color: 'from-red-600 to-rose-700',
      },
      // FINANCE
      {
        id: 'finance',
        slug: 'finance',
        title: '💰 Moliya & Foyda',
        description: 'Kassa oqimi, tannarx, biznes va oilaviy xarajatlar, sof foyda va kassa auditi',
        category: 'finance',
        icon: Banknote,
        color: 'from-emerald-600 via-teal-600 to-indigo-700',
        badge: 'Enterprise Moliya',
        badgeColor: 'bg-emerald-600',
      },
      {
        id: 'daily_expenses',
        slug: 'daily-expenses',
        title: '💸 Kundalik xarajatlar',
        description: 'Chiqimlar nazorati, toifalar, kassa ta’siri, davrlar taqqoslashi va audit',
        category: 'finance',
        icon: Banknote,
        color: 'from-rose-600 to-red-700',
        badge: 'Kundalik Chiqim',
        badgeColor: 'bg-rose-600',
      },
      // POS & SALES
      {
        id: 'receipt_studio',
        slug: 'receipt_studio',
        title: 'POS Chek Dizayni (1:1 Reference)',
        description: 'Sahar.uz xarid cheki, xatcho‘p kupon va 80mm termo printer studiyasi',
        category: 'pos',
        icon: FileText,
        color: 'from-red-600 to-rose-700',
        badge: '1:1 Ready',
        badgeColor: 'bg-red-600',
      },
      {
        id: 'pos',
        slug: 'pos',
        title: 'Kassa & Offline POS',
        description: 'Chek chiqarish, QR skaner va keshbek hisobi',
        category: 'pos',
        icon: Coins,
        color: 'from-rose-600 to-red-700',
        badge: 'POS Faol',
        badgeColor: 'bg-emerald-600',
      },
      {
        id: 'pos_employees',
        slug: 'pos_employees',
        title: 'Xodimlar va kassirlar',
        description: 'Kassir PIN-kodlari, filial huquqlari, sessiyalar va POS audit jurnali',
        category: 'pos',
        icon: UserCheck,
        color: 'from-red-600 to-rose-700',
        badge: 'Super Admin',
        badgeColor: 'bg-red-600',
        isSuperAdminOnly: true,
      },
      {
        id: 'daily_cash',
        slug: 'daily-cash',
        title: 'Kunlik Kassa (Audit & Yopish)',
        description: 'Kunlik naqd va elektron kassa, kirim-chiqim, non va firma to‘lovlari, kamomad nazorati',
        category: 'pos',
        icon: Coins,
        color: 'from-amber-500 to-orange-600',
        badge: 'Yangi modul',
        badgeColor: 'bg-amber-600',
      },
      {
        id: 'pos_receipts',
        slug: 'cheklar',
        title: 'Cheklar & Kvitansiyalar',
        description: 'Barcha kassa cheklari, to‘lov kvitansiyalari va qaytarmalar jurnali',
        category: 'pos',
        icon: Receipt,
        color: 'from-blue-600 to-indigo-700',
      },
      {
        id: 'cash_history',
        slug: 'kassa-tarixi',
        title: 'Kassa tarixi (Z-Hisobotlar)',
        description: 'Kunlik smenalar arxivi, yopilgan kassalar balansi va tafsilotlar',
        category: 'pos',
        icon: BookOpen,
        color: 'from-emerald-600 to-teal-700',
      },
      {
        id: 'pricing',
        slug: 'pricing',
        title: 'Narxlar va marja tahlili',
        description: 'Tannarx, rentabellik, marja va narxlar auditi',
        category: 'pos',
        icon: DollarSign,
        color: 'from-emerald-600 to-teal-700',
      },
      {
        id: 'payments',
        slug: 'payments',
        title: 'To‘lov shlyuzlari',
        description: 'Click, Payme, Uzum va to‘lov auditi',
        category: 'pos',
        icon: CreditCard,
        color: 'from-purple-600 to-indigo-700',
      },
      {
        id: 'cashback',
        slug: 'cashback',
        title: 'Keshbek va sodiqlik',
        description: 'Mijozlar to‘plagan ballari va keshbek balansi',
        category: 'pos',
        icon: Coins,
        color: 'from-amber-600 to-orange-700',
      },

      // PRODUCTS & WAREHOUSE
      {
        id: 'products',
        slug: 'products',
        title: 'Mahsulotlar katalogi',
        description: 'Katalog, tovar qo‘shish, narx va qoldiq tahrirlash',
        category: 'products',
        icon: Package,
        color: 'from-blue-600 to-indigo-700',
        badge: 'To‘liq CRUD',
      },
      {
        id: 'categories',
        slug: 'categories',
        title: 'Kategoriyalar',
        description: 'Kategoriya daraxti, tartiblash va toifalar',
        category: 'products',
        icon: FolderTree,
        color: 'from-indigo-600 to-violet-700',
      },
      {
        id: 'inventory',
        slug: 'inventory',
        title: 'Ombor & Zaxira',
        description: 'Qoldiqlar, partiyalar, minimal limitlar',
        category: 'products',
        icon: Layers,
        color: 'from-amber-500 to-orange-600',
        badge: lowStock > 0 ? `${lowStock} kam` : undefined,
        badgeColor: 'bg-amber-600',
      },
      {
        id: 'inbound_ocr',
        slug: 'inbound_ocr',
        title: 'Tovar qabul & Nakladnoy (OCR)',
        description: 'AI orqali nakladnoy rasmini o‘qish va kirim qilish',
        category: 'products',
        icon: FileText,
        color: 'from-emerald-600 to-green-700',
        badge: 'AI Smart',
        badgeColor: 'bg-emerald-600',
      },
      {
        id: 'labels',
        slug: 'labels',
        title: 'Narx yorliqlari (Print)',
        description: 'Shtrix-kodli narx yorliqlarini chop etish',
        category: 'products',
        icon: Tag,
        color: 'from-orange-500 to-amber-600',
      },

      // ORDERS & DELIVERY
      {
        id: 'orders',
        slug: 'orders',
        title: 'Buyurtmalar boshqaruvi',
        description: 'Yangi, tayyorlanayotgan, yetkazilayotgan buyurtmalar',
        category: 'orders',
        icon: ShoppingCart,
        color: 'from-orange-600 to-red-600',
        badge: pendingOrders > 0 ? `${pendingOrders} yangi` : undefined,
        badgeColor: 'bg-red-600',
      },
      {
        id: 'couriers',
        slug: 'couriers',
        title: 'Kuryerlar parki',
        description: 'Kuryerlar ro‘yxati, GPS va faol topshiriqlar',
        category: 'delivery',
        icon: Truck,
        color: 'from-sky-600 to-blue-700',
      },
      {
        id: 'delivery',
        slug: 'delivery',
        title: 'Yetkazib berish sozlamalari',
        description: 'Vaqt slotlari, tariflar va shartlar',
        category: 'delivery',
        icon: Truck,
        color: 'from-indigo-600 to-blue-600',
      },
      {
        id: 'branches',
        slug: 'branches',
        title: 'Filiallar & Hududlar',
        description: 'Geografik zonalar, radiuslar va xarita nuqtalari',
        category: 'delivery',
        icon: MapPin,
        color: 'from-rose-500 to-red-600',
      },

      // CUSTOMERS & CRM
      {
        id: 'customers',
        slug: 'customers',
        title: 'Mijozlar bazasi (CRM)',
        description: 'Barcha xaridorlar, telefon, telegram va xarid tarixi',
        category: 'customers',
        icon: Users,
        color: 'from-teal-600 to-emerald-700',
      },

      // ANALYTICS & KPI
      {
        id: 'growth',
        slug: 'growth',
        title: '🚀 O‘sish markazi',
        description: 'AI Daily Growth Coach: Kunlik target, tavsiyalar, soatlik kassa tezligi va o‘sish salomatligi',
        category: 'analytics',
        icon: Zap,
        color: 'from-rose-600 via-red-600 to-amber-600',
        badge: 'AI Coach',
        badgeColor: 'bg-red-600',
      },
      {
        id: 'analytics',
        slug: 'analytics',
        title: 'Biznes analitikasi',
        description: 'Savdo, tushum, foyda, xarajatlar va biznes dinamikasini bir joyda tahlil qilish',
        category: 'analytics',
        icon: BarChart3,
        color: 'from-emerald-600 via-teal-600 to-indigo-700',
        badge: 'Yagona BI',
        badgeColor: 'bg-emerald-600',
      },
      {
        id: 'product_analytics',
        slug: 'product_analytics',
        title: 'Mahsulotlar tahlili',
        description: 'TOP ko‘p sotilgan va kam sotilgan mahsulotlar',
        category: 'analytics',
        icon: Package,
        color: 'from-amber-600 to-orange-700',
      },
      {
        id: 'search_analytics',
        slug: 'search_analytics',
        title: 'Qidiruv intelligence',
        description: 'Mijozlar nimani qidirmoqda va topilmagan so‘rovlar',
        category: 'analytics',
        icon: Search,
        color: 'from-blue-600 to-indigo-600',
      },
      {
        id: 'peak_hours',
        slug: 'peak_hours',
        title: 'Peak Hours (24h)',
        description: 'Eng tig‘iz buyurtma soatlari va faollik xaritasi',
        category: 'analytics',
        icon: Clock,
        color: 'from-purple-600 to-slate-800',
      },

      // MARKETING & PROMOTIONS
      {
        id: 'banners',
        slug: 'banners',
        title: 'Bannerlar va reklamalar',
        description: 'Mini App bosh sahifa slider bannerlarini yaratish, tahrirlash va tartiblash',
        category: 'marketing',
        icon: ImageIcon,
        color: 'from-red-600 to-amber-600',
      },
      {
        id: 'marketing',
        slug: 'marketing',
        title: 'Aksiyalar & Chegirmalar',
        description: 'Flash sale, maxsus aksiyalar va chegirma bannerlari',
        category: 'marketing',
        icon: Sparkles,
        color: 'from-pink-600 to-rose-700',
      },
      {
        id: 'promo_vouchers',
        slug: 'promo_vouchers',
        title: 'Promo vaucherlar & Promokodlar',
        description: 'Promokodlar, foydalanish limitlari va muddatlari',
        category: 'marketing',
        icon: Ticket,
        color: 'from-rose-600 to-orange-600',
      },
      {
        id: 'bundles',
        slug: 'bundles',
        title: 'Mahsulot to‘plamlari (Bundles)',
        description: 'Kombinatsiyalangan to‘plamlar va komplekt narxlar',
        category: 'marketing',
        icon: Gift,
        color: 'from-amber-500 to-red-600',
      },

      // TEAM & RBAC
      {
        id: 'admins',
        slug: 'admins',
        title: 'Xodimlar & Adminlar',
        description: 'Adminlar, kassirlar, kuryerlar va operatorlar',
        category: 'system',
        icon: Users,
        color: 'from-blue-600 to-indigo-700',
      },
      {
        id: 'roles',
        slug: 'roles',
        title: 'Ruxsatlar & Huquqlar (RBAC)',
        description: 'Rollar, modullarga ruxsat berish va taqiqlash',
        category: 'system',
        icon: ShieldCheck,
        color: 'from-emerald-600 to-teal-700',
        isSuperAdminOnly: true,
      },
      {
        id: 'security',
        slug: 'security',
        title: 'Xavfsizlik & PIN kod',
        description: 'Super Admin PIN, 2FA va sessiyalar nazorati',
        category: 'system',
        icon: Shield,
        color: 'from-slate-700 to-stone-900',
        isSuperAdminOnly: true,
      },
      {
        id: 'audit',
        slug: 'audit',
        title: 'Audit jurnali (Logs)',
        description: 'Barcha narx, tovar va tizim o‘zgarishlari tarixi',
        category: 'system',
        icon: Activity,
        color: 'from-sky-700 to-blue-900',
      },
      {
        id: 'settings',
        slug: 'settings',
        title: 'Tizim sozlamalari',
        description: 'Kompaniya rekvizitlari, banner, valyuta va qoidalar',
        category: 'system',
        icon: Settings,
        color: 'from-stone-700 to-slate-800',
      },
      {
        id: 'languages',
        slug: 'languages',
        title: 'Tillar va tarjimalar',
        description: 'O‘zbekcha, Ruscha tarjimalar va interfeys matnlari',
        category: 'system',
        icon: Globe,
        color: 'from-indigo-600 to-purple-700',
      },
      {
        id: 'health',
        slug: 'health',
        title: '24/7 Tizim holati',
        description: 'Server diagnostikasi, xotira va ma’lumotlar bazasi',
        category: 'system',
        icon: Activity,
        color: 'from-emerald-600 to-teal-700',
        badge: '🟢 Barqaror',
        badgeColor: 'bg-emerald-600',
      },

      // SAHAR AI
      {
        id: 'sahar_ai',
        slug: 'sahar_ai',
        title: 'SAHAR AI Yordamchi',
        description: 'Sun’iy intellekt orqali savdo tahlili va buyruqlar',
        category: 'ai',
        icon: Bot,
        color: 'from-purple-600 to-indigo-700',
        badge: 'AI Smart',
        badgeColor: 'bg-purple-600',
      },
    ],
    [pendingOrders, lowStock]
  );

  const filteredModules = useMemo(() => {
    return modules.filter((m) => {
      // Permission check
      if (m.isSuperAdminOnly && !isSuperAdmin) return false;

      // Category check
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'system' && (m.category === 'system' || m.id === 'roles' || m.id === 'security' || m.id === 'audit' || m.id === 'settings' || m.id === 'languages' || m.id === 'health')) {
          // match
        } else if (m.category !== selectedCategory) {
          return false;
        }
      }

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q)
      );
    });
  }, [modules, selectedCategory, searchQuery, isSuperAdmin]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 w-screen h-[100dvh] max-h-[100dvh] bg-[#F8FAFC] flex flex-col overflow-hidden text-slate-900 select-none animate-in fade-in duration-150"
      style={{
        width: '100vw',
        height: '100dvh',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* 1. Sleek Compact Header */}
      <div className="bg-gradient-to-r from-[#990000] via-[#B30000] to-[#800000] text-white px-3 sm:px-5 py-2 flex items-center justify-between shadow-md shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white transition-all cursor-pointer border border-white/20 flex items-center justify-center gap-1 text-xs font-bold shrink-0"
            title="Orqaga"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="hidden xs:inline">Orqaga</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-heading font-black text-sm sm:text-base tracking-tight truncate text-white">
                ⚙️ SAHAR.UZ ADMIN ENGINE
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-[9px] font-black uppercase tracking-wider shrink-0 font-mono">
                {modules.length} ta modul
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-red-100 font-medium truncate">
              Barcha boshqaruv bo‘limlari va servislar katalogi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onExitToCustomerView && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onExitToCustomerView();
              }}
              className="min-h-[44px] p-2 sm:px-3 sm:py-2 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white text-xs font-bold transition-all cursor-pointer border border-white/20 flex items-center gap-1.5"
              title="Do‘konga qaytish"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Do‘konga qaytish</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white transition-all cursor-pointer border border-white/20 flex items-center justify-center"
            title="Yopish"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 2. Compact Search & Filter Bar (NO autoFocus!) */}
      <div className="px-3 sm:px-5 py-2 bg-white border-b border-slate-200 shrink-0 space-y-1.5">
        <div className="relative flex items-center bg-slate-50 rounded-xl border border-slate-200 focus-within:border-red-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-red-100 transition-all">
          <div className="pl-3 pr-2 text-slate-400 shrink-0">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="🔍 Modul, bo‘lim yoki vazifani qidiring..."
            className="w-full py-2 pr-3 text-xs sm:text-sm font-semibold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-400"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="pr-3 text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
            >
              Tozalash
            </button>
          )}
        </div>

        {/* Category Chips - Horizontal scroll with compact height */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar text-xs">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Spacious Modules Viewport (Generous space for modules) */}
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-5 overscroll-contain">
        {filteredModules.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-xs sm:text-sm space-y-2">
            <div className="text-3xl">🔍</div>
            <p className="font-bold">Hech qanday modul topilmadi</p>
            <p className="text-xs text-slate-400">Qidiruv so‘zini o‘zgartirib ko‘ring</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
            {filteredModules.map((m) => {
              const Icon = m.icon;
              const isActive = activeModule === m.slug || activeModule === m.id;

              return (
                <div
                  key={m.id}
                  onClick={() => {
                    if (m.id === 'receipt_studio') {
                      setShowReceiptStudio(true);
                      return;
                    }
                    onSelectModule(m.slug);
                    onClose();
                  }}
                  className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between relative group ${
                    isActive
                      ? 'bg-red-50/80 border-red-500 shadow-sm ring-1 ring-red-400'
                      : 'bg-white hover:bg-slate-50 border-slate-200/90 hover:border-slate-300 shadow-2xs hover:shadow-xs'
                  }`}
                >
                  {/* Top row: Icon Squircle + Badge */}
                  <div className="flex items-center justify-between gap-1.5 mb-2">
                    <div
                      className={`w-9 h-9 rounded-xl bg-linear-to-tr ${m.color} text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform duration-200 border border-white/20`}
                    >
                      <Icon className="w-4.5 h-4.5 stroke-[2.2]" />
                    </div>
                    {m.badge ? (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[9px] font-black text-white uppercase tracking-wider shrink-0 ${
                          m.badgeColor || 'bg-slate-700'
                        }`}
                      >
                        {m.badge}
                      </span>
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    )}
                  </div>

                  {/* Title & Subtitle */}
                  <div className="min-w-0 flex-1 flex flex-col justify-between">
                    <h4 className="text-xs sm:text-sm font-heading font-black text-slate-900 group-hover:text-red-600 transition-colors line-clamp-1 leading-snug">
                      {m.title}
                    </h4>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 leading-tight line-clamp-2 mt-1">
                      {m.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Compact Single-Line Footer */}
      <div className="py-2 px-4 bg-white border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="font-semibold">SAHAR.UZ Enterprise Engine</span>
        </div>
        <span className="font-mono font-bold text-[10px] text-slate-600">
          {filteredModules.length} / {modules.length} modul
        </span>
      </div>

      {/* POS Receipt Studio Modal */}
      <PremiumReceiptModal
        isOpen={showReceiptStudio}
        onClose={() => setShowReceiptStudio(false)}
      />
    </div>
  );
};
