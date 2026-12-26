import React, { useState } from 'react';
import { Smartphone, Maximize2, Sparkles, Send } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface MobileFrameProps {
  children: React.ReactNode;
}

export const MobileFrame: React.FC<MobileFrameProps> = ({ children }) => {
  const [frameMode, setFrameMode] = useState<boolean>(true);
  const { isTelegramMode, setIsTelegramMode, t, currentScreen } = useApp();

  const isRealTelegram =
    typeof window !== 'undefined' &&
    (Boolean(window.Telegram?.WebApp?.initData) ||
      (Boolean(window.Telegram?.WebApp) && !window.location.search.includes('desktop_frame=true')));

  const isMobile =
    typeof window !== 'undefined' &&
    (isRealTelegram ||
      window.innerWidth < 640 ||
      window.location.search.includes('mobile=true') ||
      /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Telegram/i.test(navigator.userAgent));

  // In actual mobile screen or Telegram WebApp context, render clean full-screen mobile app directly
  if (isMobile) {
    return (
      <div className="w-full max-w-full min-h-screen min-h-[100dvh] bg-[#FDFBF7] text-stone-900 font-sans selection:bg-red-500 selection:text-white flex flex-col overflow-x-hidden box-border">
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-900 text-stone-100 flex flex-col items-center justify-start sm:py-6 sm:px-4 font-sans selection:bg-red-500 selection:text-white">
      {/* Top Desktop Helper Toolbar */}
      <aside aria-label="Device Controls" className="hidden sm:flex items-center justify-between w-full max-w-md mb-3 px-3 py-2 bg-stone-800/90 backdrop-blur-md rounded-2xl border border-stone-700/60 shadow-lg text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
          <span className="font-bold text-red-400 font-heading">SAHAR.UZ</span>
          <span className="text-stone-400 text-[11px]">Mobile-First Preview</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsTelegramMode(!isTelegramMode)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors ${
              isTelegramMode
                ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40'
                : 'bg-stone-700/60 text-stone-300 hover:bg-stone-700'
            }`}
            title="Telegram Mini App View Simulation"
          >
            <Send className="w-3 h-3 text-sky-400" />
            <span>@SaharUz_bot</span>
          </button>

          <button
            onClick={() => setFrameMode(!frameMode)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-700/60 text-stone-300 hover:bg-stone-700 font-medium transition-colors"
            title={frameMode ? 'Full Width' : 'Phone Frame'}
          >
            {frameMode ? <Maximize2 className="w-3 h-3" /> : <Smartphone className="w-3 h-3" />}
            <span>{frameMode ? 'Full' : 'Frame'}</span>
          </button>
        </div>
      </aside>

      {/* Main Container */}
      <div
        className={`w-full transition-all duration-300 relative ${
          currentScreen === 'pos' || currentScreen === 'pos_login'
            ? 'w-full max-w-full bg-[#0B1120] text-slate-100 min-h-screen flex flex-col'
            : currentScreen === 'admin_engine'
            ? 'max-w-6xl bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 sm:rounded-3xl shadow-2xl overflow-hidden min-h-screen flex flex-col'
            : frameMode
            ? 'max-w-md bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 sm:rounded-[40px] sm:shadow-2xl sm:shadow-black/60 sm:border-[8px] sm:border-stone-800 overflow-hidden min-h-[844px] flex flex-col'
            : 'max-w-5xl bg-stone-50 dark:bg-stone-900 text-stone-900 dark:text-stone-100 sm:rounded-3xl shadow-xl overflow-hidden min-h-screen flex flex-col'
        }`}
      >
        {/* Simulated iOS Status Bar on Mobile Frame (Hidden in POS) */}
        {currentScreen !== 'pos' && currentScreen !== 'pos_login' && (
          <div className="hidden sm:flex items-center justify-between px-6 pt-3 pb-1 bg-white dark:bg-stone-850 text-stone-900 dark:text-stone-100 text-[11px] font-semibold select-none border-b border-stone-100 dark:border-stone-800">
            <span>09:41</span>
            {/* Dynamic Island Pill */}
            <div className="w-24 h-4 bg-stone-950 rounded-full flex items-center justify-center gap-1.5 px-2">
              <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
              <span className="text-[8px] text-amber-400 font-bold tracking-wider uppercase">SAHAR</span>
            </div>
            <div className="flex items-center gap-1 text-[10px]">
              <span>5G</span>
              <div className="w-4 h-2 border border-stone-800 dark:border-stone-600 rounded-xs p-0.5 flex items-center">
                <div className="h-full w-full bg-stone-800 dark:bg-stone-400 rounded-2xs" />
              </div>
            </div>
          </div>
        )}

        {/* Telegram Header Bar if Telegram Mini App Mode active */}
        {isTelegramMode && (
          <div className="bg-[#2481cc] text-white px-3.5 py-2 flex items-center justify-between text-xs font-semibold shadow-xs">
            <div className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-white text-[#2481cc] flex items-center justify-center font-black text-[10px]">
                S
              </div>
              <span className="truncate">SAHAR.UZ • @SaharUz_bot</span>
            </div>
            <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full font-medium">
              Mini App
            </span>
          </div>
        )}

        {/* Application Content Viewport */}
        <div className="flex-1 bg-stone-50 dark:bg-stone-900 flex flex-col relative">{children}</div>
      </div>
    </div>
  );
};
