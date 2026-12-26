import React, { useState, useEffect, useCallback } from 'react';
import { Bot, Sparkles, ShieldCheck, Send, AlertCircle } from 'lucide-react';
import { authService } from '../../../services/authService';
import { getTashkentDateString } from '../../../utils/tashkentDate';
import type { HqAiAnalysisResponse, HqDateRangePreset } from '../../../types';
import { HqDateFilterBar } from './hqShared';

interface HqAiAnalystViewProps {
  showToast: (msg: string, type: 'success' | 'warning' | 'info') => void;
}

const PRESET_QUESTIONS = [
  'Qaysi filial eng yuqori sof foyda marjasiga ega va nima uchun?',
  'Qaysi filiallarda zaxira yetishmovchiligi yoki ortiqcha yuklama bor?',
  'Buyurtmalarni bekor qilish va qaytarish darajasi yuqori filiallar bormi?',
  'Savdo hajmi va haqiqiy foyda o‘rtasidagi asosiy farqlar nimada?',
];

export const HqAiAnalystView: React.FC<HqAiAnalystViewProps> = ({ showToast }) => {
  const [preset, setPreset] = useState<HqDateRangePreset>('this_month');
  const [startDate, setStartDate] = useState<string>(() => getTashkentDateString());
  const [endDate, setEndDate] = useState<string>(() => getTashkentDateString());
  const [question, setQuestion] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<HqAiAnalysisResponse | null>(null);

  const runAnalysis = useCallback(
    async (overrideQuestion?: string) => {
      setLoading(true);
      try {
        const qToUse = overrideQuestion !== undefined ? overrideQuestion : question;
        const res = await fetch('/api/admin/hq/ai-analyst', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...authService.getAdminAuthHeaders(),
          },
          body: JSON.stringify({
            preset,
            startDate: preset === 'custom' ? startDate : undefined,
            endDate: preset === 'custom' ? endDate : undefined,
            question: qToUse.trim() || undefined,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          showToast(json.error || 'AI tahlilini olishda xatolik', 'warning');
          return;
        }
        setAnalysis(json);
      } catch (err: any) {
        showToast(err?.message || 'Tarmoq xatosi', 'warning');
      } finally {
        setLoading(false);
      }
    },
    [preset, startDate, endDate, question, showToast]
  );

  useEffect(() => {
    runAnalysis('');
  }, [preset]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="bg-[#10182B] text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-slate-800 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black">SAHAR AI Business Analyst</h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Faqat haqiqiy bazadagi tasdiqlangan ma’lumotlarga asoslangan tahlil. Narx, qoldiq yoki buyurtmalarni avtomatik o‘zgartirmaydi.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold shrink-0">
          <ShieldCheck className="w-4 h-4" />
          <span>Faqat o‘qish (Advisory Only)</span>
        </span>
      </div>

      <HqDateFilterBar
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        periodMeta={analysis?.period}
        loading={loading}
        onPresetChange={setPreset}
        onStartDateChange={setStartDate}
        onEndDateChange={setEndDate}
        onRefresh={() => runAnalysis()}
      />

      {/* Question Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAnalysis();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Biznes savolingizni kiriting (masalan: Nega Chilonzor filialida bekor qilish oshdi?)..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:border-slate-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-[#E51F2B] hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{loading ? 'Tahlil qilinmoqda...' : 'Tahlil qilish'}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {PRESET_QUESTIONS.map((pq) => (
            <button
              key={pq}
              type="button"
              onClick={() => {
                setQuestion(pq);
                runAnalysis(pq);
              }}
              className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
            >
              {pq}
            </button>
          ))}
        </div>
      </div>

      {/* Executive Summary */}
      {analysis && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-600">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Boshqaruv Xulosasi</span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{analysis.model_used}</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
            {analysis.executive_summary}
          </p>
        </div>
      )}

      {/* Grounded Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {(analysis?.insights || []).map((ins) => (
          <div
            key={ins.id}
            className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col justify-between space-y-3"
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      ins.severity === 'HIGH'
                        ? 'bg-rose-100 text-rose-800'
                        : ins.severity === 'MEDIUM'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {ins.category}
                  </span>
                  <span className="text-xs font-black text-slate-900">{ins.branch_name}</span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">{ins.reporting_period}</span>
              </div>

              <h3 className="text-sm font-bold text-slate-900">{ins.finding}</h3>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                {ins.supporting_metrics.map((sm, idx) => (
                  <div key={idx} className="p-2 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-semibold text-slate-500 truncate">{sm.label}</div>
                    <div className="text-xs font-black text-slate-900 tabular-nums mt-0.5">{sm.value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-start gap-1.5 text-slate-500">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                <span>{ins.confidence_and_limitations}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200/70 text-blue-900 font-semibold">
                Tavsiya: {ins.suggested_action}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
