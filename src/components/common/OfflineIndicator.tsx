import React, { useState, useEffect, useCallback } from 'react';
import { WifiOff, Wifi, RefreshCw, ServerCrash } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const OfflineIndicator: React.FC = () => {
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });
  const [isServerReachable, setIsServerReachable] = useState<boolean>(true);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);
  const [showReconnected, setShowReconnected] = useState<boolean>(false);
  const { language } = useApp();

  const isServerReachableRef = React.useRef(true);
  const consecutiveFailuresRef = React.useRef(0);
  const retryTimeoutRef = React.useRef<any>(null);

  const checkServerHealth = useCallback(async () => {
    try {
      const controller = new AbortController();
      // Generous 9s timeout for mobile networks instead of aggressive 4s
      const timeoutId = setTimeout(() => controller.abort(), 9000);
      const res = await fetch('/api/health', {
        signal: controller.signal,
        headers: { 'Cache-Control': 'no-cache' },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        consecutiveFailuresRef.current = 0;
        if (!isServerReachableRef.current) {
          setShowReconnected(true);
          setTimeout(() => setShowReconnected(false), 3500);
        }
        setIsServerReachable(true);
        isServerReachableRef.current = true;
        setIsBrowserOnline(true);
      } else {
        consecutiveFailuresRef.current += 1;
        // Require at least 2 consecutive failures before showing the alert to avoid transient spikes
        if (consecutiveFailuresRef.current >= 2) {
          setIsServerReachable(false);
          isServerReachableRef.current = false;
        }
        if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
        const nextDelay = consecutiveFailuresRef.current <= 2 ? 3000 : consecutiveFailuresRef.current <= 4 ? 8000 : 20000;
        retryTimeoutRef.current = setTimeout(checkServerHealth, nextDelay);
      }
    } catch {
      consecutiveFailuresRef.current += 1;
      if (consecutiveFailuresRef.current >= 2) {
        setIsServerReachable(false);
        isServerReachableRef.current = false;
      }
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
      const nextDelay = consecutiveFailuresRef.current <= 2 ? 3000 : consecutiveFailuresRef.current <= 4 ? 8000 : 20000;
      retryTimeoutRef.current = setTimeout(checkServerHealth, nextDelay);
    }
  }, []);

  const handleManualRetry = async () => {
    setIsRetrying(true);
    consecutiveFailuresRef.current = 1;
    await checkServerHealth();
    setIsRetrying(false);
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsBrowserOnline(true);
      consecutiveFailuresRef.current = 0;
      checkServerHealth();
    };

    const handleOffline = () => {
      setIsBrowserOnline(false);
      setIsServerReachable(false);
      isServerReachableRef.current = false;
      setShowReconnected(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial check on mount
    checkServerHealth();

    // Periodic heartbeat when visible
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      checkServerHealth();
    }, 45000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
      if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current);
    };
  }, [checkServerHealth]);

  const isFullyConnected = isBrowserOnline && isServerReachable;

  if (isFullyConnected && !showReconnected) {
    return null;
  }

  if (showReconnected) {
    return (
      <div
        id="online-reconnected-banner"
        className="fixed top-2 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-full shadow-lg flex items-center gap-2 animate-bounce transition-all"
      >
        <Wifi className="w-4 h-4 text-emerald-200" />
        <span>
          {language === 'uz' ? 'Aloqa to‘liq qayta tiklandi!' : 'Соединение полностью восстановлено!'}
        </span>
      </div>
    );
  }

  const isNetworkDead = !isBrowserOnline;

  return (
    <div
      id="offline-status-banner"
      role="alert"
      className="sticky top-0 z-50 w-full bg-stone-900 text-white px-3.5 py-2 text-xs flex items-center justify-between shadow-md border-b border-amber-500/40"
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
        {isNetworkDead ? (
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
        ) : (
          <ServerCrash className="w-4 h-4 text-amber-400 shrink-0" />
        )}
        <span className="font-medium text-stone-200 truncate">
          {isNetworkDead
            ? language === 'uz'
              ? 'Internetga ulanish yo‘q (Oflayn rejim)'
              : 'Нет подключения к сети (Офлайн режим)'
            : language === 'uz'
            ? 'Server bilan aloqa vaqtincha uzildi. Qayta ulanmoqda...'
            : 'Сервер временно недоступен. Переподключение...'}
        </span>
      </div>

      <button
        type="button"
        id="btn-retry-connection"
        disabled={isRetrying}
        onClick={handleManualRetry}
        className="px-2.5 py-1 bg-stone-800 hover:bg-stone-700 active:scale-95 disabled:opacity-50 text-amber-300 rounded-lg text-[11px] font-bold flex items-center gap-1 border border-stone-700 shrink-0 cursor-pointer transition-all"
      >
        <RefreshCw className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`} />
        <span>
          {isRetrying
            ? language === 'uz'
              ? 'Tekshirilmoqda...'
              : 'Проверка...'
            : language === 'uz'
            ? 'Qayta ulanish'
            : 'Повторить'}
        </span>
      </button>
    </div>
  );
};
