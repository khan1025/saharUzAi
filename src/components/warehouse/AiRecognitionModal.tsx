import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Sparkles,
  Camera,
  Search,
  Check,
  ChevronRight,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  X,
  Upload,
} from 'lucide-react';
import { AiProductLookupResult } from '../../types';
import { aiWarehouseEngine, AiProgressStep } from '../../services/aiWarehouseEngine';

interface AiRecognitionModalProps {
  barcode: string;
  onConfirm: (result: AiProductLookupResult) => void;
  onClose: () => void;
}

export const AiRecognitionModal: React.FC<AiRecognitionModalProps> = ({
  barcode,
  onConfirm,
  onClose,
}) => {
  const [result, setResult] = useState<AiProductLookupResult | null>(null);
  const [selectedImage, setSelectedImage] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(true);
  const [progressSteps, setProgressSteps] = useState<AiProgressStep[]>([
    { id: 'identify', label: 'Mahsulot aniqlanmoqda', percent: 100, completed: true },
    { id: 'image_find', label: 'Rasm topilmoqda', percent: 100, completed: true },
    { id: 'bg_remove', label: 'Fon ajratilmoqda', percent: 92, completed: false },
    { id: 'edges_clean', label: 'Chegaralar tozalanmoqda', percent: 87, completed: false },
    { id: 'white_bg', label: 'Oq fon yaratilmoqda', percent: 100, completed: true },
    { id: 'populate_data', label: 'Ma‘lumotlar to‘ldirilmoqda', percent: 95, completed: false },
  ]);

  useEffect(() => {
    let isCancelled = false;
    const runLookup = async () => {
      setIsProcessing(true);
      const res = await aiWarehouseEngine.lookupProductWithAiProgress(
        barcode,
        (steps) => {
          if (!isCancelled) {
            setProgressSteps(steps);
          }
        }
      );
      if (!isCancelled) {
        setResult(res);
        setSelectedImage(res.imageUrl || res.candidateImages?.[0] || '');
        setIsProcessing(false);
      }
    };
    runLookup();
    return () => {
      isCancelled = true;
    };
  }, [barcode]);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-md w-full shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Header matching Screenshot 3 */}
        <div className="px-5 py-3.5 bg-red-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-300 animate-pulse" />
            <h2 className="font-extrabold text-sm sm:text-base tracking-tight">AI mahsulotni aniqlash</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Success Banner */}
          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-start gap-2.5">
            <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 mt-0.5">
              <Check className="w-4 h-4 stroke-[3]" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                Mahsulot aniqlandi!
              </div>
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 font-medium">
                AI 5 soniyada tovar atributlari va oq fonli rasmni tayyorladi.
              </div>
            </div>
          </div>

          {/* Main Product Hero Image Preview */}
          <div className="relative bg-stone-50 dark:bg-stone-800/80 rounded-3xl p-4 border border-stone-200 dark:border-stone-700 flex flex-col items-center justify-center">
            {selectedImage ? (
              <img
                src={selectedImage}
                alt=""
                className="w-44 h-44 object-contain transition-all hover:scale-105"
              />
            ) : (
              <div className="w-44 h-44 flex items-center justify-center text-stone-400">
                <RefreshCw className="w-8 h-8 animate-spin" />
              </div>
            )}

            {/* Candidate Image Thumbnails matching Screenshot 3 */}
            {result?.candidateImages && result.candidateImages.length > 1 && (
              <div className="flex items-center gap-2 mt-3 overflow-x-auto p-1 max-w-full">
                {result.candidateImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage(img)}
                    className={`w-12 h-12 rounded-xl p-1 bg-white border-2 transition-all shrink-0 cursor-pointer ${
                      selectedImage === img ? 'border-red-600 shadow-md ring-2 ring-red-600/30' : 'border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    <img src={img} alt="" className="w-full h-full object-contain" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Real-time Checklist matching Screenshot 3 */}
          <div className="bg-stone-50 dark:bg-stone-800/60 rounded-2xl p-3.5 border border-stone-200/80 dark:border-stone-750 space-y-2">
            <div className="text-[11px] font-bold text-stone-500 uppercase tracking-wider mb-1">
              AI Qayta ishlash jarayoni
            </div>

            {progressSteps.map((step) => (
              <div key={step.id} className="flex items-center justify-between text-xs font-semibold">
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </div>
                  <span className="text-stone-800 dark:text-stone-200">{step.label}</span>
                </div>
                <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  {step.percent}% {step.percent >= 100 && '✓'}
                </span>
              </div>
            ))}
          </div>

          {/* AI Confidence Meter */}
          {result?.confidence && (
            <div className="bg-stone-50 dark:bg-stone-800/60 rounded-2xl p-3.5 border border-stone-200/80 dark:border-stone-750 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                <span>AI Ishonchlilik darajasi</span>
                <span className="text-red-600 font-extrabold">{result.confidence.overall}%</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1">
                <div className="bg-white dark:bg-stone-800 p-2 rounded-xl border border-stone-200/60 dark:border-stone-700">
                  <span className="text-stone-400 block text-[10px]">Nom:</span>
                  <span className="font-bold text-emerald-600">{result.confidence.productName}%</span>
                </div>
                <div className="bg-white dark:bg-stone-800 p-2 rounded-xl border border-stone-200/60 dark:border-stone-700">
                  <span className="text-stone-400 block text-[10px]">Brend:</span>
                  <span className="font-bold text-emerald-600">{result.confidence.brand}%</span>
                </div>
                <div className="bg-white dark:bg-stone-800 p-2 rounded-xl border border-stone-200/60 dark:border-stone-700">
                  <span className="text-stone-400 block text-[10px]">Kategoriya:</span>
                  <span className="font-bold text-emerald-600">{result.confidence.category}%</span>
                </div>
                <div className="bg-white dark:bg-stone-800 p-2 rounded-xl border border-stone-200/60 dark:border-stone-700">
                  <span className="text-stone-400 block text-[10px]">Rasm:</span>
                  <span className="font-bold text-emerald-600">{result.confidence.image}%</span>
                </div>
              </div>
            </div>
          )}

          {/* Detected Product Card */}
          {result && (
            <div className="p-3 bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 rounded-2xl flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-black text-stone-900 dark:text-stone-100 truncate">
                  {result.name}
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {result.brand} • {result.weightVolume} • {result.category}
                </div>
              </div>
              <span className="px-2.5 py-1 bg-red-600 text-white font-extrabold text-[11px] rounded-xl shrink-0">
                {result.suggestedSellingPrice?.toLocaleString()} so‘m
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-stone-50 dark:bg-stone-800/80 border-t border-stone-200 dark:border-stone-700 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 px-4 bg-stone-200 dark:bg-stone-700 hover:bg-stone-300 text-stone-800 dark:text-stone-200 rounded-2xl font-bold text-xs transition-colors"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            disabled={!result || isProcessing}
            onClick={() => {
              if (result) {
                onConfirm({ ...result, imageUrl: selectedImage });
              }
            }}
            className="flex-2 py-3 px-4 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-2xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-lg shadow-red-600/30 transition-all cursor-pointer"
          >
            <span>Qabul qilishga o‘tish</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
