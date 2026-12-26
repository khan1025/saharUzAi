import React, { useState, useEffect } from 'react';
import { ShieldCheck, Lock, Key, AlertCircle, CheckCircle2, UserCheck, Send, Sparkles } from 'lucide-react';
import { authService, AdminCredentials } from '../../services/authService';
import { db } from '../../services/database';
import { AdminUser } from '../../types';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AdminUser) => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [telegramId, setTelegramId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Detect Telegram WebApp user if available
    try {
      if (typeof window !== 'undefined' && (window as any).Telegram?.WebApp?.initDataUnsafe?.user) {
        const tgUser = (window as any).Telegram.WebApp.initDataUnsafe.user;
        if (tgUser?.id) {
          setTelegramId(String(tgUser.id));
        }
      }
    } catch {
      // ignore
    }
  }, []);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await authService.verifyAdminCredentials({
        username,
        pinOrPassword: pin,
        telegramId: telegramId ? telegramId.trim() : undefined,
      });

      if (res.success && res.user) {
        onSuccess(res.user);
      } else {
        setError(res.error || 'Noto‘g‘ri ma‘lumotlar');
      }
    } catch (err) {
      setError('Tizim xatoligi yuz berdi');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div className="bg-white dark:bg-zinc-900 rounded-3xl w-full max-w-md p-6 shadow-2xl border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-linear-to-tr from-red-600 to-amber-500 text-white flex items-center justify-center font-bold shadow-md shadow-red-600/20">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-extrabold text-base leading-tight">SAHAR.UZ Boshqaruv</h2>
                <span className="px-2 py-0.5 bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400 text-[10px] font-black rounded-md uppercase">
                  Super Admin
                </span>
              </div>
              <p className="text-xs text-zinc-500">Xavfsiz Avtorizatsiya & Audit Tizimi</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && (
            <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-2xl text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Admin Login yoki Telegram ID *
            </label>
            <div className="relative">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Telegram ID yoki admin"
                className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-red-600"
                required
              />
              <Key className="w-4 h-4 text-zinc-400 absolute right-3.5 top-3" />
            </div>
            <p className="text-[10px] text-zinc-400 mt-1">
              Kirish ma’lumotlari serverdagi RBAC tizimi orqali tekshiriladi.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Maxfiy PIN-kod yoki Parol *
            </label>
            <div className="relative">
              <input
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="w-full px-4 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-red-600"
                required
              />
              <Lock className="w-4 h-4 text-zinc-400 absolute right-3.5 top-3" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-linear-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 active:scale-[0.98] transition-all text-white font-bold rounded-2xl shadow-lg shadow-red-600/25 flex items-center justify-center gap-2"
          >
            {loading ? (
              <span className="text-sm">Tekshirilmoqda...</span>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Boshqaruv Paneliga Kirish</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

