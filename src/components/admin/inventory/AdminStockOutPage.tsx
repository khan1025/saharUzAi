import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowRight,
  TrendingDown,
  Search,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Package,
  Calendar,
  Layers,
  FileText,
  User,
  Building2,
  Trash2,
  RotateCcw,
  Check,
  X,
  Clock,
  Printer,
  Copy,
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { db } from '../../../services/database';
import { authService } from '../../../services/authService';
import { Product, StockMovement } from '../../../types';
import { formatMoney } from '../../../utils/formatters';
import { haptic } from '../../../utils/haptic';

interface AdminStockOutPageProps {
  onNavigateModule?: (mod: string) => void;
  showToast?: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const AdminStockOutPage: React.FC<AdminStockOutPageProps> = ({
  onNavigateModule,
  showToast: propShowToast,
}) => {
  const { showToast: appShowToast, adminUser, products } = useApp();

  const showToast = (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => {
    if (propShowToast) propShowToast(msg, type);
    else appShowToast(msg, type === 'error' ? 'warning' : (type || 'info'));
  };

  const isSuperAdmin = adminUser?.role === 'super_admin';
  const activeBranches = useMemo(() => db.getBranches(false), []);
  const defaultBranchId = adminUser?.branch_id || activeBranches[0]?.id || db.getDefaultBranchId();
  const [selectedBranchId, setSelectedBranchId] = useState<string>(defaultBranchId);
  const effectiveBranchId = isSuperAdmin ? selectedBranchId : (adminUser?.branch_id || defaultBranchId);
  const effectiveBranch = useMemo(
    () => activeBranches.find((b) => b.id === effectiveBranchId) || db.getBranchById(effectiveBranchId),
    [activeBranches, effectiveBranchId]
  );

  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  // Modal State
  const [isNewOutModalOpen, setIsNewOutModalOpen] = useState(false);

  // Form State
  const [selectedProductId, setSelectedProductId] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [quantity, setQuantity] = useState<number>(1);
  const [reason, setReason] = useState<'LOSS' | 'DAMAGE' | 'EXPIRY' | 'TRANSFER' | 'DISPATCH'>('DAMAGE');
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');

  // Table search and filters
  const [tableSearch, setTableSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'LOSS' | 'DAMAGE' | 'EXPIRY' | 'TRANSFER'>('ALL');

  // Load branch-scoped outward movements & write-offs from db
  useEffect(() => {
    try {
      const targetBr = effectiveBranchId;
      const all = db.getStockMovements();
      const outOnly = all.filter((m) => {
        const isOut =
          m.type === 'LOSS' ||
          m.type === 'TRANSFER' ||
          (m as any).type === 'DAMAGE' ||
          (m as any).type === 'EXPIRY' ||
          (m as any).type === 'DISPATCH' ||
          (m as any).quantityChange < 0;
        if (!isOut) return false;
        const mBranch = m.branch_id || (m as any).branchId || db.getDefaultBranchId();
        return !targetBr || mBranch === targetBr;
      });
      const writeOffs = db.getWriteOffs(targetBr);
      const existingRefs = new Set(outOnly.map((m) => m.reference_id || m.id));
      const merged: StockMovement[] = [...outOnly];
      for (const wo of writeOffs) {
        if (!existingRefs.has(wo.id)) {
          merged.push({
            id: wo.id,
            product_id: wo.productId,
            product_name: wo.productName,
            branch_id: wo.branch_id,
            warehouse_id: wo.warehouse_id,
            type: 'LOSS',
            quantity: wo.quantity,
            cost_price: wo.unitCost,
            balance_after: 0,
            reference_id: wo.id,
            date: wo.createdAt.slice(0, 10),
            created_by: wo.writtenOffBy,
            created_at: wo.createdAt,
            reason: wo.reason,
            notes: wo.notes,
            total_cost: wo.totalCost,
          } as any);
        }
      }
      merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setMovements(merged);
    } catch {
      // ignore
    }
  }, [refreshTrigger, effectiveBranchId]);

  // Selected product
  const selectedProduct = useMemo(() => {
    return products.find((p) => p.id === selectedProductId) || null;
  }, [products, selectedProductId]);

  // Search products for selector
  const searchedProducts = useMemo(() => {
    if (!productSearch.trim()) return products.slice(0, 10);
    const q = productSearch.toLowerCase();
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.includes(q)) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      )
      .slice(0, 15);
  }, [products, productSearch]);

  const getBranchStockQty = (p: Product): number => {
    const hasBrInv = db.getBranchInventory(effectiveBranchId).length > 0;
    if (hasBrInv) {
      return db.getProductBranchAvailability(effectiveBranchId, p.id).available_quantity;
    }
    return Number(p.stock ?? (p as any).stock_quantity ?? 0);
  };

  // Submit new Stock Out (branch-isolated via server API + safe fallback)
  const handleCreateStockOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      showToast('Iltimos, mahsulotni tanlang', 'warning');
      return;
    }

