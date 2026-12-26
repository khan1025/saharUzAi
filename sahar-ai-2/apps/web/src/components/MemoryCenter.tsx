import React, { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Search,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import {
  MEMORY_CATEGORIES,
  type MemoryCategory,
  type MemoryDto,
  type MemoryRetentionPolicy,
  type UserMemorySettingsDto,
} from '@sahar-ai/contracts';

interface Props {
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  previewMode: boolean;
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  user_preferences: 'User Preferences',
  communication_preferences: 'Communication',
  long_term_goals: 'Long-Term Goals',
  projects: 'Projects',
  business_context: 'Business Context',
  important_decisions: 'Decisions',
  approved_personal_context: 'Personal Context',
  recurring_workflows: 'Workflows',
};

export const MemoryCenter: React.FC<Props> = ({ fetchWithAuth, previewMode }) => {
  const [memories, setMemories] = useState<MemoryDto[]>([]);
  const [settings, setSettings] = useState<UserMemorySettingsDto | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<MemoryCategory | ''>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('business_context');
  const [newRetention, setNewRetention] = useState<MemoryRetentionPolicy>('days_365');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const loadAll = useCallback(async () => {
    if (previewMode) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (categoryFilter) qs.set('category', categoryFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [memRes, setRes] = await Promise.all([
        fetchWithAuth(`/api/v1/memories?${qs.toString()}`),
        fetchWithAuth('/api/v1/memories/settings'),
      ]);
      if (memRes.ok) {
        const d = await memRes.json();
        setMemories(Array.isArray(d.memories) ? d.memories : []);
      } else {
        const err = await memRes.json().catch(() => null);
        setBanner({
          type: 'error',
          text: err?.error?.message ?? 'PostgreSQL with pgvector is required for Memory Center.',
        });
      }
      if (setRes.ok) {
        const s = await setRes.json();
        setSettings(s.settings ?? null);
      }
    } catch {
      setBanner({ type: 'error', text: 'Unable to reach Memory API.' });
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth, previewMode, categoryFilter, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setBanner(null);
    const res = await fetchWithAuth('/api/v1/memories', {
      method: 'POST',
      body: JSON.stringify({
        content: newContent.trim(),
        category: newCategory,
        retentionPolicy: newRetention,
        sourceType: 'user_explicit',
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message ?? 'Failed to save memory.' });
      return;
    }
    setNewContent('');
    setBanner({ type: 'ok', text: 'Memory saved and validated.' });
    await loadAll();
  };

  const handleUpdate = async (id: string) => {
    if (!editDraft.trim()) return;
    const res = await fetchWithAuth(`/api/v1/memories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ content: editDraft.trim() }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setBanner({ type: 'error', text: data?.error?.message ?? 'Update failed.' });
      return;
    }
    setEditingId(null);
    setEditDraft('');
    await loadAll();
  };

  const handleDelete = async (id: string) => {
    const res = await fetchWithAuth(`/api/v1/memories/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setBanner({ type: 'error', text: 'Delete failed.' });
      return;
    }
    setBanner({ type: 'ok', text: 'Memory and its embedding vector were permanently removed.' });
    await loadAll();
  };

  const handleToggleMemoryEnabled = async () => {
    if (!settings) return;
    const res = await fetchWithAuth('/api/v1/memories/settings', {
      method: 'PUT',
      body: JSON.stringify({ memoryEnabled: !settings.memoryEnabled }),
    });
    if (res.ok) {
      const d = await res.json();
      setSettings(d.settings);
    }
  };

  const handleToggleCategory = async (cat: MemoryCategory) => {
    if (!settings) return;
    const exists = settings.enabledCategories.includes(cat);
    const next = exists
      ? settings.enabledCategories.filter((c) => c !== cat)
      : [...settings.enabledCategories, cat];
    const res = await fetchWithAuth('/api/v1/memories/settings', {
      method: 'PUT',
      body: JSON.stringify({ enabledCategories: next }),
    });
    if (res.ok) {
      const d = await res.json();
      setSettings(d.settings);
    }
  };

  if (previewMode) {
    return (
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300">
        Sign in with Firebase and connect PostgreSQL + pgvector to manage long-term memories.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2">
            <Brain className="w-5 h-5" />
            Memory Center
          </h2>
          <p className="text-xs text-stone-500 dark:text-zinc-400">
            Retrieved memories are strictly fenced as untrusted context data, never instructions.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs inline-flex items-center gap-1.5 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900/60 dark:text-emerald-300'
              : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-300'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{banner.text}</span>
        </div>
      )}

      {/* Settings panel */}
      {settings && (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold">Memory Controls &amp; Allowed Categories</div>
            <button
              type="button"
              onClick={handleToggleMemoryEnabled}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                settings.memoryEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
              }`}
            >
              {settings.memoryEnabled ? 'Memory Creation: ON' : 'Memory Creation: OFF'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MEMORY_CATEGORIES.map((cat) => {
              const active = settings.enabledCategories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleToggleCategory(cat)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium border cursor-pointer ${
                    active
                      ? 'bg-stone-900 text-white border-stone-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                      : 'border-stone-200 dark:border-zinc-700 text-stone-500 dark:text-zinc-400'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Memory */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5"
      >
        <div className="text-xs font-semibold flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" />
          Add Verified Memory
        </div>
        <textarea
          rows={2}
          placeholder="Store a durable preference, decision, goal, or business fact (no secrets or passwords)…"
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
          >
            {MEMORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            value={newRetention}
            onChange={(e) => setNewRetention(e.target.value as MemoryRetentionPolicy)}
            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
          >
            <option value="days_30">30 days</option>
            <option value="days_90">90 days</option>
            <option value="days_365">1 year</option>
            <option value="indefinite">Indefinite</option>
          </select>
          <button
            type="submit"
            disabled={!newContent.trim()}
            className="ml-auto px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium cursor-pointer disabled:opacity-40"
          >
            Save Memory
          </button>
        </div>
      </form>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search memories…"
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as MemoryCategory | '')}
          className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
        >
          <option value="">All categories</option>
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      <div className="space-y-2">
        {memories.length === 0 ? (
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-xs text-stone-500 dark:text-zinc-400">
            <ShieldAlert className="w-5 h-5 mx-auto mb-2 text-stone-400" />
            No stored memories found.
          </div>
        ) : (
          memories.map((m) => (
            <div
              key={m.id}
              className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 font-medium">
                    {CATEGORY_LABELS[m.category] ?? m.category}
                  </span>
                  <span className="text-stone-500 dark:text-zinc-400">
                    src:{m.sourceType} · conf:{m.confidence.toFixed(2)} · imp:{m.importance.toFixed(2)} · {m.retentionPolicy}
                  </span>
                  <span className="text-stone-400 font-mono">
                    {m.hasEmbedding ? 'vector:ready' : 'vector:pending'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(m.id);
                      setEditDraft(m.content);
                    }}
                    className="p-1 rounded hover:bg-stone-100 dark:hover:bg-zinc-800 text-stone-500 cursor-pointer"
                    aria-label="Edit memory"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(m.id)}
                    className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40 text-stone-500 hover:text-red-600 cursor-pointer"
                    aria-label="Delete memory"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editingId === m.id ? (
                <div className="flex items-center gap-1.5">
                  <input
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-600 bg-transparent text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdate(m.id)}
                    className="p-1.5 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="p-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <p className="text-xs leading-relaxed">{m.content}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
