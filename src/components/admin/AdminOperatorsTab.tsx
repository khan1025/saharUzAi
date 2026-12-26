import React, { useState, useEffect } from 'react';
import {
  Headphones,
  Phone,
  MessageSquare,
  CheckCircle2,
  Clock,
  AlertCircle,
  Users,
  Search,
  UserCheck,
} from 'lucide-react';
import { db } from '../../services/database';
import { authService } from '../../services/authService';
import { SupportTicket, AdminUser } from '../../types';
import { useApp } from '../../context/AppContext';

export const AdminOperatorsTab: React.FC = () => {
  const { showToast } = useApp();
  const [tickets, setTickets] = useState<SupportTicket[]>(() => db.getSupportTickets());
  const [admins, setAdmins] = useState<AdminUser[]>(() => db.getAdmins());
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const reloadData = () => {
    setTickets(db.getSupportTickets());
    setAdmins(db.getAdmins());
  };

  useEffect(() => {
    const unsub = db.subscribe(reloadData);
    return () => unsub();
  }, []);

  const operators = admins.filter((a) => a.role === 'operator' || a.role === 'admin');

  const handleUpdateStatus = (ticketId: string, status: 'Yangi' | 'Ko‘rib chiqilmoqda' | 'Hal qilindi') => {
    db.updateSupportTicketStatus(ticketId, status);
    const activeAdmin = authService.getAdminSession()?.user;
    db.insertAuditLog({
      admin_id: activeAdmin?.id || 'adm-super',
      admin_name: activeAdmin?.name || activeAdmin?.username || 'Super Admin',
      admin_role: activeAdmin?.role || 'super_admin',
      ...(activeAdmin?.telegram_id ? { telegram_id: activeAdmin.telegram_id } : {}),
      action: 'support_ticket_status_update',
      target_entity: ticketId,
      details: `Murojaat holati "${status}" ga o‘zgartirildi`,
    });
    showToast(`Murojaat holati: ${status}`, 'success');
    reloadData();
  };

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter === 'ALL') return true;
    return t.status === statusFilter;
  });

  return (
    <div className="space-y-4 animate-fade-in text-slate-100">
      {/* Operators Roster */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 font-bold shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Operatorlar va Call-Center Jamoasi</h3>
              <p className="text-xs text-slate-400">Buyurtmalarni tasdiqlash va mijozlarga xizmat ko‘rsatuvchi xodimlar</p>
            </div>
          </div>
          <span className="text-xs font-bold text-blue-400 bg-blue-500/10 px-2.5 py-1 rounded-xl">
            {operators.length} nafar operator
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
          {operators.map((op) => (
            <div
              key={op.id}
              className="bg-slate-950 border border-slate-800 p-3 rounded-xl flex items-center justify-between text-xs"
            >
              <div>
                <strong className="text-white block">{op.name}</strong>
                <span className="text-slate-400 text-[11px] font-mono">{op.phone}</span>
                <div className="text-[10px] text-slate-500 mt-0.5 font-mono">TG: {op.telegram_id || 'Ulanmagan'}</div>
              </div>
              <span
                className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                  op.status === 'Faol'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                {op.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Support Tickets */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Mijozlar Murojaatlari ({tickets.length})
            </h4>
            <p className="text-[11px] text-slate-500">Mijozlar tomonidan yuborilgan shikoyat va takliflar</p>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
            {['ALL', 'Yangi', 'Jarayonda', 'Hal qilindi'].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                  statusFilter === s
                    ? 'bg-blue-600 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {s === 'ALL' ? 'Barchasi' : s}
              </button>
            ))}
          </div>
        </div>

        {filteredTickets.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            Ushbu toifada murojaatlar yo‘q
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredTickets.map((ticket) => (
              <div key={ticket.id} className="py-3 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <strong className="text-white text-sm">{ticket.name}</strong>
                    <span className="text-slate-400 font-mono text-[11px]">{ticket.phone}</span>
                    {ticket.telegram_user_id && (
                      <span className="text-[10px] bg-slate-800 text-slate-400 px-1.5 py-0.5 rounded font-mono">
                        TG: {ticket.telegram_user_id}
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      ticket.status === 'Yangi'
                        ? 'bg-amber-500/20 text-amber-400'
                        : ticket.status === 'Ko‘rib chiqilmoqda'
                        ? 'bg-blue-500/20 text-blue-400'
                        : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    {ticket.status}
                  </span>
                </div>

                <div className="font-semibold text-emerald-400">{ticket.subject}</div>
                <p className="bg-slate-950 p-3 rounded-xl border border-slate-800/80 text-slate-300 leading-relaxed">
                  {ticket.message}
                </p>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-slate-500 font-mono">
                    {new Date(ticket.created_at).toLocaleString('uz-UZ')}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {ticket.status !== 'Ko‘rib chiqilmoqda' && (
                      <button
                        onClick={() => handleUpdateStatus(ticket.id, 'Ko‘rib chiqilmoqda')}
                        className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-[11px] font-semibold"
                      >
                        Jarayonga olish
                      </button>
                    )}
                    {ticket.status !== 'Hal qilindi' && (
                      <button
                        onClick={() => handleUpdateStatus(ticket.id, 'Hal qilindi')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                      >
                        Hal qilindi deb belgilash
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
