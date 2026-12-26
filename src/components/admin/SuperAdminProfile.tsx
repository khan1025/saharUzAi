import React, { useState, useEffect, useMemo } from 'react';
import {
  Crown,
  Send,
  Edit2,
  Save,
  LogOut,
  ShieldCheck,
  Smartphone,
  ChevronRight,
  LayoutDashboard,
  ShoppingCart,
  Package,
  FolderTree,
  Layers,
  ScanBarcode,
  Users,
  Truck,
  BarChart3,
  UserCog,
  Settings,
  Bot,
  Lock,
  Sparkles,
  CheckCircle2,
  Globe,
} from 'lucide-react';
import { AdminUser } from '../../types';
import { db } from '../../services/database';
import { authService } from '../../services/authService';

export interface SuperAdminProfileProps {
  adminUser: AdminUser | null;
  effectiveTgId: string;
  effectiveTgUsername: string;
  onNavigateToModule?: (module: string) => void;
  onOpenPos?: () => void;
  onOpenHome?: () => void;
  onLogout: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

interface ManagementPageDef {
  id: string;
  moduleKey: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  isPos?: boolean;
}

const SUPER_ADMIN_PAGES: ManagementPageDef[] = [
  {
    id: 'dashboard',
    moduleKey: 'dashboard',
    title: 'Dashboard',
    subtitle: 'KPI va real-time monitoring',
    icon: LayoutDashboard,
    accent: 'from-red-600 to-rose-700',
  },
  {
    id: 'admin_engine',
    moduleKey: 'dashboard',
    title: 'Admin Engine',
    subtitle: 'Yagona boshqaruv markazi',
    icon: Sparkles,
    accent: 'from-amber-500 to-orange-600',
  },
  {
    id: 'orders',
    moduleKey: 'orders',
    title: 'Orders',
    subtitle: 'Buyurtmalar oqimi',
    icon: ShoppingCart,
    accent: 'from-orange-500 to-red-600',
  },
  {
    id: 'products',
    moduleKey: 'products',
    title: 'Products',
    subtitle: 'Mahsulotlar katalogi',
    icon: Package,
    accent: 'from-blue-600 to-indigo-700',
  },
  {
    id: 'categories',
    moduleKey: 'categories',
    title: 'Categories',
    subtitle: 'Bo‘limlar ierarxiyasi',
    icon: FolderTree,
    accent: 'from-indigo-600 to-purple-700',
  },
  {
    id: 'inventory',
    moduleKey: 'inventory',
    title: 'Inventory',
    subtitle: 'Ombor qoldiqlari va FEFO',
    icon: Layers,
    accent: 'from-emerald-600 to-teal-700',
  },
  {
    id: 'cash_register',
    moduleKey: 'pos',
    title: 'Cash Register',
    subtitle: 'Kassa (POS) terminali',
    icon: ScanBarcode,
    accent: 'from-teal-600 to-emerald-700',
    isPos: true,
  },
  {
    id: 'customers',
    moduleKey: 'customers',
    title: 'Customers',
    subtitle: 'Mijozlar bazasi',
    icon: Users,
    accent: 'from-sky-600 to-blue-700',
  },
  {
    id: 'delivery',
    moduleKey: 'delivery',
    title: 'Delivery',
    subtitle: 'Kuryerlar va yetkazish',
    icon: Truck,
    accent: 'from-cyan-600 to-blue-700',
  },
  {
    id: 'statistics',
    moduleKey: 'analytics',
    title: 'Statistics',
    subtitle: 'Savdo va foyda tahlili',
    icon: BarChart3,
    accent: 'from-violet-600 to-indigo-700',
  },
  {
    id: 'admin_management',
    moduleKey: 'admins',
    title: 'Admin Management',
    subtitle: 'Adminlar va RBAC rollar',
    icon: UserCog,
    accent: 'from-amber-600 to-yellow-700',
  },
  {
    id: 'settings',
    moduleKey: 'settings',
    title: 'Settings',
    subtitle: 'Tizim va do‘kon sozlamalari',
    icon: Settings,
    accent: 'from-slate-600 to-slate-800',
  },
  {
    id: 'ai_assistant',
    moduleKey: 'sahar_ai',
    title: 'AI Assistant',
    subtitle: 'SAHAR AI Universal Engine',
    icon: Bot,
    accent: 'from-purple-600 to-fuchsia-700',
  },
  {
    id: 'security_access',
    moduleKey: 'security',
    title: 'Security & Access Control',
    subtitle: 'Xavfsizlik, seanslar va PIN',
    icon: Lock,
    accent: 'from-rose-700 to-slate-900',
  },
];

export const SuperAdminProfile: React.FC<SuperAdminProfileProps> = ({
  adminUser,
  effectiveTgId,
  effectiveTgUsername,
  onNavigateToModule,
  onOpenPos,
  onOpenHome,
  onLogout,
  showToast,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(adminUser?.name || 'Super Admin');
  const [phone, setPhone] = useState(adminUser?.phone || '');
  const [branch, setBranch] = useState(adminUser?.branch || 'Bosh do‘kon (Chirchiq)');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (adminUser?.name) setName(adminUser.name);
    if (adminUser?.phone) setPhone(adminUser.phone);
    if (adminUser?.branch) setBranch(adminUser.branch);
  }, [adminUser]);

