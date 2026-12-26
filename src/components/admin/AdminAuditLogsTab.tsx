import React, { useState, useEffect } from 'react';
import {
  FileText,
  Search,
  RefreshCw,
  Clock,
  User,
  Shield,
  Filter,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { db } from '../../services/database';
import { AuditLogEntry } from '../../types';

export const AdminAuditLogsTab: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const { authService } = await import('../../services/authService');
      const res = await fetch('/api/admin/audit-logs?limit=100', {
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        setLogs(data.logs);
      } else {
        setLogs(db.getAuditLogs(100));
      }
    } catch {
      setLogs(db.getAuditLogs(100));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const filteredLogs = logs.filter((log) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      log.action.toLowerCase().includes(q) ||
      log.details.toLowerCase().includes(q) ||
      (log.admin_name && log.admin_name.toLowerCase().includes(q)) ||
      (log.telegram_id && log.telegram_id.includes(q)) ||
      (log.target_entity && log.target_entity.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-4 animate-fade-in text-slate-100">
      {/* Header Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center text-amber-400 font-bold shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-white">Xavfsizlik va Audit Jurnali</h3>
            <p className="text-xs text-slate-400">
              Super Admin va administratorlarning barcha muhim harakatlari to‘liq qayd etiladi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder="Qidirish (harakat, admin, ID)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <button
            onClick={fetchLogs}
            disabled={loading}
            className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-300"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Logs Table / Cards */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            Hech qanday audit yozuvi topilmadi
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredLogs.map((log) => (
              <div
                key={log.id}
                onClick={() => setSelectedLog(log)}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-800/40 p-2 rounded-xl transition-colors cursor-pointer text-xs"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                    <Shield className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded text-[11px]">
                        {log.action}
                      </span>
                      <span className="font-semibold text-white truncate">{log.admin_name}</span>
                      {log.telegram_id && (
                        <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-mono">
                          TG: {log.telegram_id}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-300 mt-1 line-clamp-2">{log.details}</p>
                    {log.target_entity && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Obyekt: <span className="font-mono text-slate-400">{log.target_entity}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center sm:flex-col sm:items-end justify-between text-[11px] text-slate-500 shrink-0 pl-11 sm:pl-0">
                  <div className="flex items-center gap-1 font-mono">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(log.created_at || log.timestamp).toLocaleTimeString('uz-UZ')}</span>
                  </div>
                  <div className="text-[10px] text-slate-600">
                    {new Date(log.created_at || log.timestamp).toLocaleDateString('uz-UZ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Log Detail Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg p-5 text-slate-100 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h4 className="font-bold text-base text-white flex items-center gap-2">
                <FileText className="w-5 h-5 text-amber-400" />
                Audit Yozuvi Tafsiloti
              </h4>
              <button
                onClick={() => setSelectedLog(null)}
                className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-slate-950 p-3 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-500 block">Admin:</span>
                  <strong className="text-white">{selectedLog.admin_name}</strong> ({selectedLog.admin_role})
                </div>
                <div>
                  <span className="text-slate-500 block">Telegram ID:</span>
                  <strong className="text-amber-400 font-mono">{selectedLog.telegram_id || 'N/A'}</strong>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-800/80">
                  <span className="text-slate-500 block">Harakat (Action):</span>
                  <span className="font-mono text-emerald-400 font-bold">{selectedLog.action}</span>
                </div>
              </div>

              <div>
                <span className="text-slate-400 font-semibold block mb-1">Izoh / Tafsilot:</span>
                <p className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-slate-200">
                  {selectedLog.details}
                </p>
              </div>

              {selectedLog.previous_value && (
                <div>
                  <span className="text-slate-400 font-semibold block mb-1">Oldingi qiymat:</span>
                  <pre className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] font-mono text-rose-300 overflow-x-auto">
                    {typeof selectedLog.previous_value === 'object'
                      ? JSON.stringify(selectedLog.previous_value, null, 2)
                      : String(selectedLog.previous_value)}
                  </pre>
                </div>
              )}

              {selectedLog.new_value && (
                <div>
                  <span className="text-slate-400 font-semibold block mb-1">Yangi qiymat:</span>
                  <pre className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto">
                    {typeof selectedLog.new_value === 'object'
                      ? JSON.stringify(selectedLog.new_value, null, 2)
                      : String(selectedLog.new_value)}
                  </pre>
                </div>
              )}

              <div className="flex justify-between items-center text-[10px] text-slate-500 pt-2 border-t border-slate-800">
                <span>Vaqt: {new Date(selectedLog.created_at || selectedLog.timestamp).toLocaleString('uz-UZ')}</span>
                <span>IP: {selectedLog.ip || '127.0.0.1'}</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={() => setSelectedLog(null)}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-xs"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
