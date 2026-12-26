import React from 'react';
import {
  Camera,
  ListPlus,
  QrCode,
  Upload,
  History,
  Sparkles,
  ChevronRight,
  TrendingUp,
  Package,
  Layers,
  Clock,
  ArrowRight,
  CheckCircle2,
  FileText,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { InboundReceipt } from '../../types';

interface InboundLauncherHubProps {
  onSelectMode: (mode: 'ocr' | 'manual' | 'barcode' | 'pdf_upload' | 'history') => void;
  recentReceipts: InboundReceipt[];
  onViewReceipt?: (receipt: InboundReceipt) => void;
  draftItemCount?: number;
  onRestoreDraft?: () => void;
  onDiscardDraft?: () => void;
}

export const InboundLauncherHub: React.FC<InboundLauncherHubProps> = ({
  onSelectMode,
  recentReceipts,
  onViewReceipt,
  draftItemCount = 0,
  onRestoreDraft,
  onDiscardDraft,
}) => {
  // Statistics
  const todayReceiptsCount = recentReceipts.filter((r) => {
    const today = new Date().toISOString().slice(0, 10);
    return (r.arrivalDate || r.createdAt || '').slice(0, 10) === today;
  }).length;

  const totalReceiptsCount = recentReceipts.length;

  const hubOptions = [
    {
      id: 'ocr' as const,
      title: 'Nakladnoy orqali kirim',
      subtitle: 'AI Kamera & OCR Skaner',
      description: 'Qog‘oz faktura yoki nakladnoyni telefon kamerasida rasmga oling. Sun’iy intellekt tovarlar, miqdor va narxlarni bir zumda jadvalga aylantiradi.',
      icon: Camera,
      badge: '~95% Aniq aniqlash',
      badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
      gradient: 'from-purple-600 via-indigo-600 to-indigo-700',
      bgHover: 'hover:border-purple-300 hover:shadow-purple-500/10',
      actionText: 'Kamerani ochish',
      recommended: true,
    },
    {
      id: 'manual' as const,
      title: 'Qo‘lda kirim (Katalogdan tanlash)',
      subtitle: '3 Ustunli Tezkor Tanlov & Multi-Unit',
      description: 'Katalogdan yetkazib beruvchi va kategoriyalar bo‘yicha tovarlarni 1 bosishda tanlang. Blok, karobka, qop, kg, litr kabi o‘lchov birliklari va tannarx nazorati.',
      icon: ListPlus,
      badge: 'Tezkor & Qulay',
      badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      gradient: 'from-emerald-600 to-teal-700',
      bgHover: 'hover:border-emerald-300 hover:shadow-emerald-500/10',
      actionText: 'Katalogga o‘tish',
      recommended: false,
    },
    {
      id: 'barcode' as const,
      title: 'Shtrix-kod orqali kirim',
      subtitle: 'Skaner yoki Kamera orqali',
      description: 'Shtrix-kod skaner yoki kamera orqali tovarlarni birma-bir yoki ketma-ket partiya tarzida qabul qiling. Bazada yo‘q tovarlarni yangi sifatida darhol ro‘yxatdan o‘tkazing.',
      icon: QrCode,
      badge: 'Skaner rejimi',
      badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
      gradient: 'from-blue-600 to-cyan-700',
      bgHover: 'hover:border-blue-300 hover:shadow-blue-500/10',
      actionText: 'Shtrix-kod bilan qabul qilish',
      recommended: false,
    },
    {
      id: 'pdf_upload' as const,
      title: 'PDF yoki surat yuklash',
      subtitle: 'Galereya yoki Fayllar tizimidan',
      description: 'Telefon galereyasidan yoki kompyuterdan ko‘p sahifali PDF faktura yoki rasmli nakladnoylarni yuklang va avtomatik jadvalga o‘giring.',
      icon: Upload,
      badge: 'PDF / JPG / PNG',
      badgeColor: 'bg-amber-100 text-amber-800 border-amber-200',
      gradient: 'from-amber-600 to-orange-700',
      bgHover: 'hover:border-amber-300 hover:shadow-amber-500/10',
      actionText: 'Fayl tanlash & Yuklash',
      recommended: false,
    },
    {
      id: 'history' as const,
      title: 'Oxirgi kirimlar tarixi',
      subtitle: `${totalReceiptsCount} ta qabul qilingan nakladnoy`,
      description: 'Barcha qabul qilingan nakladnoylar arxivi, to‘lov holati (Naqd, Karta, Nasiya), qabul qilingan partiyalar tafsiloti, tahrirlash va chek chop etish.',
      icon: History,
      badge: 'Arxiv & Hisobot',
      badgeColor: 'bg-stone-100 text-stone-800 border-stone-200',
      gradient: 'from-stone-700 to-stone-900',
      bgHover: 'hover:border-stone-400 hover:shadow-stone-500/10',
      actionText: 'Tarixni ko‘rish',
      recommended: false,
    },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-4">
      {/* Draft Notification Banner */}
      {draftItemCount > 0 && (
        <div className="p-3.5 bg-gradient-to-r from-amber-50 via-amber-100/70 to-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <RotateCcw className="w-5 h-5 animate-spin-slow" />
            </div>
            <div>
              <h4 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                <span>Tugallanmagan nakladnoy qoralamasi mavjud</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-[10px] font-bold">
                  {draftItemCount} ta tovar
                </span>
              </h4>
              <p className="text-[11px] text-amber-800">
                Oldingi sessiyadan saqlangan tovarlar ro‘yxatini qayta tiklab davom ettirishingiz mumkin.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
            {onDiscardDraft && (
              <button
                type="button"
                onClick={onDiscardDraft}
                className="px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-600 border border-stone-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                O‘chirish
              </button>
            )}
            {onRestoreDraft && (
              <button
                type="button"
                onClick={onRestoreDraft}
                className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1 transition-all cursor-pointer"
              >
                <span>Davom ettirish</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hero Welcome & Quick Stats */}
      <div className="relative overflow-hidden p-5 sm:p-6 bg-gradient-to-br from-stone-900 via-stone-850 to-stone-950 text-white rounded-3xl shadow-lg border border-stone-800">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-white text-[10px] font-bold uppercase tracking-wider mb-2 border border-white/10">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Professional Ombor & Kirim Markazi</span>
            </div>
            <h2 className="font-heading font-black text-lg sm:text-xl text-white tracking-tight">
              Tovar kirim qilish usulini tanlang
            </h2>
            <p className="text-xs text-stone-400 max-w-xl mt-1 leading-relaxed">
              Nakladnoyni AI OCR orqali soniyalarda o‘qing, qulay 3-ustunli katalogdan tezkor tanlang, shtrix-kod skanerdan foydalaning yoki PDF fakturani yuklang.
            </p>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0 bg-white/5 p-3 rounded-2xl border border-white/10">
            <div className="text-center px-2 sm:px-3">
              <span className="block text-[10px] text-stone-400 uppercase font-bold">Bugungi kirim</span>
              <span className="text-base sm:text-lg font-black text-emerald-400 font-mono">
                {todayReceiptsCount} ta
              </span>
            </div>
            <div className="w-px h-8 bg-white/15" />
            <div className="text-center px-2 sm:px-3">
              <span className="block text-[10px] text-stone-400 uppercase font-bold">Jami nakladnoy</span>
              <span className="text-base sm:text-lg font-black text-blue-400 font-mono">
                {totalReceiptsCount} ta
              </span>
            </div>
          </div>
        </div>

        {/* Subtle background glow */}
        <div className="absolute -right-16 -bottom-16 w-64 h-64 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -top-16 w-64 h-64 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* 5 Main Action Options Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {hubOptions.map((opt, idx) => {
          const Icon = opt.icon;
          return (
            <div
              key={opt.id}
              onClick={() => onSelectMode(opt.id)}
              className={`group relative p-4 sm:p-5 bg-white border border-stone-200/90 rounded-2xl shadow-2xs hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer ${opt.bgHover} active:scale-[0.99]`}
            >
              {opt.recommended && (
                <div className="absolute -top-2.5 right-4 px-2 py-0.5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-[9px] font-black uppercase rounded-full shadow-xs tracking-wider flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                  <span>Tavsiya etiladi</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${opt.gradient} text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${opt.badgeColor}`}>
                    {opt.badge}
                  </span>
                </div>

                <div className="text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                  {idx + 1}-USUL
                </div>
                <h3 className="font-heading font-black text-sm sm:text-base text-stone-900 group-hover:text-stone-950 transition-colors mt-0.5">
                  {opt.title}
                </h3>
                <p className="text-[11px] font-semibold text-stone-500 mt-0.5">
                  {opt.subtitle}
                </p>
                <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                  {opt.description}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between">
                <span className="text-xs font-black text-stone-900 group-hover:text-blue-600 transition-colors flex items-center gap-1">
                  <span>{opt.actionText}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </span>
                <span className="w-6 h-6 rounded-full bg-stone-100 group-hover:bg-blue-50 group-hover:text-blue-600 flex items-center justify-center text-stone-400 transition-colors">
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Activity Snapshot */}
      {recentReceipts.length > 0 && (
        <div className="p-4 bg-stone-50 border border-stone-200/80 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-stone-500" />
              <span>Oxirgi qabul qilingan nakladnoylar (Tezkor ko‘rish):</span>
            </h4>
            <button
              type="button"
              onClick={() => onSelectMode('history')}
              className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
            >
              <span>Barchasini ko‘rish ({recentReceipts.length})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {recentReceipts.slice(0, 3).map((r) => {
              const dateStr = r.arrivalDate || r.createdAt;
              const formattedDate = dateStr
                ? new Date(dateStr).toLocaleDateString('uz-UZ', { month: 'short', day: 'numeric' })
                : 'Bugun';

              return (
                <div
                  key={r.id}
                  onClick={() => onViewReceipt?.(r)}
                  className="p-3 bg-white border border-stone-200 rounded-xl hover:border-stone-300 hover:shadow-2xs transition-all cursor-pointer flex items-center justify-between"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs text-stone-900 truncate">
                        {r.supplier || 'Ta’minotchi'}
                      </span>
                    </div>
                    <div className="text-[10px] text-stone-400 mt-0.5 truncate">
                      {r.invoiceNumber ? `№ ${r.invoiceNumber}` : `#${r.receiptNumber}`} &bull; {formattedDate}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-xs text-emerald-700">
                      {(r.totalCostAmount || (r as any).totalCost || 0).toLocaleString()} so‘m
                    </div>
                    <div className="text-[9px] font-bold text-stone-500">
                      {r.totalItemsCount || (r.items ? r.items.length : 0)} dona
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
