import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Database,
  FileText,
  History,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  KnowledgeBaseRecord,
  PlatformRole,
  RagAnswerMode,
  RagCitationResolution,
  RagExtendedCitation,
  RagMode,
  RagQueryResponse,
  RagRetrievalLogRecord,
  RagSearchResponse,
} from '@sahar-ai/contracts';

interface RagWorkspaceProps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type WorkspaceTab = 'ask' | 'diagnostics';
type ExecutionMode = 'query' | 'search';

function renderAnswerWithCitations(
  text: string,
  citations: RagExtendedCitation[],
  onInspect: (citation: RagExtendedCitation) => void
): React.ReactNode {
  const byHandle = new Map(citations.map((c) => [c.handle.toLowerCase(), c]));
  const parts = text.split(/(\[cite:\d+\]|\[INFERENCE\])/gi);

  return parts.map((part, idx) => {
    const lower = part.toLowerCase();
    if (lower === '[inference]') {
      return (
        <span
          key={idx}
          className="inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 align-middle"
        >
          INFERENCE
        </span>
      );
    }
    const cite = byHandle.get(lower);
    if (cite) {
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onInspect(cite)}
          title={`${cite.title}${cite.pageNumber !== null ? ` · p.${cite.pageNumber}` : ''}`}
          className="inline-flex items-center mx-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-stone-200 hover:bg-stone-300 text-stone-900 dark:bg-zinc-700 dark:hover:bg-zinc-600 dark:text-zinc-100 cursor-pointer align-baseline transition-colors"
        >
          {cite.handle}
        </button>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const RagWorkspace: React.FC<RagWorkspaceProps> = ({
  fetchWithAuth,
  userRole,
  isSuperAdmin,
  previewMode,
}) => {
  const canViewDiagnostics =
    isSuperAdmin || userRole === 'SUPER_ADMIN' || userRole === 'ADMIN' || userRole === 'ANALYST';

  const [tab, setTab] = useState<WorkspaceTab>('ask');
  const [bases, setBases] = useState<KnowledgeBaseRecord[]>([]);
  const [basesLoading, setBasesLoading] = useState(false);
  const [basesError, setBasesError] = useState<string | null>(null);
  const [selectedKbIds, setSelectedKbIds] = useState<string[]>([]);

  const [query, setQuery] = useState('');
  const [execMode, setExecMode] = useState<ExecutionMode>('query');
  const [retrievalMode, setRetrievalMode] = useState<RagMode>('hybrid');
  const [answerMode, setAnswerMode] = useState<RagAnswerMode>('strict');
  const [topK, setTopK] = useState(6);
  const [requireSemantic, setRequireSemantic] = useState(true);

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<RagQueryResponse | null>(null);
  const [searchResult, setSearchResult] = useState<RagSearchResponse | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<-1 | 1 | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [inspectedCitation, setInspectedCitation] = useState<RagExtendedCitation | null>(null);
  const [resolvedExcerpt, setResolvedExcerpt] = useState<RagCitationResolution | null>(null);
  const [excerptLoading, setExcerptLoading] = useState(false);
  const [excerptError, setExcerptError] = useState<string | null>(null);

  const [logs, setLogs] = useState<RagRetrievalLogRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadBases = useCallback(async () => {
    if (previewMode) return;
    setBasesLoading(true);
    setBasesError(null);
    try {
      const res = await fetchWithAuth('/api/v1/knowledge/bases');
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setBasesError(d?.error?.message || `Failed to load knowledge bases (${res.status})`);
        return;
      }
      const data = await res.json();
      const rows = Array.isArray(data?.data) ? (data.data as KnowledgeBaseRecord[]) : [];
      setBases(rows);
    } catch (err) {
      setBasesError(err instanceof Error ? err.message : 'Unable to reach Knowledge Base API.');
    } finally {
      setBasesLoading(false);
    }
  }, [fetchWithAuth, previewMode]);

  const loadLogs = useCallback(async () => {
    if (previewMode || !canViewDiagnostics) return;
    setLogsLoading(true);
    setLogsError(null);
    try {
      const res = await fetchWithAuth('/api/v1/rag/logs?limit=30');
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setLogsError(d?.error?.message || `Failed to load retrieval logs (${res.status})`);
        return;
      }
      const data = await res.json();
      setLogs(Array.isArray(data?.data) ? (data.data as RagRetrievalLogRecord[]) : []);
    } catch (err) {
      setLogsError(err instanceof Error ? err.message : 'Unable to load retrieval logs.');
    } finally {
      setLogsLoading(false);
    }
  }, [fetchWithAuth, previewMode, canViewDiagnostics]);

  useEffect(() => {
    loadBases();
  }, [loadBases]);

  useEffect(() => {
    if (tab === 'diagnostics') {
      loadLogs();
    }
  }, [tab, loadLogs]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const toggleKb = (kbId: string) => {
    setSelectedKbIds((prev) =>
      prev.includes(kbId) ? prev.filter((id) => id !== kbId) : [...prev, kbId]
    );
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRunError('Enter at least 2 characters to run RAG retrieval.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setRunError(null);
    setFeedbackSent(null);
    setFeedbackError(null);
    setInspectedCitation(null);
    setResolvedExcerpt(null);

    try {
      const endpoint = execMode === 'query' ? '/api/v1/rag/query' : '/api/v1/rag/search';
      const payload = {
        query: trimmed,
        ...(selectedKbIds.length > 0 ? { kbIds: selectedKbIds } : {}),
        topK,
        mode: retrievalMode,
        requireSemantic,
        ...(execMode === 'query' ? { answerMode, routingMode: 'auto' } : {}),
      };

      const res = await fetchWithAuth(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setRunError(
          data?.error?.message || `RAG request failed with status ${res.status}.`
        );
        return;
      }

      if (execMode === 'query') {
        setQueryResult(data as RagQueryResponse);
        setSearchResult(null);
      } else {
        setSearchResult(data as RagSearchResponse);
        setQueryResult(null);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        setRunError('Request cancelled.');
      } else {
        setRunError(err instanceof Error ? err.message : 'RAG request failed.');
      }
    } finally {
      setRunning(false);
    }
  };

  const handleInspectCitation = async (citation: RagExtendedCitation) => {
    setInspectedCitation(citation);
    setResolvedExcerpt(null);
    setExcerptError(null);
    if (previewMode) return;

    setExcerptLoading(true);
    try {
      const res = await fetchWithAuth(`/api/v1/rag/citations/${citation.chunkId}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setExcerptError(data?.error?.message || `Unable to load citation (${res.status}).`);
        return;
      }
      setResolvedExcerpt(data?.citation as RagCitationResolution);
    } catch (err) {
      setExcerptError(err instanceof Error ? err.message : 'Failed to load citation excerpt.');
    } finally {
      setExcerptLoading(false);
    }
  };

  const activeLogId = queryResult?.retrievalLogId ?? searchResult?.retrievalLogId ?? null;
  const activeCitations = useMemo<RagExtendedCitation[]>(
    () => queryResult?.citations ?? searchResult?.citations ?? [],
    [queryResult, searchResult]
  );
  const activeDiagnostics = queryResult?.diagnostics ?? searchResult?.diagnostics ?? null;
  const isInsufficient =
    queryResult?.insufficientEvidence ?? searchResult?.insufficientEvidence ?? false;
  const activeDegraded = queryResult?.degradedMode ?? searchResult?.degradedMode ?? null;

  const handleFeedback = async (rating: -1 | 1) => {
    if (!activeLogId || feedbackSent !== null || previewMode) return;
    setFeedbackError(null);
    try {
      const res = await fetchWithAuth('/api/v1/rag/feedback', {
        method: 'POST',
        body: JSON.stringify({ retrievalLogId: activeLogId, rating }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setFeedbackError(d?.error?.message || 'Failed to record feedback.');
        return;
      }
      setFeedbackSent(rating);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to record feedback.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Sparkles className="w-5 h-5" />
            <span>RAG 2.0 Grounded Workspace</span>
          </h1>
          <p className="text-sm text-stone-500 dark:text-zinc-400">
            ACL-pre-filtered hybrid retrieval (pgvector + FTS RRF), prompt-injection fencing, and verifiable citations.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-stone-200 dark:border-zinc-800 p-1 bg-white dark:bg-zinc-900 shrink-0">
          <button
            type="button"
            onClick={() => setTab('ask')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              tab === 'ask'
                ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
            }`}
          >
            Ask & Retrieve
          </button>
          {canViewDiagnostics && (
            <button
              type="button"
              onClick={() => setTab('diagnostics')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                tab === 'diagnostics'
                  ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Diagnostics & Logs</span>
            </button>
          )}
        </div>
      </div>

      {previewMode && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Read-only UI preview mode — sign in and connect PostgreSQL + pgvector with an embedding provider to run live retrieval.
          </span>
        </div>
      )}

      {tab === 'ask' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Query & Scope Panel */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4 h-fit"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-stone-700 dark:text-zinc-300 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Authorized Knowledge Bases</span>
                </label>
                {selectedKbIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedKbIds([])}
                    className="text-[11px] text-stone-500 hover:text-stone-900 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    Clear ({selectedKbIds.length})
                  </button>
                )}
              </div>

              {basesLoading ? (
                <div className="text-xs text-stone-500 flex items-center gap-1.5 py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Loading bases…</span>
                </div>
              ) : basesError ? (
                <div className="text-xs text-red-600 dark:text-red-400 py-1">{basesError}</div>
              ) : bases.length === 0 ? (
                <div className="text-xs text-stone-500 dark:text-zinc-400 py-1">
                  {previewMode
                    ? 'Knowledge bases appear here when signed in.'
                    : 'No authorized knowledge bases found. Leave blank to search all permitted bases.'}
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {bases.map((kb) => {
                    const checked = selectedKbIds.includes(kb.id);
                    return (
                      <label
                        key={kb.id}
                        className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-stone-900 dark:border-zinc-200 bg-stone-50 dark:bg-zinc-800/80'
                            : 'border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-800/40'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleKb(kb.id)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{kb.name}</div>
                          <div className="text-[10px] text-stone-500 dark:text-zinc-400 truncate">
                            {kb.slug} · {kb.visibility} · {kb.embeddingDimensions}d
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rag-query-input"
                className="text-xs font-medium text-stone-700 dark:text-zinc-300"
              >
                Question or Search Query (UZ / RU / EN)
              </label>
              <textarea
                id="rag-query-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="Ask a question grounded in your indexed documents…"
                className="w-full rounded-xl border border-stone-200 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm resize-y"
              />
              <div className="text-[10px] text-stone-400 text-right">{query.length}/2000</div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-stone-500 dark:text-zinc-400">Pipeline</span>
                <select
                  value={execMode}
                  onChange={(e) => setExecMode(e.target.value as ExecutionMode)}
                  className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5"
                >
                  <option value="query">Grounded Answer</option>
                  <option value="search">Retrieval Only</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-stone-500 dark:text-zinc-400">Retrieval Mode</span>
                <select
                  value={retrievalMode}
                  onChange={(e) => setRetrievalMode(e.target.value as RagMode)}
                  className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5"
                >
                  <option value="hybrid">Hybrid (RRF)</option>
                  <option value="semantic">Semantic (pgvector)</option>
                  <option value="lexical">Lexical (FTS simple)</option>
                </select>
              </label>

              {execMode === 'query' && (
                <label className="space-y-1">
                  <span className="text-stone-500 dark:text-zinc-400">Answer Mode</span>
                  <select
                    value={answerMode}
                    onChange={(e) => setAnswerMode(e.target.value as RagAnswerMode)}
                    className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5"
                  >
                    <option value="strict">Strict Grounded</option>
                    <option value="labeled_inference">Labeled Inference</option>
                  </select>
                </label>
              )}

              <label className="space-y-1">
                <span className="text-stone-500 dark:text-zinc-400">Top K (1–20)</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={topK}
                  onChange={(e) => setTopK(Math.min(20, Math.max(1, Number(e.target.value) || 6)))}
                  className="w-full rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent px-2.5 py-1.5"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-stone-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={requireSemantic}
                onChange={(e) => setRequireSemantic(e.target.checked)}
              />
              <span>Require semantic embedding (fail closed if unavailable)</span>
            </label>

            {runError && (
              <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                {runError}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={running || previewMode}
                className="flex-1 py-2.5 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {running ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Retrieving…</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>{execMode === 'query' ? 'Run Grounded Answer' : 'Search Evidence'}</span>
                  </>
                )}
              </button>
              {running && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="py-2.5 px-3 rounded-xl border border-stone-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:bg-stone-100 dark:hover:bg-zinc-800"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              )}
            </div>
          </form>

          {/* Right Results & Citation Evidence Panel */}
          <div className="lg:col-span-7 space-y-4">
            {!queryResult && !searchResult && !running && (
              <div className="rounded-xl border border-dashed border-stone-300 dark:border-zinc-700 p-10 text-center space-y-2">
                <Database className="w-6 h-6 mx-auto text-stone-400" />
                <p className="text-sm font-medium text-stone-700 dark:text-zinc-300">
                  No retrieval executed yet
                </p>
                <p className="text-xs text-stone-500 dark:text-zinc-400">
                  Submit a query to inspect grounded answers separately from raw source citations.
                </p>
              </div>
            )}

            {activeDegraded === 'lexical_only' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Degraded Mode: Semantic embeddings unavailable — lexical FTS-only ranking applied.</span>
              </div>
            )}

            {activeDiagnostics && (
              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-stone-600 dark:text-zinc-400">
                <span>
                  Backend: <strong className="text-stone-900 dark:text-zinc-100">{activeDiagnostics.backend}</strong>
                </span>
                <span>
                  Semantic: <strong className="text-stone-900 dark:text-zinc-100">{activeDiagnostics.semanticCount}</strong>
                </span>
                <span>
                  Lexical: <strong className="text-stone-900 dark:text-zinc-100">{activeDiagnostics.lexicalCount}</strong>
                </span>
                <span>
                  Returned: <strong className="text-stone-900 dark:text-zinc-100">{activeDiagnostics.returnedCount}</strong>
                </span>
                <span>
                  Tokens: <strong className="text-stone-900 dark:text-zinc-100">{activeDiagnostics.contextTokenEstimate}/{activeDiagnostics.tokenBudget}</strong>
                </span>
                <span>
                  Total: <strong className="text-stone-900 dark:text-zinc-100">{activeDiagnostics.timingMs.totalMs}ms</strong>
                </span>
              </div>
            )}

            {/* Visually separated AI Answer Section */}
            {queryResult && (
              <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 dark:border-zinc-800 pb-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Sparkles className="w-4 h-4" />
                    <span>AI Grounded Answer</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    {queryResult.grounded ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Verified Citations</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-medium">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{queryResult.insufficientEvidence ? 'Insufficient Evidence' : 'Unverified'}</span>
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                      {queryResult.answerMode}
                    </span>
                  </div>
                </div>

                {queryResult.insufficientEvidence && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                    The authorized knowledge bases did not meet the evidence threshold. Generation was skipped to avoid unverified claims.
                  </div>
                )}

                <div className="text-sm leading-relaxed text-stone-800 dark:text-zinc-100 whitespace-pre-wrap">
                  {renderAnswerWithCitations(
                    queryResult.answer,
                    queryResult.citations,
                    handleInspectCitation
                  )}
                </div>

                {queryResult.rejectedCitationHandles.length > 0 && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    Rejected unverified citation references: {queryResult.rejectedCitationHandles.join(', ')}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-zinc-800">
                  <div className="text-[11px] text-stone-500 dark:text-zinc-400">
                    {queryResult.provider
                      ? `${queryResult.provider.providerSlug} / ${queryResult.provider.modelId}`
                      : 'No model invoked'}
                  </div>
                  {activeLogId && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-stone-500">Helpful?</span>
                      <button
                        type="button"
                        disabled={feedbackSent !== null}
                        onClick={() => handleFeedback(1)}
                        className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                          feedbackSent === 1
                            ? 'border-emerald-500 text-emerald-600'
                            : 'border-stone-200 dark:border-zinc-700 text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800'
                        }`}
                        aria-label="Helpful"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={feedbackSent !== null}
                        onClick={() => handleFeedback(-1)}
                        className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                          feedbackSent === -1
                            ? 'border-red-500 text-red-600'
                            : 'border-stone-200 dark:border-zinc-700 text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800'
                        }`}
                        aria-label="Not helpful"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                {feedbackError && (
                  <div className="text-[11px] text-red-600 dark:text-red-400">{feedbackError}</div>
                )}
              </section>
            )}

            {/* Visually separated Source Evidence Section */}
            {activeCitations.length > 0 && (
              <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-900/60 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-stone-200 dark:border-zinc-800 pb-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-zinc-200">
                    <FileText className="w-4 h-4" />
                    <span>Retrieved Source Evidence ({activeCitations.length})</span>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider text-stone-500">
                    Untrusted Data Fence
                  </span>
                </div>

                <div className="space-y-2.5">
                  {activeCitations.map((c) => (
                    <button
                      key={c.chunkId}
                      type="button"
                      onClick={() => handleInspectCitation(c)}
                      className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                        inspectedCitation?.chunkId === c.chunkId
                          ? 'border-stone-900 dark:border-zinc-200 bg-white dark:bg-zinc-900'
                          : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 hover:border-stone-400 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                            <span className="px-1.5 py-0.5 rounded bg-stone-200 dark:bg-zinc-700 text-[10px] font-semibold">
                              {c.handle}
                            </span>
                            <span className="truncate">{c.title}</span>
                            {c.injectionWarning && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 text-[10px]">
                                <ShieldAlert className="w-3 h-3" />
                                <span>Injection Flag</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-stone-500 dark:text-zinc-400">
                            {c.retrievalMethod} · score {c.score.toFixed(3)} · RRF {c.rrfScore.toFixed(4)}
                            {c.pageNumber !== null ? ` · p.${c.pageNumber}` : ''}
                            {c.headingPath ? ` · ${c.headingPath}` : ''}
                            {c.sheetRange ? ` · ${c.sheetRange}` : ''}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-stone-400 shrink-0" />
                      </div>
                      <p className="mt-2 text-xs text-stone-600 dark:text-zinc-300 line-clamp-2">
                        {c.snippet}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {isInsufficient && activeCitations.length === 0 && !queryResult && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300">
                No matching chunks met the access control and relevance threshold.
              </div>
            )}

            {/* Source Excerpt Viewer */}
            {inspectedCitation && (
              <section className="rounded-xl border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-stone-100 dark:border-zinc-800 pb-2">
                  <div>
                    <div className="text-xs font-semibold">
                      Source Excerpt · {inspectedCitation.handle} · {inspectedCitation.title}
                    </div>
                    <div className="text-[10px] text-stone-500 dark:text-zinc-400">
                      doc {inspectedCitation.documentId} · chunk {inspectedCitation.chunkId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedCitation(null);
                      setResolvedExcerpt(null);
                    }}
                    className="p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 text-stone-500 cursor-pointer"
                    aria-label="Close excerpt"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {excerptLoading ? (
                  <div className="text-xs text-stone-500 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying access and loading excerpt…</span>
                  </div>
                ) : excerptError ? (
                  <div className="text-xs text-red-600 dark:text-red-400">{excerptError}</div>
                ) : resolvedExcerpt ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-stone-500 dark:text-zinc-400">
                      <span>MIME: {resolvedExcerpt.mimeType}</span>
                      {resolvedExcerpt.versionNumber !== null && (
                        <span>Version: v{resolvedExcerpt.versionNumber}</span>
                      )}
                      {resolvedExcerpt.pageNumber !== null && (
                        <span>Page: {resolvedExcerpt.pageNumber}</span>
                      )}
                      {resolvedExcerpt.headingPath && (
                        <span>Section: {resolvedExcerpt.headingPath}</span>
                      )}
                      {resolvedExcerpt.sheetRange && (
                        <span>Sheet: {resolvedExcerpt.sheetRange}</span>
                      )}
                      <span>Chunk #{resolvedExcerpt.chunkIndex}</span>
                    </div>
                    {resolvedExcerpt.injectionWarning && (
                      <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-2 text-[11px] text-red-700 dark:text-red-300">
                        Prompt-injection warning flagged ({resolvedExcerpt.injectionPatterns.join(', ')}). Content is treated strictly as untrusted data.
                      </div>
                    )}
                    <pre className="whitespace-pre-wrap break-words rounded-lg bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 p-3 text-xs text-stone-800 dark:text-zinc-200 font-sans leading-relaxed max-h-72 overflow-y-auto">
                      {resolvedExcerpt.content}
                    </pre>
                  </div>
                ) : null}
              </section>
            )}
          </div>
        </div>
      ) : (
        /* Admin Diagnostics & Logs Tab */
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Privacy-Safe Retrieval Diagnostics</h2>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                Stores query SHA-256 hashes only — zero raw queries, chunk bodies, or PII.
              </p>
            </div>
            <button
              type="button"
              onClick={loadLogs}
              disabled={logsLoading || previewMode}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
            >
              {logsLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {logsError && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
              {logsError}
            </div>
          )}

          {logs.length === 0 ? (
            <div className="text-xs text-stone-500 dark:text-zinc-400 py-6 text-center">
              {previewMode
                ? 'Diagnostics logs require authentication.'
                : 'No RAG retrieval logs recorded yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-zinc-800 text-[10px] uppercase tracking-wider text-stone-500">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Mode</th>
                    <th className="py-2 pr-3">Backend</th>
                    <th className="py-2 pr-3">S / L / Ret</th>
                    <th className="py-2 pr-3">Latency</th>
                    <th className="py-2 pr-3">Flags</th>
                    <th className="py-2 pr-3">Query SHA-256</th>
                    <th className="py-2">Feedback</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/70">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 whitespace-nowrap text-stone-500">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3">
                        {log.mode}
                        {log.answerMode ? ` · ${log.answerMode}` : ''}
                      </td>
                      <td className="py-2 pr-3 text-[11px]">{log.backend}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {log.semanticCount} / {log.lexicalCount} / {log.returnedCount}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{log.totalLatencyMs}ms</td>
                      <td className="py-2 pr-3 space-x-1">
                        {log.insufficientEvidence && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px]">
                            insufficient
                          </span>
                        )}
                        {log.degradedMode && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px]">
                            {log.degradedMode}
                          </span>
                        )}
                        {log.injectionWarningCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300 text-[10px]">
                            inj:{log.injectionWarningCount}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[10px] text-stone-500">
                        {log.querySha256.slice(0, 12)}…
                      </td>
                      <td className="py-2">
                        {log.feedbackRating === 1
                          ? '+1'
                          : log.feedbackRating === -1
                            ? '-1'
                            : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default RagWorkspace;
