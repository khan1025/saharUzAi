import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { db } from '../../services/database';
import { PromoCode } from '../../types';
import {
  Tag,
  X,
  Check,
  Copy,
  Sparkles,
  AlertCircle,
  Percent,
  Clock,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

interface PromoCodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectPromo?: (code: string) => void;
}

export const PromoCodeModal: React.FC<PromoCodeModalProps> = ({
  isOpen,
  onClose,
  onSelectPromo,
}) => {
  const {
    customer,
    subtotal,
    cart,
    appliedPromo,
    applyPromoCode,
    removePromoCode,
    language,
    formatMoney,
    showToast,
  } = useApp();

  const [inputCode, setInputCode] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  // Retrieve available promo codes from database
  const allPromos = db.getPromoCodes();
  const activePromos = allPromos.filter((p) => p.isActive !== false);

  const handleApply = (codeToApply: string) => {
    setErrorMsg(null);
    const clean = codeToApply.trim().toUpperCase();
    if (!clean) {
      setErrorMsg(language === 'uz' ? 'Promokod kiriting' : 'Введите промокод');
      return;
    }

    const res = applyPromoCode(clean);
    if (res.valid) {
      if (onSelectPromo) {
        onSelectPromo(clean);
      }
      onClose();
    } else {
      setErrorMsg(
        language === 'uz'
          ? res.errorUz || res.error || 'Promokod yaroqsiz'
          : res.errorRu || res.error || 'Недействительный промокод'
      );
    }
  };

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    showToast(
      language === 'uz' ? `«${code}» nusxalandi!` : `«${code}» скопирован!`,
      'success'
    );
    setTimeout(() => setCopiedCode(null), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div
        className="bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden border border-stone-200 dark:border-stone-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between bg-stone-50/50 dark:bg-stone-800/40">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-extrabold text-sm text-stone-900 dark:text-stone-100">
                {language === 'uz' ? 'Promokodlar va Chegirmalar' : 'Промокоды и Скидки'}
              </h3>
              <p className="text-[10px] text-stone-400">
                {language === 'uz' ? 'Mavjud maxsus chegirma vaucherlari' : 'Доступные скидочные купоны'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-200/70 dark:bg-stone-700 flex items-center justify-center text-stone-500 hover:text-stone-800 dark:text-stone-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Input Bar */}
        <div className="p-4 border-b border-stone-100 dark:border-stone-800 space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={inputCode}
              onChange={(e) => {
                setInputCode(e.target.value.toUpperCase());
                setErrorMsg(null);
              }}
              placeholder={language === 'uz' ? 'Promokodni kiriting (masalan: SAHAR2026)' : 'Введите промокод'}
              className="flex-1 px-3.5 py-2.5 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl text-xs font-bold text-stone-900 dark:text-stone-100 uppercase tracking-wider focus:outline-none focus:border-red-500"
            />
            <button
              onClick={() => handleApply(inputCode)}
              disabled={!inputCode.trim()}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 active:scale-95 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer"
            >
              {language === 'uz' ? 'Qo‘llash' : 'Применить'}
            </button>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-1.5 text-xs text-red-600 font-medium animate-in fade-in">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {appliedPromo && (
            <div className="flex items-center justify-between p-2.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-xs">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>
                  {language === 'uz' ? `Faol promokod: ${appliedPromo.code}` : `Активный промокод: ${appliedPromo.code}`}
                </span>
              </div>
              <button
                onClick={() => removePromoCode()}
                className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
              >
                {language === 'uz' ? 'Bekor qilish' : 'Отменить'}
              </button>
            </div>
          )}
        </div>

        {/* Promo Code Cards List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
            {language === 'uz' ? 'Siz uchun maxsus promokodlar' : 'Специальные промокоды для вас'}
          </div>

          {activePromos.length === 0 ? (
            <div className="text-center py-8 text-stone-400 text-xs">
              {language === 'uz' ? 'Hozircha faol promokodlar yo‘q' : 'Активных промокодов нет'}
            </div>
          ) : (
            activePromos.map((promo) => {
              const isApplied = appliedPromo?.code.toUpperCase() === promo.code.toUpperCase();
              const discountText =
                promo.discountType === 'PERCENTAGE'
                  ? `-${promo.discountValue}%`
                  : `-${promo.discountValue.toLocaleString()} so‘m`;

              return (
                <div
                  key={promo.id}
                  className={`p-3.5 rounded-2xl border transition-all ${
                    isApplied
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-400 dark:border-emerald-700 ring-1 ring-emerald-500'
                      : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700 hover:border-red-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-sm tracking-wider text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 px-2 py-0.5 rounded-lg border border-red-200 dark:border-red-900">
                          {promo.code}
                        </span>
                        <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded-lg">
                          {discountText}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-stone-900 dark:text-stone-100 mt-1.5">
                        {language === 'uz' ? promo.titleUz : promo.titleRu}
                      </div>
                      {(promo.descriptionUz || promo.descriptionRu) && (
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          {language === 'uz' ? promo.descriptionUz : promo.descriptionRu}
                        </div>
                      )}
                      {promo.minOrderAmount > 0 && (
                        <div className="text-[10px] text-stone-400 mt-1">
                          {language === 'uz'
                            ? `Minimal buyurtma: ${promo.minOrderAmount.toLocaleString()} so‘m`
                            : `Мин. сумма: ${promo.minOrderAmount.toLocaleString()} сум`}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5 shrink-0">
                      <button
                        onClick={() => handleCopy(promo.code)}
                        className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 text-[11px] font-bold flex items-center gap-1 transition-colors"
                        title={language === 'uz' ? 'Nusxa olish' : 'Копировать'}
                      >
                        {copiedCode === promo.code ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span className="text-emerald-600">Nusxalandi</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Nusxa</span>
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => handleApply(promo.code)}
                        className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                          isApplied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-red-600 hover:bg-red-700 text-white'
                        }`}
                      >
                        {isApplied
                          ? language === 'uz' ? 'Qo‘llangan' : 'Применен'
                          : language === 'uz' ? 'Qo‘llash' : 'Применить'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
