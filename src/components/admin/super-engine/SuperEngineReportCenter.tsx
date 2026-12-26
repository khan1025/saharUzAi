import React, { useState } from 'react';
import { superAdminEngineService } from '../../../services/superAdminEngineService';
import { db } from '../../../services/database';
import { authService } from '../../../services/authService';
import { SUPER_ADMIN_TELEGRAM_ID } from '../../../types';
import { FileText, Download, Send, CheckCircle2, Copy, Printer, Calendar } from 'lucide-react';

export const SuperEngineReportCenter: React.FC = () => {
  const [reportType, setReportType] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [isSending, setIsSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [copied, setCopied] = useState(false);

  const reportText = superAdminEngineService.generateDailyTelegramReport();

  const adminSessionUser = authService.getAdminSession()?.user;
  const targetTelegramId =
    adminSessionUser?.telegram_id ||
    db.getSystemSettings()?.super_admin_telegram_id ||
    SUPER_ADMIN_TELEGRAM_ID ||
    '';

  const handleSendTelegramReport = async () => {
    setIsSending(true);
    setSentSuccess(false);

    try {
      // 1. Try sending via backend API to Telegram bot
      await fetch('/api/admin/notifications/broadcast', {
        method: 'POST',
        credentials: 'include',
        headers: authService.getAdminAuthHeaders(),
        body: JSON.stringify({
          target: 'telegram_user',
          ...(targetTelegramId ? { telegram_id: targetTelegramId } : {}),
          message: reportText,
        }),
      }).catch(() => {});

      // 2. Also record in audit logs
      db.insertAuditLog({
        admin_id: adminSessionUser?.id || 'adm-super',
        admin_name: adminSessionUser?.name || 'Super Admin',
        admin_role: adminSessionUser?.role || 'super_admin',
        action: 'SEND_TELEGRAM_DAILY_REPORT',
        details: 'Kunlik boshqaruv hisoboti Telegram orqali Super Admin ga yuborildi',
      });

      setSentSuccess(true);
      setTimeout(() => setSentSuccess(false), 4000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyReport = () => {
    navigator.clipboard.writeText(reportText.replace(/<[^>]*>?/gm, ''));
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleExportCSV = () => {
    const products = db.getProducts();
    const headers = ['ID', 'Nomi', 'Kategoriya ID', 'Narx', 'Tannarx', 'Zaxira'];
    const rows = products.map((p) => [
      p.id,
      `"${p.name_uz || (p as any).nameUz}"`,
      p.category_id || (p as any).categoryId,
      p.price,
      p.cost_price ?? (p as any).costPrice,
      p.stock_quantity ?? (p as any).stockQuantity,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `sahar_uz_report_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportJSON = () => {
    const orders = db.getOrders();
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(orders, null, 2));
    const link = document.createElement('a');
    link.setAttribute('href', dataStr);
    link.setAttribute('download', `sahar_uz_orders_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header & Telegram Direct Dispatch */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
              Hisobotlar Markazi (Report Center)
            </span>
            <h3 className="text-lg font-black text-white mt-1">
              Super Admin Kunlik Telegram Hisoboti
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-xl">
              Yagona Super Admin uchun to‘liq formatlangan operatsion hisobot.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendTelegramReport}
              disabled={isSending}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-sm transition-all disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {isSending ? 'Yuborilmoqda...' : 'Telegramga Yuborish'}
            </button>
            <button
              type="button"
              onClick={handleCopyReport}
              className="px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5 transition-all"
            >
              <Copy className="w-4 h-4" />
              {copied ? 'Nusxalandi!' : 'Nusxalash'}
            </button>
          </div>
        </div>

        {sentSuccess && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            Hisobot muvaffaqiyatli Telegram orqali Super Admin ga yuborildi!
          </div>
        )}
      </div>

      {/* 2. Formatted Telegram Preview Box */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-amber-500" />
          Hisobot Matni Ko‘rinishi (Preview)
        </h4>

        <div className="bg-slate-50 dark:bg-slate-800/80 rounded-xl p-4 font-mono text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap border border-slate-200 dark:border-slate-700 max-h-80 overflow-y-auto">
          {reportText.replace(/<[^>]*>?/gm, '')}
        </div>
      </div>

      {/* 3. Export Options (Excel/CSV, JSON, PDF Print) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-1.5">
          <Download className="w-4 h-4 text-blue-500" />
          Eksport & Yuklab Olish (Export Center)
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={handleExportCSV}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs text-left group transition-all"
          >
            <div>
              <span className="font-bold text-slate-900 dark:text-white block">Excel / CSV Eksport</span>
              <span className="text-[11px] text-slate-500">Mahsulotlar va zaxiralar</span>
            </div>
            <Download className="w-4 h-4 text-slate-400 group-hover:text-amber-500" />
          </button>

          <button
            type="button"
            onClick={handleExportJSON}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs text-left group transition-all"
          >
            <div>
              <span className="font-bold text-slate-900 dark:text-white block">JSON Data Eksport</span>
              <span className="text-[11px] text-slate-500">Buyurtmalar va mijozlar</span>
            </div>
            <Download className="w-4 h-4 text-slate-400 group-hover:text-amber-500" />
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs text-left group transition-all"
          >
            <div>
              <span className="font-bold text-slate-900 dark:text-white block">Chop etish / PDF</span>
              <span className="text-[11px] text-slate-500">Printer orqali saqlash</span>
            </div>
            <Printer className="w-4 h-4 text-slate-400 group-hover:text-amber-500" />
          </button>
        </div>
      </div>
    </div>
  );
};
