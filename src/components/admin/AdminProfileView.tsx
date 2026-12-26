import React, { useState, useEffect, useMemo } from 'react';
import {
  Crown,
  Send,
  Edit2,
  Save,
  X,
  LogOut,
  ShieldCheck,
  Smartphone,
  ChevronRight,
  Eye,
  LayoutDashboard,
  Building2,
  Phone,
  Clock,
  Sparkles,
  ArrowRight,
  ScanBarcode,
  Bot,
  Lock,
  Settings,
} from 'lucide-react';
import { AdminUser } from '../../types';
import { db } from '../../services/database';
import { authService } from '../../services/authService';

export interface AdminProfileViewProps {
  adminUser: AdminUser | null;
  effectiveTgId: string;
  effectiveTgUsername: string;
  isSuperAdmin: boolean;
  onNavigateToModule?: (module: string) => void;
  onOpenPos?: () => void;
  onSwitchToCustomerView?: () => void;
  onLogout: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const AdminProfileView: React.FC<AdminProfileViewProps> = ({
  adminUser,
  effectiveTgId,
  effectiveTgUsername,
  isSuperAdmin,
  onNavigateToModule,
  onOpenPos,
  onSwitchToCustomerView,
  onLogout,
  showToast,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(
    adminUser?.name || (isSuperAdmin ? 'Super Admin' : 'Administrator')
  );
  const [phone, setPhone] = useState(adminUser?.phone || '');
  const [branch, setBranch] = useState(
    adminUser?.branch || 'Bosh do‘kon (Chirchiq)'
  );
  const [isSaving, setIsSaving] = useState(false);

  // Sync state if adminUser changes
  useEffect(() => {
    if (adminUser?.name) setName(adminUser.name);
    if (adminUser?.phone) setPhone(adminUser.phone);
    if (adminUser?.branch) setBranch(adminUser.branch);
  }, [adminUser]);

  // Client device detection (safe for all webviews and servers)
  const detectedDevice = useMemo(() => {
    if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.userAgent) {
      if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        return 'Apple iPhone (iOS Safari / Telegram)';
      }
      if (/Android/i.test(navigator.userAgent)) {
        return 'Android Qurilma (Telegram WebView)';
      }
    }
    return 'Kompyuter / Brauzer (Chrome/Safari)';
  }, []);

  // Safe localized date format avoiding RangeError on older Safari/WebViews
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
      const dd = String(now.getDate()).padStart(2, '0');
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yyyy = now.getFullYear();
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      return `${dd}.${mm}.${yyyy} ${hh}:${min}`;
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const cleanName = name.trim();
      const cleanPhone = phone.trim();
      const cleanBranch = branch.trim();

      // 1. Update local database cache
      if (adminUser?.id) {
        db.updateAdmin(adminUser.id, {
          name: cleanName,
          phone: cleanPhone,
          branch: cleanBranch,
        } as any);
        const refreshed = db.getAdminById(adminUser.id);
        if (refreshed) {
          db.setAdminSession(true, refreshed);
        }
      }

