import React, { useState, useEffect } from 'react';
import {
  Building2,
  Phone,
  Mail,
  MapPin,
  Calendar,
  CreditCard,
  TrendingUp,
  FileText,
  DollarSign,
  Package,
  Clock,
  CheckCircle2,
  AlertCircle,
  Plus,
  Coins,
  Star,
  FileCheck,
  Edit2,
  Trash2,
  ChevronRight,
  ExternalLink,
  Upload,
  User,
  ShieldCheck,
  ArrowLeft,
  X,
  Sliders,
} from 'lucide-react';
import { Supplier, InboundReceipt, SupplierPayment, SupplierAdvance, SupplierAdjustment, SupplierDocument, SupplierRating } from '../../../types';
import { db } from '../../../services/database';

interface SupplierProfileViewProps {
  supplierId: string;
  onBack: () => void;
  onEditSupplier: (supplier: Supplier) => void;
  onOpenPaymentModal: (supplier: Supplier, receipt?: InboundReceipt) => void;
  onOpenAdvanceModal: (supplier: Supplier) => void;
  onOpenAdjustmentModal: (supplier: Supplier) => void;
  onOpenReconciliationModal: (supplier: Supplier) => void;
  notify?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

type ProfileTab = 'overview' | 'purchases' | 'financials' | 'payments' | 'documents';

export const SupplierProfileView: React.FC<SupplierProfileViewProps> = ({
  supplierId,
  onBack,
  onEditSupplier,
  onOpenPaymentModal,
  onOpenAdvanceModal,
  onOpenAdjustmentModal,
  onOpenReconciliationModal,
  notify,
}) => {
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');

  const [receipts, setReceipts] = useState<InboundReceipt[]>([]);
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [advances, setAdvances] = useState<SupplierAdvance[]>([]);
  const [adjustments, setAdjustments] = useState<SupplierAdjustment[]>([]);
  const [documents, setDocuments] = useState<SupplierDocument[]>([]);

  // Rating modal state
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);
  const [ratingSpeed, setRatingSpeed] = useState(5);
  const [ratingQuality, setRatingQuality] = useState(5);
  const [ratingPrice, setRatingPrice] = useState(5);
  const [ratingFulfillment, setRatingFulfillment] = useState(5);
  const [ratingCompliance, setRatingCompliance] = useState(5);
  const [ratingNotes, setRatingNotes] = useState('');

  // Document upload modal state
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<SupplierDocument['type']>('INVOICE');
  const [docFileUrl, setDocFileUrl] = useState('');

  // Selected receipt detail view modal
  const [selectedReceipt, setSelectedReceipt] = useState<InboundReceipt | null>(null);

