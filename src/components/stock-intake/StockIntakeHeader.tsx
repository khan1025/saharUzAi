import React, { useState, useEffect } from 'react';
import { Building, MapPin, Calendar, FileText, CheckCircle2, Save, AlertCircle, Clock, Building2, ChevronDown, Check } from 'lucide-react';
import { Branch, Supplier } from '../../types';
import { stockIntakeService } from '../../services/stockIntakeService';
import { SupplierSelectionModal } from './modals/SupplierSelectionModal';

interface StockIntakeHeaderProps {
  branch: string;
  warehouse: string;
  supplierId?: string;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  notes: string;
  isSavingDraft: boolean;
  lastDraftSaveTime?: string;
  isBranchLocked?: boolean;
  onBranchChange: (b: string) => void;
  onWarehouseChange: (w: string) => void;
  onSupplierChange: (id: string, name: string) => void;
  onInvoiceNumberChange: (n: string) => void;
  onInvoiceDateChange: (d: string) => void;
  onNotesChange: (notes: string) => void;
}

export const StockIntakeHeader: React.FC<StockIntakeHeaderProps> = ({
  branch,
  warehouse,
  supplierId,
  supplierName,
  invoiceNumber,
  invoiceDate,
  notes,
  isSavingDraft,
  lastDraftSaveTime,
  isBranchLocked = false,
  onBranchChange,
  onWarehouseChange,
  onSupplierChange,
  onInvoiceNumberChange,
  onInvoiceDateChange,
  onNotesChange,
}) => {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);

  useEffect(() => {
    stockIntakeService.getBranches().then(setBranches);
    stockIntakeService.getSuppliers().then(setSuppliers);
  }, []);

  const selectedSupplier = suppliers.find((s) => s.id === supplierId || s.name === supplierName);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-4 space-y-3.5">
      {/* Top Row: Title + Server Auto-Save Status */}
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">
            Tovar Kirimi Seansi
          </h2>
        </div>

        {/* Server Auto-Save Indicator */}
        <div className="flex items-center gap-1.5 text-[11px] font-mono">
          {isSavingDraft ? (
            <span className="text-amber-500 flex items-center gap-1">
              <span className="w-2 h-2 border border-amber-500 border-t-transparent rounded-full animate-spin" />
              <span>Serverda saqlanmoqda...</span>
            </span>
          ) : lastDraftSaveTime ? (
            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Serverda saqlandi: {lastDraftSaveTime}</span>
            </span>
          ) : (
            <span className="text-slate-400 flex items-center gap-1">
              <Save className="w-3.5 h-3.5" />
              <span>Avtomatik saqlash faol</span>
            </span>
          )}
        </div>
      </div>

      {/* Grid Inputs: Branch, Warehouse, Supplier, Invoice No, Date, Notes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        {/* 1. Branch Selector (Dynamic from DB) */}
        <div className="lg:col-span-2">
          <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1">
            <Building className="w-3.5 h-3.5 text-red-600" />
            <span>Filial (Mustaqil ombor)</span>
          </label>
          <select
            value={branch}
            disabled={isBranchLocked}
            onChange={(e) => onBranchChange(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white outline-hidden cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {branches.length === 0 && branch && (
              <option value={branch}>{branch}</option>
            )}
            {branches.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name} ({b.code || b.id})
              </option>
            ))}
          </select>
        </div>

        {/* 2. Warehouse */}
        <div>
          <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            <span>Ombor joyi</span>
          </label>
          <select
            value={warehouse}
            onChange={(e) => onWarehouseChange(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white outline-hidden cursor-pointer"
          >
            <option value="Asosiy ombor">Asosiy ombor</option>
            <option value="Savdo zali">Savdo zali</option>
            <option value="Zaxira ombori">Zaxira ombori</option>
          </select>
        </div>

        {/* 3. Professional Supplier Selection Trigger (Variant 2 Design) */}
        <div className="lg:col-span-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-slate-700 dark:text-slate-300 font-bold flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-red-600" />
              <span>Yetkazib beruvchi (Firma)</span>
            </label>
            {selectedSupplier?.current_debt ? (
              <span className="text-[10px] font-bold text-red-600 bg-red-50 dark:bg-red-950/40 px-1.5 py-0.2 rounded font-mono">
                Qarz: {selectedSupplier.current_debt.toLocaleString()} so‘m
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setIsSupplierModalOpen(true)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-750 border border-slate-300 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white outline-hidden cursor-pointer flex items-center justify-between gap-2 shadow-xs transition-all text-left"
          >
            <div className="flex items-center gap-2 truncate">
              <Building2 className="w-4 h-4 text-red-600 shrink-0" />
              <span className="truncate">
                {selectedSupplier ? selectedSupplier.name : 'Firma tanlang (133 ta mavjud)...'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0 text-slate-400">
              <span className="text-[11px] font-medium hidden sm:inline">O‘zgartirish</span>
              <ChevronDown className="w-4 h-4" />
            </div>
          </button>
        </div>

        {/* Supplier Selection Modal */}
        <SupplierSelectionModal
          isOpen={isSupplierModalOpen}
          selectedSupplierId={supplierId}
          onSelectSupplier={(id, name) => {
            onSupplierChange(id, name);
            // Refresh suppliers to ensure updated list/debt
            stockIntakeService.getSuppliers().then(setSuppliers);
          }}
          onClose={() => setIsSupplierModalOpen(false)}
        />

        {/* 4. Invoice Date */}
        <div>
          <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>Hujjat sanasi</span>
          </label>
          <input
            type="date"
            value={invoiceDate}
            onChange={(e) => onInvoiceDateChange(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-900 dark:text-white outline-hidden"
          />
        </div>
      </div>

      {/* Row 2: Invoice Number & Notes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
        <div>
          <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1 flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-slate-400" />
            <span>Nakladnoy / Hisob-faktura №</span>
          </label>
          <input
            type="text"
            value={invoiceNumber}
            onChange={(e) => onInvoiceNumberChange(e.target.value)}
            placeholder="Masalan: 1042-N"
            className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-mono font-bold outline-hidden"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
            Izoh / Qo‘shimcha eslatma
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Yuk haydovchisi, partiya yoki shartlar bo‘yicha eslatma..."
            className="w-full px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-hidden"
          />
        </div>
      </div>
    </div>
  );
};
