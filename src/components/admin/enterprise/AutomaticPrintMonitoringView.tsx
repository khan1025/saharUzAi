import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Printer,
  Laptop,
  CheckCircle2,
  AlertTriangle,
  Clock,
  RotateCcw,
  Play,
  RefreshCw,
  Search,
  Filter,
  FileText,
  AlertCircle,
  Wifi,
  WifiOff,
  Moon,
  Copy,
  Check,
  Terminal,
  ChevronRight,
  Eye,
  X,
  Sliders,
  HelpCircle,
} from 'lucide-react';
import { AutoPrintJob, AutoPrintJobStatus, PrintAgentStatus, PosPrinter } from '../../../types';
import { formatTashkentDateTime } from '../../../utils/tashkentDate';

interface AutomaticPrintMonitoringViewProps {
  showToast?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const AutomaticPrintMonitoringView: React.FC<AutomaticPrintMonitoringViewProps> = ({
  showToast,
}) => {
  const [jobs, setJobs] = useState<AutoPrintJob[]>([]);
  const [agents, setAgents] = useState<PrintAgentStatus[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [printers, setPrinters] = useState<PosPrinter[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'pending' | 'completed' | 'failed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Action loading states
  const [testingPrint, setTestingPrint] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [reprintingJobId, setReprintingJobId] = useState<string | null>(null);

  // Modals
  const [previewJob, setPreviewJob] = useState<AutoPrintJob | null>(null);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const notify = useCallback(
    (msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info') => {
      if (showToast) {
        showToast(msg, type);
      }
    },
    [showToast]
  );

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setRefreshing(true);
    try {
      const [queueRes, analyticsRes] = await Promise.all([
        fetch('/api/printing/queue?limit=120'),
        fetch('/api/printing/queue/analytics'),
      ]);

      if (queueRes.ok) {
        const qData = await queueRes.json();
        if (qData.success && Array.isArray(qData.jobs)) {
          setJobs(qData.jobs);
        }
      }

      if (analyticsRes.ok) {
        const aData = await analyticsRes.json();
        if (aData.success) {
          setAnalytics(aData.analytics);
          if (Array.isArray(aData.printers)) setPrinters(aData.printers);
        }
      }

      const agentRes = await fetch('/api/printing/agent/status');
      if (agentRes.ok) {
        const agData = await agentRes.json();
        if (agData.success && Array.isArray(agData.agents)) {
          setAgents(agData.agents);
        }
      }
    } catch (err: any) {
      console.warn('[Print Monitoring] Load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    // Realtime polling every 3 seconds for live agent & queue sync
    const interval = setInterval(() => {
      loadData(true);
    }, 3000);
    return () => clearInterval(interval);
  }, [loadData]);

  // Primary printer & active agent
  const primaryPrinter = useMemo(() => {
    return printers.find((p) => p.isDefault) || printers[0] || {
      id: 'printer-xprinter-xp365b',
      name: 'Xprinter XP-365B',
      model: 'Xprinter XP-365B',
      status: 'online',
      connectionType: 'bridge',
      paperWidth: '58mm',
    };
  }, [printers]);

  const activeAgent = useMemo(() => {
    return agents.find((a) => a.status === 'online') || agents[0];
  }, [agents]);

  // Test Print Action
  const handleTestPrint = async () => {
    setTestingPrint(true);
    try {
      const res = await fetch('/api/printing/queue/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          printerName: primaryPrinter.name || 'Xprinter XP-365B',
          paperWidth: primaryPrinter.paperWidth || '58mm',
        }),
      });
      const data = await res.json();
      if (data.success) {
        notify('✅ Test cheki avtomatik navbatga yuborildi!', 'success');
        loadData(true);
      } else {
        notify(data.error || 'Test cheki chiqarishda xatolik', 'error');
      }
    } catch (err: any) {
      notify(err.message || 'Serverga ulanib bo‘lmadi', 'error');
    } finally {
      setTestingPrint(false);
    }
  };

  // Retry Failed Job
  const handleRetryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    try {
      const res = await fetch(`/api/printing/queue/${jobId}/retry`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        notify('Vazifa navbatga qayta qo‘shildi', 'success');
        loadData(true);
      } else {
        notify(data.error || 'Qayta urinishda xatolik', 'error');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setRetryingJobId(null);
    }
  };

