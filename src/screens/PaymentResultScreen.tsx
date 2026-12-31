import { paymentLabel } from '../utils/paymentLabel';
import { authService } from '../services/authService';
import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  RotateCcw,
  Receipt,
  Home,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { formatMoney } from '../utils/formatters';

interface PaymentStatusResponse {
  success: boolean;
  orderId: string;
  orderNumber?: string;
  orderStatus: string;
  paymentStatus: import('../types').PaymentStatus | 'PARTIALLY_REFUNDED' | 'PARTIALLY_PAID';
  provider?: string;
  amount: number;
  paidAt?: string;
  paymentId?: string;
}

export const PaymentResultScreen: React.FC = () => {
  const { navigate, language } = useApp();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PaymentStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pollCount, setPollCount] = useState(0);

  // Extract orderId and provider from URL search query
  const queryParams = new URLSearchParams(window.location.search);
  const orderId = queryParams.get('orderId') || queryParams.get('order_id') || '';
  const active = React.useRef<AbortController | null>(null);

  const checkStatus = async () => {
    if (!orderId) {
      setError(
        language === 'uz'
          ? 'Buyurtma identifikatori topilmadi.'
          : 'Идентификатор заказа не найден.'
      );
      setLoading(false);
      return;
    }

    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/payment-status`, {
        headers:authService.getCustomerAuthHeaders(),cache:'no-store',signal:controller.signal
      });
      if (controller.signal.aborted) return;
      if (res.status === 401 || res.status === 404) {
        setError(language === 'uz' ? 'To‘lovni tekshirish uchun xarid qilgan hisobingiz bilan SAHAR.UZ botida “Buyurtmalarim”ni oching.' :
          'Откройте «Мои заказы» в боте SAHAR.UZ с того же аккаунта, с которого вы оформили заказ.');
        return;
      }
      const json: PaymentStatusResponse = await res.json();
      if (controller.signal.aborted) return;
      if (json.success) {
        setError(null);
        setData(json);
        if (json.paymentStatus === 'PAID' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          try {
            confetti({
              particleCount: 100,
              spread: 80,
              origin: { y: 0.5 },
              colors: ['#10B981', '#F59E0B', '#3B82F6', '#DC2626'],
            });
          } catch {
            // safe fallback
          }
        }
      } else {
        setError(
          language === 'uz'
            ? 'Buyurtma holatini olishda xatolik yuz berdi.'
            : 'Не удалось получить статус заказа.'
        );
      }
    } catch (e: any) {
      if (!controller.signal.aborted) setError(language === 'uz' ? 'Aloqani tekshiring.' : 'Проверьте подключение.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    setPollCount(0);
    setData(null);
    setLoading(true);
    checkStatus();
    return () => active.current?.abort();
  }, [orderId]);

  // Schedule the next check only after the last one completes.
  useEffect(() => {
    if (!loading && !error && data && ['PENDING','PROCESSING'].includes(data.paymentStatus) && pollCount < 4) {
      const timer = setTimeout(() => {
        setPollCount((prev) => prev + 1);
        checkStatus();
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [data, loading, error]);

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-red-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-stone-700 font-bold text-sm">
          {language === 'uz' ? 'To‘lov holati tekshirilmoqda...' : 'Проверка статуса оплаты...'}
        </p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-stone-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-4">
          <XCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-black text-stone-900 mb-2 font-heading">
          {language === 'uz' ? 'To‘lov ma’lumotini yuklab bo‘lmadi' : 'Не удалось загрузить данные'}
        </h2>
        <p className="text-xs text-stone-500 max-w-xs mb-6">{error}</p>
        <button
          onClick={() => navigate('home')}
          className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer"
        >
          {language === 'uz' ? 'Bosh sahifaga qaytish' : 'На главную'}
        </button>
      </div>
    );
  }

  const isPaid = data.paymentStatus === 'PAID';
  const isFailed = ['FAILED','CANCELLED','EXPIRED'].includes(data.paymentStatus);
  const isPending = ['PENDING','PROCESSING'].includes(data.paymentStatus);
  const otherStatus = paymentLabel(data.paymentStatus,language === 'uz');

  return (
    <div className="min-h-screen bg-stone-50 py-8 px-4 flex flex-col items-center justify-center">
      <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-stone-200 text-center animate-in fade-in zoom-in duration-200">
        {/* Status Icon */}
        {isPaid && (
          <div className="w-20 h-20 rounded-full bg-emerald-50 text-emerald-600 border-4 border-emerald-100 flex items-center justify-center mx-auto mb-4 shadow-sm motion-safe:animate-in motion-safe:zoom-in-75">
            <CheckCircle2 className="w-10 h-10" />
          </div>
        )}

        {isPending && (
          <div className="w-20 h-20 rounded-full bg-amber-50 text-amber-600 border-4 border-amber-100 flex items-center justify-center mx-auto mb-4 shadow-sm motion-safe:animate-pulse">
            <Clock className="w-10 h-10" />
          </div>
        )}

        {isFailed && (
          <div className="w-20 h-20 rounded-full bg-red-50 text-red-600 border-4 border-red-100 flex items-center justify-center mx-auto mb-4 shadow-sm">
            <XCircle className="w-10 h-10" />
          </div>
        )}

        {/* Title & Subtitle */}
        <h1 className="text-xl sm:text-2xl font-black text-stone-900 font-heading mb-1">
          {!isPaid && !isFailed && !isPending && otherStatus}
          {isPaid && (language === 'uz' ? 'To‘lov muvaffaqiyatli!' : 'Оплата прошла успешно!')}
          {isPending && (language === 'uz' ? 'To‘lov tekshirilmoqda...' : 'Оплата проверяется...')}
          {isFailed && (language === 'uz' ? 'To‘lov amalga oshmadi' : 'Оплата не удалась')}
        </h1>

        <p className="text-xs text-stone-500 mb-6 max-w-sm mx-auto">
          {isPaid &&
            (language === 'uz'
              ? 'Xaridingiz uchun rahmat! Buyurtma holatini quyida tekshirishingiz mumkin.'
              : 'Спасибо за покупку! Ниже можно проверить статус заказа.')}
          {isPending &&
            (language === 'uz'
              ? 'Bank yoki to‘lov shlyuzidan javob kutilmoqda. Agar to‘lov qilgan bo‘lsangiz bir oz kuting.'
              : 'Ожидается подтверждение от платежной системы. Пожалуйста, подождите.')}
          {isFailed &&
            (language === 'uz'
              ? 'To‘lov amalga oshirilmadi. Buyurtmangizni tekshiring yoki operatorga murojaat qiling.'
              : 'Платеж не прошел. Проверьте заказ или свяжитесь с оператором.')}
        </p>

        {/* Official Electronic Receipt Card */}
        <div className="bg-stone-50 rounded-2xl p-4 border border-stone-200 text-left space-y-2.5 mb-6">
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2">
            <span className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
              <Receipt className="w-3.5 h-3.5 text-stone-500" />
              <span>{language === 'uz' ? 'To‘lov tafsilotlari' : 'Детали платежа'}</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold text-right ${
                isPaid
                  ? 'bg-emerald-100 text-emerald-800'
                  : isPending
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-red-100 text-red-800'
              }`}
            >
              {otherStatus}
            </span>
          </div>

          <div className="flex justify-between text-xs text-stone-600">
            <span>{language === 'uz' ? 'Buyurtma raqami:' : 'Номер заказа:'}</span>
            <span className="font-bold text-stone-900 font-mono">
              #{data.orderNumber || data.orderId}
            </span>
          </div>

          <div className="flex justify-between text-xs text-stone-600">
            <span>{language === 'uz' ? 'To‘lov usuli:' : 'Способ оплаты:'}</span>
            <span className="font-bold text-stone-900 uppercase">
              {data.provider || '—'}
            </span>
          </div>

          <div className="flex justify-between text-xs text-stone-600">
            <span>{language === 'uz' ? 'Buyurtma summasi:' : 'Сумма заказа:'}</span>
            <span className="font-black text-stone-900 text-sm font-heading">
              {formatMoney(data.amount)}
            </span>
          </div>

          <div className="flex justify-between text-xs text-stone-600">
            <span>{language === 'uz' ? 'Sana:' : 'Дата:'}</span>
            <span className="text-stone-700">
              {data.paidAt
                ? new Date(data.paidAt).toLocaleString('uz-UZ')
                : '—'}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5">
          {!isPending && (
            <button
              onClick={() => navigate('order_confirmation', { orderId: data.orderId })}
              className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <span>{language === 'uz' ? 'Buyurtmani kuzatish' : 'Отследить заказ'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {isPending && (
            <button
              onClick={() => {
                setLoading(true);
                checkStatus();
              }}
              className="w-full h-12 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-amber-500/30 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{language === 'uz' ? 'Qayta tekshirish' : 'Проверить снова'}</span>
            </button>
          )}

          <button
            onClick={() => navigate('home')}
            className="w-full h-11 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>{language === 'uz' ? 'Bosh sahifaga qaytish' : 'На главную'}</span>
          </button>
        </div>

        {/* Security badge footer */}
        <div className="mt-6 pt-4 border-t border-stone-100 flex items-center justify-center gap-2 text-[10px] text-stone-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>SAHAR.UZ Xavfsiz to‘lov shlyuzi (SSL / TLS 256-bit)</span>
        </div>
      </div>
    </div>
  );
};
