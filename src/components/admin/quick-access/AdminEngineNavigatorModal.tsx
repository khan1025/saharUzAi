import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  LayoutDashboard,
  Package,
  Layers,
  ShoppingBag,
  Coins,
  QrCode,
  Archive,
  Truck,
  Users,
  BarChart3,
  TrendingUp,
  FileText,
  Crown,
  UserCheck,
  ShieldCheck,
  Shield,
  Key,
  Activity,
  Flame,
  Ticket,
  Zap,
  Image as ImageIcon,
  Bell,
  Gift,
  Star,
  Settings,
  Receipt,
  CreditCard,
  Clock,
  MapPin,
  Bot,
  ChevronRight,
  ExternalLink,
  Sparkles,
  Barcode,
  Globe,
  Sliders,
  Radio,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { AdminUser, QuickAccessDashboardStats } from '../../../types';

export interface AdminEngineModuleItem {
  id: string;
  title: string;
  category:
    | 'ASOSIY BOSHQARUV'
    | 'SAVDO VA OPERATSIYALAR'
    | 'MIJOZ VA YETKAZIB BERISH'
    | 'ANALITIKA'
    | 'ADMIN VA XODIMLAR'
    | 'MARKETING'
    | 'TIZIM'
    | 'AI';
  description: string;
  icon: React.ElementType;
  iconColor: string;
  badge?: string | number | null;
  badgeColor?: string;
  allowedRoles?: string[]; // undefined means super_admin & admin
  requiredPermission?: string;
  // Navigation target: either quick access tab or admin engine drawer tab
  targetType: 'quick_tab' | 'header_tab' | 'modal' | 'engine_tab';
  targetValue: string;
  extraAction?: () => void;
  keywords: string[];
}

interface AdminEngineNavigatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  adminUser: AdminUser | null;
  isSuperAdmin: boolean;
  stats: QuickAccessDashboardStats | null;
  ordersCount: number;
  customersCount: number;
  stockCount: number;
  adminsCount: number;
  onSelectModule: (module: AdminEngineModuleItem) => void;
}

