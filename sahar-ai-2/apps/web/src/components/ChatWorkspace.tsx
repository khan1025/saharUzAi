import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Square,
  Sparkles,
  AlertTriangle,
  GitBranch,
  Info,
  Paperclip,
  RotateCcw,
  Edit3,
  Check,
  X,
  Brain,
  FileText,
  Download,
} from 'lucide-react';
import type {
  AttachmentDto,
  ConversationSummaryDto,
  RoutingDecision,
  RoutingMode,
  UsageRecordDto,
} from '@sahar-ai/contracts';

interface AvailableProvider {
  slug: string;
  displayName: string;
  status: string;
  circuitState: string;
  selectedModelId: string | null;
  models: Array<{
    modelId: string;
    displayName: string;
  }>;
}

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  version?: number;
  routing?: RoutingDecision;
  usage?: UsageRecordDto;
  warnings?: string[];
  error?: string;
}

interface Props {
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  previewMode: boolean;
  onOpenAdmin: () => void;
  onOpenMemory: () => void;
  welcomeTitle: string;
  welcomeSubtitle: string;
  resetSignal: number;
  activeConversationId: string | null;
  onConversationCreated?: (id: string) => void;
}

const ROUTING_MODES: RoutingMode[] = [
  'auto',
  'manual',
  'cost',
  'speed',
  'quality',
  'capability',
  'fallback',
];