  const loadData = () => {
    const s = db.getSupplierById(supplierId);
    if (!s) return;
    setSupplier(s);

    const allRecs = db.getInboundReceipts().filter(
      (r) =>
        (r.supplierId === supplierId || (r.supplier && r.supplier.toLowerCase() === s.name.toLowerCase())) &&
        r.status !== 'REVERSED'
    );
    setReceipts(allRecs);

    const allPayments = db.getSupplierPayments().filter(
      (p) => p.supplier_id === supplierId || (p.supplier_name && p.supplier_name.toLowerCase() === s.name.toLowerCase())
    );
    setPayments(allPayments);

    const allAdvances = db.getSupplierAdvances ? db.getSupplierAdvances(supplierId) : [];
    setAdvances(allAdvances);

    const allAdjustments = db.getSupplierAdjustments ? db.getSupplierAdjustments(supplierId) : [];
    setAdjustments(allAdjustments);

    const allDocs = db.getSupplierDocuments ? db.getSupplierDocuments(supplierId) : [];
    setDocuments(allDocs);

    if (s.rating) {
      setRatingSpeed(s.rating.delivery_speed || 5);
      setRatingQuality(s.rating.quality || 5);
      setRatingPrice(s.rating.pricing || 5);
      setRatingFulfillment(s.rating.fulfillment || 5);
      setRatingCompliance(s.rating.compliance || 5);
      setRatingNotes(s.rating.notes || '');
    }
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(loadData);
    return () => unsub();
  }, [supplierId]);

  if (!supplier) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-3">
        <p className="text-slate-500 text-xs">Yetkazib beruvchi ma’lumotlari topilmadi</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl"
        >
          Orqaga qaytish
        </button>
      </div>
    );
  }

  const handleSaveRating = () => {
    db.updateSupplierRating(
      supplier.id,
      {
        delivery_speed: ratingSpeed,
        quality: ratingQuality,
        pricing: ratingPrice,
        fulfillment: ratingFulfillment,
        compliance: ratingCompliance,
        notes: ratingNotes,
      },
      'Admin'
    );
    if (notify) notify('Firma reytingi muvaffaqiyatli baholandi!', 'success');
    setIsRatingModalOpen(false);
    loadData();
  };

  const handleSaveDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim()) return;

    db.insertSupplierDocument({
      supplier_id: supplier.id,
      title: docTitle.trim(),
      type: docType,
      file_url: docFileUrl.trim() || '/documents/sample_contract.pdf',
      file_name: `${docTitle.trim().toLowerCase().replace(/\s+/g, '_')}.pdf`,
      uploaded_by: 'Admin',
    });

    if (notify) notify('Hujjat arxivga yuklandi', 'success');
    setIsDocModalOpen(false);
    setDocTitle('');
    setDocFileUrl('');
    loadData();
  };

  const handleDeleteDocument = (docId: string) => {
    db.deleteSupplierDocument(docId);
    if (notify) notify('Hujjat o‘chirildi', 'info');
    loadData();
  };

  // Financial calculations
  const totalPurchasesCalc = receipts.reduce((sum, r) => sum + (r.totalCostAmount || 0), 0);
  const totalPaidCalc = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalAdvanceRemaining = advances.reduce((sum, a) => sum + (a.remaining_amount || 0), 0);
  const overdueDebtCalc = receipts
    .filter((r) => (r.remainingDebt || 0) > 0 && r.dueDate && r.dueDate < new Date().toISOString().split('T')[0])
    .reduce((sum, r) => sum + (r.remainingDebt || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Navigation & Profile Header */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
              title="Orqaga"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-slate-800 to-slate-900 text-white flex items-center justify-center font-bold text-lg font-heading shadow-md">
              {(supplier.name || 'F').slice(0, 2).toUpperCase()}
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black text-slate-900 font-heading">
                  {supplier.name}
                </h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    supplier.status === 'ACTIVE'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : supplier.status === 'ARCHIVED'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {supplier.status === 'ACTIVE' ? 'Faol hamkor' : supplier.status === 'ARCHIVED' ? 'Arxivda' : 'Nofaol'}
                </span>
                {supplier.rating && (
                  <button
                    type="button"
                    onClick={() => setIsRatingModalOpen(true)}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold border border-amber-200 cursor-pointer"
                  >
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    <span>{supplier.rating.overall}/5</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
                {supplier.inn && <span className="font-mono">STIR: {supplier.inn}</span>}
                {supplier.phone && <span>Tel: {supplier.phone}</span>}
                {supplier.contact_person && <span>Mas’ul: {supplier.contact_person}</span>}
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenPaymentModal(supplier)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Qarz to‘lash</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAdvanceModal(supplier)}
              className="px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>Avans berish</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenReconciliationModal(supplier)}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Solishtirma</span>
            </button>
            <button
              type="button"
              onClick={() => onEditSupplier(supplier)}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Tahrirlash</span>
            </button>
          </div>
        </div>

        {/* 5-Tab Navigation Bar */}
        <div className="flex items-center gap-1 border-t border-slate-100 pt-3 overflow-x-auto no-scrollbar">
          {[
            { id: 'overview', title: '5.1 Umumiy ma’lumotlar', icon: Building2 },
            { id: 'purchases', title: `5.2 Xaridlar tarixi (${receipts.length})`, icon: Package },
            { id: 'financials', title: '5.3 Moliyaviy holat', icon: DollarSign },
            { id: 'payments', title: `5.4 To‘lovlar tarixi (${payments.length})`, icon: CreditCard },
            { id: 'documents', title: `5.5 Hujjatlar arxivi (${documents.length})`, icon: FileText },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as ProfileTab)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#E51F2B] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Overview (Umumiy ma'lumotlar) */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Rekvizitlar & Manzil */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                Firma rekvizitlari va kontaktlar
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 font-bold block">Rasmiy yuridik nomi:</span>
                  <p className="font-bold text-slate-800 mt-0.5">{supplier.legal_name || supplier.name}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">STIR / INN:</span>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">{supplier.inn || 'Mavjud emas'}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">Asosiy telefon:</span>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">{supplier.phone || 'Kiritilmagan'}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">Elektron pochta:</span>
                  <p className="text-slate-800 mt-0.5">{supplier.email || 'Kiritilmagan'}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">Bank nomi:</span>
                  <p className="font-bold text-slate-800 mt-0.5">{supplier.bank_name || 'Kiritilmagan'}</p>
                </div>
                <div>
                  <span className="text-slate-400 font-bold block">Hisob raqam (R/S) / MFO:</span>
                  <p className="font-mono font-bold text-slate-800 mt-0.5">
                    {supplier.bank_account || '—'} {supplier.mfo ? `/ MFO: ${supplier.mfo}` : ''}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-400 font-bold block">Firma manzili:</span>
                  <p className="text-slate-800 mt-0.5">{supplier.address || 'Kiritilmagan'}</p>
                </div>
              </div>
            </div>

            {/* Notes & Agreement */}
            {supplier.notes && (
              <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Hamkorlik shartlari va izohlar
                </h3>
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{supplier.notes}</p>
              </div>
            )}
          </div>

          {/* Right Column: Rating & Quick Summary */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Yetkazib beruvchi reytingi
                </h3>
                <button
                  type="button"
                  onClick={() => setIsRatingModalOpen(true)}
                  className="text-[11px] font-bold text-red-600 hover:text-red-700 cursor-pointer"
                >
                  Baholash
                </button>
              </div>

              {supplier.rating ? (
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Yetkazish tezligi</span>
                    <span className="font-bold font-mono text-amber-700">{supplier.rating.delivery_speed}/5</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Mahsulot sifati</span>
                    <span className="font-bold font-mono text-amber-700">{supplier.rating.quality}/5</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Narxlar raqobati</span>
                    <span className="font-bold font-mono text-amber-700">{supplier.rating.pricing}/5</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Buyurtma to‘liqligi</span>
                    <span className="font-bold font-mono text-amber-700">{supplier.rating.fulfillment}/5</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Shartlarga rioya</span>
                    <span className="font-bold font-mono text-amber-700">{supplier.rating.compliance}/5</span>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between font-bold">
                    <span>Umumiy baho</span>
                    <span className="text-base text-amber-600 flex items-center gap-1">
                      <Star className="w-4 h-4 fill-amber-400" />
                      {supplier.rating.overall}/5
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-4 space-y-2">
                  <p className="text-xs text-slate-400">Hozircha reyting belgilanmagan</p>
                  <button
                    type="button"
                    onClick={() => setIsRatingModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold"
                  >
                    Baholash kiritish
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Purchases (Xaridlar tarixi) */}
      {activeTab === 'purchases' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Xaridlar va Nakladnoylar ro‘yxati ({receipts.length} ta)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Tovar kirimi va AI nakladnoy skaneri orqali tasdiqlangan barcha kirimlar
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Xarid / Nakladnoy</th>
                  <th className="py-2.5 px-3">Sana</th>
                  <th className="py-2.5 px-3">Filial</th>
                  <th className="py-2.5 px-3 text-right">Tovarlar soni</th>
                  <th className="py-2.5 px-3 text-right">Umumiy Summa</th>
                  <th className="py-2.5 px-3 text-right">To‘langan</th>
                  <th className="py-2.5 px-3 text-right">Qoldiq Qarz</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {receipts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      Ushbu firmadan hali xarid amalga oshirilmagan
                    </td>
                  </tr>
                ) : (
                  receipts.map((r) => {
                    const isFullyPaid = (r.remainingDebt || 0) <= 0;
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                          {r.receiptNumber || r.invoiceNumber || r.id}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {r.arrivalDate || r.createdAt.split('T')[0]}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{r.branch || "Bosh do'kon"}</td>
                        <td className="py-2.5 px-3 text-right font-mono">
                          {r.itemsCount || r.items?.length || 1} ta
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                          {(r.totalCostAmount || 0).toLocaleString()} so‘m
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                          {(r.paidAmount || 0).toLocaleString()} so‘m
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-red-600">
                          {(r.remainingDebt || 0).toLocaleString()} so‘m
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isFullyPaid
                                ? 'bg-emerald-100 text-emerald-800'
                                : (r.paidAmount || 0) > 0
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {isFullyPaid ? 'To‘langan' : (r.paidAmount || 0) > 0 ? 'Qisman' : 'To‘lanmagan'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(r)}
                            className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                          >
                            Tafsilot
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Financials (Moliyaviy holat) */}
      {activeTab === 'financials' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase">Jami Xaridlar Summasi</span>
              <p className="text-lg font-black text-slate-900 font-mono mt-1">
                {totalPurchasesCalc.toLocaleString()} <span className="text-xs font-bold text-slate-500">so‘m</span>
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-emerald-600 uppercase">Jami To‘langan Mablag‘</span>
              <p className="text-lg font-black text-emerald-700 font-mono mt-1">
                {totalPaidCalc.toLocaleString()} <span className="text-xs font-bold text-slate-500">so‘m</span>
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-red-600 uppercase">Joriy Qarzdorlik</span>
              <p className="text-lg font-black text-red-700 font-mono mt-1">
                {supplier.current_debt.toLocaleString()} <span className="text-xs font-bold text-slate-500">so‘m</span>
              </p>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-blue-600 uppercase">Avans Mablag‘lari</span>
              <p className="text-lg font-black text-blue-700 font-mono mt-1">
                {totalAdvanceRemaining.toLocaleString()} <span className="text-xs font-bold text-slate-500">so‘m</span>
              </p>
            </div>
          </div>

          {/* Adjustments & Reconciliation Actions */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Hisob-kitob tuzatishlari (Adjustments)
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Chegirmalar, penya yoki hisobdagi rasmiy tuzatishlar tarixi
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenAdjustmentModal(supplier)}
                className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tuzatish kiritish</span>
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Sana</th>
                    <th className="py-2.5 px-3">Yo‘nalish</th>
                    <th className="py-2.5 px-3">Sabab / Izoh</th>
                    <th className="py-2.5 px-3 text-right">Summa</th>
                    <th className="py-2.5 px-3">Mas’ul</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[11px]">
                  {adjustments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Hisobda tuzatishlar mavjud emas
                      </td>
                    </tr>
                  ) : (
                    adjustments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono text-slate-600">{a.date}</td>
                        <td className="py-2 px-3 font-bold">
                          {a.type === 'DEBIT_INCREASE' ? (
                            <span className="text-rose-700">➕ Qarzni oshirish</span>
                          ) : (
                            <span className="text-emerald-700">➖ Qarzni kamaytirish</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-800">{a.reason} {a.notes ? `(${a.notes})` : ''}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          {a.amount.toLocaleString()} so‘m
                        </td>
                        <td className="py-2 px-3 text-slate-500">{a.created_by}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Payments (To'lovlar tarixi) */}
      {activeTab === 'payments' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                To‘lovlar tarixi ({payments.length} ta)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Kassa, bank yoki o‘tkazma orqali firmaga to‘langan barcha mablag‘lar
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenPaymentModal(supplier)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>To‘lov kiritish</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Sana / Vaqt</th>
                  <th className="py-2.5 px-3">To‘lov Usuli</th>
                  <th className="py-2.5 px-3">Manba</th>
                  <th className="py-2.5 px-3 text-right">Summa</th>
                  <th className="py-2.5 px-3">Bog‘langan xarid</th>
                  <th className="py-2.5 px-3">Izoh</th>
                  <th className="py-2.5 px-3">Mas’ul</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[11px]">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Hozircha to‘lovlar yozuvi mavjud emas
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono text-slate-600">
                        {p.date} {p.time}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800">
                        {p.payment_method === 'CASH'
                          ? '💵 Naqd pul'
                          : (p.payment_method === 'BANK' || (p.payment_method as string) === 'BANK_TRANSFER')
                          ? '🏛️ Bank o‘tkazmasi'
                          : '💳 Bank kartasi'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {p.source_type === 'TODAY_CASH'
                          ? 'Bugungi kassa'
                          : (p.source_type === 'BANK_TRANSFER' || (p.source_type as string) === 'BANK_ACCOUNT')
                          ? 'Bank hisobi'
                          : 'Zaxira kassa'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700">
                        {p.amount.toLocaleString()} so‘m
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">
                        {p.inbound_receipt_id || 'Umumiy qarz'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">{p.note || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-500">{p.created_by || 'Admin'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: Documents (Hujjatlar arxivi) */}
      {activeTab === 'documents' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Hujjatlar va Shartnomalar arxivi ({documents.length} ta)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Shartnomalar, hisob-fakturalar, to‘lov kvitansiyalari va solishtirma dalolatnomalar
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsDocModalOpen(true)}
              className="px-3.5 py-2 bg-slate-900 hover:bg-black text-white text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Hujjat biriktirish</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {documents.length === 0 ? (
              <div className="col-span-full py-8 text-center text-slate-400 text-xs">
                Ushbu firma uchun hujjatlar biriktirilmagan
              </div>
            ) : (
              documents.map((d) => (
                <div
                  key={d.id}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 bg-slate-50/50 flex flex-col justify-between space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div className="w-8 h-8 rounded-lg bg-red-100 text-red-600 flex items-center justify-center font-bold">
                      <FileText className="w-4 h-4" />
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                      {d.type}
                    </span>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-slate-900 truncate">{d.title}</h4>
                    <p className="text-[10px] text-slate-400 mt-0.5 font-mono">{d.file_name}</p>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                    <a
                      href={d.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:text-blue-800 font-bold flex items-center gap-1"
                    >
                      <span>Ko‘rish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteDocument(d.id)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal: Receipt Detail View */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150 my-auto p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
              <div>
                <h3 className="text-sm font-black text-slate-900 font-heading">
                  Nakladnoy: {selectedReceipt.receiptNumber || selectedReceipt.invoiceNumber}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {selectedReceipt.arrivalDate} | {selectedReceipt.branch}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="p-1.5 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3">
              <h4 className="text-xs font-bold text-slate-700">Qabul qilingan mahsulotlar:</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-400 font-bold uppercase text-[10px]">
                      <th className="py-2 px-3">Mahsulot</th>
                      <th className="py-2 px-3 text-right">Miqdor</th>
                      <th className="py-2 px-3 text-right">Tannarx</th>
                      <th className="py-2 px-3 text-right">Jami Summa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {(selectedReceipt.items || []).map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-bold text-slate-800">{it.productName}</td>
                        <td className="py-2 px-3 text-right font-mono">
                          {it.quantity} {it.unit || 'dona'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                          {(it.costPrice || 0).toLocaleString()} so‘m
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          {((it.totalPurchaseAmount || (it.costPrice * it.quantity)) || 0).toLocaleString()} so‘m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs shrink-0">
              <div>
                <span className="text-slate-500 text-[11px]">Umumiy summa:</span>
                <p className="font-black font-mono text-slate-900 text-sm">
                  {(selectedReceipt.totalCostAmount || 0).toLocaleString()} so‘m
                </p>
              </div>
              <div>
                <span className="text-slate-500 text-[11px]">Qoldiq qarz:</span>
                <p className="font-black font-mono text-red-600 text-sm">
                  {(selectedReceipt.remainingDebt || 0).toLocaleString()} so‘m
                </p>
              </div>
              {(selectedReceipt.remainingDebt || 0) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedReceipt(null);
                    onOpenPaymentModal(supplier, selectedReceipt);
                  }}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold"
                >
                  To‘lov kiritish
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Supplier Rating */}
      {isRatingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                Yetkazib beruvchini baholash
              </h3>
              <button
                type="button"
                onClick={() => setIsRatingModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {[
                { label: 'Yetkazib berish tezligi', val: ratingSpeed, set: setRatingSpeed },
                { label: 'Mahsulot sifati', val: ratingQuality, set: setRatingQuality },
                { label: 'Narxlarning raqobatbardoshligi', val: ratingPrice, set: setRatingPrice },
                { label: 'Buyurtmalarning to‘liqligi', val: ratingFulfillment, set: setRatingFulfillment },
                { label: 'Shartlarga rioya qilish', val: ratingCompliance, set: setRatingCompliance },
              ].map((crit, idx) => (
                <div key={idx} className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">{crit.label}:</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => crit.set(num)}
                        className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          crit.val >= num ? 'bg-amber-500 text-white shadow-xs' : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              <div className="pt-2">
                <label className="block text-slate-600 font-bold mb-1">Izoh / Fikr:</label>
                <textarea
                  rows={2}
                  value={ratingNotes}
                  onChange={(e) => setRatingNotes(e.target.value)}
                  placeholder="Firma bilan ishlash bo‘yicha qo‘shimcha eslatmalar..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsRatingModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveRating}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold"
              >
                Reytingni saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Document Upload */}
      {isDocModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-150">
          <form
            onSubmit={handleSaveDocument}
            className="bg-white rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-black text-slate-900 font-heading flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                Hujjat biriktirish
              </h3>
              <button
                type="button"
                onClick={() => setIsDocModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Hujjat nomi *</label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Masalan: Yillik yetkazib berish shartnomasi №2026/04"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Hujjat turi</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                >
                  <option value="CONTRACT">Shartnoma</option>
                  <option value="INVOICE">Hisob-faktura (Schet-faktura)</option>
                  <option value="WAYBILL">Nakladnoy</option>
                  <option value="PAYMENT_RECEIPT">To‘lov kvitansiyasi / Platyojka</option>
                  <option value="RECONCILIATION_ACT">Solishtirma dalolatnoma</option>
                  <option value="OTHER">Boshqa hujjat</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Fayl havolasi / URL</label>
                <input
                  type="text"
                  value={docFileUrl}
                  onChange={(e) => setDocFileUrl(e.target.value)}
                  placeholder="https://... yoki fayl yo‘li"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsDocModalOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold"
              >
                Hujjatni saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default SupplierProfileView;
