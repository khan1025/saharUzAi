import React, { useState, useEffect } from 'react';
import { AlertCircle, RefreshCw, ArrowRight, ShieldCheck, UserCheck, Sparkles, CheckCircle2 } from 'lucide-react';

export type AppLifecyclePhase = 'INITIALIZING' | 'AUTHENTICATING' | 'LOADING_DATA' | 'READY' | 'ERROR';

interface AppStartupScreenProps {
  phase: AppLifecyclePhase;
  error?: string | null;
  onRetry: () => void;
  onContinueGuest: () => void;
}

export const AppStartupScreen: React.FC<AppStartupScreenProps> = ({
  phase,
  error,
  onRetry,
  onContinueGuest,
}) => {
  const [showBypassButton, setShowBypassButton] = useState<boolean>(false);

  // If loading exceeds 4.5 seconds for any reason, offer immediate entry button
  useEffect(() => {
    const timer = setTimeout(() => {
      if (phase !== 'READY') {
        setShowBypassButton(true);
      }
    }, 4500);

    return () => clearTimeout(timer);
  }, [phase]);

  // Stage details for the 3 progress steps
  const steps = [
    { id: 'INITIALIZING', title: 'Ishga tushirish', desc: 'Telegram muhiti tekshirilmoqda' },
    { id: 'AUTHENTICATING', title: 'Autentifikatsiya', desc: 'Foydalanuvchi ma’lumotlari' },
    { id: 'LOADING_DATA', title: 'Katalog', desc: 'Mahsulotlar tayyorlanmoqda' },
  ];

  const getStepIndex = (p: AppLifecyclePhase) => {
    switch (p) {
      case 'INITIALIZING': return 0;
      case 'AUTHENTICATING': return 1;
      case 'LOADING_DATA': return 2;
      case 'READY': return 3;
      case 'ERROR': return -1;
      default: return 0;
    }
  };

  const currentStepIdx = getStepIndex(phase);

  if (phase === 'ERROR') {
    return (
      <div className="min-h-screen min-h-[100dvh] w-full bg-[#FDFBF7] dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col items-center justify-between p-6 select-none font-sans box-border pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* Top Header */}
        <div className="w-full flex items-center justify-center pt-4">
          <div className="flex items-center gap-2">
            <span className="text-2xl font-black tracking-tight text-red-600 font-heading">
              SAHAR<span className="text-amber-500">.UZ</span>
            </span>
            <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 rounded-md border border-amber-200 dark:border-amber-800">
              PRO
            </span>
          </div>
        </div>

        {/* Center Error Card */}
        <div className="w-full max-w-sm bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-3xl p-6 shadow-xl shadow-stone-200/50 dark:shadow-none text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 flex items-center justify-center text-red-600 dark:text-red-400">
            <AlertCircle className="w-8 h-8" />
          </div>

          <h2 className="text-lg font-black text-stone-900 dark:text-stone-100 mb-1 font-heading">
            Ulanishda xatolik yuz berdi
          </h2>
          <p className="text-xs font-medium text-stone-500 dark:text-stone-400 mb-4 leading-relaxed">
            {error || 'Server bilan aloqa o‘rnatib bo‘lmadi yoki internet tezligi sekin. Qaytadan urinib ko‘ring.'}
          </p>

          <div className="p-3 bg-stone-50 dark:bg-stone-850 rounded-2xl border border-stone-100 dark:border-stone-800 mb-5 text-left flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-[11px] text-stone-600 dark:text-stone-400">
              <span className="font-bold text-stone-800 dark:text-stone-200 block mb-0.5">Xavfsiz rejim</span>
              Siz ro‘yxatdan o‘tmasdan ham tovarlarni ko‘rish va xarid qilishni boshlashingiz mumkin.
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2.5">
            <button
              onClick={onRetry}
              className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-red-600/25 transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Qayta urinish</span>
            </button>

            <button
              onClick={onContinueGuest}
              className="w-full py-3.5 px-4 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-750 active:scale-[0.98] text-stone-800 dark:text-stone-200 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer border border-stone-200/80 dark:border-stone-700"
            >
              <span>Mehmon sifatida kirish</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => window.location.reload()}
              className="text-xs text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 font-semibold py-2 transition-colors cursor-pointer"
            >
              Sahifani to‘liq qayta yuklash
            </button>
          </div>
        </div>

        {/* Footer Slogan */}
        <div className="text-center pb-2">
          <p className="text-[11px] font-bold text-stone-400 tracking-wide uppercase">
            Sahardan arzon narxlar!
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen min-h-[100dvh] w-full bg-[#FDFBF7] dark:bg-stone-950 text-stone-900 dark:text-stone-100 flex flex-col items-center justify-between p-6 select-none font-sans box-border pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]">
      {/* Top Branding */}
      <div className="w-full flex items-center justify-between pt-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl font-black tracking-tight text-red-600 font-heading">
            SAHAR<span className="text-amber-500">.UZ</span>
          </span>
          <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 rounded-md border border-amber-200 dark:border-amber-800">
            PRO
          </span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-stone-100 dark:bg-stone-900 rounded-full border border-stone-200 dark:border-stone-800 text-[11px] font-bold text-stone-600 dark:text-stone-300">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Toshkent</span>
        </div>
      </div>

      {/* Center Spinner & Phase Indicator */}
      <div className="w-full max-w-xs flex flex-col items-center text-center my-auto py-8">
        {/* Animated Brand Emblem */}
        <div className="relative mb-6">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-red-600 to-rose-500 flex items-center justify-center shadow-2xl shadow-red-500/30">
            <span className="text-3xl font-black text-white font-heading tracking-tighter">
              S
            </span>
          </div>
          {/* Circular Spinner Ring */}
          <div className="absolute -inset-2 border-2 border-red-500/20 border-t-red-600 rounded-[28px] animate-spin" />
        </div>

        {/* Phase Title */}
        <h3 className="text-base font-black text-stone-900 dark:text-stone-100 mb-1">
          {phase === 'INITIALIZING' && 'Ilova ishga tushirilmoqda...'}
          {phase === 'AUTHENTICATING' && 'Telegram tekshirilmoqda...'}
          {phase === 'LOADING_DATA' && 'Katalog tayyorlanmoqda...'}
        </h3>
        <p className="text-xs text-stone-500 dark:text-stone-400 mb-6">
          {phase === 'INITIALIZING' && 'Telegram WebApp sozlamalari tayyorlanmoqda'}
          {phase === 'AUTHENTICATING' && 'Foydalanuvchi hisobi tasdiqlanmoqda'}
          {phase === 'LOADING_DATA' && 'Eng so‘nggi arzon narxlar yuklanmoqda'}
        </p>

        {/* 3-Step Visual Progress Bar */}
        <div className="w-full space-y-2.5 bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 rounded-2xl p-3.5 shadow-sm">
          {steps.map((st, idx) => {
            const isCompleted = idx < currentStepIdx;
            const isCurrent = idx === currentStepIdx;
            return (
              <div
                key={st.id}
                className={`flex items-center gap-3 transition-all duration-300 ${
                  isCurrent
                    ? 'opacity-100 scale-[1.02]'
                    : isCompleted
                    ? 'opacity-70'
                    : 'opacity-35'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                    isCompleted
                      ? 'bg-emerald-500 text-white'
                      : isCurrent
                      ? 'bg-red-600 text-white animate-pulse'
                      : 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </div>
                <div className="text-left flex-1 min-w-0">
                  <div className="text-xs font-bold text-stone-800 dark:text-stone-200 truncate">
                    {st.title}
                  </div>
                  <div className="text-[10px] text-stone-400 dark:text-stone-500 truncate">
                    {st.desc}
                  </div>
                </div>
                {isCurrent && (
                  <div className="w-3.5 h-3.5 border-2 border-red-500 border-t-transparent rounded-full animate-spin shrink-0" />
                )}
              </div>
            );
          })}
        </div>

        {/* Immediate Entry Bypass if network is slow */}
        {showBypassButton && (
          <div className="mt-6 w-full animate-fadeIn">
            <button
              onClick={onContinueGuest}
              className="w-full py-2.5 px-4 bg-stone-100 dark:bg-stone-850 hover:bg-stone-200 active:scale-[0.98] text-stone-700 dark:text-stone-300 rounded-xl font-bold text-xs flex items-center justify-center gap-2 border border-stone-200 dark:border-stone-800 cursor-pointer transition-all"
            >
              <span>Kutmasdan darhol kirish</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] text-stone-400 mt-1 block">
              Ma’lumotlar orqa fonda yuklanishda davom etadi
            </span>
          </div>
        )}
      </div>

      {/* Footer Branding Slogan */}
      <div className="text-center pb-2">
        <p className="text-[11px] font-bold text-stone-400 tracking-wide uppercase">
          Sahardan arzon narxlar!
        </p>
      </div>
    </div>
  );
};
