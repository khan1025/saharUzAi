import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Brain,
  BookOpen,
  History,
  Database,
  CheckSquare,
  GitBranch,
  Activity,
  BarChart3,
  RefreshCw,
  Plus,
  Search,
  Check,
  X,
  RotateCcw,
  Archive,
  Trash2,
  Pencil,
  Play,
  AlertTriangle,
  Sparkles,
  Globe,
  HelpCircle,
  UserCheck,
  MessageSquare,
  ShieldAlert,
  ExternalLink,
  SlidersHorizontal,
} from 'lucide-react';
import {
  saharAiClient,
  SaharConversation,
  AiKnowledgeCategory,
  AiKnowledgeItem,
  AiKnowledgeVersion,
  AiMemoryRecord,
  AiMemoryRelation,
  AiKnowledgeSourceRecord,
  AiKnowledgeApprovalRequest,
  AiFeedbackRecord,
  AiLearningEvent,
  AiUnansweredQueryRecord,
  AiEvaluationCase,
  AiEvaluationResult,
  AiSelfImprovementScanResult,
  AiKnowledgeDashboardStats,
  AiHistoricalRecallMatch,
  AiPersonalMemoryCategory,
  AiPersonalMemoryRecord,
  AiResearchRecord,
  AiKnowledgeGapRecord,
  AiGeneratedQuestionRecord,
  AiQuestionResponseRecord,
  AiProactiveConfig,
} from '../../services/saharAiClient';
import { useApp } from '../../context/AppContext';

type KnowledgeSubTab =
  | 'dashboard'
  | 'conversations'
  | 'personal'
  | 'business'
  | 'procedural'
  | 'research'
  | 'history'
  | 'gaps'
  | 'questions'
  | 'approvals'
  | 'corrections'
  | 'versions'
  | 'performance'
  | 'analytics';

const KNOWLEDGE_CATEGORIES: AiKnowledgeCategory[] = [
  'BUSINESS_KNOWLEDGE',
  'PRODUCT_KNOWLEDGE',
  'PRICING_KNOWLEDGE',
  'SUPPLIER_KNOWLEDGE',
  'CUSTOMER_KNOWLEDGE',
  'OPERATIONAL_RULE',
  'PROCEDURAL_RULE',
  'ADMIN_INSTRUCTION',
  'HISTORICAL_DECISION',
  'USER_PREFERENCE',
  'CORRECTION_FEEDBACK',
  'ANALYTICAL_INSIGHT',
  'RESEARCH_FINDING',
  'PERSONAL_MEMORY',
  'GENERAL_KNOWLEDGE',
  'HISTORY',
  'LEGAL',
  'TECHNOLOGY',
  'SCIENCE',
  'ECONOMICS',
  'NEWS',
  'GEOGRAPHY',
  'EDUCATION',
];

const CATEGORY_LABELS: Record<AiKnowledgeCategory, string> = {
  BUSINESS_KNOWLEDGE: 'Biznes bilimi',
  PRODUCT_KNOWLEDGE: 'Mahsulot',
  PRICING_KNOWLEDGE: 'Narx & Tannarx',
  SUPPLIER_KNOWLEDGE: 'Yetkazib beruvchi',
  CUSTOMER_KNOWLEDGE: 'Mijoz',
  OPERATIONAL_RULE: 'Operatsion qoida',
  PROCEDURAL_RULE: 'Jarayon qoidasi',
  ADMIN_INSTRUCTION: 'Admin ko‘rsatma',
  HISTORICAL_DECISION: 'Qarorlar tarixi',
  USER_PREFERENCE: 'Afzallik',
  CORRECTION_FEEDBACK: 'Tuzatish',
  ANALYTICAL_INSIGHT: 'Analitik xulosa',
  RESEARCH_FINDING: 'Tadqiqot xulosasi',
  PERSONAL_MEMORY: 'Shaxsiy xotira',
  GENERAL_KNOWLEDGE: 'Umumiy bilim',
  HISTORY: 'Tarix',
  LEGAL: 'Qonunchilik (Huquq)',
  TECHNOLOGY: 'Texnologiya & AI',
  SCIENCE: 'Ilm-fan',
  ECONOMICS: 'Iqtisodiyot',
  NEWS: 'Yangiliklar',
  GEOGRAPHY: 'Geografiya',
  EDUCATION: 'Ta’lim',
};

const PERSONAL_CATEGORIES: AiPersonalMemoryCategory[] = [
  'PERSONAL_GOAL',
  'PROFESSIONAL_GOAL',
  'BUSINESS_AMBITION',
  'WORKING_PREFERENCE',
  'COMMUNICATION_PREFERENCE',
  'DECISION_PREFERENCE',
  'LONG_TERM_PROJECT',
  'LEARNING_INTEREST',
  'IMPORTANT_PLAN',
  'REPORTING_FORMAT',
];

const PERSONAL_CATEGORY_LABELS: Record<AiPersonalMemoryCategory, string> = {
  PERSONAL_GOAL: 'Shaxsiy maqsad',
  PROFESSIONAL_GOAL: 'Professional maqsad',
  BUSINESS_AMBITION: 'Biznes kengaytirish rejasi',
  WORKING_PREFERENCE: 'Ishlash uslubi',
  COMMUNICATION_PREFERENCE: 'Muloqot uslubi',
  DECISION_PREFERENCE: 'Qaror qabul qilish',
  LONG_TERM_PROJECT: 'Uzoq muddatli loyiha',
  LEARNING_INTEREST: 'Qiziqish sohasi',
  IMPORTANT_PLAN: 'Muhim reja',
  REPORTING_FORMAT: 'Hisobot formati',
};

const PROCEDURAL_CATEGORIES = new Set<AiKnowledgeCategory>([
  'OPERATIONAL_RULE',
  'PROCEDURAL_RULE',
  'ADMIN_INSTRUCTION',
  'USER_PREFERENCE',
  'CORRECTION_FEEDBACK',
]);

interface AiKnowledgeCenterPanelProps {
  onKnowledgeChanged?: () => void;
}

