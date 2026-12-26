import React, { useState, useEffect, useMemo } from 'react';
import {
  DollarSign,
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  AlertTriangle,
  Plus,
  Trash2,
  Lock,
  Unlock,
  CreditCard,
  Smartphone,
  Layers,
  ShoppingBag,
  Coins,
  Receipt,
  User,
  Clock,
  Building2,
  RefreshCw,
  TrendingDown,
  Tag,
  Search,
} from 'lucide-react';
import {
  DailySaleRecord,
  DailySaleProductItem,
  CashExpenseItem,
  SaleReturnItem,
  Product,
} from '../../../types';
import { quickAccessService } from '../../../services/quickAccessService';
import { db } from '../../../services/database';
import { getTashkentDateString, getTashkentTimeString, getUtcIsoString } from '../../../utils/tashkentDate';

interface DailySaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingSale: DailySaleRecord | null;
  branches: { id: string; name: string }[];
  employees: { id: string; name: string; role: string; branch: string }[];
  isSuperAdmin: boolean;
  currentUserName: string;
  products: Product[];
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const DailySaleModal: React.FC<DailySaleModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  editingSale,
  branches,
  employees,
  isSuperAdmin,
  currentUserName,
  products,
  showToast,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [saving, setSaving] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // STEP 1: Savdolar (Sales)
  const [date, setDate] = useState<string>(() => getTashkentDateString());
  const [branch, setBranch] = useState<string>('Bosh do‘kon');
  const [shift, setShift] = useState<'1-smena' | '2-smena' | '3-smena'>('1-smena');
  const [cashierName, setCashierName] = useState<string>('Ali Valiyev');
  const [cashAmount, setCashAmount] = useState<number | ''>('');
  const [cardAmount, setCardAmount] = useState<number | ''>('');
  const [electronicAmount, setElectronicAmount] = useState<number | ''>('');
  const [otherAmount, setOtherAmount] = useState<number | ''>('');

  // Discounts
  const [showDiscountSection, setShowDiscountSection] = useState(false);
  const [discountsTotal, setDiscountsTotal] = useState<number | ''>('');
  const [discountsCount, setDiscountsCount] = useState<number | ''>('');
  const [discountReason, setDiscountReason] = useState<string>('');
  const [discountApprovedBy, setDiscountApprovedBy] = useState<string>('');

  // Itemized product sales (optional)
  const [showItemizedSection, setShowItemizedSection] = useState(false);
  const [items, setItems] = useState<DailySaleProductItem[]>([]);
  const [productSearchQuery, setProductSearchQuery] = useState('');

  // STEP 2: Kassa sessiyasi va Chiqimlar (Cash & Reconciliation)
  const [openingCash, setOpeningCash] = useState<number | ''>('');
  const [actualCash, setActualCash] = useState<number | ''>('');
  const [discrepancyReason, setDiscrepancyReason] = useState<string>('');
  const [isClosed, setIsClosed] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');

  // Dynamic Expenses & Returns
  const [expenses, setExpenses] = useState<CashExpenseItem[]>([]);
  const [returns, setReturns] = useState<SaleReturnItem[]>([]);

  // Expense form temp state
  const [newExpAmount, setNewExpAmount] = useState<number | ''>('');
  const [newExpCategory, setNewExpCategory] = useState<string>('Firma to‘lovi');
  const [newExpNote, setNewExpNote] = useState<string>('');

  // Return form temp state
  const [newRetAmount, setNewRetAmount] = useState<number | ''>('');
  const [newRetReason, setNewRetReason] = useState<string>('Mijoz qaytardi');
  const [newRetPaymentMethod, setNewRetPaymentMethod] = useState<'CASH' | 'CARD' | 'ELECTRONIC'>('CASH');
  const [newRetReceipt, setNewRetReceipt] = useState<string>('');

  // Initialize or reset form
  useEffect(() => {
    if (!isOpen) return;

    if (editingSale) {
      setDate(editingSale.date || getTashkentDateString());
      setBranch(editingSale.branch || 'Bosh do‘kon');
      const matchedShift = editingSale.shift === '2-smena' || editingSale.shift === '3-smena' ? editingSale.shift : '1-smena';
      setShift(matchedShift);
      setCashierName(editingSale.cashierName || 'Ali Valiyev');
      setCashAmount(editingSale.cashAmount ?? '');
      setCardAmount(editingSale.cardAmount ?? '');
      setElectronicAmount(editingSale.electronicAmount ?? '');
      setOtherAmount(editingSale.otherAmount ?? '');

      setDiscountsTotal(editingSale.discountsTotal ?? '');
      setDiscountsCount(editingSale.discountsCount ?? '');
      setDiscountReason(editingSale.discountReason || '');
      setDiscountApprovedBy(editingSale.discountApprovedBy || '');
      setShowDiscountSection(Boolean(editingSale.discountsTotal && editingSale.discountsTotal > 0));

      setItems(editingSale.items || []);
      setShowItemizedSection(Boolean(editingSale.items && editingSale.items.length > 0));

      setOpeningCash(editingSale.openingCash ?? '');
      setActualCash(editingSale.actualCash ?? '');
      setDiscrepancyReason(editingSale.discrepancyReason || '');
      setIsClosed(Boolean(editingSale.isClosed));
      setNotes(editingSale.note || '');

      setExpenses(editingSale.expenses || []);
      setReturns(editingSale.returns || []);
    } else {
      const todayStr = getTashkentDateString();
      const initialBranch = branches[0]?.name || 'Bosh do‘kon';
      const initialShift = '1-smena';
      const existingSale = db.getDailySaleByDate ? db.getDailySaleByDate(todayStr, initialBranch) : undefined;
      const existingReport = db.getCashRegisterReportByDate ? db.getCashRegisterReportByDate(todayStr, initialBranch, initialShift) : undefined;

      setDate(todayStr);
      setBranch(initialBranch);
      setShift(initialShift);
      setCashierName(employees[0]?.name || currentUserName || 'Ali Valiyev');

      if (existingSale) {
        setCashAmount(existingSale.cashAmount ?? '');
        setCardAmount(existingSale.cardAmount ?? '');
        setElectronicAmount(existingSale.electronicAmount ?? '');
        setOtherAmount(existingSale.otherAmount ?? '');
        setOpeningCash(existingSale.openingCash ?? '');
        setActualCash(existingSale.actualCash ?? '');
        setDiscrepancyReason(existingSale.discrepancyReason || '');
        setIsClosed(Boolean(existingSale.isClosed));
        setNotes(existingSale.note || '');
        setExpenses(existingSale.expenses || []);
        setReturns(existingSale.returns || []);
        setItems(existingSale.items || []);
        setShowItemizedSection(Boolean(existingSale.items && existingSale.items.length > 0));
      } else if (existingReport) {
        setCashAmount(existingReport.cash_sales ?? '');
        setCardAmount(existingReport.card_sales ?? '');
        setElectronicAmount(existingReport.online_sales ?? '');
        setOtherAmount(existingReport.other_sales ?? '');
        setOpeningCash(existingReport.opening_balance ?? '');
        setActualCash(existingReport.actual_cash_balance ?? '');
        setDiscrepancyReason(existingReport.discrepancy_reason || '');
        setIsClosed(existingReport.status === 'CLOSED');
        setNotes(existingReport.notes || '');
        setExpenses([]);
        setReturns([]);
        setItems([]);
        setShowItemizedSection(false);
      } else {
        setCashAmount('');
        setCardAmount('');
        setElectronicAmount('');
        setOtherAmount('');
        setOpeningCash('');
        setActualCash('');
        setDiscrepancyReason('');
        setIsClosed(false);
        setNotes('');
        setExpenses([]);
        setReturns([]);
        setItems([]);
        setShowItemizedSection(false);
      }
      setDiscountsTotal('');
      setDiscountsCount('');
      setDiscountReason('');
      setDiscountApprovedBy('');
      setShowDiscountSection(false);
    }

    setStep(1);
    setDuplicateWarning(null);
    setNewExpAmount('');
    setNewExpNote('');
    setNewRetAmount('');
    setNewRetReceipt('');
  }, [isOpen, editingSale, branches, employees, currentUserName]);

  // Real-time calculated amounts
  const grossSales = useMemo(() => {
    const cash = Number(cashAmount) || 0;
    const card = Number(cardAmount) || 0;
    const electronic = Number(electronicAmount) || 0;
    const other = Number(otherAmount) || 0;
    return cash + card + electronic + other;
  }, [cashAmount, cardAmount, electronicAmount, otherAmount]);

  const totalExpenses = useMemo(() => {
    return expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [expenses]);

  const totalReturns = useMemo(() => {
    return returns.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  }, [returns]);

  const netSales = useMemo(() => {
    return Math.max(0, grossSales - totalReturns);
  }, [grossSales, totalReturns]);

  const expectedCash = useMemo(() => {
    const open = Number(openingCash) || 0;
    const cashIn = Number(cashAmount) || 0;
    return Math.max(0, open + cashIn - totalExpenses);
  }, [openingCash, cashAmount, totalExpenses]);

  const cashDiscrepancy = useMemo(() => {
    if (actualCash === '' || actualCash === undefined || actualCash === null) return 0;
    return Number(actualCash) - expectedCash;
  }, [actualCash, expectedCash]);

  // Quick Amount Helper
  const addQuickAmount = (
    setter: React.Dispatch<React.SetStateAction<number | ''>>,
    current: number | '',
    amount: number
  ) => {
    const val = Number(current) || 0;
    setter(val + amount);
  };

  // Add Expense item
  const handleAddExpense = () => {
    const amt = Number(newExpAmount);
    if (!amt || amt <= 0) {
      showToast('Xarajat summasini kiriting', 'error');
      return;
    }
    const newExp: CashExpenseItem = {
      id: `exp-${Date.now()}`,
      date,
      time: getTashkentTimeString(),
      branch,
      shift,
      amount: amt,
      category: newExpCategory,
      categoryLabel: newExpCategory,
      note: newExpNote.trim(),
      createdBy: currentUserName || 'Admin',
      createdAt: getUtcIsoString(),
    };
    setExpenses((prev) => [...prev, newExp]);
    setNewExpAmount('');
    setNewExpNote('');
    showToast('Xarajat qo‘shildi', 'success');
  };

  const handleRemoveExpense = (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  };

  // Add Return item
  const handleAddReturn = () => {
    const amt = Number(newRetAmount);
    if (!amt || amt <= 0) {
      showToast('Qaytarish summasini kiriting', 'error');
      return;
    }
    const newRet: SaleReturnItem = {
      id: `ret-${Date.now()}`,
      date,
      time: getTashkentTimeString(),
      branch,
      shift,
      amount: amt,
      reason: newRetReason,
      paymentMethod: newRetPaymentMethod,
      orderReceiptNo: newRetReceipt.trim(),
      responsibleStaff: cashierName,
      note: '',
      createdAt: getUtcIsoString(),
    };
    setReturns((prev) => [...prev, newRet]);
    setNewRetAmount('');
    setNewRetReceipt('');
    showToast('Qaytarish qo‘shildi', 'success');
  };

  const handleRemoveReturn = (id: string) => {
    setReturns((prev) => prev.filter((r) => r.id !== id));
  };

  // Product selection for itemized sales
  const filteredProducts = useMemo(() => {
    if (!productSearchQuery.trim()) return [];
    const q = productSearchQuery.toLowerCase();
    return products
      .filter(
        (p) =>
          (p.name_uz && p.name_uz.toLowerCase().includes(q)) ||
          (p.name_ru && p.name_ru.toLowerCase().includes(q)) ||
          ((p as any).name && (p as any).name.toLowerCase().includes(q)) ||
          (p.barcode && p.barcode.includes(q))
      )
      .slice(0, 5);
  }, [products, productSearchQuery]);

  const handleAddProductItem = (product: Product) => {
    const existingIndex = items.findIndex((i) => i.productId === product.id);
    const pName = product.name_uz || product.name_ru || (product as any).name || 'Noma‘lum mahsulot';
    const price = product.price ?? (product as any).sale_price ?? 0;
    if (existingIndex >= 0) {
      const updated = [...items];
      updated[existingIndex].quantity += 1;
      updated[existingIndex].totalPrice = updated[existingIndex].quantity * updated[existingIndex].salePrice;
      setItems(updated);
    } else {
      setItems((prev) => [
        ...prev,
        {
          productId: product.id,
          productName: pName,
          barcode: product.barcode,
          quantity: 1,
          salePrice: price,
          totalPrice: price,
        },
      ]);
    }
    setProductSearchQuery('');
  };

  const handleUpdateItemQuantity = (index: number, newQty: number) => {
    if (newQty <= 0) {
      setItems((prev) => prev.filter((_, idx) => idx !== index));
      return;
    }
    const updated = [...items];
    updated[index].quantity = newQty;
    updated[index].totalPrice = newQty * updated[index].salePrice;
    setItems(updated);
  };

  // Save Daily Sale
  const handleSave = async (force: boolean = false) => {
    if (!date) {
      showToast('Sana kiritilishi shart', 'error');
      setStep(1);
      return;
    }

    if (grossSales <= 0 && (!actualCash || Number(actualCash) <= 0)) {
      showToast('Kamida bitta to‘lov turi yoki kassa summasi kiritilishi kerak!', 'error');
      setStep(1);
      return;
    }

    // Role check: Closed shift cannot be modified by non-super-admin
    if (editingSale?.isClosed && !isSuperAdmin) {
      showToast('⛔️ Yopilgan smenani faqat Super Admin tahrirlay oladi!', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        date,
        branch,
        shift,
        cashierName,
        cashAmount: Number(cashAmount) || 0,
        cardAmount: Number(cardAmount) || 0,
        electronicAmount: Number(electronicAmount) || 0,
        otherAmount: Number(otherAmount) || 0,
        openingCash: openingCash !== '' ? Number(openingCash) : undefined,
        actualCash: actualCash !== '' ? Number(actualCash) : undefined,
        expenses,
        returns,
        items,
        discountsTotal: Number(discountsTotal) || 0,
        discountsCount: Number(discountsCount) || 0,
        discountReason,
        discountApprovedBy,
        discrepancyReason,
        notes,
        isClosed,
        force,
      };

      if (editingSale) {
        const res = await quickAccessService.updateDailySale(editingSale.id, payload as any);
        if (res.success) {
          showToast('Kunlik savdo muvaffaqiyatli yangilandi!', 'success');
          onSaved();
          onClose();
        } else {
          showToast(res.error || 'Yangilashda xatolik', 'error');
        }
      } else {
        const res = await quickAccessService.addDailySale({ ...payload, force: true, upsert: true } as any);
        if (res.success) {
          showToast('Kunlik savdo muvaffaqiyatli saqlandi va bazaga yozildi! 💾', 'success');
          onSaved();
          onClose();
        } else if (res.warning === 'duplicate_date') {
          setDuplicateWarning(res.message || 'Ushbu smenaga savdo allaqachon kiritilgan');
        } else {
          showToast(res.message || 'Xatolik yuz berdi', 'error');
        }
      }
    } catch {
      showToast('Tizim xatosi yuz berdi', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white rounded-3xl p-5 max-w-xl w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm text-stone-900">
                {editingSale ? 'Savdoni tahrirlash' : 'Kunlik savdoni kiritish'}
              </h3>
              <p className="text-[11px] text-stone-500">
                Professional ikki bosqichli kassa va savdo yozuvi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-xl hover:bg-stone-100 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Tabs Indicator */}
        <div className="grid grid-cols-2 gap-2 bg-stone-100 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              step === 1
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center">
              1
            </span>
            <span>Savdolar & Tushum</span>
          </button>
          <button
            type="button"
            onClick={() => setStep(2)}
            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              step === 2
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center">
              2
            </span>
            <span>Kassa & Chiqimlar</span>
          </button>
        </div>

        {/* Duplicate Warning Prompt */}
        {duplicateWarning && (
          <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl text-xs text-amber-900 space-y-2">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Diqqat: Sana va smena bo‘yicha takrorlanish!</span>
            </div>
            <p className="text-[11px] text-amber-800 leading-relaxed">{duplicateWarning}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Ha, yangi smenani qayd etish
              </button>
              <button
                type="button"
                onClick={() => setDuplicateWarning(null)}
                className="px-3 py-1.5 bg-stone-200 hover:bg-stone-300 text-stone-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Bekor qilish
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 1: SAVDOLAR (SALES)                                 */}
        {/* ======================================================== */}
        {step === 1 && (
          <div className="space-y-4">
            {/* Meta: Sana, Filial, Smena, Kassir */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-stone-50 p-3 rounded-2xl border border-stone-200">
              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1 flex items-center gap-1">
                  <span>Sana *</span>
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1 flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-stone-400" />
                  <span>Filial *</span>
                </label>
                <select
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-stone-400" />
                  <span>Smena / Ish vaqti *</span>
                </label>
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="1-smena">1-smena (08:00 – 16:00)</option>
                  <option value="2-smena">2-smena (16:00 – 23:00)</option>
                  <option value="3-smena">3-smena (Tungi navbat)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1 flex items-center gap-1">
                  <User className="w-3 h-3 text-stone-400" />
                  <span>Kassir / Mas’ul xodim</span>
                </label>
                <select
                  value={cashierName}
                  onChange={(e) => setCashierName(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.name}>
                      {emp.name} ({emp.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* To'lov turlari bo'yicha savdo */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                  Tushum turlari (so‘m)
                </span>
                <span className="text-[11px] text-stone-400">Tezkor kiritish uchun tugmalardan foydalaning</span>
              </div>

              {/* 1. Naqd Savdo */}
              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Naqd savdo</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setCashAmount, cashAmount, 100000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +100k
                    </button>
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setCashAmount, cashAmount, 500000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +500k
                    </button>
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setCashAmount, cashAmount, 1000000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +1M
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="0"
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-black text-stone-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* 2. Terminal (Karta) */}
              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                    <span>Terminal orqali savdo (Bank kartasi)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setCardAmount, cardAmount, 100000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +100k
                    </button>
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setCardAmount, cardAmount, 500000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +500k
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="0"
                  value={cardAmount}
                  onChange={(e) => setCardAmount(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-black text-stone-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* 3. Click / Payme / Uzum */}
              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-purple-600" />
                    <span>Click / Payme / Uzum (Elektron to‘lovlar)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setElectronicAmount, electronicAmount, 50000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +50k
                    </button>
                    <button
                      type="button"
                      onClick={() => addQuickAmount(setElectronicAmount, electronicAmount, 200000)}
                      className="px-2 py-0.5 bg-white hover:bg-stone-100 text-[10px] font-bold text-stone-600 rounded-lg border border-stone-200 cursor-pointer"
                    >
                      +200k
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="0"
                  value={electronicAmount}
                  onChange={(e) => setElectronicAmount(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-black text-stone-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* 4. Boshqa to'lovlar */}
              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200 space-y-1.5">
                <label className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-stone-500" />
                  <span>Boshqa to‘lovlar (Nasiya, kupon, sertifikat)</span>
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="0"
                  value={otherAmount}
                  onChange={(e) => setOtherAmount(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-black text-stone-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Chegirmalar bo'limi (Collapsible) */}
            <div className="border border-stone-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDiscountSection(!showDiscountSection)}
                className="w-full px-3 py-2.5 bg-stone-50 flex items-center justify-between text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-amber-600" />
                  <span>Chegirmalar hisobi (Ixtiyoriy)</span>
                </span>
                <span className="text-[11px] text-stone-400">
                  {showDiscountSection ? 'Yopish' : 'Ochish'}
                </span>
              </button>

              {showDiscountSection && (
                <div className="p-3 bg-white space-y-2.5 border-t border-stone-200 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                        Chegirmalar summasi (so‘m)
                      </label>
                      <input
                        type="number"
                        placeholder="0"
                        value={discountsTotal}
                        onChange={(e) => setDiscountsTotal(e.target.value ? Number(e.target.value) : '')}
                        className="w-full px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                        Chegirmalar soni (dona)
                      </label>
                      <input
                        type="number"
                        placeholder="0"
                        value={discountsCount}
                        onChange={(e) => setDiscountsCount(e.target.value ? Number(e.target.value) : '')}
                        className="w-full px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                        Chegirma sababi
                      </label>
                      <input
                        type="text"
                        placeholder="Aksiya, doimiy mijoz..."
                        value={discountReason}
                        onChange={(e) => setDiscountReason(e.target.value)}
                        className="w-full px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                        Tasdiqlagan shaxs
                      </label>
                      <input
                        type="text"
                        placeholder="Menejer / Super Admin"
                        value={discountApprovedBy}
                        onChange={(e) => setDiscountApprovedBy(e.target.value)}
                        className="w-full px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Tovarlar bo'yicha bog'lash (Collapsible) */}
            <div className="border border-stone-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowItemizedSection(!showItemizedSection)}
                className="w-full px-3 py-2.5 bg-stone-50 flex items-center justify-between text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Tovarlar bo‘yicha hisob (Ombordan ayirish)</span>
                  {items.length > 0 && (
                    <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-700 text-[10px] rounded-full">
                      {items.length} ta
                    </span>
                  )}
                </span>
                <span className="text-[11px] text-stone-400">
                  {showItemizedSection ? 'Yopish' : 'Ochish'}
                </span>
              </button>

              {showItemizedSection && (
                <div className="p-3 bg-white space-y-2.5 border-t border-stone-200 text-xs">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Tovarni qidirish (nomi yoki shtrixkodi)..."
                      value={productSearchQuery}
                      onChange={(e) => setProductSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-500"
                    />

                    {filteredProducts.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-stone-200 rounded-xl shadow-lg z-20 overflow-hidden divide-y divide-stone-100">
                        {filteredProducts.map((p) => (
                          <div
                            key={p.id}
                            onClick={() => handleAddProductItem(p)}
                            className="p-2.5 hover:bg-stone-50 cursor-pointer flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-bold text-stone-800">{p.name_uz || p.name_ru || (p as any).name}</span>
                              <span className="block text-[10px] text-stone-400">
                                {p.barcode || 'Shtrixkodsiz'} | Qoldiq: {p.stock_quantity ?? (p as any).stockQuantity ?? 0} ta
                              </span>
                            </div>
                            <span className="font-bold text-emerald-600">
                              {(p.price ?? (p as any).sale_price ?? 0).toLocaleString()} so‘m
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {items.length > 0 ? (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {items.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-2 bg-stone-50 rounded-xl border border-stone-200 text-xs"
                        >
                          <div className="flex-1 min-w-0 pr-2">
                            <p className="font-bold text-stone-800 truncate">{item.productName}</p>
                            <p className="text-[10px] text-stone-400">
                              {item.salePrice.toLocaleString()} so‘m × {item.quantity} = {item.totalPrice.toLocaleString()} so‘m
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUpdateItemQuantity(idx, item.quantity - 1)}
                              className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 flex items-center justify-center font-bold hover:bg-stone-100 cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-bold text-stone-800 w-5 text-center">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateItemQuantity(idx, item.quantity + 1)}
                              className="w-6 h-6 rounded-lg bg-white border border-stone-200 text-stone-600 flex items-center justify-center font-bold hover:bg-stone-100 cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateItemQuantity(idx, 0)}
                              className="p-1 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer ml-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-400 text-center py-2">
                      Hech qanday tovar biriktirilmadi.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Jami hisoblangan savdo kartasi */}
            <div className="bg-emerald-600 text-white p-3.5 rounded-2xl flex items-center justify-between shadow-md">
              <div>
                <span className="text-[11px] text-emerald-100 block font-medium">
                  Jami yalpi savdo (Formula bo‘yicha):
                </span>
                <span className="text-[10px] text-emerald-200">
                  Naqd + Terminal + Elektron + Boshqa
                </span>
              </div>
              <span className="text-base font-black font-heading tracking-tight">
                {grossSales.toLocaleString()} so‘m
              </span>
            </div>

            {/* 1-bosqich navigatsiya */}
            <div className="pt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-stone-100 text-stone-600 rounded-xl text-xs font-bold hover:bg-stone-200 cursor-pointer transition-colors"
              >
                Bekor qilish
              </button>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
              >
                <span>2-qadam: Kassa & Chiqimlar</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* STEP 2: KASSA SESSIYASI VA CHIQIMLAR                     */}
        {/* ======================================================== */}
        {step === 2 && (
          <div className="space-y-4">
            {/* Kassa Reconcilation Summary Card */}
            <div className="bg-stone-900 text-white p-4 rounded-3xl space-y-3 shadow-md">
              <div className="flex items-center justify-between pb-2 border-b border-stone-800 text-xs">
                <span className="text-stone-400">Filial & Smena:</span>
                <span className="font-bold text-stone-200">{branch} • {shift}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[10px] text-stone-400 block uppercase">Kun boshidagi kassa:</span>
                  <span className="font-bold text-stone-100">
                    {openingCash ? Number(openingCash).toLocaleString() : '0'} so‘m
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block uppercase">Naqd savdo (Tushum):</span>
                  <span className="font-bold text-emerald-400">
                    +{Number(cashAmount || 0).toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block uppercase">Kassadan chiqimlar:</span>
                  <span className="font-bold text-red-400">
                    -{totalExpenses.toLocaleString()} so‘m
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-stone-400 block uppercase">Kutilayotgan kassa:</span>
                  <span className="font-bold text-amber-300">
                    {expectedCash.toLocaleString()} so‘m
                  </span>
                </div>
              </div>

              {/* Haqiqiy kassa va Farq ko'rsatkichi */}
              <div className="pt-2 border-t border-stone-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-stone-400 block">Kassa solishtirma holati:</span>
                  {cashDiscrepancy === 0 ? (
                    <span className="text-xs font-black text-emerald-400 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Kassa to‘g‘ri (Muvozanatda)
                    </span>
                  ) : cashDiscrepancy < 0 ? (
                    <span className="text-xs font-black text-red-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Kamomad: {Math.abs(cashDiscrepancy).toLocaleString()} so‘m yetishmayapti
                    </span>
                  ) : (
                    <span className="text-xs font-black text-blue-400 flex items-center gap-1">
                      <Coins className="w-3.5 h-3.5" /> Ortiqcha: +{cashDiscrepancy.toLocaleString()} so‘m
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-stone-400 block">Sof savdo (Net):</span>
                  <span className="text-sm font-black text-white font-heading">
                    {netSales.toLocaleString()} so‘m
                  </span>
                </div>
              </div>
            </div>

            {/* Boshlang'ich kassa & Haqiqiy kassa kiritish */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200">
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                  Boshlang‘ich kassa (Kun boshidagi naqd)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="0"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="bg-stone-50 p-2.5 rounded-2xl border border-stone-200">
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                  Kun/Smena oxiridagi haqiqiy kassa *
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder={expectedCash ? String(expectedCash) : '0'}
                  value={actualCash}
                  onChange={(e) => setActualCash(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-900 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Agar kamomad yoki ortiqcha bo'lsa: Sababini kiritish */}
            {cashDiscrepancy !== 0 && (
              <div className={`p-3 rounded-2xl border text-xs space-y-1.5 ${
                cashDiscrepancy < 0 ? 'bg-red-50 border-red-200 text-red-900' : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}>
                <label className="font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Kassa farqi sababi ({cashDiscrepancy < 0 ? 'Kamomad' : 'Ortiqcha'}) *</span>
                </label>
                <input
                  type="text"
                  placeholder="Sababini yozing: masalan, mayda qaytim xatoligi, inkassatsiya..."
                  value={discrepancyReason}
                  onChange={(e) => setDiscrepancyReason(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-stone-400"
                />
              </div>
            )}

            {/* Chiqimlar (Expenses) bo'limi */}
            <div className="border border-stone-200 rounded-2xl p-3 bg-stone-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5 text-red-600" />
                  <span>Kassadan chiqarilgan pullar (Xarajatlar)</span>
                </span>
                <span className="text-xs font-black text-red-600">
                  Jami: -{totalExpenses.toLocaleString()} so‘m
                </span>
              </div>

              {/* Yangi xarajat qo'shish qatori */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <select
                  value={newExpCategory}
                  onChange={(e) => setNewExpCategory(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                >
                  <option value="Firma to‘lovi">Firma to‘lovi</option>
                  <option value="Non / Oziq-ovqat">Non / Oziq-ovqat</option>
                  <option value="Xo‘jalik xarajati">Xo‘jalik xarajati</option>
                  <option value="Oylik avansi">Oylik avansi</option>
                  <option value="Boshqa">Boshqa</option>
                </select>

                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Summa (so‘m)"
                  value={newExpAmount}
                  onChange={(e) => setNewExpAmount(e.target.value ? Number(e.target.value) : '')}
                  className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold focus:outline-none"
                />

                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    placeholder="Izoh..."
                    value={newExpNote}
                    onChange={(e) => setNewExpNote(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddExpense}
                    className="p-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl cursor-pointer transition-colors shrink-0"
                    title="Qo‘shish"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Chiqimlar ro'yxati */}
              {expenses.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto pt-1">
                  {expenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between p-2 bg-white rounded-xl border border-stone-200 text-xs"
                    >
                      <div className="flex-1 min-w-0 pr-2">
                        <span className="font-bold text-stone-800">{exp.category}</span>
                        {exp.note && <span className="text-stone-500 ml-1 text-[11px]">({exp.note})</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-red-600">-{exp.amount.toLocaleString()} so‘m</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveExpense(exp.id)}
                          className="text-stone-400 hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Qaytarishlar (Returns) bo'limi */}
            <div className="border border-stone-200 rounded-2xl p-3 bg-stone-50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-amber-600" />
                  <span>Qaytarishlar (Vozvratlar)</span>
                </span>
                <span className="text-xs font-black text-amber-600">
                  Jami: -{totalReturns.toLocaleString()} so‘m
                </span>
              </div>

              {/* Yangi qaytarish kiritish qatori */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder="Summa (so‘m)"
                  value={newRetAmount}
                  onChange={(e) => setNewRetAmount(e.target.value ? Number(e.target.value) : '')}
                  className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold focus:outline-none"
                />

                <select
                  value={newRetPaymentMethod}
                  onChange={(e) => setNewRetPaymentMethod(e.target.value as any)}
                  className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                >
                  <option value="CASH">Naqd qaytarildi</option>
                  <option value="CARD">Terminalga qaytarildi</option>
                  <option value="ELECTRONIC">Click orqali qaytarildi</option>
                </select>

                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    placeholder="Sabab / Chek raqami"
                    value={newRetReceipt}
                    onChange={(e) => setNewRetReceipt(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-medium focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddReturn}
                    className="p-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl cursor-pointer transition-colors shrink-0"
                    title="Qo‘shish"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Qaytarishlar ro'yxati */}
              {returns.length > 0 && (
                <div className="space-y-1 max-h-24 overflow-y-auto pt-1">
                  {returns.map((ret) => (
                    <div
                      key={ret.id}
                      className="flex items-center justify-between p-2 bg-white rounded-xl border border-stone-200 text-xs"
                    >
                      <div className="flex-1 min-w-0 pr-2">
                        <span className="font-bold text-stone-800">{ret.reason}</span>
                        {ret.orderReceiptNo && (
                          <span className="text-stone-500 ml-1 text-[11px]">#{ret.orderReceiptNo}</span>
                        )}
                        <span className="text-[10px] text-stone-400 ml-1">({ret.paymentMethod})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-amber-600">-{ret.amount.toLocaleString()} so‘m</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveReturn(ret.id)}
                          className="text-stone-400 hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Smenani yopish checkboxi & Izoh */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={isClosed}
                  onChange={(e) => setIsClosed(e.target.checked)}
                  className="w-4 h-4 text-emerald-600 rounded-md focus:ring-emerald-500 cursor-pointer"
                />
                <div className="text-xs">
                  <span className="font-bold text-emerald-950 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-emerald-700" />
                    <span>Smenani yakunlash va kassa hisobotini yopish</span>
                  </span>
                  <span className="text-[11px] text-emerald-800 block">
                    Belgilansa, smena arxivlanadi va tasdiqlanadi (tahrirlash faqat Super Admin uchun).
                  </span>
                </div>
              </label>

              <div>
                <label className="block text-[10px] font-bold text-stone-500 uppercase mb-1">
                  Umumiy izoh (Ixtiyoriy)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Kassa topshirilishi, inkassatsiya yoki smena tafsilotlari..."
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* 2-bosqich navigatsiya */}
            <div className="pt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2 bg-stone-100 text-stone-600 rounded-xl text-xs font-bold hover:bg-stone-200 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>1-qadamga qaytish</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-md transition-all"
              >
                {saving ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>
                  {editingSale ? 'O‘zgarishlarni saqlash' : 'Kunlik savdoni qayd etish'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
