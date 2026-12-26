import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Menu,
  X,
  Plus,
  MessageSquare,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  Lock,
  Sparkles,
  Bot,
  Wrench,
  Blocks,
  Mic,
  Database,
  FileSearch,
  BarChart3,
  Globe,
  Cpu,
  KeyRound,
  Brain,
  Search,
  Folder,
  Pin,
  Archive,
  Trash2,
  BookOpen,
  FlaskConical,
  Workflow,
  Store,
} from 'lucide-react';
import {
  PHASE_0_CORE_MODULES,
  type ConversationDto,
  type ConversationFolderDto,
  type ModuleStatusDto,
  type SupportedLanguage,
} from '@sahar-ai/contracts';
import { useAuth } from './context/AuthContext';
import { TRANSLATIONS } from './i18n/translations';
import { ChatWorkspace } from './components/ChatWorkspace';
const ProvidersControlCenter = lazy(() =>
  import('./components/ProvidersControlCenter').then((m) => ({ default: m.ProvidersControlCenter }))
);
const MemoryCenter = lazy(() =>
  import('./components/MemoryCenter').then((m) => ({ default: m.MemoryCenter }))
);
const McpControlCenter = lazy(() =>
  import('./components/McpControlCenter').then((m) => ({ default: m.McpControlCenter }))
);
const AgentControlCenter = lazy(() =>
  import('./components/AgentControlCenter').then((m) => ({ default: m.AgentControlCenter }))
);
const ApprovalInbox = lazy(() => import('./components/ApprovalInbox'));
const KnowledgeBaseCenter = lazy(() => import('./components/KnowledgeBaseCenter'));
const RagWorkspace = lazy(() => import('./components/RagWorkspace'));
const EvaluationCenter = lazy(() => import('./components/EvaluationCenter'));
const WorkflowStudio = lazy(() => import('./components/WorkflowStudio'));
const MarketplaceCenter = lazy(() => import('./components/MarketplaceCenter'));
const EnterpriseAnalyticsCenter = lazy(() => import('./components/EnterpriseAnalyticsCenter'));

type ViewMode = 'chat' | 'memory' | 'knowledge' | 'rag' | 'evaluations' | 'workflows' | 'marketplace' | 'analytics' | 'providers' | 'mcp' | 'agents' | 'approvals' | 'admin';

const READY_MODULES = new Set([
  'security_and_audit_center',
  'ai_provider_manager',
  'model_router',
  'secure_api_key_vault',
  'universal_ai_chat',
  'long_term_memory',
  'universal_mcp_client',
  'agent_orchestration_engine',
  'approval_and_permission_engine',
]);

const DEFAULT_MODULES: ModuleStatusDto[] = PHASE_0_CORE_MODULES.map((key) => ({
  key,
  phase:
    key === 'security_and_audit_center'
      ? 1
      : ['ai_provider_manager', 'model_router', 'secure_api_key_vault'].includes(key)
        ? 2
        : ['universal_ai_chat', 'long_term_memory'].includes(key)
          ? 3
          : key === 'universal_mcp_client'
            ? 4
            : key === 'skills_manager'
              ? 5
              : ['agent_orchestration_engine', 'approval_and_permission_engine'].includes(key)
                ? 6
                : ['gemini_live_voice', 'elevenlabs_voice'].includes(key)
                  ? 7
                  : key === 'sahar_uz_integration_adapter'
                    ? 8
                    : ['knowledge_base_rag', 'internet_research', 'document_intelligence'].includes(key)
                      ? 9
                      : 10,
  status: READY_MODULES.has(key) ? 'foundation_ready' : 'not_implemented',
}));