export const AiKnowledgeCenterPanel: React.FC<AiKnowledgeCenterPanelProps> = ({
  onKnowledgeChanged,
}) => {
  const { showToast } = useApp();
  const [subTab, setSubTab] = useState<KnowledgeSubTab>('dashboard');
  const [loading, setLoading] = useState(true);

  // Core + V2 datasets
  const [dashboard, setDashboard] = useState<AiKnowledgeDashboardStats | null>(null);
  const [items, setItems] = useState<AiKnowledgeItem[]>([]);
  const [approvals, setApprovals] = useState<AiKnowledgeApprovalRequest[]>([]);
  const [memories, setMemories] = useState<AiMemoryRecord[]>([]);
  const [relations, setRelations] = useState<AiMemoryRelation[]>([]);
  const [learningEvents, setLearningEvents] = useState<AiLearningEvent[]>([]);
  const [feedbackList, setFeedbackList] = useState<AiFeedbackRecord[]>([]);
  const [unansweredQueries, setUnansweredQueries] = useState<AiUnansweredQueryRecord[]>([]);
  const [evalResults, setEvalResults] = useState<AiEvaluationResult[]>([]);
  const [evalCases, setEvalCases] = useState<AiEvaluationCase[]>([]);
  const [scanResult, setScanResult] = useState<AiSelfImprovementScanResult | null>(null);

  // V2 datasets
  const [archiveConversations, setArchiveConversations] = useState<
    Array<{
      id: string;
      title: string;
      userId?: string;
      userName?: string;
      messageCount: number;
      createdAt: number;
      updatedAt: number;
      lastSnippet: string;
    }>
  >([]);
  const [archiveMatches, setArchiveMatches] = useState<AiHistoricalRecallMatch[]>([]);
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveTopic, setArchiveTopic] = useState('');
  const [archiveDateFrom, setArchiveDateFrom] = useState('');
  const [archiveDateTo, setArchiveDateTo] = useState('');
  const [searchingArchive, setSearchingArchive] = useState(false);
  const [reconstructedConv, setReconstructedConv] = useState<{
    conversation: SaharConversation;
    summary?: string;
  } | null>(null);

  const [personalMemories, setPersonalMemories] = useState<AiPersonalMemoryRecord[]>([]);
  const [pmEditingId, setPmEditingId] = useState<string | null>(null);
  const [pmTitle, setPmTitle] = useState('');
  const [pmContent, setPmContent] = useState('');
  const [pmCategory, setPmCategory] = useState<AiPersonalMemoryCategory>('BUSINESS_AMBITION');
  const [pmFactType, setPmFactType] = useState<'FACT' | 'ASSUMPTION'>('FACT');
  const [savingPm, setSavingPm] = useState(false);

  const [researchRecords, setResearchRecords] = useState<AiResearchRecord[]>([]);
  const [researchQuery, setResearchQuery] = useState('');
  const [researchTopic, setResearchTopic] = useState('');
  const [runningResearch, setRunningResearch] = useState(false);
  const [refreshingResearchId, setRefreshingResearchId] = useState<string | null>(null);

  const [knowledgeGaps, setKnowledgeGaps] = useState<AiKnowledgeGapRecord[]>([]);
  const [scanningGaps, setScanningGaps] = useState(false);

  const [proactiveQuestions, setProactiveQuestions] = useState<AiGeneratedQuestionRecord[]>([]);
  const [questionResponses, setQuestionResponses] = useState<AiQuestionResponseRecord[]>([]);
  const [proactiveConfig, setProactiveConfig] = useState<AiProactiveConfig | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [busyQuestionId, setBusyQuestionId] = useState<string | null>(null);
  const [savingProactiveCfg, setSavingProactiveCfg] = useState(false);

  // Filters & Item CRUD Forms
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [showItemForm, setShowItemForm] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemKey, setItemKey] = useState('');
  const [itemTitle, setItemTitle] = useState('');
  const [itemContent, setItemContent] = useState('');
  const [itemCategory, setItemCategory] = useState<AiKnowledgeCategory>('BUSINESS_KNOWLEDGE');
  const [itemTags, setItemTags] = useState('');
  const [itemVisibility, setItemVisibility] = useState<'STAFF_SAFE' | 'ADMIN_ONLY'>('STAFF_SAFE');
  const [savingItem, setSavingItem] = useState(false);

  // Version History inspector
  const [selectedVersionItemId, setSelectedVersionItemId] = useState<string>('');
  const [versionHistory, setVersionHistory] = useState<AiKnowledgeVersion[]>([]);
  const [versionSources, setVersionSources] = useState<AiKnowledgeSourceRecord[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Business Memory form
  const [memSubject, setMemSubject] = useState('');
  const [memFactText, setMemFactText] = useState('');
  const [memType, setMemType] = useState<AiMemoryRecord['memoryType']>('LONG_TERM');
  const [memCategory, setMemCategory] = useState<AiKnowledgeCategory>('BUSINESS_KNOWLEDGE');
  const [savingMem, setSavingMem] = useState(false);

  // Runners
  const [runningScan, setRunningScan] = useState(false);
  const [runningEval, setRunningEval] = useState(false);
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        dash,
        kItems,
        appr,
        memRes,
        histRes,
        evalRes,
        archiveRes,
        pmList,
        resList,
        gapsList,
        qRes,
        pCfg,
      ] = await Promise.all([
        saharAiClient.getKnowledgeDashboard(),
        saharAiClient.listKnowledgeItems({ includeArchived: true }),
        saharAiClient.listKnowledgeApprovals(),
        saharAiClient.listMemories(),
        saharAiClient.getLearningHistory(),
        saharAiClient.getEvaluationData(),
        saharAiClient.searchArchiveConversations({ limit: 30 }),
        saharAiClient.listPersonalMemories(false),
        saharAiClient.listResearchRecords(40),
        saharAiClient.listKnowledgeGaps(),
        saharAiClient.listProactiveQuestions(),
        saharAiClient.getProactiveConfig(),
      ]);
      setDashboard(dash);
      setItems(kItems);
      setApprovals(appr);
      setMemories(memRes.memories);
      setRelations(memRes.relations);
      setLearningEvents(histRes.events);
      setFeedbackList(histRes.feedback);
      setUnansweredQueries(histRes.unansweredQueries);
      setEvalResults(evalRes.results);
      setEvalCases(evalRes.cases);
      setArchiveConversations(archiveRes.conversations);
      setPersonalMemories(pmList);
      setResearchRecords(resList);
      setKnowledgeGaps(gapsList);
      setProactiveQuestions(qRes.questions);
      setQuestionResponses(qRes.responses);
      setProactiveConfig(pCfg);
      if (!selectedVersionItemId && kItems.length > 0) {
        setSelectedVersionItemId(kItems[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedVersionItemId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedVersionItemId) {
      setVersionHistory([]);
      setVersionSources([]);
      return;
    }
    let cancelled = false;
    setLoadingVersions(true);
    saharAiClient
      .getKnowledgeItemVersions(selectedVersionItemId)
      .then((res) => {
        if (cancelled) return;
        setVersionHistory(res.versions);
        setVersionSources(res.sources);
      })
      .finally(() => {
        if (!cancelled) setLoadingVersions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedVersionItemId]);

  const filterItemsList = useCallback(
    (mode: 'business' | 'procedural') => {
      const q = searchQuery.trim().toLowerCase();
      return items.filter((item) => {
        const isProcedural =
          item.memoryLayer === 'PROCEDURAL_MEMORY' || PROCEDURAL_CATEGORIES.has(item.category);
        if (mode === 'procedural' && !isProcedural) return false;
        if (mode === 'business' && isProcedural) return false;
        if (!includeArchived && item.archived) return false;
        if (categoryFilter && item.category !== categoryFilter) return false;
        if (statusFilter && item.verificationStatus !== statusFilter) return false;
        if (q) {
          const hay = `${item.title} ${item.content} ${item.knowledgeKey} ${item.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },
    [items, includeArchived, categoryFilter, statusFilter, searchQuery]
  );

  const filteredBusinessItems = useMemo(() => filterItemsList('business'), [filterItemsList]);
  const filteredProceduralItems = useMemo(() => filterItemsList('procedural'), [filterItemsList]);

  const pendingApprovals = useMemo(
    () => approvals.filter((a) => a.status === 'PENDING'),
    [approvals]
  );
  const openGaps = useMemo(
    () => knowledgeGaps.filter((g) => g.status === 'OPEN' || g.status === 'ASKED'),
    [knowledgeGaps]
  );
  const openQuestions = useMemo(
    () => proactiveQuestions.filter((q) => q.status === 'PENDING' || q.status === 'ASKED' || q.status === 'POSTPONED'),
    [proactiveQuestions]
  );
  const correctionFeedbacks = useMemo(
    () => feedbackList.filter((f) => f.rating === 'down' || f.rating === 'correction' || Boolean(f.correctionComment)),
    [feedbackList]
  );

  const openCreateForm = (
    prefillTitle = '',
    prefillContent = '',
    prefillCategory: AiKnowledgeCategory = 'BUSINESS_KNOWLEDGE',
    targetTab: KnowledgeSubTab = PROCEDURAL_CATEGORIES.has(prefillCategory) ? 'procedural' : 'business'
  ) => {
    setEditingItemId(null);
    setItemKey('');
    setItemTitle(prefillTitle);
    setItemContent(prefillContent);
    setItemCategory(prefillCategory);
    setItemTags('');
    setItemVisibility('STAFF_SAFE');
    setShowItemForm(true);
    setSubTab(targetTab);
  };

  const openEditForm = (item: AiKnowledgeItem) => {
    setEditingItemId(item.id);
    setItemKey(item.knowledgeKey);
    setItemTitle(item.title);
    setItemContent(item.content);
    setItemCategory(item.category);
    setItemTags(item.tags.join(', '));
    setItemVisibility(item.visibilityScope);
    setShowItemForm(true);
    setSubTab(PROCEDURAL_CATEGORIES.has(item.category) ? 'procedural' : 'business');
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemTitle.trim() || !itemContent.trim()) return;
    setSavingItem(true);
    try {
      const tags = itemTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await saharAiClient.saveKnowledgeItem({
        id: editingItemId || undefined,
        knowledgeKey: itemKey.trim() || undefined,
        title: itemTitle.trim(),
        content: itemContent.trim(),
        category: itemCategory,
        tags,
        visibilityScope: itemVisibility,
        verificationStatus: 'VERIFIED',
      });
      if (!res.success) {
        showToast(res.error || 'Saqlashda xatolik', 'warning');
        return;
      }
      showToast(editingItemId ? 'Bilim yozuvi yangilandi' : 'Yangi bilim qo‘shildi', 'success');
      setShowItemForm(false);
      setEditingItemId(null);
      await loadAll();
      onKnowledgeChanged?.();
    } finally {
      setSavingItem(false);
    }
  };

  const handleArchiveToggle = async (item: AiKnowledgeItem) => {
    const res = await saharAiClient.archiveKnowledgeItem(item.id, !item.archived);
    if (res.success) {
      showToast(item.archived ? 'Arxivdan tiklandi' : 'Arxivlandi', 'info');
      await loadAll();
      onKnowledgeChanged?.();
    } else {
      showToast(res.error || 'Amal bajarilmadi', 'warning');
    }
  };

  const handleRestoreVersion = async (itemId: string, versionId: string) => {
    const res = await saharAiClient.restoreKnowledgeVersion(itemId, versionId);
    if (res.success) {
      showToast(`Bilim v${res.item?.version} sifatida tiklandi`, 'success');
      const vRes = await saharAiClient.getKnowledgeItemVersions(itemId);
      setVersionHistory(vRes.versions);
      setVersionSources(vRes.sources);
      await loadAll();
      onKnowledgeChanged?.();
    } else {
      showToast(res.error || 'Tiklashda xatolik', 'warning');
    }
  };

  const handleApproveProposal = async (id: string) => {
    setProcessingApprovalId(id);
    try {
      const res = await saharAiClient.approveKnowledgeProposal(id);
      if (res.success) {
        showToast('Taklif tasdiqlandi va Bilimlar bazasiga faollashtirildi', 'success');
        await loadAll();
        onKnowledgeChanged?.();
      } else {
        showToast(res.error || 'Tasdiqlashda xatolik', 'warning');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const handleRejectProposal = async (id: string) => {
    setProcessingApprovalId(id);
    try {
      const res = await saharAiClient.rejectKnowledgeProposal(id, 'Admin tomonidan rad etildi');
      if (res.success) {
        showToast('Taklif rad etildi', 'info');
        await loadAll();
        onKnowledgeChanged?.();
      } else {
        showToast(res.error || 'Rad etishda xatolik', 'warning');
      }
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memSubject.trim() || !memFactText.trim()) return;
    setSavingMem(true);
    try {
      const res = await saharAiClient.saveMemory({
        subject: memSubject.trim(),
        factText: memFactText.trim(),
        memoryType: memType,
        category: memCategory,
        isPermanent: true,
      });
      if (res.success) {
        showToast('Doimiy xotira yozuvi saqlandi', 'success');
        setMemSubject('');
        setMemFactText('');
        await loadAll();
      } else {
        showToast(res.error || 'Xotira saqlanmadi', 'warning');
      }
    } finally {
      setSavingMem(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    const ok = await saharAiClient.deleteMemory(id);
    if (ok) {
      showToast('Xotira o‘chirildi', 'info');
      await loadAll();
    }
  };

  const handleResolveUnanswered = async (id: string) => {
    const ok = await saharAiClient.resolveUnansweredQuery(id);
    if (ok) {
      showToast('So‘rov hal qilingan deb belgilandi', 'info');
      await loadAll();
    }
  };

  const handleRunScan = async () => {
    setRunningScan(true);
    try {
      const res = await saharAiClient.runSelfImprovementScan();
      if (res.success && res.scan) {
        setScanResult(res.scan);
        showToast(res.scan.summary, 'info');
        await loadAll();
      } else {
        showToast(res.error || 'Skanerlashda xatolik', 'warning');
      }
    } finally {
      setRunningScan(false);
    }
  };

  const handleRunEvaluation = async () => {
    setRunningEval(true);
    try {
      const res = await saharAiClient.runEvaluationSuite();
      if (res.success && res.evaluation) {
        showToast(
          `Baholash yakunlandi: ${res.evaluation.passedCases}/${res.evaluation.totalCases} (${res.evaluation.accuracyPercent}%)`,
          'success'
        );
        await loadAll();
      } else {
        showToast(res.error || 'Baholashda xatolik', 'warning');
      }
    } finally {
      setRunningEval(false);
    }
  };

  // V2 Handlers
  const handleSearchArchive = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchingArchive(true);
    try {
      const res = await saharAiClient.searchArchiveConversations({
        q: archiveQuery.trim() || undefined,
        topic: archiveTopic.trim() || undefined,
        dateFrom: archiveDateFrom || undefined,
        dateTo: archiveDateTo || undefined,
        limit: 30,
      });
      setArchiveMatches(res.matches);
      setArchiveConversations(res.conversations);
    } finally {
      setSearchingArchive(false);
    }
  };

  const handleReconstructConversation = async (id: string) => {
    const res = await saharAiClient.reconstructConversation(id);
    if (res.success && res.conversation) {
      setReconstructedConv({ conversation: res.conversation, summary: res.summary });
    } else {
      showToast(res.error || 'Suhbatni tiklab bo‘lmadi', 'warning');
    }
  };

  const handleSavePersonalMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pmTitle.trim() || !pmContent.trim()) return;
    setSavingPm(true);
    try {
      const res = await saharAiClient.savePersonalMemory({
        id: pmEditingId || undefined,
        category: pmCategory,
        title: pmTitle.trim(),
        content: pmContent.trim(),
        factOrAssumption: pmFactType,
        confirmedByUser: true,
      });
      if (res.success) {
        showToast(pmEditingId ? 'Shaxsiy xotira yangilandi' : 'Shaxsiy xotira saqlandi', 'success');
        setPmEditingId(null);
        setPmTitle('');
        setPmContent('');
        await loadAll();
      } else {
        showToast(res.error || 'Saqlashda xatolik', 'warning');
      }
    } finally {
      setSavingPm(false);
    }
  };

  const handleConfirmPersonalMemory = async (id: string, confirm: boolean) => {
    const res = await saharAiClient.confirmPersonalMemory(id, confirm);
    if (res.success) {
      showToast(confirm ? 'Tasdiqlandi' : 'O‘chirildi', 'info');
      await loadAll();
    } else {
      showToast(res.error || 'Amal bajarilmadi', 'warning');
    }
  };

  const handleDeletePersonalMemory = async (id: string) => {
    const ok = await saharAiClient.deletePersonalMemory(id);
    if (ok) {
      showToast('Shaxsiy xotira o‘chirildi', 'info');
      await loadAll();
    }
  };

  const handleRunWebResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim()) return;
    setRunningResearch(true);
    try {
      const res = await saharAiClient.runWebResearch({
        query: researchQuery.trim(),
        topic: researchTopic.trim() || undefined,
      });
      if (res.success && res.record) {
        showToast(
          res.reusedFromCache ? 'Mavjud ishonchli tadqiqot topildi' : 'Yangi web tadqiqot saqlandi',
          'success'
        );
        setResearchQuery('');
        setResearchTopic('');
        await loadAll();
      } else {
        showToast(res.error || 'Tadqiqotda xatolik', 'warning');
      }
    } finally {
      setRunningResearch(false);
    }
  };

  const handleRefreshResearch = async (id: string) => {
    setRefreshingResearchId(id);
    try {
      const res = await saharAiClient.refreshResearchRecord(id);
      if (res.success) {
        showToast('Tadqiqot qayta tekshirildi va yangilandi', 'success');
        await loadAll();
      } else {
        showToast(res.error || 'Yangilashda xatolik', 'warning');
      }
    } finally {
      setRefreshingResearchId(null);
    }
  };

  const handleScanGaps = async () => {
    setScanningGaps(true);
    try {
      const res = await saharAiClient.scanKnowledgeGaps();
      if (res.success) {
        showToast(
          `Skanerlash yakunlandi: ${res.gaps?.length || 0} ta bo‘shliq, ${res.newQuestionsCreated || 0} ta yangi savol`,
          'info'
        );
        await loadAll();
      } else {
        showToast(res.error || 'Bo‘shliqlarni skanerlashda xatolik', 'warning');
      }
    } finally {
      setScanningGaps(false);
    }
  };

  const handleDismissGap = async (id: string) => {
    const res = await saharAiClient.dismissKnowledgeGap(id);
    if (res.success) {
      showToast('Bo‘shliq yopildi', 'info');
      await loadAll();
    }
  };

  const handleAnswerQuestion = async (id: string) => {
    const answerText = (answerDrafts[id] || '').trim();
    if (!answerText) return;
    setBusyQuestionId(id);
    try {
      const res = await saharAiClient.answerProactiveQuestion(id, answerText);
      if (res.success) {
        showToast(
          res.nextAdaptiveQuestion
            ? 'Javob saqlandi va keyingi aniqlashtirish savoli yaratildi'
            : 'Javob Bilimlar bazasiga saqlandi',
          'success'
        );
        setAnswerDrafts((prev) => ({ ...prev, [id]: '' }));
        await loadAll();
        onKnowledgeChanged?.();
      } else {
        showToast(res.error || 'Javobni saqlashda xatolik', 'warning');
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handlePostponeQuestion = async (id: string) => {
    setBusyQuestionId(id);
    try {
      const res = await saharAiClient.postponeProactiveQuestion(id, 24);
      if (res.success) {
        showToast('Savol 24 soatga kechiktirildi', 'info');
        await loadAll();
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleSkipQuestion = async (id: string) => {
    setBusyQuestionId(id);
    try {
      const res = await saharAiClient.skipProactiveQuestion(id);
      if (res.success) {
        showToast('Savol o‘tkazib yuborildi', 'info');
        await loadAll();
      }
    } finally {
      setBusyQuestionId(null);
    }
  };

  const handleSaveProactiveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proactiveConfig) return;
    setSavingProactiveCfg(true);
    try {
      const res = await saharAiClient.updateProactiveConfig(proactiveConfig);
      if (res.success && res.config) {
        setProactiveConfig(res.config);
        showToast('Proaktiv savollar sozlamasi saqlandi', 'success');
      } else {
        showToast(res.error || 'Sozlama saqlanmadi', 'warning');
      }
    } finally {
      setSavingProactiveCfg(false);
    }
  };

  // All 14 Required Knowledge Center V2 Sections
  const subTabs: Array<{ id: KnowledgeSubTab; label: string; count?: number; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <Brain className="w-3.5 h-3.5" /> },
    { id: 'conversations', label: 'Suhbat arxivi', count: archiveConversations.length, icon: <MessageSquare className="w-3.5 h-3.5" /> },
    { id: 'personal', label: 'Shaxsiy xotira', count: personalMemories.length, icon: <UserCheck className="w-3.5 h-3.5" /> },
    { id: 'business', label: 'Biznes bilimi', count: items.filter((i) => !i.archived && i.memoryLayer !== 'PROCEDURAL_MEMORY' && !PROCEDURAL_CATEGORIES.has(i.category)).length, icon: <Database className="w-3.5 h-3.5" /> },
    { id: 'procedural', label: 'Jarayon qoidalari', count: items.filter((i) => !i.archived && (i.memoryLayer === 'PROCEDURAL_MEMORY' || PROCEDURAL_CATEGORIES.has(i.category))).length, icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'research', label: 'Tadqiqotlar', count: researchRecords.length, icon: <Globe className="w-3.5 h-3.5" /> },
    { id: 'history', label: 'O‘rganish tarixi', count: learningEvents.length, icon: <History className="w-3.5 h-3.5" /> },
    { id: 'gaps', label: 'Bo‘shliqlar', count: openGaps.length, icon: <ShieldAlert className="w-3.5 h-3.5" /> },
    { id: 'questions', label: 'Savollar', count: openQuestions.length, icon: <HelpCircle className="w-3.5 h-3.5" /> },
    { id: 'approvals', label: 'Tasdiqlash', count: pendingApprovals.length, icon: <CheckSquare className="w-3.5 h-3.5" /> },
    { id: 'corrections', label: 'Tuzatishlar', count: correctionFeedbacks.length, icon: <AlertTriangle className="w-3.5 h-3.5" /> },
    { id: 'versions', label: 'Versiyalar', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { id: 'performance', label: 'AI Sifati', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'analytics', label: 'Analitika', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  ];

  const latestEval = dashboard?.latestEvaluation || evalResults[0];

  const renderKnowledgeItemForm = () =>
    showItemForm ? (
      <form
        onSubmit={handleSaveItem}
        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
            {editingItemId ? 'Bilim yozuvini tahrirlash (yangi versiya)' : 'Yangi doimiy bilim kiritish'}
          </h3>
          <button
            type="button"
            onClick={() => setShowItemForm(false)}
            className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            required
            value={itemTitle}
            onChange={(e) => setItemTitle(e.target.value)}
            placeholder="Sarlavha (masalan: Coca-Cola 1.5L tannarxi)"
            className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
          />
          <select
            value={itemCategory}
            onChange={(e) => setItemCategory(e.target.value as AiKnowledgeCategory)}
            className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
          >
            {KNOWLEDGE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]} ({cat})
              </option>
            ))}
          </select>
          <select
            value={itemVisibility}
            onChange={(e) => setItemVisibility(e.target.value as 'STAFF_SAFE' | 'ADMIN_ONLY')}
            className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
          >
            <option value="STAFF_SAFE">Xodimlar uchun ham ochiq (STAFF_SAFE)</option>
            <option value="ADMIN_ONLY">Faqat Admin / Super Admin (ADMIN_ONLY)</option>
          </select>
          <input
            type="text"
            value={itemKey}
            onChange={(e) => setItemKey(e.target.value)}
            placeholder="Unikal kalit (ixtiyoriy, masalan: CASHBACK:DEFAULT)"
            className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono focus:outline-none"
          />
          <input
            type="text"
            value={itemTags}
            onChange={(e) => setItemTags(e.target.value)}
            placeholder="Teglar vergul bilan (keshbek, chegirma, yetkazib beruvchi)"
            className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
          />
          <textarea
            required
            rows={3}
            value={itemContent}
            onChange={(e) => setItemContent(e.target.value)}
            placeholder="Aniq fakt, formula yoki biznes qoidasi matni..."
            className="sm:col-span-2 lg:col-span-4 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
          />
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowItemForm(false)}
            className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium cursor-pointer"
          >
            Bekor qilish
          </button>
          <button
            type="submit"
            disabled={savingItem}
            className="px-4 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {savingItem ? 'Saqlanmoqda...' : editingItemId ? 'Yangi versiya saqlash' : 'Saqlash'}
          </button>
        </div>
      </form>
    ) : null;

  const renderKnowledgeItemsList = (list: AiKnowledgeItem[], defaultNewCat: AiKnowledgeCategory) => (
    <div className="space-y-4">
      {renderKnowledgeItemForm()}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Sarlavha, matn, kalit yoki teg bo‘yicha qidirish..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
        >
          <option value="">Barcha toifalar</option>
          {KNOWLEDGE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
        >
          <option value="">Barcha holatlar</option>
          <option value="VERIFIED">VERIFIED</option>
          <option value="PENDING">PENDING</option>
          <option value="DISPUTED">DISPUTED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer whitespace-nowrap shrink-0">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-zinc-300"
          />
          <span>Arxivlanganlarni ko‘rsatish</span>
        </label>
      </div>

      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        {list.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <div className="text-xs text-zinc-500">Tanlangan bo‘lim bo‘yicha bilim yozuvlari topilmadi.</div>
            <button
              type="button"
              onClick={() => openCreateForm('', '', defaultNewCat)}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer"
            >
              Yangi yozuv qo‘shish
            </button>
          </div>
        ) : (
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {list.map((item) => (
              <div
                key={item.id}
                className={`p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 ${
                  item.archived ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{item.title}</span>
                    <span className="text-zinc-400">·</span>
                    <span className="font-mono text-[11px] text-zinc-500">{item.knowledgeKey}</span>
                    <span className="text-zinc-400">·</span>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        item.verificationStatus === 'VERIFIED'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.verificationStatus === 'PENDING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {item.verificationStatus}
                    </span>
                    <span className="text-zinc-400">·</span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500">v{item.version}</span>
                    {item.visibilityScope === 'ADMIN_ONLY' && (
                      <>
                        <span className="text-zinc-400">·</span>
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          Admin maxfiy
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">{item.content}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-zinc-500">
                    <span>{CATEGORY_LABELS[item.category] || item.category}</span>
                    <span>·</span>
                    <span>Ishonch: {Math.round(item.confidenceScore * 100)}%</span>
                    <span>·</span>
                    <span>Ishlatilgan: {item.usageCount}</span>
                    <span>·</span>
                    <span>Yangiladi: {item.updatedByName}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVersionItemId(item.id);
                      setSubTab('versions');
                    }}
                    className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
                  >
                    Versiyalar
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(item)}
                    className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                    title="Tahrirlash"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleArchiveToggle(item)}
                    className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                    title={item.archived ? 'Faollashtirish' : 'Arxivlash'}
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto bg-zinc-50/40 dark:bg-zinc-950 p-4 sm:p-6 space-y-5">
      {/* Top Contextual Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            SAHAR AI · Avtonom Bilim Markazi va O‘z-o‘zini Rivojlantirish
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Suhbatlar arxivi, shaxsiy xotira, biznes & jarayon bilimlari, web tadqiqotlar va proaktiv bo‘shliqlar tahlili
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openCreateForm('', '', 'BUSINESS_KNOWLEDGE', 'business')}
            className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yangi bilim</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* 14-Section Sub-navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-zinc-200 dark:border-zinc-800 pb-2">
        {subTabs.map((tab) => {
          const isActive = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isActive
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className="font-mono tabular-nums text-[11px] opacity-75">· {tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. DASHBOARD */}
      {subTab === 'dashboard' && (
        <div className="space-y-5">
          {loading && !dashboard ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Faol bilimlar</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {dashboard?.totalKnowledgeItems ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Tasdiqlangan</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {dashboard?.verifiedCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Shaxsiy xotira</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {dashboard?.personalMemoriesCount ?? personalMemories.length}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Web tadqiqotlar</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {dashboard?.researchRecordsCount ?? researchRecords.length}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Suhbatlar arxivi</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {dashboard?.conversationsCount ?? archiveConversations.length}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Ochiq bo‘shliqlar</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {dashboard?.openGapsCount ?? openGaps.length}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Javob berilgan savollar</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {dashboard?.proactiveAnsweredCount ?? questionResponses.length}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Kutilayotgan tasdiq</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {dashboard?.pendingCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">Xotira & Bog‘lanish</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {dashboard?.totalMemories ?? 0} / {dashboard?.totalRelations ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5">
                <div className="text-[11px] text-zinc-500">AI Aniqlik (Eval)</div>
                <div className="mt-1 text-xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {latestEval ? `${latestEval.accuracyPercent}%` : '—'}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Ko‘p foydalanilgan bilimlar
                </h3>
                <button
                  type="button"
                  onClick={() => setSubTab('business')}
                  className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:underline cursor-pointer"
                >
                  Barchasi →
                </button>
              </div>
              {!dashboard || dashboard.topUsedKnowledge.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">
                  Hali foydalanish statistikasi shakllanmagan.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                        <th className="py-2 text-left font-medium">Sarlavha</th>
                        <th className="py-2 text-left font-medium">Toifa</th>
                        <th className="py-2 text-right font-medium">Versiya</th>
                        <th className="py-2 text-right font-medium">Ishlatilgan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {dashboard.topUsedKnowledge.map((row) => (
                        <tr key={row.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                          <td className="py-2 pr-2 font-medium text-zinc-900 dark:text-zinc-100">{row.title}</td>
                          <td className="py-2 pr-2 text-zinc-500">{CATEGORY_LABELS[row.category] || row.category}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                            v{row.version}
                          </td>
                          <td className="py-2 text-right font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                            {row.usageCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Javobsiz qolgan so‘rovlar ({unansweredQueries.filter((u) => !u.resolved).length})
                </h3>
                <button
                  type="button"
                  onClick={() => setSubTab('gaps')}
                  className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:underline cursor-pointer"
                >
                  Bo‘shliqlar →
                </button>
              </div>
              {unansweredQueries.filter((u) => !u.resolved).length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">Ochiq javobsiz so‘rovlar aniqlanmadi.</div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {unansweredQueries
                    .filter((u) => !u.resolved)
                    .slice(0, 6)
                    .map((uq) => (
                      <div key={uq.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate">{uq.query}</div>
                          <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                            {uq.count} marta so‘ralgan · {uq.role}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openCreateForm(uq.query.slice(0, 60), '', 'BUSINESS_KNOWLEDGE', 'business')}
                            className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            O‘rgatish
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolveUnanswered(uq.id)}
                            className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                            title="Yopish"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          {dashboard && dashboard.categoryBreakdown.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Toifalar bo‘yicha bilimlar taqsimoti
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {dashboard.categoryBreakdown.map((cb) => (
                  <div
                    key={cb.category}
                    className="flex items-center justify-between border-t border-zinc-100 dark:border-zinc-800 pt-2 text-xs"
                  >
                    <span className="text-zinc-600 dark:text-zinc-300 truncate pr-2">
                      {CATEGORY_LABELS[cb.category] || cb.category}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-zinc-900 dark:text-zinc-100">
                      {cb.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. CONVERSATION ARCHIVE & RECONSTRUCTION */}
      {subTab === 'conversations' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSearchArchive}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Suhbatlar arxividan qidirish (kalit so‘z, mavzu, sana oralig‘i)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="text"
                value={archiveQuery}
                onChange={(e) => setArchiveQuery(e.target.value)}
                placeholder="Savol yoki javob matni..."
                className="lg:col-span-2 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <input
                type="text"
                value={archiveTopic}
                onChange={(e) => setArchiveTopic(e.target.value)}
                placeholder="Mavzu (masalan: cashback)"
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <input
                type="date"
                value={archiveDateFrom}
                onChange={(e) => setArchiveDateFrom(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={archiveDateTo}
                  onChange={(e) => setArchiveDateTo(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs font-mono focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={searchingArchive}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {searchingArchive ? 'Qidirilmoqda...' : 'Qidirish'}
                </button>
              </div>
            </div>
          </form>

          {archiveMatches.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Topilgan xabarlar ({archiveMatches.length})
              </h3>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {archiveMatches.map((m) => (
                  <div key={`${m.conversationId}-${m.messageId}`} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-500">
                        <span className="font-sans font-semibold text-zinc-900 dark:text-zinc-100">
                          {m.conversationTitle}
                        </span>
                        <span>·</span>
                        <span>{new Date(m.timestamp).toLocaleString('uz-UZ')}</span>
                        {m.topic && (
                          <>
                            <span>·</span>
                            <span>{m.topic}</span>
                          </>
                        )}
                      </div>
                      <p className="text-zinc-700 dark:text-zinc-300">{m.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReconstructConversation(m.conversationId)}
                      className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
                    >
                      Suhbatni ko‘rish
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Barcha arxivlangan suhbatlar ({archiveConversations.length})
              </h3>
              {archiveConversations.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">Arxivda suhbatlar topilmadi.</div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {archiveConversations.map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">{c.title}</div>
                        <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                          {c.messageCount} xabar · {new Date(c.updatedAt).toLocaleString('uz-UZ')}
                        </div>
                        {c.lastSnippet && (
                          <div className="text-[11px] text-zinc-500 truncate mt-0.5">{c.lastSnippet}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleReconstructConversation(c.id)}
                        className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0 cursor-pointer"
                      >
                        Tiklash
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Suhbat rekonstruksiyasi
              </h3>
              {!reconstructedConv ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  To‘liq xronologiyani ko‘rish uchun chap ro‘yxatdan suhbatni tanlang.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-2 text-xs">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">
                      {reconstructedConv.conversation.title}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {reconstructedConv.conversation.messages.length} xabar
                    </span>
                  </div>
                  {reconstructedConv.summary && (
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400">{reconstructedConv.summary}</div>
                  )}
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
                    {reconstructedConv.conversation.messages.map((msg, idx) => (
                      <div key={msg.id || idx} className="py-2 text-xs space-y-1">
                        <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                          <span className="font-bold text-zinc-700 dark:text-zinc-300">
                            {msg.role === 'user' ? 'ADMIN' : 'SAHAR AI'}
                          </span>
                          <span>
                            {msg.timestamp ? new Date(msg.timestamp).toLocaleString('uz-UZ') : ''}
                          </span>
                        </div>
                        <p className="text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. PERSONAL INTELLIGENCE MEMORY (STRICTLY OWNER-ISOLATED) */}
      {subTab === 'personal' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSavePersonalMemory}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {pmEditingId ? 'Shaxsiy xotirani tahrirlash' : 'Shaxsiy maqsad, reja yoki afzallik qo‘shish'}
              </h3>
              <span className="text-[11px] text-zinc-500">Faqat sizning admin akkauntingizga bog‘lanadi</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={pmTitle}
                onChange={(e) => setPmTitle(e.target.value)}
                placeholder="Sarlavha (masalan: 2 yillik filial rejasi)"
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <select
                value={pmCategory}
                onChange={(e) => setPmCategory(e.target.value as AiPersonalMemoryCategory)}
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              >
                {PERSONAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {PERSONAL_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <select
                value={pmFactType}
                onChange={(e) => setPmFactType(e.target.value as 'FACT' | 'ASSUMPTION')}
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              >
                <option value="FACT">Tasdiqlangan fakt (FACT)</option>
                <option value="ASSUMPTION">Taxmin / Kuzatuv (ASSUMPTION)</option>
              </select>
              <textarea
                required
                rows={2}
                value={pmContent}
                onChange={(e) => setPmContent(e.target.value)}
                placeholder="Aniq reja, afzallik yoki maqsad tafsiloti..."
                className="sm:col-span-2 lg:col-span-3 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <div className="flex items-end justify-end gap-2">
                {pmEditingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setPmEditingId(null);
                      setPmTitle('');
                      setPmContent('');
                    }}
                    className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingPm}
                  className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPm ? 'Saqlanmoqda...' : pmEditingId ? 'Yangilash' : 'Saqlash'}
                </button>
              </div>
            </div>
          </form>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Shaxsiy xotira yozuvlari ({personalMemories.length})
            </h3>
            {personalMemories.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">
                Hali shaxsiy maqsad va afzalliklar saqlanmagan.
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {personalMemories.map((pm) => (
                  <div key={pm.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-zinc-900 dark:text-zinc-100">{pm.title}</span>
                        <span className="text-zinc-400">·</span>
                        <span className="font-mono text-[11px] text-zinc-500">
                          {PERSONAL_CATEGORY_LABELS[pm.category] || pm.category}
                        </span>
                        <span className="text-zinc-400">·</span>
                        <span className="font-mono text-[11px] text-zinc-500">{pm.factOrAssumption}</span>
                        {!pm.confirmedByUser && (
                          <>
                            <span className="text-zinc-400">·</span>
                            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                              Tasdiq kutilmoqda
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-zinc-700 dark:text-zinc-300">{pm.content}</p>
                      <div className="text-[10px] font-mono tabular-nums text-zinc-400">
                        Ishonch: {Math.round(pm.confidenceScore * 100)}% · Yangilangan:{' '}
                        {new Date(pm.updatedAt).toLocaleString('uz-UZ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!pm.confirmedByUser && (
                        <button
                          type="button"
                          onClick={() => handleConfirmPersonalMemory(pm.id, true)}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Ha, saqla
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPmEditingId(pm.id);
                          setPmTitle(pm.title);
                          setPmContent(pm.content);
                          setPmCategory(pm.category);
                          setPmFactType(pm.factOrAssumption);
                        }}
                        className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 cursor-pointer"
                        title="Tahrirlash"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePersonalMemory(pm.id)}
                        className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-red-600 cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. BUSINESS KNOWLEDGE + LONG-TERM ENTITY MEMORY & RELATIONS */}
      {subTab === 'business' && (
        <div className="space-y-5">
          {renderKnowledgeItemsList(filteredBusinessItems, 'BUSINESS_KNOWLEDGE')}

          <form
            onSubmit={handleSaveMemory}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Ob’ektlar xotirasi va munosabatlar qo‘shish
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={memSubject}
                onChange={(e) => setMemSubject(e.target.value)}
                placeholder="Mavzu / Ob’ekt (masalan: Yetkazib beruvchi X)"
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <select
                value={memType}
                onChange={(e) => setMemType(e.target.value as AiMemoryRecord['memoryType'])}
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              >
                <option value="LONG_TERM">LONG_TERM</option>
                <option value="DECISION">DECISION</option>
                <option value="PREFERENCE">PREFERENCE</option>
                <option value="INSIGHT">INSIGHT</option>
                <option value="SHORT_TERM">SHORT_TERM</option>
              </select>
              <select
                value={memCategory}
                onChange={(e) => setMemCategory(e.target.value as AiKnowledgeCategory)}
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              >
                {KNOWLEDGE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={memFactText}
                onChange={(e) => setMemFactText(e.target.value)}
                placeholder="Eslab qolinadigan aniq biznes fakti..."
                className="sm:col-span-3 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingMem}
                className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingMem ? 'Saqlanmoqda...' : 'Xotiraga saqlash'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Saqlangan ob’ekt xotiralari ({memories.length})
              </h3>
              {memories.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">Hali xotira yozuvlari yo‘q.</div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {memories.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {m.subject}{' '}
                          <span className="font-mono text-[11px] font-normal text-zinc-500">
                            · {m.memoryType} · {m.accessCount}x
                          </span>
                        </div>
                        <div className="text-zinc-600 dark:text-zinc-300 mt-0.5">{m.factText}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMemory(m.id)}
                        className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-red-600 shrink-0 cursor-pointer"
                        title="O‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Ob’ektlar o‘rtasidagi bog‘lanishlar ({relations.length})
              </h3>
              {relations.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">Bog‘lanishlar hali shakllanmagan.</div>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {relations.slice(0, 40).map((rel) => (
                    <div key={rel.id} className="py-2 text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-zinc-800 dark:text-zinc-200">
                        <span className="font-medium">{rel.fromLabel}</span>
                        <span className="mx-1.5 font-mono text-[11px] text-zinc-500">
                          —[{rel.relationType}]→
                        </span>
                        <span className="font-medium">{rel.toLabel}</span>
                      </div>
                      <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                        {new Date(rel.createdAt).toLocaleDateString('uz-UZ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. PROCEDURAL MEMORY */}
      {subTab === 'procedural' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Jarayon qoidalari va operatsion ko‘rsatmalar (Procedural Memory)
              </h3>
              <p className="text-xs text-zinc-500">
                Chegirma siyosati, keshbek qoidalari, qabul tartibi va AI javob formati bo‘yicha ko‘rsatmalar
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateForm('', '', 'OPERATIONAL_RULE', 'procedural')}
              className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yangi qoida</span>
            </button>
          </div>
          {renderKnowledgeItemsList(filteredProceduralItems, 'OPERATIONAL_RULE')}
        </div>
      )}

      {/* 6. AUTONOMOUS WEB RESEARCH LIBRARY */}
      {subTab === 'research' && (
        <div className="space-y-4">
          <form
            onSubmit={handleRunWebResearch}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Yangi web tadqiqot o‘tkazish va manbalarni tekshirish
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Savol (masalan: O‘zbekistonda chakana savdo QQS stavkasi 2026)"
                className="sm:col-span-2 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <input
                type="text"
                value={researchTopic}
                onChange={(e) => setResearchTopic(e.target.value)}
                placeholder="Mavzu teg (ixtiyoriy, masalan: Soliq qonunchiligi)"
                className="px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
              />
              <button
                type="submit"
                disabled={runningResearch}
                className="px-4 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {runningResearch ? 'Tekshirilmoqda...' : 'Tadqiq qilish'}
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {researchRecords.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-xs text-zinc-500">
                Hali tashqi web tadqiqotlar saqlanmagan.
              </div>
            ) : (
              researchRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-zinc-900 dark:text-zinc-100">{rec.topic}</div>
                      <div className="text-[11px] text-zinc-500">{rec.originalQuestion}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
                      <span
                        className={`font-semibold ${
                          rec.verificationStatus === 'VERIFIED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : rec.verificationStatus === 'CONFLICTING' || rec.verificationStatus === 'OUTDATED'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-zinc-500'
                        }`}
                      >
                        {rec.verificationStatus}
                      </span>
                      <span className="text-zinc-400">·</span>
                      <span>{Math.round(rec.confidenceScore * 100)}%</span>
                      <button
                        type="button"
                        disabled={refreshingResearchId === rec.id}
                        onClick={() => handleRefreshResearch(rec.id)}
                        className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 font-sans font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                      >
                        {refreshingResearchId === rec.id ? 'Yangilanmoqda...' : 'Qayta tekshirish'}
                      </button>
                    </div>
                  </div>
                  <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">{rec.summary}</p>
                  {rec.whatChangedSummary && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-400">
                      Yangilanish farqi: {rec.whatChangedSummary}
                    </div>
                  )}
                  {rec.conflictingClaims && rec.conflictingClaims.length > 0 && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-400 space-y-0.5">
                      {rec.conflictingClaims.map((cc, idx) => (
                        <div key={idx}>Ziddiyatli da’vo: {cc}</div>
                      ))}
                    </div>
                  )}
                  {rec.sources.length > 0 && (
                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border-t border-zinc-100 dark:border-zinc-800 pt-2">
                      {rec.sources.map((src) => (
                        <div key={src.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="truncate font-medium text-zinc-800 dark:text-zinc-200 hover:underline flex items-center gap-1 min-w-0"
                          >
                            <span className="truncate">{src.title || src.domain}</span>
                            <ExternalLink className="w-3 h-3 shrink-0 text-zinc-400" />
                          </a>
                          <span className="font-mono tabular-nums text-zinc-500 shrink-0">
                            {src.domain} · {src.sourceTier} · {Math.round(src.reliabilityScore * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="text-[10px] font-mono tabular-nums text-zinc-400">
                    Tekshirilgan: {new Date(rec.searchedAt).toLocaleString('uz-UZ')} · Muddati:{' '}
                    {new Date(rec.expiresAt).toLocaleDateString('uz-UZ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 7. LEARNING HISTORY */}
      {subTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              O‘rganish hodisalari jurnali ({learningEvents.length})
            </h3>
            {learningEvents.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">O‘rganish hodisalari hali yo‘q.</div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {learningEvents.slice(0, 60).map((ev) => (
                  <div key={ev.id} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{ev.title}</span>
                      <span className="font-mono text-[11px] text-zinc-500">{ev.eventType}</span>
                    </div>
                    <p className="text-zinc-600 dark:text-zinc-400">{ev.summary}</p>
                    <div className="font-mono tabular-nums text-[10px] text-zinc-400">
                      {ev.actorName} ({ev.actorRole}) · {new Date(ev.createdAt).toLocaleString('uz-UZ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Javobsiz qolgan so‘rovlar tarixi ({unansweredQueries.length})
            </h3>
            {unansweredQueries.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">Javobsiz so‘rovlar qayd etilmagan.</div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {unansweredQueries.map((uq) => (
                  <div key={uq.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{uq.query}</div>
                      <div className="font-mono tabular-nums text-[10px] text-zinc-400">
                        {uq.count}x · {uq.resolved ? 'HAL QILINGAN' : 'OCHIQ'} · {new Date(uq.lastAskedAt).toLocaleString('uz-UZ')}
                      </div>
                    </div>
                    {!uq.resolved && (
                      <button
                        type="button"
                        onClick={() => handleResolveUnanswered(uq.id)}
                        className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] cursor-pointer shrink-0"
                      >
                        Yopish
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 8. KNOWLEDGE GAPS */}
      {subTab === 'gaps' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Bilim bo‘shliqlarini avtomatik aniqlash va ustuvorlik reytingi
              </h3>
              <p className="text-xs text-zinc-500">
                Tannarxsiz mahsulotlar, yetkazib beruvchi shartlari, keshbek qoidalari va eskirgan tadqiqotlar
              </p>
            </div>
            <button
              type="button"
              disabled={scanningGaps}
              onClick={handleScanGaps}
              className="px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className={`w-3.5 h-3.5 ${scanningGaps ? 'animate-spin' : ''}`} />
              <span>{scanningGaps ? 'Skanerlanmoqda...' : 'Bo‘shliqlarni skanerlash'}</span>
            </button>
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-100 dark:divide-zinc-800">
            {knowledgeGaps.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Bo‘shliqlar ro‘yxati bo‘sh. Tekshirish uchun yuqoridagi skanerlash tugmasini bosing.
              </div>
            ) : (
              knowledgeGaps.map((gap) => (
                <div key={gap.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{gap.title}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="font-mono text-[11px] text-zinc-500">{gap.gapType}</span>
                      <span className="text-zinc-400">·</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          gap.status === 'RESOLVED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : gap.status === 'DISMISSED'
                            ? 'text-zinc-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {gap.status}
                      </span>
                    </div>
                    <p className="text-zinc-600 dark:text-zinc-300">{gap.description}</p>
                    <div className="flex items-center gap-3 max-w-sm">
                      <span className="font-mono tabular-nums text-[11px] text-zinc-500 shrink-0">
                        Ustuvorlik: {Math.round(gap.totalPriorityScore)}/100
                      </span>
                      <div className="flex-1 h-1.5 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full bg-zinc-900 dark:bg-zinc-200 rounded"
                          style={{ width: `${Math.min(100, Math.round(gap.totalPriorityScore))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                  {gap.status !== 'RESOLVED' && gap.status !== 'DISMISSED' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openCreateForm(gap.title, '', gap.targetCategory, 'business')}
                        className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        To‘ldirish
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismissGap(gap.id)}
                        className="px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Yopish
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 9. PROACTIVE QUESTIONS & CONFIGURATION */}
      {subTab === 'questions' && (
        <div className="space-y-4">
          {proactiveConfig && (
            <form
              onSubmit={handleSaveProactiveConfig}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Proaktiv savollar siyosati va tinch soatlar (Asia/Tashkent)</span>
                </h3>
                <button
                  type="submit"
                  disabled={savingProactiveCfg}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingProactiveCfg ? 'Saqlanmoqda...' : 'Sozlamani saqlash'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
                <label className="flex items-center gap-2 cursor-pointer py-1.5">
                  <input
                    type="checkbox"
                    checked={proactiveConfig.enabled}
                    onChange={(e) =>
                      setProactiveConfig((prev) => (prev ? { ...prev, enabled: e.target.checked } : prev))
                    }
                  />
                  <span className="font-medium">Proaktiv rejim faol</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer py-1.5">
                  <input
                    type="checkbox"
                    checked={proactiveConfig.askInOrdinaryChat}
                    onChange={(e) =>
                      setProactiveConfig((prev) =>
                        prev ? { ...prev, askInOrdinaryChat: e.target.checked } : prev
                      )
                    }
                  />
                  <span className="font-medium">Oddiy chatda so‘rash</span>
                </label>
                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Kunlik limit</span>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={proactiveConfig.maxQuestionsPerDay}
                    onChange={(e) =>
                      setProactiveConfig((prev) =>
                        prev ? { ...prev, maxQuestionsPerDay: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Sessiya limiti</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={proactiveConfig.maxQuestionsPerSession}
                    onChange={(e) =>
                      setProactiveConfig((prev) =>
                        prev ? { ...prev, maxQuestionsPerSession: Number(e.target.value) } : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Tinch soat (dan)</span>
                  <input
                    type="time"
                    value={proactiveConfig.quietHoursStart}
                    onChange={(e) =>
                      setProactiveConfig((prev) =>
                        prev ? { ...prev, quietHoursStart: e.target.value } : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] text-zinc-500 mb-1">Tinch soat (gacha)</span>
                  <input
                    type="time"
                    value={proactiveConfig.quietHoursEnd}
                    onChange={(e) =>
                      setProactiveConfig((prev) =>
                        prev ? { ...prev, quietHoursEnd: e.target.value } : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 font-mono tabular-nums"
                  />
                </label>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-100 dark:divide-zinc-800">
            {proactiveQuestions.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Hozircha AI tomonidan shakllantirilgan proaktiv savollar yo‘q.
              </div>
            ) : (
              proactiveQuestions.map((q) => (
                <div key={q.id} className="p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{q.topic}</span>
                      <span className="text-zinc-400">·</span>
                      <span className="font-mono text-[11px] text-zinc-500">{q.targetMemoryLayer}</span>
                      <span className="text-zinc-400">·</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          q.status === 'ANSWERED'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : q.status === 'SKIPPED'
                            ? 'text-zinc-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {q.status}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                      Ustuvorlik: {Math.round(q.priorityScore)}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500">{q.contextExplanation}</p>
                  <p className="font-medium text-zinc-900 dark:text-zinc-100">{q.questionText}</p>
                  {q.status !== 'ANSWERED' && q.status !== 'SKIPPED' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={answerDrafts[q.id] || ''}
                        onChange={(e) => setAnswerDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Savolga aniq javob kiriting..."
                        className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busyQuestionId === q.id || !(answerDrafts[q.id] || '').trim()}
                        onClick={() => handleAnswerQuestion(q.id)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Saqlash
                      </button>
                      <button
                        type="button"
                        disabled={busyQuestionId === q.id}
                        onClick={() => handlePostponeQuestion(q.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs cursor-pointer disabled:opacity-50"
                      >
                        Keyinroq (24s)
                      </button>
                      <button
                        type="button"
                        disabled={busyQuestionId === q.id}
                        onClick={() => handleSkipQuestion(q.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-500 cursor-pointer disabled:opacity-50"
                      >
                        O‘tkazish
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 10. PENDING KNOWLEDGE APPROVALS */}
      {subTab === 'approvals' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Admin tasdig‘ini kutayotgan bilim va qoidalar ({pendingApprovals.length})
          </h3>
          {approvals.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              Hozircha tasdiqlash so‘rovlari mavjud emas.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {approvals.map((ap) => (
                <div key={ap.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {ap.title}{' '}
                      <span className="font-mono text-[11px] font-normal text-zinc-500">
                        · {ap.proposalType} · {ap.proposedKey}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-semibold ${
                        ap.status === 'PENDING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : ap.status === 'APPROVED'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {ap.status}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-700 dark:text-zinc-300">{ap.proposedContent}</p>
                  {ap.previousContent && (
                    <div className="text-[11px] text-zinc-500 border-t border-zinc-100 dark:border-zinc-800 pt-1.5">
                      Oldingi talqin: {ap.previousContent}
                    </div>
                  )}
                  {ap.conflictReason && (
                    <div className="text-[11px] text-amber-600 dark:text-amber-400">Sabab: {ap.conflictReason}</div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                      Taklif etdi: {ap.requestedByName} · {new Date(ap.createdAt).toLocaleString('uz-UZ')}
                    </div>
                    {ap.status === 'PENDING' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={processingApprovalId === ap.id}
                          onClick={() => handleRejectProposal(ap.id)}
                          className="px-3 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                        >
                          Rad etish
                        </button>
                        <button
                          type="button"
                          disabled={processingApprovalId === ap.id}
                          onClick={() => handleApproveProposal(ap.id)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          Tasdiqlash
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 11. KNOWLEDGE CORRECTIONS */}
      {subTab === 'corrections' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Admin tuzatishlari va salbiy fikr-mulohazalar ({correctionFeedbacks.length})
          </h3>
          {correctionFeedbacks.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              Hozircha AI javoblariga tuzatishlar kiritilmagan.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {correctionFeedbacks.map((fb) => (
                <div key={fb.id} className="py-3 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                      {fb.rating.toUpperCase()} · {fb.appliedToKnowledge ? 'BILIM YANGILANDI' : 'QAYD ETILDI'}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                      {fb.actorName} ({fb.actorRole}) · {new Date(fb.createdAt).toLocaleString('uz-UZ')}
                    </span>
                  </div>
                  {fb.correctionComment && (
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">{fb.correctionComment}</p>
                  )}
                  {fb.userQuery && <div className="text-[11px] text-zinc-500">Savol: {fb.userQuery}</div>}
                  {fb.previousVersion && fb.newVersion && (
                    <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                      Versiya: v{fb.previousVersion} → v{fb.newVersion}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 12. VERSION HISTORY */}
      {subTab === 'versions' && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Bilim Versiyalar Tarixi va Tiklash
            </h3>
            <select
              value={selectedVersionItemId}
              onChange={(e) => setSelectedVersionItemId(e.target.value)}
              className="min-w-[260px] max-w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-xs focus:outline-none"
            >
              {items.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.title} (v{it.version})
                </option>
              ))}
            </select>
          </div>

          {loadingVersions ? (
            <div className="py-6 text-center text-xs text-zinc-500">Yuklanmoqda...</div>
          ) : versionHistory.length === 0 ? (
            <div className="py-6 text-center text-xs text-zinc-500">
              Versiya tarixini ko‘rish uchun bilim yozuvini tanlang.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {versionHistory.map((ver) => (
                <div key={ver.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">v{ver.version}</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          ver.status === 'CURRENT' ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {ver.status}
                      </span>
                      <span className="text-zinc-400">·</span>
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">{ver.title}</span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300">{ver.content}</p>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                      {ver.changedByName} ({ver.changedByRole}) · {ver.source} · {ver.reason} ·{' '}
                      {new Date(ver.createdAt).toLocaleString('uz-UZ')}
                    </div>
                  </div>
                  {ver.status !== 'CURRENT' && (
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(ver.knowledgeItemId, ver.id)}
                      className="px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Tiklash</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {versionSources.length > 0 && (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Manba izlari (Provenance · {versionSources.length})
              </h4>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                {versionSources.map((src) => (
                  <div key={src.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-700 dark:text-zinc-300 truncate">
                      v{src.version} · {src.sourceType}: {src.excerpt}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400 shrink-0">{src.actorName}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 13. AI PERFORMANCE & EVALUATION */}
      {subTab === 'performance' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Avtomatik Sifat Baholash & O‘z-o‘zini Yaxshilash Skaneri
              </h3>
              <p className="text-xs text-zinc-500">
                Tizimdagi ziddiyatlar, dublikatlar, eskirgan tannarx va javob aniqligini tekshirish
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={runningScan}
                onClick={handleRunScan}
                className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Sparkles className={`w-3.5 h-3.5 ${runningScan ? 'animate-spin' : ''}`} />
                <span>{runningScan ? 'Skanerlanmoqda...' : 'Skaner ishga tushirish'}</span>
              </button>
              <button
                type="button"
                disabled={runningEval}
                onClick={handleRunEvaluation}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{runningEval ? 'Tekshirilmoqda...' : `Evaluation (${evalCases.length} test)`}</span>
              </button>
            </div>
          </div>

          {scanResult && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-900 dark:text-zinc-100">
                  Skaner natijasi: {scanResult.summary}
                </span>
                <span className="font-mono tabular-nums text-zinc-500">
                  {new Date(scanResult.scannedAt).toLocaleString('uz-UZ')}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t border-zinc-100 dark:border-zinc-800 pt-3">
                <div>
                  <div className="text-zinc-500">Dublikatlar</div>
                  <div className="font-mono font-bold tabular-nums">{scanResult.duplicatesFound.length}</div>
                </div>
                <div>
                  <div className="text-zinc-500">Ziddiyatlar</div>
                  <div className="font-mono font-bold tabular-nums">{scanResult.conflictsFound.length}</div>
                </div>
                <div>
                  <div className="text-zinc-500">Eskirgan tannarx</div>
                  <div className="font-mono font-bold tabular-nums">{scanResult.outdatedProductsFound.length}</div>
                </div>
                <div>
                  <div className="text-zinc-500">Yangi takliflar</div>
                  <div className="font-mono font-bold tabular-nums">{scanResult.proposedApprovalsCount}</div>
                </div>
              </div>
            </div>
          )}

          {latestEval && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <div className="text-zinc-500">O‘tgan testlar</div>
                  <div className="font-mono font-bold tabular-nums text-sm">
                    {latestEval.passedCases}/{latestEval.totalCases}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Aniqlik</div>
                  <div className="font-mono font-bold tabular-nums text-sm text-emerald-700 dark:text-emerald-400">
                    {latestEval.accuracyPercent}%
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Moslik (Relevance)</div>
                  <div className="font-mono font-bold tabular-nums text-sm">{latestEval.relevancePercent}%</div>
                </div>
                <div>
                  <div className="text-zinc-500">Gallyutsinatsiya</div>
                  <div className="font-mono font-bold tabular-nums text-sm">{latestEval.hallucinationRatePercent}%</div>
                </div>
                <div>
                  <div className="text-zinc-500">O‘rtacha kechikish</div>
                  <div className="font-mono font-bold tabular-nums text-sm">{latestEval.avgLatencyMs} ms</div>
                </div>
              </div>
              <div className="overflow-x-auto border-t border-zinc-100 dark:border-zinc-800 pt-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                      <th className="py-2 text-left font-medium">Test nomi</th>
                      <th className="py-2 text-left font-medium">Natija</th>
                      <th className="py-2 text-right font-medium">Moslik</th>
                      <th className="py-2 text-right font-medium">Manba</th>
                      <th className="py-2 text-right font-medium">Vaqt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {latestEval.cases.map((c) => (
                      <tr key={c.caseId}>
                        <td className="py-2 pr-2 font-medium text-zinc-900 dark:text-zinc-100">
                          {c.name}
                          <div className="text-[11px] font-normal text-zinc-500">{c.details}</div>
                        </td>
                        <td
                          className={`py-2 font-mono font-semibold ${
                            c.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {c.passed ? 'PASS' : 'FAIL'}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">{c.relevanceScore}%</td>
                        <td className="py-2 text-right font-mono tabular-nums">{c.sourcesUsed}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{c.latencyMs} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 14. LEARNING ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Oxirgi 7 kunlik o‘rganish va tuzatish dinamikasi
            </h3>
            {!dashboard || dashboard.learningTrend.length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">Analitika ma’lumotlari mavjud emas.</div>
            ) : (
              <div className="space-y-2.5">
                {(() => {
                  const maxVal = Math.max(1, ...dashboard.learningTrend.map((d) => Math.max(d.events, d.corrections)));
                  return dashboard.learningTrend.map((day) => (
                    <div key={day.date} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <div className="col-span-3 sm:col-span-2 font-mono tabular-nums text-zinc-600 dark:text-zinc-400">
                        {day.date}
                      </div>
                      <div className="col-span-6 sm:col-span-8 space-y-1">
                        <div className="h-2 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-zinc-900 dark:bg-zinc-200 rounded"
                            style={{ width: `${Math.round((day.events / maxVal) * 100)}%` }}
                          />
                        </div>
                        <div className="h-1.5 rounded bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded"
                            style={{ width: `${Math.round((day.corrections / maxVal) * 100)}%` }}
                          />
                        </div>
                      </div>
                      <div className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums text-[11px] text-zinc-600 dark:text-zinc-300">
                        {day.events} / {day.corrections}
                      </div>
                    </div>
                  ));
                })()}
                <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                  <span>Jami o‘rganishlar / Tuzatishlar (Events / Corrections)</span>
                  <span className="font-mono tabular-nums">
                    Feedback: {dashboard.totalFeedbackCount} · Ochiq bo‘shliqlar: {dashboard.openGapsCount ?? openGaps.length} · Proaktiv javoblar: {dashboard.proactiveAnsweredCount ?? questionResponses.length}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
