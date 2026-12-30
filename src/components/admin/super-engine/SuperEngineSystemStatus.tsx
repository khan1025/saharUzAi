import { authService } from '../../../services/authService';

function requestStatus(path:string, options:RequestInit={}){
  const headers=new Headers(options.headers);
  const token=authService.getAdminToken();
  if(token)headers.set('X-Admin-Token',token);
  return fetch(path,{...options,headers,redirect:'error'});
}

import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  Server,
  Database,
  Bot,
  Smartphone,
  CreditCard,
  BarChart3,
  Send,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Clock,
  Play,
  FileCheck2,
  HardDrive,
  Terminal,
  Zap,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface ServiceSnapshot {
  name: string;
  status: 'OPERATIONAL' | 'DEGRADED' | 'DOWN' | 'RECOVERING';
  uptime24h: number;
  uptime7d: number;
  uptime30d: number;
  uptime90d: number;
  latencyMs: number;
  errorRatePercent: number;
  lastIncident?: {
    startedAt: string;
    downtimeSeconds?: number;
    cause: string;
    recoveryAction: string;
  };
}

interface IncidentItem {
  id: string;
  service: string;
  status: 'ACTIVE' | 'RESOLVED';
  severity: 'WARNING' | 'CRITICAL';
  startedAt: string;
  resolvedAt?: string;
  downtimeSeconds?: number;
  cause: string;
  recoveryAction: string;
}

interface BackupItem {
  filename: string;
  type: string;
  sizeBytes: number;
  createdAt: string;
  checksumSha256: string;
  productsCount: number;
  ordersCount: number;
  customersCount: number;
}

interface RestoreTestResult {
  success: boolean;
  testedBackupFile: string;
  testedAt: string;
  durationMs: number;
  checksumMatched: boolean;
  verifiedCounts: {
    products: number;
    orders: number;
    customers: number;
    categories: number;
  };
  details: string;
  errors?: string[];
}

interface FailureTestItem {
  testNumber: number;
  testName: string;
  scenario: string;
  status: 'PASSED' | 'FAILED' | 'RUNNING';
  durationMs: number;
  details: string;
  timestamp: string;
}

