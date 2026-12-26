import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  GitCompare,
  Tag,
  History,
  Lightbulb,
  FileText,
  RefreshCw,
  ExternalLink,
  Send,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Upload,
  TrendingUp,
} from 'lucide-react';
import {
  saharAiClient,
  SmartSearchDomain,
  AiSmartSearchResult,
  AiReconciliationReport,
  SmartPricePreviewReport,
  PriceRoundingMode,
  PriceRoundingDirection,
  PriceHistorySearchEntry,
  AiBusinessAdvisorResponse,
  AiPredictiveForecastReport,
  SmartDocumentCategory,
  AiSmartDocumentRecord,
  AiActionRequest,
  ChatAttachmentPayload,
} from '../../services/saharAiClient';
import { useApp } from '../../context/AppContext';

type InsightSubTab =
  | 'search'
  | 'reconcile'
  | 'prices'
  | 'price_history'
  | 'advisor'
  | 'documents';

interface AiInsightsAndReconcilePanelProps {
  onActionPrepared?: (action: AiActionRequest) => void;
  onNavigateModule?: (targetTab: string, isSuperEngineTab?: boolean) => void;
  onSwitchAiTab?: (tab: 'chat' | 'command' | 'tasks' | 'approvals' | 'insights' | 'history') => void;
  initialSubTab?: InsightSubTab;
}

const SUB_TABS: Array<{ id: InsightSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'search', label: 'Smart Qidiruv', icon: Search },
  { id: 'reconcile', label: 'Muvofiqlik', icon: GitCompare },
  { id: 'prices', label: 'Narx Menejeri (24)', icon: Tag },
  { id: 'price_history', label: 'Narx Tarixi', icon: History },
  { id: 'advisor', label: 'Maslahatchi & Prognoz', icon: Lightbulb },
  { id: 'documents', label: 'Hujjatlar', icon: FileText },
];

const SEARCH_DOMAINS: SmartSearchDomain[] = [
  'ALL',
  'PRODUCTS',
  'CATEGORIES',
  'ORDERS',
  'CUSTOMERS',
  'SUPPLIERS',
  'PURCHASES',
  'INVENTORY',
  'POS',
  'RETURNS',
  'CASHBACK',
  'EXPENSES',
  'FINANCE',
  'EMPLOYEES',
  'REPORTS',
  'AUDIT',
];

const DOC_CATEGORIES: Array<{ value: SmartDocumentCategory; label: string }> = [
  { value: 'SUPPLIER_INVOICE', label: 'Yetkazib beruvchi nakladnoyi' },
  { value: 'PAYMENT_RECEIPT', label: 'To‘lov kvitansiyasi / Chek' },
  { value: 'EXPENSE_DOCUMENT', label: 'Xarajat hujjati' },
  { value: 'CONTRACT', label: 'Shartnoma' },
  { value: 'INVENTORY_LIST', label: 'Inventarizatsiya ro‘yxati' },
  { value: 'RETURN_DOCUMENT', label: 'Qaytarish hujjati' },
  { value: 'FINANCIAL_REPORT', label: 'Moliyaviy hisobot' },
];