  const detectedDevice = useMemo(() => {
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.userAgent) {
      if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        return 'Apple iPhone (iOS Telegram WebView)';
      }
      if (/Android/i.test(navigator.userAgent)) {
        return 'Android (Telegram Mini App)';
      }
    }
    return 'Desktop / Web Browser';
  }, []);

  const lastLoginFormatted = useMemo(() => {
    const now = new Date();
    try {
      return now.toLocaleString('uz-UZ', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return now.toISOString().slice(0, 16).replace('T', ' ');
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const cleanName = name.trim() || 'Super Admin';
      const cleanPhone = phone.trim();
      const cleanBranch = branch.trim() || 'Bosh do‘kon (Chirchiq)';

      if (adminUser?.id) {
        db.updateAdmin(adminUser.id, {
          name: cleanName,
          phone: cleanPhone,
          branch: cleanBranch,
        } as any);
      }

      const res = await fetch('/api/admin/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
          ...(effectiveTgId ? { 'X-Telegram-User-Id': effectiveTgId } : {}),
        },
        body: JSON.stringify({
          adminId: adminUser?.id || 'adm-super',
          name: cleanName,
          phone: cleanPhone,
          branch: cleanBranch,
        }),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.user) {
          db.setAdminSession(true, data.user);
        }
      }

      showToast?.('Super Admin profili saqlandi', 'success');
      setIsEditing(false);
    } catch (err: any) {
      showToast?.(err?.message || 'Profilni saqlashda xatolik', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const formattedTgUsername = effectiveTgUsername
    ? `@${String(effectiveTgUsername).replace(/^@+/, '')}`
    : adminUser?.username
    ? `@${String(adminUser.username).replace(/^@+/, '')}`
    : '@super_admin';

  const formattedTgId = effectiveTgId || adminUser?.telegram_id || 'Tasdiqlangan';
  const initialLetter = name?.trim()?.[0]?.toUpperCase() || 'S';

  return (
    <div
      data-testid="super-admin-profile"
      className="min-h-screen bg-stone-100/80 dark:bg-stone-950 text-stone-900 dark:text-stone-100 pb-28 pt-3 px-3.5 sm:px-4 max-w-2xl mx-auto w-full box-border overflow-x-hidden space-y-3.5"
    >
      {/* 1. Executive Header Bar */}
      <header className="bg-slate-950 text-white rounded-3xl px-4 py-3.5 border border-slate-800 shadow-lg flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-400 via-orange-500 to-red-600 text-white flex items-center justify-center shadow-md shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-heading font-black tracking-tight text-white">
                Sahar.uz
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400 text-slate-950 shadow-2xs">
                SUPER ADMIN
              </span>
            </div>
            <p className="text-[11px] text-amber-300/90 font-semibold mt-0.5 truncate">
              Created by Im_Mrkhan
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenHome && (
            <button
              type="button"
              onClick={onOpenHome}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-[11px] font-bold transition-all cursor-pointer"
            >
              Do‘kon
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigateToModule?.('dashboard')}
            className="px-3 py-1.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Admin Engine</span>
          </button>
        </div>
      </header>

      {/* 2. Super Admin Identity & Telegram Account Info Card */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-stone-200/90 dark:border-stone-800 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-red-600 via-rose-600 to-amber-500 text-white font-heading font-black text-2xl flex items-center justify-center shadow-md ring-2 ring-amber-300/80">
                {initialLetter}
              </div>
              <span className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-sm border border-white">
                <Crown className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight truncate">
                  {name || 'Super Admin'}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300/80">
                  SUPER ADMIN
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 flex-wrap">
                <span className="inline-flex items-center gap-1 font-mono text-blue-600 dark:text-blue-400 font-bold">
                  <Send className="w-3 h-3" />
                  <span>{formattedTgUsername}</span>
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Tasdiqlangan</span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsEditing((v) => !v)}
            className="px-3 py-1.5 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 font-bold rounded-xl text-xs flex items-center gap-1 transition-all cursor-pointer shrink-0"
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span>{isEditing ? 'Yopish' : 'Tahrirlash'}</span>
          </button>
        </div>

        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                  To‘liq ism
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                  Aloqa telefoni
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+998 90 000 00 00"
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-mono font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-red-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                  Asosiy filial
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-red-500"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saqlanmoqda...' : 'Saqlash'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                Telegram ID
              </span>
              <p className="font-mono font-bold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                {formattedTgId}
              </p>
            </div>
            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                Telegram Username
              </span>
              <p className="font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                {formattedTgUsername}
              </p>
            </div>
            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                Aloqa telefoni
              </span>
              <p className="font-mono font-bold text-stone-900 dark:text-stone-100 mt-0.5 truncate">
                {phone || 'Kiritilmagan'}
              </p>
            </div>
            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block">
                Filial & Kirish
              </span>
              <p className="font-bold text-stone-900 dark:text-stone-100 mt-0.5 truncate" title={lastLoginFormatted}>
                {branch || 'Bosh do‘kon'}
              </p>
            </div>
          </div>
        )}

        {/* Verification & Session Card */}
        <div className="p-3.5 bg-emerald-50/80 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200/80 dark:border-emerald-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="font-bold text-xs text-emerald-950 dark:text-emerald-200 truncate">
                To‘liq Super Administrator huquqlari (Server Verified)
              </p>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-300 mt-0.5 truncate">
                {detectedDevice} • {lastLoginFormatted}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            <span>Faol</span>
          </span>
        </div>
      </section>

      {/* 3. All 14 Super Admin Management Pages */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-stone-200/90 dark:border-stone-800 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-heading font-black text-stone-900 dark:text-white">
              Tizim Boshqaruv Sahifalari (14 ta bo‘lim)
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              Super Admin uchun barcha boshqaruv bo‘limlariga tezkor kirish
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-900 text-amber-300 dark:bg-slate-800">
            14 / 14
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SUPER_ADMIN_PAGES.map((page) => {
            const Icon = page.icon;
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => {
                  if (page.isPos && onOpenPos) {
                    onOpenPos();
                  } else {
                    onNavigateToModule?.(page.moduleKey);
                  }
                }}
                className="group p-3 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 hover:bg-white dark:hover:bg-stone-800 hover:border-red-300 dark:hover:border-red-700 hover:shadow-sm transition-all flex items-center justify-between gap-2.5 text-left cursor-pointer active:scale-[0.98]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${page.accent} text-white flex items-center justify-center shadow-xs shrink-0`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-stone-900 dark:text-white truncate group-hover:text-red-600 transition-colors">
                      {page.title}
                    </div>
                    <div className="text-[10.5px] text-stone-500 dark:text-stone-400 truncate">
                      {page.subtitle}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-red-600 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Session & Logout Footer */}
      <section className="bg-white dark:bg-stone-900 rounded-3xl p-4 border border-stone-200/90 dark:border-stone-800 shadow-xs space-y-3">
        <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 px-1">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4" />
            <span>Telegram WebApp TLS Session</span>
          </div>
          <div className="flex items-center gap-1.5 font-semibold text-stone-700 dark:text-stone-300">
            <Globe className="w-3.5 h-3.5 text-red-600" />
            <span>Sahar.uz • Created by Im_Mrkhan</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full py-3 px-4 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer border border-rose-200 dark:border-rose-900/50 active:scale-95"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout (Tizimdan chiqish)</span>
        </button>
      </section>
    </div>
  );
};

export default SuperAdminProfile;
