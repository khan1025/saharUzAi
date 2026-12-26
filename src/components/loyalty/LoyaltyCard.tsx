import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Award, Coins, ChevronRight, Sparkles, ArrowUpRight, ArrowDownLeft, Gift, ShieldCheck, Info, QrCode, Store } from 'lucide-react';
import { LoyaltyTransaction } from '../../types';
import { cashbackService } from '../../services/cashbackService';

export const LoyaltyCard: React.FC = () => {
  const { loyaltyBalance, loyaltyTransactions, formatMoney, language, customer } = useApp();
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Determine tier based on balance / activity
  const tier = loyaltyBalance > 20000 ? 'GOLD' : loyaltyBalance > 5000 ? 'SILVER' : 'BRONZE';
  const tierNameUz = tier === 'GOLD' ? 'Oltin Daraja (3% Keshbek)' : tier === 'SILVER' ? 'Kumush Daraja (2% Keshbek)' : 'Bronza Daraja (1% Keshbek)';
  const tierNameRu = tier === 'GOLD' ? 'Золотой уровень (3% Кэшбэк)' : tier === 'SILVER' ? 'Серебряный уровень (2% Кэшбэк)' : 'Бронзовый уровень (1% Кэшбэк)';

  useEffect(() => {
    if (showQrModal && customer?.id) {
      cashbackService.generateQrDataUrl(customer.id).then((url) => {
        setQrDataUrl(url);
      });
    }
  }, [showQrModal, customer?.id]);

  return (
    <>
      <div className="bg-linear-to-br from-amber-500 via-red-600 to-rose-700 rounded-3xl p-5 text-white shadow-lg shadow-red-600/20 relative overflow-hidden space-y-4">
        {/* Subtle decorative circles */}
        <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-white/10 blur-xl pointer-events-none" />
        <div className="absolute -bottom-8 -left-8 w-28 h-28 rounded-full bg-amber-400/20 blur-lg pointer-events-none" />

        {/* Top Tier & Title */}
        <div className="flex items-center justify-between relative z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center">
              <Coins className="w-4 h-4 text-amber-200" />
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-200">
                Sahar Ballar
              </span>
              <h4 className="font-heading font-black text-xs text-white">
                {language === 'uz' ? tierNameUz : tierNameRu}
              </h4>
            </div>
          </div>

          <span className="px-2.5 py-1 bg-white/20 backdrop-blur-md rounded-full text-[10px] font-black border border-white/30 text-white flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-amber-300" />
            <span>1 Ball = 1 UZS</span>
          </span>
        </div>

        {/* Balance Display */}
        <div className="relative z-10">
          <div className="text-[11px] text-red-100 font-medium">
            {language === 'uz' ? 'Mavjud keshbek balansi' : 'Доступный баланс кэшбэка'}
          </div>
          <div className="text-3xl font-heading font-black tracking-tight text-white flex items-baseline gap-2">
            <span>{loyaltyBalance.toLocaleString()}</span>
            <span className="text-sm font-bold text-amber-200">ball</span>
          </div>
        </div>

        {/* Action & History Button */}
        <div className="pt-2 border-t border-white/20 flex items-center justify-between relative z-10 gap-2">
          <button
            onClick={() => setShowQrModal(true)}
            className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-stone-950 rounded-xl text-xs font-black shadow-xs active:scale-95 transition-all flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5 text-stone-900" />
            <span>{language === 'uz' ? 'Keshbek QR-kodim' : 'Мой QR-код'}</span>
          </button>

          <button
            onClick={() => setShowHistoryModal(true)}
            className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-bold backdrop-blur-md active:scale-95 transition-all flex items-center gap-1"
          >
            <span>{language === 'uz' ? 'Tarix' : 'История'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Customer QR Code Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-sm p-6 shadow-2xl space-y-4 text-center animate-in slide-in-from-bottom duration-300">
            <div className="flex justify-between items-center pb-2 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-red-600" />
                <h3 className="font-heading font-black text-sm text-stone-900">
                  {language === 'uz' ? 'Do‘konda Keshbek Olish' : 'Кэшбэк в магазине'}
                </h3>
              </div>
              <button
                onClick={() => setShowQrModal(false)}
                className="w-7 h-7 rounded-full bg-stone-100 flex items-center justify-center text-stone-500 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200/80 space-y-3">
              <div>
                <div className="text-xs font-bold text-stone-500">{customer?.name || 'Mijoz'}</div>
                <div className="text-lg font-black font-heading text-stone-900">
                  {loyaltyBalance.toLocaleString()} <span className="text-xs font-bold text-red-600">ball</span>
                </div>
              </div>

              {qrDataUrl ? (
                <div className="p-3 bg-white rounded-2xl inline-block border border-stone-200 shadow-xs">
                  <img
                    src={qrDataUrl}
                    alt="Cashback QR"
                    className="w-44 h-44 mx-auto"
                  />
                </div>
              ) : (
                <div className="w-44 h-44 mx-auto flex items-center justify-center bg-stone-100 rounded-2xl text-xs text-stone-400 animate-pulse">
                  QR kod yuklanmoqda...
                </div>
              )}

              <p className="text-[11px] text-stone-500 font-medium leading-relaxed">
                {language === 'uz'
                  ? 'Kassada to‘lov qilishdan oldin ushbu QR kodni kassirga ko‘rsating. Har bir xaridingizdan 1-3% keshbek avtomatik yig‘iladi!'
                  : 'Покажите этот QR-код кассиру перед оплатой. С каждой покупки вам начислится 1-3% кэшбэка!'}
              </p>
            </div>

            <button
              onClick={() => setShowQrModal(false)}
              className="w-full py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold"
            >
              {language === 'uz' ? 'Tushunarli' : 'Понятно'}
            </button>
          </div>
        </div>
      )}

      {/* Points History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-300">
            <div className="p-4 border-b border-stone-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Coins className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-sm text-stone-900">
                    {language === 'uz' ? 'Ballar tarixi' : 'История баллов'}
                  </h3>
                  <p className="text-[10px] text-stone-400">
                    {language === 'uz' ? 'Barcha keshbek va to‘lovlar' : 'Все начисления и списания'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 flex items-center justify-center text-stone-600 text-xs font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5 flex-1 divide-y divide-stone-100">
              {loyaltyTransactions.length === 0 ? (
                <div className="py-8 text-center text-stone-400 text-xs">
                  {language === 'uz' ? 'Hozircha operatsiyalar yo‘q' : 'История пока пуста'}
                </div>
              ) : (
                loyaltyTransactions.map((tx) => (
                  <div key={tx.id} className="pt-2.5 first:pt-0 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold ${
                          tx.type === 'EARNED' || tx.type === 'BONUS'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {tx.type === 'EARNED' || tx.type === 'BONUS' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-stone-800">
                          {language === 'uz' ? tx.descriptionUz : tx.descriptionRu}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          {new Date(tx.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`text-xs font-black font-mono ${
                        tx.type === 'EARNED' || tx.type === 'BONUS'
                          ? 'text-emerald-600'
                          : 'text-red-600'
                      }`}
                    >
                      {tx.type === 'EARNED' || tx.type === 'BONUS' ? '+' : '-'}
                      {tx.points.toLocaleString()} ball
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 bg-stone-50 border-t border-stone-100">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-full py-2.5 bg-stone-900 text-white rounded-2xl text-xs font-bold"
              >
                {language === 'uz' ? 'Yopish' : 'Закрыть'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
