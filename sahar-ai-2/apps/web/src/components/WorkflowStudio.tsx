import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Eye,
  GitBranch,
  History,
  Link2,
  Loader2,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Undo2,
  Upload,
  Workflow,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  PlatformRole,
  WorkflowDefinition,
  WorkflowDryRunResult,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeCatalogEntry,
  WorkflowNodeRunRecord,
  WorkflowNodeType,
  WorkflowRecord,
  WorkflowRunEventRecord,
  WorkflowRunRecord,
  WorkflowValidationResult,
  WorkflowVersionRecord,
} from '@sahar-ai/contracts';

interface WorkflowStudioProps {
  fetchWithAuth: (input: string, init?: RequestInit) => Promise<Response>;
  userRole: PlatformRole | null;
  isSuperAdmin: boolean;
  previewMode: boolean;
}

type InspectorTab = 'config' | 'validate' | 'dryrun' | 'versions' | 'runs';

const NODE_WIDTH = 176;
const NODE_HEIGHT = 64;

const DEFAULT_WORKFLOW_DEF: WorkflowDefinition = {
  schemaVersion: 1,
  nodes: [
    {
      id: 'start',
      type: 'trigger',
      label: 'Manual Trigger',
      position: { x: 48, y: 120 },
      config: { triggerType: 'manual' },
    },
    {
      id: 'summarize',
      type: 'transform_template',
      label: 'Prepare Output',
      position: { x: 288, y: 120 },
      config: {
        mappings: [{ targetKey: 'greeting', template: 'Hello {{input.name}}' }],
      },
      idempotent: true,
    },
    {
      id: 'finish',
      type: 'end',
      label: 'End',
      position: { x: 528, y: 120 },
      config: {
        outputMappings: [{ targetKey: 'result', sourcePath: 'nodes.summarize.greeting' }],
      },
    },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'summarize' },
    { id: 'e2', source: 'summarize', target: 'finish' },
  ],
};

function categoryColor(type: WorkflowNodeType): string {
  switch (type) {
    case 'trigger':
      return 'border-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/30';
    case 'condition':
    case 'switch':
    case 'parallel_join':
      return 'border-amber-400 bg-amber-50/80 dark:bg-amber-950/30';
    case 'human_approval':
      return 'border-rose-400 bg-rose-50/80 dark:bg-rose-950/30';
    case 'ai_prompt':
    case 'rag_retrieve':
    case 'agent_run':
      return 'border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/30';
    case 'mcp_tool':
      return 'border-sky-400 bg-sky-50/80 dark:bg-sky-950/30';
    case 'end':
      return 'border-stone-500 bg-stone-100/90 dark:bg-zinc-800';
    default:
      return 'border-stone-300 bg-white dark:bg-zinc-900 dark:border-zinc-700';
  }
}

