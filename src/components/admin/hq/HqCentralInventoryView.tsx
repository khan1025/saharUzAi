import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Package,
  AlertTriangle,
  ArrowLeftRight,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { authService } from '../../../services/authService';
import type {
  HqCentralizedInventoryResponse,
  HqInventoryTransferSuggestion,
} from '../../../types';
import { fmtCompactUzs, fmtNum, fmtUzs } from './hqShared';

interface HqCentralInventoryViewProps {
  onNavigateModule: (modId: string) => void;
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

export const HqCentralInventoryView: React.FC<HqCentralInventoryViewProps> = ({
  onNavigateModule,
  showToast,
}) => {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<HqCentralizedInventoryResponse | null>(null);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'SLOW_MOVING' | 'OVERSTOCKED'>('ALL');
  const [creatingDraftId, setCreatingDraftId] = useState<string | null>(null);

  const loadInventoryIntel = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/hq/inventory-intelligence', {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Ombor nazoratini yuklashda xatolik', 'warning');
        return;
      }
      setData(json);
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadInventoryIntel();
  }, [loadInventoryIntel]);

  const handleOpenTransferDraft = async (sug: HqInventoryTransferSuggestion) => {
    setCreatingDraftId(sug.suggestion_id);
    try {
      const res = await fetch('/api/admin/transfers', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...authService.getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          from_branch_id: sug.from_branch_id,
          to_branch_id: sug.to_branch_id,
          items: [
            {
              product_id: sug.product_id,
              requested_qty: sug.recommended_qty,
              note: `HQ tavsiyasi: ${sug.reason}`,
            },
          ],
          reason: `HQ ombor balansi tavsiyasi (${sug.product_name})`,
          notes: 'Tavsiya asosida yaratilgan QORALAMA (DRAFT) — yuborishdan avval tasdiqlang.',
          auto_submit: false,
          idempotency_key: `hq-sug-${sug.suggestion_id}-${Date.now()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(json.error || 'Transfer qoralamasini yaratishda xatolik', 'warning');
        return;
      }
      showToast(
        `Transfer qoralamasi yaratildi (${sug.from_branch_name} → ${sug.to_branch_name})`,
        'success'
      );
      loadInventoryIntel();
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setCreatingDraftId(null);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = search.toLowerCase().trim();
    return (data?.products || []).filter((p) => {
      if (filterMode === 'LOW_STOCK' && p.low_stock_branches_count === 0) return false;
      if (filterMode === 'OUT_OF_STOCK' && p.out_of_stock_branches_count === 0) return false;
      if (filterMode === 'SLOW_MOVING' && p.slow_moving_branches_count === 0) return false;
      if (filterMode === 'OVERSTOCKED' && p.overstocked_branches_count === 0) return false;
      if (!q) return true;
      return (
        p.product_name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [data?.products, filterMode, search]);

  const s = data?.summary;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div>
          <h1 className="text-base sm:text-lg font-black text-slate-900">
            Markaziy Ombor Nazorati (Centralized Inventory Intelligence)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Filiallar bo‘yicha zaxira muvozanati, kam/tugagan/sekin/ortiqcha mahsulotlar va xavfsiz transfer tavsiyalari. Tavsiyalar avtomatik bajarilmaydi.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateModule('branches')}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Truck className="w-4 h-4" />
            <span>Transferlar bo‘limi</span>
          </button>
          <button
            type="button"
            onClick={loadInventoryIntel}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-[#10182B] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Jami SKU / Qoldiq</div>
          <div className="text-lg font-black text-slate-900 mt-1 tabular-nums">
            {s ? `${fmtNum(s.total_skus)} / ${fmtNum(s.total_units)}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500">{s ? fmtCompactUzs(s.total_stock_value) : '—'}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Kam qoldiq</div>
          <div className="text-lg font-black text-amber-600 mt-1 tabular-nums">
            {s ? fmtNum(s.low_stock_positions_count) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Filial-tovar juftligi</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Tugagan (0)</div>
          <div className="text-lg font-black text-rose-600 mt-1 tabular-nums">
            {s ? fmtNum(s.out_of_stock_positions_count) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Shoshilinch to‘ldirish</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Sekin harakat</div>
          <div className="text-lg font-black text-slate-700 mt-1 tabular-nums">
            {s ? fmtNum(s.slow_moving_positions_count) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">30 kunda kam sotuv</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Ortiqcha zaxira</div>
          <div className="text-lg font-black text-blue-600 mt-1 tabular-nums">
            {s ? fmtNum(s.overstocked_positions_count) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Donor imkoniyati</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500">Faol transferlar</div>
          <div className="text-lg font-black text-indigo-600 mt-1 tabular-nums">
            {s ? fmtNum(s.active_transfers_count) : '—'}
          </div>
          <div className="text-[11px] text-slate-500">Jarayondagi</div>
        </div>
      </div>

      {/* Advisory Transfer Suggestions */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4.5 h-4.5 text-[#E51F2B]" />
            <div>
              <h2 className="text-sm font-black text-slate-900">
                Omborlararo Transfer Tavsiyalari (Faqat maslahat — avtomatik bajarilmaydi)
              </h2>
              <p className="text-[11px] text-slate-500">
                Donor filialdagi band qilingan zaxira (`reserved_quantity`) va 14 kunlik xavfsizlik zaxirasi saqlangan holda hisoblangan.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            Avto-o‘tkazish o‘chirilgan
          </span>
        </div>

        {(data?.transfer_suggestions || []).length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
            Hozircha filiallararo zaxira nomutanosibligi bo‘yicha transfer tavsiyasi aniqlanmadi.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {data!.transfer_suggestions.map((sug) => (
              <div
                key={sug.suggestion_id}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-black text-slate-900">{sug.product_name}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      <strong>{sug.from_branch_name}</strong> (mavjud: {fmtNum(sug.from_available_qty)}, band:{' '}
                      {fmtNum(sug.from_reserved_qty)}) → <strong>{sug.to_branch_name}</strong> (mavjud:{' '}
                      <span className="text-rose-600 font-bold">{fmtNum(sug.to_available_qty)}</span>)
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                      sug.confidence === 'HIGH'
                        ? 'bg-emerald-100 text-emerald-800'
                        : sug.confidence === 'MEDIUM'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {sug.confidence}
                  </span>
                </div>

                <div className="text-[11px] text-slate-500">{sug.reason}</div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/80">
                  <div className="text-xs font-black text-slate-900 tabular-nums">
                    Tavsiya: {fmtNum(sug.recommended_qty)} {sug.unit}
                  </div>
                  <button
                    type="button"
                    disabled={creatingDraftId === sug.suggestion_id}
                    onClick={() => handleOpenTransferDraft(sug)}
                    className="px-3 py-1.5 rounded-xl bg-[#10182B] hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {creatingDraftId === sug.suggestion_id
                        ? 'Yaratilmoqda...'
                        : 'Transfer qoralamasini ochish'}
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cross-branch Stock Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'Barcha SKU' },
                { id: 'LOW_STOCK', label: 'Kam qoldiq' },
                { id: 'OUT_OF_STOCK', label: 'Tugagan' },
                { id: 'SLOW_MOVING', label: 'Sekin harakat' },
                { id: 'OVERSTOCKED', label: 'Ortiqcha' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                  filterMode === f.id
                    ? 'bg-[#10182B] text-white'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Mahsulot yoki shtrixkod..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <tr>
                <th className="text-left px-3.5 py-2.5">Mahsulot</th>
                <th className="text-right px-3 py-2.5">Jami mavjud</th>
                <th className="text-right px-3 py-2.5">Band (Reserved)</th>
                <th className="text-right px-3 py-2.5">Tannarx qiymati</th>
                <th className="text-left px-3 py-2.5">Filiallar kesimidagi holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.slice(0, 80).map((p) => (
                <tr key={p.product_id} className="hover:bg-slate-50/80">
                  <td className="px-3.5 py-2.5">
                    <div className="font-bold text-slate-900">{p.product_name}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {p.barcode || p.product_id} • {p.unit}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-black text-slate-900 tabular-nums">
                    {fmtNum(p.total_available)}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">
                    {fmtNum(p.total_reserved)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {fmtUzs(p.total_stock_cost_value)}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {p.branch_stocks.map((bs) => (
                        <span
                          key={bs.branch_id}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums ${
                            bs.status === 'OUT_OF_STOCK'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : bs.status === 'LOW_STOCK'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : bs.status === 'OVERSTOCKED'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {bs.branch_name}: {fmtNum(bs.available_quantity)}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-xs text-slate-400">
                    Mos mahsulot topilmadi
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
