import React, { useState } from 'react';
import {
  Globe,
  CheckCircle2,
  Save,
  Languages,
  BookOpen,
} from 'lucide-react';
import { db } from '../../services/database';
import { useApp } from '../../context/AppContext';
import { Language } from '../../types';

interface TranslationEntry {
  key: string;
  uz: string;
  ru: string;
  category: string;
}

const TRANSLATION_DICTIONARY: TranslationEntry[] = [
  { key: 'catalog', uz: 'Katalog', ru: 'Каталог', category: 'Navigatsiya' },
  { key: 'cart', uz: 'Savat', ru: 'Корзина', category: 'Navigatsiya' },
  { key: 'orders', uz: 'Buyurtmalar', ru: 'Заказы', category: 'Navigatsiya' },
  { key: 'profile', uz: 'Profil', ru: 'Профиль', category: 'Navigatsiya' },
  { key: 'add_to_cart', uz: 'Savatga qo‘shish', ru: 'В корзину', category: 'Mahsulotlar' },
  { key: 'checkout', uz: 'Buyurtma rasmiylashtirish', ru: 'Оформить заказ', category: 'Buyurtma' },
  { key: 'express_delivery', uz: 'Tezkor yetkazish (30 daqiqa)', ru: 'Экспресс доставка (30 минут)', category: 'Yetkazish' },
  { key: 'standard_delivery', uz: 'Standart yetkazish', ru: 'Стандартная доставка', category: 'Yetkazish' },
  { key: 'cash_on_delivery', uz: 'Yetkazilganda naqd / karta', ru: 'При получении наличными / картой', category: 'To‘lov' },
  { key: 'click_payme', uz: 'Click / Payme orqali to‘lov', ru: 'Оплата через Click / Payme', category: 'To‘lov' },
  { key: 'cashback_earned', uz: 'Keshbek hisoblandi', ru: 'Кэшбэк начислен', category: 'Bonuslar' },
  { key: 'apply_promocode', uz: 'Promokodni qo‘llash', ru: 'Применить промокод', category: 'Aksiyalar' },
];

export const AdminLanguagesTab: React.FC = () => {
  const { language, setLanguage, showToast } = useApp();
  const [activeLang, setActiveLang] = useState<Language>(language);

  const handleSaveLanguage = (lang: Language) => {
    setActiveLang(lang);
    setLanguage(lang);
    db.setLanguage(lang);
    showToast(`Asosiy til ${lang === 'uz' ? 'O‘zbekcha' : 'Русский'} ga o‘zgartirildi`, 'success');
  };

  return (
    <div className="space-y-4 animate-fade-in text-slate-100">
      {/* Language Selector */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5">
        <div className="flex items-center gap-3 mb-4 pb-3 border-b border-slate-800">
          <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-emerald-400 font-bold shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-white">Tillar va Mahalliylashtirish (Localization)</h3>
            <p className="text-xs text-slate-400">
              Sahar.uz Mini App interfeysi uchun rasmiy tillar va tarjimalar lug‘ati
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={() => handleSaveLanguage('uz')}
            className={`p-4 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
              activeLang === 'uz'
                ? 'bg-emerald-500/10 border-emerald-500 text-white'
                : 'bg-slate-950 border-slate-800 hover:border-slate-700 text-slate-300'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">🇺🇿</span>
              <div>
                <strong className="text-sm font-bold block">O‘zbek tili (Lotin)</strong>
                <span className="text-xs text-slate-400">Standart Mini App tili</span>
              </div>
            </div>
            {activeLang === 'uz' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
          </button>

          <button
            onClick={() => handleSaveLanguage('ru')}
            className={`p-4 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
              activeLang === 'ru'
                ? 'bg-emerald-500/10 border-emerald-500 text-white'
                : 'bg-slate-950 border-slate-800 hover:border-slate-700 text-slate-300'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">🇷🇺</span>
              <div>
                <strong className="text-sm font-bold block">Русский язык</strong>
                <span className="text-xs text-slate-400">Официальная русская локализация</span>
              </div>
            </div>
            {activeLang === 'ru' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
          </button>
        </div>
      </div>

      {/* Dictionary Preview */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Interfeys Asosiy Lug‘ati (Kalit so‘zlar)
            </h4>
            <p className="text-[11px] text-slate-500">Ikkala tilda ham to‘liq sinxronlangan UI matnlari</p>
          </div>
          <span className="text-xs text-slate-400 font-mono">12 asosiy modul</span>
        </div>

        <div className="divide-y divide-slate-800">
          {TRANSLATION_DICTIONARY.map((entry) => (
            <div key={entry.key} className="py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs items-center">
              <div className="font-mono text-slate-400 text-[11px]">
                <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800">{entry.key}</span>
                <span className="text-slate-500 ml-2">({entry.category})</span>
              </div>
              <div className="text-white font-medium flex items-center gap-1.5">
                <span>🇺🇿</span>
                <span>{entry.uz}</span>
              </div>
              <div className="text-slate-300 flex items-center gap-1.5">
                <span>🇷🇺</span>
                <span>{entry.ru}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
