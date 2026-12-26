import React from 'react';
import { Calendar, RefreshCw, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { authService } from '../../../services/authService';
import type { HqDateRangePreset, HqManagementReportType, HqPeriodMeta } from '../../../types';

export const HQ_DATE_PRESETS: Array<{ id: HqDateRangePreset; label: string }> = [
  { id: 'today', label: 'Bugun' },
  { id: 'yesterday', label: 'Kecha' },
  { id: '7days', label: '7 kun' },
  { id: 'this_month', label: 'Shu oy' },
  { id: 'last_month', label: 'O‘tgan oy' },
  { id: 'custom', label: 'Maxsus sana' },
];

export function fmtUzs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${Math.round(Number(value)).toLocaleString('ru-RU')} so‘m`;
}

export function fmtCompactUzs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  if (Math.abs(n) >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)} mlrd`;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} mln`;
  return Math.round(n).toLocaleString('ru-RU');
}

export function fmtNum(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('ru-RU');
}

export const DeltaIndicator: React.FC<{ delta: number | null | undefined; suffix?: string }> = ({
  delta,
  suffix = '%',
}) => {
  if (delta === null || delta === undefined || !Number.isFinite(Number(delta))) {
    return <span className="text-[11px] font-medium text-slate-400">Oldingi davr yo‘q</span>;
  }
  const n = Number(delta);
  if (n > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600 tabular-nums">
        <TrendingUp className="w-3 h-3" />+{n}
        {suffix}
      </span>
    );
  }
  if (n < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-rose-600 tabular-nums">
        <TrendingDown className="w-3 h-3" />
        {n}
        {suffix}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500 tabular-nums">
      <Minus className="w-3 h-3" />0{suffix}
    </span>
  );
};

interface HqDateFilterBarProps {
  preset: HqDateRangePreset;
  startDate: string;
  endDate: string;
  periodMeta?: HqPeriodMeta | null;
  loading?: boolean;
  onPresetChange: (p: HqDateRangePreset) => void;
  onStartDateChange: (d: string) => void;
  onEndDateChange: (d: string) => void;
  onRefresh: () => void;
}

export const HqDateFilterBar: React.FC<HqDateFilterBarProps> = ({
  preset,
  startDate,
  endDate,
  periodMeta,
  loading,
  onPresetChange,
  onStartDateChange,
  onEndDateChange,
  onRefresh,
}) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
      <div className="flex flex-wrap items-center gap-1.5">
        {HQ_DATE_PRESETS.map((p) => {
          const active = preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onPresetChange(p.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-[#10182B] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {preset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
            />
            <span className="text-xs text-slate-400">—</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-slate-50"
            />
          </div>
        )}

        {periodMeta && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-600 tabular-nums">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>
              {periodMeta.startDate === periodMeta.endDate
                ? periodMeta.startDate
                : `${periodMeta.startDate} .. ${periodMeta.endDate}`}
            </span>
            <span className="text-slate-400">(UZT)</span>
          </div>
        )}

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Yangilash</span>
        </button>
      </div>
    </div>
  );
};

export async function triggerHqReportDownload(params: {
  reportType: HqManagementReportType;
  format: 'csv' | 'excel' | 'pdf';
  preset: HqDateRangePreset;
  startDate?: string;
  endDate?: string;
  branchIds?: string[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const qs = new URLSearchParams();
    qs.set('reportType', params.reportType);
    qs.set('format', params.format);
    qs.set('preset', params.preset);
    if (params.preset === 'custom' && params.startDate && params.endDate) {
      qs.set('startDate', params.startDate);
      qs.set('endDate', params.endDate);
    }
    if (params.branchIds && params.branchIds.length > 0) {
      qs.set('branchIds', params.branchIds.join(','));
    }

    const res = await fetch(`/api/admin/hq/reports/export?${qs.toString()}`, {
      credentials: 'include',
      headers: { ...authService.getAdminAuthHeaders() },
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { ok: false, error: errData.error || `Yuklab olish xatosi (${res.status})` };
    }
    const blob = await res.blob();
    const ext = params.format === 'pdf' ? 'pdf' : params.format === 'excel' ? 'xls' : 'csv';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sahar_hq_${params.reportType}_${new Date().toISOString().slice(0, 10)}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Yuklab olishda xatolik' };
  }
}
