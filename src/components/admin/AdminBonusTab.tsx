import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Bonus,
  BonusCampaign,
  BonusType,
  BonusAudience,
  BonusAnalytics,
  Customer,
} from '../../types';
import { bonusService } from '../../services/bonusService';
import { db } from '../../services/database';
import {
  Gift,
  Sparkles,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  TrendingUp,
  Users,
  Send,
  Trash2,
  X,
  ChevronRight,
  DollarSign,
  Award,
  Store,
} from 'lucide-react';
import { AdminCashbackPosView } from './AdminCashbackPosView';

export const AdminBonusTab: React.FC = () => {
  const { language } = useApp();
  const [stats, setStats] = useState<BonusAnalytics>(bonusService.getAdminBonusAnalytics());
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [campaigns, setCampaigns] = useState<BonusCampaign[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [activeSubTab, setActiveSubTab] = useState<'POS_CASHBACK' | 'CAMPAIGNS' | 'BONUSES' | 'ISSUE_MANUAL'>('POS_CASHBACK');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & forms state
  const [showNewCampaignModal, setShowNewCampaignModal] = useState(false);

  // New Campaign Form
  const [campNameUz, setCampNameUz] = useState('');
  const [campNameRu, setCampNameRu] = useState('');
  const [campType, setCampType] = useState<BonusType>('SPECIAL_DAY_BONUS');
  const [campAmount, setCampAmount] = useState('15000');
  const [campMinOrder, setCampMinOrder] = useState('100000');
  const [campAudience, setCampAudience] = useState<BonusAudience>('ALL_ACTIVE');
  const [campDays, setCampDays] = useState('14');

  // Manual Bonus Form
  const [manualCustId, setManualCustId] = useState('');
  const [manualAmount, setManualAmount] = useState('10000');
  const [manualMinOrder, setManualMinOrder] = useState('80000');
  const [manualTitleUz, setManualTitleUz] = useState('🎁 Maxsus minnatdorchilik bonusi');
  const [manualTitleRu, setManualTitleRu] = useState('🎁 Персональный бонус благодарности');
  const [manualReason, setManualReason] = useState('Faol va sadoqatli xaridlar uchun maxsus rag‘batlantirish');
  const [manualDays, setManualDays] = useState('14');
  const [manualSuccessMsg, setManualSuccessMsg] = useState<string | null>(null);

  const loadData = () => {
    setStats(bonusService.getAdminBonusAnalytics());
    setBonuses(db.getBonuses());
    setCampaigns(db.getBonusCampaigns());
    setCustomers(db.getCustomers());
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      loadData();
    });
    return () => unsub();
  }, []);

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!campNameUz || !campAmount) return;

    bonusService.createAndLaunchCampaign({
      nameUz: campNameUz,
      nameRu: campNameRu || campNameUz,
      type: campType,
      amount: Number(campAmount),
      minOrderAmount: Number(campMinOrder),
      audience: campAudience,
      expiresInDays: Number(campDays) || 14,
    });

    setShowNewCampaignModal(false);
    setCampNameUz('');
    setCampNameRu('');
    loadData();
  };

  const handleIssueManualBonus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCustId || !manualAmount) return;

    const targetCustomer = customers.find((c) => c.id === manualCustId);

    bonusService.issueManualBonus({
      customerId: manualCustId,
      amount: Number(manualAmount),
      minOrderAmount: Number(manualMinOrder) || 0,
      titleUz: manualTitleUz,
      titleRu: manualTitleRu || manualTitleUz,
      reason: manualReason,
      expiresInDays: Number(manualDays) || 14,
      adminName: 'Super Admin',
    });

    setManualSuccessMsg(
      `${targetCustomer?.name || 'Mijoz'}ga ${Number(manualAmount).toLocaleString()} so‘m bonus muvaffaqiyatli yuklandi!`
    );
    setTimeout(() => setManualSuccessMsg(null), 3500);
    loadData();
  };

  const handleCancelBonus = (bonusId: string) => {
    if (confirm('Ushbu bonusni bekor qilishga ishonchingiz komilmi?')) {
      const b = db.getBonusById(bonusId);
      if (b) {
        db.insertOrUpdateBonus({ ...b, status: 'CANCELLED' });
        loadData();
      }
    }
  };

  const filteredBonuses = bonuses.filter((b) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const cust = customers.find((c) => c.id === b.customerId);
    return (
      b.titleUz.toLowerCase().includes(q) ||
      b.titleRu?.toLowerCase().includes(q) ||
      b.id.toLowerCase().includes(q) ||
      cust?.name.toLowerCase().includes(q) ||
      cust?.phone.includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-3xl border border-stone-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-2xl bg-red-100 text-red-600">
              <Gift className="w-5 h-5" />
            </span>
            <h2 className="text-lg font-black font-heading text-stone-900">
              {language === 'uz' ? 'Maxsus Bonuslar Boshqaruvi' : 'Управление специальными бонусами'}
            </h2>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            {language === 'uz'
              ? 'Xush kelibsiz, tug‘ilgan kun va maqsadli bonus kampaniyalarini avtomatlashtirilgan boshqarish'
              : 'Автоматизированное управление приветственными, праздничными и целевыми бонусами'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewCampaignModal(true)}
            className="px-4 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold text-xs rounded-2xl flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{language === 'uz' ? 'Yangi Kampaniya' : 'Новая Кампания'}</span>
          </button>
        </div>
      </div>

      {/* Analytics KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1 font-medium">
            <span>{language === 'uz' ? 'Jami berilgan' : 'Всего начислено'}</span>
            <Gift className="w-4 h-4 text-red-500" />
          </div>
          <div className="text-lg font-black text-stone-900">
            {stats.totalIssuedAmount.toLocaleString()} <span className="text-xs font-bold text-stone-500">so‘m</span>
          </div>
          <span className="text-[10px] text-stone-400 font-semibold mt-0.5 block">
            {stats.totalIssuedCount} {language === 'uz' ? 'ta bonus vaucher' : 'ваучеров'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1 font-medium">
            <span>{language === 'uz' ? 'Ishlatilgan' : 'Использовано'}</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-lg font-black text-emerald-600">
            {stats.totalRedeemedAmount.toLocaleString()} <span className="text-xs font-bold text-stone-500">so‘m</span>
          </div>
          <span className="text-[10px] text-stone-400 font-semibold mt-0.5 block">
            {stats.totalRedeemedCount} {language === 'uz' ? 'ta buyurtmada' : 'в заказах'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1 font-medium">
            <span>{language === 'uz' ? 'Konversiya darajasi' : 'Конверсия'}</span>
            <TrendingUp className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-lg font-black text-blue-600">
            {stats.redemptionRatePercent}%
          </div>
          <span className="text-[10px] text-stone-400 font-semibold mt-0.5 block">
            {language === 'uz' ? 'Muvaffaqiyatli foydalanildi' : 'Успешно применены'}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-2xs">
          <div className="flex items-center justify-between text-stone-500 text-xs mb-1 font-medium">
            <span>{language === 'uz' ? 'Muddati o‘tgan' : 'Истекшие'}</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-black text-stone-700">
            {stats.totalExpiredCount}
          </div>
          <span className="text-[10px] text-stone-400 font-semibold mt-0.5 block">
            {language === 'uz' ? 'Muddati tugagan vaucherlar' : 'Неиспользованные ваучеры'}
          </span>
        </div>
      </div>

      {/* Sub-tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-2">
        <button
          onClick={() => setActiveSubTab('POS_CASHBACK')}
          className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
            activeSubTab === 'POS_CASHBACK'
              ? 'bg-red-600 text-white shadow-xs'
              : 'bg-white text-stone-700 hover:bg-stone-100 border border-stone-200'
          }`}
        >
          <Store className="w-3.5 h-3.5" />
          <span>🏪 Kassa & Keshbek (POS)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('CAMPAIGNS')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === 'CAMPAIGNS'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
          }`}
        >
          {language === 'uz' ? `Bonus Kampaniyalari (${campaigns.length})` : `Кампании (${campaigns.length})`}
        </button>

        <button
          onClick={() => setActiveSubTab('BONUSES')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === 'BONUSES'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
          }`}
        >
          {language === 'uz' ? `Barcha Bonuslar (${bonuses.length})` : `Все бонусы (${bonuses.length})`}
        </button>

        <button
          onClick={() => setActiveSubTab('ISSUE_MANUAL')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
            activeSubTab === 'ISSUE_MANUAL'
              ? 'bg-stone-900 text-white shadow-xs'
              : 'bg-white text-stone-600 hover:bg-stone-100 border border-stone-200'
          }`}
        >
          {language === 'uz' ? '🎁 Shaxsiy bonus berish' : '🎁 Начислить вручную'}
        </button>
      </div>

      {/* SUBTAB 0: POS CASHBACK TERMINAL */}
      {activeSubTab === 'POS_CASHBACK' && (
        <AdminCashbackPosView />
      )}

      {/* SUBTAB 1: CAMPAIGNS */}
      {activeSubTab === 'CAMPAIGNS' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {campaigns.map((camp) => (
            <div
              key={camp.id}
              className="bg-white rounded-3xl p-5 border border-stone-200/90 shadow-2xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                    {camp.type}
                  </span>
                  <h3 className="text-sm font-bold text-stone-900 mt-1.5">
                    {language === 'uz' ? camp.nameUz : camp.nameRu}
                  </h3>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    camp.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-100 text-stone-500'
                  }`}
                >
                  {camp.isActive ? 'FAOL' : 'YOPILGAN'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 p-3 bg-stone-50 rounded-2xl text-center">
                <div>
                  <span className="text-[10px] text-stone-400 block font-medium">Miqdori</span>
                  <span className="text-xs font-black text-red-600">{camp.amount.toLocaleString()} UZS</span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block font-medium">Tarqatildi</span>
                  <span className="text-xs font-black text-stone-800">{camp.totalIssued} ta</span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block font-medium">Ishlatildi</span>
                  <span className="text-xs font-black text-emerald-600">{camp.totalRedeemed} ta</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-stone-500 pt-1">
                <span>Auditoriya: <strong className="text-stone-700">{camp.audience}</strong></span>
                <span>Muddati: {new Date(camp.expiresAt).toLocaleDateString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUBTAB 2: ALL BONUSES */}
      {activeSubTab === 'BONUSES' && (
        <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-2xs">
          {/* Search bar */}
          <div className="p-4 border-b border-stone-100 flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={language === 'uz' ? 'Bonus yoki mijoz bo‘yicha qidirish...' : 'Поиск бонуса или клиента...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-red-500/20"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 font-bold">
                <tr>
                  <th className="p-3.5 pl-5">Mijoz</th>
                  <th className="p-3.5">Bonus nomi</th>
                  <th className="p-3.5">Miqdor</th>
                  <th className="p-3.5">Min. Order</th>
                  <th className="p-3.5">Holati</th>
                  <th className="p-3.5">Amal qilish muddati</th>
                  <th className="p-3.5 pr-5 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-stone-700 font-medium">
                {filteredBonuses.map((b) => {
                  const cust = customers.find((c) => c.id === b.customerId);
                  return (
                    <tr key={b.id} className="hover:bg-stone-50/60">
                      <td className="p-3.5 pl-5">
                        <div className="font-bold text-stone-900">{cust?.name || b.customerId}</div>
                        <div className="text-[10px] text-stone-400">{cust?.phone || ''}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold">{b.titleUz}</div>
                        <div className="text-[10px] text-stone-400">{b.type}</div>
                      </td>
                      <td className="p-3.5 font-bold text-red-600">
                        {b.amount.toLocaleString()} UZS
                      </td>
                      <td className="p-3.5 text-stone-500">
                        {b.minOrderAmount > 0 ? `${b.minOrderAmount.toLocaleString()} UZS` : '—'}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            b.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-700'
                              : b.status === 'USED'
                              ? 'bg-stone-100 text-stone-600'
                              : 'bg-red-100 text-red-600'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="p-3.5 text-stone-500">
                        {new Date(b.expiresAt).toLocaleDateString()}
                      </td>
                      <td className="p-3.5 pr-5 text-right">
                        {b.status === 'ACTIVE' && (
                          <button
                            onClick={() => handleCancelBonus(b.id)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            title="Bonusni bekor qilish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: ISSUE MANUAL BONUS */}
      {activeSubTab === 'ISSUE_MANUAL' && (
        <div className="bg-white rounded-3xl p-6 border border-stone-200 max-w-xl shadow-2xs">
          <h3 className="text-sm font-bold text-stone-900 mb-1 flex items-center gap-2">
            <Gift className="w-4 h-4 text-red-600" />
            <span>Mijozga shaxsiy bonus vaucher taqdim etish</span>
          </h3>
          <p className="text-xs text-stone-500 mb-5">
            Belgilangan mijozga individual bonus yuklang. U darhol mijoz profilida va bildirishnomalarida aks etadi.
          </p>

          {manualSuccessMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{manualSuccessMsg}</span>
            </div>
          )}

          <form onSubmit={handleIssueManualBonus} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Mijozni tanlang *</label>
              <select
                required
                value={manualCustId}
                onChange={(e) => setManualCustId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-red-500"
              >
                <option value="">-- Mijozni tanlang --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Bonus summasi (UZS) *</label>
                <input
                  type="number"
                  required
                  min={1000}
                  step={1000}
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Minimal buyurtma (UZS)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={manualMinOrder}
                  onChange={(e) => setManualMinOrder(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Bonus sarlavhasi</label>
              <input
                type="text"
                required
                value={manualTitleUz}
                onChange={(e) => setManualTitleUz(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Sabab / Tavsif</label>
              <textarea
                rows={2}
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">Amal qilish muddati (kun)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={manualDays}
                onChange={(e) => setManualDays(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-red-600 hover:bg-red-700 active:scale-98 text-white font-bold text-xs rounded-2xl shadow-md transition-all"
            >
              Bonusni Mijozga Taqdim Etish
            </button>
          </form>
        </div>
      )}

      {/* CREATE CAMPAIGN MODAL */}
      {showNewCampaignModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl p-6 space-y-4 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-sm font-bold text-stone-900">Yangi Bonus Kampaniyasi yaratish</h3>
              <button onClick={() => setShowNewCampaignModal(false)} className="p-1 text-stone-400 hover:text-stone-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCampaign} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Kampaniya nomi (O‘zbekcha) *</label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: Bahoriy 15 000 so‘m sovg‘a"
                  value={campNameUz}
                  onChange={(e) => setCampNameUz(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">Nomi (Ruscha)</label>
                <input
                  type="text"
                  placeholder="Например: Весенний подарок 15 000 сум"
                  value={campNameRu}
                  onChange={(e) => setCampNameRu(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Bonus summasi (UZS) *</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={1000}
                    value={campAmount}
                    onChange={(e) => setCampAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Min. buyurtma (UZS)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={campMinOrder}
                    onChange={(e) => setCampMinOrder(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Maqsadli Auditoriya</label>
                  <select
                    value={campAudience}
                    onChange={(e) => setCampAudience(e.target.value as BonusAudience)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                  >
                    <option value="ALL_ACTIVE">Barcha faol mijozlar</option>
                    <option value="NEW_CUSTOMERS">Yangi mijozlar (0 buyurtma)</option>
                    <option value="REPEAT_CUSTOMERS">Doimiy mijozlar (2+ buyurtma)</option>
                    <option value="VIP_CUSTOMERS">VIP mijozlar (400 000+ so‘m)</option>
                    <option value="INACTIVE_CUSTOMERS">Noaktiv mijozlar (14+ kun)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Muddati (kun)</label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={campDays}
                    onChange={(e) => setCampDays(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewCampaignModal(false)}
                  className="px-4 py-2 text-xs font-bold text-stone-600 hover:bg-stone-100 rounded-xl"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-md"
                >
                  Kampaniyani Boshlash & Tarqatish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