export const ChatWorkspace: React.FC<Props> = ({
  fetchWithAuth,
  previewMode,
  onOpenAdmin,
  onOpenMemory,
  welcomeTitle,
  welcomeSubtitle,
  resetSignal,
  activeConversationId,
  onConversationCreated,
}) => {
  const [providers, setProviders] = useState<AvailableProvider[]>([]);
  const [routingMode, setRoutingMode] = useState<RoutingMode>('auto');
  const [selectedProvider, setSelectedProvider] = useState<string>('');
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(activeConversationId);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<AttachmentDto[]>([]);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summary, setSummary] = useState<ConversationSummaryDto | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMessages([]);
    setSessionId(activeConversationId);
    setGlobalError(null);
    setSummary(null);
    abortRef.current?.abort();
    setStreaming(false);
  }, [resetSignal, activeConversationId]);

  useEffect(() => {
    if (previewMode || !activeConversationId) return;
    fetchWithAuth(`/api/v1/conversations/${activeConversationId}/messages`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.messages && Array.isArray(data.messages)) {
          setMessages(
            data.messages
              .filter((m: { role: string }) => m.role === 'user' || m.role === 'assistant')
              .map((m: { id: string; role: 'user' | 'assistant'; content: string; version: number }) => ({
                id: m.id,
                role: m.role,
                content: m.content,
                version: m.version,
              }))
          );
        }
      })
      .catch(() => {
        // Keep clean state
      });
  }, [activeConversationId, fetchWithAuth, previewMode]);

  useEffect(() => {
    if (previewMode) return;
    fetchWithAuth('/api/v1/providers/models/available')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.providers && Array.isArray(data.providers)) {
          setProviders(data.providers);
          if (data.providers.length > 0 && !selectedProvider) {
            const first = data.providers[0] as AvailableProvider;
            setSelectedProvider(first.slug);
            setSelectedModel(first.selectedModelId ?? first.models[0]?.modelId ?? '');
          }
        }
      })
      .catch(() => {
        // Leave honest empty state
      });
  }, [fetchWithAuth, previewMode, selectedProvider]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const activeProviderObj = providers.find((p) => p.slug === selectedProvider);

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (previewMode) {
      setGlobalError('Sign in to upload validated attachments.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result ?? '');
      const base64 = result.includes(',') ? result.split(',')[1]! : result;
      const res = await fetchWithAuth('/api/v1/attachments', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type || 'text/plain',
          contentBase64: base64,
          conversationId: activeConversationId ?? null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setGlobalError(data?.error?.message ?? 'Attachment rejected by security validation.');
        return;
      }
      if (data?.attachment) {
        setAttachments((prev) => [...prev, data.attachment as AttachmentDto]);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBranch = async (messageId: string) => {
    if (!activeConversationId) {
      setGlobalError('Branching requires a persisted PostgreSQL conversation.');
      return;
    }
    const res = await fetchWithAuth(`/api/v1/conversations/${activeConversationId}/branch`, {
      method: 'POST',
      body: JSON.stringify({ sourceMessageId: messageId, label: 'Branch' }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setGlobalError(data?.error?.message ?? 'Branch failed (requires PostgreSQL).');
      return;
    }
    if (data?.conversation?.id && onConversationCreated) {
      onConversationCreated(data.conversation.id);
    }
  };

  const handleSummarize = async () => {
    setSummaryOpen((v) => !v);
    if (!activeConversationId) return;
    const res = await fetchWithAuth(`/api/v1/conversations/${activeConversationId}/summarize`, {
      method: 'POST',
    });
    if (res.ok) {
      const d = await res.json();
      setSummary(d.summary ?? null);
    }
  };

  const handleExport = async (format: 'markdown' | 'json') => {
    if (!activeConversationId) return;
    const res = await fetchWithAuth(
      `/api/v1/conversations/${activeConversationId}/export?format=${format}`
    );
    if (!res.ok) {
      setGlobalError('Export requires PostgreSQL persistence.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conversation.${format === 'markdown' ? 'md' : 'json'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSend = async (customMessages?: UiMessage[]) => {
    const prompt = input.trim();
    if (!customMessages && (!prompt || streaming)) return;

    if (previewMode) {
      setGlobalError('Sign in with Firebase and configure at least one provider API key in Control Center to send real messages.');
      return;
    }

    setGlobalError(null);
    if (!customMessages) setInput('');

    const assistantId = crypto.randomUUID();
    const baseHistory = customMessages
      ? customMessages
      : [
          ...messages,
          { id: crypto.randomUUID(), role: 'user' as const, content: prompt },
        ];

    const assistantMsg: UiMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      warnings: [],
    };

    const historyPayload = baseHistory.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages([...baseHistory, assistantMsg]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetchWithAuth('/api/v1/chat/stream', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          sessionId: sessionId ?? undefined,
          messages: historyPayload,
          routingMode,
          provider: selectedProvider || null,
          model: selectedModel || null,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => null);
        const msg = errJson?.error?.message ?? `Request failed (HTTP ${res.status})`;
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, error: msg } : m))
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
            continue;
          }
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) continue;

          try {
            const payload = JSON.parse(payloadStr) as Record<string, unknown>;
            if (currentEvent === 'routing') {
              if (typeof payload.sessionId === 'string') setSessionId(payload.sessionId);
              const decision = payload.decision as RoutingDecision | undefined;
              if (decision) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === assistantId ? { ...m, routing: decision } : m))
                );
              }
            } else if (currentEvent === 'text_delta' && typeof payload.text === 'string') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + payload.text } : m
                )
              );
            } else if (currentEvent === 'warning' && typeof payload.message === 'string') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, warnings: [...(m.warnings ?? []), String(payload.message)] }
                    : m
                )
              );
            } else if (currentEvent === 'usage' && payload.usage) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, usage: payload.usage as UsageRecordDto } : m
                )
              );
            } else if (currentEvent === 'error') {
              const errObj = payload.error as { message?: string } | undefined;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, error: errObj?.message ?? 'Provider stream error' }
                    : m
                )
              );
            }
          } catch {
            // Skip malformed SSE frame
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, error: err instanceof Error ? err.message : 'Streaming failed' }
              : m
          )
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRegenerate = (index: number) => {
    const trimmed = messages.slice(0, index);
    if (trimmed.length === 0) return;
    handleSend(trimmed);
  };

  const handleSaveEdit = async (msg: UiMessage, index: number) => {
    const updatedText = editDraft.trim();
    if (!updatedText) return;
    if (activeConversationId) {
      await fetchWithAuth(`/api/v1/conversations/${activeConversationId}/messages/${msg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: updatedText }),
      }).catch(() => {});
    }
    const updated = messages.slice(0, index + 1).map((m, i) =>
      i === index ? { ...m, content: updatedText, version: (m.version ?? 1) + 1 } : m
    );
    setEditingId(null);
    setEditDraft('');
    if (msg.role === 'user') {
      handleSend(updated);
    } else {
      setMessages(updated);
    }
  };

  return (
    <main className="flex-1 flex flex-col max-w-4xl w-full mx-auto px-4 py-4 min-h-0">
      {/* Routing + Context Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200 dark:border-zinc-800 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-stone-500 dark:text-zinc-400">
            <GitBranch className="w-3.5 h-3.5" />
            <select
              value={routingMode}
              onChange={(e) => setRoutingMode(e.target.value as RoutingMode)}
              className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-stone-800 dark:text-zinc-200 text-xs"
            >
              {ROUTING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  mode: {mode}
                </option>
              ))}
            </select>
          </label>

          {providers.length > 0 ? (
            <>
              <select
                value={selectedProvider}
                onChange={(e) => {
                  const nextSlug = e.target.value;
                  setSelectedProvider(nextSlug);
                  const found = providers.find((p) => p.slug === nextSlug);
                  setSelectedModel(found?.selectedModelId ?? found?.models[0]?.modelId ?? '');
                }}
                className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="">Router auto-select</option>
                {providers.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.displayName} ({p.status})
                  </option>
                ))}
              </select>

              {activeProviderObj && activeProviderObj.models.length > 0 && (
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs max-w-[200px]"
                >
                  {activeProviderObj.models.map((m) => (
                    <option key={m.modelId} value={m.modelId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-[11px] text-amber-700 dark:text-amber-300 inline-flex items-center gap-1 hover:underline cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              No active API keys
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenMemory}
            className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] inline-flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Brain className="w-3 h-3" />
            Memory
          </button>
          {activeConversationId && (
            <>
              <button
                type="button"
                onClick={handleSummarize}
                className="px-2 py-1 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] inline-flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <FileText className="w-3 h-3" />
                Summary
              </button>
              <button
                type="button"
                onClick={() => handleExport('markdown')}
                title="Export Markdown"
                className="p-1 rounded-lg border border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Download className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Optional Smart Summary Panel */}
      {summaryOpen && summary && (
        <div className="mt-2 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 text-[11px] space-y-1">
          <div className="font-semibold">Conversation Summary (Reference Only)</div>
          {summary.shortTermSummary && <div>Short: {summary.shortTermSummary}</div>}
          {summary.currentTaskState && <div>Task: {summary.currentTaskState}</div>}
          {summary.importantDecisions.length > 0 && (
            <div>Decisions: {summary.importantDecisions.join(' · ')}</div>
          )}
          {summary.unresolvedQuestions.length > 0 && (
            <div>Open questions: {summary.unresolvedQuestions.join(' · ')}</div>
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center space-y-4">
            <div className="w-11 h-11 rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-stone-700 dark:text-zinc-200" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h1 className="text-xl font-semibold tracking-tight">{welcomeTitle}</h1>
              <p className="text-xs text-stone-500 dark:text-zinc-400 leading-relaxed">
                {welcomeSubtitle}
              </p>
            </div>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={m.id}
              className={`group flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              {editingId === m.id ? (
                <div className="w-full max-w-[85%] flex items-center gap-1.5">
                  <input
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveEdit(m, idx)}
                    className="p-2 rounded-xl bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="p-2 rounded-xl border border-stone-200 dark:border-zinc-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800'
                  }`}
                >
                  {m.content || (m.error ? '' : streaming ? '…' : '')}
                  {m.error && (
                    <div className="text-xs text-red-600 dark:text-red-400 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{m.error}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Message Actions */}
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-stone-400 dark:text-zinc-500">
                {m.version && m.version > 1 && <span>v{m.version}</span>}
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(m.id);
                    setEditDraft(m.content);
                  }}
                  className="inline-flex items-center gap-0.5 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
                {m.role === 'assistant' && !streaming && (
                  <button
                    type="button"
                    onClick={() => handleRegenerate(idx)}
                    className="inline-flex items-center gap-0.5 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> {m.error ? 'Retry' : 'Regenerate'}
                  </button>
                )}
                {activeConversationId && (
                  <button
                    type="button"
                    onClick={() => handleBranch(m.id)}
                    className="inline-flex items-center gap-0.5 hover:text-stone-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <GitBranch className="w-3 h-3" /> Branch
                  </button>
                )}
                {m.routing && (
                  <span className="font-mono">
                    {m.routing.selectedProvider}/{m.routing.selectedModel} ({m.routing.mode}
                    {m.routing.switchedFromPrimary ? ', fallback' : ''})
                  </span>
                )}
                {m.usage && (
                  <span className="font-mono">
                    · {m.usage.inputTokens ?? '—'}/{m.usage.outputTokens ?? '—'} tok · {m.usage.durationMs}ms
                  </span>
                )}
              </div>

              {m.role === 'assistant' && m.warnings && m.warnings.length > 0 && (
                <div className="mt-1 text-[10px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  <span>{m.warnings.join(' ')}</span>
                </div>
              )}
            </div>
          ))
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Attachment chips */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {attachments.map((att) => (
            <span
              key={att.id}
              className="text-[10px] px-2 py-1 rounded-md bg-stone-100 dark:bg-zinc-800 inline-flex items-center gap-1"
            >
              <Paperclip className="w-3 h-3" />
              {att.filename} ({att.scanStatus})
            </span>
          ))}
        </div>
      )}

      {globalError && (
        <div className="mb-2 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          {globalError}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="rounded-2xl border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2 flex items-center gap-2 shadow-sm"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".pdf,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp,.gif"
          onChange={handleUploadAttachment}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach validated file"
          className="p-2 rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Message SAHAR AI 2.0…"
          className="flex-1 bg-transparent px-2 py-2 text-sm focus:outline-none"
        />
        {streaming ? (
          <button
            type="button"
            onClick={handleStop}
            className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="px-3 py-2 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        )}
      </form>
    </main>
  );
};
