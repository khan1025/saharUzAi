import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  Search,
  ArrowLeft,
  X,
  Phone,
  User,
  ArrowUpDown,
  Check,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  TrendingUp,
  Clock,
} from 'lucide-react';
import { Supplier } from '../../../types';
import { stockIntakeService } from '../../../services/stockIntakeService';
import { haptic } from '../../../utils/haptic';

interface SupplierSelectionModalProps {
  isOpen: boolean;
  selectedSupplierId?: string;
  onSelectSupplier: (id: string, name: string) => void;
  onClose: () => void;
}

type FilterTab = 'ALL' | 'DEBTORS' | 'NO_DEBT';
type SortOption = 'NAME_ASC' | 'NAME_DESC' | 'DEBT_DESC' | 'DEBT_ASC' | 'RECENT';

export const SupplierSelectionModal: React.FC<SupplierSelectionModalProps> = ({
  isOpen,
  selectedSupplierId,
  onSelectSupplier,
  onClose,
}) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('NAME_ASC');
  const [tempSelectedId, setTempSelectedId] = useState<string>(selectedSupplierId || '');

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Debounce search query 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load suppliers on open
  useEffect(() => {
    if (isOpen) {
      setIsLoading(true);
      stockIntakeService
        .getSuppliers()
        .then((data) => {
          setSuppliers(data);
          if (selectedSupplierId) {
            setTempSelectedId(selectedSupplierId);
          }
        })
        .finally(() => setIsLoading(false));
    }
  }, [isOpen, selectedSupplierId]);

  // Counts for tabs
  const { debtorsCount, noDebtCount } = useMemo(() => {
    let debtors = 0;
    let noDebt = 0;
    suppliers.forEach((s) => {
      if ((s.current_debt || 0) > 0) debtors++;
      else noDebt++;
    });
    return { debtorsCount: debtors, noDebtCount: noDebt };
  }, [suppliers]);

  // Filtered and Sorted suppliers
  const filteredSuppliers = useMemo(() => {
    let list = [...suppliers];

    // Filter tab
    if (activeFilter === 'DEBTORS') {
      list = list.filter((s) => (s.current_debt || 0) > 0);
    } else if (activeFilter === 'NO_DEBT') {
      list = list.filter((s) => (s.current_debt || 0) <= 0);
    }

    // Search query
    if (debouncedQuery) {
      list = list.filter((s) => {
        const nameMatch = (s.name || '').toLowerCase().includes(debouncedQuery);
        const contactMatch = (s.contact_person || (s as any).contactPerson || '').toLowerCase().includes(debouncedQuery);
        const phoneMatch = (s.phone || '').replace(/\D/g, '').includes(debouncedQuery.replace(/\D/g, ''));
        const companyMatch = ((s as any).company_name || (s as any).companyName || '').toLowerCase().includes(debouncedQuery);
        return nameMatch || contactMatch || phoneMatch || companyMatch;
      });
    }

    // Sorting
    list.sort((a, b) => {
      const debtA = a.current_debt || 0;
      const debtB = b.current_debt || 0;
      const nameA = (a.name || '').toLowerCase();
      const nameB = (b.name || '').toLowerCase();

      switch (sortBy) {
        case 'NAME_ASC':
          return nameA.localeCompare(nameB);
        case 'NAME_DESC':
          return nameB.localeCompare(nameA);
        case 'DEBT_DESC':
          return debtB - debtA;
        case 'DEBT_ASC':
          return debtA - debtB;
        case 'RECENT':
          return (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '');
        default:
          return 0;
      }
    });

    return list;
  }, [suppliers, activeFilter, debouncedQuery, sortBy]);

  const activeSupplier = suppliers.find((s) => s.id === tempSelectedId);

  const handleSelectCard = (s: Supplier) => {
    setTempSelectedId(s.id);
    haptic.selection();
  };

  const handleConfirm = () => {
    if (!tempSelectedId) return;
    const sup = suppliers.find((s) => s.id === tempSelectedId);
    if (sup) {
      haptic.notification('success');
      onSelectSupplier(sup.id, sup.name);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs overscroll-contain animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 w-full h-full sm:h-[90vh] sm:max-w-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200 dark:border-slate-800">
        {/* 7.1. Header: Back, Title, Total Count, SAHAR.UZ Red style */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-red-600 to-rose-700 text-white flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 transition-all text-white cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-base sm:text-lg tracking-tight">Firma tanlash</h3>
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-white font-mono text-[11px] font-bold">
                  {suppliers.length} ta
                </span>
              </div>
              <p className="text-[11px] text-white/80">Tovar kirimi uchun rasmiy yetkazib beruvchini tanlang</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 7.2. Search Bar + 7.5. Sort Dropdown */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Search className="w-4 h-4 text-red-600" />
              </div>
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Firma nomi yoki telefon orqali qidirish..."
                className="w-full pl-9 pr-8 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-base sm:text-xs font-medium text-slate-900 dark:text-white focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-hidden transition-all shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Sorting Select */}
            <div className="relative shrink-0">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-3 py-2.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 outline-hidden cursor-pointer shadow-xs"
              >
                <option value="NAME_ASC">Nomi A–Z</option>
                <option value="NAME_DESC">Nomi Z–A</option>
                <option value="DEBT_DESC">Qarz: Yuqoridan pastga</option>
                <option value="DEBT_ASC">Qarz: Pastdan yuqoriga</option>
                <option value="RECENT">Oxirgi ishlatilgan</option>
              </select>
            </div>
          </div>

          {/* 7.3. Uchta Filter: Barchasi, Qarzdor, Qarzi yo‘q */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveFilter('ALL');
                haptic.selection();
              }}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs ${
                activeFilter === 'ALL'
                  ? 'bg-red-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>Barchasi</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeFilter === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {suppliers.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveFilter('DEBTORS');
                haptic.selection();
              }}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs ${
                activeFilter === 'DEBTORS'
                  ? 'bg-red-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-red-600 border border-red-200 dark:border-red-900/40 hover:bg-red-50/50'
              }`}
            >
              <span>Qarzdor</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeFilter === 'DEBTORS' ? 'bg-white/20 text-white' : 'bg-red-100 dark:bg-red-950/60 text-red-600'
                }`}
              >
                {debtorsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveFilter('NO_DEBT');
                haptic.selection();
              }}
              className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs ${
                activeFilter === 'NO_DEBT'
                  ? 'bg-red-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-emerald-600 border border-emerald-200 dark:border-emerald-900/40 hover:bg-emerald-50/50'
              }`}
            >
              <span>Qarzi yo‘q</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                  activeFilter === 'NO_DEBT'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600'
                }`}
              >
                {noDebtCount}
              </span>
            </button>
          </div>
        </div>

        {/* 7.4. Suppliers List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5" style={{ WebkitOverflowScrolling: 'touch' }}>
          {isLoading ? (
            <div className="py-16 text-center text-slate-400 space-y-2">
              <div className="w-8 h-8 border-3 border-red-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-bold">Firmalar yuklanmoqda...</p>
            </div>
          ) : filteredSuppliers.length === 0 ? (
            <div className="py-16 text-center text-slate-400 space-y-2">
              <Building2 className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="font-bold text-sm text-slate-600 dark:text-slate-300">Hech qanday firma topilmadi</p>
              <p className="text-xs">Qidiruv so‘zini o‘zgartiring yoki filtrni tozalang</p>
            </div>
          ) : (
            filteredSuppliers.map((supplier) => {
              const isSelected = tempSelectedId === supplier.id;
              const hasDebt = (supplier.current_debt || 0) > 0;
              const contact = supplier.contact_person || (supplier as any).contactPerson;

              return (
                <div
                  key={supplier.id}
                  onClick={() => handleSelectCard(supplier)}
                  className={`p-3.5 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 shadow-xs active:scale-[0.99] ${
                    isSelected
                      ? 'border-2 border-red-600 bg-red-50/70 dark:bg-red-950/30 ring-2 ring-red-500/20'
                      : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Logo/Icon */}
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-sm shrink-0 shadow-xs ${
                        isSelected
                          ? 'bg-red-600 text-white'
                          : hasDebt
                          ? 'bg-red-100 dark:bg-red-950/50 text-red-600'
                          : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600'
                      }`}
                    >
                      <Building2 className="w-5 h-5" />
                    </div>

                    {/* Details */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {supplier.name}
                        </h4>
                        {isSelected && (
                          <span className="px-1.5 py-0.2 bg-red-600 text-white rounded text-[10px] font-bold">
                            Tanlangan
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {contact && (
                          <div className="flex items-center gap-1 truncate">
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{contact}</span>
                          </div>
                        )}
                        {supplier.phone && (
                          <div className="flex items-center gap-1 font-mono text-[11px]">
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{supplier.phone}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right side: Debt Badge + Checkmark */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {hasDebt ? (
                      <div className="text-right">
                        <span className="text-[10px] text-red-500 font-bold uppercase tracking-wider block">
                          Qarzdorlik
                        </span>
                        <span className="text-xs font-black text-red-600 font-mono">
                          {supplier.current_debt!.toLocaleString()} so‘m
                        </span>
                      </div>
                    ) : (
                      <div className="text-right">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 text-[11px] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Qarzi yo‘q</span>
                        </span>
                      </div>
                    )}

                    {/* Radio Checkmark */}
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                        isSelected
                          ? 'bg-red-600 text-white'
                          : 'border-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* 7.6. Tanlangan firma paneli (Fixed Bottom Panel) */}
        <div className="p-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shadow-lg shrink-0">
          <div className="min-w-0">
            {activeSupplier ? (
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Tanlangan firma
                </span>
                <div className="flex items-center gap-2">
                  <h5 className="font-black text-sm text-slate-900 dark:text-white truncate">
                    {activeSupplier.name}
                  </h5>
                  {activeSupplier.current_debt ? (
                    <span className="text-[11px] font-bold text-red-600 font-mono">
                      ({activeSupplier.current_debt.toLocaleString()} so‘m)
                    </span>
                  ) : null}
                </div>
              </div>
            ) : (
              <span className="text-xs font-bold text-slate-400 italic">Firma tanlanmagan</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 cursor-pointer"
            >
              Yopish
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!tempSelectedId}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black flex items-center gap-1.5 shadow-md disabled:opacity-40 cursor-pointer active:scale-95 transition-all"
            >
              <span>Davom etish</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