export const AiInsightsAndReconcilePanel: React.FC<AiInsightsAndReconcilePanelProps> = ({
  onActionPrepared,
  onNavigateModule,
  onSwitchAiTab,
  initialSubTab,
}) => {
  const { showToast } = useApp();
  const [subTab, setSubTab] = useState<InsightSubTab>(initialSubTab || 'search');

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  // --- Smart Search ---
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDomain, setSearchDomain] = useState<SmartSearchDomain>('ALL');
  const [searchResult, setSearchResult] = useState<AiSmartSearchResult | null>(null);
  const [searching, setSearching] = useState(false);

  // --- Reconciliation ---
  const [reconciliation, setReconciliation] = useState<AiReconciliationReport | null>(null);
  const [loadingReconcile, setLoadingReconcile] = useState(false);

  // --- Smart Price Manager (Module 24) ---
  const [priceScope, setPriceScope] = useState<
    'NATURAL' | 'INDIVIDUAL' | 'BRAND' | 'CATEGORY' | 'BULK_CSV' | 'COST_BASED'
  >('NATURAL');
  const [naturalPriceCommand, setNaturalPriceCommand] = useState('');
  const [priceTargetQuery, setPriceTargetQuery] = useState('');
  const [includeSubcategories, setIncludeSubcategories] = useState(true);
  const [excludeNamesRaw, setExcludeNamesRaw] = useState('');
  const [csvText, setCsvText] = useState('');
  const [adjMode, setAdjMode] = useState<
    'PERCENT_CHANGE' | 'FIXED_PRICE' | 'FIXED_DELTA' | 'TARGET_MARGIN' | 'TARGET_MARKUP'
  >('PERCENT_CHANGE');
  const [adjValue, setAdjValue] = useState('10');
  const [roundingStep, setRoundingStep] = useState<PriceRoundingMode>('100');
  const [roundingDir, setRoundingDir] = useState<PriceRoundingDirection>('nearest');
  const [allowLossOverride, setAllowLossOverride] = useState(false);
  const [pricePreview, setPricePreview] = useState<SmartPricePreviewReport | null>(null);
  const [loadingPricePreview, setLoadingPricePreview] = useState(false);
  const [submittingPrices, setSubmittingPrices] = useState(false);

  // --- Price History & Rollback ---
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyBrand, setHistoryBrand] = useState('');
  const [historySource, setHistorySource] = useState('');
  const [historyDirection, setHistoryDirection] = useState<'' | 'up' | 'down'>('');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [priceHistory, setPriceHistory] = useState<PriceHistorySearchEntry[]>([]);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Set<string>>(new Set());
  const [restorePreview, setRestorePreview] = useState<SmartPricePreviewReport | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // --- Advisor & Forecast ---
  const [advisor, setAdvisor] = useState<AiBusinessAdvisorResponse | null>(null);
  const [forecast, setForecast] = useState<AiPredictiveForecastReport | null>(null);
  const [forecastHorizon, setForecastHorizon] = useState<7 | 14 | 30>(7);
  const [loadingAdvisor, setLoadingAdvisor] = useState(false);

  // --- Extended Documents ---
  const [smartDocs, setSmartDocs] = useState<AiSmartDocumentRecord[]>([]);
  const [docCategoryHint, setDocCategoryHint] = useState<SmartDocumentCategory>('EXPENSE_DOCUMENT');
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const docInputRef = useRef<HTMLInputElement>(null);

  const loadReconciliation = useCallback(async () => {
    setLoadingReconcile(true);
    const res = await saharAiClient.getReconciliation();
    if (res.success && res.reconciliation) setReconciliation(res.reconciliation);
    setLoadingReconcile(false);
  }, []);

  const loadPriceHistory = useCallback(async () => {
    setLoadingHistory(true);
    const list = await saharAiClient.getPriceHistory({
      ...(historyQuery.trim() ? { q: historyQuery.trim() } : {}),
      ...(historyBrand.trim() ? { brand: historyBrand.trim() } : {}),
      ...(historySource.trim() ? { source: historySource.trim() } : {}),
      ...(historyDirection ? { direction: historyDirection } : {}),
      ...(historyDateFrom ? { dateFrom: historyDateFrom } : {}),
      ...(historyDateTo ? { dateTo: historyDateTo } : {}),
      limit: 100,
    });
    setPriceHistory(list);
    setLoadingHistory(false);
  }, [historyQuery, historyBrand, historySource, historyDirection, historyDateFrom, historyDateTo]);

  const loadAdvisorAndForecast = useCallback(async () => {
    setLoadingAdvisor(true);
    const [advRes, fcRes] = await Promise.all([
      saharAiClient.getBusinessAdvisor(),
      saharAiClient.getForecast(forecastHorizon),
    ]);
    if (advRes.success && advRes.advisor) setAdvisor(advRes.advisor);
    if (fcRes.success && fcRes.forecast) setForecast(fcRes.forecast);
    setLoadingAdvisor(false);
  }, [forecastHorizon]);

  const loadDocuments = useCallback(async () => {
    const list = await saharAiClient.listSmartDocuments(50);
    setSmartDocs(list);
  }, []);

  useEffect(() => {
    if (subTab === 'reconcile') loadReconciliation();
    if (subTab === 'price_history') loadPriceHistory();
    if (subTab === 'advisor') loadAdvisorAndForecast();
    if (subTab === 'documents') loadDocuments();
  }, [subTab, loadReconciliation, loadPriceHistory, loadAdvisorAndForecast, loadDocuments]);

  const handleSmartSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    const res = await saharAiClient.smartSearch(searchQuery.trim(), searchDomain);
    if (res.success && res.searchResult) {
      setSearchResult(res.searchResult);
    } else {
      showToast(res.error || 'Qidiruvda xatolik', 'warning');
    }
    setSearching(false);
  };

  const handlePrepareReconcileFix = async (
    actionType: string,
    payload: Record<string, any>
  ) => {
    const res = await saharAiClient.prepareAction(actionType, payload);
    if (res.success && res.action) {
      showToast('Tuzatish amali tasdiq navbatiga yuborildi', 'success');
      onActionPrepared?.(res.action);
      onSwitchAiTab?.('approvals');
    } else {
      showToast(res.error || 'Tuzatish tayyorlashda xatolik', 'warning');
    }
  };

  const handlePreviewPrices = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingPricePreview(true);
    try {
      const excludeNames = excludeNamesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const valNum = Number(adjValue) || 0;
      const adjustment = {
        mode: adjMode,
        value: valNum,
        roundingStep,
        roundingDirection: roundingDir,
      };

      const res =
        priceScope === 'NATURAL'
          ? await saharAiClient.previewSmartPrices({ commandText: naturalPriceCommand.trim() })
          : await saharAiClient.previewSmartPrices({
              scopeType: priceScope,
              ...(priceScope === 'INDIVIDUAL' || priceScope === 'COST_BASED'
                ? { productQuery: priceTargetQuery.trim() }
                : {}),
              ...(priceScope === 'BRAND' ? { brand: priceTargetQuery.trim() } : {}),
              ...(priceScope === 'CATEGORY'
                ? { categoryQuery: priceTargetQuery.trim(), includeSubcategories }
                : {}),
              ...(excludeNames.length > 0 ? { excludeNames } : {}),
              ...(priceScope === 'BULK_CSV' ? { csvText } : {}),
              adjustment,
            });

      if (res.success && res.preview) {
        setPricePreview(res.preview);
      } else {
        showToast(res.error || 'Narx preview hisoblashda xatolik', 'warning');
      }
    } finally {
      setLoadingPricePreview(false);
    }
  };

  const handleSubmitPriceApproval = async (
    preview: SmartPricePreviewReport,
    actionType: 'BULK_PRICE_UPDATE' | 'RESTORE_PRICES'
  ) => {
    const changedItems = preview.items.filter(
      (i) => !i.unchanged && (i.valid || allowLossOverride) && i.newSellingPrice > 0
    );
    if (changedItems.length === 0) {
      showToast('Yangilanadigan mos mahsulotlar topilmadi', 'warning');
      return;
    }
    setSubmittingPrices(true);
    try {
      const res = await saharAiClient.prepareAction(actionType, {
        items: changedItems.map((i) => ({
          productId: i.productId,
          newSellingPrice: i.newSellingPrice,
          expectedPriceVersion: i.priceVersion,
        })),
        reason: preview.adjustmentDescription || preview.scopeLabel,
        source: actionType === 'RESTORE_PRICES' ? 'SAHAR_AI_RESTORE' : 'SAHAR_AI_PRICE_MANAGER',
        allowLossOverride,
      });
      if (res.success && res.action) {
        showToast(`${changedItems.length} ta narx o‘zgarishi tasdiq navbatiga yuborildi`, 'success');
        onActionPrepared?.(res.action);
        onSwitchAiTab?.('approvals');
      } else {
        showToast(res.error || 'Tasdiq navbatiga yuborib bo‘lmadi', 'warning');
      }
    } finally {
      setSubmittingPrices(false);
    }
  };

  const handlePreviewRestore = async () => {
    const ids = Array.from(selectedHistoryIds);
    if (ids.length === 0) return;
    const res = await saharAiClient.previewPriceRestore(ids);
    if (res.success && res.preview) {
      setRestorePreview(res.preview);
    } else {
      showToast(res.error || 'Tiklash preview xatosi', 'warning');
    }
  };

  const handleDocumentsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingDocs(true);
    try {
      const payloads: ChatAttachmentPayload[] = [];
      for (const f of Array.from(files)) {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => {
            const s = String(r.result || '');
            resolve(s.includes(',') ? s.split(',')[1] : s);
          };
          r.onerror = () => reject(new Error(f.name));
          r.readAsDataURL(f);
        });
        payloads.push({ fileName: f.name, mimeType: f.type || 'application/pdf', base64Data });
      }
      const res = await saharAiClient.processSmartDocuments(payloads, docCategoryHint);
      if (res.success) {
        showToast(`${(res.documents?.length || 0) + (res.invoices?.length || 0)} ta hujjat tahlil qilindi`, 'success');
        await loadDocuments();
      } else {
        showToast(res.error || 'Hujjatni tahlil qilishda xatolik', 'warning');
      }
    } catch (err: any) {
      showToast(err?.message || 'Yuklashda xatolik', 'warning');
    } finally {
      setUploadingDocs(false);
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-zinc-50/40 dark:bg-zinc-950">
      {/* Sub-navigation */}
      <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? 'bg-purple-600 text-white'
                  : 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
        {/* 1. SMART SEARCH */}
        {subTab === 'search' && (
          <>
            <form
              onSubmit={handleSmartSearch}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  AI Smart Qidiruv (15 Biznes Domeni)
                </h3>
                <p className="text-xs text-zinc-500">
                  O‘zbek lotin, kirill va rus tillarida aniq (barcode/ID/telefon) hamda o‘xshash natijalar bo‘yicha qidirish
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={searchDomain}
                  onChange={(e) => setSearchDomain(e.target.value as SmartSearchDomain)}
                  className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono"
                >
                  {SEARCH_DOMAINS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mahsulot, shtrix-kod, buyurtma #raqami, mijoz telefoni, yetkazib beruvchi..."
                  className="flex-1 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:border-purple-500"
                />
                <button
                  type="submit"
                  disabled={searching || !searchQuery.trim()}
                  className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{searching ? 'Qidirilmoqda...' : 'Qidirish'}</span>
                </button>
              </div>
            </form>

            {searchResult && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-zinc-500">
                  <span>Jami topildi: {searchResult.totalHits} ta</span>
                  <span>Aniq (EXACT): {searchResult.exactCount} · O‘xshash: {searchResult.approximateCount}</span>
                </div>
                {searchResult.hits.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-6">Hech qanday mos yozuv topilmadi.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {searchResult.hits.map((hit) => (
                      <div key={`${hit.domain}-${hit.recordId}`} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                hit.matchType === 'EXACT'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                              }`}
                            >
                              {hit.matchType} · {hit.domain}
                            </span>
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">{hit.title}</span>
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5 truncate">{hit.subtitle}</div>
                        </div>
                        {onNavigateModule && (
                          <button
                            type="button"
                            onClick={() => onNavigateModule(hit.targetTab, hit.isSuperEngineTab)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <span>Ochish</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* 2. SMART RECONCILIATION */}
        {subTab === 'reconcile' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Aqlli Muvofiqlik Tekshiruvi (10 ta Cross-Module Audit)
                </h3>
                <p className="text-xs text-zinc-500">
                  Bazani avtomatik o‘zgartirmaydi — barcha tuzatishlar faqat tasdiqlash navbati orqali bajariladi
                </p>
              </div>
              <button
                type="button"
                onClick={loadReconciliation}
                disabled={loadingReconcile}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingReconcile ? 'animate-spin' : ''}`} />
                <span>Qayta tekshirish</span>
              </button>
            </div>

            {reconciliation && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  {reconciliation.areaSummaries.map((area) => (
                    <div
                      key={area.area}
                      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 text-xs"
                    >
                      <div className="font-bold text-zinc-900 dark:text-zinc-100 truncate">{area.label}</div>
                      <div
                        className={`text-[11px] font-mono font-bold mt-1 ${
                          area.consistent ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {area.consistent ? 'MUVOFIQ' : `TAFOVUT (${area.discrepanciesCount})`}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-1 truncate">{area.expectedSummary}</div>
                      <div className="text-[11px] text-zinc-400 truncate">{area.actualSummary}</div>
                    </div>
                  ))}
                </div>

                {reconciliation.discrepancies.length > 0 ? (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Aniqlangan tafovutlar ({reconciliation.discrepancyCount})
                    </h4>
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {reconciliation.discrepancies.map((d) => (
                        <div key={d.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[10px] font-bold text-red-600">[{d.severity}]</span>
                              <span className="font-bold text-zinc-900 dark:text-zinc-100">{d.areaLabel}</span>
                            </div>
                            <div className="font-mono tabular-nums text-[11px] text-zinc-700 dark:text-zinc-300">
                              Kutilgan: {String(d.expectedValue)} · Amalda: {String(d.actualValue)} · Farq: {String(d.difference)}
                            </div>
                            <div className="text-[11px] text-zinc-500">Sabab: {d.possibleRootCause}</div>
                            <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                              Tavsiya: {d.recommendedCorrection}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {d.canPrepareAction && d.proposedActionType && d.proposedPayload && (
                              <button
                                type="button"
                                onClick={() => handlePrepareReconcileFix(d.proposedActionType!, d.proposedPayload!)}
                                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                <span>Tuzatishni tasdiqqa yuborish</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 text-center text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Barcha 10 ta biznes moduli o‘zaro to‘liq muvofiq!</span>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* 3. MODULE 24: AI SMART PRICE MANAGER */}
        {subTab === 'prices' && (
          <>
            <form
              onSubmit={handlePreviewPrices}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Module 24 — AI Smart Price Manager
                </h3>
                <p className="text-xs text-zinc-500">
                  Individual, brend, kategoriya (ichki kategoriyalar va istisnolari bilan), CSV yoki tannarx/marja asosida preview va tasdiqlash
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'NATURAL', label: 'Tabiiy til' },
                    { id: 'INDIVIDUAL', label: 'Bitta mahsulot' },
                    { id: 'BRAND', label: 'Brend' },
                    { id: 'CATEGORY', label: 'Kategoriya' },
                    { id: 'BULK_CSV', label: 'Bulk CSV' },
                    { id: 'COST_BASED', label: 'Tannarx & Marja' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPriceScope(m.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      priceScope === m.id
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {priceScope === 'NATURAL' ? (
                <input
                  type="text"
                  value={naturalPriceCommand}
                  onChange={(e) => setNaturalPriceCommand(e.target.value)}
                  placeholder="Masalan: «Ichimliklar kategoriyasini 8% oshir va 500 so‘mgacha yaxlitla»"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none focus:border-purple-500"
                />
              ) : (
                <div className="space-y-3">
                  {priceScope === 'BULK_CSV' ? (
                    <textarea
                      value={csvText}
                      onChange={(e) => setCsvText(e.target.value)}
                      rows={4}
                      placeholder="barcode,newPrice (yoki name,percentChange) — har qatorga bitta mahsulot..."
                      className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono text-xs focus:outline-none"
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={priceTargetQuery}
                        onChange={(e) => setPriceTargetQuery(e.target.value)}
                        placeholder={
                          priceScope === 'BRAND'
                            ? 'Brend nomi (masalan: Nestle)...'
                            : priceScope === 'CATEGORY'
                            ? 'Kategoriya nomi...'
                            : 'Mahsulot nomi, ID yoki shtrix-kod...'
                        }
                        className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                      />
                      <input
                        type="text"
                        value={excludeNamesRaw}
                        onChange={(e) => setExcludeNamesRaw(e.target.value)}
                        placeholder="Istisnolar (vergul bilan ajratib yozing)..."
                        className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                      />
                    </div>
                  )}

                  {priceScope === 'CATEGORY' && (
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeSubcategories}
                        onChange={(e) => setIncludeSubcategories(e.target.checked)}
                      />
                      <span>Ichki (sub) kategoriyalarni ham kiritish</span>
                    </label>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <select
                      value={adjMode}
                      onChange={(e) => setAdjMode(e.target.value as any)}
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                    >
                      <option value="PERCENT_CHANGE">Foiz o‘zgarish (%)</option>
                      <option value="FIXED_DELTA">Aniq summa qo‘shish/ayirish</option>
                      <option value="FIXED_PRICE">Yangi aniq narx (so‘m)</option>
                      <option value="TARGET_MARGIN">Maqsadli marja (%)</option>
                      <option value="TARGET_MARKUP">Maqsadli ustama (%)</option>
                    </select>
                    <input
                      type="number"
                      value={adjValue}
                      onChange={(e) => setAdjValue(e.target.value)}
                      placeholder="Qiymat..."
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono tabular-nums"
                    />
                    <select
                      value={roundingStep}
                      onChange={(e) => setRoundingStep(e.target.value as PriceRoundingMode)}
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                    >
                      <option value="NONE">Yaxlitlashsiz</option>
                      <option value="100">100 so‘mgacha</option>
                      <option value="500">500 so‘mgacha</option>
                      <option value="1000">1 000 so‘mgacha</option>
                    </select>
                    <select
                      value={roundingDir}
                      onChange={(e) => setRoundingDir(e.target.value as PriceRoundingDirection)}
                      className="px-2.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                    >
                      <option value="nearest">Eng yaqin</option>
                      <option value="up">Yuqoriga</option>
                      <option value="down">Pastga</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowLossOverride}
                    onChange={(e) => setAllowLossOverride(e.target.checked)}
                  />
                  <span>Zararli / tannarxdan past narxga ruxsat (override)</span>
                </label>

                <button
                  type="submit"
                  disabled={loadingPricePreview}
                  className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {loadingPricePreview ? 'Hisoblanmoqda...' : 'Narx Preview yaratish'}
                </button>
              </div>
            </form>

            {pricePreview && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{pricePreview.scopeLabel}</div>
                    <div className="text-xs text-zinc-500 font-mono tabular-nums">
                      {pricePreview.adjustmentDescription} · Mos: {pricePreview.summary.totalMatched} · O‘zgaradi:{' '}
                      {pricePreview.summary.affectedCount} · Xavf/Qoidabuzarlik: {pricePreview.summary.ruleViolationCount}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={submittingPrices || pricePreview.summary.affectedCount === 0}
                    onClick={() => handleSubmitPriceApproval(pricePreview, 'BULK_PRICE_UPDATE')}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Tasdiqlash navbatiga yuborish</span>
                  </button>
                </div>

                {(pricePreview.summary.missingIdentifiers.length > 0 ||
                  pricePreview.summary.duplicateIdentifiers.length > 0) && (
                  <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-xs text-amber-800 dark:text-amber-200 font-mono">
                    {pricePreview.summary.missingIdentifiers.length > 0 && (
                      <div>Topilmaganlar: {pricePreview.summary.missingIdentifiers.join(', ')}</div>
                    )}
                    {pricePreview.summary.duplicateIdentifiers.length > 0 && (
                      <div>Dublikatlar: {pricePreview.summary.duplicateIdentifiers.join(', ')}</div>
                    )}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
                        <th className="text-left px-2.5 py-1.5 font-semibold">Mahsulot</th>
                        <th className="text-right px-2.5 py-1.5 font-semibold">Eski narx</th>
                        <th className="text-right px-2.5 py-1.5 font-semibold">Yangi narx</th>
                        <th className="text-right px-2.5 py-1.5 font-semibold">Farq</th>
                        <th className="text-right px-2.5 py-1.5 font-semibold">Marja</th>
                        <th className="text-left px-2.5 py-1.5 font-semibold">Tekshiruv</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {pricePreview.items.map((it) => (
                        <tr key={it.productId}>
                          <td className="px-2.5 py-1.5">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{it.productName}</div>
                            <div className="text-[10px] font-mono text-zinc-400">
                              v{it.priceVersion} {it.hasActivePromotion ? `· AKSIYA: ${it.promotionNote}` : ''}
                            </div>
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                            {it.oldSellingPrice.toLocaleString()}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums font-bold">
                            {it.newSellingPrice.toLocaleString()}
                          </td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-mono tabular-nums ${
                              it.priceDiffAmount > 0 ? 'text-emerald-600' : it.priceDiffAmount < 0 ? 'text-red-600' : 'text-zinc-400'
                            }`}
                          >
                            {it.priceDiffPercent > 0 ? '+' : ''}
                            {it.priceDiffPercent}%
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                            {it.newGrossMarginPercent !== null ? `${it.newGrossMarginPercent}%` : '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-[11px]">
                            {it.ruleViolations.length > 0 ? (
                              <span className="text-red-600 dark:text-red-400">{it.ruleViolations.join('; ')}</span>
                            ) : (
                              <span className="text-emerald-600">OK</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {/* 4. PRICE HISTORY & SAFE ROLLBACK */}
        {subTab === 'price_history' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    Qidiriladigan Narx Tarixi va Xavfsiz Tiklash (Rollback)
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Tiklash har doim tasdiqlash navbatidan o‘tadi va yangi audit yozuvi yaratadi
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {selectedHistoryIds.size > 0 && (
                    <button
                      type="button"
                      onClick={handlePreviewRestore}
                      className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Tanlanganlarni tiklash ({selectedHistoryIds.size})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={loadPriceHistory}
                    className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                    <span>Qidirish</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Mahsulot yoki sabab..."
                  className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                />
                <input
                  type="text"
                  value={historyBrand}
                  onChange={(e) => setHistoryBrand(e.target.value)}
                  placeholder="Brend..."
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                />
                <input
                  type="text"
                  value={historySource}
                  onChange={(e) => setHistorySource(e.target.value)}
                  placeholder="Manba (SAHAR_AI...)"
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                />
                <select
                  value={historyDirection}
                  onChange={(e) => setHistoryDirection(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950"
                >
                  <option value="">Barcha yo‘nalish</option>
                  <option value="up">Oshirilgan (+)</option>
                  <option value="down">Kamaytirilgan (-)</option>
                </select>
                <input
                  type="date"
                  value={historyDateFrom}
                  onChange={(e) => setHistoryDateFrom(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                />
                <input
                  type="date"
                  value={historyDateTo}
                  onChange={(e) => setHistoryDateTo(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono"
                />
              </div>
            </div>

            {restorePreview && (
              <div className="rounded-xl border border-purple-300 dark:border-purple-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-purple-700 dark:text-purple-400">
                    Tiklash Preview ({restorePreview.items.length} ta mahsulot)
                  </div>
                  <button
                    type="button"
                    disabled={submittingPrices}
                    onClick={() => handleSubmitPriceApproval(restorePreview, 'RESTORE_PRICES')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Tiklashni tasdiqqa yuborish</span>
                  </button>
                </div>
                <div className="text-xs space-y-1 font-mono tabular-nums">
                  {restorePreview.items.map((it) => (
                    <div key={it.productId}>
                      {it.productName}: {it.oldSellingPrice.toLocaleString()} → {it.newSellingPrice.toLocaleString()} so‘m
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-x-auto">
              {priceHistory.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-400">Narx o‘zgarishlari tarixi topilmadi.</div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-500">
                      <th className="w-8 px-2.5 py-2" />
                      <th className="text-left px-2.5 py-2 font-semibold">Mahsulot</th>
                      <th className="text-right px-2.5 py-2 font-semibold">Eski → Yangi</th>
                      <th className="text-left px-2.5 py-2 font-semibold">Kim / Manba</th>
                      <th className="text-right px-2.5 py-2 font-semibold">Sana</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {priceHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="px-2.5 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={selectedHistoryIds.has(h.id)}
                            onChange={(e) => {
                              const next = new Set(selectedHistoryIds);
                              if (e.target.checked) next.add(h.id);
                              else next.delete(h.id);
                              setSelectedHistoryIds(next);
                            }}
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100">{h.productName}</div>
                          {h.reason && <div className="text-[11px] text-zinc-500">{h.reason}</div>}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {h.oldPrice.toLocaleString()} → <span className="font-bold">{h.newPrice.toLocaleString()}</span>
                        </td>
                        <td className="px-2.5 py-2 text-[11px] font-mono text-zinc-500">
                          {h.changedBy} · {h.source}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {new Date(h.createdAt).toLocaleString('uz-UZ', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {/* 5. BUSINESS ADVISOR & PREDICTIVE ANALYTICS */}
        {subTab === 'advisor' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    AI Biznes Maslahatchi (5 Qismli Strukturaviy Tahlil)
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Kuzatuv · Tasdiqlovchi raqamlar · Biznes ta’siri · Aniq harakat · Kutilayotgan natija
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadAdvisorAndForecast}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingAdvisor ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              </div>

              {advisor?.insights.map((ins) => (
                <div key={ins.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">
                      <span className="font-mono text-[10px] text-purple-600 mr-1.5">[{ins.priority}]</span>
                      {ins.title}
                    </span>
                    {ins.isEstimate && (
                      <span className="font-mono text-[10px] text-zinc-400">[TAXMIN]</span>
                    )}
                  </div>
                  <div className="text-zinc-700 dark:text-zinc-300"><strong>1. Kuzatuv:</strong> {ins.observation}</div>
                  <div className="text-zinc-600 dark:text-zinc-400 font-mono text-[11px]"><strong>2. Asos:</strong> {ins.supportingData}</div>
                  <div className="text-zinc-700 dark:text-zinc-300"><strong>3. Ta’sir:</strong> {ins.businessImpact}</div>
                  <div className="text-purple-700 dark:text-purple-400 font-medium"><strong>4. Tavsiya:</strong> {ins.recommendedAction}</div>
                  <div className="text-emerald-700 dark:text-emerald-400"><strong>5. Kutilayotgan natija:</strong> {ins.expectedResult}</div>
                </div>
              ))}
            </div>

            {/* Predictive Forecast */}
            {forecast && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-purple-600" />
                    <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                      [PROGNOZ] Savdo va Talab Bashorati ({forecast.horizonDays} kun)
                    </h4>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {([7, 14, 30] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setForecastHorizon(h)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold cursor-pointer ${
                          forecastHorizon === h
                            ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                            : 'border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {h} kun
                      </button>
                    ))}
                  </div>
                </div>

                {forecast.completeness === 'INSUFFICIENT_DATA' ? (
                  <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">Ma’lumotlar yetarli emas (INSUFFICIENT_DATA)</div>
                      <div className="mt-0.5">{forecast.disclaimer}</div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                        <div className="text-[11px] text-zinc-500">Ishonchlilik / Tarix</div>
                        <div className="font-bold font-mono tabular-nums mt-0.5">
                          {forecast.confidencePercent}% ({forecast.historyDaysUsed} kun)
                        </div>
                      </div>
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                        <div className="text-[11px] text-zinc-500">Prognoz jami tushum</div>
                        <div className="font-bold font-mono tabular-nums text-purple-700 dark:text-purple-400 mt-0.5">
                          {forecast.metrics.projectedRevenueTotal.toLocaleString()} so‘m
                        </div>
                      </div>
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                        <div className="text-[11px] text-zinc-500">Kutilayotgan naqd/tushum</div>
                        <div className="font-bold font-mono tabular-nums mt-0.5">
                          {forecast.metrics.projectedCashInflow.toLocaleString()} so‘m
                        </div>
                      </div>
                      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5">
                        <div className="text-[11px] text-zinc-500">Xarid ehtiyoji</div>
                        <div className="font-bold font-mono tabular-nums mt-0.5">
                          {forecast.metrics.projectedPurchaseNeedUzs.toLocaleString()} so‘m
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-zinc-500">{forecast.disclaimer}</p>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* 6. EXTENDED SMART DOCUMENTS (7 CATEGORIES) */}
        {subTab === 'documents' && (
          <>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  Kengaytirilgan AI Hujjat Yordamchisi (7 Toifa)
                </h3>
                <p className="text-xs text-zinc-500">
                  Nakladnoy, kvitansiya, xarajat hujjati, shartnoma, inventarizatsiya va qaytarish aktlarini avtomatik o‘qish
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={docCategoryHint}
                  onChange={(e) => setDocCategoryHint(e.target.value as SmartDocumentCategory)}
                  className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                >
                  {DOC_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <input
                  ref={docInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf,.pdf,.jpg,.jpeg,.png,.webp"
                  onChange={handleDocumentsUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingDocs}
                  onClick={() => docInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingDocs ? 'O‘qilmoqda...' : 'Hujjat yuklash'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {smartDocs.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-xs text-zinc-400">
                  Hali boshqa toifadagi hujjatlar yuklanmagan.
                </div>
              ) : (
                smartDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold text-purple-600">{doc.category}</span>
                        <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">{doc.fileName}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                        {doc.counterpartyName || '—'} ·{' '}
                        {doc.totalAmount ? `${doc.totalAmount.toLocaleString()} ${doc.currency}` : 'Summa aniqlanmadi'} ·{' '}
                        Ishonch: {Math.round((doc.ocrConfidence || 0) * 100)}%
                      </div>
                      {doc.discrepancies.length > 0 && (
                        <div className="text-[11px] text-amber-600">{doc.discrepancies.join('; ')}</div>
                      )}
                    </div>

                    {doc.recommendedActionType && doc.recommendedActionPayload && (
                      <button
                        type="button"
                        onClick={() => handlePrepareReconcileFix(doc.recommendedActionType!, doc.recommendedActionPayload!)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        <span>Tasdiqqa yuborish ({doc.recommendedActionType})</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