function RunStatusBadge({ status }: { status: WorkflowRunRecord['status'] }) {
  const cls =
    status === 'completed'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
      : status === 'awaiting_approval'
        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
        : status === 'running' || status === 'queued'
          ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${cls}`}>
      {status === 'completed' && <CheckCircle2 className="w-3 h-3" />}
      {status === 'awaiting_approval' && <ShieldAlert className="w-3 h-3" />}
      {(status === 'failed' || status === 'timeout' || status === 'cancelled') && (
        <XCircle className="w-3 h-3" />
      )}
      {(status === 'running' || status === 'queued') && <Clock className="w-3 h-3" />}
      {status.toUpperCase()}
    </span>
  );
}

function buildDefaultNodeConfig(type: WorkflowNodeType): WorkflowNode['config'] {
  switch (type) {
    case 'trigger':
      return { triggerType: 'manual' };
    case 'condition':
      return { expression: { op: 'exists', path: 'input.value' } };
    case 'switch':
      return { switchPath: 'input.type', cases: [], defaultEdgeLabel: 'default' };
    case 'ai_prompt':
      return { userPromptTemplate: 'Summarize: {{input.text}}', routingMode: 'auto', estimatedCostUsd: 0.002 };
    case 'rag_retrieve':
      return { queryTemplate: '{{input.query}}', topK: 5, ragMode: 'hybrid' };
    case 'agent_run':
      return { goalTemplate: '{{input.goal}}', agentBudgetUsdCap: 0.25 };
    case 'mcp_tool':
      return { mcpServerId: '', mcpToolId: '', toolClassification: 'read', argsTemplate: {} };
    case 'human_approval':
      return { approvalTitle: 'Approve next action', approvalRiskLevel: 'high', approvalTtlSeconds: 3600 };
    case 'transform_template':
      return { mappings: [{ targetKey: 'result', template: '{{input.value}}' }] };
    case 'notify_internal':
      return { channel: 'audit_only', messageTemplate: 'Workflow notice: {{input.message}}' };
    case 'end':
      return { outputMappings: [] };
    default:
      return {};
  }
}

function newIdemKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export default function WorkflowStudio({
  fetchWithAuth,
  userRole,
  isSuperAdmin,
  previewMode,
}: WorkflowStudioProps) {
  const canEdit = !previewMode && (isSuperAdmin || userRole === 'ADMIN' || userRole === 'OPERATOR');
  const canPublish = !previewMode && (isSuperAdmin || userRole === 'ADMIN');

  const [catalog, setCatalog] = useState<WorkflowNodeCatalogEntry[]>([]);
  const [backendMode, setBackendMode] = useState<string>('');
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [versions, setVersions] = useState<WorkflowVersionRecord[]>([]);
  const [activeDraftVersionId, setActiveDraftVersionId] = useState<string | null>(null);

  const [definition, setDefinition] = useState<WorkflowDefinition>(DEFAULT_WORKFLOW_DEF);
  const [historyPast, setHistoryPast] = useState<WorkflowDefinition[]>([]);
  const [historyFuture, setHistoryFuture] = useState<WorkflowDefinition[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('start');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [edgeConditionDraft, setEdgeConditionDraft] = useState<string>('');
  const [zoom, setZoom] = useState<number>(1);

  const [tab, setTab] = useState<InspectorTab>('config');
  const [validationResult, setValidationResult] = useState<WorkflowValidationResult | null>(null);
  const [dryRunInput, setDryRunInput] = useState<string>(JSON.stringify({ name: 'Sahar' }, null, 2));
  const [dryRunApproval, setDryRunApproval] = useState<'approved' | 'rejected'>('approved');
  const [dryRunResult, setDryRunResult] = useState<WorkflowDryRunResult | null>(null);

  const [runs, setRuns] = useState<WorkflowRunRecord[]>([]);
  const [selectedRunDetail, setSelectedRunDetail] = useState<{
    run: WorkflowRunRecord;
    nodeRuns: WorkflowNodeRunRecord[];
    events: WorkflowRunEventRecord[];
  } | null>(null);

  const [newSlug, setNewSlug] = useState('');
  const [newName, setNewName] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dragRef = useRef<{ nodeId: string; offsetX: number; offsetY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const selectedWorkflow = useMemo(
    () => workflows.find((w) => w.id === selectedWorkflowId) ?? null,
    [workflows, selectedWorkflowId]
  );

  const selectedNode = useMemo(
    () => definition.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [definition.nodes, selectedNodeId]
  );

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeDraftVersionId) ?? versions[0] ?? null,
    [versions, activeDraftVersionId]
  );

  const commitDefinition = useCallback((next: WorkflowDefinition) => {
    setDefinition((prev) => {
      setHistoryPast((past) => [...past.slice(-24), prev]);
      setHistoryFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1]!;
      setDefinition((curr) => {
        setHistoryFuture((fut) => [curr, ...fut.slice(0, 24)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0]!;
      setDefinition((curr) => {
        setHistoryPast((past) => [...past.slice(-24), curr]);
        return next;
      });
      return fut.slice(1);
    });
  }, []);

  const loadCatalogAndWorkflows = useCallback(async () => {
    if (previewMode) return;
    setLoading(true);
    setError(null);
    try {
      const [catRes, wfRes] = await Promise.all([
        fetchWithAuth('/api/v1/workflows/node-catalog'),
        fetchWithAuth('/api/v1/workflows?limit=50'),
      ]);
      if (catRes.ok) {
        const catData = (await catRes.json()) as {
          nodes: WorkflowNodeCatalogEntry[];
          backend: string;
        };
        setCatalog(catData.nodes);
        setBackendMode(catData.backend);
      }
      if (!wfRes.ok) {
        const errBody = await wfRes.json().catch(() => null);
        throw new Error(errBody?.error?.message ?? `Failed to load workflows (${wfRes.status})`);
      }
      const wfData = (await wfRes.json()) as { data: WorkflowRecord[] };
      setWorkflows(wfData.data);
      if (!selectedWorkflowId && wfData.data.length > 0) {
        setSelectedWorkflowId(wfData.data[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workflows');
    } finally {
      setLoading(false);
    }
  }, [fetchWithAuth, previewMode, selectedWorkflowId]);

  const loadWorkflowDetails = useCallback(
    async (workflowId: string) => {
      if (previewMode) return;
      try {
        const [wfRes, runsRes] = await Promise.all([
          fetchWithAuth(`/api/v1/workflows/${workflowId}`),
          fetchWithAuth(`/api/v1/workflows/${workflowId}/runs?limit=25`),
        ]);
        if (!wfRes.ok) throw new Error(`Failed to fetch workflow (${wfRes.status})`);
        const wfData = (await wfRes.json()) as {
          workflow: WorkflowRecord;
          versions: WorkflowVersionRecord[];
        };
        setVersions(wfData.versions);
        const latest = wfData.versions[0];
        if (latest) {
          setActiveDraftVersionId(latest.id);
          setDefinition(latest.definitionJson);
          setValidationResult(latest.validationJson);
          setHistoryPast([]);
          setHistoryFuture([]);
          setSelectedNodeId(latest.definitionJson.nodes[0]?.id ?? null);
        }
        if (runsRes.ok) {
          const runsData = (await runsRes.json()) as { data: WorkflowRunRecord[] };
          setRuns(runsData.data);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load workflow details');
      }
    },
    [fetchWithAuth, previewMode]
  );

  useEffect(() => {
    void loadCatalogAndWorkflows();
  }, [loadCatalogAndWorkflows]);

  useEffect(() => {
    if (selectedWorkflowId && !previewMode) {
      void loadWorkflowDetails(selectedWorkflowId);
    }
  }, [selectedWorkflowId, previewMode, loadWorkflowDetails]);

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth('/api/v1/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: newSlug.trim().toLowerCase(),
          name: newName.trim(),
          definition: DEFAULT_WORKFLOW_DEF,
          requiresApprovalForWrites: true,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Create workflow failed');
      setShowNewForm(false);
      setNewSlug('');
      setNewName('');
      setNotice('Workflow draft created (disabled by default; triggers off).');
      await loadCatalogAndWorkflows();
      setSelectedWorkflowId(body.workflow.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create workflow failed');
    }
  };

  const handleAddNode = (type: WorkflowNodeType) => {
    const idx = definition.nodes.length + 1;
    const id = `${type.slice(0, 6)}_${idx}`;
    const entry = catalog.find((c) => c.type === type);
    const node: WorkflowNode = {
      id,
      type,
      label: entry?.label ?? type,
      position: { x: 80 + (idx % 4) * 180, y: 80 + Math.floor(idx / 4) * 110 },
      config: buildDefaultNodeConfig(type),
      idempotent: entry?.supportsRetry ?? false,
    };
    commitDefinition({
      ...definition,
      nodes: [...definition.nodes, node],
    });
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
  };

  const handleDeleteSelected = () => {
    if (selectedNodeId) {
      commitDefinition({
        ...definition,
        nodes: definition.nodes.filter((n) => n.id !== selectedNodeId),
        edges: definition.edges.filter(
          (e) => e.source !== selectedNodeId && e.target !== selectedNodeId
        ),
      });
      setSelectedNodeId(null);
    } else if (selectedEdgeId) {
      commitDefinition({
        ...definition,
        edges: definition.edges.filter((e) => e.id !== selectedEdgeId),
      });
      setSelectedEdgeId(null);
    }
  };

  const handlePortClick = (nodeId: string) => {
    if (!connectSourceId) {
      setConnectSourceId(nodeId);
      setNotice(`Connecting from "${nodeId}" — click a target node.`);
      return;
    }
    if (connectSourceId === nodeId) {
      setConnectSourceId(null);
      return;
    }
    const edge: WorkflowEdge = {
      id: `edge_${Date.now().toString(36)}`,
      source: connectSourceId,
      target: nodeId,
      ...(edgeConditionDraft.trim()
        ? { condition: edgeConditionDraft.trim(), label: edgeConditionDraft.trim() }
        : {}),
    };
    commitDefinition({
      ...definition,
      edges: [...definition.edges, edge],
    });
    setConnectSourceId(null);
    setEdgeConditionDraft('');
    setNotice(null);
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: WorkflowNode) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    dragRef.current = {
      nodeId: node.id,
      offsetX: (e.clientX - rect.left) / zoom - node.position.x,
      offsetY: (e.clientY - rect.top) / zoom - node.position.y,
    };
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const rawX = (e.clientX - rect.left) / zoom - drag.offsetX;
    const rawY = (e.clientY - rect.top) / zoom - drag.offsetY;
    const x = Math.max(8, Math.round(rawX / 16) * 16);
    const y = Math.max(8, Math.round(rawY / 16) * 16);
    setDefinition((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === drag.nodeId ? { ...n, position: { x, y } } : n)),
    }));
  };

  const handleCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const handleSaveDraft = async () => {
    if (!selectedWorkflow || !activeVersion) return;
    setError(null);
    setNotice(null);
    try {
      const isImmutable = activeVersion.status === 'published' || activeVersion.status === 'deprecated';
      const url = isImmutable
        ? `/api/v1/workflows/${selectedWorkflow.id}/versions`
        : `/api/v1/workflows/${selectedWorkflow.id}/versions/${activeVersion.id}`;
      const method = isImmutable ? 'POST' : 'PATCH';
      const res = await fetchWithAuth(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ definition }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Failed to save draft');
      setNotice(
        isImmutable
          ? `Created new draft v${body.version.versionNumber} (published version remains immutable).`
          : `Saved draft v${body.version.versionNumber}.`
      );
      await loadWorkflowDetails(selectedWorkflow.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save draft failed');
    }
  };

  const handleValidate = async () => {
    if (!selectedWorkflow) return;
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/workflows/${selectedWorkflow.id}/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ definition }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Validation failed');
      setValidationResult(body);
      setTab('validate');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed');
    }
  };

  const handleDryRun = async () => {
    if (!selectedWorkflow) return;
    setError(null);
    try {
      const sampleInput = JSON.parse(dryRunInput || '{}') as Record<string, unknown>;
      const res = await fetchWithAuth(`/api/v1/workflows/${selectedWorkflow.id}/dry-run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          versionId: activeVersion?.id,
          sampleInput,
          simulatedApprovalDecision: dryRunApproval,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Dry-run failed');
      setDryRunResult(body);
      setTab('dryrun');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dry-run failed (check JSON input)');
    }
  };

  const handlePublish = async (versionId: string) => {
    if (!selectedWorkflow) return;
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/workflows/${selectedWorkflow.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Publish failed');
      setNotice(`Published immutable version v${body.version.versionNumber}.`);
      await loadCatalogAndWorkflows();
      await loadWorkflowDetails(selectedWorkflow.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publish failed');
    }
  };

  const handleToggleEnabled = async () => {
    if (!selectedWorkflow) return;
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/workflows/${selectedWorkflow.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isEnabled: !selectedWorkflow.isEnabled }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Update failed');
      await loadCatalogAndWorkflows();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toggle failed');
    }
  };

  const handleArchive = async () => {
    if (!selectedWorkflow) return;
    setError(null);
    try {
      const res = await fetchWithAuth(`/api/v1/workflows/${selectedWorkflow.id}/archive`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Archive failed');
      setNotice('Workflow archived.');
      setSelectedWorkflowId(null);
      await loadCatalogAndWorkflows();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive failed');
    }
  };

  const handleStartRun = async () => {
    if (!selectedWorkflow) return;
    setError(null);
    setNotice(null);
    try {
      const sampleInput = JSON.parse(dryRunInput || '{}') as Record<string, unknown>;
      const res = await fetchWithAuth(`/api/v1/workflows/${selectedWorkflow.id}/runs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': newIdemKey('ui-run'),
        },
        body: JSON.stringify({ input: sampleInput, triggerType: 'manual' }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Run failed');
      setSelectedRunDetail({ run: body.run, nodeRuns: body.nodeRuns, events: body.events });
      setTab('runs');
      await loadWorkflowDetails(selectedWorkflow.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Start run failed');
    }
  };

  const handleLoadRunDetail = async (runId: string) => {
    try {
      const res = await fetchWithAuth(`/api/v1/workflows/runs/${runId}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? 'Load run failed');
      setSelectedRunDetail({ run: body.run, nodeRuns: body.nodeRuns, events: body.events });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load run failed');
    }
  };

  const handleRunAction = async (runId: string, action: 'cancel' | 'resume' | 'recover') => {
    setError(null);
    setNotice(null);
    try {
      const res = await fetchWithAuth(`/api/v1/workflows/runs/${runId}/${action}`, {
        method: 'POST',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `${action} failed`);
      setSelectedRunDetail({ run: body.run, nodeRuns: body.nodeRuns, events: body.events });
      if (selectedWorkflow) await loadWorkflowDetails(selectedWorkflow.id);
      setNotice(`Run ${action} completed (status: ${body.run.status}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `${action} failed`);
    }
  };

  const updateSelectedNode = (patch: Partial<WorkflowNode>) => {
    if (!selectedNodeId) return;
    setDefinition((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === selectedNodeId ? { ...n, ...patch } : n)),
    }));
  };

  const nodeById = useMemo(
    () => new Map<string, WorkflowNode>(definition.nodes.map((n) => [n.id, n])),
    [definition.nodes]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Workflow className="w-5 h-5 text-emerald-600" />
            Visual Workflow Studio
          </h2>
          <p className="text-xs text-stone-500 dark:text-zinc-400">
            Allowlisted DAG designer · Immutable versions · Mandatory HITL approval gates · Automatic triggers disabled by default
            {backendMode ? ` · Backend: ${backendMode}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCatalogAndWorkflows()}
            className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="px-3 py-1.5 rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-medium flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New Workflow
            </button>
          )}
        </div>
      </div>

      {previewMode && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <Eye className="w-4 h-4 shrink-0" />
          Read-only preview mode. Sign in with Firebase Auth to save, validate, publish, or run workflows.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="text-[11px] underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="text-[11px] underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {showNewForm && canEdit && (
        <form
          onSubmit={handleCreateWorkflow}
          className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 flex flex-wrap items-end gap-3"
        >
          <label className="text-xs flex flex-col gap-1">
            <span className="text-stone-500">Slug (lowercase)</span>
            <input
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              placeholder="order-triage"
              required
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-transparent text-xs w-44"
            />
          </label>
          <label className="text-xs flex flex-col gap-1 flex-1 min-w-[200px]">
            <span className="text-stone-500">Display Name</span>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Order Triage Pipeline"
              required
              className="px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-zinc-700 bg-transparent text-xs"
            />
          </label>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium cursor-pointer"
          >
            Create Draft
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left column: Workflows + Node Palette */}
        <div className="xl:col-span-3 space-y-3">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Workflows ({workflows.length})
            </div>
            {loading && workflows.length === 0 ? (
              <div className="text-xs text-stone-500 flex items-center gap-2 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading…
              </div>
            ) : workflows.length === 0 ? (
              <div className="text-xs text-stone-500 py-2">No workflows yet. Create a draft to start.</div>
            ) : (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {workflows.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => setSelectedWorkflowId(wf.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs border transition-colors cursor-pointer ${
                      wf.id === selectedWorkflowId
                        ? 'border-stone-900 dark:border-zinc-300 bg-stone-100 dark:bg-zinc-800'
                        : 'border-transparent hover:bg-stone-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="font-medium truncate">{wf.name}</div>
                    <div className="text-[10px] text-stone-500 flex items-center justify-between">
                      <span>{wf.slug}</span>
                      <span>v{wf.latestVersionNumber} · {wf.status}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
              Allowlisted Nodes
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(catalog.length > 0
                ? catalog
                : ([
                    { type: 'trigger', label: 'Trigger' },
                    { type: 'condition', label: 'Condition' },
                    { type: 'switch', label: 'Switch' },
                    { type: 'ai_prompt', label: 'AI Prompt' },
                    { type: 'rag_retrieve', label: 'RAG Retrieve' },
                    { type: 'agent_run', label: 'Agent Run' },
                    { type: 'mcp_tool', label: 'MCP Tool' },
                    { type: 'human_approval', label: 'Approval Gate' },
                    { type: 'transform_template', label: 'Transform' },
                    { type: 'notify_internal', label: 'Notify Internal' },
                    { type: 'end', label: 'End' },
                  ] as Array<{ type: WorkflowNodeType; label: string }>)
              ).map((entry) => (
                <button
                  key={entry.type}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => handleAddNode(entry.type)}
                  className="px-2 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-[11px] text-left hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 truncate cursor-pointer"
                >
                  + {entry.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Center column: Interactive DAG Canvas */}
        <div className="xl:col-span-6 space-y-2">
          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                title="Undo"
                className="p-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                title="Redo"
                className="p-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(1))))}
                className="p-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] text-stone-500 w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(1))))}
                className="p-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {canEdit && (selectedNodeId || selectedEdgeId) && (
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="ml-1 px-2 py-1 rounded text-[11px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Delete
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {canEdit && selectedWorkflow && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    className="px-2.5 py-1 rounded-lg border border-stone-300 dark:border-zinc-700 text-[11px] flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Save className="w-3 h-3" /> Save
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleValidate()}
                    className="px-2.5 py-1 rounded-lg border border-stone-300 dark:border-zinc-700 text-[11px] flex items-center gap-1 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <ShieldCheck className="w-3 h-3" /> Validate
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDryRun()}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> Dry-Run
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStartRun()}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3" /> Run
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            ref={canvasRef}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerLeave={handleCanvasPointerUp}
            className="relative rounded-xl border border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-zinc-950 h-[440px] overflow-auto select-none"
          >
            <svg
              width={920 * zoom}
              height={520 * zoom}
              viewBox="0 0 920 520"
              className="block"
            >
              <defs>
                <marker
                  id="wf-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#78716c" />
                </marker>
              </defs>

              {definition.edges.map((edge) => {
                const src = nodeById.get(edge.source);
                const tgt = nodeById.get(edge.target);
                if (!src || !tgt) return null;
                const x1 = src.position.x + NODE_WIDTH;
                const y1 = src.position.y + NODE_HEIGHT / 2;
                const x2 = tgt.position.x;
                const y2 = tgt.position.y + NODE_HEIGHT / 2;
                const mx = (x1 + x2) / 2;
                const d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
                const isSelected = selectedEdgeId === edge.id;
                return (
                  <g
                    key={edge.id}
                    onClick={() => {
                      setSelectedEdgeId(edge.id);
                      setSelectedNodeId(null);
                    }}
                    className="cursor-pointer"
                  >
                    <path
                      d={d}
                      fill="none"
                      stroke={isSelected ? '#e11d48' : '#78716c'}
                      strokeWidth={isSelected ? 3 : 2}
                      markerEnd="url(#wf-arrow)"
                    />
                    {(edge.condition || edge.label) && (
                      <text
                        x={mx}
                        y={(y1 + y2) / 2 - 6}
                        textAnchor="middle"
                        fontSize="11"
                        fill={isSelected ? '#e11d48' : '#57534e'}
                      >
                        {edge.condition || edge.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {definition.nodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                const isConnectSrc = connectSourceId === node.id;
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.position.x}, ${node.position.y})`}
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    className="cursor-move"
                  >
                    <foreignObject width={NODE_WIDTH} height={NODE_HEIGHT}>
                      <div
                        className={`w-full h-full rounded-xl border-2 px-2.5 py-1.5 flex flex-col justify-between shadow-sm ${categoryColor(
                          node.type
                        )} ${isSelected ? 'ring-2 ring-stone-900 dark:ring-zinc-100' : ''} ${
                          isConnectSrc ? 'ring-2 ring-sky-500' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-stone-600 dark:text-zinc-300 truncate">
                            {node.type.replace('_', ' ')}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              title="Connect edge"
                              onClick={(e) => {
                                e.stopPropagation();
                                handlePortClick(node.id);
                              }}
                              className="p-0.5 rounded hover:bg-black/10 cursor-pointer"
                            >
                              <Link2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="text-xs font-medium truncate">{node.label}</div>
                      </div>
                    </foreignObject>
                  </g>
                );
              })}
            </svg>
          </div>
          {connectSourceId && (
            <div className="flex items-center gap-2 text-xs text-sky-700 dark:text-sky-300">
              <GitBranch className="w-3.5 h-3.5" />
              Connecting from <strong>{connectSourceId}</strong> — optional branch label:
              <input
                value={edgeConditionDraft}
                onChange={(e) => setEdgeConditionDraft(e.target.value)}
                placeholder="true / false / default"
                className="px-2 py-0.5 rounded border border-sky-300 dark:border-sky-700 bg-transparent text-xs w-32"
              />
              <button
                type="button"
                onClick={() => setConnectSourceId(null)}
                className="underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {/* Right column: Inspector Tabs */}
        <div className="xl:col-span-3 rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-3 max-h-[540px] overflow-y-auto">
          <div className="flex flex-wrap gap-1 border-b border-stone-200 dark:border-zinc-800 pb-2">
            {(['config', 'validate', 'dryrun', 'versions', 'runs'] as InspectorTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-2 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                  tab === t
                    ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {tab === 'config' && (
            <div className="space-y-3 text-xs">
              {selectedNode ? (
                <>
                  <div className="font-semibold">Node: {selectedNode.id}</div>
                  <label className="flex flex-col gap-1">
                    <span className="text-stone-500">Label</span>
                    <input
                      value={selectedNode.label}
                      disabled={!canEdit}
                      onChange={(e) => updateSelectedNode({ label: e.target.value })}
                      className="px-2 py-1.5 rounded border border-stone-300 dark:border-zinc-700 bg-transparent"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-stone-500">Timeout (ms)</span>
                    <input
                      type="number"
                      min={100}
                      max={300000}
                      disabled={!canEdit}
                      value={selectedNode.timeoutMs ?? 30000}
                      onChange={(e) =>
                        updateSelectedNode({ timeoutMs: Number(e.target.value) || 30000 })
                      }
                      className="px-2 py-1.5 rounded border border-stone-300 dark:border-zinc-700 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(selectedNode.idempotent)}
                      onChange={(e) =>
                        updateSelectedNode({
                          idempotent: e.target.checked,
                          maxRetries: e.target.checked ? selectedNode.maxRetries ?? 1 : 0,
                        })
                      }
                    />
                    <span>Idempotent (allows retries up to 3)</span>
                  </label>
                  {selectedNode.idempotent && (
                    <label className="flex flex-col gap-1">
                      <span className="text-stone-500">Max Retries (0–3)</span>
                      <input
                        type="number"
                        min={0}
                        max={3}
                        disabled={!canEdit}
                        value={selectedNode.maxRetries ?? 0}
                        onChange={(e) =>
                          updateSelectedNode({ maxRetries: Math.min(3, Math.max(0, Number(e.target.value))) })
                        }
                        className="px-2 py-1.5 rounded border border-stone-300 dark:border-zinc-700 bg-transparent"
                      />
                    </label>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="text-stone-500">Node Config (JSON)</span>
                    <textarea
                      rows={7}
                      disabled={!canEdit}
                      defaultValue={JSON.stringify(selectedNode.config, null, 2)}
                      key={selectedNode.id}
                      onBlur={(e) => {
                        try {
                          const parsed = JSON.parse(e.target.value) as Record<string, unknown>;
                          updateSelectedNode({ config: parsed });
                          setError(null);
                        } catch {
                          setError(`Invalid JSON config on node "${selectedNode.id}"`);
                        }
                      }}
                      className="px-2 py-1.5 rounded border border-stone-300 dark:border-zinc-700 bg-transparent font-mono text-[11px]"
                    />
                  </label>
                </>
              ) : (
                <div className="text-stone-500">Select a node on the canvas to configure it.</div>
              )}
            </div>
          )}

          {tab === 'validate' && (
            <div className="space-y-2 text-xs">
              {validationResult ? (
                <>
                  <div
                    className={`p-2 rounded-lg font-semibold ${
                      validationResult.valid
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {validationResult.valid ? 'VALID DAG' : 'INVALID DAG'} ·{' '}
                    {validationResult.stats.nodeCount} nodes / {validationResult.stats.edgeCount} edges / depth{' '}
                    {validationResult.stats.maxDepth}
                  </div>
                  {validationResult.errors.map((err, i) => (
                    <div key={i} className="p-2 rounded border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300">
                      <div className="font-semibold">{err.code}</div>
                      <div>{err.message}</div>
                    </div>
                  ))}
                  {validationResult.warnings.map((w, i) => (
                    <div key={i} className="p-2 rounded border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300">
                      <div className="font-semibold">{w.code}</div>
                      <div>{w.message}</div>
                    </div>
                  ))}
                </>
              ) : (
                <div className="text-stone-500">Click Validate to check DAG acyclicity, node allowlist, and approval gates.</div>
              )}
            </div>
          )}

          {tab === 'dryrun' && (
            <div className="space-y-2 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-stone-500">Sample Input (JSON)</span>
                <textarea
                  rows={4}
                  value={dryRunInput}
                  onChange={(e) => setDryRunInput(e.target.value)}
                  className="px-2 py-1.5 rounded border border-stone-300 dark:border-zinc-700 bg-transparent font-mono text-[11px]"
                />
              </label>
              <label className="flex items-center justify-between">
                <span className="text-stone-500">Simulated Approval</span>
                <select
                  value={dryRunApproval}
                  onChange={(e) => setDryRunApproval(e.target.value as 'approved' | 'rejected')}
                  className="px-2 py-1 rounded border border-stone-300 dark:border-zinc-700 bg-transparent text-xs"
                >
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
              {dryRunResult && (
                <div className="space-y-2">
                  <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 font-semibold">
                    SIMULATED — Side effects executed: {dryRunResult.sideEffectsExecuted} · Est. cost $
                    {dryRunResult.estimatedCostUsd.toFixed(4)}
                  </div>
                  {dryRunResult.trace.map((step, i) => (
                    <div key={i} className="p-2 rounded border border-stone-200 dark:border-zinc-800">
                      <div className="font-semibold flex justify-between">
                        <span>{step.label}</span>
                        <span className="text-[10px] uppercase text-stone-500">{step.status}</span>
                      </div>
                      <div className="text-[11px] text-stone-500">{step.note}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'versions' && (
            <div className="space-y-2 text-xs">
              {selectedWorkflow && (
                <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-stone-200 dark:border-zinc-800">
                  {canPublish && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled()}
                        className="px-2 py-1 rounded border border-stone-300 dark:border-zinc-700 text-[11px] cursor-pointer"
                      >
                        {selectedWorkflow.isEnabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleArchive()}
                        className="px-2 py-1 rounded border border-rose-300 text-rose-600 text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Archive className="w-3 h-3" /> Archive
                      </button>
                    </>
                  )}
                  <span className="text-[10px] text-stone-500">
                    Auto triggers: {selectedWorkflow.triggersEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>
              )}
              {versions.map((v) => (
                <div
                  key={v.id}
                  className={`p-2 rounded-lg border ${
                    v.id === activeDraftVersionId
                      ? 'border-stone-900 dark:border-zinc-300'
                      : 'border-stone-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDraftVersionId(v.id);
                        setDefinition(v.definitionJson);
                        setValidationResult(v.validationJson);
                      }}
                      className="font-semibold hover:underline cursor-pointer"
                    >
                      v{v.versionNumber} ({v.status})
                    </button>
                    {canPublish && v.status !== 'published' && v.status !== 'deprecated' && (
                      <button
                        type="button"
                        onClick={() => void handlePublish(v.id)}
                        className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" /> Publish
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-stone-500 truncate mt-1">
                    SHA-256: {v.definitionSha256.slice(0, 20)}…
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'runs' && (
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-stone-500">
                <History className="w-3.5 h-3.5" /> Recent Executions ({runs.length})
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleLoadRunDetail(r.id)}
                    className="w-full text-left p-2 rounded border border-stone-200 dark:border-zinc-800 hover:bg-stone-50 dark:hover:bg-zinc-800/50 cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px]">{r.id.slice(0, 8)}…</span>
                      <RunStatusBadge status={r.status} />
                    </div>
                    <div className="text-[10px] text-stone-500 mt-0.5">
                      v{r.workflowVersionNumber} · ${r.costUsdTotal.toFixed(4)}
                    </div>
                  </button>
                ))}
              </div>
              {selectedRunDetail && (
                <div className="pt-2 border-t border-stone-200 dark:border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <RunStatusBadge status={selectedRunDetail.run.status} />
                    <div className="flex items-center gap-1">
                      {canEdit && selectedRunDetail.run.status === 'awaiting_approval' && (
                        <button
                          type="button"
                          onClick={() => void handleRunAction(selectedRunDetail.run.id, 'resume')}
                          className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] cursor-pointer"
                        >
                          Resume
                        </button>
                      )}
                      {canEdit &&
                        ['queued', 'running', 'awaiting_approval'].includes(
                          selectedRunDetail.run.status
                        ) && (
                          <button
                            type="button"
                            onClick={() => void handleRunAction(selectedRunDetail.run.id, 'cancel')}
                            className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] flex items-center gap-1 cursor-pointer"
                          >
                            <Square className="w-2.5 h-2.5" /> Cancel
                          </button>
                        )}
                      {canPublish &&
                        ['queued', 'running'].includes(selectedRunDetail.run.status) && (
                          <button
                            type="button"
                            onClick={() => void handleRunAction(selectedRunDetail.run.id, 'recover')}
                            className="px-2 py-0.5 rounded border border-stone-300 dark:border-zinc-700 text-[10px] flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" /> Recover
                          </button>
                        )}
                    </div>
                  </div>
                  {selectedRunDetail.run.errorMessageRedacted && (
                    <div className="p-2 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[11px]">
                      {selectedRunDetail.run.errorCode}: {selectedRunDetail.run.errorMessageRedacted}
                    </div>
                  )}
                  <div className="space-y-1">
                    {selectedRunDetail.nodeRuns.map((nr) => (
                      <div key={nr.id} className="p-1.5 rounded border border-stone-200 dark:border-zinc-800 flex justify-between text-[11px]">
                        <span>{nr.nodeId} (#{nr.attempt})</span>
                        <span className="uppercase text-[10px] text-stone-500">{nr.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
