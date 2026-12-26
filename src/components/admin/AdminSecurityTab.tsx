import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  Key,
  CheckCircle2,
  AlertTriangle,
  Server,
  RefreshCw,
  Cpu,
  UserCheck,
  Eye,
} from 'lucide-react';
import { SUPER_ADMIN_TELEGRAM_ID } from '../../types';
import { authService } from '../../services/authService';
import { adminService } from '../../services/adminService';
import { useApp } from '../../context/AppContext';

export const AdminSecurityTab: React.FC = () => {
  const { showToast, userRole, adminUser, isSuperAdmin: ctxIsSuperAdmin } = useApp();
  const [session] = useState(authService.getAdminSession());
  const isSuperAdmin = ctxIsSuperAdmin || authService.isSuperAdmin() || userRole === 'super_admin';
  const adminPerms = Array.isArray(adminUser?.permissions) ? adminUser!.permissions : [];
  const canManagePosPin =
    isSuperAdmin ||
    (userRole === 'admin' && (adminPerms.includes('*') || adminPerms.includes('security.manage')));
  const [testingEndpoint, setTestingEndpoint] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [posPinEnabled, setPosPinEnabled] = useState(false);
  const [togglingPin, setTogglingPin] = useState(false);

  useEffect(() => {
    adminService.fetchPosAuthConfig().then((cfg) => {
      setPosPinEnabled(cfg.pos_pin_enabled);
    });
  }, []);

  const handleQuickTogglePosPin = async () => {
    if (!canManagePosPin) {
      showToast('Faqat Super Admin yoki tegishli ruxsatga ega Admin o‘zgartira oladi', 'warning');
      return;
    }
    const next = !posPinEnabled;
    setTogglingPin(true);
    const res = await adminService.updatePosPinSecurity(next);
    setTogglingPin(false);
    if (res.success) {
      setPosPinEnabled(Boolean(res.pos_pin_enabled));
      showToast(
        res.pos_pin_enabled
          ? 'Kassa PIN-kod himoyasi yoqildi'
          : 'Kassa PIN-kod himoyasi o‘chirildi',
        'success'
      );
    } else {
      showToast(res.error || 'Sozlamani o‘zgartirish uchun Sozlamalar → Xavfsizlik bo‘limida PIN kiriting', 'warning');
    }
  };

  const handleTestSuperAdminSecurity = async () => {
    setTestingEndpoint(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/admin/audit-logs?limit=1', {
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult('✅ 200 OK — Sessiya backend darajasida to‘liq tasdiqlandi!');
      } else {
        setTestResult(`❌ Xatolik: ${data.error}`);
      }
    } catch {
      setTestResult('Tarmoq xatosi yuz berdi');
    } finally {
      setTestingEndpoint(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in text-slate-100">
      {/* Super Admin Status Card */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-amber-950/30 border border-amber-500/30 rounded-2xl p-5 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-48 h-48 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 flex items-center justify-center text-slate-950 font-black text-xl shadow-lg shadow-amber-500/20 shrink-0">
              👑
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-lg text-white">Yagona Super Admin</h3>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  FAOL &amp; HIMOYALANGAN
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                Telegram User ID:{' '}
                <span className="text-amber-400 font-bold text-sm">
                  {SUPER_ADMIN_TELEGRAM_ID || 'Server (.env) himoyalangan'}
                </span>
              </p>
            </div>
          </div>

          <div className="px-3.5 py-2 bg-slate-950/80 border border-slate-800 rounded-xl text-xs flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <span className="text-slate-400 block text-[10px]">Autentifikatsiya usuli:</span>
              <strong className="text-white">Telegram WebApp initData</strong>
            </div>
          </div>
        </div>

        {/* 4 Shield Pillars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div className="bg-slate-950/80 border border-slate-800 p-3 rounded-xl text-xs">
            <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Anti-Demote Shield</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Super Admin hisobining rolini pasaytirib yoki o‘zgartirib bo‘lmaydi.
            </p>
          </div>

          <div className="bg-slate-950/80 border border-slate-800 p-3 rounded-xl text-xs">
            <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Anti-Delete Shield</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Super Admin hisobini bazadan o‘chirish API va DB darajasida bloklangan.
            </p>
          </div>

          <div className="bg-slate-950/80 border border-slate-800 p-3 rounded-xl text-xs">
            <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>Anti-Deactivate Shield</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Hisob holatini "Nofaol" qilish qat’iyan taqiqlangan.
            </p>
          </div>

          <div className="bg-slate-950/80 border border-slate-800 p-3 rounded-xl text-xs">
            <div className="flex items-center gap-2 text-emerald-400 font-bold mb-1">
              <CheckCircle2 className="w-4 h-4" />
              <span>API Authorization</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Serverdagi barcha nozik API’lar faqat tasdiqlangan sessiya so‘rovlariga javob beradi.
            </p>
          </div>
        </div>
      </div>

      {/* Kassa PIN-kod himoyasi holati */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-red-400 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-white">Kassa PIN-kod himoyasi</h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                  posPinEnabled
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {posPinEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {posPinEnabled
                ? 'Faol: Kassa PIN-kod bilan himoyalangan.'
                : 'Faol emas: Kassaga PIN-kodsiz kirish mumkin.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleQuickTogglePosPin}
          disabled={!canManagePosPin || togglingPin}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
            posPinEnabled
              ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
        >
          {togglingPin ? 'Saqlanmoqda...' : posPinEnabled ? 'Himoyani o‘chirish (OFF)' : 'Himoyani yoqish (ON)'}
        </button>
      </div>

      {/* Backend Verification Simulator */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5 space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          Server API Xavfsizligini Jonli Tekshirish
        </h4>
        <p className="text-xs text-slate-400 leading-relaxed">
          Ushbu tugmani bosish orqali backenddagi <code className="text-amber-300 font-mono">requireAdminAuth</code>{' '}
          middleware tekshiruvini real vaqtda sinab ko‘rishingiz mumkin:
        </p>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <button
            onClick={handleTestSuperAdminSecurity}
            disabled={testingEndpoint}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition-colors border border-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${testingEndpoint ? 'animate-spin text-amber-400' : ''}`} />
            <span>Xavfsizlik Testini Boshlash</span>
          </button>

          {testResult && (
            <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-mono">
              {testResult}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
