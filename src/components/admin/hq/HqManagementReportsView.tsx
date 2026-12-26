import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Download } from 'lucide-react';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import type {
  HqDateRangePreset,
  HqManagementReportResponse,
  HqManagementReportType,
} from '../../../types';
import { HqDateFilterBar, triggerHqReportDownload } from './hqShared';

interface HqManagementReportsViewProps {
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

const REPORT_TYPES: Array<{ id: HqManagementReportType; label: string }> = [
  { id: 'daily_consolidated', label: 'Kunlik yig‘ma hisobot' },
  { id: 'branch_performance', label: 'Filial samaradorligi' },
  { id: 'weekly', label: 'Haftalik hisobot' },
  { id: 'monthly', label: 'Oylik hisobot' },
  { id: 'branch_comparison', label: 'Filiallar taqqoslash' },
  { id: 'inventory_movement', label: 'Ombor harakati' },
  { id: 'financial_performance', label: 'Moliyaviy natijalar' },
  { id: 'employee_activity', label: 'Xodimlar faoliyati' },
  { id: 'kpi_achievement', label: 'KPI bajarilishi' },
];

export const HqManagementReportsView: React.FC<HqManagementReportsViewProps> = ({ showToast }) => {
  const [reportType, setReportType] = useState<HqManagementReportType>('daily_consolidated');
  const [preset, setPreset] = useState<HqDateRangePreset>('today');
  const [startDate, setStartDate] = useState<string>(() => getTashkentDateString());
  const [endDate, setEndDate] = useState<string>(() => getTashkentDateString());
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<HqManagementReportResponse | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('reportType', reportType);
      qs.set('preset', preset);
      if (preset === 'custom') {
        qs.set('startDate', startDate);
        qs.set('endDate', endDate);
      }
      const res = await fetch(`/api/admin/hq/reports?${qs.toString()}`, {
        credentials: 'include',
        headers: { ...authService.getAdminAuthHeaders() },
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Hisobotni yuklashda xatolik', 'warning');
        return;
      }
      setReport(json);
    } catch (err: any) {
      showToast(err?.message || 'Tarmoq xatosi', 'warning');
    } finally {
      setLoading(false);
    }
  }, [reportType, preset, startDate, endDate, showToast]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = async (format: 'csv' | 'excel' | 'pdf') => {
    const res = await triggerHqReportDownload({
      reportType,
      format,
      preset,
      startDate,
      endDate,
    });
    if (!res.ok) showToast(res.error || 'Eksport xatosi', 'warning');
    else showToast(`Hisobot (${format.toUpperCase()}) yuklab olindi`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-start gap-2.5">
          <FileText className="w-5 h-5 text-[#E51F2B] mt-0.5 shrink-0" />
          <div>
            <h1 className="text-base sm:text-lg font-black text-slate-900">
              Boshqaruv Hisobotlari (Management Reports Center)
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              9 turdagi tarmoq va filial hisobotlari — CSV, Excel (.xls) va PDF eksport imkoniyati bilan.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* 9 Report Type Selector */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 flex flex-wrap gap-1.5 shadow-2xs">
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => setReportType(rt.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              reportType === rt.id
                ? 'bg-[#E51F2B] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {rt.label}
          </button>
        ))}
      </div>

      <HqDateFilterBar
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        periodMeta={report?.period}
        loading={loading}
        onPresetChange={setPreset}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onRefresh={loadReport}
      />

      {/* Report Summary & Table */}
      {report && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="text-sm font-black text-slate-900">{report.title}</div>
            {report.summary_lines.length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                {report.summary_lines.map((line, i) => (
                  <span key={i}>{line}</span>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#10182B] text-white font-bold">
                <tr>
                  {report.columns.map((c) => (
                    <th
                      key={c.key}
                      className={`px-3.5 py-2.5 whitespace-nowrap ${
                        c.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {c.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {report.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/80">
                    {report.columns.map((c) => {
                      const val = row[c.key];
                      const display =
                        val === null || val === undefined
                          ? '—'
                          : typeof val === 'number'
                          ? val.toLocaleString('ru-RU')
                          : String(val);
                      return (
                        <td
                          key={c.key}
                          className={`px-3.5 py-2.5 whitespace-nowrap ${
                            c.align === 'right' ? 'text-right font-semibold' : 'text-left'
                          }`}
                        >
                          {display}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {report.rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={Math.max(1, report.columns.length)}
                      className="px-4 py-8 text-center text-xs text-slate-400"
                    >
                      Tanlangan davr uchun hisobot qatorlari topilmadi
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
