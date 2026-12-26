import React, { useState, useEffect, useRef } from 'react';
import * as d3 from 'd3';
import {
  Users,
  Gift,
  Coins,
  TrendingUp,
  Sliders,
  CheckCircle,
  AlertCircle,
  Search,
  RefreshCw,
  Award,
  ArrowRight,
  ShieldCheck,
  Percent,
  History,
  Copy,
  ExternalLink,
  BarChart2,
  Calendar,
  Layers,
  Sparkles,
} from 'lucide-react';
import { referralService } from '../../services/referralService';
import { db } from '../../services/database';
import {
  AdminReferralAnalytics,
  Referral,
  ReferralSettings,
  ReferralSettingsAuditEntry,
  Language,
  AdminUser,
} from '../../types';
import { haptic } from '../../utils/haptic';

interface AdminReferralViewProps {
  currentAdmin: AdminUser;
  language: Language;
}

export const AdminReferralView: React.FC<AdminReferralViewProps> = ({
  currentAdmin,
  language,
}) => {
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'FUNNEL_CHART' | 'AUDIT_LOGS' | 'TESTER'>('OVERVIEW');
  const [analytics, setAnalytics] = useState<AdminReferralAnalytics | null>(null);
  const [settings, setSettings] = useState<ReferralSettings | null>(null);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [auditLogs, setAuditLogs] = useState<ReferralSettingsAuditEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Settings editing state
  const [editIsActive, setEditIsActive] = useState(true);
  const [editReferrerBonus, setEditReferrerBonus] = useState(10000);
  const [editReferredBonus, setEditReferredBonus] = useState(10000);
  const [editMinOrder, setEditMinOrder] = useState(50000);
  const [editAuditNotes, setEditAuditNotes] = useState('');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Deep Link Simulator state
  const [simulatedCode, setSimulatedCode] = useState('SAHAR1000');
  const [simulatedCustomerId, setSimulatedCustomerId] = useState('');
  const [simulatedResult, setSimulatedResult] = useState<any>(null);

  const d3ChartRef = useRef<SVGSVGElement | null>(null);
  const isUz = language === 'uz';

  const loadData = () => {
    const an = referralService.getAdminAnalytics();
    const st = referralService.getSettings();
    const list = db.getReferrals();
    const logs = db.getReferralAuditLogs();

    setAnalytics(an);
    setSettings(st);
    setReferrals(list);
    setAuditLogs(logs);

    setEditIsActive(st.isActive);
    setEditReferrerBonus(st.referrerBonusAmount);
    setEditReferredBonus(st.referredBonusAmount);
    setEditMinOrder(st.minQualifyingOrderAmount);
  };

  useEffect(() => {
    loadData();
    const unsub = db.subscribe(() => {
      loadData();
    });
    return () => unsub();
  }, []);

  // D3 Chart Rendering
  useEffect(() => {
    if (activeTab === 'FUNNEL_CHART' && d3ChartRef.current && analytics) {
      const svg = d3.select(d3ChartRef.current);
      svg.selectAll('*').remove();

      const width = 600;
      const height = 300;
      const margin = { top: 30, right: 30, bottom: 50, left: 60 };

      const data = [
        { stage: isUz ? '1. Ulashildi' : '1. Отправлено', value: analytics.funnel.linkShared, color: '#94a3b8' },
        { stage: isUz ? '2. Havola ochildi' : '2. Переход', value: analytics.funnel.landingViews, color: '#60a5fa' },
        { stage: isUz ? '3. Ro‘yxatdan o‘tdi' : '3. Регистрация', value: analytics.funnel.registrations, color: '#fbbf24' },
        { stage: isUz ? '4. 1-Buyurtma' : '4. 1-й заказ', value: analytics.funnel.firstOrders, color: '#f97316' },
        { stage: isUz ? '5. Yetkazildi & Bonus' : '5. Награда', value: analytics.funnel.rewardsIssued, color: '#10b981' },
      ];

      const x = d3
        .scaleBand()
        .domain(data.map((d) => d.stage))
        .range([margin.left, width - margin.right])
        .padding(0.3);

      const y = d3
        .scaleLinear()
        .domain([0, d3.max(data, (d) => d.value) || 10])
        .nice()
        .range([height - margin.bottom, margin.top]);

      // X Axis
      svg
        .append('g')
        .attr('transform', `translate(0,${height - margin.bottom})`)
        .call(d3.axisBottom(x))
        .selectAll('text')
        .attr('font-size', '11px')
        .attr('font-weight', '600')
        .attr('fill', '#475569');

      // Y Axis
      svg
        .append('g')
        .attr('transform', `translate(${margin.left},0)`)
        .call(d3.axisLeft(y).ticks(5))
        .selectAll('text')
        .attr('font-size', '11px')
        .attr('fill', '#64748b');

      // Bars
      svg
        .selectAll('.bar')
        .data(data)
        .enter()
        .append('rect')
        .attr('class', 'bar')
        .attr('x', (d) => x(d.stage) || 0)
        .attr('y', height - margin.bottom)
        .attr('width', x.bandwidth())
        .attr('height', 0)
        .attr('rx', 8)
        .attr('fill', (d) => d.color)
        .transition()
        .duration(800)
        .attr('y', (d) => y(d.value))
        .attr('height', (d) => height - margin.bottom - y(d.value));

      // Value labels above bars
      svg
        .selectAll('.label')
        .data(data)
        .enter()
        .append('text')
        .attr('class', 'label')
        .attr('x', (d) => (x(d.stage) || 0) + x.bandwidth() / 2)
        .attr('y', (d) => y(d.value) - 8)
        .attr('text-anchor', 'middle')
        .attr('font-size', '12px')
        .attr('font-weight', 'bold')
        .attr('fill', '#1e293b')
        .text((d) => d.value);
    }
  }, [activeTab, analytics, isUz]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    haptic.impact('medium');

    const updated = referralService.updateSettings(
      {
        isActive: editIsActive,
        referrerBonusAmount: Number(editReferrerBonus),
        referredBonusAmount: Number(editReferredBonus),
        minQualifyingOrderAmount: Number(editMinOrder),
      },
      currentAdmin.name || 'Super Admin'
    );

    setSettings(updated);
    setIsSaving(false);
    setSaveSuccess(true);
    setEditAuditNotes('');
    haptic.notification('success');
    setTimeout(() => setSaveSuccess(false), 3000);
    loadData();
  };

  const handleRunSimulator = () => {
    haptic.impact('light');
    if (!simulatedCustomerId) {
      const customers = db.getCustomers();
      if (customers.length > 0) {
        setSimulatedCustomerId(customers[0].id);
      }
    }
    const result = referralService.attributeCustomerReferral(
      simulatedCode,
      simulatedCustomerId || 'test-customer-id'
    );
    setSimulatedResult(result);
  };

  if (!analytics || !settings) {
    return (
      <div className="p-8 text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-emerald-600 border-t-transparent mx-auto" />
      </div>
    );
  }

  const filteredReferrals = referrals.filter((r) => {
    const matchesSearch =
      (r.referralCode && r.referralCode.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (r.referrerCustomer?.name &&
        r.referrerCustomer.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (r.referredCustomer?.name &&
        r.referredCustomer.name.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-400 rounded-xl">
              <Gift className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-xl font-black text-zinc-900 dark:text-zinc-100">
                {isUz ? 'Referral & Takliflar Boshqaruvi' : 'Управление Рефералами'}
              </h2>
              <p className="text-xs text-zinc-500">
                {isUz
                  ? '13-Bosqich: Avtomatlashtirilgan keshbek, anti-fraud, D3 tahlil va audit jurnali'
                  : 'Фаза 13: Автоматический кэшбэк, антифрод, D3 воронка и журнал аудита'}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={() => {
            haptic.impact('light');
            loadData();
          }}
          className="flex items-center gap-1.5 text-xs font-semibold px-3 py-2 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 text-zinc-700 dark:text-zinc-300 rounded-xl transition-colors self-start sm:self-auto"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{isUz ? 'Yangilash' : 'Обновить'}</span>
        </button>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {isUz ? 'Jami Referral' : 'Всего рефералов'}
            </span>
            <Users className="w-4 h-4 text-zinc-400" />
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100">{analytics.totalReferrals}</p>
          <div className="mt-2 text-xs text-zinc-500 flex gap-2">
            <span>{analytics.registeredCount} {isUz ? 'ro‘yxatda' : 'зарег.'}</span>
            <span>•</span>
            <span className="text-emerald-600 font-semibold">{analytics.rewardedCount} {isUz ? 'mukofotlangan' : 'награжд.'}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {isUz ? 'Berilgan Keshbek' : 'Выдано бонусов'}
            </span>
            <Coins className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600">
            {analytics.totalBonusesDistributed.toLocaleString()} <span className="text-xs font-bold text-zinc-400">UZS</span>
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            {isUz ? 'Ikki tomonlama keshbek hisobi' : 'Двусторонний кэшбэк'}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {isUz ? 'Referral Savdosi' : 'Выручка от рефералов'}
            </span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-600">
            {analytics.totalReferralRevenue.toLocaleString()} <span className="text-xs font-bold text-zinc-400">UZS</span>
          </p>
          <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            {isUz ? `Sof tushum: +${analytics.netReferralRevenue.toLocaleString()} UZS` : `Чистая: +${analytics.netReferralRevenue.toLocaleString()} UZS`}
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs">
          <div className="flex items-center justify-between text-zinc-500 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">
              {isUz ? 'Konversiya' : 'Конверсия'}
            </span>
            <Percent className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-black text-indigo-600">
            {analytics.funnel.conversionRegToQualPercent}%
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            {isUz ? 'Ro‘yxatdan xaridgacha' : 'От рег. до заказа'}
          </p>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-2 overflow-x-auto">
        <button
          onClick={() => setActiveTab('OVERVIEW')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            activeTab === 'OVERVIEW'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{isUz ? 'Ro‘yxat & Sozlamalar' : 'Список и настройки'}</span>
        </button>

        <button
          onClick={() => setActiveTab('FUNNEL_CHART')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            activeTab === 'FUNNEL_CHART'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <BarChart2 className="w-4 h-4" />
          <span>{isUz ? '📊 D3 Konversiya Voronkasi' : '📊 D3 Воронка'}</span>
        </button>

        <button
          onClick={() => setActiveTab('AUDIT_LOGS')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            activeTab === 'AUDIT_LOGS'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <History className="w-4 h-4" />
          <span>{isUz ? `🛡️ Audit Tarixi (${auditLogs.length})` : `🛡️ Аудит (${auditLogs.length})`}</span>
        </button>

        <button
          onClick={() => setActiveTab('TESTER')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
            activeTab === 'TESTER'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>{isUz ? '🚀 Havola & Test Simulator' : '🚀 Тестер ссылок'}</span>
        </button>
      </div>

      {/* SUB-TAB: D3 FUNNEL VISUALIZATION */}
      {activeTab === 'FUNNEL_CHART' && (
        <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-emerald-600" />
              <span>{isUz ? 'Referral Marketing Konversiya Grafigi (D3.js)' : 'Воронка конверсии (D3.js)'}</span>
            </h3>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-xl">
              {isUz ? 'Real vaqt dinamikasi' : 'Динамика в реальном времени'}
            </span>
          </div>

          <div className="flex justify-center p-4 bg-zinc-50 dark:bg-zinc-950/40 rounded-2xl overflow-x-auto">
            <svg ref={d3ChartRef} width="600" height="300" className="max-w-full" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800 rounded-xl text-center">
              <p className="text-[10px] text-zinc-400 uppercase font-bold">{isUz ? 'Havola ulashildi' : 'Отправлено'}</p>
              <p className="text-lg font-black text-zinc-800 dark:text-zinc-200 mt-0.5">{analytics.funnel.linkShared}</p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800 rounded-xl text-center">
              <p className="text-[10px] text-zinc-400 uppercase font-bold">{isUz ? 'Kirishlar' : 'Переходов'}</p>
              <p className="text-lg font-black text-zinc-800 dark:text-zinc-200 mt-0.5">{analytics.funnel.landingViews}</p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800 rounded-xl text-center">
              <p className="text-[10px] text-zinc-400 uppercase font-bold">{isUz ? 'Ro‘yxatdan o‘tish' : 'Регистраций'}</p>
              <p className="text-lg font-black text-zinc-800 dark:text-zinc-200 mt-0.5">{analytics.funnel.registrations}</p>
            </div>
            <div className="p-3 bg-zinc-50 dark:bg-zinc-800 rounded-xl text-center">
              <p className="text-[10px] text-zinc-400 uppercase font-bold">{isUz ? '1-Buyurtma' : 'Первый заказ'}</p>
              <p className="text-lg font-black text-zinc-800 dark:text-zinc-200 mt-0.5">{analytics.funnel.firstOrders}</p>
            </div>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/50 rounded-xl text-center">
              <p className="text-[10px] text-emerald-600 uppercase font-bold">{isUz ? 'Yetkazildi & Keshbek' : 'Награждено'}</p>
              <p className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{analytics.funnel.rewardsIssued}</p>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: AUDIT LOGS */}
      {activeTab === 'AUDIT_LOGS' && (
        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <History className="w-5 h-5 text-emerald-600" />
              <span>{isUz ? 'Referral Sozlamalari Audit Tarixi (Admin Changes)' : 'Журнал изменений настроек'}</span>
            </h3>
            <span className="text-xs text-zinc-500 font-medium">
              {isUz ? 'Kim o‘zgartirdi, qachon va qaysi parametrlar' : 'Кто, когда и какие параметры изменил'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-700">
                <tr>
                  <th className="p-3.5">Vaqt (Timestamp)</th>
                  <th className="p-3.5">Admin</th>
                  <th className="p-3.5">O‘zgartirilgan maydonlar</th>
                  <th className="p-3.5">Eski qiymat</th>
                  <th className="p-3.5">Yangi qiymat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-700 dark:text-zinc-300">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-zinc-400">
                      {isUz ? 'Audit yozuvlari mavjud emas' : 'Записи аудита отсутствуют'}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                      <td className="p-3.5 font-mono text-zinc-500">
                        {new Date(log.timestamp).toLocaleString(isUz ? 'uz-UZ' : 'ru-RU')}
                      </td>
                      <td className="p-3.5 font-bold text-zinc-900 dark:text-zinc-100">
                        {log.adminName}
                      </td>
                      <td className="p-3.5">
                        {log.changes.map((c, i) => (
                          <div key={i} className="font-semibold text-zinc-800 dark:text-zinc-200">
                            {c.fieldLabelUz || c.field}
                          </div>
                        ))}
                      </td>
                      <td className="p-3.5 font-mono text-red-500">
                        {log.changes.map((c, i) => (
                          <div key={i}>{String(c.oldValue)}</div>
                        ))}
                      </td>
                      <td className="p-3.5 font-mono text-emerald-600 font-bold">
                        {log.changes.map((c, i) => (
                          <div key={i}>{String(c.newValue)}</div>
                        ))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB: TESTER & DEEP-LINK SIMULATOR */}
      {activeTab === 'TESTER' && (
        <div className="bg-white dark:bg-zinc-900 p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <span>{isUz ? 'Telegram Deep Link & Attribution Test Simulator' : 'Тестер диплинков и атрибуции'}</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-1">
              {isUz
                ? 'Telegram bot startapp parametri orqali referral kodi qanday qabul qilinishini tekshiring'
                : 'Проверьте обработку deep-link параметров Telegram Mini App'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700 space-y-3">
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Referral Kodi (Test):
                </label>
                <input
                  type="text"
                  value={simulatedCode}
                  onChange={(e) => setSimulatedCode(e.target.value.toUpperCase())}
                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Telegram Bot Deep Link Formati:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`https://t.me/saharUz_bot?startapp=ref_${simulatedCode}`}
                    className="flex-1 bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono text-zinc-600 dark:text-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`https://t.me/saharUz_bot?startapp=ref_${simulatedCode}`);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                {copiedLink && <span className="text-[11px] font-bold text-emerald-600">Nusxalandi!</span>}
              </div>

              <button
                type="button"
                onClick={handleRunSimulator}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs"
              >
                Attribution Tekshiruvini Ishga Tushirish
              </button>
            </div>

            <div className="p-4 bg-zinc-50 dark:bg-zinc-800/60 rounded-2xl border border-zinc-200 dark:border-zinc-700">
              <h4 className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-2">Simulyatsiya Natijasi:</h4>
              {simulatedResult ? (
                <div className="p-3 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs space-y-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        simulatedResult.success
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {simulatedResult.success ? '✓ MUVAFFAQIYATLI' : '✕ RAD ETILDI'}
                    </span>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {simulatedResult.message}
                    </span>
                  </div>
                  {simulatedResult.error && (
                    <p className="text-red-500 font-mono text-[11px]">{simulatedResult.error}</p>
                  )}
                  {simulatedResult.referral && (
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400 space-y-1 pt-1 border-t border-zinc-100 dark:border-zinc-800">
                      <p>Taklif qiluvchi ID: <span className="font-mono text-zinc-900 dark:text-zinc-100">{simulatedResult.referral.referrerCustomerId}</span></p>
                      <p>Holati: <span className="font-bold text-emerald-600">{simulatedResult.referral.status}</span></p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-8 text-center text-zinc-400 text-xs">
                  Tekshirish uchun yuqoridagi tugmani bosing
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: OVERVIEW (Settings + Referrals Table) */}
      {activeTab === 'OVERVIEW' && (
        <>
          {/* Program Settings Form */}
          <div className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Sliders className="w-5 h-5 text-emerald-600" />
                {isUz ? 'Dastur parametrlarini sozlash (Super Admin)' : 'Настройки программы (Супер Админ)'}
              </h3>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950 px-2.5 py-1 rounded-lg">
                {isUz ? 'Avtomatlashtirilgan keshbek' : 'Автокэшбэк'}
              </span>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isUz ? 'Taklif qiluvchi bonusi (UZS)' : 'Бонус пригласителю (UZS)'}
                  </label>
                  <input
                    type="number"
                    value={editReferrerBonus}
                    onChange={(e) => setEditReferrerBonus(Number(e.target.value))}
                    min={0}
                    step={1000}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 focus:bg-white outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isUz ? 'Yangi do‘st bonusi (UZS)' : 'Бонус новому другу (UZS)'}
                  </label>
                  <input
                    type="number"
                    value={editReferredBonus}
                    onChange={(e) => setEditReferredBonus(Number(e.target.value))}
                    min={0}
                    step={1000}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 focus:bg-white outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    {isUz ? 'Minimal buyurtma talabi (UZS)' : 'Минимальный заказ (UZS)'}
                  </label>
                  <input
                    type="number"
                    value={editMinOrder}
                    onChange={(e) => setEditMinOrder(Number(e.target.value))}
                    min={0}
                    step={5000}
                    className="w-full bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100 focus:border-emerald-500 focus:bg-white outline-hidden"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsActive}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded-sm border-zinc-300 focus:ring-emerald-500"
                  />
                  <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                    {isUz ? 'Referral dasturi faol bo‘lsin' : 'Реферальная программа активна'}
                  </span>
                </label>

                <div className="flex items-center gap-3">
                  {saveSuccess && (
                    <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                      <CheckCircle className="w-4 h-4" />
                      {isUz ? 'Saqlandi!' : 'Сохранено!'}
                    </span>
                  )}
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold rounded-xl transition-colors shadow-xs"
                  >
                    {isSaving ? (isUz ? 'Saqlanmoqda...' : 'Сохранение...') : (isUz ? 'Sozlamalarni saqlash' : 'Сохранить настройки')}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Referrals Detailed Table */}
          <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-600" />
                {isUz ? 'Referral munosabatlari ro‘yxati' : 'Реестр реферальных связей'}
              </h3>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isUz ? 'Kod yoki ism bo‘yicha...' : 'Поиск...'}
                    className="pl-9 pr-3 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-zinc-100 focus:bg-white focus:border-emerald-500 outline-hidden w-48"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium text-zinc-700 dark:text-zinc-300 outline-hidden"
                >
                  <option value="ALL">{isUz ? 'Barcha holatlar' : 'Все статусы'}</option>
                  <option value="REGISTERED">{isUz ? 'Ro‘yxatdan o‘tgan' : 'Зарегистрирован'}</option>
                  <option value="QUALIFIED">{isUz ? 'Tasdiqlangan' : 'Квалифицирован'}</option>
                  <option value="REWARDED">{isUz ? 'Mukofotlangan' : 'Награжден'}</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-zinc-500 font-semibold border-b border-zinc-200 dark:border-zinc-700">
                  <tr>
                    <th className="p-3.5">Referral Kodi</th>
                    <th className="p-3.5">Taklif qiluvchi (Referrer)</th>
                    <th className="p-3.5">Yangi do‘st (Referred)</th>
                    <th className="p-3.5">Holat</th>
                    <th className="p-3.5">Buyurtma</th>
                    <th className="p-3.5">Bonus</th>
                    <th className="p-3.5">Sana</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-zinc-700 dark:text-zinc-300">
                  {filteredReferrals.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-zinc-400">
                        {isUz ? 'Hech qanday ma’lumot topilmadi' : 'Записи не найдены'}
                      </td>
                    </tr>
                  ) : (
                    filteredReferrals.map((item) => (
                      <tr key={item.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                        <td className="p-3.5 font-mono font-bold text-zinc-900 dark:text-zinc-100">
                          {item.referralCode}
                        </td>
                        <td className="p-3.5 font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.referrerCustomer?.name || item.referrerCustomerId}
                        </td>
                        <td className="p-3.5 font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.referredCustomer?.name || item.referredCustomerId}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md font-bold text-[11px] ${
                              item.status === 'REWARDED'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                : item.status === 'REGISTERED'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="p-3.5">
                          {item.qualifyingOrderId ? (
                            <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                              #{item.qualifyingOrderId} ({item.qualifyingOrderAmount?.toLocaleString()} UZS)
                            </span>
                          ) : (
                            <span className="text-zinc-400">—</span>
                          )}
                        </td>
                        <td className="p-3.5 font-bold text-zinc-900 dark:text-zinc-100">
                          {item.referrerRewardAmount?.toLocaleString()} UZS
                        </td>
                        <td className="p-3.5 text-zinc-400">
                          {new Date(item.createdAt).toLocaleDateString(isUz ? 'uz-UZ' : 'ru-RU')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