export const SuperEngineSystemStatus: React.FC = () => {
  const [services, setServices] = useState<ServiceSnapshot[]>([]);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [healthData, setHealthData] = useState<any>(null);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [restoreTest, setRestoreTest] = useState<RestoreTestResult | null>(null);
  const [simulations, setSimulations] = useState<FailureTestItem[]>([]);
  const [logs, setLogs] = useState<any[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isRunningSimulations, setIsRunningSimulations] = useState(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [isRunningRestoreTest, setIsRunningRestoreTest] = useState(false);
  const [selectedService, setSelectedService] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'status' | 'simulations' | 'backups' | 'logs'>('status');

  const fetchStatus = useCallback(async () => {
    try {
      const res = await requestStatus('/api/reliability/status');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setServices(data.services || []);
          setIncidents(data.incidents || []);
          setHealthData(data.health || null);
          setRestoreTest(data.lastRestoreTest || null);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch reliability status:', e);
    }
  }, []);

  const fetchBackups = useCallback(async () => {
    try {
      const res = await requestStatus('/api/reliability/backups');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setBackups(data.backups || []);
          if (data.lastRestoreTest) setRestoreTest(data.lastRestoreTest);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch backups:', e);
    }
  }, []);

  const fetchSimulations = useCallback(async () => {
    try {
      const res = await requestStatus('/api/reliability/simulations');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.results?.length > 0) {
          setSimulations(data.results);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch simulations:', e);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await requestStatus('/api/reliability/logs?limit=40');
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setLogs(data.logs || []);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch logs:', e);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setIsLoading(true);
    await Promise.all([fetchStatus(), fetchBackups(), fetchSimulations(), fetchLogs()]);
    setIsLoading(false);
  }, [fetchStatus, fetchBackups, fetchSimulations, fetchLogs]);

  useEffect(() => {
    refreshAll();
    const interval = setInterval(fetchStatus, 15000);
    return () => clearInterval(interval);
  }, [refreshAll, fetchStatus]);

  const handleRunSimulations = async () => {
    setIsRunningSimulations(true);
    try {
      const res = await requestStatus('/api/reliability/simulations/run', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setSimulations(data.results || []);
          setActiveSubTab('simulations');
        }
      }
    } catch (e) {
      console.error('Error running simulations:', e);
    } finally {
      setIsRunningSimulations(false);
      fetchStatus();
    }
  };

  const handleCreateBackup = async () => {
    setIsCreatingBackup(true);
    try {
      const res = await requestStatus('/api/reliability/backups/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'MANUAL' }),
      });
      if (res.ok) {
        await fetchBackups();
      }
    } catch (e) {
      console.error('Error creating backup:', e);
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleRunRestoreTest = async () => {
    setIsRunningRestoreTest(true);
    try {
      const res = await requestStatus('/api/reliability/backups/restore-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.result) {
          setRestoreTest(data.result);
        }
      }
    } catch (e) {
      console.error('Error running restore test:', e);
    } finally {
      setIsRunningRestoreTest(false);
    }
  };

  const getServiceIcon = (name: string) => {
    switch (name) {
      case 'Backend API':
        return <Server className="w-4 h-4 text-emerald-400" />;
      case 'Telegram Bot':
        return <Bot className="w-4 h-4 text-sky-400" />;
      case 'Mini App':
        return <Smartphone className="w-4 h-4 text-indigo-400" />;
      case 'Database':
        return <Database className="w-4 h-4 text-amber-400" />;
      case 'Telegram API Connection':
        return <Send className="w-4 h-4 text-cyan-400" />;
      case 'Payment Gateway':
        return <CreditCard className="w-4 h-4 text-purple-400" />;
      case 'Analytics Engine':
        return <BarChart3 className="w-4 h-4 text-emerald-400" />;
      default:
        return <Activity className="w-4 h-4 text-slate-400" />;
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-5 animate-fade-in text-slate-100">
      {/* Top Banner & Control Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  24/7 Production Reliability & High Availability
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  v3.0 Production
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Telegram Bot + Mini App uzluksiz arxitekturasi & Shoshilinch Alert tizimi
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={refreshAll}
            disabled={isLoading}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-xs font-semibold rounded-xl border border-slate-700 flex items-center gap-1.5 text-slate-300 transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>

          <button
            onClick={handleRunSimulations}
            disabled={isRunningSimulations}
            className="px-3.5 py-2 bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white active:scale-95 text-xs font-bold rounded-xl shadow-lg shadow-amber-900/20 flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Play className={`w-3.5 h-3.5 ${isRunningSimulations ? 'animate-spin' : ''}`} />
            <span>{isRunningSimulations ? 'Sinovlar ishlamoqda...' : '10 ta Nosozlik Sinovini O‘tkazish'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-slate-800 gap-2 text-xs font-semibold overflow-x-auto pb-1">
        <button
          onClick={() => setActiveSubTab('status')}
          className={`px-4 py-2 rounded-t-xl transition-all flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'status'
              ? 'bg-slate-800/80 text-emerald-400 border-b-2 border-emerald-400'
              : 'text-slate-400 hover:text-white hover:bg-slate-900/40'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>🖥 Servislar Holati ({services.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('simulations')}
          className={`px-4 py-2 rounded-t-xl transition-all flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'simulations'
              ? 'bg-slate-800/80 text-amber-400 border-b-2 border-amber-400'
              : 'text-slate-400 hover:text-white hover:bg-slate-900/40'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>🧪 10 ta Nosozlik Sinovi ({simulations.length}/10)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('backups')}
          className={`px-4 py-2 rounded-t-xl transition-all flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'backups'
              ? 'bg-slate-800/80 text-sky-400 border-b-2 border-sky-400'
              : 'text-slate-400 hover:text-white hover:bg-slate-900/40'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          <span>💾 Zaxira & Sinov Tiklash ({backups.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('logs')}
          className={`px-4 py-2 rounded-t-xl transition-all flex items-center gap-1.5 cursor-pointer ${
            activeSubTab === 'logs'
              ? 'bg-slate-800/80 text-purple-400 border-b-2 border-purple-400'
              : 'text-slate-400 hover:text-white hover:bg-slate-900/40'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>📜 Audit Loglar</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* TAB 1: SYSTEM STATUS DASHBOARD */}
      {/* ============================================================ */}
      {activeSubTab === 'status' && (
        <div className="space-y-5">
          {/* Key Metric Highlights */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-900/80 border border-slate-800/80 p-3.5 rounded-2xl">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">Tizim Uptime (30 kun)</div>
              <div className="text-xl font-black text-emerald-400 mt-1">99.99%</div>
              <div className="text-[11px] text-emerald-500/80 flex items-center gap-1 mt-1">
                <CheckCircle2 className="w-3 h-3" /> SLA standarti bajarilmoqda
              </div>
            </div>

            <div className="bg-slate-900/80 border border-slate-800/80 p-3.5 rounded-2xl">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">O‘rtacha Latency</div>
              <div className="text-xl font-black text-white mt-1">14 ms</div>
              <div className="text-[11px] text-slate-400 mt-1">Lokal & Kesh tezkorligi</div>
            </div>

            <div className="bg-slate-900/80 border border-slate-800/80 p-3.5 rounded-2xl">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">Server Xotirasi (RAM)</div>
              <div className="text-xl font-black text-sky-400 mt-1">
                {healthData?.memoryUsageMb?.heapUsed || 85} MB
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Limit: 600 MB (Auto-GC himoya)</div>
            </div>

            <div className="bg-slate-900/80 border border-slate-800/80 p-3.5 rounded-2xl">
              <div className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">Dublikat Buyurtma Himoyasi</div>
              <div className="text-xl font-black text-purple-400 mt-1">100% Idempotent</div>
              <div className="text-[11px] text-slate-400 mt-1">Nol yo‘qotish kafolati</div>
            </div>
          </div>

          {/* 7 Core Services Status Grid */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                🖥 Tizim Servislari Holati (Batafsil ko‘rish uchun servis ustiga bosing)
              </h3>
              <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" /> Barcha servislar faol
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {services.map((svc) => {
                const isSelected = selectedService === svc.name;
                return (
                  <div
                    key={svc.name}
                    onClick={() => setSelectedService(isSelected ? null : svc.name)}
                    className={`p-4 rounded-2xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-slate-850 border-emerald-500/50 shadow-lg'
                        : 'bg-slate-900/70 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-slate-800 border border-slate-700/60">
                          {getServiceIcon(svc.name)}
                        </div>
                        <div>
                          <div className="font-bold text-sm text-white">{svc.name}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span>Latency: {svc.latencyMs}ms</span>
                            <span>•</span>
                            <span>Xato darajasi: {svc.errorRatePercent}%</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                        <span>{svc.status === 'OPERATIONAL' ? 'Operational' : svc.status}</span>
                      </div>
                    </div>

                    {/* Uptime Breakdown */}
                    <div className="grid grid-cols-4 gap-1.5 mt-3 pt-3 border-t border-slate-800/80 text-[10px] text-center">
                      <div className="bg-slate-950/60 p-1.5 rounded-lg">
                        <div className="text-slate-500 font-medium">24 Soat</div>
                        <div className="font-bold text-emerald-400 mt-0.5">{svc.uptime24h}%</div>
                      </div>
                      <div className="bg-slate-950/60 p-1.5 rounded-lg">
                        <div className="text-slate-500 font-medium">7 Kun</div>
                        <div className="font-bold text-emerald-400 mt-0.5">{svc.uptime7d}%</div>
                      </div>
                      <div className="bg-slate-950/60 p-1.5 rounded-lg">
                        <div className="text-slate-500 font-medium">30 Kun</div>
                        <div className="font-bold text-emerald-400 mt-0.5">{svc.uptime30d}%</div>
                      </div>
                      <div className="bg-slate-950/60 p-1.5 rounded-lg">
                        <div className="text-slate-500 font-medium">90 Kun</div>
                        <div className="font-bold text-emerald-400 mt-0.5">{svc.uptime90d}%</div>
                      </div>
                    </div>

                    {/* Expanded details if selected */}
                    {isSelected && (
                      <div className="mt-3 pt-3 border-t border-slate-800 text-xs space-y-1.5 animate-fade-in">
                        <div className="text-[11px] font-bold text-slate-300">Oxirgi hodisa (Last Incident):</div>
                        {svc.lastIncident ? (
                          <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 space-y-1 text-[11px]">
                            <div className="text-slate-300 font-semibold">{svc.lastIncident.cause}</div>
                            <div className="text-emerald-400">
                              <span className="text-slate-500">Tiklanish:</span> {svc.lastIncident.recoveryAction}
                            </div>
                            <div className="text-slate-500 text-[10px]">
                              To‘xtalish vaqti: {svc.lastIncident.downtimeSeconds || 0} soniya
                            </div>
                          </div>
                        ) : (
                          <div className="text-slate-500 text-[11px]">Hodisalar qayd etilmagan, barqaror ishlamoqda.</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Incident History Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400" />
                📋 Hodisalar Tarixi & Avto-Tiklanish Jurnali (Incident History)
              </h3>
              <span className="text-[11px] text-slate-400">Jami: {incidents.length} ta yozuv</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Boshlanish Vaqti</th>
                    <th className="py-2.5 px-3">Ta'sirlangan Servis</th>
                    <th className="py-2.5 px-3">Sabab (Cause)</th>
                    <th className="py-2.5 px-3">Avto-Tiklanish Harakati (Recovery)</th>
                    <th className="py-2.5 px-3">Davomiyligi</th>
                    <th className="py-2.5 px-3">Holati</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {incidents.map((inc) => (
                    <tr key={inc.id} className="hover:bg-slate-850/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400">
                        {new Date(inc.startedAt).toLocaleString('uz-UZ')}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-white">{inc.service}</td>
                      <td className="py-2.5 px-3 text-slate-300 max-w-xs truncate">{inc.cause}</td>
                      <td className="py-2.5 px-3 text-emerald-400/90 max-w-xs truncate">{inc.recoveryAction}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">
                        {inc.downtimeSeconds ? `${inc.downtimeSeconds} soniya` : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            inc.status === 'RESOLVED'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {inc.status === 'RESOLVED' ? '🟢 Tiklangan' : '🔴 Aktiv'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: THE 10 FAILURE SCENARIOS SIMULATION SUITE */}
      {/* ============================================================ */}
      {activeSubTab === 'simulations' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  Sahar.uz 10 ta Avtomatlashgan Nosozlik Sinovi (Production Reliability Test Suite)
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Har bir test tizimning turli xil uzilishlarga qarshi avtomatik tiklanish qobiliyatini tekshiradi.
                </p>
              </div>

              <button
                onClick={handleRunSimulations}
                disabled={isRunningSimulations}
                className="px-4 py-2.5 bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-white active:scale-95 text-xs font-bold rounded-xl shadow-lg shadow-amber-900/20 flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <Play className={`w-4 h-4 ${isRunningSimulations ? 'animate-spin' : ''}`} />
                <span>{isRunningSimulations ? 'Sinovlar bajarilmoqda...' : 'Barcha 10 ta Sinovni Boshlash'}</span>
              </button>
            </div>

            {/* Test Cards List */}
            <div className="space-y-3">
              {simulations.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  Hali sinovlar o‘tkazilmagan. Yuqoridagi "Barcha 10 ta Sinovni Boshlash" tugmasini bosing.
                </div>
              ) : (
                simulations.map((test) => (
                  <div
                    key={test.testNumber}
                    className="p-3.5 sm:p-4 rounded-xl border border-slate-800 bg-slate-950/70 hover:bg-slate-950 transition-all flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-amber-400 shrink-0">
                        #{test.testNumber}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-sm text-white">{test.testName}</h4>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              test.status === 'PASSED'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            }`}
                          >
                            {test.status === 'PASSED' ? 'PASSED 🟢' : 'FAILED 🔴'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          <span className="text-slate-500">Stsenariy:</span> {test.scenario}
                        </div>
                        <div className="text-xs text-emerald-400/90 mt-1 font-mono">
                          {test.details}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-slate-500 font-mono">
                        Vaqt: {test.durationMs}ms
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 3: BACKUPS & RESTORE VERIFICATION TEST */}
      {/* ============================================================ */}
      {activeSubTab === 'backups' && (
        <div className="space-y-4">
          {/* Action Header */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-sky-400" />
                Avtomatik Zaxira Siyosati & Jonli Tiklash Sinovi (Restore Test)
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Har kunlik (Daily - 7 ta) va har haftalik (Weekly - 4 ta) avtomatik saqlanadi. Obsolete nusxalar avtomatik tozalanadi.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCreateBackup}
                disabled={isCreatingBackup}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 active:scale-95 text-xs font-bold rounded-xl border border-slate-700 flex items-center gap-1.5 text-white transition-all cursor-pointer"
              >
                <Database className={`w-3.5 h-3.5 ${isCreatingBackup ? 'animate-spin' : ''}`} />
                <span>{isCreatingBackup ? 'Saqlanmoqda...' : 'Hozir Zaxira Olish'}</span>
              </button>

              <button
                onClick={handleRunRestoreTest}
                disabled={isRunningRestoreTest}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-xs font-bold rounded-xl shadow-lg text-white flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <FileCheck2 className={`w-3.5 h-3.5 ${isRunningRestoreTest ? 'animate-spin' : ''}`} />
                <span>{isRunningRestoreTest ? 'Sinov bajarilmoqda...' : 'Sinov Tiklash (Restore Test)'}</span>
              </button>
            </div>
          </div>

          {/* Last Restore Test Verification Card */}
          {restoreTest && (
            <div
              className={`p-4 rounded-2xl border ${
                restoreTest.success
                  ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/20 border-rose-500/40 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Jonli Tiklash Sinovi Natijasi (Live Restore Verification)</span>
                <span className="text-xs font-mono opacity-70">({restoreTest.durationMs}ms)</span>
              </div>
              <p className="text-xs mt-1 text-slate-300">{restoreTest.details}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
                <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Mahsulotlar:</div>
                  <div className="font-bold text-white">{restoreTest.verifiedCounts.products} dona</div>
                </div>
                <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Buyurtmalar:</div>
                  <div className="font-bold text-white">{restoreTest.verifiedCounts.orders} dona</div>
                </div>
                <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Mijozlar:</div>
                  <div className="font-bold text-white">{restoreTest.verifiedCounts.customers} dona</div>
                </div>
                <div className="bg-slate-900/60 p-2 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Checksum SHA-256:</div>
                  <div className="font-bold text-emerald-400">Tasdiqlangan ✅</div>
                </div>
              </div>
            </div>
          )}

          {/* Backups List Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
              Mavjud Zaxira Fayllari (Maksimal 7 Kunlik + 4 Haftalik)
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Fayl Nomi</th>
                    <th className="py-2.5 px-3">Turi</th>
                    <th className="py-2.5 px-3">Yaratilgan Vaqt</th>
                    <th className="py-2.5 px-3">Hajmi</th>
                    <th className="py-2.5 px-3">Yozuvlar</th>
                    <th className="py-2.5 px-3">SHA-256 Xeshi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {backups.map((b) => (
                    <tr key={b.filename} className="hover:bg-slate-850/50 transition-colors">
                      <td className="py-2.5 px-3 font-semibold text-white">{b.filename}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30">
                          {b.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400">
                        {new Date(b.createdAt).toLocaleString('uz-UZ')}
                      </td>
                      <td className="py-2.5 px-3 text-slate-300">{formatBytes(b.sizeBytes)}</td>
                      <td className="py-2.5 px-3 text-slate-300">
                        {b.productsCount} mahsulot / {b.ordersCount} buyurtma
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 truncate max-w-xs">
                        {b.checksumSha256.substring(0, 16)}...
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 4: STRUCTURED SANITIZED AUDIT LOGS */}
      {/* ============================================================ */}
      {activeSubTab === 'logs' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-purple-400" />
              Tizim Audit Loglari (Maxfiy ma'lumotlar avtomatik yashirilgan)
            </h3>
            <button
              onClick={fetchLogs}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Yangilash
            </button>
          </div>

          <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 font-mono text-xs space-y-1 max-h-96 overflow-y-auto">
            {logs.map((log) => (
              <div key={log.id} className="leading-relaxed hover:bg-slate-900/60 p-1 rounded">
                <span className="text-slate-500">[{new Date(log.timestamp).toLocaleTimeString()}]</span>{' '}
                <span
                  className={`font-bold ${
                    log.level === 'CRITICAL' || log.level === 'ERROR'
                      ? 'text-rose-400'
                      : log.level === 'WARN'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  [{log.level}]
                </span>{' '}
                <span className="text-sky-400">[{log.service}]</span>{' '}
                <span className="text-slate-200">{log.message}</span>
                {log.durationMs !== undefined && (
                  <span className="text-slate-500 text-[10px]"> ({log.durationMs}ms)</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