  // Manual Reprint
  const handleReprint = async (jobId: string) => {
    setReprintingJobId(jobId);
    try {
      const res = await fetch(`/api/printing/queue/${jobId}/reprint`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.success) {
        notify(data.message || 'Chek qayta chiqarish uchun navbatga yuborildi', 'success');
        loadData(true);
      } else {
        notify(data.error || 'Qayta chiqarishda xatolik', 'error');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setReprintingJobId(null);
    }
  };

  // Filtered jobs
  const filteredJobs = useMemo(() => {
    return jobs.filter((j) => {
      // Tab filter
      if (activeTab === 'pending') {
        if (j.status !== 'pending' && j.status !== 'processing' && j.status !== 'retry_wait') return false;
      } else if (activeTab === 'completed') {
        if (j.status !== 'completed' && j.status !== 'submitted') return false;
      } else if (activeTab === 'failed') {
        if (j.status !== 'failed') return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const jId = (j.job_id || '').toLowerCase();
        const oId = (j.order_id || '').toLowerCase();
        const sId = (j.sale_id || '').toLowerCase();
        const doc = (j.document_type || '').toLowerCase();
        const err = (j.last_error || '').toLowerCase();
        return jId.includes(q) || oId.includes(q) || sId.includes(q) || doc.includes(q) || err.includes(q);
      }

      return true;
    });
  }, [jobs, activeTab, searchQuery]);

  const copySetupCommand = () => {
    navigator.clipboard.writeText('./scripts/print-agent/install-macos-agent.sh');
    setCopiedCmd(true);
    notify('Terminal buyrug‘i nusxalandi!', 'success');
    setTimeout(() => setCopiedCmd(false), 2500);
  };

  const isMacSleepingOrOffline = !activeAgent || activeAgent.status !== 'online';

  return (
    <div className="space-y-6">
      {/* 1. Header with Live Status & Quick Action */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 border border-emerald-200 dark:border-emerald-800">
              <Printer className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl font-black text-zinc-900 dark:text-zinc-50 flex items-center gap-2">
                Avtomatik Chek Chiqarish Tizimi
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                  XP-365B
                </span>
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Onlayn Telegram buyurtmalar va POS savdolar uchun to‘liq avtomatik chek chiqarish (Qo‘lda tugma bosish talab qilinmaydi)
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleTestPrint}
            disabled={testingPrint}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            <Play className={`w-3.5 h-3.5 ${testingPrint ? 'animate-spin' : ''}`} />
            {testingPrint ? 'Yuborilmoqda...' : 'Test cheki chiqarish'}
          </button>

          <button
            type="button"
            onClick={() => setShowSetupModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 active:scale-95 text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5" />
            MacBook Agent o‘rnatish
          </button>

          <button
            type="button"
            onClick={() => loadData()}
            disabled={refreshing}
            className="p-2 rounded-xl text-xs font-bold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-400 transition cursor-pointer"
            title="Yangilash"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 2. Alert Banner if MacBook is Sleeping or Offline */}
      {isMacSleepingOrOffline && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 animate-fadeIn">
          <div className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 shrink-0">
            {activeAgent?.status === 'sleeping' ? <Moon className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          </div>
          <div className="flex-1 text-xs">
            <h4 className="font-bold text-sm">
              {activeAgent?.status === 'sleeping'
                ? '⚠️ Diqqat: MacBook uyqu rejimiga (Sleep) kirgan bo‘lishi mumkin'
                : '⚠️ Diqqat: Do‘kondagi MacBook Print Agent bilan aloqa uzilgan (Offline)'}
            </h4>
            <p className="mt-0.5 text-amber-700 dark:text-amber-300">
              Yangi onlayn buyurtmalar va POS savdolar navbatda (Pending) xavfsiz saqlanib turibdi. MacBook uyg‘onishi yoki Agent qayta ulanganda barcha cheklar avtomatik tarzda XP-365B’dan chiqariladi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSetupModal(true)}
            className="px-3 py-1.5 rounded-xl bg-amber-600 text-white font-bold text-xs shrink-0 hover:bg-amber-700 active:scale-95 transition"
          >
            Holatni tekshirish
          </button>
        </div>
      )}

      {/* 3. 6 Core Real-Time KPI Cards (Section 8) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Metric 1: Printer Status */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-semibold mb-2">
            <span>Printer</span>
            <Printer className="w-4 h-4 text-emerald-500" />
          </div>
          <div>
            <div className="text-sm font-black text-zinc-900 dark:text-zinc-100 truncate">
              {primaryPrinter.model || 'XP-365B'}
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                Bluetooth / CUPS
              </span>
            </div>
          </div>
        </div>

        {/* Metric 2: Print Agent Status */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-semibold mb-2">
            <span>Print Agent</span>
            <Laptop className={`w-4 h-4 ${activeAgent?.status === 'online' ? 'text-emerald-500' : 'text-amber-500'}`} />
          </div>
          <div>
            <div className="text-sm font-black text-zinc-900 dark:text-zinc-100 truncate">
              {activeAgent?.hostname || 'MacBook Air'}
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  activeAgent?.status === 'online'
                    ? 'bg-emerald-500'
                    : activeAgent?.status === 'sleeping'
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
                }`}
              />
              <span
                className={`text-[11px] font-bold uppercase ${
                  activeAgent?.status === 'online'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : activeAgent?.status === 'sleeping'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {activeAgent?.status || 'Offline'}
              </span>
            </div>
          </div>
        </div>

        {/* Metric 3: Navbatdagi vazifalar */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-semibold mb-2">
            <span>Navbatda</span>
            <Clock className="w-4 h-4 text-sky-500" />
          </div>
          <div>
            <div className="text-2xl font-black text-zinc-900 dark:text-zinc-100">
              {(analytics?.pending || 0) + (analytics?.processing || 0)}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400 truncate">
              Kutilayotgan cheklar
            </div>
          </div>
        </div>

        {/* Metric 4: Muvaffaqiyatli chop etilganlar */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-semibold mb-2">
            <span>Chop etildi</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {analytics?.completed || 0}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400 truncate">
              {analytics?.lastPrintedAt
                ? formatTashkentDateTime(analytics.lastPrintedAt, { dateOnly: true })
                : 'Bugun'}
            </div>
          </div>
        </div>

        {/* Metric 5: Xatolik bilan qolganlar */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-semibold mb-2">
            <span>Xatoliklar</span>
            <AlertCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
              {analytics?.failed || 0}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400 truncate">
              {analytics?.lastError ? 'Ulanish xatosi' : 'Xatolik yo‘q'}
            </div>
          </div>
        </div>

        {/* Metric 6: Qayta urinishlar soni */}
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-semibold mb-2">
            <span>Qayta urinish</span>
            <RotateCcw className="w-4 h-4 text-violet-500" />
          </div>
          <div>
            <div className="text-2xl font-black text-violet-600 dark:text-violet-400">
              {analytics?.totalRetries || 0}
            </div>
            <div className="mt-0.5 text-[11px] text-zinc-400 truncate">
              Avtomatik qayta tiklash
            </div>
          </div>
        </div>
      </div>

      {/* 4. Print Queue Tabs & Search Filter */}
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'
              }`}
            >
              Barcha vazifalar ({jobs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pending')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'pending'
                  ? 'bg-sky-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'
              }`}
            >
              Navbatda ({(analytics?.pending || 0) + (analytics?.processing || 0)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('completed')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'completed'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'
              }`}
            >
              Chop etilganlar ({analytics?.completed || 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('failed')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'failed'
                  ? 'bg-rose-600 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200'
              }`}
            >
              Xatoliklar ({analytics?.failed || 0})
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Qidirish (Order, Chek №)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl text-xs bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* 5. Print Queue Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-700 dark:text-zinc-300">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-[11px] uppercase tracking-wider text-zinc-400 font-bold border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="py-3 px-4">Vazifa ID</th>
                <th className="py-3 px-4">Hujjat turi</th>
                <th className="py-3 px-4">Buyurtma / Savdo</th>
                <th className="py-3 px-4">Holat</th>
                <th className="py-3 px-4">Urinishlar</th>
                <th className="py-3 px-4">Vaqt</th>
                <th className="py-3 px-4 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 font-medium">
              {filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-zinc-400">
                    Chop etish navbatida vazifalar topilmadi
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => {
                  const isPending = job.status === 'pending' || job.status === 'processing';
                  const isCompleted = job.status === 'completed' || job.status === 'submitted';
                  const isFailed = job.status === 'failed';
                  const isRetry = job.status === 'retry_wait';

                  return (
                    <tr
                      key={job.job_id}
                      className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition"
                    >
                      <td className="py-3 px-4 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        {job.job_id.slice(0, 18)}...
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase ${
                            job.document_type === 'online_order'
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                              : job.document_type === 'pos_receipt'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                              : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          {job.document_type === 'online_order'
                            ? 'Onlayn Buyurtma'
                            : job.document_type === 'pos_receipt'
                            ? 'POS Savdo Cheki'
                            : 'Test'}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-bold text-zinc-900 dark:text-zinc-100">
                        {job.order_id
                          ? `Buyurtma #${job.order_id}`
                          : job.sale_id
                          ? `Chek #${job.sale_id}`
                          : 'Test Sinovi'}
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isCompleted
                                ? 'bg-emerald-500'
                                : isPending
                                ? 'bg-sky-500 animate-pulse'
                                : isRetry
                                ? 'bg-amber-500'
                                : 'bg-rose-500'
                            }`}
                          />
                          <span
                            className={`text-[11px] font-bold ${
                              isCompleted
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : isPending
                                ? 'text-sky-600 dark:text-sky-400'
                                : isRetry
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isCompleted
                              ? 'Chop etildi'
                              : isPending
                              ? 'Kutilmoqda'
                              : isRetry
                              ? 'Qayta urinishda'
                              : 'Xatolik'}
                          </span>
                        </div>
                        {job.last_error && (
                          <div className="text-[10px] text-rose-500 truncate max-w-xs mt-0.5" title={job.last_error}>
                            {job.last_error}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400">
                        {job.attempts} / {job.max_attempts}
                      </td>

                      <td className="py-3 px-4 text-zinc-500 dark:text-zinc-400 text-[11px]">
                        {formatTashkentDateTime(job.created_at, { showSeconds: true })}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Preview receipt */}
                          <button
                            type="button"
                            onClick={() => setPreviewJob(job)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                            title="Chek matnini ko‘rish"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Retry if failed or retry_wait */}
                          {(isFailed || isRetry) && (
                            <button
                              type="button"
                              onClick={() => handleRetryJob(job.job_id)}
                              disabled={retryingJobId === job.job_id}
                              className="px-2 py-1 rounded-lg text-[11px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 transition cursor-pointer"
                              title="Qayta urinish"
                            >
                              <RotateCcw className={`w-3 h-3 inline mr-1 ${retryingJobId === job.job_id ? 'animate-spin' : ''}`} />
                              Qayta urinish
                            </button>
                          )}

                          {/* Manual Reprint */}
                          <button
                            type="button"
                            onClick={() => handleReprint(job.job_id)}
                            disabled={reprintingJobId === job.job_id}
                            className="px-2 py-1 rounded-lg text-[11px] font-bold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
                            title="Qayta chop etish"
                          >
                            <Printer className="w-3 h-3 inline mr-1" />
                            Qayta chiqarish
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. Receipt Text Preview Modal */}
      {previewJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-md bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-500" />
                <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-50">
                  Chek nusxasi ({previewJob.document_type})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewJob(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Receipt Paper Simulation */}
            <div className="mt-4 p-4 rounded-xl bg-amber-50/60 dark:bg-zinc-950 font-mono text-[11px] leading-relaxed text-zinc-800 dark:text-zinc-200 max-h-96 overflow-y-auto border border-amber-200/50 dark:border-zinc-800 shadow-inner whitespace-pre">
              {previewJob.receipt_text || 'Chek matni shakllantirilmoqda...'}
            </div>

            <div className="mt-4 pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewJob(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300"
              >
                Yopish
              </button>
              <button
                type="button"
                onClick={() => {
                  handleReprint(previewJob.job_id);
                  setPreviewJob(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Printerdan chiqarish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. MacBook Setup / Install Modal */}
      {showSetupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-lg bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <Laptop className="w-5 h-5 text-emerald-500" />
                <h3 className="font-bold text-base text-zinc-900 dark:text-zinc-50">
                  MacBook Print Agent O‘rnatish
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs text-zinc-600 dark:text-zinc-300">
              <p>
                Xprinter XP-365B printeri orqali onlayn buyurtmalar va POS savdolardan avtomatik chek chiqarish uchun do‘kondagi MacBook kompyuterida doimiy fon xizmatini ishga tushiring:
              </p>

              <div className="bg-zinc-950 text-zinc-200 p-3.5 rounded-xl font-mono text-[11px] relative flex items-center justify-between">
                <span>./scripts/print-agent/install-macos-agent.sh</span>
                <button
                  type="button"
                  onClick={copySetupCommand}
                  className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-sans text-[11px] flex items-center gap-1 active:scale-95"
                >
                  {copiedCmd ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copiedCmd ? 'Nusxalandi' : 'Nusxa'}
                </button>
              </div>

              <div className="space-y-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 p-3.5 border border-zinc-200 dark:border-zinc-800">
                <div className="font-bold text-zinc-900 dark:text-zinc-100">
                  Agent qanday ishlaydi:
                </div>
                <ul className="list-disc pl-4 space-y-1 text-zinc-500 dark:text-zinc-400">
                  <li>macOS LaunchAgent sifatida fonda uzluksiz ishlaydi.</li>
                  <li>MacBook qayta ishga tushganda ham avtomatik ishlaydi.</li>
                  <li>CUPS yoki Bluetooth port orqali to‘g‘ridan-to‘g‘ri XP-365B’ga chek uzatadi.</li>
                  <li>Internet yoki Bluetooth uzilsa, vazifalar server navbatida yo‘qolmaydi va tiklanadi.</li>
                </ul>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSetupModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 cursor-pointer"
              >
                Tushundim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
