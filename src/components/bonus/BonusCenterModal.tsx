import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Bonus, BonusTransaction } from '../../types';
import { bonusService } from '../../services/bonusService';
import { db } from '../../services/database';
import { BonusCard } from './BonusCard';
import { TASHKENT_TIMEZONE } from '../../utils/tashkentDate';
import {
  X,
  Gift,
  Sparkles,
  Clock,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ShoppingBag,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Cake,
  TrendingUp,
  Store,
  Tag,
  Receipt,
  QrCode,
  Filter,
} from 'lucide-react';

export type BonusHistoryFilter = 'ALL' | 'IN' | 'OUT' | 'OFFLINE' | 'ONLINE' | 'VOUCHER';

interface UnifiedBonusRecord {
  id: string;
  amount: number;
  isCredit: boolean;
  category: 'OFFLINE' | 'ONLINE' | 'VOUCHER' | 'REFERRAL' | 'OTHER';
  titleUz: string;
  titleRu: string;
  createdAt: string;
  balanceAfter?: number;
}

interface BonusCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'ACTIVE' | 'HISTORY' | 'RULES';
}

export const BonusCenterModal: React.FC<BonusCenterModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'ACTIVE',
}) => {
  const { customer, language, navigate, refreshLoyaltyAndBonuses } = useApp();
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'HISTORY' | 'RULES'>(initialTab);
  const [historyFilter, setHistoryFilter] = useState<BonusHistoryFilter>('ALL');
  const [unifiedHistory, setUnifiedHistory] = useState<UnifiedBonusRecord[]>([]);

  useEffect(() => {
    if (isOpen) {
      if (initialTab) setActiveTab(initialTab);
      loadData();
      if (refreshLoyaltyAndBonuses) {
        refreshLoyaltyAndBonuses(customer.id).then(() => {
          loadData();
        });
      }
    }
  }, [isOpen, initialTab, customer.id]);
  const [bonusData, setBonusData] = useState<{
    active: Bonus[];
    expiringSoon: Bonus[];
    used: Bonus[];
    expired: Bonus[];
    totalActiveValue: number;
  }>({
    active: [],
    expiringSoon: [],
    used: [],
    expired: [],
    totalActiveValue: 0,
  });
  const [transactions, setTransactions] = useState<BonusTransaction[]>([]);

  const loadData = () => {
    bonusService.evaluateCustomerBonuses(customer.id);
    const data = bonusService.getCustomerBonusList(customer.id);
    setBonusData(data);

    const rawTx = db.getBonusTransactions(customer.id);
    setTransactions(rawTx);

    // Build unified history combining cashback ledger (offline + online) & bonus vouchers
    const ledger = db.getCashbackLedger(customer.id);
    const records: UnifiedBonusRecord[] = [];

    for (const l of ledger) {
      const isCredit = l.type === 'EARN' || l.type === 'BONUS' || l.type === 'REFUND';
      let category: UnifiedBonusRecord['category'] = 'OTHER';
      const titleUz = l.descriptionUz || 'Keshbek amali';
      const titleRu = l.descriptionRu || 'Операция с кэшбэком';

      if (l.source === 'OFFLINE_POS') {
        category = 'OFFLINE';
      } else if (l.source === 'ONLINE_ORDER') {
        category = 'ONLINE';
      } else if (l.source === 'REFERRAL') {
        category = 'REFERRAL';
      }

      records.push({
        id: l.id,
        amount: Math.abs(l.amount),
        isCredit,
        category,
        titleUz,
        titleRu,
        createdAt: l.createdAt,
        balanceAfter: l.balanceAfter,
      });
    }

    for (const t of rawTx) {
      const isCredit = t.type === 'ISSUED' || t.type === 'REFUNDED';
      records.push({
        id: t.id,
        amount: t.amount,
        isCredit,
        category: 'VOUCHER',
        titleUz: t.descriptionUz || (isCredit ? 'Vaucher berildi' : 'Vaucher ishlatildi'),
        titleRu: t.descriptionRu || (isCredit ? 'Выдан ваучер' : 'Использован ваучер'),
        createdAt: t.createdAt,
      });
    }

    records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    setUnifiedHistory(records);
  };

  useEffect(() => {
    if (!isOpen) return;
    loadData();
    const unsub = db.subscribe(() => {
      loadData();
    });
    return () => unsub();
  }, [isOpen, customer.id]);

  const filteredHistory = unifiedHistory.filter((item) => {
    if (historyFilter === 'ALL') return true;
    if (historyFilter === 'IN') return item.isCredit;
    if (historyFilter === 'OUT') return !item.isCredit;
    if (historyFilter === 'OFFLINE') return item.category === 'OFFLINE';
    if (historyFilter === 'ONLINE') return item.category === 'ONLINE';
    if (historyFilter === 'VOUCHER') return item.category === 'VOUCHER';
    return true;
  });

  if (!isOpen) return null;

  const handleGoToCatalog = () => {
    onClose();
    navigate('home');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-center items-end sm:items-center animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-md h-[92vh] sm:h-[84vh] sm:rounded-3xl rounded-t-[32px] overflow-hidden flex flex-col shadow-2xl animate-in slide-in-from-bottom duration-300">
        {/* Header with Balance Card */}
        <div className="bg-linear-to-br from-red-600 to-red-700 text-white p-5 pt-4 shrink-0 relative overflow-hidden">
          <div className="absolute -right-8 -bottom-8 w-32 h-32 rounded-full bg-white/10 blur-xl pointer-events-none" />

          {/* Close button */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white">
                <Gift className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-black font-heading tracking-wide">
                {language === 'uz' ? 'Maxsus Bonuslar Tizimi' : 'Система специальных бонусов'}
              </h2>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-95 text-white flex items-center justify-center transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Balance card display */}
          <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 border border-white/20">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-medium text-red-100 uppercase tracking-wider block">
                  {language === 'uz' ? 'Mavjud bonuslar balansi' : 'Доступный баланс бонусов'}
                </span>
                <div className="text-2xl font-black font-heading mt-0.5 tracking-tight">
                  {bonusData.totalActiveValue.toLocaleString()}{' '}
                  <span className="text-sm font-bold text-red-100">SO‘M</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] bg-white text-red-700 font-black px-2.5 py-1 rounded-full shadow-xs">
                  {bonusData.active.length} {language === 'uz' ? 'ta faol vaucher' : 'активных ваучеров'}
                </span>
              </div>
            </div>

            {bonusData.expiringSoon.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-white/15 flex items-center gap-1.5 text-[11px] text-amber-200">
                <Clock className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                <span>
                  {language === 'uz'
                    ? `${bonusData.expiringSoon.length} ta bonusning muddati 3 kun ichida tugaydi!`
                    : `Срок действия ${bonusData.expiringSoon.length} бонусов истекает через 3 дня!`}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Tabs Bar */}
        <div className="flex border-b border-stone-200 bg-stone-50 px-3 pt-2 shrink-0">
          <button
            onClick={() => setActiveTab('ACTIVE')}
            className={`flex-1 py-2.5 text-xs font-bold text-center border-b-2 transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'ACTIVE'
                ? 'border-red-600 text-red-600 bg-white rounded-t-xl shadow-2xs'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{language === 'uz' ? 'Mavjud bonuslar' : 'Доступные'}</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-red-100 text-red-700 font-black">
              {bonusData.active.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`flex-1 py-2.5 text-xs font-bold text-center border-b-2 transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'HISTORY'
                ? 'border-red-600 text-red-600 bg-white rounded-t-xl shadow-2xs'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{language === 'uz' ? 'Tarix' : 'История'}</span>
          </button>

          <button
            onClick={() => setActiveTab('RULES')}
            className={`flex-1 py-2.5 text-xs font-bold text-center border-b-2 transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'RULES'
                ? 'border-red-600 text-red-600 bg-white rounded-t-xl shadow-2xs'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{language === 'uz' ? 'Qoidalar' : 'Правила'}</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* TAB 1: ACTIVE BONUSES */}
          {activeTab === 'ACTIVE' && (
            <>
              {bonusData.active.length === 0 ? (
                <div className="h-full py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <div className="w-16 h-16 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center">
                    <Gift className="w-8 h-8 opacity-60" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-stone-800">
                      {language === 'uz' ? 'Hozircha faol bonuslar yo‘q' : 'Нет активных бонусов'}
                    </h3>
                    <p className="text-[11px] text-stone-500 max-w-xs mt-1">
                      {language === 'uz'
                        ? 'Yangi aksiyalar va tug‘ilgan kuningizda maxsus sovg‘alar bu yerga yuklanadi.'
                        : 'Новые акции и подарки ко дню рождения появятся здесь.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {bonusData.active.map((b) => (
                    <BonusCard key={b.id} bonus={b} language={language} />
                  ))}
                </div>
              )}

              {/* Expired / Used list collapsibles */}
              {(bonusData.used.length > 0 || bonusData.expired.length > 0) && (
                <div className="pt-4 border-t border-stone-200 space-y-2">
                  <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
                    {language === 'uz' ? 'Oldingi bonuslar' : 'Прошедшие бонусы'}
                  </span>
                  {bonusData.used.map((b) => (
                    <BonusCard key={b.id} bonus={b} language={language} />
                  ))}
                  {bonusData.expired.map((b) => (
                    <BonusCard key={b.id} bonus={b} language={language} />
                  ))}
                </div>
              )}
            </>
          )}

          {/* TAB 2: TRANSACTION LEDGER */}
          {activeTab === 'HISTORY' && (
            <div className="space-y-3">
              {/* Horizontal Filter Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
                {(
                  [
                    { id: 'ALL', labelUz: 'Barchasi', labelRu: 'Все' },
                    { id: 'IN', labelUz: 'Kirim (+)', labelRu: 'Начисления' },
                    { id: 'OUT', labelUz: 'Chiqim (-)', labelRu: 'Списания' },
                    { id: 'OFFLINE', labelUz: 'Offline xarid', labelRu: 'Офлайн касса' },
                    { id: 'ONLINE', labelUz: 'Online buyurtma', labelRu: 'Онлайн' },
                    { id: 'VOUCHER', labelUz: 'Voucher', labelRu: 'Ваучеры' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id)}
                    className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all text-xs cursor-pointer ${
                      historyFilter === f.id
                        ? 'bg-stone-900 text-white shadow-xs scale-[1.02]'
                        : 'bg-stone-100 hover:bg-stone-200 text-stone-600'
                    }`}
                  >
                    {language === 'uz' ? f.labelUz : f.labelRu}
                  </button>
                ))}
              </div>

              {/* Transactions List */}
              {filteredHistory.length === 0 ? (
                <div className="py-12 text-center text-stone-400 text-xs">
                  {language === 'uz'
                    ? 'Ushbu toifa bo‘yicha bonus tarixi mavjud emas'
                    : 'История операций по данной категории пуста'}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredHistory.map((item) => {
                    const isCredit = item.isCredit;
                    const isOffline = item.category === 'OFFLINE';
                    const isOnline = item.category === 'ONLINE';
                    const isVoucher = item.category === 'VOUCHER';

                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-2xl border border-stone-200/80 bg-white flex items-center justify-between gap-3 shadow-2xs hover:border-stone-300 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs ${
                              isCredit
                                ? 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                                : 'bg-red-50 text-red-600 border border-red-100'
                            }`}
                          >
                            {isOffline ? (
                              <Store className="w-4 h-4" />
                            ) : isOnline ? (
                              <ShoppingBag className="w-4 h-4" />
                            ) : isVoucher ? (
                              <Gift className="w-4 h-4" />
                            ) : isCredit ? (
                              <ArrowDownLeft className="w-4 h-4" />
                            ) : (
                              <ArrowUpRight className="w-4 h-4" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-bold text-stone-900 leading-snug flex items-center gap-1.5">
                              <span>{language === 'uz' ? item.titleUz : item.titleRu}</span>
                              {isOffline && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                  {language === 'uz' ? 'Do‘kon' : 'Касса'}
                                </span>
                              )}
                              {isOnline && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                  Online
                                </span>
                              )}
                              {isVoucher && (
                                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 border border-purple-200">
                                  Voucher
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-[10px] text-stone-400">
                                {new Intl.DateTimeFormat(
                                  language === 'uz' ? 'uz-UZ' : 'ru-RU',
                                  {
                                    timeZone: TASHKENT_TIMEZONE,
                                    year: 'numeric',
                                    month: '2-digit',
                                    day: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  }
                                ).format(new Date(item.createdAt))}
                              </span>
                              {item.balanceAfter !== undefined && (
                                <span className="text-[10px] text-stone-500 font-medium">
                                  • {language === 'uz' ? 'Qoldiq:' : 'Остаток:'}{' '}
                                  {item.balanceAfter.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`text-xs font-black shrink-0 font-heading ${
                            isCredit ? 'text-emerald-600' : 'text-red-600'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {item.amount.toLocaleString()}{' '}
                          <span className="text-[10px] font-sans font-bold">ball</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BONUS RULES */}
          {activeTab === 'RULES' && (
            <div className="space-y-3 text-stone-700">
              <div className="p-3.5 rounded-2xl bg-red-50/60 border border-red-200">
                <div className="flex items-center gap-2 mb-1 text-red-700 font-bold text-xs">
                  <Gift className="w-4 h-4" />
                  <span>{language === 'uz' ? '1. Xush kelibsiz bonusi' : '1. Приветственный бонус'}</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  {language === 'uz'
                    ? 'SAHAR.UZ ilovasidan ro‘yxatdan o‘tgan har bir yangi foydalanuvchiga 10 000 so‘mlik xush kelibsiz bonusi taqdim etiladi. Minimal xarid: 80 000 so‘m.'
                    : 'Каждому новому клиенту начисляется 10 000 сум при первой регистрации. Минимальный заказ: 80 000 сум.'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-purple-50/60 border border-purple-200">
                <div className="flex items-center gap-2 mb-1 text-purple-700 font-bold text-xs">
                  <Cake className="w-4 h-4" />
                  <span>{language === 'uz' ? '2. Tug‘ilgan kun sovg‘asi' : '2. Подарок ко Дню Рождения'}</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  {language === 'uz'
                    ? 'Profilingizda tug‘ilgan kuningizni ko‘rsating va har yili bayramingiz munosabati bilan 20 000 so‘m bonus oling! 7 kun ichida foydalaning.'
                    : 'Укажите дату рождения в профиле и получайте праздничный бонус 20 000 сум каждый год! Срок действия 7 дней.'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200">
                <div className="flex items-center gap-2 mb-1 text-amber-800 font-bold text-xs">
                  <TrendingUp className="w-4 h-4" />
                  <span>{language === 'uz' ? '3. Sadoqat yutuqlari' : '3. Рубежи лояльности'}</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  {language === 'uz'
                    ? 'Xaridlaringiz summasi 500 000 so‘mga yetganda sizga qo‘shimcha 25 000 so‘mlik doimiy mijoz vaucheri beriladi.'
                    : 'При достижении общей суммы покупок 500 000 сум вам начисляется ваучер на 25 000 сум.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-stone-100 text-[11px] text-stone-500 space-y-1">
                <div className="font-bold text-stone-700">
                  {language === 'uz' ? 'Muhim eslatmalar:' : 'Важные условия:'}
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>{language === 'uz' ? 'Har bir buyurtmada faqat bitta bonus ishlatish mumkin.' : 'В одном заказе можно применить только один бонус.'}</li>
                  <li>{language === 'uz' ? 'Bonuslar muddati tugagandan so‘ng avtomatik bekor qilinadi.' : 'Бонусы аннулируются по истечении срока действия.'}</li>
                  <li>{language === 'uz' ? 'Buyurtma bekor qilingan taqdirda ishlatilgan bonus hisobingizga to‘liq qaytariladi.' : 'При отмене заказа бонус автоматически возвращается.'}</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Footer Action */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between shrink-0">
          <button
            onClick={handleGoToCatalog}
            className="w-full py-3 bg-red-600 hover:bg-red-700 active:scale-98 text-white font-black text-xs rounded-2xl flex items-center justify-center gap-2 shadow-md shadow-red-600/20 transition-all"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{language === 'uz' ? 'Bonuslarni xaridda ishlatish' : 'Использовать бонусы в покупках'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
