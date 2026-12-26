import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Search,
  Scan,
  Camera,
  Layers,
  History,
  FileSpreadsheet,
  Printer,
  Plus,
  RefreshCw,
  X,
  Check,
  TrendingDown,
  TrendingUp,
  Package,
  ShieldCheck,
  ArrowRight,
  Filter,
  DollarSign,
  ChevronRight,
  Eye,
  SlidersHorizontal,
  FolderTree,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { db } from '../../../services/database';
import { authService } from '../../../services/authService';
import { inventoryService } from '../../../services/inventoryManagementService';
import { InventoryAuditSession, InventoryAuditItem, Product, Category } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { haptic } from '../../../utils/haptic';

interface AdminInventoryAuditPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const AdminInventoryAuditPage: React.FC<AdminInventoryAuditPageProps> = ({
  onNavigateModule,
  showToast: propShowToast,
}) => {
  const { showToast: appShowToast, adminUser, categories, products } = useApp();

  const showToast = useCallback(
    (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => {
      if (propShowToast) propShowToast(msg, type);
      else appShowToast(msg, type === 'error' ? 'warning' : (type || 'info'));
    },
    [propShowToast, appShowToast]
  );

  const isSuperAdmin = adminUser?.role === 'super_admin';
  const activeBranches = useMemo(() => db.getBranches(false), []);
  const defaultBranchId = adminUser?.branch_id || activeBranches[0]?.id || db.getDefaultBranchId();
  const [selectedBranchId, setSelectedBranchId] = useState<string>(defaultBranchId);
  const effectiveBranchId = isSuperAdmin ? selectedBranchId : (adminUser?.branch_id || defaultBranchId);
  const effectiveBranch = useMemo(
    () => activeBranches.find((b) => b.id === effectiveBranchId) || db.getBranchById(effectiveBranchId),
    [activeBranches, effectiveBranchId]
  );

  // View state: 'ACTIVE' (current live session or start prompt) | 'HISTORY' (past completed sessions)
  const [currentView, setCurrentView] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');

  // Sessions from database (branch-filtered)
  const [sessions, setSessions] = useState<InventoryAuditSession[]>([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  // Active in-progress session
  const activeSession = useMemo(() => {
    return sessions.find((s) => s.status === 'IN_PROGRESS') || null;
  }, [sessions]);

  // Selected past session for detail modal
  const [selectedPastSession, setSelectedPastSession] = useState<InventoryAuditSession | null>(null);

  // Modals
  const [isNewSessionModalOpen, setIsNewSessionModalOpen] = useState(false);
  const [isFinalizeModalOpen, setIsFinalizeModalOpen] = useState(false);

  // New Session Form State
  const [newTitle, setNewTitle] = useState('');
  const [newAuditor, setNewAuditor] = useState(adminUser?.name || 'Bosh Administrator');
  const [newScope, setNewScope] = useState<'ALL' | 'CATEGORY'>('ALL');
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Active Session Filter & Search
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'DISCREPANCY' | 'SHORTAGE' | 'SURPLUS' | 'MATCHED' | 'UNCOUNTED'>('ALL');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');

  // Scanner Bar State
  const [barcodeScanInput, setBarcodeScanInput] = useState('');
  const scannerInputRef = useRef<HTMLInputElement>(null);

  // Load sessions from db filtered by branch
  const reloadSessions = useCallback(() => {
    try {
      const defBr = db.getDefaultBranchId();
      const all = db.getInventorySessions().filter((s) => {
        const sBr = s.branchId || defBr;
        return !effectiveBranchId || sBr === effectiveBranchId;
      });
      setSessions(all);
    } catch {
      // ignore
    }
  }, [effectiveBranchId]);

  useEffect(() => {
    reloadSessions();
  }, [reloadSessions, refreshTrigger]);

  // Handle Barcode Scan
  const handleBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const clean = barcodeScanInput.trim();
    if (!clean) return;

    haptic.impact('medium');
    const res = inventoryService.scanItemInInventorySession(activeSession.id, clean, 1);
    if (res.success && res.item) {
      showToast(`«${res.item.productName}» sanaldi: ${res.item.actualQty} ta`, 'success');
      setBarcodeScanInput('');
      setRefreshTrigger((v) => v + 1);
    } else {
      showToast(res.error || `Shtrixkod topilmadi: ${clean}`, 'warning');
    }
  };

  // Start new inventory audit session
  const handleStartSession = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const selectedCat = categories.find((c) => c.id === newCategoryId);
      const session = inventoryService.startInventorySession({
        title: newTitle.trim() || `Rejali inventarizatsiya — ${new Date().toLocaleDateString('uz-UZ')}`,
        conductedBy: newAuditor.trim() || adminUser?.name || 'Administrator',
        branchId: effectiveBranchId,
        branchName: effectiveBranch?.name,
        scope: newScope,
        scopeFilter:
          newScope === 'CATEGORY' && newCategoryId
            ? {
                categoryId: newCategoryId,
                categoryName: selectedCat?.name_uz || selectedCat?.nameRu || 'Kategoriya',
              }
            : undefined,
        notes: newNotes.trim() || undefined,
      });

      setIsNewSessionModalOpen(false);
      setRefreshTrigger((v) => v + 1);
      showToast(`Yangi inventarizatsiya #${session.sessionNumber} (${effectiveBranch?.name || 'Filial'}) boshlandi!`, 'success');
      // focus scanner
      setTimeout(() => scannerInputRef.current?.focus(), 300);
    } catch (err: any) {
      showToast(err?.message || 'Inventarizatsiya boshlashda xatolik', 'error');
    }
  };

  // Update item count directly
  const handleItemCountChange = (productId: string, newActual: number, reason?: any, notes?: string) => {
    if (!activeSession) return;
    haptic.impact('light');
    const safeActual = Math.max(0, newActual);
    inventoryService.updateSessionItemCount(activeSession.id, productId, safeActual, reason, notes);
    setRefreshTrigger((v) => v + 1);
  };

  // Finalize inventory session (safe branch-isolated stock write + server stocktake sync)
  const handleConfirmFinalize = async () => {
    if (!activeSession) return;
    try {
      const res = inventoryService.finalizeInventorySession(
        activeSession.id,
        adminUser?.name || activeSession.conductedBy
      );

      if (res.success) {
        const targetBranchId = activeSession.branchId || effectiveBranchId;
        const changedEntries = activeSession.items
          .filter((it) => it.discrepancyQty !== 0)
          .map((it) => ({ product_id: it.productId, counted_quantity: it.actualQty }));

        if (targetBranchId && changedEntries.length > 0) {
          try {
            const resp = await fetch(`/api/admin/branches/${encodeURIComponent(targetBranchId)}/stocktake`, {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                ...authService.getAdminAuthHeaders(),
              },
              body: JSON.stringify({
                entries: changedEntries,
                notes: `Inventarizatsiya #${activeSession.sessionNumber}`,
              }),
            });
            if (resp.ok) {
              const sRes = await fetch('/api/database/state', { credentials: 'include' });
              if (sRes.ok) {
                const sJson = await sRes.json();
                if (sJson?.state) db.loadState(sJson.state);
              }
            }
          } catch {}
        }

        setIsFinalizeModalOpen(false);
        setRefreshTrigger((v) => v + 1);
        showToast(`Inventarizatsiya #${activeSession.sessionNumber} muvaffaqiyatli yakunlandi va filial qoldiqlari yangilandi!`, 'success');
      } else {
        showToast(res.error || 'Yakunlashda xatolik yuz berdi', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Xatolik', 'error');
    }
  };

  // Filter items in active session
  const filteredActiveItems = useMemo(() => {
    if (!activeSession) return [];
    const q = search.trim().toLowerCase();

    return activeSession.items.filter((it) => {
      // Search match
      const matchesSearch =
        !q ||
        it.productName.toLowerCase().includes(q) ||
        (it.barcode && it.barcode.toLowerCase().includes(q)) ||
        it.productId.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      // Category filter
      if (selectedCategoryFilter !== 'ALL') {
        if (it.categoryName !== selectedCategoryFilter) return false;
      }

      // Tab filter
      const isShortage = it.discrepancyQty < 0;
      const isSurplus = it.discrepancyQty > 0;
      const isMatched = it.discrepancyQty === 0 && it.actualQty > 0;
      const isUncounted = !it.countedAt && it.actualQty === it.theoreticalQty;

      if (filterMode === 'DISCREPANCY') return isShortage || isSurplus;
      if (filterMode === 'SHORTAGE') return isShortage;
      if (filterMode === 'SURPLUS') return isSurplus;
      if (filterMode === 'MATCHED') return isMatched;
      if (filterMode === 'UNCOUNTED') return isUncounted;

      return true;
    });
  }, [activeSession, search, filterMode, selectedCategoryFilter]);

  // Statistics for active session
  const activeStats = useMemo(() => {
    if (!activeSession) {
      return {
        totalItems: 0,
        theoreticalQty: 0,
        actualQty: 0,
        shortageItems: 0,
        shortageCost: 0,
        surplusItems: 0,
        surplusCost: 0,
        matchedItems: 0,
      };
    }

    let shortageItems = 0;
    let surplusItems = 0;
    let matchedItems = 0;

    activeSession.items.forEach((it) => {
      if (it.discrepancyQty < 0) shortageItems++;
      else if (it.discrepancyQty > 0) surplusItems++;
      else if (it.countedAt) matchedItems++;
    });

    return {
      totalItems: activeSession.items.length,
      theoreticalQty: activeSession.theoreticalTotalQty,
      actualQty: activeSession.actualTotalQty,
      shortageItems,
      shortageCost: activeSession.shortageTotalCost,
      surplusItems,
      surplusCost: activeSession.surplusTotalCost,
      matchedItems,
    };
  }, [activeSession]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* 1. Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center shadow-md">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-heading">
                  Inventarizatsiya & Taftish (Inventory Audit)
                </h1>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Ombor Taftishi
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Haqiqiy tovar qoldiqlarini sanash, kamomad va ortiqchalikni aniqlash hamda tasdiqlash
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-auto">
            <select
              value={effectiveBranchId}
              disabled={!isSuperAdmin || Boolean(activeSession)}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-75"
            >
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  🏪 {b.name} {b.code ? `(${b.code})` : ''}
                </option>
              ))}
            </select>
            {/* View switcher */}
            <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setCurrentView('ACTIVE')}
                className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                  currentView === 'ACTIVE'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Faol Taftish
              </button>
              <button
                type="button"
                onClick={() => setCurrentView('HISTORY')}
                className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                  currentView === 'HISTORY'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tarix ({sessions.filter((s) => s.status === 'COMPLETED').length})
              </button>
            </div>

            {/* Start New Button */}
            {!activeSession && (
              <button
                type="button"
                onClick={() => {
                  setNewTitle(`Rejali inventarizatsiya — ${new Date().toLocaleDateString('uz-UZ')}`);
                  setIsNewSessionModalOpen(true);
                }}
                className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-sm transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi inventarizatsiya</span>
              </button>
            )}
          </div>
        </div>

        {/* 2. KPI Cards */}
        {activeSession && currentView === 'ACTIVE' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-6">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold">Tizimdagi Nazariy Qoldiq</span>
                <Layers className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {activeStats.theoreticalQty.toLocaleString()} dona
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {activeStats.totalItems} xil tovar bazada
              </div>
            </div>

            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70">
              <div className="flex items-center justify-between text-blue-700">
                <span className="text-xs font-semibold">Haqiqiy Sanalgan</span>
                <Check className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-black text-blue-700 mt-1">
                {activeStats.actualQty.toLocaleString()} dona
              </div>
              <div className="text-[11px] text-blue-600 mt-0.5">
                {activeStats.theoreticalQty > 0
                  ? `${Math.round((activeStats.actualQty / activeStats.theoreticalQty) * 100)}% sanaldi`
                  : '100%'}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/70">
              <div className="flex items-center justify-between text-rose-700">
                <span className="text-xs font-semibold">Kamomad (Zarar)</span>
                <TrendingDown className="w-4 h-4 text-rose-600" />
              </div>
              <div className="text-2xl font-black text-rose-700 mt-1">
                -{formatMoney(activeStats.shortageCost)}
              </div>
              <div className="text-[11px] text-rose-600 mt-0.5">
                {activeStats.shortageItems} ta tovar bo‘yicha kamomad
              </div>
            </div>

            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/70">
              <div className="flex items-center justify-between text-emerald-700">
                <span className="text-xs font-semibold">Ortiqcha Tovar</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                +{formatMoney(activeStats.surplusCost)}
              </div>
              <div className="text-[11px] text-emerald-600 mt-0.5">
                {activeStats.surplusItems} ta tovar ortiqcha chiqdi
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3. ACTIVE AUDIT SESSION WORKBENCH */}
      {currentView === 'ACTIVE' && (
        <>
          {activeSession ? (
            <div className="space-y-4">
              {/* Active Session Status & Actions Banner */}
              <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider font-mono">
                      FAOL INVENTARIZATSIYA SIKLI #{activeSession.sessionNumber}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                      Qamrov: {activeSession.scope === 'ALL' ? 'Barcha tovarlar' : activeSession.scopeFilter?.categoryName || 'Kategoriya'}
                    </span>
                  </div>
                  <h2 className="text-lg font-black tracking-tight">{activeSession.title}</h2>
                  <p className="text-xs text-slate-400">
                    Mas’ul auditor: <strong>{activeSession.conductedBy}</strong> • Boshlangan sana: {new Date(activeSession.startedAt).toLocaleString('uz-UZ')}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 w-full md:w-auto">
                  <button
                    type="button"
                    onClick={() => setIsFinalizeModalOpen(true)}
                    className="flex-1 md:flex-none px-5 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-xl font-black text-xs shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Inventarizatsiyani Yakunlash</span>
                  </button>
                </div>
              </div>

              {/* Barcode Scanner Quick Input */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <form onSubmit={handleBarcodeScan} className="flex flex-col sm:flex-row items-center gap-3">
                  <div className="relative flex-1 w-full">
                    <Scan className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={scannerInputRef}
                      type="text"
                      value={barcodeScanInput}
                      onChange={(e) => setBarcodeScanInput(e.target.value)}
                      placeholder="Fizik shtrixkod skaneri yoki klaviatura orqali tezkor sanash (Enter bosing)..."
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Scan className="w-4 h-4 text-emerald-400" />
                    <span>Sanash (+1)</span>
                  </button>
                </form>
              </div>

              {/* Filter Tabs & Search */}
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tovar nomi, shtrixkodi bo‘yicha izlash..."
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
                  <button
                    type="button"
                    onClick={() => setFilterMode('ALL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterMode === 'ALL'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Barchasi ({activeStats.totalItems})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('DISCREPANCY')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterMode === 'DISCREPANCY'
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
                    }`}
                  >
                    Farq bor ({activeStats.shortageItems + activeStats.surplusItems})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('SHORTAGE')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterMode === 'SHORTAGE'
                        ? 'bg-rose-600 text-white'
                        : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                    }`}
                  >
                    Kamomad ({activeStats.shortageItems})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('SURPLUS')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                      filterMode === 'SURPLUS'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                    }`}
                  >
                    Ortiqcha ({activeStats.surplusItems})
                  </button>
                </div>
              </div>

              {/* Items Table */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                      <tr>
                        <th className="py-3.5 px-4">Mahsulot</th>
                        <th className="py-3.5 px-4 text-center">Tizimdagi Qoldiq</th>
                        <th className="py-3.5 px-4 text-center">Haqiqiy Sanalgan</th>
                        <th className="py-3.5 px-4 text-center">Farq (Discrepancy)</th>
                        <th className="py-3.5 px-4 text-right">Tannarx / Zarar</th>
                        <th className="py-3.5 px-4">Sabab / Izoh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredActiveItems.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-slate-400">
                            Mos keladigan tovarlar topilmadi
                          </td>
                        </tr>
                      ) : (
                        filteredActiveItems.map((item) => {
                          const isShortage = item.discrepancyQty < 0;
                          const isSurplus = item.discrepancyQty > 0;
                          const isMatched = item.discrepancyQty === 0;

                          return (
                            <tr key={item.productId} className="hover:bg-slate-50/80 transition-colors">
                              {/* Product Info */}
                              <td className="py-3 px-4">
                                <div className="font-bold text-slate-900 leading-tight">
                                  {item.productName}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                                  {item.barcode || 'Shtrixkodsiz'} • Tannarx: {formatMoney(item.costPrice)}
                                </div>
                              </td>

                              {/* Theoretical Qty */}
                              <td className="py-3 px-4 text-center">
                                <span className="font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                                  {item.theoreticalQty} {item.unit}
                                </span>
                              </td>

                              {/* Actual Counted Controls */}
                              <td className="py-3 px-4 text-center">
                                <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 p-1 rounded-xl">
                                  <button
                                    type="button"
                                    onClick={() => handleItemCountChange(item.productId, item.actualQty - 1)}
                                    className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    value={item.actualQty}
                                    onChange={(e) =>
                                      handleItemCountChange(item.productId, parseInt(e.target.value, 10) || 0)
                                    }
                                    className="w-14 text-center bg-transparent font-bold text-slate-900 text-xs focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleItemCountChange(item.productId, item.actualQty + 1)}
                                    className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>

                              {/* Discrepancy */}
                              <td className="py-3 px-4 text-center">
                                {isShortage ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full">
                                    <TrendingDown className="w-3.5 h-3.5" />
                                    {item.discrepancyQty} {item.unit}
                                  </span>
                                ) : isSurplus ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                                    <TrendingUp className="w-3.5 h-3.5" />
                                    +{item.discrepancyQty} {item.unit}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    Mos (0)
                                  </span>
                                )}
                              </td>

                              {/* Discrepancy Cost */}
                              <td className="py-3 px-4 text-right">
                                <div
                                  className={`font-black text-xs ${
                                    isShortage
                                      ? 'text-rose-600'
                                      : isSurplus
                                      ? 'text-emerald-600'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  {isShortage && '-'}
                                  {isSurplus && '+'}
                                  {formatMoney(Math.abs(item.discrepancyCost))}
                                </div>
                              </td>

                              {/* Reason Selector */}
                              <td className="py-3 px-4">
                                {item.discrepancyQty !== 0 ? (
                                  <select
                                    value={item.reason || 'KAMOMAD'}
                                    onChange={(e) =>
                                      handleItemCountChange(
                                        item.productId,
                                        item.actualQty,
                                        e.target.value as any
                                      )
                                    }
                                    className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 focus:outline-none"
                                  >
                                    <option value="KAMOMAD">Yo‘qolgan / Kamomad</option>
                                    <option value="SHIKASTLANGAN">Shikastlangan / Yaroqsiz</option>
                                    <option value="SROK_OTGAN">Muddati o‘tgan</option>
                                    <option value="NOTOGRI_HISOB">Hisob xatosi</option>
                                    <option value="BOSHQA">Boshqa sabab</option>
                                  </select>
                                ) : (
                                  <span className="text-[11px] text-slate-400">Tafovut yo‘q</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Prompt to start session */
            <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center max-w-xl mx-auto shadow-sm space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 font-heading">
                  Hozirda faol inventarizatsiya sessiyasi mavjud emas
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Ombor mahsulotlarini qayta sanash, qoldiqlarni tekshirish va kamomadlarni aniqlash uchun yangi inventarizatsiya jarayonini boshlang.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewTitle(`Rejali inventarizatsiya — ${new Date().toLocaleDateString('uz-UZ')}`);
                  setIsNewSessionModalOpen(true);
                }}
                className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md shadow-emerald-600/20 inline-flex items-center gap-2 cursor-pointer transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi inventarizatsiya boshlash</span>
              </button>
            </div>
          )}
        </>
      )}

      {/* 4. AUDIT HISTORY VIEW */}
      {currentView === 'HISTORY' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm">O‘tgan inventarizatsiyalar tarixi</h3>
            <span className="text-xs text-slate-500">
              Jami: {sessions.filter((s) => s.status === 'COMPLETED').length} ta hisobot
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {sessions
              .filter((s) => s.status === 'COMPLETED')
              .map((sess) => (
                <div
                  key={sess.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-slate-800">
                        #{sess.sessionNumber}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        Yakunlangan
                      </span>
                    </div>
                    <div className="font-bold text-sm text-slate-900">{sess.title}</div>
                    <div className="text-xs text-slate-500">
                      Auditor: <strong>{sess.conductedBy}</strong> • Sana:{' '}
                      {sess.completedAt ? new Date(sess.completedAt).toLocaleString('uz-UZ') : sess.startedAt}
                    </div>
                  </div>

                  <div className="flex items-center gap-5">
                    <div className="text-right">
                      <div className="text-xs text-slate-500">Kamomad</div>
                      <div className="text-sm font-black text-rose-600">
                        -{formatMoney(sess.shortageTotalCost)}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-slate-500">Ortiqcha</div>
                      <div className="text-sm font-black text-emerald-600">
                        +{formatMoney(sess.surplusTotalCost)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedPastSession(sess)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ko‘rish</span>
                    </button>
                  </div>
                </div>
              ))}
            {sessions.filter((s) => s.status === 'COMPLETED').length === 0 && (
              <div className="py-12 text-center text-slate-400 text-xs">
                Hozircha yakunlangan inventarizatsiyalar mavjud emas
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: START NEW INVENTORY SESSION */}
      {isNewSessionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden p-6 animate-scale-up space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900 font-heading">
                    Yangi inventarizatsiya ochish
                  </h3>
                  <p className="text-xs text-slate-500">Ombor taftish jarayonini sozlash</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewSessionModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStartSession} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Sessiya nomi / Sababi:
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mas’ul auditor (Administrator):
                </label>
                <input
                  type="text"
                  required
                  value={newAuditor}
                  onChange={(e) => setNewAuditor(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Taftish doirasi:</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewScope('ALL')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      newScope === 'ALL'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Barcha tovarlar ({products.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewScope('CATEGORY')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      newScope === 'CATEGORY'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Kategoriya bo‘yicha
                  </button>
                </div>
              </div>

              {newScope === 'CATEGORY' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kategoriyani tanlang:</label>
                  <select
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  >
                    <option value="">-- Kategoriyani tanlang --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_uz || c.nameRu || c.id}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Qo‘shimcha izoh (ixtiyoriy):</label>
                <textarea
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Masalan: Oylik rejali ombor qoldig‘i sanog‘i..."
                  rows={2}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewSessionModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Taftishni boshlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: FINALIZE CONFIRMATION MODAL */}
      {isFinalizeModalOpen && activeSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden p-6 animate-scale-up space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900 font-heading">
                    Inventarizatsiyani Yakunlash
                  </h3>
                  <p className="text-xs text-slate-500">#{activeSession.sessionNumber} hisobotini tasdiqlash</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFinalizeModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl text-xs text-amber-800 leading-relaxed flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>DIQQAT:</strong> Ushbu amaldan so‘ng tizimdagi rasmiy ombor qoldiqlari sanalgan real miqdorga to‘g‘rilanadi.
                Barcha kamomad va ortiqchaliklar uchun ombor harakati (`StockMovement`) hamda moliyaviy provodkalar avtomatik yoziladi.
              </div>
            </div>

            {/* Summary details */}
            <div className="bg-slate-50 p-4 rounded-2xl space-y-2 text-xs border border-slate-200">
              <div className="flex justify-between py-1 border-b border-slate-200">
                <span className="text-slate-500">Jami sanalgan tovarlar:</span>
                <span className="font-bold text-slate-900">{activeStats.totalItems} xil tovar</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200 text-rose-600">
                <span>Kamomad (Zarar):</span>
                <span className="font-black">-{formatMoney(activeStats.shortageCost)} ({activeStats.shortageItems} ta)</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-200 text-emerald-600">
                <span>Ortiqcha tovar:</span>
                <span className="font-black">+{formatMoney(activeStats.surplusCost)} ({activeStats.surplusItems} ta)</span>
              </div>
              <div className="flex justify-between py-1 font-bold">
                <span className="text-slate-800">Sof Ta’sir (Net Balance):</span>
                <span className={activeStats.surplusCost - activeStats.shortageCost >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                  {formatMoney(activeStats.surplusCost - activeStats.shortageCost)}
                </span>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsFinalizeModalOpen(false)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Orqaga
              </button>
              <button
                type="button"
                onClick={handleConfirmFinalize}
                className="px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-600/30 cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Tasdiqlash va Qoldiqlarni Yangilash</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: PAST SESSION DETAIL MODAL */}
      {selectedPastSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[85vh] flex flex-col overflow-hidden animate-scale-up">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <span className="font-mono text-xs font-black text-emerald-700">
                  #{selectedPastSession.sessionNumber}
                </span>
                <h3 className="font-extrabold text-base text-slate-900 font-heading">
                  {selectedPastSession.title}
                </h3>
                <p className="text-xs text-slate-500">
                  Auditor: {selectedPastSession.conductedBy} • Yakunlangan:{' '}
                  {selectedPastSession.completedAt ? new Date(selectedPastSession.completedAt).toLocaleString('uz-UZ') : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPastSession(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="text-[11px] text-slate-500">Nazariy Qoldiq</div>
                  <div className="text-base font-black text-slate-900">
                    {selectedPastSession.theoreticalTotalQty} dona
                  </div>
                </div>
                <div className="p-3 bg-blue-50 rounded-xl border border-blue-200">
                  <div className="text-[11px] text-blue-700">Haqiqiy Sanalgan</div>
                  <div className="text-base font-black text-blue-700">
                    {selectedPastSession.actualTotalQty} dona
                  </div>
                </div>
                <div className="p-3 bg-rose-50 rounded-xl border border-rose-200">
                  <div className="text-[11px] text-rose-700">Kamomad</div>
                  <div className="text-base font-black text-rose-700">
                    -{formatMoney(selectedPastSession.shortageTotalCost)}
                  </div>
                </div>
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                  <div className="text-[11px] text-emerald-700">Ortiqcha</div>
                  <div className="text-base font-black text-emerald-700">
                    +{formatMoney(selectedPastSession.surplusTotalCost)}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Tovar</th>
                      <th className="py-2.5 px-3 text-center">Nazariy</th>
                      <th className="py-2.5 px-3 text-center">Sanalgan</th>
                      <th className="py-2.5 px-3 text-center">Farq</th>
                      <th className="py-2.5 px-3 text-right">Zarar/Foyda</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPastSession.items.map((it) => (
                      <tr key={it.productId}>
                        <td className="py-2 px-3 font-medium text-slate-900">{it.productName}</td>
                        <td className="py-2 px-3 text-center text-slate-600">{it.theoreticalQty}</td>
                        <td className="py-2 px-3 text-center font-bold text-slate-900">{it.actualQty}</td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className={`font-bold ${
                              it.discrepancyQty < 0
                                ? 'text-rose-600'
                                : it.discrepancyQty > 0
                                ? 'text-emerald-600'
                                : 'text-slate-400'
                            }`}
                          >
                            {it.discrepancyQty > 0 ? `+${it.discrepancyQty}` : it.discrepancyQty}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-bold">
                          {formatMoney(Math.abs(it.discrepancyCost))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setSelectedPastSession(null)}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
