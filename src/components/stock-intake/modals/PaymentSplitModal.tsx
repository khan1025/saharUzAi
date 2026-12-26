import React, { useState, useEffect, useMemo } from 'react';
import {
  DollarSign,
  CreditCard,
  Building,
  History,
  AlertTriangle,
  CheckCircle2,
  X,
  Wallet,
  Coins,
  ShieldCheck,
  Split,
} from 'lucide-react';

export type IntakePaymentMethodType =
  | 'TODAY_CASH'
  | 'CLICK'
  | 'BANK_TRANSFER'
  | 'OLD_CASH'
  | 'CREDIT'
  | 'SPLIT';

interface PaymentSplitModalProps {
  isOpen: boolean;
  totalCostAmount: number;
  supplierName: string;
  supplierDebt?: number;
  branchName: string;
  onConfirm: (paymentData: {
    paymentMethod: IntakePaymentMethodType;
    paidAmount: number;
    paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'CREDIT';
    splitPayments?: Array<{
      amount: number;
      paymentMethod: any;
      sourceType: any;
      note?: string;
      code: 'KAS' | 'KLIK' | 'PER' | 'UY' | 'QARZ';
    }>;
    notes?: string;
  }) => void;
  onClose: () => void;
}

export const PaymentSplitModal: React.FC<PaymentSplitModalProps> = ({
  isOpen,
  totalCostAmount,
  supplierName,
  supplierDebt = 0,
  branchName,
  onConfirm,
  onClose,
}) => {
  const [selectedMethod, setSelectedMethod] = useState<IntakePaymentMethodType>('TODAY_CASH');
  const [notes, setNotes] = useState('');

  // Split amounts
  const [kasAmount, setKasAmount] = useState<number>(0);
  const [klikAmount, setKlikAmount] = useState<number>(0);
  const [perAmount, setPerAmount] = useState<number>(0);
  const [uyAmount, setUyAmount] = useState<number>(0);
  const [qarzAmount, setQarzAmount] = useState<number>(0);

  // Available cash estimate in branch drawer
  const [drawerCashAvailable, setDrawerCashAvailable] = useState<number>(5000000);

  useEffect(() => {
    if (isOpen) {
      // Default initial state: full amount to selected method
      setKasAmount(totalCostAmount);
      setKlikAmount(0);
      setPerAmount(0);
      setUyAmount(0);
      setQarzAmount(0);
      setSelectedMethod('TODAY_CASH');
    }
  }, [isOpen, totalCostAmount]);

  // When switching single method: automatically distribute
  const handleSelectSingleMethod = (method: IntakePaymentMethodType) => {
    setSelectedMethod(method);
    if (method === 'TODAY_CASH') {
      setKasAmount(totalCostAmount);
      setKlikAmount(0);
      setPerAmount(0);
      setUyAmount(0);
      setQarzAmount(0);
    } else if (method === 'CLICK') {
      setKasAmount(0);
      setKlikAmount(totalCostAmount);
      setPerAmount(0);
      setUyAmount(0);
      setQarzAmount(0);
    } else if (method === 'BANK_TRANSFER') {
      setKasAmount(0);
      setKlikAmount(0);
      setPerAmount(totalCostAmount);
      setUyAmount(0);
      setQarzAmount(0);
    } else if (method === 'OLD_CASH') {
      setKasAmount(0);
      setKlikAmount(0);
      setPerAmount(0);
      setUyAmount(totalCostAmount);
      setQarzAmount(0);
    } else if (method === 'CREDIT') {
      setKasAmount(0);
      setKlikAmount(0);
      setPerAmount(0);
      setUyAmount(0);
      setQarzAmount(totalCostAmount);
    }
  };

  const currentSplitTotal = useMemo(() => {
    if (selectedMethod !== 'SPLIT') return totalCostAmount;
    return (
      (Number(kasAmount) || 0) +
      (Number(klikAmount) || 0) +
      (Number(perAmount) || 0) +
      (Number(uyAmount) || 0) +
      (Number(qarzAmount) || 0)
    );
  }, [selectedMethod, totalCostAmount, kasAmount, klikAmount, perAmount, uyAmount, qarzAmount]);

  const difference = totalCostAmount - currentSplitTotal;

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (selectedMethod === 'SPLIT') {
      if (Math.abs(difference) > 1) {
        alert(
          `To‘lovlar yig‘indisi (${currentSplitTotal.toLocaleString()} so‘m) nakladnoy summasiga (${totalCostAmount.toLocaleString()} so‘m) teng bo‘lishi shart! Farq: ${difference.toLocaleString()} so‘m`
        );
        return;
      }
    }

    let actualPaid = 0;
    let paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'CREDIT' = 'PAID';
    const splitPayments: any[] = [];

    if (selectedMethod === 'CREDIT') {
      actualPaid = 0;
      paymentStatus = 'CREDIT';
      splitPayments.push({
        amount: totalCostAmount,
        paymentMethod: 'CASH',
        sourceType: 'CREDIT',
        code: 'QARZ',
        note: 'Yetkazib beruvchidan to‘liq qarzga olindi',
      });
    } else if (selectedMethod === 'SPLIT') {
      if (kasAmount > 0) {
        actualPaid += kasAmount;
        splitPayments.push({ amount: kasAmount, paymentMethod: 'CASH', sourceType: 'TODAY_CASH', code: 'KAS' });
      }
      if (klikAmount > 0) {
        actualPaid += klikAmount;
        splitPayments.push({ amount: klikAmount, paymentMethod: 'CLICK', sourceType: 'CLICK', code: 'KLIK' });
      }
      if (perAmount > 0) {
        actualPaid += perAmount;
        splitPayments.push({ amount: perAmount, paymentMethod: 'BANK', sourceType: 'BANK_TRANSFER', code: 'PER' });
      }
      if (uyAmount > 0) {
        actualPaid += uyAmount;
        splitPayments.push({ amount: uyAmount, paymentMethod: 'CASH', sourceType: 'OLD_CASH', code: 'UY' });
      }
      if (qarzAmount > 0) {
        splitPayments.push({ amount: qarzAmount, paymentMethod: 'CASH', sourceType: 'CREDIT', code: 'QARZ' });
      }

      if (actualPaid === 0) paymentStatus = 'CREDIT';
      else if (actualPaid >= totalCostAmount) paymentStatus = 'PAID';
      else paymentStatus = 'PARTIALLY_PAID';
    } else {
      actualPaid = totalCostAmount;
      paymentStatus = 'PAID';
      const codeMap: Record<string, any> = {
        TODAY_CASH: { code: 'KAS', pMethod: 'CASH', sType: 'TODAY_CASH' },
        CLICK: { code: 'KLIK', pMethod: 'CLICK', sType: 'CLICK' },
        BANK_TRANSFER: { code: 'PER', pMethod: 'BANK', sType: 'BANK_TRANSFER' },
        OLD_CASH: { code: 'UY', pMethod: 'CASH', sType: 'OLD_CASH' },
      };
      const info = codeMap[selectedMethod] || { code: 'KAS', pMethod: 'CASH', sType: 'TODAY_CASH' };
      splitPayments.push({
        amount: totalCostAmount,
        paymentMethod: info.pMethod,
        sourceType: info.sType,
        code: info.code,
      });
    }

    onConfirm({
      paymentMethod: selectedMethod,
      paidAmount: actualPaid,
      paymentStatus,
      splitPayments,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-xl w-full border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 flex items-center justify-center font-black shadow-md">
              <Coins className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm">To‘lov va Hisob-Kitob</h3>
              <p className="text-xs text-slate-400">
                {supplierName} • {branchName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Total Cost Highlight */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Kirimning jami summasi:</div>
            <div className="text-xl font-black text-slate-900 dark:text-white">
              {totalCostAmount.toLocaleString()} <span className="text-xs font-normal text-slate-500">so‘m</span>
            </div>
          </div>
          {supplierDebt !== 0 && (
            <div className="text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Firma bo‘yicha joriy qarz:</div>
              <div className="text-sm font-bold text-amber-600 dark:text-amber-400">
                {supplierDebt.toLocaleString()} so‘m
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Method Selection 6 Options */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-bold mb-2">
              To‘lov turini tanlang (6 ta usul):
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {/* 1. Today Cash */}
              <button
                type="button"
                onClick={() => handleSelectSingleMethod('TODAY_CASH')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selectedMethod === 'TODAY_CASH'
                    ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-500/30'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Coins className="w-4 h-4 text-emerald-600" />
                  <span className="text-[10px] font-black bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded">
                    KAS
                  </span>
                </div>
                <div className="font-bold text-xs">Bugungi naqd pul</div>
                <div className="text-[10px] text-slate-500">Filial kassasidan</div>
              </button>

              {/* 2. Click */}
              <button
                type="button"
                onClick={() => handleSelectSingleMethod('CLICK')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selectedMethod === 'CLICK'
                    ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 ring-2 ring-blue-500/30'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <span className="text-[10px] font-black bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded">
                    KLIK
                  </span>
                </div>
                <div className="font-bold text-xs">Click / Karta</div>
                <div className="text-[10px] text-slate-500">Kassa o‘zgarmaydi</div>
              </button>

              {/* 3. Bank Transfer */}
              <button
                type="button"
                onClick={() => handleSelectSingleMethod('BANK_TRANSFER')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selectedMethod === 'BANK_TRANSFER'
                    ? 'border-indigo-600 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 ring-2 ring-indigo-500/30'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Building className="w-4 h-4 text-indigo-600" />
                  <span className="text-[10px] font-black bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded">
                    PER
                  </span>
                </div>
                <div className="font-bold text-xs">Bank o‘tkazmasi</div>
                <div className="text-[10px] text-slate-500">Hisob raqamdan</div>
              </button>

              {/* 4. Old Cash */}
              <button
                type="button"
                onClick={() => handleSelectSingleMethod('OLD_CASH')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selectedMethod === 'OLD_CASH'
                    ? 'border-purple-600 bg-purple-50/80 dark:bg-purple-950/40 text-purple-900 dark:text-purple-200 ring-2 ring-purple-500/30'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <History className="w-4 h-4 text-purple-600" />
                  <span className="text-[10px] font-black bg-purple-100 dark:bg-purple-900/60 text-purple-700 dark:text-purple-300 px-1.5 py-0.5 rounded">
                    UY
                  </span>
                </div>
                <div className="font-bold text-xs">Eski mablag‘</div>
                <div className="text-[10px] text-slate-500">Avans qoldig‘idan</div>
              </button>

              {/* 5. Credit (Qarz) */}
              <button
                type="button"
                onClick={() => handleSelectSingleMethod('CREDIT')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selectedMethod === 'CREDIT'
                    ? 'border-amber-600 bg-amber-50/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 ring-2 ring-amber-500/30'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span className="text-[10px] font-black bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded">
                    QARZ
                  </span>
                </div>
                <div className="font-bold text-xs">Qarz (Nasiya)</div>
                <div className="text-[10px] text-slate-500">To‘lovsiz kirim</div>
              </button>

              {/* 6. Mixed / Split */}
              <button
                type="button"
                onClick={() => setSelectedMethod('SPLIT')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  selectedMethod === 'SPLIT'
                    ? 'border-rose-600 bg-rose-50/80 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 ring-2 ring-rose-500/30'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Split className="w-4 h-4 text-rose-600" />
                  <span className="text-[10px] font-black bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded">
                    MIX
                  </span>
                </div>
                <div className="font-bold text-xs">Aralash to‘lov</div>
                <div className="text-[10px] text-slate-500">Bo‘lib to‘lash</div>
              </button>
            </div>
          </div>

          {/* Mixed / Split Breakdown Form */}
          {selectedMethod === 'SPLIT' && (
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5 animate-in fade-in duration-150">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                <span>To‘lov turlarini taqsimlang:</span>
                <span className={difference === 0 ? 'text-emerald-600 font-bold' : 'text-red-500 font-bold'}>
                  {difference === 0 ? '✓ To‘liq mos keldi' : `Qoldiq: ${difference.toLocaleString()} so‘m`}
                </span>
              </div>

              {/* KAS */}
              <div className="flex items-center justify-between gap-2">
                <span className="w-32 font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-emerald-500" /> KAS (Bugungi naqd):
                </span>
                <input
                  type="number"
                  min="0"
                  value={kasAmount || ''}
                  onChange={(e) => setKasAmount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-right font-bold"
                />
              </div>

              {/* KLIK */}
              <div className="flex items-center justify-between gap-2">
                <span className="w-32 font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-blue-500" /> KLIK (Click):
                </span>
                <input
                  type="number"
                  min="0"
                  value={klikAmount || ''}
                  onChange={(e) => setKlikAmount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-right font-bold"
                />
              </div>

              {/* PER */}
              <div className="flex items-center justify-between gap-2">
                <span className="w-32 font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5 text-indigo-500" /> PER (Bank):
                </span>
                <input
                  type="number"
                  min="0"
                  value={perAmount || ''}
                  onChange={(e) => setPerAmount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-right font-bold"
                />
              </div>

              {/* UY */}
              <div className="flex items-center justify-between gap-2">
                <span className="w-32 font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-purple-500" /> UY (Eski pul):
                </span>
                <input
                  type="number"
                  min="0"
                  value={uyAmount || ''}
                  onChange={(e) => setUyAmount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-right font-bold"
                />
              </div>

              {/* QARZ */}
              <div className="flex items-center justify-between gap-2">
                <span className="w-32 font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> QARZ (Nasiya):
                </span>
                <input
                  type="number"
                  min="0"
                  value={qarzAmount || ''}
                  onChange={(e) => setQarzAmount(Number(e.target.value) || 0)}
                  placeholder="0"
                  className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-right font-bold text-amber-600"
                />
              </div>

              {difference !== 0 && (
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (difference > 0) setQarzAmount((prev) => prev + difference);
                    }}
                    className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                  >
                    Qolgan {difference.toLocaleString()} so‘mni qarzga o‘tkazish
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
              To‘lov bo‘yicha izoh (ixtiyoriy)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Masalan: Haydovchiga berildi, kvitansiya №482..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-hidden"
            />
          </div>

          {/* Summary Box */}
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl border border-emerald-200 dark:border-emerald-900/40 text-emerald-900 dark:text-emerald-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {selectedMethod === 'CREDIT'
                  ? 'Kirim qarzga qabul qilinadi. Kassa o‘zgarmaydi.'
                  : selectedMethod === 'TODAY_CASH'
                  ? 'Kassadan naqd pul yechiladi va kassa balansida aks etadi.'
                  : 'Tranzaksiya moliyaviy audit jurnalida qayd etiladi.'}
              </span>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={selectedMethod === 'SPLIT' && Math.abs(difference) > 1}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Kirimni tasdiqlash va yakunlash</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
