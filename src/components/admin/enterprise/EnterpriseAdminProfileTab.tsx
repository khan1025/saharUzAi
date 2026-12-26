import React, { useState, useEffect, useMemo } from 'react';
import {
  Crown,
  User,
  Phone,
  Building2,
  ShieldCheck,
  Smartphone,
  Clock,
  Edit2,
  Save,
  X,
  LogOut,
  Lock,
  Eye,
  CheckCircle2,
  RefreshCw,
  Send,
  Zap,
  ArrowRight,
} from 'lucide-react';
import { AdminUser } from '../../../types';
import { growthCoachService, GrowthCoachPayload } from '../../../services/growthCoachService';

export interface EnterpriseAdminProfileTabProps {
  adminUser: AdminUser | null;
  effectiveTgId: string;
  effectiveTgUsername: string;
  isSuperAdmin: boolean;
  onUpdateProfile?: (updated: Partial<AdminUser>) => Promise<boolean>;
  onLogout: () => void;
  onSwitchToCustomerView?: () => void;
  onOpenSecurity?: () => void;
  onOpenGrowth?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  isLoading?: boolean;
}

export const EnterpriseAdminProfileTab: React.FC<EnterpriseAdminProfileTabProps> = ({
  adminUser,
  effectiveTgId,
  effectiveTgUsername,
  isSuperAdmin,
  onUpdateProfile,
  onLogout,
  onSwitchToCustomerView,
  onOpenSecurity,
  onOpenGrowth,
  showToast,
  isLoading = false,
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
      try {
        return now.toLocaleString('ru-RU', {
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
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProfile) {
      setIsEditing(false);
      return;
    }
    setIsSaving(true);
    try {
      const ok = await onUpdateProfile({
        name: name.trim(),
        phone: phone.trim(),
        branch: branch.trim(),
      });
      if (ok) {
        showToast?.('Admin profili muvaffaqiyatli yangilandi!', 'success');
        setIsEditing(false);
      } else {
        showToast?.('Profilni yangilashda xatolik yuz berdi', 'error');
      }
    } catch (err: any) {
      showToast?.(err.message || 'Xatolik yuz berdi', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Safe growth payload calculation
  const growthPayload = useMemo(() => {
    try {
      return growthCoachService.getGrowthPayload();
    } catch (err) {
      console.warn('[EnterpriseAdminProfileTab] Fallback for growth payload:', err);
      return growthCoachService.getFallbackPayload();
    }
  }, []);

  const growthSummary = growthPayload?.summary || {
    progressPercent: 0,
    todayTarget: 10000000,
    currentRevenue: 0,
    remainingAmount: 10000000,
  };
  const topRec = growthPayload?.topThreeRecommendations?.[0];

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-4 animate-pulse select-none">
        <div className="rounded-3xl bg-slate-900/60 p-6 h-36 border border-slate-800 flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-400 text-xs font-semibold">
            <RefreshCw className="w-5 h-5 animate-spin text-red-500" />
            <span>Admin ma’lumotlari yuklanmoqda...</span>
          </div>
        </div>
        <div className="rounded-3xl bg-white p-6 h-72 border border-slate-200"></div>
      </div>
    );
  }

  const initialLetter = (name && typeof name === 'string' && name.trim().length > 0)
    ? name.trim()[0].toUpperCase()
    : 'A';

  const formattedTgUsername = effectiveTgUsername
    ? (effectiveTgUsername.startsWith('@') ? effectiveTgUsername : `@${effectiveTgUsername}`)
    : (adminUser?.username
      ? `@${String(adminUser.username).replace(/^@+/, '')}`
      : '@admin');

  const formattedTgId = effectiveTgId || adminUser?.telegram_id || '—';

  return (
    <div className="max-w-4xl mx-auto space-y-4 animate-in fade-in duration-150">
      {/* 1. Main Profile Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-slate-200/90 shadow-sm space-y-6">
        {/* Top Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-linear-to-tr from-amber-400 via-rose-500 to-red-600 text-white font-heading font-black text-2xl sm:text-3xl flex items-center justify-center shadow-lg shadow-red-500/20">
                {initialLetter}
              </div>
              <span className="absolute -top-1 -right-1 text-lg drop-shadow-md">
                👑
              </span>
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-heading font-black text-lg sm:text-2xl text-slate-900 tracking-tight">
                  {name || 'Administrator'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shadow-2xs">
                  <span>👑</span>
                  <span>{isSuperAdmin ? 'Super Admin' : 'Admin'}</span>
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500 mt-1 flex-wrap">
                <span className="flex items-center gap-1 font-mono text-blue-600 font-bold">
                  <Send className="w-3.5 h-3.5" />
                  <span>{formattedTgUsername}</span>
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Onlayn</span>
                </span>
                <span>•</span>
                <span className="text-slate-400 font-mono">ID: {formattedTgId}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Profilni tahrirlash</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Bekor qilish
              </button>
            )}
          </div>
        </div>

        {/* Edit Form or Information Grid */}
        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  To‘liq ism-familiya *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Aloqa telefoni *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold text-slate-900 focus:outline-none focus:border-red-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Biriktirilgan filial
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs transition-all flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Saqlanmoqda...' : 'O‘zgarishlarni saqlash'}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                Telegram ID
              </span>
              <p className="font-mono font-bold text-slate-900 text-sm">
                {formattedTgId}
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                Aloqa telefoni
              </span>
              <p className="font-mono font-bold text-slate-900 text-sm">
                {phone || '—'}
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                Filial
              </span>
              <p className="font-bold text-slate-900 text-sm truncate">
                {branch || 'Bosh do‘kon'}
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-1">
              <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider block">
                Oxirgi kirish
              </span>
              <p className="font-mono font-bold text-slate-900 text-xs truncate">
                {lastLoginFormatted}
              </p>
            </div>
          </div>
        )}

        {/* Security & Access Banner */}
        <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="font-bold">
                {isSuperAdmin
                  ? 'To‘liq Super Administrator huquqlari (Full RBAC)'
                  : 'Administrator huquqlari (RBAC)'}
              </p>
              <p className="text-[11px] text-emerald-700 mt-0.5">
                {isSuperAdmin
                  ? 'Moliyaviy hisobotlar, kassa, ombor va xodimlar boshqaruvi ruxsat etilgan.'
                  : 'Buyurtmalar, mahsulotlar va operatsion boshqaruv ruxsat etilgan.'}
              </p>
            </div>
          </div>

          {onOpenSecurity && (
            <button
              type="button"
              onClick={onOpenSecurity}
              className="px-3 py-1.5 bg-white hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold transition-all border border-emerald-300 shrink-0 cursor-pointer"
            >
              Xavfsizlik
            </button>
          )}
        </div>

        {/* Device & Session Info */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
            Faol Qurilma va Seans
          </h4>
          <div className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-slate-500" />
              <div>
                <p className="font-bold text-slate-900">{detectedDevice}</p>
                <p className="text-[10px] text-slate-400">Telegram WebApp TLS 1.3 Seansi</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
              Joriy Seans
            </span>
          </div>
        </div>

        {/* Actions row */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
          {onSwitchToCustomerView && (
            <button
              type="button"
              onClick={onSwitchToCustomerView}
              className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>Mijoz ko‘rinishiga o‘tish</span>
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="py-2.5 px-5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-rose-200"
          >
            <LogOut className="w-4 h-4" />
            <span>Tizimdan chiqish</span>
          </button>
        </div>
      </div>
    </div>
  );
};
