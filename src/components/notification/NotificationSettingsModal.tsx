import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { NotificationPreference } from '../../types';
import { appNotificationService } from '../../services/appNotificationService';
import {
  X,
  Bell,
  Package,
  Gift,
  Sparkles,
  Zap,
  Tag,
  Users,
  Send,
  Check,
  ShieldCheck,
} from 'lucide-react';

interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NotificationSettingsModal: React.FC<NotificationSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { customer, language } = useApp();
  const [prefs, setPrefs] = useState<NotificationPreference | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const p = appNotificationService.getPreferences(customer.id);
    setPrefs({ ...p });
  }, [isOpen, customer.id]);

  if (!isOpen || !prefs) return null;

  const handleToggle = (key: keyof NotificationPreference) => {
    if (key === 'ordersEnabled') {
      // Critical transactional notification is always enabled
      return;
    }
    const updated = {
      ...prefs,
      [key]: !prefs[key],
    };
    setPrefs(updated);
    appNotificationService.savePreferences(updated);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  const settingsItems = [
    {
      key: 'ordersEnabled' as const,
      icon: Package,
      iconColor: 'bg-orange-100 text-orange-600',
      titleUz: 'Buyurtma holati xabarlari',
      titleRu: 'Статусы заказов',
      descUz: 'Buyurtma qabul qilindi, yig‘ilmoqda, kuryer yo‘lda va yetkazildi xabarlari (Majburiy).',
      descRu: 'Уведомления о сборке, передаче курьеру и доставке (Обязательно).',
      isLocked: true,
    },
    {
      key: 'specialBonusesEnabled' as const,
      icon: Gift,
      iconColor: 'bg-red-100 text-red-600',
      titleUz: 'Maxsus bonuslar & Sovg‘alar',
      titleRu: 'Специальные бонусы и подарки',
      descUz: 'Xush kelibsiz bonusi, tug‘ilgan kun sovg‘alari va shaxsiy vaucherlar.',
      descRu: 'Приветственные бонусы, подарки на день рождения и персональные ваучеры.',
      isLocked: false,
    },
    {
      key: 'flashSaleEnabled' as const,
      icon: Zap,
      iconColor: 'bg-amber-100 text-amber-600',
      titleUz: 'Flash Sale (Tezkor chegirmalar)',
      titleRu: 'Flash Sale (Молниеносные скидки)',
      descUz: 'Cheklangan vaqt va miqdordagi super aksiyalar boshlanishi haqida ogohlantirish.',
      descRu: 'Оповещения о старте супер-скидок с ограниченным таймером.',
      isLocked: false,
    },
    {
      key: 'discountsEnabled' as const,
      icon: Tag,
      iconColor: 'bg-emerald-100 text-emerald-600',
      titleUz: 'Katta chegirmalar & Narx tushishi',
      titleRu: 'Скидки и снижение цен',
      descUz: 'Sevimlilar ro‘yxatidagi mahsulotlar narxi tushganda tezkor xabarnoma.',
      descRu: 'Уведомления при снижении цены на товары из вашего списка избранного.',
      isLocked: false,
    },
    {
      key: 'newProductsEnabled' as const,
      icon: Sparkles,
      iconColor: 'bg-purple-100 text-purple-600',
      titleUz: 'Yangi mahsulotlar & Qayta kelganlar',
      titleRu: 'Новинки и поступление товаров',
      descUz: 'Katalogga yangi tovarlar qo‘shilganda va tugagan tovarlar qayta kelganda.',
      descRu: 'Новые поступления в каталог и уведомления о появлении товаров на складе.',
      isLocked: false,
    },
    {
      key: 'referralCashbackEnabled' as const,
      icon: Users,
      iconColor: 'bg-blue-100 text-blue-600',
      titleUz: 'Keshbek va Do‘stlar xaridi',
      titleRu: 'Кэшбэк и реферальные начисления',
      descUz: 'Har bir xariddan keshbek va do‘stlaringiz xarididan tushgan bonuslar hisobi.',
      descRu: 'Начисление кэшбэка за покупки и бонусы от покупок приглашенных друзей.',
      isLocked: false,
    },
    {
      key: 'telegramEnabled' as const,
      icon: Send,
      iconColor: 'bg-sky-100 text-sky-600',
      titleUz: 'Telegram Bot xabarlari (@SaharUz_bot)',
      titleRu: 'Уведомления через Telegram (@SaharUz_bot)',
      descUz: 'Barcha muhim xabarlarni Telegram orqali ham to‘g‘ridan-to‘g‘ri qabul qilish.',
      descRu: 'Дублировать важные уведомления в Telegram бот.',
      isLocked: false,
    },
  ];

  return (
    <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex justify-center items-end sm:items-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-md max-h-[85vh] sm:rounded-3xl rounded-t-[32px] overflow-hidden flex flex-col shadow-2xl animate-in slide-in-from-bottom duration-300">
        {/* Header */}
        <div className="p-4 border-b border-stone-100 bg-stone-50/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-stone-900 text-white flex items-center justify-center shadow-xs">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-black font-heading text-stone-900 leading-none">
                {language === 'uz' ? 'Bildirishnoma sozlamalari' : 'Настройки уведомлений'}
              </h2>
              <span className="text-[10px] text-stone-500 font-medium">
                {language === 'uz' ? 'Qaysi xabarlarni qabul qilishni tanlang' : 'Выберите нужные типы уведомлений'}
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-stone-200/80 active:scale-95 text-stone-600 flex items-center justify-center transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {settingsItems.map((item) => {
            const isEnabled = prefs[item.key] === true;
            const Icon = item.icon;

            return (
              <div
                key={item.key}
                onClick={() => !item.isLocked && handleToggle(item.key)}
                className={`p-3.5 rounded-2xl border transition-all flex items-start justify-between gap-3 ${
                  item.isLocked
                    ? 'bg-stone-50 border-stone-200/80 opacity-90 cursor-default'
                    : 'bg-white border-stone-200 hover:border-stone-300 cursor-pointer active:scale-[0.99]'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs ${item.iconColor}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-bold text-stone-900">
                        {language === 'uz' ? item.titleUz : item.titleRu}
                      </h4>
                      {item.isLocked && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-stone-200 text-stone-700">
                          {language === 'uz' ? 'Asosiy' : 'Основное'}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 leading-snug mt-0.5">
                      {language === 'uz' ? item.descUz : item.descRu}
                    </p>
                  </div>
                </div>

                {/* Toggle switch */}
                <div className="shrink-0 pt-1">
                  <div
                    className={`w-11 h-6 rounded-full transition-colors relative flex items-center p-0.5 ${
                      isEnabled ? 'bg-red-600' : 'bg-stone-200'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform ${
                        isEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-3 bg-stone-50 border-t border-stone-100 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-emerald-600 font-bold flex items-center gap-1.5">
            {savedToast ? (
              <>
                <Check className="w-4 h-4" />
                <span>{language === 'uz' ? 'Saqlandi!' : 'Сохранено!'}</span>
              </>
            ) : (
              <span className="text-stone-400 font-normal">
                {language === 'uz' ? 'O‘zgarishlar avtomatik saqlanadi' : 'Изменения сохраняются автоматически'}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-900 hover:bg-stone-800 active:scale-95 text-white text-xs font-bold rounded-xl transition-all"
          >
            {language === 'uz' ? 'Tayyor' : 'Готово'}
          </button>
        </div>
      </div>
    </div>
  );
};
