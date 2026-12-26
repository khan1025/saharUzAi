import React from 'react';
import { X, History, User, Calendar, Clock, ShieldCheck, FileText } from 'lucide-react';
import { DailySaleRecord } from '../../../types';

interface DailySaleAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: DailySaleRecord | null;
}

export const DailySaleAuditModal: React.FC<DailySaleAuditModalProps> = ({
  isOpen,
  onClose,
  sale,
}) => {
  if (!isOpen || !sale) return null;

  const logs = Array.isArray(sale.auditLogs) ? sale.auditLogs : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white rounded-3xl p-5 max-w-lg w-full shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-2 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-black text-sm text-stone-900">
                Audit va Tarix Loglari
              </h3>
              <p className="text-[11px] text-stone-500">
                {sale.date} • {sale.branch} ({sale.shift || '1-smena'})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 rounded-xl hover:bg-stone-100 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sale quick info */}
        <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 grid grid-cols-2 gap-2 text-xs">
          <div>
            <span className="text-[10px] text-stone-400 block uppercase">Yalpi savdo:</span>
            <span className="font-black text-stone-900">
              {(sale.grossTotalAmount || sale.totalAmount || 0).toLocaleString()} so‘m
            </span>
          </div>
          <div>
            <span className="text-[10px] text-stone-400 block uppercase">Sof savdo:</span>
            <span className="font-black text-emerald-600">
              {(sale.netTotalAmount || sale.totalAmount || 0).toLocaleString()} so‘m
            </span>
          </div>
          <div>
            <span className="text-[10px] text-stone-400 block uppercase">Mas’ul xodim:</span>
            <span className="font-bold text-stone-700">{sale.cashierName || 'Kassir'}</span>
          </div>
          <div>
            <span className="text-[10px] text-stone-400 block uppercase">Smena holati:</span>
            <span
              className={`font-bold inline-block px-2 py-0.5 rounded-full text-[10px] ${
                sale.isClosed
                  ? 'bg-stone-200 text-stone-700'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {sale.isClosed ? 'Yopilgan' : 'Ochiq smena'}
            </span>
          </div>
        </div>

        {/* Audit timeline */}
        <div className="space-y-2">
          <span className="text-xs font-bold text-stone-700 uppercase tracking-wider block">
            Harakatlar xronologiyasi
          </span>

          {logs.length === 0 ? (
            <div className="p-4 text-center text-xs text-stone-400 border border-stone-100 rounded-2xl bg-stone-50">
              Yozuv yaratilganidan buyon boshqa o‘zgarishlar qayd etilmagan.
            </div>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 bg-white rounded-2xl border border-stone-200 text-xs space-y-1 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900 flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-blue-600" />
                      <span>{log.userName}</span>
                      <span className="text-[10px] text-stone-400">({log.userRole})</span>
                    </span>
                    <span className="text-[10px] text-stone-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(log.timestamp).toLocaleString('uz-UZ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase ${
                        log.action === 'CREATE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : log.action === 'UPDATE'
                          ? 'bg-blue-100 text-blue-800'
                          : log.action === 'CLOSE_SHIFT'
                          ? 'bg-purple-100 text-purple-800'
                          : log.action === 'REOPEN_SHIFT'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {log.action}
                    </span>
                    <p className="text-stone-700 font-medium text-[11px] leading-relaxed">
                      {log.details}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-stone-100 text-stone-600 rounded-xl text-xs font-bold hover:bg-stone-200 cursor-pointer transition-colors"
          >
            Yopish
          </button>
        </div>
      </div>
    </div>
  );
};
