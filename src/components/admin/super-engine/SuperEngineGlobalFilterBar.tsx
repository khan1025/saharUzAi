import React from 'react';
import { EngineTimePeriod, GlobalFilterState } from '../../../services/superAdminEngineService';
import { db } from '../../../services/database';
import { Filter, Calendar, Layers, Truck, RotateCcw } from 'lucide-react';
import { SuperEngineTopSelector } from './SuperEngineTopSelector';

interface Props {
  filter: GlobalFilterState;
  onChange: (next: GlobalFilterState) => void;
  showTopLimit?: boolean;
}

export const SuperEngineGlobalFilterBar: React.FC<Props> = ({
  filter,
  onChange,
  showTopLimit = true,
}) => {
  const categories = db.getCategories();

  const periods: { id: EngineTimePeriod; label: string }[] = [
    { id: 'today', label: 'Bugun' },
    { id: 'yesterday', label: 'Kecha' },
    { id: '7d', label: '7 kun' },
    { id: '14d', label: '14 kun' },
    { id: '30d', label: '30 kun' },
    { id: 'this_week', label: 'Shu hafta' },
    { id: 'last_week', label: 'O‘tgan hafta' },
    { id: 'this_month', label: 'Shu oy' },
    { id: 'last_month', label: 'O‘tgan oy' },
    { id: 'this_quarter', label: 'Shu chorak' },
    { id: 'this_year', label: 'Shu yil' },
    { id: 'last_year', label: 'O‘tgan yil' },
    { id: 'custom', label: 'Boshqa...' },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 mb-5 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
            <Filter className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
              Global Filter & Davr
            </h4>
            <p className="text-[11px] text-slate-500">Real vaqt monitoringi va filtrlash</p>
          </div>
        </div>

        {showTopLimit && (
          <SuperEngineTopSelector
            value={filter.topLimit}
            onChange={(topLimit) => onChange({ ...filter, topLimit })}
          />
        )}
      </div>

      {/* Period Pills */}
      <div className="overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5 flex items-center gap-1.5">
        {periods.map((p) => {
          const isActive = filter.period === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange({ ...filter, period: p.id })}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Custom Date Inputs if 'custom' is selected */}
      {filter.period === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <Calendar className="w-3.5 h-3.5" />
            <span>Dan:</span>
            <input
              type="date"
              value={filter.customFrom || ''}
              onChange={(e) => onChange({ ...filter, customFrom: e.target.value })}
              className="px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <span>Gacha:</span>
            <input
              type="date"
              value={filter.customTo || ''}
              onChange={(e) => onChange({ ...filter, customTo: e.target.value })}
              className="px-2.5 py-1 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>
      )}

      {/* Category & Delivery Selectors */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
        <div>
          <label className="text-[10px] text-slate-500 font-medium mb-1 block">Kategoriya</label>
          <select
            value={filter.categoryId || 'ALL'}
            onChange={(e) => onChange({ ...filter, categoryId: e.target.value === 'ALL' ? undefined : e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
          >
            <option value="ALL">Barcha kategoriyalar</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name_uz || c.nameUz}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[10px] text-slate-500 font-medium mb-1 block">Yetkazish turi</label>
          <select
            value={filter.deliveryType || 'all'}
            onChange={(e) => onChange({ ...filter, deliveryType: e.target.value as any })}
            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
          >
            <option value="all">Hammasi</option>
            <option value="delivery">Yetkazib berish (Kuryer)</option>
            <option value="pickup">Olib ketish (Samovivoz)</option>
          </select>
        </div>

        <div>
          <label className="text-[10px] text-slate-500 font-medium mb-1 block">Status</label>
          <select
            value={filter.orderStatus || 'ALL'}
            onChange={(e) => onChange({ ...filter, orderStatus: e.target.value === 'ALL' ? undefined : e.target.value })}
            className="w-full px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
          >
            <option value="ALL">Barcha statuslar</option>
            <option value="Yetkazildi">Yetkazildi (Delivered)</option>
            <option value="Yetkazilmoqda">Yetkazilmoqda</option>
            <option value="Tayyorlanmoqda">Tayyorlanmoqda</option>
            <option value="Qabul qilindi">Qabul qilindi</option>
            <option value="Yangi">Yangi</option>
            <option value="Bekor qilindi">Bekor qilindi</option>
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() =>
              onChange({
                period: 'today',
                topLimit: 10,
                deliveryType: 'all',
                orderStatus: undefined,
                categoryId: undefined,
                promoFilter: 'all',
              })
            }
            className="w-full flex items-center justify-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl font-semibold transition-all"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
