import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Send, CheckCircle2, ShieldCheck, Zap, X, Terminal } from 'lucide-react';
import { TelegramBotSimulatorModal } from './TelegramBotSimulatorModal';

interface TelegramBridgeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramBridgeModal: React.FC<TelegramBridgeModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { customer, openTelegramBot, language } = useApp();
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
        <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-stone-100 flex flex-col gap-4 relative animate-in zoom-in-95 duration-200">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 text-stone-400 hover:text-stone-700 bg-stone-100 rounded-full"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Telegram Icon Header */}
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-linear-to-tr from-[#229ED9] to-[#0088cc] flex items-center justify-center text-white shadow-lg shadow-sky-500/30 shrink-0">
              <Send className="w-6 h-6 -translate-x-0.5 translate-y-0.5" />
            </div>
            <div>
              <h3 className="font-heading font-extrabold text-stone-900 text-base">
                SAHAR.UZ • Telegram Bot
              </h3>
              <span className="text-xs text-[#0088cc] font-bold">@saharUz_bot</span>
            </div>
          </div>

          <p className="text-xs text-stone-600 leading-relaxed">
            {language === 'uz'
              ? 'Ilova to‘liq Telegram Mini App ekotizimiga moslashtirilgan. @saharUz_bot orqali buyurtmalarni boshqarish, cheklarni olish va kuryer holatini kuzatish mumkin.'
              : 'Приложение полностью адаптировано под Telegram Mini App. Через бота @saharUz_bot можно отслеживать статус заказа, получать чеки и уведомления.'}
          </p>

          {/* Features List */}
          <div className="bg-stone-50 rounded-2xl p-3 border border-stone-200/70 space-y-2 text-xs">
            <div className="flex items-start gap-2 text-stone-700">
              <Zap className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                <strong>{language === 'uz' ? '1-bosqichli avtorizatsiya' : 'Мгновенная авторизация'}</strong>:{' '}
                {customer.name} (@{customer.username || customer.telegramUsername || 'sahar_user'})
              </span>
            </div>
            <div className="flex items-start gap-2 text-stone-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                {language === 'uz'
                  ? 'Buyurtma tasdiqlanganda botga avtomatik xabar yuboriladi'
                  : 'Автоматическая отправка чека в Telegram бот'}
              </span>
            </div>
            <div className="flex items-start gap-2 text-stone-700">
              <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
              <span>
                {language === 'uz'
                  ? 'Xavfsiz va shifrlangan ma’lumotlar uzatish'
                  : 'Безопасная передача данных без раскрытия токенов'}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2">
            <button
              onClick={() => {
                openTelegramBot();
                onClose();
              }}
              className="w-full py-3 bg-[#0088cc] hover:bg-[#0077b5] active:scale-95 text-white font-bold rounded-xl shadow-lg shadow-sky-500/25 flex items-center justify-center gap-2 text-sm transition-all"
            >
              <Send className="w-4 h-4" />
              <span>{language === 'uz' ? 'Telegram Botni ochish' : 'Открыть Telegram Бот'}</span>
            </button>

            <button
              onClick={() => setIsSimulatorOpen(true)}
              className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 active:scale-95 text-stone-200 font-bold rounded-xl flex items-center justify-center gap-2 text-xs transition-all border border-stone-800"
            >
              <Terminal className="w-3.5 h-3.5 text-amber-400" />
              <span>{language === 'uz' ? 'Bot Simulator & Diagnostika' : 'Симулятор и Диагностика Бота'}</span>
            </button>
          </div>
        </div>
      </div>

      <TelegramBotSimulatorModal
        isOpen={isSimulatorOpen}
        onClose={() => setIsSimulatorOpen(false)}
      />
    </>
  );
};