    if (quantity <= 0) {
      showToast('Chiqim miqdori 0 dan katta bo‘lishi kerak', 'warning');
      return;
    }

    const currentStock = getBranchStockQty(selectedProduct);
    if (quantity > currentStock) {
      showToast(`Filial omborida yetarli qoldiq yo‘q (Mavjud: ${currentStock} ${selectedProduct.unit})`, 'error');
      return;
    }

    haptic.impact('medium');
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const branchView = db.getProductBranchView(effectiveBranchId, selectedProduct.id);
    const costPrice = Number(branchView?.branch_cost_price ?? branchView?.cost_price ?? selectedProduct.cost_price ?? (selectedProduct as any).costPrice ?? 0);
    const reasonMapped = reason === 'EXPIRY' ? 'EXPIRED' : reason === 'DAMAGE' ? 'DAMAGED' : reason;

    let handledRemotely = false;
    try {
      const resp = await fetch('/api/pos/write-offs', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          productId: selectedProduct.id,
          quantity,
          reason: reasonMapped,
          notes: [destination.trim(), notes.trim()].filter(Boolean).join(' • ') || undefined,
          branchId: effectiveBranchId,
          branch: effectiveBranch?.name,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.success) {
          handledRemotely = true;
          try {
            const stateRes = await fetch('/api/database/state', { credentials: 'include' });
            if (stateRes.ok) {
              const sJson = await stateRes.json();
              if (sJson?.state) db.loadState(sJson.state);
            }
          } catch {}
        }
      }
    } catch {
      // offline fallback below
    }

    if (!handledRemotely) {
      const res = await db.withBranchStockLocks([{ branchId: effectiveBranchId, productId: selectedProduct.id }], () =>
        db.addWriteOff({
          productId: selectedProduct.id,
          quantity,
          reason: reasonMapped,
          notes: [destination.trim(), notes.trim()].filter(Boolean).join(' • ') || undefined,
          writtenOffBy: adminUser?.name || 'Administrator',
          branch: effectiveBranch?.name || adminUser?.branch || 'Bosh do‘kon',
          branch_id: effectiveBranchId,
        })
      );

      if (!res.success) {
        showToast(res.error || 'Chiqim qilishda xatolik', 'error');
        return;
      }

      const afterAvail = getBranchStockQty(selectedProduct);
      const movement: StockMovement = {
        id: `out-${Date.now().toString()}-${Math.floor(Math.random() * 1000)}`,
        product_id: selectedProduct.id,
        product_name: selectedProduct.name_uz || selectedProduct.nameUz || selectedProduct.name,
        branch_id: effectiveBranchId,
        warehouse_id: effectiveBranch?.warehouse_id,
        type: (reason === 'TRANSFER' ? 'TRANSFER' : 'LOSS') as any,
        quantity,
        cost_price: costPrice,
        selling_price: selectedProduct.price,
        total_cost: costPrice * quantity,
        balance_after: afterAvail,
        reference_id: res.record?.id || `ACT-${Date.now().toString().slice(-6)}`,
        destination: destination.trim() || undefined,
        reason: reason as any,
        notes: notes.trim() || undefined,
        date: today,
        created_by: adminUser?.name || 'Administrator',
        created_at: now.toISOString(),
      } as any;

      db.insertStockMovement(movement);
    }

    setIsNewOutModalOpen(false);
    setSelectedProductId('');
    setProductSearch('');
    setQuantity(1);
    setNotes('');
    setDestination('');
    setRefreshTrigger((v) => v + 1);

    showToast(`«${selectedProduct.name}» (${effectiveBranch?.name || 'Filial'}) muvaffaqiyatli chiqim qilindi (-${quantity} ${selectedProduct.unit})`, 'success');
  };

  // Filtered Table Rows
  const filteredRows = useMemo(() => {
    const q = tableSearch.toLowerCase().trim();
    return movements.filter((m) => {
      const matchSearch =
        !q ||
        (m.product_name && m.product_name.toLowerCase().includes(q)) ||
        (m.reference_id && m.reference_id.toLowerCase().includes(q)) ||
        (m.created_by && m.created_by.toLowerCase().includes(q));

      if (!matchSearch) return false;

      if (typeFilter !== 'ALL') {
        if ((m as any).reason !== typeFilter && m.type !== typeFilter) return false;
      }

      return true;
    });
  }, [movements, tableSearch, typeFilter]);

  // Total summary of stock out
  const stats = useMemo(() => {
    let totalQty = 0;
    let totalCost = 0;
    movements.forEach((m) => {
      totalQty += m.quantity || 0;
      totalCost += (m as any).total_cost || ((m.cost_price || 0) * (m.quantity || 0));
    });
    return { count: movements.length, totalQty, totalCost };
  }, [movements]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* 1. Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-md">
              <ArrowRight className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight font-heading">
                  Tovar Chiqimi & Spisaniye (Stock Out)
                </h1>
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-rose-50 text-rose-700 border border-rose-200">
                  Ombor Chiqimi
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Shikastlangan, yaroqlilik muddati o‘tgan, ichki xarajat yoki filialga o‘tkazilgan tovarlar hisobi
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={effectiveBranchId}
              disabled={!isSuperAdmin}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 disabled:opacity-75"
            >
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  🏪 {b.name} {b.code ? `(${b.code})` : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setIsNewOutModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi chiqim qilish (Spisaniye)</span>
            </button>
          </div>
        </div>

        {/* 2. KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mt-6">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50">
            <div className="text-xs font-semibold text-slate-500">Jami Chiqim Hujjatlari</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{stats.count} ta</div>
            <div className="text-[11px] text-slate-500 mt-0.5">Amalga oshirilgan operatsiyalar</div>
          </div>

          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70">
            <div className="text-xs font-semibold text-amber-700">Chiqim Qilingan Miqdor</div>
            <div className="text-2xl font-black text-amber-700 mt-1">{stats.totalQty.toLocaleString()} dona</div>
            <div className="text-[11px] text-amber-600 mt-0.5">Ombordan chiqarilgan jami hajm</div>
          </div>

          <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/70">
            <div className="text-xs font-semibold text-rose-700">Jami Chiqim Tannarxi</div>
            <div className="text-2xl font-black text-rose-700 mt-1">-{formatMoney(stats.totalCost)}</div>
            <div className="text-[11px] text-rose-600 mt-0.5">Spisaniye va zararlar qiymati</div>
          </div>
        </div>
      </div>

      {/* 3. Search and Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="Tovar nomi, akt raqami bo‘yicha izlash..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1 md:pb-0">
          <button
            type="button"
            onClick={() => setTypeFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              typeFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Barchasi ({stats.count})
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('DAMAGE')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              typeFilter === 'DAMAGE'
                ? 'bg-rose-600 text-white'
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
            }`}
          >
            Shikastlangan
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('EXPIRY')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              typeFilter === 'EXPIRY'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200'
            }`}
          >
            Sroki o‘tgan
          </button>
          <button
            type="button"
            onClick={() => setTypeFilter('TRANSFER')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              typeFilter === 'TRANSFER'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
            }`}
          >
            Filialga o‘tkazish
          </button>
        </div>
      </div>

      {/* 4. Movements Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4">Tovar nomi</th>
                <th className="py-3.5 px-4">Sabab</th>
                <th className="py-3.5 px-4 text-center">Chiqim Miqdori</th>
                <th className="py-3.5 px-4 text-right">Tannarx Summasi</th>
                <th className="py-3.5 px-4">Chiqim Qildi / Qayerga</th>
                <th className="py-3.5 px-4 text-right">Sana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Chiqim yozuvlari topilmadi
                  </td>
                </tr>
              ) : (
                filteredRows.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 leading-tight">
                        {m.product_name}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                        Akt: {m.reference_id || m.id.slice(0, 10)}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 inline-block">
                        {(m as any).reason === 'DAMAGE'
                          ? 'Shikastlangan'
                          : (m as any).reason === 'EXPIRY'
                          ? 'Muddati o‘tgan'
                          : m.type === 'TRANSFER'
                          ? 'Filialga ko‘chirish'
                          : 'Spisaniye'}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-center font-bold text-rose-600">
                      -{m.quantity} dona
                    </td>

                    <td className="py-3 px-4 text-right font-black text-rose-600">
                      -{formatMoney((m as any).total_cost || ((m.cost_price || 0) * m.quantity))}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-800">{m.created_by}</div>
                      {(m as any).destination && (
                        <div className="text-[11px] text-slate-500">Qayerga: {(m as any).destination}</div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right text-xs text-slate-500 font-mono">
                      {m.date || m.created_at?.slice(0, 10)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: NEW STOCK OUT */}
      {isNewOutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden p-6 animate-scale-up space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <ArrowRight className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900 font-heading">
                    Yangi Chiqim Qilish (Spisaniye)
                  </h3>
                  <p className="text-xs text-slate-500">Ombordan mahsulotni rasman chiqarish</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewOutModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStockOut} className="space-y-4">
              {/* Product Search & Select */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Chiqim qilinadigan mahsulotni tanlang:
                </label>
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Nomi yoki shtrixkodi bo‘yicha qidiring..."
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                    {searchedProducts.map((p) => {
                      const isSel = p.id === selectedProductId;
                      const stockVal = getBranchStockQty(p);
                      return (
                        <div
                          key={p.id}
                          onClick={() => {
                            setSelectedProductId(p.id);
                            setProductSearch(p.name);
                          }}
                          className={`p-2.5 flex items-center justify-between text-xs cursor-pointer transition-colors ${
                            isSel ? 'bg-rose-50 font-bold text-rose-900' : 'hover:bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div>
                            <div>{p.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {p.barcode || p.sku}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              stockVal > 0 ? 'bg-slate-100 text-slate-700' : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            Qoldiq: {stockVal} {p.unit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Quantity and Reason */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Chiqim Miqdori:</label>
                  <input
                    type="number"
                    min={1}
                    max={selectedProduct ? selectedProduct.stock || (selectedProduct as any).stock_quantity || 99999 : 99999}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    required
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Chiqim Sababi:</label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  >
                    <option value="DAMAGE">Shikastlangan / Yaroqsiz</option>
                    <option value="EXPIRY">Muddati o‘tgan (FEFO)</option>
                    <option value="LOSS">Kamomad / Yo‘qolgan</option>
                    <option value="TRANSFER">Filialga o‘tkazish</option>
                    <option value="DISPATCH">Do‘kon / Polka chiqimi</option>
                  </select>
                </div>
              </div>

              {/* Destination / Recipient */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Qayerga / Qabul qiluvchi (ixtiyoriy):
                </label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Masalan: Chirchiq filiali, Spisaniye komissiyasi..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Izoh / Akt tafsiloti:</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Qo‘shimcha sabablar yoki hujjat raqami..."
                  rows={2}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewOutModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-600/20 cursor-pointer"
                >
                  Chiqimni tasdiqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
