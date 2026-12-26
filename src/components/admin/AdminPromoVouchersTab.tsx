import React, { useState, useEffect } from 'react';
import {
  Tag,
  Ticket,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Percent,
  DollarSign,
  Calendar,
  Gift,
  Coins,
  RefreshCw,
  Clock,
  Sparkles,
  Users,
} from 'lucide-react';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { PromoCode, Bonus, Customer } from '../../types';
import { useApp } from '../../context/AppContext';
import { SwipeToDelete } from '../common/SwipeToDelete';

export const AdminPromoVouchersTab: React.FC<{ initialTab?: string }> = ({ initialTab = 'promos' }) => {
  const { showToast } = useApp();
  const activeAdmin = authService.getAdminSession()?.user;
  const activeAdminId = activeAdmin?.id || 'adm-super';
  const activeAdminName = activeAdmin?.name || activeAdmin?.username || 'Super Admin';
  const activeAdminRole = activeAdmin?.role || 'super_admin';
  const activeAdminTgId = activeAdmin?.telegram_id || '';
  const [activeSubTab, setActiveSubTab] = useState<'promocodes' | 'vouchers'>(
    initialTab === 'vouchers' ? 'vouchers' : 'promocodes'
  );
  const [promos, setPromos] = useState<PromoCode[]>(() => db.getPromoCodes());
  const [bonuses, setBonuses] = useState<Bonus[]>(() => db.getBonuses());
  const [customers, setCustomers] = useState<Customer[]>(() => db.getCustomers());

  // Promocode Modal state
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [promoForm, setPromoForm] = useState({
    code: '',
    titleUz: '',
    discountType: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED_AMOUNT',
    discountValue: 10,
    minOrderAmount: 50000,
    maxDiscountAmount: 30000,
    usageLimit: 100,
    daysValid: 14,
  });

  // Voucher Generator Modal state
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [voucherForm, setVoucherForm] = useState({
    customerId: 'ALL',
    amount: 25000,
    minOrderAmount: 80000,
    reason: 'Super Admin maxsus sovg‘asi',
    daysValid: 30,
  });

  const reloadData = () => {
    setPromos(db.getPromoCodes());
    setBonuses(db.getBonuses());
    setCustomers(db.getCustomers());
  };

  useEffect(() => {
    const unsub = db.subscribe(reloadData);
    return () => unsub();
  }, []);

  // Handle Save Promocode
  const handleSavePromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoForm.code.trim()) return;

    const expiresAt = new Date(Date.now() + promoForm.daysValid * 24 * 3600 * 1000).toISOString();
    const cleanCode = promoForm.code.trim().toUpperCase();

    db.insertOrUpdatePromoCode({
      code: cleanCode,
      titleUz: promoForm.titleUz || `${cleanCode} aksiyasi`,
      titleRu: promoForm.titleUz || `${cleanCode} промокод`,
      title_uz: promoForm.titleUz || `${cleanCode} aksiyasi`,
      title_ru: promoForm.titleUz || `${cleanCode} промокод`,
      discountType: promoForm.discountType,
      discount_type: promoForm.discountType,
      discountValue: Number(promoForm.discountValue),
      discount_value: Number(promoForm.discountValue),
      minOrderAmount: Number(promoForm.minOrderAmount),
      min_order_amount: Number(promoForm.minOrderAmount),
      maxDiscountAmount: Number(promoForm.maxDiscountAmount),
      usageLimit: Number(promoForm.usageLimit),
      usage_limit: Number(promoForm.usageLimit),
      usedCount: 0,
      used_count: 0,
      perCustomerLimit: 1,
      expiresAt: expiresAt,
      expires_at: expiresAt,
      isActive: true,
      is_active: true,
    });

    db.insertAuditLog({
      admin_id: activeAdminId,
      admin_name: activeAdminName,
      admin_role: activeAdminRole,
      ...(activeAdminTgId ? { telegram_id: activeAdminTgId } : {}),
      action: 'promocode_create',
      details: `Yangi promokod yaratildi: ${cleanCode} (${promoForm.discountValue}${promoForm.discountType === 'PERCENTAGE' ? '%' : ' so‘m'})`,
    });

    showToast(`Promokod ${cleanCode} muvaffaqiyatli saqlandi!`, 'success');
    setShowPromoModal(false);
    reloadData();
  };

  // Toggle Promocode active
  const handleTogglePromo = (promo: PromoCode) => {
    const nextActive = !(promo.isActive ?? promo.is_active ?? true);
    db.insertOrUpdatePromoCode({
      ...promo,
      isActive: nextActive,
      is_active: nextActive,
    });
    db.insertAuditLog({
      admin_id: activeAdminId,
      admin_name: activeAdminName,
      admin_role: activeAdminRole,
      ...(activeAdminTgId ? { telegram_id: activeAdminTgId } : {}),
      action: 'promocode_status_toggle',
      details: `Promokod ${promo.code} holati ${nextActive ? 'Faol' : 'Nofaol'} qilindi`,
    });
    showToast(`Promokod holati o‘zgartirildi`, 'info');
    reloadData();
  };

  const isSuperAdmin = authService.isSuperAdmin();

  const deletePromoViaApi = async (id: string, code: string) => {
    const res = await fetch(`/api/admin/promo-codes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      throw new Error(data.error || 'Promokodni o‘chirib bo‘lmadi');
    }
    db.deletePromoCode(id);
    db.insertAuditLog({
      admin_id: activeAdminId,
      admin_name: activeAdminName,
      admin_role: activeAdminRole,
      ...(activeAdminTgId ? { telegram_id: activeAdminTgId } : {}),
      action: 'promocode_delete',
      details: `Promokod o‘chirildi: ${code}`,
    });
    reloadData();
  };

  // Delete Promocode
  const handleDeletePromo = async (id: string, code: string) => {
    if (!confirm(`Haqiqatan ham "${code}" promokodini o‘chirmoqchimisiz?`)) return;
    try {
      await deletePromoViaApi(id, code);
      showToast(`Promokod o‘chirildi`, 'info');
    } catch (e: any) {
      showToast(e?.message || 'Promokodni o‘chirib bo‘lmadi', 'warning');
    }
  };

  // Issue Voucher
  const handleIssueVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    const expiresAt = new Date(Date.now() + voucherForm.daysValid * 24 * 3600 * 1000).toISOString();
    const numAmount = Number(voucherForm.amount);

    if (voucherForm.customerId === 'ALL') {
      // Issue to all registered customers
      customers.forEach((c) => {
        db.insertOrUpdateBonus({
          customerId: c.id,
          type: 'VOUCHER',
          titleUz: `🎟 ${numAmount.toLocaleString()} so‘mlik Vaucher`,
          titleRu: `🎟 Ваучер на ${numAmount.toLocaleString()} сум`,
          descriptionUz: voucherForm.reason,
          descriptionRu: voucherForm.reason,
          discountType: 'FIXED_AMOUNT',
          amount: numAmount,
          minOrderAmount: Number(voucherForm.minOrderAmount),
          status: 'ACTIVE',
          usageLimit: 1,
          usedCount: 0,
          expiresAt,
          reason: voucherForm.reason,
          issuedByAdminId: activeAdminId,
          issuedByAdminName: activeAdminName,
        });
      });
      showToast(`Barcha ${customers.length} nafar mijozga vaucher berildi!`, 'success');
    } else {
      const cust = customers.find((c) => c.id === voucherForm.customerId);
      if (!cust) return;
      db.insertOrUpdateBonus({
        customerId: cust.id,
        type: 'VOUCHER',
        titleUz: `🎟 ${numAmount.toLocaleString()} so‘mlik Maxsus Vaucher`,
        titleRu: `🎟 Специальный ваучер на ${numAmount.toLocaleString()} сум`,
        descriptionUz: voucherForm.reason,
        descriptionRu: voucherForm.reason,
        discountType: 'FIXED_AMOUNT',
        amount: numAmount,
        minOrderAmount: Number(voucherForm.minOrderAmount),
        status: 'ACTIVE',
        usageLimit: 1,
        usedCount: 0,
        expiresAt,
        reason: voucherForm.reason,
        issuedByAdminId: activeAdminId,
        issuedByAdminName: activeAdminName,
      });
      showToast(`${cust.name} ga ${numAmount.toLocaleString()} so‘mlik vaucher berildi!`, 'success');
    }

    setShowVoucherModal(false);
    reloadData();
  };

  const vouchersList = bonuses.filter((b) => b.type === 'VOUCHER' || b.type === 'MANUAL_GRANT');

  return (
    <div className="space-y-4 animate-fade-in text-slate-100">
      {/* Sub tabs */}
      <div className="flex items-center justify-between gap-2 flex-wrap bg-slate-900 border border-slate-800 p-2 rounded-2xl">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setActiveSubTab('promocodes')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeSubTab === 'promocodes'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Ticket className="w-4 h-4" />
            <span>Promokodlar ({promos.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('vouchers')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeSubTab === 'vouchers'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Coins className="w-4 h-4" />
            <span>Vaucherlar ({vouchersList.length})</span>
          </button>
        </div>

        <div>
          {activeSubTab === 'promocodes' ? (
            <button
              onClick={() => setShowPromoModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi Promokod</span>
            </button>
          ) : (
            <button
              onClick={() => setShowVoucherModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Vaucher Yaratish</span>
            </button>
          )}
        </div>
      </div>

      {/* PROMOCODES VIEW */}
      {activeSubTab === 'promocodes' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Faol va Ro‘yxatdagi Promokodlar
            </h4>
            <span className="text-xs text-slate-500">Jami: {promos.length} ta</span>
          </div>

          {promos.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs">
              Hozircha promokodlar yo‘q. Yangi promokod qo‘shish tugmasini bosing.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {promos.map((promo) => (
                <SwipeToDelete
                  key={promo.id}
                  itemId={promo.id}
                  scope="admin-promocodes"
                  disabled={!isSuperAdmin}
                  confirmRequired
                  confirmTitle="Promokodni o‘chirish"
                  confirmMessage={`"${promo.code}" promokodini o‘chirmoqchimisiz?`}
                  confirmLabel="O‘chirish"
                  deleteLabel="O‘chirish"
                  successMessage={`"${promo.code}" promokodi o‘chirildi`}
                  roundedClassName="rounded-xl"
                  onDelete={() => deletePromoViaApi(promo.id, promo.code)}
                >
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between gap-3 relative overflow-hidden h-full">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-sm text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-lg">
                          {promo.code}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            (promo.isActive ?? promo.is_active)
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-rose-500/20 text-rose-400'
                          }`}
                        >
                          {(promo.isActive ?? promo.is_active) ? 'Faol' : 'Nofaol'}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-sm font-black text-white">
                          {(promo.discountType ?? promo.discount_type) === 'PERCENTAGE'
                            ? `${promo.discountValue ?? promo.discount_value}%`
                            : `${Number(promo.discountValue ?? promo.discount_value).toLocaleString()} so‘m`}
                        </span>
                        <div className="text-[10px] text-slate-500">chegirma</div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-300 mt-2 font-medium">{promo.titleUz || promo.title_uz}</p>

                    <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                      <div>
                        Min buyurtma:{' '}
                        <strong className="text-slate-200 font-mono">
                          {Number(promo.minOrderAmount ?? promo.min_order_amount ?? 0).toLocaleString()} so‘m
                        </strong>
                      </div>
                      <div>
                        Foydalanildi:{' '}
                        <strong className="text-slate-200 font-mono">
                          {promo.usedCount ?? promo.used_count ?? 0} / {promo.usageLimit ?? promo.usage_limit ?? '∞'}
                        </strong>
                      </div>
                      <div className="col-span-2 text-[10px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>
                          Muddati:{' '}
                          {new Date(promo.expiresAt || promo.expires_at || Date.now()).toLocaleDateString('uz-UZ')} gacha
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/60">
                    <button
                      onClick={() => handleTogglePromo(promo)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        (promo.isActive ?? promo.is_active)
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'bg-emerald-600 text-white hover:bg-emerald-500'
                      }`}
                    >
                      {(promo.isActive ?? promo.is_active) ? 'To‘xtatish' : 'Faollashtirish'}
                    </button>
                    <button
                      onClick={() => handleDeletePromo(promo.id, promo.code)}
                      className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
                      title="O‘chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                </SwipeToDelete>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VOUCHERS VIEW */}
      {activeSubTab === 'vouchers' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Chiqarilgan Vaucherlar va Maxsus Sovg‘alar
            </h4>
            <span className="text-xs text-slate-500">Jami: {vouchersList.length} ta</span>
          </div>

          {vouchersList.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-xs">
              Hozircha vaucherlar chiqarilmagan. Yuqoridagi "Vaucher Yaratish" tugmasini bosing.
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {vouchersList.map((v) => (
                <div key={v.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 font-bold shrink-0">
                      <Coins className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-white text-sm">{v.titleUz}</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{v.descriptionUz || v.reason}</p>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Mijoz ID: <span className="font-mono text-slate-400">{v.customerId}</span> • Muddati:{' '}
                        {new Date(v.expiresAt).toLocaleDateString('uz-UZ')}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-sm font-bold text-emerald-400 font-mono">
                      +{Number(v.amount).toLocaleString()} so‘m
                    </span>
                    <div className="text-[10px] text-slate-400">
                      Min: {Number(v.minOrderAmount || 0).toLocaleString()} so‘m
                    </div>
                    <span
                      className={`inline-block mt-1 text-[9px] font-bold px-2 py-0.5 rounded-full ${
                        v.status === 'ACTIVE'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      {v.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CREATE PROMOCODE MODAL */}
      {showPromoModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <Ticket className="w-5 h-5 text-emerald-400" />
                Yangi Promokod Yaratish
              </h3>
              <button
                onClick={() => setShowPromoModal(false)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePromo} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Promokod kodi (katta harflar) *</label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: SAHAR2026, BAHOR15"
                  value={promoForm.code}
                  onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono uppercase focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Nomi / Tavsifi</label>
                <input
                  type="text"
                  placeholder="Yangi mijozlar uchun 10% chegirma"
                  value={promoForm.titleUz}
                  onChange={(e) => setPromoForm({ ...promoForm, titleUz: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Chegirma turi</label>
                  <select
                    value={promoForm.discountType}
                    onChange={(e) => setPromoForm({ ...promoForm, discountType: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none"
                  >
                    <option value="PERCENTAGE">Foiz (%)</option>
                    <option value="FIXED_AMOUNT">Aniq summa (so‘m)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Chegirma qiymati *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={promoForm.discountValue}
                    onChange={(e) => setPromoForm({ ...promoForm, discountValue: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Minimal buyurtma (so‘m)</label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={promoForm.minOrderAmount}
                    onChange={(e) => setPromoForm({ ...promoForm, minOrderAmount: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Amal qilish muddati (kun)</label>
                  <input
                    type="number"
                    min={1}
                    value={promoForm.daysValid}
                    onChange={(e) => setPromoForm({ ...promoForm, daysValid: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowPromoModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE VOUCHER MODAL */}
      {showVoucherModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-400" />
                Vaucher Chiqarish
              </h3>
              <button
                onClick={() => setShowVoucherModal(false)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleIssueVoucher} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Kimga beriladi?</label>
                <select
                  value={voucherForm.customerId}
                  onChange={(e) => setVoucherForm({ ...voucherForm, customerId: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none"
                >
                  <option value="ALL">🎁 Barcha mijozlarga ({customers.length} nafar)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone || c.telegram_user_id || c.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">Vaucher qiymati (so‘m) *</label>
                  <input
                    type="number"
                    required
                    min={5000}
                    step={5000}
                    value={voucherForm.amount}
                    onChange={(e) => setVoucherForm({ ...voucherForm, amount: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Min. buyurtma (so‘m)</label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={voucherForm.minOrderAmount}
                    onChange={(e) => setVoucherForm({ ...voucherForm, minOrderAmount: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Berilish sababi / Izoh</label>
                <input
                  type="text"
                  value={voucherForm.reason}
                  onChange={(e) => setVoucherForm({ ...voucherForm, reason: e.target.value })}
                  placeholder="Super Admin sovg‘asi / Yubiley aksiyasi"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Amal qilish muddati (kun)</label>
                <input
                  type="number"
                  min={1}
                  value={voucherForm.daysValid}
                  onChange={(e) => setVoucherForm({ ...voucherForm, daysValid: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none"
                />
              </div>

              <div className="pt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowVoucherModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 text-slate-300 font-semibold"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Chiqarish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
