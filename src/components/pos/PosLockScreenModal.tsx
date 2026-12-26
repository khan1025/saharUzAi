import React, { useState, useEffect, useCallback } from 'react';
import { Lock, LogOut, ArrowRight, Delete, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { posAudio } from './posAudio';
import { safeParseJson } from '../../services/authService';
import type { PosEmployeePublic, PosEmployeeSession } from '../../types';

interface PosLockScreenModalProps {
  cashierName: string;
  cashierId: string;
  branchName?: string;
  registerId: string;
  posSessionToken?: string;
  lockReason?: string | null;
  cartCount: number;
  cartTotal: number;
  isOpen: boolean;
  onUnlock: (
    session?: Omit<PosEmployeeSession, 'session_token_hash'>,
    employee?: PosEmployeePublic
  ) => void;
  onLogout: () => void;
}

export const PosLockScreenModal: React.FC<PosLockScreenModalProps> = ({
  cashierName,
  branchName,
  registerId,
  posSessionToken,
  lockReason,
  cartCount,
  cartTotal,
  isOpen,
  onUnlock,
  onLogout,
}) => {
  const [pin, setPin] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setPin('');
      setErrorMsg('');
      setShowPin(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const handleUnlockSubmit = useCallback(async () => {
    if (lockoutSeconds > 0 || isLoading) return;
    if (pin.length < 4) {
      setErrorMsg('PIN-kod kamida 4 raqam bo‘lishi kerak');
      posAudio.playError();
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (posSessionToken) {
        headers['X-Pos-Session-Token'] = posSessionToken;
      }

      const res = await fetch('/api/pos/employee-auth/unlock', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ pin }),
      });

      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (!res.ok || !data?.success) {
        posAudio.playError();
        if (typeof data?.retry_after_seconds === 'number' && data.retry_after_seconds > 0) {
          setLockoutSeconds(data.retry_after_seconds);
        }
        if (data?.code === 'POS_SESSION_ENDED' || data?.code === 'POS_SESSION_INVALID' || data?.code === 'EMPLOYEE_DISABLED') {
          setErrorMsg(data?.error || 'Sessiya yakunlangan. Boshqa kassir orqali qayta kiring.');
        } else {
          setErrorMsg(data?.error || 'Noto‘g‘ri PIN-kod');
        }
        setPin('');
        return;
      }

      posAudio.playScanBeep();
      setPin('');
      onUnlock(data.session, data.employee);
    } catch {
      posAudio.playError();
      setErrorMsg('Server bilan ulanishda xatolik');
    } finally {
      setIsLoading(false);
    }
  }, [lockoutSeconds, isLoading, pin, posSessionToken, onUnlock]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (lockoutSeconds > 0) return;
      if (e.key >= '0' && e.key <= '9') {
        if (pin.length < 6) {
          setPin((prev) => prev + e.key);
          setErrorMsg('');
        }
      } else if (e.key === 'Backspace') {
        setPin((prev) => prev.slice(0, -1));
        setErrorMsg('');
      } else if (e.key === 'Enter') {
        if (pin.length >= 4) {
          handleUnlockSubmit();
        }
      } else if (e.key === 'Escape') {
        setPin('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, pin, lockoutSeconds, handleUnlockSubmit]);

  if (!isOpen) return null;

  const handleNumpad = (num: string) => {
    if (lockoutSeconds > 0 || isLoading) return;
    if (pin.length < 6) {
      setPin((prev) => prev + num);
      setErrorMsg('');
    }
  };

  const lockReasonLabel =
    lockReason === 'inactivity_timeout'
      ? '2 daqiqa harakatsizlik sababli avtomatik bloklandi'
      : lockReason === 'app_background'
      ? 'Ilova fonga o‘tgani sababli avtomatik bloklandi'
      : 'Xavfsizlik qulfi faol';

  return (
    <div className="fixed inset-0 z-[70] bg-[#0B1120]/96 backdrop-blur-md flex items-center justify-center p-4 select-none font-sans">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl p-6 flex flex-col items-center">
        {/* Lock Icon */}
        <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-3 shadow-lg shadow-amber-500/10">
          <Lock className="w-7 h-7" />
        </div>

        <h3 className="text-xl font-bold text-white text-center">Kassa Bloklangan</h3>
        <p className="text-xs text-slate-300 text-center mt-1 font-semibold">
          {cashierName} • {branchName ? `${branchName} / ` : ''}{registerId}
        </p>
        <p className="text-[11px] text-amber-300/90 text-center mt-0.5">
          {lockReasonLabel}
        </p>

        {/* Current Cart Status Preserved */}
        {cartCount > 0 && (
          <div className="mt-3 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs text-slate-300 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              Joriy savat saqlanmoqda: <b>{cartCount} ta tovar</b> ({cartTotal.toLocaleString()} so‘m)
            </span>
          </div>
        )}

        {/* PIN Code Dots + Show/Hide */}
        <div className="flex items-center justify-center gap-3 my-5 h-10">
          {showPin ? (
            <div className="px-4 py-1.5 rounded-xl bg-slate-800 border border-slate-700 font-mono text-lg font-black tracking-[0.3em] text-amber-300 min-w-[140px] text-center">
              {pin || '••••'}
            </div>
          ) : (
            <div className="flex items-center justify-center gap-3">
              {(pin.length > 4 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]).map((idx) => {
                const filled = pin.length > idx;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border-2 transition-all ${
                      filled ? 'bg-amber-400 border-amber-400 scale-125' : 'border-slate-700 bg-slate-800'
                    }`}
                  />
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowPin((v) => !v)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 cursor-pointer"
            title={showPin ? 'Yashirish' : 'Ko‘rsatish'}
          >
            {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        {lockoutSeconds > 0 ? (
          <div className="w-full mb-4 p-2.5 rounded-xl bg-red-500/20 border border-red-500/40 text-xs text-red-300 text-center font-semibold">
            5 marta xato PIN. {lockoutSeconds} soniyadan so‘ng qayta urining.
          </div>
        ) : errorMsg ? (
          <div className="w-full mb-4 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-300 font-medium flex items-center justify-center gap-1.5 text-center">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {/* Numpad */}
        <div className="w-full max-w-xs grid grid-cols-3 gap-2.5 mb-4">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleNumpad(digit)}
              disabled={lockoutSeconds > 0 || isLoading}
              className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700/80 text-lg font-bold text-white border border-slate-700/60 active:scale-95 transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPin('');
              setErrorMsg('');
            }}
            disabled={lockoutSeconds > 0 || isLoading}
            className="h-12 rounded-xl bg-slate-800/50 hover:bg-slate-700/60 text-xs font-bold text-slate-400 border border-slate-800 transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
          >
            C
          </button>
          <button
            type="button"
            onClick={() => handleNumpad('0')}
            disabled={lockoutSeconds > 0 || isLoading}
            className="h-12 rounded-xl bg-slate-800 hover:bg-slate-700/80 text-lg font-bold text-white border border-slate-700/60 active:scale-95 transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => {
              setPin((prev) => prev.slice(0, -1));
              setErrorMsg('');
            }}
            disabled={lockoutSeconds > 0 || isLoading}
            className="h-12 rounded-xl bg-slate-800/50 hover:bg-slate-700/60 text-slate-300 border border-slate-800 transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        {/* Unlock Button */}
        <button
          type="button"
          onClick={handleUnlockSubmit}
          disabled={pin.length < 4 || isLoading || lockoutSeconds > 0}
          className="w-full max-w-xs py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-bold text-sm tracking-wide shadow-lg shadow-amber-500/20 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed mb-3"
        >
          {isLoading ? (
            <div className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
          ) : (
            <>
              <span>QULFNI OCHISH</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        {/* Switch Cashier (requires full PIN login for the next employee) */}
        <button
          type="button"
          onClick={onLogout}
          className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1.5 transition-colors cursor-pointer py-1"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Boshqa kassirga o‘tish (PIN bilan kirish)</span>
        </button>
      </div>
    </div>
  );
};
