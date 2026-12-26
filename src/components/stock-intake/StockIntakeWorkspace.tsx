import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Scan,
  Sparkles,
  History,
  Save,
  Building2,
  BarChart3,
  CheckCircle2,
  RotateCcw,
  DollarSign,
  Package,
  Layers,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  X,
  CreditCard,
  Trash2,
} from 'lucide-react';
import { InboundReceipt, InboundReceiptItem, IntakeDraft } from '../../types';
import { stockIntakeService } from '../../services/stockIntakeService';
import { db } from '../../services/database';
import { StockIntakeHeader } from './StockIntakeHeader';
import { StockIntakeNav, IntakeModeTab } from './StockIntakeNav';
import { ModeBarcodeQuickIntake } from './modes/ModeBarcodeQuickIntake';
import { ModeManualSpreadsheet } from './modes/ModeManualSpreadsheet';
import { ModeUnifiedAiScanner } from './modes/ModeUnifiedAiScanner';
import { ModeIntakeHistory } from './modes/ModeIntakeHistory';
import { ModeDraftsManager } from './modes/ModeDraftsManager';
import { ModeSupplierCatalog } from './modes/ModeSupplierCatalog';
import { ModeIntakeAnalytics } from './modes/ModeIntakeAnalytics';
import { PaymentSplitModal, IntakePaymentMethodType } from './modals/PaymentSplitModal';
import { useApp } from '../../context/AppContext';
import { haptic } from '../../utils/haptic';

interface StockIntakeWorkspaceProps {
  initialTab?: IntakeModeTab;
  initialBranchId?: string;
  onExit?: () => void;
  onSuccess?: (receipt: InboundReceipt) => void;
}

