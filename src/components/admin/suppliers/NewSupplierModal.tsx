import React, { useState, useEffect } from 'react';
import {
  X,
  Building2,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  User,
  FileText,
  DollarSign,
  AlertCircle,
  Save,
  CheckCircle2,
} from 'lucide-react';
import { Supplier } from '../../../types';
import { db } from '../../../services/database';

interface NewSupplierModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (supplier: Supplier) => void;
  initialSupplier?: Supplier | null;
  notify?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const NewSupplierModal: React.FC<NewSupplierModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  initialSupplier,
  notify,
}) => {
  const isEditing = Boolean(initialSupplier);

  const [name, setName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [inn, setInn] = useState('');
  const [phone, setPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [mfo, setMfo] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [category, setCategory] = useState('Oziq-ovqat');
  const [notes, setNotes] = useState('');
  const [initialDebt, setInitialDebt] = useState('0');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (initialSupplier) {
      setName(initialSupplier.name || '');
      setBrandName(initialSupplier.brand_name || '');
      setLegalName(initialSupplier.legal_name || '');
      setInn(initialSupplier.inn || '');
      setPhone(initialSupplier.phone || '');
      setSecondaryPhone(initialSupplier.secondary_phone || '');
      setEmail(initialSupplier.email || '');
      setAddress(initialSupplier.address || '');
      setBankName(initialSupplier.bank_name || '');
      setBankAccount(initialSupplier.bank_account || '');
      setMfo(initialSupplier.mfo || '');
      setContactPerson(initialSupplier.contact_person || '');
      setCategory(initialSupplier.category || 'Oziq-ovqat');
      setNotes(initialSupplier.notes || '');
      setInitialDebt(String(initialSupplier.initial_debt || 0));
      setStatus(initialSupplier.status || (initialSupplier.is_active ? 'ACTIVE' : 'INACTIVE'));
    } else {
      setName('');
      setBrandName('');
      setLegalName('');
      setInn('');
      setPhone('+998 ');
      setSecondaryPhone('');
      setEmail('');
      setAddress('');
      setBankName('');
      setBankAccount('');
      setMfo('');
      setContactPerson('');
      setCategory('Oziq-ovqat');
      setNotes('');
      setInitialDebt('0');
      setStatus('ACTIVE');
    }
    setErrorMsg(null);
  }, [isOpen, initialSupplier]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('Firma nomi kiritilishi shart');
      return;
    }

    // STIR validation & duplicate check
    const cleanInn = inn.trim();
    if (cleanInn) {
      const allSups = db.getSuppliers({ status: 'ALL' });
      const duplicate = allSups.find(
        (s) =>
          (!isEditing || s.id !== initialSupplier?.id) &&
          s.inn &&
          s.inn.trim() === cleanInn
      );

      if (duplicate) {
        setErrorMsg(`Ushbu STIR (${cleanInn}) bo‘yicha "${duplicate.name}" firmasi allaqachon mavjud!`);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const numInitialDebt = Number(initialDebt) || 0;

      const payload: Supplier = {
        id: initialSupplier?.id || `sup-${Date.now()}`,
        name: cleanName,
        brand_name: brandName.trim() || undefined,
        legal_name: legalName.trim() || undefined,
        inn: cleanInn || undefined,
        phone: phone.trim() || undefined,
        secondary_phone: secondaryPhone.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        bank_name: bankName.trim() || undefined,
        bank_account: bankAccount.trim() || undefined,
        mfo: mfo.trim() || undefined,
        contact_person: contactPerson.trim() || undefined,
        category: category.trim() || 'Umumiy',
        notes: notes.trim() || undefined,
        initial_debt: numInitialDebt,
        current_debt: isEditing ? (initialSupplier?.current_debt ?? numInitialDebt) : numInitialDebt,
        total_purchases: initialSupplier?.total_purchases || 0,
        total_paid: initialSupplier?.total_paid || 0,
        advance_balance: initialSupplier?.advance_balance || 0,
        status,
        is_active: status === 'ACTIVE',
        rating: initialSupplier?.rating,
        documents: initialSupplier?.documents || [],
        agents: initialSupplier?.agents || [],
        supervisors: initialSupplier?.supervisors || [],
        created_at: initialSupplier?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      let saved: Supplier;
      if (isEditing) {
        saved = db.updateSupplier(payload);
        if (db.addSupplierAuditLog) {
          db.addSupplierAuditLog({
            supplierId: saved.id,
            supplierName: saved.name,
            action: 'SUPPLIER_UPDATED',
            userName: 'Admin',
            details: `Firma ma’lumotlari tahrirlandi`,
          });
        }
      } else {
        saved = db.insertSupplier(payload);
        if (db.addSupplierAuditLog) {
          db.addSupplierAuditLog({
            supplierId: saved.id,
            supplierName: saved.name,
            action: 'SUPPLIER_CREATED',
            userName: 'Admin',
            details: `Yangi firma qo‘shildi. Boshlang‘ich qarz: ${numInitialDebt.toLocaleString()} so‘m`,
          });
        }
      }

      if (notify) {
        notify(
          isEditing
            ? `"${saved.name}" ma’lumotlari muvaffaqiyatli yangilandi`
            : `Yangi yetkazib beruvchi "${saved.name}" muvaffaqiyatli saqlandi`,
          'success'
        );
      }

      onSaved(saved);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Saqlashda xatolik yuz berdi');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 my-auto">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-[#E51F2B] flex items-center justify-center font-bold">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-slate-900 font-heading">
                {isEditing ? 'Yetkazib beruvchini tahrirlash' : 'Yangi yetkazib beruvchi (Firma)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                Firma rekvizitlari, aloqa ma’lumotlari va boshlang‘ich hisob-kitob
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section 1: Asosiy ma'lumotlar */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              1. Asosiy identifikatsiya ma’lumotlari
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Firma / Brend Nomi *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Coca-Cola Bottlers"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  STIR / INN (Soliq to‘lovchi raqami)
                </label>
                <input
                  type="text"
                  value={inn}
                  onChange={(e) => setInn(e.target.value.replace(/\D/g, '').slice(0, 9))}
                  placeholder="9 xonali STIR (masalan: 301234567)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Yuridik Nomi (Rasmiy)
                </label>
                <input
                  type="text"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="«CCI BOTTLERS» MCHJ"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kategoriya / Tovar turi
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Ichimliklar, Sut mahsulotlari, Qandolat..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Kontaktlar va Manzil */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              2. Kontaktlar va Mas’ul shaxs
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Asosiy Telefon Raqami
                </label>
                <div className="relative">
                  <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+998 90 123 45 67"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Qo‘shimcha Telefon
                </label>
                <input
                  type="tel"
                  value={secondaryPhone}
                  onChange={(e) => setSecondaryPhone(e.target.value)}
                  placeholder="+998 71 200 00 00"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mas’ul Shaxs (Menejer / Agent)
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Alisher Zokirov"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Elektron Pochta (Email)
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="info@supplier.uz"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Firma Manzili / Ombor manzili
                </label>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Toshkent sh., Sergeli tumani, Yangi Sergeli ko‘chasi, 45-uy"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 3: Bank rekvizitlari */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              3. Bank rekvizitlari
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Bank Nomi
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="Kapitalbank, Ipak Yo‘li..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Hisob Raqam (R/S)
                </label>
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value.replace(/\s/g, '').slice(0, 20))}
                  placeholder="2020 8000 ..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  MFO Kodi
                </label>
                <input
                  type="text"
                  value={mfo}
                  onChange={(e) => setMfo(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="00444"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Moliyaviy boshlang'ich qoldiq va holat */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
              4. Moliyaviy boshlang‘ich holat va status
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Boshlang‘ich Qarzdorlik (Eski qarz, so‘m)
                </label>
                <div className="relative">
                  <DollarSign className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    min="0"
                    value={initialDebt}
                    onChange={(e) => setInitialDebt(e.target.value)}
                    placeholder="0"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Eski tizimdan qolgan qarz summasi. Yangi kirimlar va to‘lovlar bunga qo‘shib hisoblanadi.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Firma Holati (Status)
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  <option value="ACTIVE">Faol (Hamkorlik qilinmoqda)</option>
                  <option value="INACTIVE">Vaqtincha to‘xtatilgan</option>
                  <option value="ARCHIVED">Arxivlangan</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Firma haqida maxsus izoh / kelishuv shartlari
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Yetkazib berish kunlari, to‘lov muddati (kechiktirish kuni), chegirmalar..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
            </div>
          </div>
        </form>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50/50 rounded-b-2xl shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all cursor-pointer"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl bg-[#E51F2B] hover:bg-[#c71722] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Saqlanmoqda...' : isEditing ? 'O‘zgarishlarni saqlash' : 'Firmalarni ro‘yxatga olish'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