      // 2. Synchronize to server API
      try {
        await fetch('/api/admin/profile', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            ...authService.getAdminAuthHeaders(),
            ...(effectiveTgId ? { 'X-Telegram-User-Id': effectiveTgId } : {}),
          },
          body: JSON.stringify({
            adminId: adminUser?.id,
            name: cleanName,
            phone: cleanPhone,
            branch: cleanBranch,
          }),
        });
      } catch {
        // Safe offline fallback
      }

      showToast?.('Admin profili muvaffaqiyatli yangilandi!', 'success');
      setIsEditing(false);
    } catch (err: any) {
      showToast?.(err.message || 'Profilni yangilashda xatolik yuz berdi', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const initialLetter =
    name && typeof name === 'string' && name.trim().length > 0
      ? name.trim()[0].toUpperCase()
      : isSuperAdmin
      ? 'S'
      : 'A';

  const formattedTgUsername = effectiveTgUsername
    ? effectiveTgUsername.startsWith('@')
      ? effectiveTgUsername
      : `@${effectiveTgUsername}`
    : adminUser?.username
    ? `@${String(adminUser.username).replace(/^@+/, '')}`
    : '@admin';

  const formattedTgId = effectiveTgId || adminUser?.telegram_id || '—';
  const adminPerms = Array.isArray(adminUser?.permissions) ? adminUser!.permissions : [];
  const hasWildcardPerm = isSuperAdmin || adminPerms.includes('*' as any);
  const canAccessSecurity = hasWildcardPerm || adminPerms.includes('security.manage' as any);
  const canAccessSettings =
    hasWildcardPerm ||
    adminPerms.includes('settings.read' as any) ||
    adminPerms.includes('settings.update' as any);

  return (
    <div className="min-h-screen bg-stone-100/70 dark:bg-stone-900 text-stone-900 dark:text-stone-100 pb-28 pt-3 px-3.5 sm:px-4 max-w-xl mx-auto w-full box-border overflow-x-hidden">
      {/* 1. Header Bar: Profile Title & Quick Return */}
      <header className="bg-white dark:bg-stone-900 rounded-2xl px-4 py-3 border border-stone-200/90 dark:border-stone-800 shadow-2xs mb-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center font-black text-sm">
            👑
          </div>
          <div>
            <h1 className="text-sm font-heading font-black text-stone-900 dark:text-white leading-tight">
              {isSuperAdmin ? 'Super Admin Profil' : 'Admin Profil'}
            </h1>
            <p className="text-[10px] text-stone-500 dark:text-stone-400 font-medium leading-none mt-0.5">
              SAHAR.UZ Boshqaruv Tizimi
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateToModule?.('dashboard')}
          className="px-3 py-1.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
        >
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>Admin Engine</span>
        </button>
      </header>

      {/* 2. Main Profile Card */}
      <div className="bg-white dark:bg-stone-900 rounded-3xl p-4 sm:p-5 border border-stone-200/90 dark:border-stone-800 shadow-xs space-y-4">
        {/* Top Header Row with Avatar & Name */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative shrink-0">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-400 via-rose-500 to-red-600 text-white font-heading font-black text-2xl flex items-center justify-center shadow-md shadow-red-500/20 ring-2 ring-white dark:ring-stone-800">
                {initialLetter}
              </div>
              <span className="absolute -top-1 -right-1 text-base drop-shadow-md">
                👑
              </span>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-heading font-black text-base sm:text-lg text-stone-900 dark:text-white tracking-tight truncate">
                  {name || 'Administrator'}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300/80 shadow-2xs">
                  <span>👑 {isSuperAdmin ? 'SUPER ADMIN' : 'ADMIN'}</span>
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mt-1 flex-wrap">
                <span className="flex items-center gap-1 font-mono text-blue-600 dark:text-blue-400 font-bold">
                  <Send className="w-3 h-3" />
                  <span>{formattedTgUsername}</span>
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Onlayn</span>
                </span>
                <span>•</span>
                <span className="text-stone-400 font-mono text-[11px]">ID: {formattedTgId}</span>
              </div>
            </div>
          </div>

          <div className="shrink-0">
            {!isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="px-3 py-1.5 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-bold rounded-xl text-xs flex items-center gap-1 transition-all cursor-pointer active:scale-95"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Profilni tahrirlash</span>
                <span className="sm:hidden">Tahrir</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-300 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Bekor qilish
              </button>
            )}
          </div>
        </div>

        {/* Edit Form or Information Grid */}
        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-3 pt-1 animate-in fade-in duration-150">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                  To‘liq ism-familiya *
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
                  Aloqa telefoni *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-mono font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-red-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-stone-600 dark:text-stone-400 mb-1">
                  Biriktirilgan filial
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs transition-all flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 active:scale-95"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saqlanmoqda...' : 'O‘zgarishlarni saqlash'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 space-y-1">
              <span className="text-stone-400 dark:text-stone-500 text-[10px] font-bold uppercase tracking-wider block">
                Telegram ID
              </span>
              <p className="font-mono font-bold text-stone-900 dark:text-stone-100 text-xs sm:text-sm truncate">
                {formattedTgId}
              </p>
            </div>

            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 space-y-1">
              <span className="text-stone-400 dark:text-stone-500 text-[10px] font-bold uppercase tracking-wider block">
                Aloqa telefoni
              </span>
              <p className="font-mono font-bold text-stone-900 dark:text-stone-100 text-xs sm:text-sm truncate">
                {phone || '—'}
              </p>
            </div>

            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 space-y-1">
              <span className="text-stone-400 dark:text-stone-500 text-[10px] font-bold uppercase tracking-wider block">
                Filial
              </span>
              <p className="font-bold text-stone-900 dark:text-stone-100 text-xs sm:text-sm truncate">
                {branch || 'Bosh do‘kon'}
              </p>
            </div>

            <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 space-y-1">
              <span className="text-stone-400 dark:text-stone-500 text-[10px] font-bold uppercase tracking-wider block">
                Oxirgi kirish
              </span>
              <p className="font-mono font-bold text-stone-900 dark:text-stone-100 text-[11px] truncate">
                {lastLoginFormatted}
              </p>
            </div>
          </div>
        )}

        {/* Security & Access Banner */}
        <div className="p-3.5 bg-emerald-50/80 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200/80 dark:border-emerald-800 text-xs text-emerald-950 dark:text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="font-bold text-xs truncate">
                {isSuperAdmin
                  ? 'To‘liq Super Administrator huquqlari (Full RBAC)'
                  : 'Administrator huquqlari (RBAC)'}
              </p>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-300 mt-0.5 line-clamp-1">
                {isSuperAdmin
                  ? 'Moliyaviy hisobotlar, kassa, ombor va xodimlar boshqaruvi ruxsat etilgan.'
                  : 'Buyurtmalar, mahsulotlar va operatsion boshqaruv ruxsat etilgan.'}
              </p>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white shrink-0">
            Faol
          </span>
        </div>

        {/* Device & Session Info */}
        <div className="pt-1 border-t border-stone-100 dark:border-stone-800 space-y-2">
          <div className="flex items-center justify-between p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <Smartphone className="w-4 h-4 text-stone-500 shrink-0" />
              <div className="min-w-0">
                <p className="font-bold text-stone-900 dark:text-white truncate">{detectedDevice}</p>
                <p className="text-[10px] text-stone-400">Telegram WebApp TLS 1.3 Seansi</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 shrink-0">
              Joriy Seans
            </span>
          </div>
        </div>

        {/* Quick Staff Navigation Actions */}
        <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {onOpenPos && (
              <button
                type="button"
                onClick={onOpenPos}
                className="w-full p-3 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-2xl shadow-xs flex items-center justify-between text-xs font-bold transition-all cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2.5">
                  <ScanBarcode className="w-4 h-4 shrink-0" />
                  <span>Kassa (POS)</span>
                </div>
                <ChevronRight className="w-4 h-4 text-white/80 shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigateToModule?.('dashboard')}
              className="w-full p-3 bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-700 hover:to-rose-800 text-white rounded-2xl shadow-xs flex items-center justify-between text-xs font-bold transition-all cursor-pointer active:scale-95"
            >
              <div className="flex items-center gap-2.5">
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>Admin Engine</span>
              </div>
              <ChevronRight className="w-4 h-4 text-white/80 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateToModule?.('sahar_ai')}
              className="w-full p-3 bg-stone-50 dark:bg-stone-800/70 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 flex items-center justify-between text-xs font-bold transition-all cursor-pointer active:scale-95"
            >
              <div className="flex items-center gap-2.5">
                <Bot className="w-4 h-4 text-red-600 shrink-0" />
                <span>SAHAR AI Yordamchi</span>
              </div>
              <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
            </button>

            {canAccessSecurity && (
              <button
                type="button"
                onClick={() => onNavigateToModule?.('security')}
                className="w-full p-3 bg-stone-50 dark:bg-stone-800/70 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-100 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 flex items-center justify-between text-xs font-bold transition-all cursor-pointer active:scale-95"
              >
                <div className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Xavfsizlik va PIN</span>
                </div>
                <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            {canAccessSettings && (
              <button
                type="button"
                onClick={() => onNavigateToModule?.('settings')}
                className="flex-1 py-2.5 px-3.5 bg-stone-50 dark:bg-stone-800/70 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
              >
                <Settings className="w-4 h-4 text-stone-500" />
                <span>Tizim sozlamalari</span>
              </button>
            )}

            {onSwitchToCustomerView && (
              <button
                type="button"
                onClick={onSwitchToCustomerView}
                className="flex-1 py-2.5 px-3.5 bg-stone-50 dark:bg-stone-800/70 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-200 rounded-2xl border border-stone-200/80 dark:border-stone-700/60 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
              >
                <Eye className="w-4 h-4 text-stone-500" />
                <span>Mijoz ko‘rinishi</span>
              </button>
            )}
          </div>
        </div>

        {/* Logout action */}
        <div className="pt-2 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-3 px-4 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer border border-rose-200 dark:border-rose-900/50 active:scale-95 shadow-2xs"
          >
            <LogOut className="w-4 h-4" />
            <span>Tizimdan chiqish (Logout)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