export const StockIntakeWorkspace: React.FC<StockIntakeWorkspaceProps> = ({
  initialTab = 'barcode',
  initialBranchId,
  onExit,
  onSuccess,
}) => {
  const { showToast: showAppToast, adminUser, isSuperAdmin } = useApp();
  const showToast = (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => {
    showAppToast(msg, type === 'error' ? 'warning' : (type || 'info'));
  };

  const isBranchLocked = !isSuperAdmin && Boolean(adminUser?.branch_id || adminUser?.branch);

  // 1. Navigation & Mode Tab State
  const [activeTab, setActiveTab] = useState<IntakeModeTab>(initialTab);

  // 2. Session Header State (Resolved dynamically from initialBranchId / adminUser / active branch)
  const [branch, setBranch] = useState<string>(() => {
    const preferredRef =
      (!isSuperAdmin && (adminUser?.branch_id || adminUser?.branch)) ||
      initialBranchId ||
      adminUser?.branch_id ||
      adminUser?.branch;
    const resolved =
      (preferredRef ? db.resolveBranchRef(preferredRef) : undefined) ||
      db.getBranchById(db.getDefaultBranchId()) ||
      db.getBranches(false)[0];
    return resolved?.name || adminUser?.branch || '';
  });
  const [warehouse, setWarehouse] = useState<string>('Asosiy ombor');
  const [supplierId, setSupplierId] = useState<string>('');
  const [supplierName, setSupplierName] = useState<string>('');
  const [supplierDebt, setSupplierDebt] = useState<number>(0);
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState<string>('');

  // 3. Active Intake Items Table
  const [items, setItems] = useState<InboundReceiptItem[]>([]);

  // 4. Drafts & Auto-save State
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [lastDraftSaveTime, setLastDraftSaveTime] = useState<string>('');
  const [draftsCount, setDraftsCount] = useState<number>(0);
  const draftSaveTimeoutRef = useRef<any>(null);

  // 5. Payment Modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load initial drafts count
  const refreshDraftsCount = useCallback(async () => {
    try {
      const drafts = await stockIntakeService.getDrafts();
      setDraftsCount(drafts.length);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshDraftsCount();
    stockIntakeService.getBranches().then((list) => {
      if (!list || list.length === 0) return;
      const preferredRef =
        (!isSuperAdmin && (adminUser?.branch_id || adminUser?.branch)) ||
        initialBranchId ||
        adminUser?.branch_id ||
        adminUser?.branch;
      const matched = preferredRef
        ? list.find((b) => b.id === preferredRef || b.name === preferredRef || b.code === preferredRef)
        : undefined;
      if (matched) {
        setBranch(matched.name);
      } else if (!branch) {
        setBranch(list[0].name);
      }
    });
  }, [refreshDraftsCount, isSuperAdmin, adminUser?.branch_id, adminUser?.branch, initialBranchId]);

  // Real-time Calculations
  const totals = useMemo(() => {
    const totalLines = items.length;
    const totalUnits = items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
    const totalCost = items.reduce(
      (sum, it) => sum + (it.totalPurchaseAmount ?? (Number(it.quantity) || 0) * (Number(it.costPrice) || 0)),
      0
    );
    const estimatedSale = items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.salePrice) || Number(it.costPrice) || 0),
      0
    );
    const expectedProfit = Math.max(0, estimatedSale - totalCost);
    const profitMarginPercent = totalCost > 0 ? Math.round((expectedProfit / totalCost) * 100) : 0;

    return {
      totalLines,
      totalUnits: Math.round(totalUnits * 1000) / 1000,
      totalCost,
      estimatedSale,
      expectedProfit,
      profitMarginPercent,
    };
  }, [items]);

  // Server Auto-Save with 1.2s Debounce
  useEffect(() => {
    if (items.length === 0 && !invoiceNumber && !supplierName) return;

    if (draftSaveTimeoutRef.current) {
      clearTimeout(draftSaveTimeoutRef.current);
    }

    draftSaveTimeoutRef.current = setTimeout(async () => {
      setIsSavingDraft(true);
      try {
        const saved = await stockIntakeService.saveDraft({
          id: currentDraftId || undefined,
          name: `Kirim (${branch}) - ${supplierName || 'Ta’minotchi'}`,
          mode: activeTab === 'manual' || activeTab === 'barcode' || activeTab === 'ai' ? activeTab : 'barcode',
          branch,
          warehouse,
          supplierId,
          supplierName,
          invoiceNumber,
          invoiceDate,
          notes,
          items,
          createdBy: adminUser?.name || 'Admin',
        });
        setCurrentDraftId(saved.id);
        setLastDraftSaveTime(new Date().toLocaleTimeString().slice(0, 5));
        refreshDraftsCount();
      } catch (e) {
        console.warn('[AutoSave Warning]', e);
      } finally {
        setIsSavingDraft(false);
      }
    }, 1200);

    return () => {
      if (draftSaveTimeoutRef.current) clearTimeout(draftSaveTimeoutRef.current);
    };
  }, [items, branch, warehouse, supplierId, supplierName, invoiceNumber, invoiceDate, notes, activeTab, currentDraftId, adminUser?.name, refreshDraftsCount]);

  // Item Handlers
  const handleAddItem = (item: InboundReceiptItem) => {
    setItems((prev) => [item, ...prev]);
  };

  const handleAddMultipleItems = (newItems: InboundReceiptItem[]) => {
    setItems((prev) => [...newItems, ...prev]);
  };

  const handleUpdateItem = (index: number, updates: Partial<InboundReceiptItem>) => {
    setItems((prev) => {
      const next = [...prev];
      if (next[index]) {
        next[index] = { ...next[index], ...updates };
      }
      return next;
    });
  };

  const handleUpdateItemQuantity = (index: number, newQty: number) => {
    setItems((prev) => {
      const next = [...prev];
      if (next[index]) {
        const item = next[index];
        const cost = Number(item.costPrice) || 0;
        next[index] = {
          ...item,
          quantity: newQty,
          packageQuantity: newQty / (item.unitsPerPackage || 1),
          totalPurchaseAmount: Math.round(newQty * cost),
        };
      }
      return next;
    });
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    haptic.selection();
    showToast('Qator o‘chirildi', 'info');
  };

  const handleClearAll = () => {
    if (items.length === 0) return;
    if (confirm('Joriy kirim jadvalidagi barcha tovarlarni tozalashni xohlaysizmi?')) {
      setItems([]);
      showToast('Kirim jadvali tozalandi', 'info');
    }
  };

  // Load Draft
  const handleLoadDraft = (draft: IntakeDraft) => {
    setCurrentDraftId(draft.id);
    if (!isBranchLocked && draft.branch) {
      setBranch(draft.branch);
    }
    setWarehouse(draft.warehouse || 'Asosiy ombor');
    setSupplierId(draft.supplierId || '');
    setSupplierName(draft.supplierName || '');
    setInvoiceNumber(draft.invoiceNumber || '');
    setInvoiceDate(draft.invoiceDate || new Date().toISOString().slice(0, 10));
    setNotes(draft.notes || '');
    setItems(draft.items || []);
    setActiveTab(draft.mode === 'manual' || draft.mode === 'ai' ? draft.mode : 'barcode');
    showToast(`"${draft.name}" qoralamasi tiklandi`, 'success');
  };

  // Final Confirmation Flow
  const handleInitiateConfirmation = () => {
    if (items.length === 0) {
      showToast('Kirim jadvalida kamida 1 ta tovar bo‘lishi shart', 'warning');
      return;
    }
    if (!supplierName.trim()) {
      showToast('Iltimos, yetkazib beruvchi (firma)ni tanlang yoki kiriting', 'warning');
      return;
    }
    setPaymentModalOpen(true);
  };

  const handleFinalConfirmPayment = async (paymentData: {
    paymentMethod: IntakePaymentMethodType;
    paidAmount: number;
    paymentStatus: 'PAID' | 'PARTIALLY_PAID' | 'CREDIT';
    splitPayments?: any[];
    notes?: string;
  }) => {
    setIsSubmitting(true);
    try {
      const result = await stockIntakeService.confirmIntake({
        type: activeTab === 'ai' ? 'waybill_ocr' : activeTab === 'barcode' ? 'barcode' : 'manual',
        arrivalDate: invoiceDate,
        branch,
        warehouse,
        supplier: supplierName.trim(),
        supplierId: supplierId || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        items,
        paymentStatus: paymentData.paymentStatus,
        paidAmount: paymentData.paidAmount,
        paymentMethod: paymentData.paymentMethod as any,
        splitPayments: paymentData.splitPayments,
        notes: paymentData.notes || notes.trim() || undefined,
        idempotencyKey: `intake-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });

      haptic.notification('success');
      showToast(
        `Kirim muvaffaqiyatli qabul qilindi! Hujjat №: ${result.receipt.receiptNumber} (${items.length} ta tovar omborga qo‘shildi)`,
        'success'
      );

      // Clean up server draft if existed
      if (currentDraftId) {
        stockIntakeService.deleteDraft(currentDraftId).catch(() => {});
        setCurrentDraftId(null);
      }

      // Reset workspace
      setItems([]);
      setInvoiceNumber('');
      setNotes('');
      setPaymentModalOpen(false);

      if (onSuccess) onSuccess(result.receipt);
    } catch (err: any) {
      showToast(err.message || 'Kirimni tasdiqlashda xatolik yuz berdi', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 pb-32">
      {/* 1. Global Session Header */}
      <StockIntakeHeader
        branch={branch}
        warehouse={warehouse}
        supplierId={supplierId}
        supplierName={supplierName}
        invoiceNumber={invoiceNumber}
        invoiceDate={invoiceDate}
        notes={notes}
        isSavingDraft={isSavingDraft}
        lastDraftSaveTime={lastDraftSaveTime}
        isBranchLocked={isBranchLocked}
        onBranchChange={(nextBranch) => {
          if (!isBranchLocked) setBranch(nextBranch);
        }}
        onWarehouseChange={setWarehouse}
        onSupplierChange={(id, name) => {
          setSupplierId(id);
          setSupplierName(name);
        }}
        onInvoiceNumberChange={setInvoiceNumber}
        onInvoiceDateChange={setInvoiceDate}
        onNotesChange={setNotes}
      />

      {/* 2. Navigation Tabs (8 Modes) */}
      <StockIntakeNav
        activeTab={activeTab}
        itemsCount={items.length}
        draftsCount={draftsCount}
        onTabChange={setActiveTab}
      />

      {/* 3. Mode Content Rendering */}
      <div>
        {/* Mode 1: Barcode Smart Quick Intake */}
        {activeTab === 'barcode' && (
          <ModeBarcodeQuickIntake
            branch={branch}
            warehouse={warehouse}
            supplierId={supplierId}
            supplierName={supplierName}
            items={items}
            onAddItem={handleAddItem}
            onUpdateItemQuantity={handleUpdateItemQuantity}
            showToast={showToast}
          />
        )}

        {/* Mode 2: Manual Spreadsheet */}
        {activeTab === 'manual' && (
          <ModeManualSpreadsheet
            branch={branch}
            supplierId={supplierId}
            items={items}
            onAddItem={handleAddItem}
            onUpdateItem={handleUpdateItem}
            onRemoveItem={handleRemoveItem}
            showToast={showToast}
          />
        )}

        {/* Mode 3: Unified AI Scanner & Waybill OCR */}
        {activeTab === 'ai' && (
          <ModeUnifiedAiScanner
            branch={branch}
            onSetSupplier={(name, inn) => {
              setSupplierName(name);
            }}
            onSetInvoiceDetails={(num, date) => {
              setInvoiceNumber(num);
              setInvoiceDate(date);
            }}
            onAddItems={handleAddMultipleItems}
            showToast={showToast}
          />
        )}

        {/* Mode 5: Intake History & Reversal */}
        {activeTab === 'history' && (
          <ModeIntakeHistory
            branch={branch}
            showToast={showToast}
          />
        )}

        {/* Mode 6: Server Drafts */}
        {activeTab === 'drafts' && (
          <ModeDraftsManager
            onLoadDraft={handleLoadDraft}
            showToast={showToast}
          />
        )}

        {/* Mode 7: Supplier Catalog */}
        {activeTab === 'suppliers' && (
          <ModeSupplierCatalog
            branch={branch}
            selectedSupplierId={supplierId}
            onSelectSupplier={(id, name) => {
              setSupplierId(id);
              setSupplierName(name);
            }}
            onAddItems={handleAddMultipleItems}
            showToast={showToast}
          />
        )}

        {/* Mode 8: Intake Analytics */}
        {activeTab === 'analytics' && <ModeIntakeAnalytics branch={branch} />}
      </div>

      {/* 4. Sticky Bottom Action Bar (When there are active intake items) */}
      {items.length > 0 && activeTab !== 'history' && activeTab !== 'drafts' && activeTab !== 'analytics' && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 p-3 shadow-2xl">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Totals Summary */}
            <div className="flex items-center gap-4 text-xs">
              <div>
                <span className="text-slate-400">Tovarlar: </span>
                <strong className="text-slate-900 dark:text-white font-black">
                  {totals.totalLines} xil ({totals.totalUnits} dona)
                </strong>
              </div>
              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
              <div>
                <span className="text-slate-400">Jami xarid: </span>
                <strong className="text-red-600 dark:text-red-400 font-black text-sm">
                  {totals.totalCost.toLocaleString()} so‘m
                </strong>
              </div>
              {totals.expectedProfit > 0 && (
                <>
                  <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 hidden md:block" />
                  <div className="hidden md:block">
                    <span className="text-slate-400">Kutilayotgan foyda: </span>
                    <strong className="text-emerald-600 font-bold">
                      +{totals.expectedProfit.toLocaleString()} so‘m ({totals.profitMarginPercent}%)
                    </strong>
                  </div>
                </>
              )}
            </div>

            {/* Buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearAll}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold text-xs cursor-pointer flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Tozalash</span>
              </button>

              <button
                type="button"
                onClick={handleInitiateConfirmation}
                className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-700 hover:from-red-700 hover:to-rose-800 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-all active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Kirimni yakunlash (To‘lov)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Payment & Settlement Modal */}
      <PaymentSplitModal
        isOpen={paymentModalOpen}
        totalCostAmount={totals.totalCost}
        supplierName={supplierName || 'Ta’minotchi'}
        supplierDebt={supplierDebt}
        branchName={branch}
        onConfirm={handleFinalConfirmPayment}
        onClose={() => setPaymentModalOpen(false)}
      />
    </div>
  );
};