function getModuleIcon(key: string) {
  if (key.includes('voice')) return <Mic className="w-4 h-4" />;
  if (key.includes('mcp')) return <Wrench className="w-4 h-4" />;
  if (key.includes('skill')) return <Blocks className="w-4 h-4" />;
  if (key.includes('agent') || key.includes('approval')) return <Bot className="w-4 h-4" />;
  if (key.includes('memory') || key.includes('rag')) return <Database className="w-4 h-4" />;
  if (key.includes('research')) return <Globe className="w-4 h-4" />;
  if (key.includes('document')) return <FileSearch className="w-4 h-4" />;
  if (key.includes('usage')) return <BarChart3 className="w-4 h-4" />;
  if (key.includes('security') || key.includes('vault')) return <ShieldCheck className="w-4 h-4" />;
  return <Cpu className="w-4 h-4" />;
}

export const App: React.FC = () => {
  const {
    profile,
    isSuperAdmin,
    loading,
    previewMode,
    error,
    isConfigured,
    signInWithGoogle,
    enterPreviewMode,
    signOut,
    fetchWithAuth,
  } = useAuth();

  const currentRole = profile?.role ?? null;
  const canViewEvaluations = isSuperAdmin || currentRole === 'ADMIN' || currentRole === 'ANALYST';
  const canViewOps =
    isSuperAdmin || currentRole === 'ADMIN' || currentRole === 'OPERATOR' || currentRole === 'ANALYST';
  const canViewApprovals = isSuperAdmin || currentRole === 'ADMIN' || currentRole === 'OPERATOR';

  const [lang, setLang] = useState<SupportedLanguage>('uz');
  const [dark, setDark] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('chat');
  const [chatResetCounter, setChatResetCounter] = useState(0);
  const [adminModules, setAdminModules] = useState<ModuleStatusDto[]>(DEFAULT_MODULES);

  const [conversations, setConversations] = useState<ConversationDto[]>([]);
  const [folders, setFolders] = useState<ConversationFolderDto[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const loadSidebarHistory = useCallback(async () => {
    if (previewMode || !profile) return;
    const qs = new URLSearchParams();
    if (historySearch.trim()) qs.set('search', historySearch.trim());
    if (activeFolderId) qs.set('folderId', activeFolderId);
    if (showArchived) qs.set('includeArchived', 'true');
    try {
      const [cRes, fRes] = await Promise.all([
        fetchWithAuth(`/api/v1/conversations?${qs.toString()}`),
        fetchWithAuth('/api/v1/conversations/folders'),
      ]);
      if (cRes.ok) {
        const d = await cRes.json();
        setConversations(Array.isArray(d.conversations) ? d.conversations : []);
      }
      if (fRes.ok) {
        const d = await fRes.json();
        setFolders(Array.isArray(d.folders) ? d.folders : []);
      }
    } catch {
      // Leave clean empty state when PostgreSQL is offline
    }
  }, [previewMode, profile, historySearch, activeFolderId, showArchived, fetchWithAuth]);

  useEffect(() => {
    loadSidebarHistory();
  }, [loadSidebarHistory]);

  useEffect(() => {
    if (view !== 'admin' || !isSuperAdmin || previewMode) return;
    fetchWithAuth('/api/v1/admin/overview')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.modules && Array.isArray(data.modules)) {
          setAdminModules(data.modules);
        }
      })
      .catch(() => {});
  }, [view, isSuperAdmin, previewMode, fetchWithAuth]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const res = await fetchWithAuth('/api/v1/conversations/folders', {
      method: 'POST',
      body: JSON.stringify({ name: newFolderName.trim() }),
    });
    if (res.ok) {
      setNewFolderName('');
      await loadSidebarHistory();
    }
  };

  const handlePin = async (conv: ConversationDto) => {
    await fetchWithAuth(`/api/v1/conversations/${conv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned: !conv.isPinned }),
    });
    await loadSidebarHistory();
  };

  const handleArchive = async (conv: ConversationDto) => {
    await fetchWithAuth(`/api/v1/conversations/${conv.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isArchived: !conv.isArchived }),
    });
    await loadSidebarHistory();
  };

  const handleDeleteConv = async (conv: ConversationDto) => {
    await fetchWithAuth(`/api/v1/conversations/${conv.id}`, { method: 'DELETE' });
    if (activeConversationId === conv.id) setActiveConversationId(null);
    await loadSidebarHistory();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-zinc-950 text-sm text-stone-500">
        {t.appName}...
      </div>
    );
  }

  if (!profile && !previewMode) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-stone-50 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-7 space-y-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-stone-500 dark:text-zinc-400">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t.phaseBadge}</span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-stone-900 dark:text-zinc-100">
                {t.appName}
              </h1>
              <p className="text-sm text-stone-500 dark:text-zinc-400">{t.tagline}</p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-stone-200 dark:border-zinc-700 p-0.5 text-xs">
              {(['uz', 'ru', 'en'] as SupportedLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1 rounded-md font-medium uppercase transition-colors cursor-pointer ${
                    lang === code
                      ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-stone-500 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-stone-100 dark:border-zinc-800 pt-5">
            <h2 className="text-base font-medium text-stone-900 dark:text-zinc-100">
              {t.signInTitle}
            </h2>
            <p className="text-sm text-stone-500 dark:text-zinc-400">{t.signInSubtitle}</p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {isConfigured ? (
            <button
              type="button"
              onClick={signInWithGoogle}
              className="w-full py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-sm font-medium transition-colors cursor-pointer"
            >
              {t.signInWithGoogle}
            </button>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-3.5 space-y-1">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                  {t.firebaseUnconfiguredTitle}
                </p>
                <p className="text-xs text-amber-700/90 dark:text-amber-200/80 leading-relaxed">
                  {t.firebaseUnconfiguredBody}
                </p>
              </div>
              <button
                type="button"
                onClick={enterPreviewMode}
                className="w-full py-2.5 px-4 rounded-xl border border-stone-300 dark:border-zinc-700 text-stone-800 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 text-sm font-medium transition-colors cursor-pointer"
              >
                {t.continuePreview}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-stone-50 dark:bg-zinc-950 text-stone-900 dark:text-zinc-100">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-72 flex flex-col border-r border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-stone-100 dark:border-zinc-800">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold truncate">{t.appName}</div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-1">
          <button
            type="button"
            onClick={() => {
              setActiveConversationId(null);
              setChatResetCounter((c) => c + 1);
              setView('chat');
              setSidebarOpen(false);
            }}
            className="w-full py-2 px-3 rounded-xl border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.newChat}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('chat');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'chat'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>{t.chatNav}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('memory');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'memory'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Brain className="w-4 h-4" />
            <span>{t.memoryNav}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('knowledge');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'knowledge'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>{t.knowledgeNav}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('rag');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'rag'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <FileSearch className="w-4 h-4" />
            <span>{t.ragNav}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setView('evaluations');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'evaluations'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <FlaskConical className="w-4 h-4" />
            <span>{t.evaluationsNav}</span>
            {!canViewEvaluations && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('workflows');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'workflows'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Workflow className="w-4 h-4" />
            <span>{t.workflowsNav}</span>
            {!canViewOps && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('marketplace');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'marketplace'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Store className="w-4 h-4" />
            <span>{t.marketplaceNav}</span>
            {!canViewOps && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('analytics');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'analytics'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>{t.analyticsNav}</span>
            {!canViewOps && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('providers');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'providers'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>{t.providersNav}</span>
            {!isSuperAdmin && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('mcp');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'mcp'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>{t.mcpNav}</span>
            {!isSuperAdmin && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('agents');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'agents'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Bot className="w-4 h-4" />
            <span>{t.agentsNav}</span>
            {!isSuperAdmin && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('approvals');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'approvals'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t.approvalsNav}</span>
            {!canViewApprovals && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setView('admin');
              setSidebarOpen(false);
            }}
            className={`w-full py-1.5 px-3 rounded-xl text-xs flex items-center gap-2 transition-colors cursor-pointer ${
              view === 'admin'
                ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{t.adminNav}</span>
            {!isSuperAdmin && <Lock className="w-3 h-3 ml-auto text-stone-400" />}
          </button>
        </div>

        {/* Searchable History & Folders */}
        <div className="flex-1 overflow-y-auto px-3 py-2 border-t border-stone-100 dark:border-zinc-800 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder={t.searchHistoryPlaceholder}
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-stone-400">
                {t.foldersLabel}
              </span>
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="text-[10px] text-stone-500 hover:text-stone-800 dark:hover:text-zinc-200 cursor-pointer"
              >
                {showArchived ? 'Active' : 'Archived'}
              </button>
            </div>
            {folders.length > 0 && (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setActiveFolderId(null)}
                  className={`px-1.5 py-0.5 rounded text-[10px] cursor-pointer ${
                    !activeFolderId ? 'bg-stone-200 dark:bg-zinc-700 font-medium' : 'text-stone-500'
                  }`}
                >
                  All
                </button>
                {folders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveFolderId(activeFolderId === f.id ? null : f.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] inline-flex items-center gap-0.5 cursor-pointer ${
                      activeFolderId === f.id
                        ? 'bg-stone-200 dark:bg-zinc-700 font-medium'
                        : 'text-stone-500'
                    }`}
                  >
                    <Folder className="w-2.5 h-2.5" />
                    {f.name}
                  </button>
                ))}
              </div>
            )}
            {!previewMode && (
              <form onSubmit={handleCreateFolder} className="flex gap-1">
                <input
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="+ Folder"
                  className="flex-1 px-2 py-1 rounded border border-stone-200 dark:border-zinc-800 bg-transparent text-[10px]"
                />
              </form>
            )}
          </div>

          <div className="text-[10px] font-medium uppercase tracking-wider text-stone-400 px-1 pt-1">
            {t.historyLabel}
          </div>

          {conversations.length === 0 ? (
            <p className="text-[11px] text-stone-500 dark:text-zinc-500 px-1 leading-relaxed">
              {t.historyEmpty}
            </p>
          ) : (
            <div className="space-y-1">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`group flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                    activeConversationId === c.id
                      ? 'bg-stone-100 dark:bg-zinc-800 font-medium'
                      : 'hover:bg-stone-50 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConversationId(c.id);
                      setView('chat');
                      setSidebarOpen(false);
                    }}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    {c.isPinned && <Pin className="w-3 h-3 inline mr-1 text-amber-500" />}
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePin(c)}
                    className="hidden group-hover:inline p-0.5 text-stone-400 hover:text-amber-500 cursor-pointer"
                    aria-label="Pin"
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleArchive(c)}
                    className="hidden group-hover:inline p-0.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                    aria-label="Archive"
                  >
                    <Archive className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConv(c)}
                    className="hidden group-hover:inline p-0.5 text-stone-400 hover:text-red-500 cursor-pointer"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-3 border-t border-stone-100 dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1 text-[11px]">
              {(['uz', 'ru', 'en'] as SupportedLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1 rounded uppercase font-medium cursor-pointer ${
                    lang === code
                      ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              aria-label={t.themeToggle}
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-stone-50 dark:bg-zinc-800/60">
            <div className="min-w-0">
              <div className="text-xs font-medium truncate">
                {profile ? profile.displayName || profile.email : 'UI Preview'}
              </div>
              <div className="text-[10px] text-stone-500 dark:text-zinc-400">
                {profile ? profile.role : 'UNAUTHENTICATED'}
              </div>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="p-1.5 rounded-lg text-stone-500 hover:text-red-600 hover:bg-stone-200/70 dark:hover:bg-zinc-700 cursor-pointer"
              title={t.signOut}
              aria-label={t.signOut}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-14 px-4 flex items-center justify-between gap-3 border-b border-stone-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-sm shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-stone-600 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold truncate">
              {view === 'chat'
                ? t.chatNav
                : view === 'memory'
                  ? t.memoryNav
                  : view === 'knowledge'
                    ? t.knowledgeNav
                    : view === 'rag'
                      ? t.ragNav
                      : view === 'evaluations'
                        ? t.evaluationsNav
                        : view === 'workflows'
                          ? t.workflowsNav
                          : view === 'marketplace'
                            ? t.marketplaceNav
                            : view === 'analytics'
                              ? t.analyticsNav
                              : view === 'providers'
                          ? t.providersNav
                          : view === 'mcp'
                            ? t.mcpNav
                            : view === 'agents'
                              ? t.agentsNav
                              : view === 'approvals'
                                ? t.approvalsNav
                                : t.adminTitle}
            </div>
          </div>

          <span className="hidden sm:inline-flex text-[11px] font-medium px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300 shrink-0">
            {t.phaseBadge}
          </span>
        </header>

        {previewMode && (
          <div className="px-4 py-2 text-xs bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 shrink-0">
            {t.previewBanner}
          </div>
        )}

        {view === 'chat' ? (
          <ChatWorkspace
            fetchWithAuth={fetchWithAuth}
            previewMode={previewMode}
            onOpenAdmin={() => setView('providers')}
            onOpenMemory={() => setView('memory')}
            welcomeTitle={t.welcomeTitle}
            welcomeSubtitle={t.welcomeSubtitle}
            resetSignal={chatResetCounter}
            activeConversationId={activeConversationId}
            onConversationCreated={(id) => {
              setActiveConversationId(id);
              loadSidebarHistory();
            }}
          />
        ) : view === 'memory' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-4xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading Memory Center…
                  </div>
                }
              >
                <MemoryCenter fetchWithAuth={fetchWithAuth} previewMode={previewMode} />
              </Suspense>
            </div>
          </main>
        ) : view === 'knowledge' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-6xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading Knowledge Base Engine…
                  </div>
                }
              >
                <KnowledgeBaseCenter
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'rag' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-6xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading RAG 2.0 Workspace…
                  </div>
                }
              >
                <RagWorkspace
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'evaluations' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-6xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading AI Evaluation Center…
                  </div>
                }
              >
                <EvaluationCenter
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'workflows' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-7xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading Visual Workflow Studio…
                  </div>
                }
              >
                <WorkflowStudio
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'marketplace' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-7xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading Automation Marketplace…
                  </div>
                }
              >
                <MarketplaceCenter
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'analytics' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-7xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading Enterprise Analytics…
                  </div>
                }
              >
                <EnterpriseAnalyticsCenter
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'providers' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-5xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading AI Providers & Vault…
                  </div>
                }
              >
                <ProvidersControlCenter
                  fetchWithAuth={fetchWithAuth}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'mcp' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-5xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading MCP Control Center…
                  </div>
                }
              >
                <McpControlCenter
                  fetchWithAuth={fetchWithAuth}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'agents' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-6xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading AI Agents…
                  </div>
                }
              >
                <AgentControlCenter
                  fetchWithAuth={fetchWithAuth}
                  isSuperAdmin={isSuperAdmin}
                  dark={dark}
                />
              </Suspense>
            </div>
          </main>
        ) : view === 'approvals' ? (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-6xl mx-auto">
              <Suspense
                fallback={
                  <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
                    Loading Approval Workspace…
                  </div>
                }
              >
                <ApprovalInbox
                  fetchWithAuth={fetchWithAuth}
                  userRole={profile?.role ?? null}
                  isSuperAdmin={isSuperAdmin}
                  previewMode={previewMode}
                />
              </Suspense>
            </div>
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-5xl mx-auto space-y-6">
              <div className="space-y-1">
                <h1 className="text-xl font-semibold tracking-tight">{t.adminTitle}</h1>
                <p className="text-sm text-stone-500 dark:text-zinc-400">{t.adminSubtitle}</p>
              </div>

              {!isSuperAdmin && !previewMode && (
                <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300 flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>{t.adminDenied}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {adminModules.map((mod) => {
                  const isReady = mod.status === 'foundation_ready';
                  return (
                    <div
                      key={mod.key}
                      className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-8 h-8 rounded-lg bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-300 flex items-center justify-center shrink-0">
                          {getModuleIcon(mod.key)}
                        </div>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-md ${
                            isReady
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          {isReady ? t.statusFoundation : `${t.statusPlanned} · P${mod.phase}`}
                        </span>
                      </div>
                      <div className="text-sm font-medium">{t.modules[mod.key] || mod.key}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </main>
        )}
      </div>
    </div>
  );
};
