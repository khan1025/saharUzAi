import React, { useState, useEffect } from 'react';
import { X, ShieldAlert, CheckCircle2, AlertTriangle, Archive, Trash2, RefreshCw } from 'lucide-react';
import { quickAccessService } from '../../services/quickAccessService';

interface SupplierAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuditFinished: () => void;
}

export const SupplierAuditModal: React.FC<SupplierAuditModalProps> = ({
  isOpen,
  onClose,
  onAuditFinished,
}) => {
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [auditData, setAuditData] = useState<{
    summary: {
      total_suppliers: number;
      active_real_suppliers: number;
      test_suppliers: number;
      archived_suppliers: number;
    };
    test_suppliers_audit: Array<{
      id: string;
      name: string;
      status: string;
      is_test: boolean;
      receipt_count: number;
      product_count: number;
      can_delete: boolean;
      recommendation: string;
    }>;
  } | null>(null);

  const [cleanupResult, setCleanupResult] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadAudit();
    }
  }, [isOpen]);

  const loadAudit = async () => {
    setLoading(true);
    setCleanupResult(null);
    try {
      const data = await quickAccessService.getSupplierAudit();
      setAuditData(data);
    } finally {
      setLoading(false);
    }
  };

  const handleClean = async () => {
    if (
      !confirm(
        'Haqiqatan ham test ta’minotchilarni tozalamoqchimisiz? Tarixiy nakladnoylarga ega bo‘lganlari "ARCHIVED" holatiga o‘tkaziladi, bo‘shlari o‘chiriladi.'
      )
    ) {
      return;
    }

    setCleaning(true);
    try {
      const res = await quickAccessService.cleanTestSuppliers();
      setCleanupResult(res.message);
      await loadAudit();
      onAuditFinished();
    } finally {
      setCleaning(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-stone-200">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-stone-200 bg-stone-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shadow-sm">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Yetkazib beruvchilar auditi & Tozalash
              </h2>
              <p className="text-xs text-stone-500">
                Test/demo ta’minotchilarni real ma’lumotlardan ajratish va arxivlash
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {loading ? (
            <div className="p-8 text-center text-stone-500 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-stone-400" />
              Audit ma’lumotlari tekshirilmoqda...
            </div>
          ) : auditData ? (
            <>
              {/* Summary Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                  <span className="text-[10px] text-stone-500 font-semibold block">Jami</span>
                  <span className="text-base font-black text-stone-900">
                    {auditData.summary.total_suppliers}
                  </span>
                </div>
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 font-semibold block">Haqiqiy faol</span>
                  <span className="text-base font-black text-emerald-800">
                    {auditData.summary.active_real_suppliers}
                  </span>
                </div>
                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <span className="text-[10px] text-amber-700 font-semibold block">Aniqlangan test</span>
                  <span className="text-base font-black text-amber-800">
                    {auditData.summary.test_suppliers}
                  </span>
                </div>
                <div className="p-3 bg-stone-100 rounded-xl border border-stone-300">
                  <span className="text-[10px] text-stone-600 font-semibold block">Arxivlangan</span>
                  <span className="text-base font-black text-stone-700">
                    {auditData.summary.archived_suppliers}
                  </span>
                </div>
              </div>

              {cleanupResult && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>{cleanupResult}</span>
                </div>
              )}

              {/* Security policy note */}
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 leading-relaxed">
                🛡️ <strong>Tarixiy yaxlitlik kafolati:</strong> SAHAR.UZ audit tizimi biron bir tasdiqlangan nakladnoy, tovar harakati yoki ombor qoldig‘iga ega bo‘lgan yetkazib beruvchini qat’iyan o‘chirib tashlamaydi. Ular xavfsiz tarzda <code>ARCHIVED</code> holatiga o‘tkaziladi va faol kirim ro‘yxatidan yashiriladi.
              </div>

              {/* Test Suppliers List */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-stone-800">
                  Aniqlangan test/namuna yozuvlar ({auditData.test_suppliers_audit.length}):
                </h4>
                {auditData.test_suppliers_audit.length === 0 ? (
                  <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl text-center text-xs text-emerald-700 font-semibold">
                    ✅ Tizimda keraksiz test ta’minotchilar yo‘q. Barcha yozuvlar tartibli!
                  </div>
                ) : (
                  <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden bg-white max-h-60 overflow-y-auto">
                    {auditData.test_suppliers_audit.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 flex items-center justify-between text-xs hover:bg-stone-50"
                      >
                        <div>
                          <span className="font-bold text-stone-900 block">{item.name}</span>
                          <span className="text-[10px] text-stone-400">
                            Bog‘langan nakladnoylar: {item.receipt_count} ta • Holati: {item.status}
                          </span>
                        </div>
                        <div>
                          {item.recommendation === 'ARCHIVE_ONLY' ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              Arxivlash (Nakladnoyi bor)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-100 text-stone-600">
                              Xavfsiz tozalash
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-xl text-xs font-bold cursor-pointer transition-all"
          >
            Yopish
          </button>
          {auditData && auditData.test_suppliers_audit.length > 0 && (
            <button
              onClick={handleClean}
              disabled={cleaning}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-md shadow-amber-600/20 active:scale-95 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Archive className="w-4 h-4" />
              <span>{cleaning ? 'Tozalanmoqda...' : 'Xavfsiz arxivlash va tozalash'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