export const AdminEngineNavigatorModal: React.FC<AdminEngineNavigatorModalProps> = ({
  isOpen,
  onClose,
  adminUser,
  isSuperAdmin,
  stats,
  ordersCount,
  customersCount,
  stockCount,
  adminsCount,
  onSelectModule,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const pendingOrders = stats?.orderStatusCounts?.pending ?? stats?.newOrdersCount ?? 0;
  const lowStock = stats?.lowStockCount ?? 0;
  const activeAlerts = (stats?.lowStockCount || 0) + (stats?.expiringSoonCount || 0);
  const onDeliveryCount = stats?.orderStatusCounts?.delivery ?? 0;

  // Comprehensive registry of ALL Admin Engine modules
  const allModules: AdminEngineModuleItem[] = useMemo(() => [
    // ==========================================
    // 1. ASOSIY BOSHQARUV
    // ==========================================
    {
      id: 'mod-dashboard',
      title: 'Boshqaruv Paneli (Dashboard)',
      category: 'ASOSIY BOSHQARUV',
      description: 'KPI kartalar, kunlik tushum va asosiy ko‘rsatkichlar',
      icon: LayoutDashboard,
      iconColor: 'text-red-500 bg-red-50 dark:bg-red-950/40',
      targetType: 'header_tab',
      targetValue: 'dashboard',
      keywords: ['dashboard', 'asosiy', 'kpi', 'panel', 'boshqaruv'],
    },
    {
      id: 'mod-orders',
      title: 'Buyurtmalar (Orders)',
      category: 'ASOSIY BOSHQARUV',
      description: 'Barcha yangi, kutilayotgan, tayyor va yetkazilgan buyurtmalar',
      icon: Package,
      iconColor: 'text-orange-500 bg-orange-50 dark:bg-orange-950/40',
      badge: pendingOrders > 0 ? pendingOrders : (ordersCount > 0 ? `${ordersCount} ta` : null),
      badgeColor: pendingOrders > 0 ? 'bg-red-500 text-white' : 'bg-stone-100 text-stone-700',
      targetType: 'quick_tab',
      targetValue: 'orders',
      keywords: ['buyurtma', 'buyurtmalar', 'orders', 'yangi', 'pending', 'yetkazish'],
    },
    {
      id: 'mod-products',
      title: 'Mahsulotlar (Katalog)',
      category: 'ASOSIY BOSHQARUV',
      description: 'Narxlar, tovar kartalari, rasmlar, shtrix-kod va modifikatsiyalar',
      icon: Tag,
      iconColor: 'text-red-600 bg-red-50 dark:bg-red-950/40',
      badge: `${stockCount} ta`,
      badgeColor: 'bg-stone-100 text-stone-700',
      targetType: 'quick_tab',
      targetValue: 'stock',
      keywords: ['mahsulot', 'mahsulotlar', 'tovar', 'katalog', 'products', 'narx', 'rasm'],
    },
    {
      id: 'mod-categories',
      title: 'Kategoriyalar & Bo‘limlar',
      category: 'ASOSIY BOSHQARUV',
      description: 'Do‘kon bo‘limlari, saralash tartibi va toifa rasmlari',
      icon: Layers,
      iconColor: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40',
      targetType: 'engine_tab',
      targetValue: 'categories',
      keywords: ['kategoriya', 'kategoriyalar', 'bolim', 'toifa', 'categories'],
    },

    // ==========================================
    // 2. SAVDO VA OPERATSIYALAR
    // ==========================================
    {
      id: 'mod-pos',
      title: 'Offline POS & Kassa',
      category: 'SAVDO VA OPERATSIYALAR',
      description: 'Tezkor shtrix-kod skaner, mijoz QR-kodi va to‘lov qabul qilish',
      icon: Receipt,
      iconColor: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      allowedRoles: ['super_admin', 'admin', 'cashier', 'kassir'],
      targetType: 'quick_tab',
      targetValue: 'cashback_pos',
      keywords: ['kassa', 'pos', 'offline', 'chek', 'sotuv', 'scanner'],
    },
    {
      id: 'mod-sales',
      title: 'Sotuvlar & Kunlik Cheklar',
      category: 'SAVDO VA OPERATSIYALAR',
      description: 'Kunlik smena cheklari, to‘lov turlari va kassa auditi',
      icon: ShoppingBag,
      iconColor: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
      allowedRoles: ['super_admin', 'admin', 'cashier', 'kassir'],
      targetType: 'quick_tab',
      targetValue: 'daily_sales',
      keywords: ['sotuv', 'sotuvlar', 'chek', 'tushum', 'sales', 'kunlik'],
    },
    {
      id: 'mod-inbound',
      title: 'Tovar Kirimi (Inbound Goods)',
      category: 'SAVDO VA OPERATSIYALAR',
      description: 'Yangi tovarlarni omborga qabul qilish: kamera, qo‘lda yoki batch',
      icon: QrCode,
      iconColor: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      targetType: 'quick_tab',
      targetValue: 'inbound',
      keywords: ['kirim', 'tovar kirimi', 'inbound', 'prikhod', 'omborga qabul'],
    },
    {
      id: 'mod-inventory',
      title: 'Qoldiq & Ombor (Inventory)',
      category: 'SAVDO VA OPERATSIYALAR',
      description: 'Mavjud tovar qoldiqlari, partiyalar, kam qolganlar va harakatlar',
      icon: Archive,
      iconColor: 'text-purple-600 bg-purple-50 dark:bg-purple-950/40',
      badge: lowStock > 0 ? `${lowStock} kam` : null,
      badgeColor: 'bg-rose-500 text-white',
      targetType: 'quick_tab',
      targetValue: 'stock',
      keywords: ['qoldiq', 'ombor', 'inventory', 'stock', 'partiya', 'kam qolgan'],
    },
    {
      id: 'mod-cashback',
      title: 'Cashback & Sodiqlik (Loyalty)',
      category: 'SAVDO VA OPERATSIYALAR',
      description: 'Mijozlarga cashback hisoblash, bonus ballar va chegirmalar',
      icon: Coins,
      iconColor: 'text-amber-500 bg-amber-50 dark:bg-amber-950/40',
      allowedRoles: ['super_admin', 'admin', 'cashier', 'kassir'],
      targetType: 'quick_tab',
      targetValue: 'cashback_pos',
      keywords: ['cashback', 'ball', 'bonus', 'sodiqlik', 'loyalty', 'keshbek'],
    },

    // ==========================================
    // 3. MIJOZ VA YETKAZIB BERISH
    // ==========================================
    {
      id: 'mod-customers',
      title: 'Mijozlar Boshqaruvi',
      category: 'MIJOZ VA YETKAZIB BERISH',
      description: 'Ro‘yxatdan o‘tgan mijozlar, buyurtmalar tarixi va balans',
      icon: Users,
      iconColor: 'text-teal-600 bg-teal-50 dark:bg-teal-950/40',
      badge: customersCount > 0 ? `${customersCount} nafar` : null,
      badgeColor: 'bg-stone-100 text-stone-700',
      targetType: 'quick_tab',
      targetValue: 'customers',
      keywords: ['mijoz', 'mijozlar', 'xaridor', 'customers', 'telefon', 'profil'],
    },
    {
      id: 'mod-couriers',
      title: 'Kuryerlar & Yetkazib Beruvchilar',
      category: 'MIJOZ VA YETKAZIB BERISH',
      description: 'Kuryerlar ro‘yxati, transport turlari va smena holati',
      icon: Truck,
      iconColor: 'text-sky-600 bg-sky-50 dark:bg-sky-950/40',
      badge: onDeliveryCount > 0 ? `${onDeliveryCount} yo‘lda` : null,
      badgeColor: 'bg-sky-500 text-white',
      allowedRoles: ['super_admin', 'admin', 'courier'],
      targetType: 'engine_tab',
      targetValue: 'couriers',
      keywords: ['kuryer', 'kuryerlar', 'yetkazish', 'transport', 'courier', 'dostavka'],
    },
    {
      id: 'mod-delivery',
      title: 'Yetkazib Berish Jarayoni',
      category: 'MIJOZ VA YETKAZIB BERISH',
      description: 'Aktiv topshiriqlar, manzil xaritasi va topshirish statuslari',
      icon: MapPin,
      iconColor: 'text-blue-500 bg-blue-50 dark:bg-blue-950/40',
      allowedRoles: ['super_admin', 'admin', 'courier'],
      targetType: 'quick_tab',
      targetValue: 'orders',
      keywords: ['yetkazib berish', 'dostavka', 'marshrut', 'xarita', 'gps'],
    },
    {
      id: 'mod-delivery-settings',
      title: 'Manzillar & Yetkazib Berish Narxlari',
      category: 'MIJOZ VA YETKAZIB BERISH',
      description: 'Tariflar (km/baza), radius, minimal buyurtma va vaqt zonalari',
      icon: SlidersHorizontal,
      iconColor: 'text-slate-600 bg-slate-50 dark:bg-slate-900',
      targetType: 'engine_tab',
      targetValue: 'delivery_slots',
      keywords: ['manzil', 'yetkazish sozlama', 'tarif', 'zona', 'narx', 'masofa'],
    },

    // ==========================================
    // 4. ANALITIKA
    // ==========================================
    {
      id: 'mod-stats',
      title: 'Umumiy Statistika',
      category: 'ANALITIKA',
      description: 'Asosiy grafiklar, sotuv sur’ati va dinamika',
      icon: BarChart3,
      iconColor: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      targetType: 'quick_tab',
      targetValue: 'stats',
      keywords: ['statistika', 'grafik', 'dinamika', 'stats', 'tahlil'],
    },
    {
      id: 'mod-reports',
      title: 'Hisobotlar Markazi (Reports)',
      category: 'ANALITIKA',
      description: 'Kunlik, oylik va davriy savdo va tovar hisobotlari',
      icon: FileText,
      iconColor: 'text-blue-700 bg-blue-50 dark:bg-blue-950/40',
      targetType: 'engine_tab',
      targetValue: 'analytics',
      keywords: ['hisobot', 'hisobotlar', 'otchet', 'reports', 'eksport'],
    },
    {
      id: 'mod-sales-analytics',
      title: 'Savdo & Foyda Analitikasi',
      category: 'ANALITIKA',
      description: 'Tannarx, marja, yalpi daromad va sof foyda hisobi',
      icon: TrendingUp,
      iconColor: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40',
      targetType: 'engine_tab',
      targetValue: 'pricing',
      keywords: ['foyda', 'savdo analitikasi', 'tannarx', 'marja', 'profit', 'daromad'],
    },
    {
      id: 'mod-product-analytics',
      title: 'Mahsulot Analitikasi (TOP / Kam)',
      category: 'ANALITIKA',
      description: 'Eng ko‘p va kam sotilgan mahsulotlar reytingi',
      icon: Sparkles,
      iconColor: 'text-amber-600 bg-amber-50 dark:bg-amber-950/40',
      targetType: 'quick_tab',
      targetValue: 'stats',
      keywords: ['top mahsulot', 'reyting', 'kam sotilgan', 'mahsulot tahlili'],
    },

    // ==========================================
    // 5. ADMIN VA XODIMLAR
    // ==========================================
    {
      id: 'mod-admins',
      title: 'Adminlar & Rahbariyat',
      category: 'ADMIN VA XODIMLAR',
      description: 'Adminlar ro‘yxati, yangi admin biriktirish va Telegram ID',
      icon: Crown,
      iconColor: 'text-amber-500 bg-amber-50 dark:bg-amber-950/40',
      badge: adminsCount > 0 ? `${adminsCount} ta` : null,
      badgeColor: 'bg-stone-100 text-stone-700',
      targetType: 'quick_tab',
      targetValue: 'add_admin',
      keywords: ['admin', 'adminlar', 'rahbariyat', 'super admin', 'boshqaruvchi'],
    },
    {
      id: 'mod-staff',
      title: 'Xodimlar & Jamoa (Team)',
      category: 'ADMIN VA XODIMLAR',
      description: 'Kassirlar, omborchilar, operatorlar va kuryerlar ro‘yxati',
      icon: UserCheck,
      iconColor: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/40',
      targetType: 'engine_tab',
      targetValue: 'team',
      keywords: ['xodim', 'xodimlar', 'kadrlar', 'jamoa', 'team', 'staff'],
    },
    {
      id: 'mod-roles',
      title: 'Rollar & Huquqlar (RBAC)',
      category: 'ADMIN VA XODIMLAR',
      description: 'Lavozimlar bo‘yicha vakolatlar va kirish darajalarini cheklash',
      icon: ShieldCheck,
      iconColor: 'text-purple-600 bg-purple-50 dark:bg-purple-950/40',
      targetType: 'header_tab',
      targetValue: 'security',
      keywords: ['rol', 'rollar', 'huquq', 'permissions', 'rbac', 'vakolat'],
    },
    {
      id: 'mod-audit-logs',
      title: 'Faoliyat Jurnali (Audit & Activity Logs)',
      category: 'ADMIN VA XODIMLAR',
      description: 'Kim qachon qaysi narxni yoki statusni o‘zgartirganligi tarixi',
      icon: Activity,
      iconColor: 'text-stone-700 bg-stone-100 dark:bg-stone-800',
      targetType: 'header_tab',
      targetValue: 'security',
      keywords: ['audit', 'logs', 'tarix', 'amallar', 'xavfsizlik jurnali'],
    },

    // ==========================================
    // 6. MARKETING
    // ==========================================
    {
      id: 'mod-banners',
      title: 'Bannerlar va reklamalar',
      category: 'MARKETING',
      description: 'Mini App bosh sahifa dinamik slider bannerlari',
      icon: ImageIcon,
      iconColor: 'text-red-600 bg-red-50 dark:bg-red-950/40',
      targetType: 'engine_tab',
      targetValue: 'banners',
      keywords: ['banner', 'bannerlar', 'reklama', 'slider', 'hero'],
    },
    {
      id: 'mod-promotions',
      title: 'Aksiyalar & Flash Sale',
      category: 'MARKETING',
      description: 'Maxsus chegirmalar va aksiyalar',
      icon: Flame,
      iconColor: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      targetType: 'engine_tab',
      targetValue: 'promotions',
      keywords: ['aksiya', 'chegirma', 'promotions', 'flash sale'],
    },
    {
      id: 'mod-promocodes',
      title: 'Promokodlar & Vautcherlar',
      category: 'MARKETING',
      description: 'Chegirma promokodlari, muddat va chegirma foizlari',
      icon: Ticket,
      iconColor: 'text-pink-600 bg-pink-50 dark:bg-pink-950/40',
      targetType: 'engine_tab',
      targetValue: 'promotions',
      keywords: ['promokod', 'vaucher', 'kupon', 'chegirma kodi'],
    },
    {
      id: 'mod-bundles',
      title: 'Komplektlar / Paketlar (Bundles)',
      category: 'MARKETING',
      description: 'Birga xarid uchun tejamkor tovar to‘plamlari',
      icon: Package,
      iconColor: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40',
      targetType: 'engine_tab',
      targetValue: 'bundles',
      keywords: ['komplekt', 'paket', 'bundle', 'to‘plam', 'set'],
    },
    {
      id: 'mod-notifications',
      title: 'Bildirishnomalar & Xabarnomalar',
      category: 'MARKETING',
      description: 'Telegram bot orqali mijozlarga ommaviy xabarnomalar',
      icon: Bell,
      iconColor: 'text-amber-500 bg-amber-50 dark:bg-amber-950/40',
      targetType: 'engine_tab',
      targetValue: 'alerts',
      keywords: ['bildirishnoma', 'xabarnoma', 'push', 'notifications'],
    },
    {
      id: 'mod-bonuses',
      title: 'Tug‘ilgan Kun & Maxsus Bonuslar',
      category: 'MARKETING',
      description: 'Mijozlarning tug‘ilgan kuniga avtomatik sovg‘a bonuslari',
      icon: Gift,
      iconColor: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40',
      targetType: 'engine_tab',
      targetValue: 'bonuses',
      keywords: ['bonus', 'tugilgan kun', 'sovg‘a', 'ballar'],
    },
    {
      id: 'mod-reviews',
      title: 'Sharhlar & Mijoz Fikrlari',
      category: 'MARKETING',
      description: 'Mahsulotlarga yozilgan baholar va moderatsiya',
      icon: Star,
      iconColor: 'text-amber-400 bg-amber-50 dark:bg-amber-950/40',
      targetType: 'engine_tab',
      targetValue: 'reviews',
      keywords: ['sharh', 'baho', 'fikr', 'otzyv', 'reviews'],
    },

    // ==========================================
    // 7. TIZIM
    // ==========================================
    {
      id: 'mod-settings',
      title: 'Tizim Sozlamalari',
      category: 'TIZIM',
      description: 'Do‘kon nomi, qo‘llab-quvvatlash telefoni, ish vaqti va valyuta',
      icon: Settings,
      iconColor: 'text-slate-700 bg-slate-100 dark:bg-slate-800',
      targetType: 'header_tab',
      targetValue: 'settings',
      keywords: ['sozlama', 'sozlamalar', 'settings', 'tizim', 'ish vaqti'],
    },
    {
      id: 'mod-security',
      title: 'Xavfsizlik & Kirish',
      category: 'TIZIM',
      description: 'Parol yangilash, sessiyalar boshqaruvi va 2FA himoyasi',
      icon: Shield,
      iconColor: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      targetType: 'header_tab',
      targetValue: 'security',
      keywords: ['xavfsizlik', 'security', 'parol', 'sessiya', 'login'],
    },
    {
      id: 'mod-payments',
      title: 'To‘lov Tizimlari (Payment Methods)',
      category: 'TIZIM',
      description: 'Click, Payme, Xazna, Paynet, naqd va terminal to‘lovlari',
      icon: CreditCard,
      iconColor: 'text-blue-600 bg-blue-50 dark:bg-blue-950/40',
      targetType: 'engine_tab',
      targetValue: 'payments',
      keywords: ['to‘lov', 'tolov', 'click', 'payme', 'karta', 'naqd', 'payments'],
    },
    {
      id: 'mod-barcode',
      title: 'Shtrix-kod & QR Generator',
      category: 'TIZIM',
      description: 'Mahsulotlar uchun shtrix-kodlar va peshtaxta narxnoma yorliqlari',
      icon: Barcode,
      iconColor: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40',
      targetType: 'engine_tab',
      targetValue: 'inventory',
      keywords: ['barcode', 'shtrixkod', 'qr', 'etiketka', 'narxnoma'],
    },
    {
      id: 'mod-alerts',
      title: 'Tizim Alertlari & Ogohlantirishlar',
      category: 'TIZIM',
      description: 'Kam qolgan tovarlar, yaroqlilik muddati tugayotgan partiyalar',
      icon: Bell,
      iconColor: 'text-rose-600 bg-rose-50 dark:bg-rose-950/40',
      badge: activeAlerts > 0 ? `${activeAlerts} ta` : null,
      badgeColor: 'bg-rose-500 text-white',
      targetType: 'quick_tab',
      targetValue: 'alerts',
      keywords: ['alert', 'ogohlantirish', 'kam qoldi', 'muddati yaqin'],
    },

    // ==========================================
    // 8. AI (UNIVERSAL BUSINESS ASSISTANT)
    // ==========================================
    {
      id: 'mod-sahar-ai',
      title: 'SAHAR AI — Universal Business Assistant',
      category: 'AI',
      description: 'Savdo, tovarlar, zaxira va moliyaviy tahlil bo‘yicha sun’iy intellekt',
      icon: Bot,
      iconColor: 'text-purple-600 bg-purple-50 dark:bg-purple-950/40',
      badge: 'PRO',
      badgeColor: 'bg-linear-to-r from-purple-600 to-indigo-600 text-white',
      targetType: 'quick_tab',
      targetValue: 'sahar_ai',
      keywords: ['ai', 'sahar ai', 'yordamchi', 'suniy intellekt', 'bot', 'tahlil'],
    },
  ], [
    pendingOrders,
    ordersCount,
    stockCount,
    lowStock,
    customersCount,
    onDeliveryCount,
    adminsCount,
    activeAlerts,
  ]);

  // Role and Permission Filter
  const userRole = (adminUser?.role || '').toLowerCase().trim();
  const isCashier = userRole === 'cashier' || userRole === 'kassir';
  const isCourier = userRole === 'courier';

  const visibleModules = useMemo(() => {
    return allModules.filter((mod) => {
      // 1. Check Role constraints
      if (!isSuperAdmin) {
        if (isCashier) {
          // Cashier can only see cashier-allowed modules
          if (!mod.allowedRoles?.includes('cashier') && !mod.allowedRoles?.includes('kassir')) {
            return false;
          }
        } else if (isCourier) {
          // Courier can only see courier-allowed modules
          if (!mod.allowedRoles?.includes('courier')) {
            return false;
          }
        }
      }

      // 2. Category Filter
      if (selectedCategory !== 'all' && mod.category !== selectedCategory) {
        return false;
      }

      // 3. Search Filter
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.trim().toLowerCase();
        const inTitle = mod.title.toLowerCase().includes(q);
        const inDesc = mod.description.toLowerCase().includes(q);
        const inCat = mod.category.toLowerCase().includes(q);
        const inKw = mod.keywords.some((kw) => kw.toLowerCase().includes(q));
        return inTitle || inDesc || inCat || inKw;
      }

      return true;
    });
  }, [allModules, isSuperAdmin, isCashier, isCourier, selectedCategory, searchQuery]);

  // Group modules by Category
  const groupedModules = useMemo(() => {
    const groups: Record<string, AdminEngineModuleItem[]> = {};
    visibleModules.forEach((m) => {
      if (!groups[m.category]) {
        groups[m.category] = [];
      }
      groups[m.category].push(m);
    });
    return groups;
  }, [visibleModules]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/65 backdrop-blur-sm animate-in fade-in duration-200 flex justify-center items-end sm:items-center p-0 sm:p-4">
      {/* Container Card */}
      <div className="w-full max-w-4xl h-[92vh] sm:h-[86vh] bg-stone-50 dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl flex flex-col shadow-2xl overflow-hidden border border-stone-200/90 dark:border-stone-800 animate-in slide-in-from-bottom duration-200">
        {/* Top Header */}
        <div className="p-4 sm:p-5 bg-white dark:bg-stone-950 border-b border-stone-200 dark:border-stone-800 shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-red-600 via-rose-600 to-amber-500 text-white flex items-center justify-center font-black shadow-md shadow-red-600/30">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-stone-100">
                    SAHAR.UZ ADMIN ENGINE
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900">
                    {isSuperAdmin ? 'Super Admin' : (adminUser?.role?.toUpperCase() || 'Admin')}
                  </span>
                </div>
                <p className="text-xs text-stone-500 mt-0.5">
                  Barcha 31+ boshqaruv bo‘limlari va tizim sozlamalari
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-2xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 transition-colors cursor-pointer"
              aria-label="Yopish"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Search Input */}
          <div className="relative flex items-center bg-stone-100 dark:bg-stone-800/80 rounded-2xl border border-stone-200 dark:border-stone-700 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-100 transition-all">
            <div className="pl-3.5 pr-2 text-stone-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Bo‘limni qidirish... (Masalan: Mahsulot, Buyurtma, Kuryer, Statistika, Narx)"
              className="w-full py-2.5 pr-10 text-xs sm:text-sm font-semibold bg-transparent focus:outline-hidden text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 p-1 rounded-full text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            {[
              { id: 'all', label: 'Barchasi' },
              { id: 'ASOSIY BOSHQARUV', label: 'Asosiy boshqaruv' },
              { id: 'SAVDO VA OPERATSIYALAR', label: 'Savdo & POS' },
              { id: 'MIJOZ VA YETKAZIB BERISH', label: 'Mijoz & Yetkazish' },
              { id: 'ANALITIKA', label: 'Analitika' },
              { id: 'ADMIN VA XODIMLAR', label: 'Admin & Kadrlar' },
              { id: 'MARKETING', label: 'Marketing' },
              { id: 'TIZIM', label: 'Tizim' },
              { id: 'AI', label: 'SAHAR AI' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:bg-stone-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Modules Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
          {Object.keys(groupedModules).length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-stone-800 flex items-center justify-center mx-auto text-stone-400">
                <Search className="w-6 h-6" />
              </div>
              <p className="font-bold text-sm text-stone-700 dark:text-stone-300">
                «{searchQuery}» bo‘yicha bo‘lim topilmadi
              </p>
              <p className="text-xs text-stone-400">
                Qidiruv so‘zini o‘zgartiring yoki filtrlarni tozalang
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="mt-2 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
              >
                Barcha bo‘limlarni ko‘rsatish
              </button>
            </div>
          ) : (
            Object.entries(groupedModules).map(([categoryName, items]) => (
              <div key={categoryName} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-black uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    <span>{categoryName}</span>
                  </span>
                  <span className="text-[10px] font-mono text-stone-400">
                    {items.length} ta bo‘lim
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {items.map((mod) => {
                    const IconComp = mod.icon;
                    return (
                      <div
                        key={mod.id}
                        onClick={() => {
                          onSelectModule(mod);
                          onClose();
                        }}
                        className="p-3.5 bg-white dark:bg-stone-950 hover:bg-red-50/50 dark:hover:bg-red-950/20 rounded-2xl border border-stone-200/90 dark:border-stone-800/90 hover:border-red-300 dark:hover:border-red-900 flex items-center justify-between cursor-pointer transition-all shadow-2xs hover:shadow-xs group"
                      >
                        <div className="flex items-center gap-3 min-w-0 pr-2">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-bold transition-transform group-hover:scale-105 ${mod.iconColor}`}>
                            <IconComp className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 truncate group-hover:text-red-600 transition-colors">
                                {mod.title}
                              </h4>
                            </div>
                            <p className="text-[11px] text-stone-400 line-clamp-1 mt-0.5">
                              {mod.description}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {mod.badge && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${mod.badgeColor || 'bg-stone-100 text-stone-700'}`}>
                              {mod.badge}
                            </span>
                          )}
                          <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-red-500 group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer info */}
        <div className="p-3.5 bg-white dark:bg-stone-950 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs text-stone-500 shrink-0">
          <span>SAHAR.UZ Super Admin Engine v3.0</span>
          <span className="font-mono text-[11px]">Barcha huquqlar himoyalangan</span>
        </div>
      </div>
    </div>
  );
};
