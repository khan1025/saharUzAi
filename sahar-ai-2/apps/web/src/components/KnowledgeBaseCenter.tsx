import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Database,
  FileText,
  History,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  KnowledgeBaseMembershipRecord,
  KnowledgeBaseRecord,
  KnowledgeBaseStats,
  KnowledgeChunkRecord,
  KnowledgeDocumentRecord,
  KnowledgeDocumentStatus,
  KnowledgeDocumentVersionRecord,
  KnowledgeIngestionJobRecord,
  KnowledgeMembershipLevel,
  KnowledgeMembershipSubjectType,
  KnowledgeVisibility,
  PlatformRole,
} from '@sahar-ai/contracts';

interface KnowledgeBaseCenterProps {
  fetchWithAuth: (path: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type KbWithStats = KnowledgeBaseRecord & { stats: KnowledgeBaseStats };
type DetailTab = 'documents' | 'upload' | 'jobs' | 'members' | 'settings';

const STATUS_BADGE_STYLES: Record<KnowledgeDocumentStatus, string> = {
  uploaded: 'bg-stone-100 text-stone-700 dark:bg-zinc-800 dark:text-zinc-300',
  scanning: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  clean: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
  queued: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  processing: 'bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  indexing: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
  indexed: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  ready: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  rejected: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  quarantined: 'bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-200',
  failed: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  archived: 'bg-stone-100 text-stone-500 dark:bg-zinc-800 dark:text-zinc-400',
};

const ACCEPTED_TYPES =
  '.txt,.md,.json,.csv,.pdf,.docx,.xlsx,text/plain,text/markdown,application/json,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function makeIdempotencyKey(prefix = 'kb'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    return data?.error?.message || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

const KnowledgeBaseCenter: React.FC<KnowledgeBaseCenterProps> = ({
  fetchWithAuth,
  userRole,
  previewMode,
}) => {
  const [bases, setBases] = useState<KbWithStats[]>([]);
  const [loadingBases, setLoadingBases] = useState(false);
  const [basesError, setBasesError] = useState<string | null>(null);
  const [includeArchivedBases, setIncludeArchivedBases] = useState(false);

  const [selectedKbId, setSelectedKbId] = useState<string | null>(null);
  const [selectedKb, setSelectedKb] = useState<KnowledgeBaseRecord | null>(null);
  const [selectedStats, setSelectedStats] = useState<KnowledgeBaseStats | null>(null);
  const [effectivePerm, setEffectivePerm] = useState<KnowledgeMembershipLevel | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('documents');

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newVisibility, setNewVisibility] = useState<KnowledgeVisibility>('private');
  const [newChunkSize, setNewChunkSize] = useState(512);
  const [newChunkOverlap, setNewChunkOverlap] = useState(64);
  const [newRetentionDays, setNewRetentionDays] = useState('');

  const [documents, setDocuments] = useState<KnowledgeDocumentRecord[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [docStatusFilter, setDocStatusFilter] = useState<'all' | KnowledgeDocumentStatus>('all');
  const [includeArchivedDocs, setIncludeArchivedDocs] = useState(false);
  const [loadingDocs, setLoadingDocs] = useState(false);

  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocumentRecord | null>(null);
  const [docVersions, setDocVersions] = useState<KnowledgeDocumentVersionRecord[]>([]);
  const [docChunks, setDocChunks] = useState<KnowledgeChunkRecord[]>([]);
  const [chunkVersionFilter, setChunkVersionFilter] = useState('');
  const [injectionOnly, setInjectionOnly] = useState(false);
  const [loadingDocDetail, setLoadingDocDetail] = useState(false);

  const [jobs, setJobs] = useState<KnowledgeIngestionJobRecord[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);

  const [memberships, setMemberships] = useState<KnowledgeBaseMembershipRecord[]>([]);
  const [memberSubjectType, setMemberSubjectType] = useState<KnowledgeMembershipSubjectType>('user');
  const [memberSubjectId, setMemberSubjectId] = useState('');
  const [memberLevel, setMemberLevel] = useState<KnowledgeMembershipLevel>('reader');

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadStage, setUploadStage] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const canEdit =
    !previewMode &&
    (effectivePerm === 'editor' ||
      effectivePerm === 'manager' ||
      userRole === 'ADMIN' ||
      userRole === 'SUPER_ADMIN');
  const canManage =
    !previewMode &&
    (effectivePerm === 'manager' || userRole === 'ADMIN' || userRole === 'SUPER_ADMIN');

  const loadBases = useCallback(async () => {
    if (previewMode) return;
    setLoadingBases(true);
    setBasesError(null);
    setPermissionDenied(false);
    try {
      const res = await fetchWithAuth(
        `/api/v1/knowledge/bases${includeArchivedBases ? '?includeArchived=true' : ''}`
      );
      if (res.status === 403) {
        setPermissionDenied(true);
        return;
      }
      if (!res.ok) {
        setBasesError(await readErrorMessage(res));
        return;
      }
      const data = (await res.json()) as { bases?: KbWithStats[] };
      setBases(Array.isArray(data.bases) ? data.bases : []);
    } catch {
      setBasesError('Unable to reach knowledge base API.');
    } finally {
      setLoadingBases(false);
    }
  }, [fetchWithAuth, previewMode, includeArchivedBases]);

  useEffect(() => {
    void loadBases();
  }, [loadBases]);

  const loadKbDetail = useCallback(
    async (kbId: string) => {
      if (previewMode) return;
      setError(null);
      const res = await fetchWithAuth(`/api/v1/knowledge/bases/${kbId}`);
      if (res.status === 403) {
        setPermissionDenied(true);
        return;
      }
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      const data = (await res.json()) as {
        base: KnowledgeBaseRecord;
        stats: KnowledgeBaseStats;
        effectivePermission: KnowledgeMembershipLevel;
      };
      setSelectedKb(data.base);
      setSelectedStats(data.stats);
      setEffectivePerm(data.effectivePermission);
    },
    [fetchWithAuth, previewMode]
  );

  const loadDocuments = useCallback(
    async (kbId: string) => {
      if (previewMode) return;
      setLoadingDocs(true);
      try {
        const qs = new URLSearchParams();
        if (docStatusFilter !== 'all') qs.set('status', docStatusFilter);
        if (docSearch.trim()) qs.set('search', docSearch.trim());
        if (includeArchivedDocs) qs.set('includeArchived', 'true');
        const res = await fetchWithAuth(
          `/api/v1/knowledge/bases/${kbId}/documents${qs.toString() ? `?${qs.toString()}` : ''}`
        );
        if (!res.ok) {
          setError(await readErrorMessage(res));
          return;
        }
        const data = (await res.json()) as { documents?: KnowledgeDocumentRecord[] };
        setDocuments(Array.isArray(data.documents) ? data.documents : []);
      } finally {
        setLoadingDocs(false);
      }
    },
    [fetchWithAuth, previewMode, docStatusFilter, docSearch, includeArchivedDocs]
  );

  const loadJobs = useCallback(
    async (kbId: string) => {
      if (previewMode) return;
      setLoadingJobs(true);
      try {
        const res = await fetchWithAuth(`/api/v1/knowledge/jobs?kbId=${encodeURIComponent(kbId)}`);
        if (res.ok) {
          const data = (await res.json()) as { jobs?: KnowledgeIngestionJobRecord[] };
          setJobs(Array.isArray(data.jobs) ? data.jobs : []);
        }
      } finally {
        setLoadingJobs(false);
      }
    },
    [fetchWithAuth, previewMode]
  );

  const loadMemberships = useCallback(
    async (kbId: string) => {
      if (previewMode) return;
      const res = await fetchWithAuth(`/api/v1/knowledge/bases/${kbId}/memberships`);
      if (res.ok) {
        const data = (await res.json()) as { memberships?: KnowledgeBaseMembershipRecord[] };
        setMemberships(Array.isArray(data.memberships) ? data.memberships : []);
      }
    },
    [fetchWithAuth, previewMode]
  );

  const loadDocDetail = useCallback(
    async (docId: string, versionId?: string, onlyInjected?: boolean) => {
      if (previewMode) return;
      setLoadingDocDetail(true);
      try {
        const [dRes, cRes] = await Promise.all([
          fetchWithAuth(`/api/v1/knowledge/documents/${docId}`),
          fetchWithAuth(
            `/api/v1/knowledge/documents/${docId}/chunks?${new URLSearchParams({
              ...(versionId ? { versionId } : {}),
              ...(onlyInjected ? { injectionOnly: 'true' } : {}),
            }).toString()}`
          ),
        ]);
        if (dRes.ok) {
          const data = (await dRes.json()) as {
            document: KnowledgeDocumentRecord;
            versions: KnowledgeDocumentVersionRecord[];
          };
          setSelectedDoc(data.document);
          setDocVersions(Array.isArray(data.versions) ? data.versions : []);
        } else {
          setError(await readErrorMessage(dRes));
        }
        if (cRes.ok) {
          const cData = (await cRes.json()) as { chunks?: KnowledgeChunkRecord[] };
          setDocChunks(Array.isArray(cData.chunks) ? cData.chunks : []);
        }
      } finally {
        setLoadingDocDetail(false);
      }
    },
    [fetchWithAuth, previewMode]
  );

  useEffect(() => {
    if (!selectedKbId) return;
    void loadKbDetail(selectedKbId);
    void loadDocuments(selectedKbId);
    void loadJobs(selectedKbId);
  }, [selectedKbId, loadKbDetail, loadDocuments, loadJobs]);

  useEffect(() => {
    if (selectedKbId && activeTab === 'members' && canManage) {
      void loadMemberships(selectedKbId);
    }
  }, [selectedKbId, activeTab, canManage, loadMemberships]);

  const handleCreateBase = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth('/api/v1/knowledge/bases', {
        method: 'POST',
        headers: { 'Idempotency-Key': makeIdempotencyKey('kb-create') },
        body: JSON.stringify({
          slug: newSlug.trim().toLowerCase(),
          name: newName.trim(),
          description: newDescription.trim(),
          visibility: newVisibility,
          chunkSizeTokens: Number(newChunkSize),
          chunkOverlapTokens: Number(newChunkOverlap),
          retentionDays: newRetentionDays.trim() ? Number(newRetentionDays) : null,
        }),
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setShowCreateForm(false);
      setNewSlug('');
      setNewName('');
      setNewDescription('');
      setNewRetentionDays('');
      setNotice('Knowledge base created.');
      await loadBases();
    } finally {
      setBusy(false);
    }
  };

  const handleUploadAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId || !uploadFile) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    setUploadStage('Uploading attachment for malware scanning…');
    try {
      const base64 = await fileToBase64(uploadFile);
      const mimeType = uploadFile.type || 'text/plain';
      const attachRes = await fetchWithAuth('/api/v1/attachments', {
        method: 'POST',
        body: JSON.stringify({
          filename: uploadFile.name,
          mimeType,
          contentBase64: base64,
        }),
      });
      if (!attachRes.ok) {
        setError(await readErrorMessage(attachRes));
        setUploadStage(null);
        return;
      }
      const attachData = (await attachRes.json()) as {
        attachment?: { id: string; scanStatus?: string };
      };
      const attachmentId = attachData.attachment?.id;
      if (!attachmentId) {
        setError('Attachment upload succeeded without an ID.');
        setUploadStage(null);
        return;
      }
      if (attachData.attachment?.scanStatus !== 'clean') {
        setError(
          `File scan status is "${attachData.attachment?.scanStatus ?? 'unknown'}". Only clean files may enter ingestion.`
        );
        setUploadStage(null);
        return;
      }

      setUploadStage('File verified clean. Queuing document for ingestion…');
      const regRes = await fetchWithAuth(`/api/v1/knowledge/bases/${selectedKbId}/documents`, {
        method: 'POST',
        headers: { 'Idempotency-Key': makeIdempotencyKey('doc-reg') },
        body: JSON.stringify({
          attachmentId,
          title: uploadTitle.trim() || uploadFile.name,
        }),
      });
      if (!regRes.ok) {
        setError(await readErrorMessage(regRes));
        setUploadStage(null);
        return;
      }
      setUploadFile(null);
      setUploadTitle('');
      setUploadStage(null);
      setNotice('Document queued for ingestion (not yet indexed until pipeline completes).');
      await Promise.all([
        loadKbDetail(selectedKbId),
        loadDocuments(selectedKbId),
        loadJobs(selectedKbId),
      ]);
      setActiveTab('jobs');
    } catch {
      setError('Upload or registration failed.');
      setUploadStage(null);
    } finally {
      setBusy(false);
    }
  };

  const handleProcessJob = async (jobId: string) => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/jobs/${jobId}/process`, {
        method: 'POST',
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      const data = (await res.json()) as { result?: { outcome?: string } };
      const outcome = data.result?.outcome ?? 'updated';
      setNotice(`Job processed: ${outcome}.`);
      await Promise.all([
        loadKbDetail(selectedKbId),
        loadDocuments(selectedKbId),
        loadJobs(selectedKbId),
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/jobs/${jobId}/retry`, {
        method: 'POST',
        body: JSON.stringify({ processNow: false }),
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setNotice('Failed job requeued.');
      await loadJobs(selectedKbId);
    } finally {
      setBusy(false);
    }
  };

  const handleReindexDoc = async (docId: string) => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/documents/${docId}/reindex`, {
        method: 'POST',
        headers: { 'Idempotency-Key': makeIdempotencyKey('doc-reidx') },
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setNotice('New reindex version queued. Active version remains intact until indexing succeeds.');
      await Promise.all([loadJobs(selectedKbId), loadDocuments(selectedKbId)]);
      if (selectedDocId === docId) {
        await loadDocDetail(docId, chunkVersionFilter || undefined, injectionOnly);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveDoc = async (docId: string) => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/documents/${docId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setNotice('Document archived and removed from active chunks.');
      setSelectedDocId(null);
      setSelectedDoc(null);
      await Promise.all([loadKbDetail(selectedKbId), loadDocuments(selectedKbId)]);
    } finally {
      setBusy(false);
    }
  };

  const handleAddMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId || !memberSubjectId.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/bases/${selectedKbId}/memberships`, {
        method: 'PUT',
        body: JSON.stringify({
          subjectType: memberSubjectType,
          subjectId: memberSubjectId.trim(),
          permissionLevel: memberLevel,
        }),
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setMemberSubjectId('');
      setNotice('Membership saved.');
      await loadMemberships(selectedKbId);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMembership = async (membershipId: string) => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetchWithAuth(
        `/api/v1/knowledge/bases/${selectedKbId}/memberships/${membershipId}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      await loadMemberships(selectedKbId);
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveKb = async () => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/bases/${selectedKbId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      setSelectedKbId(null);
      setSelectedKb(null);
      setNotice('Knowledge base archived.');
      await loadBases();
    } finally {
      setBusy(false);
    }
  };

  const handleRetentionSweep = async () => {
    if (!selectedKbId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/knowledge/bases/${selectedKbId}/retention-sweep`, {
        method: 'POST',
      });
      if (!res.ok) {
        setError(await readErrorMessage(res));
        return;
      }
      const data = (await res.json()) as { result?: { archivedCount?: number } };
      setNotice(`Retention sweep archived ${data.result?.archivedCount ?? 0} document(s).`);
      await Promise.all([loadKbDetail(selectedKbId), loadDocuments(selectedKbId)]);
    } finally {
      setBusy(false);
    }
  };

  if (permissionDenied) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 p-6 text-sm text-red-700 dark:text-red-300 flex items-center gap-3">
        <Lock className="w-5 h-5 shrink-0" />
        <span>Access denied to this Knowledge Base resource.</span>
      </div>
    );
  }

  if (previewMode) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <BookOpen className="w-5 h-5" />
            Knowledge Base Engine
          </h1>
          <p className="text-sm text-stone-500 dark:text-zinc-400">
            Document registration, scan-gated ingestion, version history, and chunk verification.
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 p-5 text-sm text-amber-800 dark:text-amber-300 space-y-2">
          <p className="font-medium">Sign in required for live Knowledge Base operations</p>
          <p className="text-xs leading-relaxed">
            Preview mode disables uploads, indexing, and membership management. Connect PostgreSQL
            with pgvector, private object storage, malware scanning, and an embedding provider to
            enable document indexing.
          </p>
        </div>
      </div>
    );
  }

  // ---- Document Detail / Version History / Chunk Inspector View ----
  if (selectedKbId && selectedDocId && selectedDoc) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => {
            setSelectedDocId(null);
            setSelectedDoc(null);
            setChunkVersionFilter('');
            setInjectionOnly(false);
          }}
          className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Documents
        </button>

        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold truncate">{selectedDoc.title}</h2>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${STATUS_BADGE_STYLES[selectedDoc.status]}`}
                >
                  {selectedDoc.status}
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                {selectedDoc.mimeType} · {formatBytes(selectedDoc.sizeBytes)} · SHA-256:{' '}
                {selectedDoc.sha256.slice(0, 12)}…
              </p>
            </div>
            {canEdit && !selectedDoc.archivedAt && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReindexDoc(selectedDoc.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reindex
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleArchiveDoc(selectedDoc.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archive
                </button>
              </div>
            )}
          </div>
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {notice}
            </div>
          )}
        </div>

        {/* Version History */}
        <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <History className="w-4 h-4" />
            Version History ({docVersions.length})
          </h3>
          {docVersions.length === 0 ? (
            <p className="text-xs text-stone-500">No versions recorded.</p>
          ) : (
            <div className="space-y-2">
              {docVersions.map((v) => {
                const isActive = selectedDoc.activeVersionId === v.id;
                return (
                  <div
                    key={v.id}
                    className="rounded-lg border border-stone-200 dark:border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">v{v.versionNumber}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${STATUS_BADGE_STYLES[v.status]}`}
                        >
                          {v.status}
                        </span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Active
                          </span>
                        )}
                        {v.injectionWarningCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 dark:text-amber-300">
                            <ShieldAlert className="w-3 h-3" />
                            {v.injectionWarningCount} flagged
                          </span>
                        )}
                      </div>
                      <div className="text-stone-500 dark:text-zinc-400">
                        {v.chunkCount} chunks · {formatBytes(v.byteSize)} · {formatDate(v.createdAt)}
                      </div>
                      {v.errorMessageRedacted && (
                        <div className="text-red-600 dark:text-red-400">
                          {v.errorCode ? `${v.errorCode}: ` : ''}
                          {v.errorMessageRedacted}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChunkVersionFilter(v.id);
                        void loadDocDetail(selectedDoc.id, v.id, injectionOnly);
                      }}
                      className="px-2.5 py-1 rounded-md border border-stone-300 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      Inspect Chunks
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Chunks Inspector */}
        <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4" />
              Chunks ({docChunks.length})
            </h3>
            <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={injectionOnly}
                onChange={(e) => {
                  setInjectionOnly(e.target.checked);
                  void loadDocDetail(
                    selectedDoc.id,
                    chunkVersionFilter || undefined,
                    e.target.checked
                  );
                }}
              />
              Flagged only
            </label>
          </div>
          {loadingDocDetail ? (
            <p className="text-xs text-stone-500">Loading chunks…</p>
          ) : docChunks.length === 0 ? (
            <p className="text-xs text-stone-500">
              No chunks indexed for this selection yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {docChunks.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-lg border p-3 space-y-1.5 text-xs ${
                    c.injectionWarning
                      ? 'border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20'
                      : 'border-stone-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-zinc-400">
                    <span>
                      Chunk #{c.chunkIndex}
                      {c.headingPath ? ` · ${c.headingPath}` : ''}
                      {c.pageNumber ? ` · p.${c.pageNumber}` : ''}
                      {c.sheetRange ? ` · ${c.sheetRange}` : ''}
                    </span>
                    <span>
                      {c.tokenCount ?? '—'} tokens · {c.embeddingDimensions ?? '—'}d
                    </span>
                  </div>
                  {c.injectionWarning && (
                    <div className="inline-flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                      <AlertTriangle className="w-3 h-3" />
                      Possible prompt-injection content flagged ({c.injectionPatterns.join(', ')})
                    </div>
                  )}
                  <pre className="whitespace-pre-wrap break-words font-sans text-stone-800 dark:text-zinc-200 leading-relaxed">
                    {c.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ---- Knowledge Base Detail View ----
  if (selectedKbId && selectedKb) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => {
            setSelectedKbId(null);
            setSelectedKb(null);
            setSelectedStats(null);
            setSelectedDocId(null);
            setSelectedDoc(null);
            setNotice(null);
            setError(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Knowledge Bases
        </button>

        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-semibold tracking-tight">{selectedKb.name}</h1>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                  {selectedKb.visibility}
                </span>
                {selectedKb.archivedAt && (
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                    archived
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                {selectedKb.description || selectedKb.slug} · {selectedKb.embeddingModel} (
                {selectedKb.embeddingDimensions}d) · chunks {selectedKb.chunkSizeTokens}/
                {selectedKb.chunkOverlapTokens}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void loadKbDetail(selectedKb.id);
                void loadDocuments(selectedKb.id);
                void loadJobs(selectedKb.id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 text-xs hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          {selectedStats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-stone-50 dark:bg-zinc-800/60 p-3">
                <div className="text-stone-500 dark:text-zinc-400">Indexed</div>
                <div className="text-lg font-semibold">{selectedStats.indexedDocuments}</div>
              </div>
              <div className="rounded-lg bg-stone-50 dark:bg-zinc-800/60 p-3">
                <div className="text-stone-500 dark:text-zinc-400">Pending</div>
                <div className="text-lg font-semibold">{selectedStats.pendingDocuments}</div>
              </div>
              <div className="rounded-lg bg-stone-50 dark:bg-zinc-800/60 p-3">
                <div className="text-stone-500 dark:text-zinc-400">Failed / Rejected</div>
                <div className="text-lg font-semibold text-red-600 dark:text-red-400">
                  {selectedStats.failedDocuments}
                </div>
              </div>
              <div className="rounded-lg bg-stone-50 dark:bg-zinc-800/60 p-3">
                <div className="text-stone-500 dark:text-zinc-400">Active Chunks</div>
                <div className="text-lg font-semibold">
                  {selectedStats.totalChunks}
                  {selectedStats.injectionWarningChunks > 0 && (
                    <span className="ml-1.5 text-[11px] font-normal text-amber-600 dark:text-amber-400">
                      ({selectedStats.injectionWarningChunks} flagged)
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1 border-t border-stone-100 dark:border-zinc-800 pt-3">
            {(
              [
                { id: 'documents', label: 'Documents', icon: FileText },
                { id: 'upload', label: 'Upload', icon: Upload },
                { id: 'jobs', label: 'Ingestion Queue', icon: Layers },
                ...(canManage
                  ? [
                      { id: 'members', label: 'Access', icon: Users },
                      { id: 'settings', label: 'Retention', icon: Database },
                    ]
                  : []),
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as DetailTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  activeTab === id
                    ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-stone-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {activeTab === 'documents' && (
          <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Search documents…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                />
              </div>
              <select
                value={docStatusFilter}
                onChange={(e) => setDocStatusFilter(e.target.value as 'all' | KnowledgeDocumentStatus)}
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="queued">Queued</option>
                <option value="processing">Processing</option>
                <option value="indexing">Indexing</option>
                <option value="indexed">Indexed</option>
                <option value="failed">Failed</option>
                <option value="rejected">Rejected</option>
                <option value="archived">Archived</option>
              </select>
              <label className="inline-flex items-center gap-1.5 text-xs text-stone-500 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeArchivedDocs}
                  onChange={(e) => setIncludeArchivedDocs(e.target.checked)}
                />
                Archived
              </label>
            </div>

            {loadingDocs ? (
              <p className="text-xs text-stone-500">Loading documents…</p>
            ) : documents.length === 0 ? (
              <p className="text-xs text-stone-500 py-6 text-center">
                No documents registered yet. Upload a file to begin scan-gated ingestion.
              </p>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-zinc-800">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDocId(doc.id);
                          void loadDocDetail(doc.id);
                        }}
                        className="font-medium text-stone-900 dark:text-zinc-100 hover:underline truncate block cursor-pointer"
                      >
                        {doc.title}
                      </button>
                      <div className="text-stone-500 dark:text-zinc-400">
                        {doc.mimeType} · {formatBytes(doc.sizeBytes)} · {formatDate(doc.updatedAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${STATUS_BADGE_STYLES[doc.status]}`}
                      >
                        {doc.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDocId(doc.id);
                          void loadDocDetail(doc.id);
                        }}
                        className="px-2.5 py-1 rounded-md border border-stone-300 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'upload' && (
          <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold">Upload & Register Document</h2>
            <p className="text-xs text-stone-500 dark:text-zinc-400">
              Files are first uploaded to private attachment storage for malware scanning. Only
              clean files enter the ingestion queue. Documents are marked indexed only after
              parsing, chunking, embedding, and atomic database persistence succeed.
            </p>
            {!canEdit ? (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Editor or Manager permission is required to upload documents.
              </p>
            ) : (
              <form onSubmit={handleUploadAndRegister} className="space-y-3 max-w-lg">
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Document title (optional)</label>
                  <input
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="e.g. Operations Handbook 2026"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium block">Select file (max 10 MB)</label>
                  <input
                    type="file"
                    accept={ACCEPTED_TYPES}
                    onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs"
                    required
                  />
                </div>
                {uploadStage && (
                  <p className="text-xs text-sky-700 dark:text-sky-300">{uploadStage}</p>
                )}
                <button
                  type="submit"
                  disabled={busy || !uploadFile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Scan & Queue Document
                </button>
              </form>
            )}
          </section>
        )}

        {activeTab === 'jobs' && (
          <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold">Ingestion Queue & Failures ({jobs.length})</h2>
            {loadingJobs ? (
              <p className="text-xs text-stone-500">Loading jobs…</p>
            ) : jobs.length === 0 ? (
              <p className="text-xs text-stone-500">No ingestion jobs recorded for this knowledge base.</p>
            ) : (
              <div className="space-y-2">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-lg border border-stone-200 dark:border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{job.stage}</span>
                        <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-[10px]">
                          {job.status}
                        </span>
                        <span className="text-stone-500">
                          attempt {job.attempt}/{job.maxAttempts}
                        </span>
                      </div>
                      <div className="text-stone-500 dark:text-zinc-400">
                        Job {job.id.slice(0, 8)} · Doc {job.documentId.slice(0, 8)} ·{' '}
                        {formatDate(job.updatedAt)}
                      </div>
                      {job.lastErrorRedacted && (
                        <div className="text-red-600 dark:text-red-400">
                          {job.lastErrorCode ? `${job.lastErrorCode}: ` : ''}
                          {job.lastErrorRedacted}
                        </div>
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-2">
                        {job.status === 'queued' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleProcessJob(job.id)}
                            className="px-2.5 py-1 rounded-md border border-stone-300 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                          >
                            Process Now
                          </button>
                        )}
                        {(job.status === 'failed' || job.status === 'cancelled') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRetryJob(job.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'members' && canManage && (
          <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold">Access & Memberships</h2>
            <form onSubmit={handleAddMembership} className="flex flex-wrap gap-2 items-end text-xs">
              <select
                value={memberSubjectType}
                onChange={(e) => setMemberSubjectType(e.target.value as KnowledgeMembershipSubjectType)}
                className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
              >
                <option value="user">User ID</option>
                <option value="role">Role</option>
              </select>
              <input
                value={memberSubjectId}
                onChange={(e) => setMemberSubjectId(e.target.value)}
                placeholder={memberSubjectType === 'role' ? 'OPERATOR' : 'User UUID'}
                className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
                required
              />
              <select
                value={memberLevel}
                onChange={(e) => setMemberLevel(e.target.value as KnowledgeMembershipLevel)}
                className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
              >
                <option value="reader">Reader</option>
                <option value="editor">Editor</option>
                <option value="manager">Manager</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-2 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-medium cursor-pointer"
              >
                Save Access
              </button>
            </form>
            <div className="divide-y divide-stone-100 dark:divide-zinc-800 text-xs">
              {memberships.length === 0 ? (
                <p className="text-stone-500 py-3">No explicit memberships configured.</p>
              ) : (
                memberships.map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-medium">{m.subjectId}</span>{' '}
                      <span className="text-stone-500">({m.subjectType})</span> —{' '}
                      <span className="uppercase text-[10px] font-medium">{m.permissionLevel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteMembership(m.id)}
                      className="p-1 text-stone-400 hover:text-red-600 cursor-pointer"
                      aria-label="Remove membership"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {activeTab === 'settings' && canManage && (
          <section className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 text-xs">
            <h2 className="text-sm font-semibold">Retention & Archive</h2>
            <p className="text-stone-500 dark:text-zinc-400">
              Retention policy:{' '}
              <strong>
                {selectedKb.retentionDays ? `${selectedKb.retentionDays} days` : 'Unlimited'}
              </strong>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !selectedKb.retentionDays}
                onClick={handleRetentionSweep}
                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
              >
                Run Retention Sweep
              </button>
              {!selectedKb.archivedAt && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleArchiveKb}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Archive Knowledge Base
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ---- Knowledge Base Overview ----
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <BookOpen className="w-5 h-5" />
            Knowledge Base Engine
          </h1>
          <p className="text-sm text-stone-500 dark:text-zinc-400">
            Tenant-isolated document ingestion, scan verification, versioning, and deterministic chunking.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-stone-500 cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchivedBases}
              onChange={(e) => setIncludeArchivedBases(e.target.checked)}
            />
            Show archived
          </label>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Knowledge Base
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {basesError && (
        <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {basesError}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/60 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateBase}
          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold">Create Knowledge Base</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              placeholder="slug (e.g. ops-handbook)"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
              required
            />
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Display name"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
              required
            />
          </div>
          <textarea
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder="Description (optional)"
            rows={2}
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <select
              value={newVisibility}
              onChange={(e) => setNewVisibility(e.target.value as KnowledgeVisibility)}
              className="px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            >
              <option value="private">Private</option>
              <option value="team">Team</option>
              <option value="tenant">Tenant</option>
              <option value="role_restricted">Role Restricted</option>
            </select>
            <input
              type="number"
              min={128}
              max={2048}
              value={newChunkSize}
              onChange={(e) => setNewChunkSize(Number(e.target.value))}
              placeholder="Chunk tokens"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              type="number"
              min={0}
              max={1024}
              value={newChunkOverlap}
              onChange={(e) => setNewChunkOverlap(Number(e.target.value))}
              placeholder="Overlap tokens"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
            <input
              type="number"
              min={1}
              value={newRetentionDays}
              onChange={(e) => setNewRetentionDays(e.target.value)}
              placeholder="Retention days (opt)"
              className="px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-transparent"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-medium cursor-pointer"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loadingBases ? (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 p-8 text-center text-xs text-stone-500">
          Loading knowledge bases…
        </div>
      ) : bases.length === 0 ? (
        <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center space-y-2">
          <Database className="w-7 h-7 mx-auto text-stone-400" />
          <p className="text-sm font-medium">No knowledge bases yet</p>
          <p className="text-xs text-stone-500">
            Create a knowledge base to start registering and indexing verified documents.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {bases.map((kb) => (
            <button
              key={kb.id}
              type="button"
              onClick={() => {
                setSelectedKbId(kb.id);
                setActiveTab('documents');
              }}
              className="text-left rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3 hover:border-stone-400 dark:hover:border-zinc-600 transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{kb.name}</div>
                  <div className="text-xs text-stone-500 dark:text-zinc-400 truncate">
                    {kb.slug}
                  </div>
                </div>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                  {kb.archivedAt ? 'archived' : kb.visibility}
                </span>
              </div>
              {kb.description && (
                <p className="text-xs text-stone-600 dark:text-zinc-400 line-clamp-2">
                  {kb.description}
                </p>
              )}
              <div className="flex flex-wrap gap-3 text-[11px] text-stone-500 dark:text-zinc-400 pt-1 border-t border-stone-100 dark:border-zinc-800">
                <span>{kb.stats.indexedDocuments} indexed</span>
                <span>{kb.stats.pendingDocuments} pending</span>
                <span className={kb.stats.failedDocuments > 0 ? 'text-red-600 dark:text-red-400' : ''}>
                  {kb.stats.failedDocuments} failed
                </span>
                <span>{kb.stats.totalChunks} chunks</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default KnowledgeBaseCenter;
