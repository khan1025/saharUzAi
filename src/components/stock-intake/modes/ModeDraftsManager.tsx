import React, { useState, useEffect } from 'react';
import { Save, Clock, Trash2, ArrowRight, FolderOpen, Calendar, Building, DollarSign } from 'lucide-react';
import { IntakeDraft } from '../../../types';
import { stockIntakeService } from '../../../services/stockIntakeService';
import { haptic } from '../../../utils/haptic';
import { SwipeToDelete } from '../../common/SwipeToDelete';

interface ModeDraftsManagerProps {
  onLoadDraft: (draft: IntakeDraft) => void;
  showToast: (msg: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
}

export const ModeDraftsManager: React.FC<ModeDraftsManagerProps> = ({
  onLoadDraft,
  showToast,
}) => {
  const [drafts, setDrafts] = useState<IntakeDraft[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadDrafts = async () => {
    setIsLoading(true);
    try {
      const data = await stockIntakeService.getDrafts();
      setDrafts(data);
    } catch {
      showToast('Qoralamalarni yuklashda xatolik', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDrafts();
  }, []);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Ushbu qoralamani o‘chirmoqchimisiz?')) return;
    try {
      await stockIntakeService.deleteDraft(id);
      haptic.notification('warning');
      showToast('Qoralama serverdan o‘chirildi', 'info');
      setDrafts((prev) => prev.filter((d) => d.id !== id));
    } catch {
      showToast('Qoralamani o‘chirishda xatolik', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Save className="w-4 h-4 text-red-600" />
            <span>Serverda Saqlangan Qoralamalar</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Barcha o‘zgarishlar server diskida doimiy saqlanadi (sahifa yangilansa yoki server o‘chsa ham yo‘qolmaydi)
          </p>
        </div>
        <button
          type="button"
          onClick={loadDrafts}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
        >
          Yangilash
        </button>
      </div>

      {isLoading ? (
        <div className="p-12 text-center text-slate-400">
          <div className="w-8 h-8 border-3 border-red-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <span className="text-xs font-bold">Qoralamalar yuklanmoqda...</span>
        </div>
      ) : drafts.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-400">
          <FolderOpen className="w-12 h-12 mx-auto mb-2 text-slate-300 dark:text-slate-700 stroke-1" />
          <div className="font-bold text-sm text-slate-700 dark:text-slate-300">Faol qoralamalar mavjud emas</div>
          <p className="text-xs text-slate-400 mt-1">
            Kirim jadvaliga mahsulot qo‘shilganda tizim avtomatik serverga qoralama saqlab boradi.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {drafts.map((d) => {
            const itemsCount = d.items?.length || 0;
            const totalSum = d.items?.reduce((s, it) => s + (it.totalPurchaseAmount || 0), 0) || 0;

            return (
              <SwipeToDelete
                key={d.id}
                itemId={d.id}
                scope="stock-intake-drafts"
                roundedClassName="rounded-2xl"
                deleteLabel="O‘chirish"
                successMessage="Qoralama o‘chirildi"
                onDelete={async () => {
                  await stockIntakeService.deleteDraft(d.id);
                  haptic.notification('warning');
                  setDrafts((prev) => prev.filter((item) => item.id !== d.id));
                }}
              >
                <div
                  onClick={() => {
                    onLoadDraft(d);
                    haptic.selection();
                  }}
                  className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-red-500 shadow-sm hover:shadow-md cursor-pointer transition-all flex flex-col justify-between group h-full"
                >
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
                      <span className="font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {d.branch}
                      </span>
                      <span className="flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3" />
                        {new Date(d.updatedAt).toLocaleTimeString().slice(0, 5)}
                      </span>
                    </div>

                    <h4 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1 group-hover:text-red-600 transition-colors">
                      {d.name || d.supplierName || 'Nomsiz kirim'}
                    </h4>

                    <div className="text-xs text-slate-500 mt-1 space-y-0.5">
                      <div>Yetkazib beruvchi: <strong className="text-slate-700 dark:text-slate-300">{d.supplierName || '—'}</strong></div>
                      <div>Hujjat №: <strong className="text-slate-700 dark:text-slate-300">{d.invoiceNumber || '—'}</strong></div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-400">{itemsCount} ta mahsulot</div>
                      <div className="font-black text-xs text-slate-900 dark:text-white">
                        {totalSum.toLocaleString()} so‘m
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => handleDelete(d.id, e)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <span className="p-1.5 bg-red-50 dark:bg-red-950/40 text-red-600 rounded-lg group-hover:bg-red-600 group-hover:text-white transition-all">
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </div>
              </SwipeToDelete>
            );
          })}
        </div>
      )}
    </div>
  );
};
