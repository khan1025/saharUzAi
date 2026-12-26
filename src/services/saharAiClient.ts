import { authService } from './authService';
import type {
  AiActionRequest,
  AiAuditLogEntry,
  AiBusinessAdvisorResponse,
  AiCommandCenterAlertItem,
  AiCommandCenterSummary,
  AiDailyBriefing,
  AiDailyBriefingConfig,
  AiKnowledgeDocument,
  AiModelConfig,
  AiPermission,
  AiPosClosingSummary,
  AiPredictiveForecastReport,
  AiRecommendationItem,
  AiReconciliationReport,
  AiReportRecord,
  AiReportType,
  AiShiftHandoverReport,
  AiSmartDocumentRecord,
  AiSmartReorderItem,
  AiSmartReorderPlan,
  AiSmartSearchHit,
  AiSmartSearchResult,
  AiSystemAlert,
  AiTaskRecurrence,
  AiTaskRecord,
  AiTaskStatus,
  AiUsageLogEntry,
  AlertPriorityLevel,
  ChatAttachmentPayload,
  PriceRoundingDirection,
  PriceRoundingMode,
  ReconciliationArea,
  ReconciliationDiscrepancy,
  SmartDocumentCategory,
  SmartInvoiceLineItem,
  SmartInvoiceRecord,
  SmartPriceChangePreviewItem,
  SmartPricePreviewReport,
  SmartSearchDomain,
  StructuredAiDataBlock,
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
  AiMemoryLayer,
  AiHistoricalRecallMatch,
  AiPersonalMemoryCategory,
  AiPersonalMemoryRecord,
  AiResearchSource,
  AiResearchRecord,
  AiKnowledgeGapType,
  AiKnowledgeGapRecord,
  AiGeneratedQuestionRecord,
  AiQuestionResponseRecord,
  AiProactiveConfig,
} from '../server/saharAiTypes';

export type {
  AiActionRequest,
  AiAuditLogEntry,
  AiBusinessAdvisorResponse,
  AiCommandCenterAlertItem,
  AiCommandCenterSummary,
  AiDailyBriefing,
  AiDailyBriefingConfig,
  AiKnowledgeDocument,
  AiModelConfig,
  AiPermission,
  AiPosClosingSummary,
  AiPredictiveForecastReport,
  AiRecommendationItem,
  AiReconciliationReport,
  AiReportRecord,
  AiReportType,
  AiShiftHandoverReport,
  AiSmartDocumentRecord,
  AiSmartReorderItem,
  AiSmartReorderPlan,
  AiSmartSearchHit,
  AiSmartSearchResult,
  AiSystemAlert,
  AiTaskRecurrence,
  AiTaskRecord,
  AiTaskStatus,
  AiUsageLogEntry,
  AlertPriorityLevel,
  ChatAttachmentPayload,
  PriceRoundingDirection,
  PriceRoundingMode,
  ReconciliationArea,
  ReconciliationDiscrepancy,
  SmartDocumentCategory,
  SmartInvoiceLineItem,
  SmartInvoiceRecord,
  SmartPriceChangePreviewItem,
  SmartPricePreviewReport,
  SmartSearchDomain,
  StructuredAiDataBlock,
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
  AiMemoryLayer,
  AiHistoricalRecallMatch,
  AiPersonalMemoryCategory,
  AiPersonalMemoryRecord,
  AiResearchSource,
  AiResearchRecord,
  AiKnowledgeGapType,
  AiKnowledgeGapRecord,
  AiGeneratedQuestionRecord,
  AiQuestionResponseRecord,
  AiProactiveConfig,
};

export interface PriceHistorySearchEntry {
  id: string;
  productId: string;
  productName: string;
  brand?: string;
  categoryId?: string;
  oldPrice: number;
  newPrice: number;
  costPrice?: number;
  diffAmount: number;
  diffPercent: number;
  changedBy: string;
  source: string;
  reason?: string;
  createdAt: string;
}

export interface SaharChatMessage {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolsUsed?: string[];
  timestamp?: number;
  isBusinessQuery?: boolean;
  intent?: string;
  provider?: string;
  suggestions?: string[];
  structuredData?: StructuredAiDataBlock;
  approval?: AiActionRequest;
  invoices?: SmartInvoiceRecord[];
  smartDocuments?: AiSmartDocumentRecord[];
  pricePreview?: SmartPricePreviewReport;
  searchResult?: AiSmartSearchResult;
  reconciliation?: AiReconciliationReport;
  dailyBriefing?: AiDailyBriefing;
  tasks?: AiTaskRecord[];
  knowledgeSources?: Array<{
    id: string;
    title: string;
    category: string;
    version: number;
    score: number;
    verificationStatus: string;
  }>;
  learnedItems?: Array<{
    id: string;
    title: string;
    category: string;
    action: 'CREATED' | 'UPDATED' | 'PENDING_APPROVAL';
    version: number;
  }>;
  pendingKnowledgeApproval?: AiKnowledgeApprovalRequest;
  historicalMatches?: AiHistoricalRecallMatch[];
  researchRecord?: AiResearchRecord;
  proactiveQuestion?: AiGeneratedQuestionRecord;
  personalMemoryUpdates?: AiPersonalMemoryRecord[];
  pendingPersonalConfirmation?: AiPersonalMemoryRecord;
  activeGapsCount?: number;
  sourceStrategy?: {
    strategyName: string;
    topic: string;
    providerName: string;
    isLive: boolean;
    retrievedAt: string;
    note?: string;
    sources?: Array<{ title: string; url: string; publicationDate?: string; tier?: string }>;
  };
  legalMeta?: {
    jurisdiction: string;
    sourcePortal: string;
    statuteTitle?: string;
    articleNumber?: string;
    effectiveDate?: string;
    versionStatus: 'CURRENT' | 'HISTORICAL' | 'UNVERIFIED_OFFLINE';
    disclaimer: string;
    officialLinks: Array<{ title: string; url: string }>;
  };
  report?: {
    id: string;
    reportType: AiReportType;
    title: string;
    period: string;
    rowsCount: number;
  };
  feedback?: {
    rating: 'up' | 'down';
    comment?: string;
    updatedAt: string;
  };
  isError?: boolean;
}

export interface SaharChatResponse {
  success: boolean;
  reply: string;
  toolsUsed: string[];
  provider: string;
  model?: string;
  conversationId?: string;
  intent?: string;
  reason?: string;
  suggestions?: string[];
  structuredData?: StructuredAiDataBlock;
  approval?: AiActionRequest;
  invoices?: SmartInvoiceRecord[];
  smartDocuments?: AiSmartDocumentRecord[];
  pricePreview?: SmartPricePreviewReport;
  searchResult?: AiSmartSearchResult;
  reconciliation?: AiReconciliationReport;
  dailyBriefing?: AiDailyBriefing;
  tasks?: AiTaskRecord[];
  knowledgeSources?: Array<{
    id: string;
    title: string;
    category: string;
    version: number;
    score: number;
    verificationStatus: string;
  }>;
  learnedItems?: Array<{
    id: string;
    title: string;
    category: string;
    action: 'CREATED' | 'UPDATED' | 'PENDING_APPROVAL';
    version: number;
  }>;
  pendingKnowledgeApproval?: AiKnowledgeApprovalRequest;
  historicalMatches?: AiHistoricalRecallMatch[];
  researchRecord?: AiResearchRecord;
  proactiveQuestion?: AiGeneratedQuestionRecord;
  personalMemoryUpdates?: AiPersonalMemoryRecord[];
  pendingPersonalConfirmation?: AiPersonalMemoryRecord;
  activeGapsCount?: number;
  sourceStrategy?: SaharChatMessage['sourceStrategy'];
  legalMeta?: SaharChatMessage['legalMeta'];
  report?: {
    id: string;
    reportType: AiReportType;
    title: string;
    period: string;
    rowsCount: number;
  };
  usage?: {
    latencyMs: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  error?: string;
}

export interface SaharConversationSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  lastMessageSnippet: string;
}

export interface SaharConversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  userId?: string;
  userName?: string;
  adminUserId?: string;
  adminUserName?: string;
  messages: SaharChatMessage[];
}

export interface SaharAiConfigResponse {
  success: boolean;
  config: AiModelConfig;
  role: string;
  effectivePermissions: AiPermission[];
}

export interface SystemHealthResponse {
  success: boolean;
  health: {
    checkedAt: string;
    status: 'HEALTHY' | 'ATTENTION_REQUIRED' | 'CRITICAL';
    ssotCheck: {
      analyticsTodayRevenue: number;
      posReportTodayRevenue: number;
      differenceUzs: number;
      consistent: boolean;
    };
    inventoryChecks: {
      negativeStockProducts: number;
      zeroCostActiveProducts: number;
      duplicateBarcodesCount: number;
      expiredBatchesWithQty: number;
    };
    posShiftChecks: {
      openShiftsCount: number;
      staleOpenShiftsOver24h: number;
      shiftsWithVarianceCount: number;
    };
    securityChecks: {
      recentAiErrorsCount: number;
      blockedInjectionCount: number;
      recentHighRiskEvents: Array<{
        id: string;
        action: string;
        actor: string;
        details: string;
        timestamp: string;
      }>;
    };
    anomalies: Array<{
      id: string;
      severity: 'INFO' | 'WARNING' | 'CRITICAL';
      category: string;
      title: string;
      details: string;
      affectedCount: number;
    }>;
  };
  alerts: AiSystemAlert[];
}

function getAuthHeaders(includeContentType = true): Record<string, string> {
  const headers = authService.getPosAuthHeaders();
  if (!includeContentType) {
    delete headers['Content-Type'];
  }
  return headers;
}

export const saharAiClient = {
  // 1. Chat (supports optional Smart Invoice / Document attachments + V2 autonomous options)
  async sendMessage(
    messages: SaharChatMessage[],
    conversationId?: string,
    attachments?: ChatAttachmentPayload[],
    options?: {
      pendingQuestionId?: string;
      skipProactiveQuestionId?: string;
      forceResearchRefresh?: boolean;
      sessionProactiveAskedCount?: number;
    }
  ): Promise<SaharChatResponse> {
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          messages: messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          conversationId,
          ...(attachments && attachments.length > 0 ? { attachments } : {}),
          ...(options?.pendingQuestionId ? { pendingQuestionId: options.pendingQuestionId } : {}),
          ...(options?.skipProactiveQuestionId ? { skipProactiveQuestionId: options.skipProactiveQuestionId } : {}),
          ...(options?.forceResearchRefresh ? { forceResearchRefresh: true } : {}),
          ...(options?.sessionProactiveAskedCount !== undefined
            ? { sessionProactiveAskedCount: options.sessionProactiveAskedCount }
            : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Server xatosi (HTTP ${res.status})`);
      }

      return data as SaharChatResponse;
    } catch (err: any) {
      return {
        success: false,
        reply: `Kechirasiz, so‘rovingizni qayta ishlashda xatolik yuz berdi: ${err?.message || 'Tarmoq xatosi'}`,
        toolsUsed: [],
        provider: 'error',
        error: err?.message || 'Tarmoq xatosi',
      };
    }
  },

  // 2. Conversations
  async getConversations(): Promise<SaharConversationSummary[]> {
    try {
      const res = await fetch('/api/ai/conversations', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.conversations || [];
    } catch {
      return [];
    }
  },

  async createConversation(title?: string): Promise<SaharConversation | null> {
    try {
      const res = await fetch('/api/ai/conversations', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ title }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.conversation || null;
    } catch {
      return null;
    }
  },

  async getConversation(id: string): Promise<SaharConversation | null> {
    try {
      const res = await fetch(`/api/ai/conversations/${encodeURIComponent(id)}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.conversation || null;
    } catch {
      return null;
    }
  },

  async deleteConversation(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/ai/conversations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return false;
      const data = await res.json();
      return !!data.success;
    } catch {
      return false;
    }
  },

  async updateTitle(id: string, title: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/ai/conversations/${encodeURIComponent(id)}/title`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ title }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      return !!data.success;
    } catch {
      return false;
    }
  },

  async sendFeedback(
    conversationId: string,
    messageId: string,
    rating: 'up' | 'down',
    comment?: string
  ): Promise<boolean> {
    const detailed = await this.sendFeedbackDetailed(conversationId, messageId, rating, comment);
    return detailed.success;
  },

  async sendFeedbackDetailed(
    conversationId: string,
    messageId: string,
    rating: 'up' | 'down',
    comment?: string
  ): Promise<{
    success: boolean;
    knowledgeUpdated?: boolean;
    knowledgeItemId?: string;
    version?: number;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/ai/conversations/${encodeURIComponent(conversationId)}/feedback`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ messageId, rating, comment }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return {
        success: !!data.success,
        knowledgeUpdated: Boolean(data.knowledgeUpdated),
        knowledgeItemId: data.knowledgeItemId,
        version: data.version,
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // 3. Config & Permissions
  async getConfig(): Promise<SaharAiConfigResponse | null> {
    try {
      const res = await fetch('/api/ai/config', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async updateConfig(patch: Partial<AiModelConfig>): Promise<{ success: boolean; config?: AiModelConfig; error?: string }> {
    try {
      const res = await fetch('/api/ai/config', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async getUsage(limit = 50): Promise<{
    success: boolean;
    summary?: { totalRequests: number; totalTokens: number; avgLatencyMs: number; errorCount: number };
    logs?: AiUsageLogEntry[];
  }> {
    try {
      const res = await fetch(`/api/ai/usage?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { success: false };
      return await res.json();
    } catch {
      return { success: false };
    }
  },

  // 4. Human-in-the-Loop Actions
  async listPendingActions(): Promise<AiActionRequest[]> {
    try {
      const res = await fetch('/api/ai/actions/pending', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.actions || [];
    } catch {
      return [];
    }
  },

  async listActionHistory(limit = 50): Promise<AiActionRequest[]> {
    try {
      const res = await fetch(`/api/ai/actions/history?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.actions || [];
    } catch {
      return [];
    }
  },

  async prepareAction(
    actionType: string,
    payload: Record<string, any>,
    conversationId?: string
  ): Promise<{ success: boolean; action?: AiActionRequest; error?: string }> {
    try {
      const res = await fetch('/api/ai/actions/prepare', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ actionType, payload, conversationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async approveAction(
    id: string,
    editedPayload?: Record<string, any>,
    comment?: string
  ): Promise<{ success: boolean; action?: AiActionRequest; execution?: any; error?: string }> {
    try {
      const res = await fetch(`/api/ai/actions/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ editedPayload, comment }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, action: data.action, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async rejectAction(
    id: string,
    reason?: string
  ): Promise<{ success: boolean; action?: AiActionRequest; error?: string }> {
    try {
      const res = await fetch(`/api/ai/actions/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // 5. Reports & Download (Blob download with auth headers — no window.open!)
  async generateReport(
    reportType: AiReportType,
    period?: string
  ): Promise<{ success: boolean; report?: AiReportRecord; error?: string }> {
    try {
      const res = await fetch('/api/ai/reports/generate', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ reportType, period }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listReports(limit = 40): Promise<AiReportRecord[]> {
    try {
      const res = await fetch(`/api/ai/reports?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.reports || [];
    } catch {
      return [];
    }
  },

  async downloadReport(
    id: string,
    format: 'csv' | 'xlsx' | 'json' | 'html'
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(
        `/api/ai/reports/${encodeURIComponent(id)}/download?format=${encodeURIComponent(format)}`,
        {
          method: 'GET',
          credentials: 'include',
          headers: getAuthHeaders(false),
        }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return { success: false, error: errData.error || `Yuklab olish xatosi (${res.status})` };
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const extMap = { csv: 'csv', xlsx: 'xls', json: 'json', html: 'html' } as const;
      const filename = match?.[1] || `sahar-report-${id}.${extMap[format]}`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Yuklab olishda xatolik' };
    }
  },

  // 6. System Audit & Health
  async getSystemHealth(): Promise<SystemHealthResponse | null> {
    try {
      const res = await fetch('/api/ai/system/health', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getSystemAnomalies(): Promise<SystemHealthResponse['health'] | null> {
    try {
      const res = await fetch('/api/ai/system/anomalies', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async getAuditHistory(limit = 80): Promise<AiAuditLogEntry[]> {
    try {
      const res = await fetch(`/api/ai/system/audit-history?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.logs || [];
    } catch {
      return [];
    }
  },

  // 7. Knowledge Base
  async listKnowledge(): Promise<AiKnowledgeDocument[]> {
    try {
      const res = await fetch('/api/ai/knowledge', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.documents || [];
    } catch {
      return [];
    }
  },

  async saveKnowledge(doc: {
    id?: string;
    title: string;
    category: AiKnowledgeDocument['category'];
    content: string;
    tags?: string[];
    isActive?: boolean;
  }): Promise<{ success: boolean; document?: AiKnowledgeDocument; error?: string }> {
    try {
      const isEdit = Boolean(doc.id);
      const url = isEdit ? `/api/ai/knowledge/${encodeURIComponent(doc.id!)}` : '/api/ai/knowledge';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(doc),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async deleteKnowledge(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // 8. Smart Invoice Processing (OCR -> Match -> Edit -> Confirm Receipt)
  async processInvoices(
    files: ChatAttachmentPayload[],
    conversationId?: string
  ): Promise<{ success: boolean; invoices?: SmartInvoiceRecord[]; error?: string }> {
    try {
      const res = await fetch('/api/ai/invoices/process', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ files, conversationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listInvoices(limit = 40): Promise<SmartInvoiceRecord[]> {
    try {
      const res = await fetch(`/api/ai/invoices?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.invoices || [];
    } catch {
      return [];
    }
  },

  async getInvoice(id: string): Promise<SmartInvoiceRecord | null> {
    try {
      const res = await fetch(`/api/ai/invoices/${encodeURIComponent(id)}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.invoice || null;
    } catch {
      return null;
    }
  },

  async updateInvoiceDraft(
    id: string,
    patch: Record<string, any>
  ): Promise<{ success: boolean; invoice?: SmartInvoiceRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/invoices/${encodeURIComponent(id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async confirmInvoice(
    id: string,
    options?: { allowDuplicateOverride?: boolean; notes?: string }
  ): Promise<{ success: boolean; invoice?: SmartInvoiceRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/invoices/${encodeURIComponent(id)}/confirm`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(options || {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, invoice: data.invoice, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async rejectInvoice(
    id: string,
    reason?: string
  ): Promise<{ success: boolean; invoice?: SmartInvoiceRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/invoices/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // =========================================================================
  // 9. DIGITAL ADMINISTRATOR 2.0 (ADMIN & SUPER_ADMIN ONLY)
  // =========================================================================

  // P0.1: AI Command Center
  async getCommandCenter(
    date?: string
  ): Promise<{ success: boolean; commandCenter?: AiCommandCenterSummary; error?: string }> {
    try {
      const qs = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`/api/ai/command-center${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P0.2: AI Daily Manager (Briefings + Scheduler Config)
  async getBriefings(
    limit = 14
  ): Promise<{ success: boolean; briefings?: AiDailyBriefing[]; config?: AiDailyBriefingConfig; error?: string }> {
    try {
      const res = await fetch(`/api/ai/briefings?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async generateBriefing(
    date?: string
  ): Promise<{ success: boolean; briefing?: AiDailyBriefing; error?: string }> {
    try {
      const res = await fetch('/api/ai/briefings/generate', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(date ? { date } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async updateBriefingConfig(
    patch: Partial<AiDailyBriefingConfig>
  ): Promise<{ success: boolean; config?: AiDailyBriefingConfig; error?: string }> {
    try {
      const res = await fetch('/api/ai/briefings/config', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P0.3: AI Smart Search
  async smartSearch(
    q: string,
    domain: SmartSearchDomain = 'ALL'
  ): Promise<{ success: boolean; searchResult?: AiSmartSearchResult; error?: string }> {
    try {
      const res = await fetch(
        `/api/ai/search?q=${encodeURIComponent(q)}&domain=${encodeURIComponent(domain)}`,
        {
          credentials: 'include',
          headers: getAuthHeaders(),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P0.4: Smart Reconciliation Engine
  async getReconciliation(): Promise<{
    success: boolean;
    reconciliation?: AiReconciliationReport;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/reconciliation', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P1.5: AI Task Manager
  async listTasks(filters?: {
    status?: AiTaskStatus;
    priority?: AlertPriorityLevel;
  }): Promise<AiTaskRecord[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.status) params.set('status', filters.status);
      if (filters?.priority) params.set('priority', filters.priority);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/ai/tasks${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.tasks || [];
    } catch {
      return [];
    }
  },

  async createTask(input: {
    title: string;
    description?: string;
    dueDate?: string;
    dueTime?: string;
    priority?: AlertPriorityLevel;
    recurrence?: AiTaskRecurrence;
    relatedModule?: string;
  }): Promise<{ success: boolean; task?: AiTaskRecord; error?: string }> {
    try {
      const res = await fetch('/api/ai/tasks', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(input),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async updateTask(
    id: string,
    patch: Partial<AiTaskRecord>
  ): Promise<{ success: boolean; task?: AiTaskRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/tasks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async deleteTask(id: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/ai/tasks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P1.6: Smart Reordering
  async getReorderPlan(
    horizonDays = 14
  ): Promise<{ success: boolean; plan?: AiSmartReorderPlan; error?: string }> {
    try {
      const res = await fetch(`/api/ai/reordering?horizonDays=${horizonDays}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P1.7: POS Closing & Shift Handover
  async getPosClosing(
    date?: string,
    actualCash?: number
  ): Promise<{ success: boolean; closing?: AiPosClosingSummary; error?: string }> {
    try {
      const params = new URLSearchParams();
      if (date) params.set('date', date);
      if (actualCash !== undefined && !Number.isNaN(actualCash)) params.set('actualCash', String(actualCash));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/ai/pos/closing${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listShiftReports(limit = 20): Promise<AiShiftHandoverReport[]> {
    try {
      const res = await fetch(`/api/ai/shift-reports?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.reports || [];
    } catch {
      return [];
    }
  },

  async generateShiftReport(
    operationalNotes?: string,
    date?: string
  ): Promise<{ success: boolean; report?: AiShiftHandoverReport; error?: string }> {
    try {
      const res = await fetch('/api/ai/shift-reports/generate', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ operationalNotes, date }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P2.8: AI Business Advisor
  async getBusinessAdvisor(): Promise<{
    success: boolean;
    advisor?: AiBusinessAdvisorResponse;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/advisor', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P3.11: Predictive Forecast
  async getForecast(
    horizonDays = 7
  ): Promise<{ success: boolean; forecast?: AiPredictiveForecastReport; error?: string }> {
    try {
      const res = await fetch(`/api/ai/forecast?horizonDays=${horizonDays}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // P2.9: Extended AI Document Assistant (7 Categories)
  async processSmartDocuments(
    files: ChatAttachmentPayload[],
    categoryHint?: SmartDocumentCategory,
    conversationId?: string
  ): Promise<{
    success: boolean;
    documents?: AiSmartDocumentRecord[];
    invoices?: SmartInvoiceRecord[];
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/documents/process', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ files, categoryHint, conversationId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listSmartDocuments(limit = 50): Promise<AiSmartDocumentRecord[]> {
    try {
      const res = await fetch(`/api/ai/documents?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.documents || [];
    } catch {
      return [];
    }
  },

  // P2.10: AI Voice Assistant (UZ/RU STT & Optional TTS)
  async transcribeVoice(
    audioBase64: string,
    mimeType: string,
    languageHint?: 'uz' | 'ru' | 'auto'
  ): Promise<{ success: boolean; transcript?: string; language?: string; error?: string }> {
    try {
      const res = await fetch('/api/ai/voice/transcribe', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ audioBase64, mimeType, languageHint }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ovozni tahlil qilishda xatolik' };
    }
  },

  async speakVoice(
    text: string,
    voiceName?: string
  ): Promise<{ success: boolean; audioBase64?: string; mimeType?: string; error?: string }> {
    try {
      const res = await fetch('/api/ai/voice/speak', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ text, voiceName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Ovoz yaratishda xatolik' };
    }
  },

  // Module 24: AI Smart Price Manager
  async previewSmartPrices(payload: {
    commandText?: string;
    scopeType?: 'INDIVIDUAL' | 'BRAND' | 'CATEGORY' | 'BULK_CSV' | 'COST_BASED';
    productQuery?: string;
    brand?: string;
    categoryId?: string;
    categoryQuery?: string;
    includeSubcategories?: boolean;
    excludeProductIds?: string[];
    excludeNames?: string[];
    csvText?: string;
    rows?: Array<{
      productId?: string;
      barcode?: string;
      sku?: string;
      name?: string;
      newPrice?: number;
      percentChange?: number;
      fixedDelta?: number;
    }>;
    adjustment?: {
      mode: 'FIXED_PRICE' | 'FIXED_DELTA' | 'PERCENT_CHANGE' | 'TARGET_MARGIN' | 'TARGET_MARKUP';
      value: number;
      roundingStep?: PriceRoundingMode;
      roundingDirection?: PriceRoundingDirection;
    };
  }): Promise<{ success: boolean; preview?: SmartPricePreviewReport; error?: string }> {
    try {
      const res = await fetch('/api/ai/prices/preview', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async getPriceHistory(filters?: {
    productId?: string;
    categoryId?: string;
    brand?: string;
    changedBy?: string;
    source?: string;
    dateFrom?: string;
    dateTo?: string;
    direction?: 'up' | 'down';
    q?: string;
    limit?: number;
  }): Promise<PriceHistorySearchEntry[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.productId) params.set('productId', filters.productId);
      if (filters?.categoryId) params.set('categoryId', filters.categoryId);
      if (filters?.brand) params.set('brand', filters.brand);
      if (filters?.changedBy) params.set('changedBy', filters.changedBy);
      if (filters?.source) params.set('source', filters.source);
      if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
      if (filters?.dateTo) params.set('dateTo', filters.dateTo);
      if (filters?.direction) params.set('direction', filters.direction);
      if (filters?.q) params.set('q', filters.q);
      if (filters?.limit) params.set('limit', String(filters.limit));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/ai/prices/history${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.history || [];
    } catch {
      return [];
    }
  },

  async previewPriceRestore(
    historyIds: string[]
  ): Promise<{ success: boolean; preview?: SmartPricePreviewReport; error?: string }> {
    try {
      const res = await fetch('/api/ai/prices/restore-preview', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ historyIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // Self-Learning AI Intelligence & Knowledge Center
  async getKnowledgeDashboard(): Promise<AiKnowledgeDashboardStats | null> {
    try {
      const res = await fetch('/api/ai/knowledge/dashboard', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.dashboard || null;
    } catch {
      return null;
    }
  },

  async listKnowledgeItems(filters?: {
    category?: string;
    verificationStatus?: string;
    includeArchived?: boolean;
    q?: string;
  }): Promise<AiKnowledgeItem[]> {
    try {
      const params = new URLSearchParams();
      if (filters?.category) params.set('category', filters.category);
      if (filters?.verificationStatus) params.set('verificationStatus', filters.verificationStatus);
      if (filters?.includeArchived) params.set('includeArchived', 'true');
      if (filters?.q) params.set('q', filters.q);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/ai/knowledge/items${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.items || [];
    } catch {
      return [];
    }
  },

  async saveKnowledgeItem(payload: {
    id?: string;
    knowledgeKey?: string;
    title: string;
    content: string;
    summary?: string;
    category: AiKnowledgeCategory;
    tags?: string[];
    visibilityScope?: 'ADMIN_ONLY' | 'STAFF_SAFE';
    verificationStatus?: 'VERIFIED' | 'PENDING' | 'REJECTED' | 'DISPUTED';
    reason?: string;
  }): Promise<{ success: boolean; item?: AiKnowledgeItem; action?: string; error?: string }> {
    try {
      const url = payload.id
        ? `/api/ai/knowledge/items/${encodeURIComponent(payload.id)}`
        : '/api/ai/knowledge/items';
      const method = payload.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async archiveKnowledgeItem(
    id: string,
    archived = true
  ): Promise<{ success: boolean; item?: AiKnowledgeItem; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/items/${encodeURIComponent(id)}/archive`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ archived }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async getKnowledgeItemVersions(id: string): Promise<{
    item?: AiKnowledgeItem;
    versions: AiKnowledgeVersion[];
    sources: AiKnowledgeSourceRecord[];
  }> {
    try {
      const res = await fetch(`/api/ai/knowledge/items/${encodeURIComponent(id)}/versions`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { versions: [], sources: [] };
      const data = await res.json();
      return {
        item: data.item,
        versions: data.versions || [],
        sources: data.sources || [],
      };
    } catch {
      return { versions: [], sources: [] };
    }
  },

  async restoreKnowledgeVersion(
    itemId: string,
    versionId: string
  ): Promise<{ success: boolean; item?: AiKnowledgeItem; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/items/${encodeURIComponent(itemId)}/restore`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ versionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listKnowledgeApprovals(
    status?: 'PENDING' | 'APPROVED' | 'REJECTED'
  ): Promise<AiKnowledgeApprovalRequest[]> {
    try {
      const qs = status ? `?status=${encodeURIComponent(status)}` : '';
      const res = await fetch(`/api/ai/knowledge/approvals${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.approvals || [];
    } catch {
      return [];
    }
  },

  async approveKnowledgeProposal(
    id: string,
    comment?: string
  ): Promise<{
    success: boolean;
    approval?: AiKnowledgeApprovalRequest;
    knowledgeItem?: AiKnowledgeItem;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/ai/knowledge/approvals/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ comment }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async rejectKnowledgeProposal(
    id: string,
    reason?: string
  ): Promise<{ success: boolean; approval?: AiKnowledgeApprovalRequest; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/approvals/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listMemories(): Promise<{ memories: AiMemoryRecord[]; relations: AiMemoryRelation[] }> {
    try {
      const res = await fetch('/api/ai/knowledge/memories', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { memories: [], relations: [] };
      const data = await res.json();
      return {
        memories: data.memories || [],
        relations: data.relations || [],
      };
    } catch {
      return { memories: [], relations: [] };
    }
  },

  async saveMemory(payload: {
    id?: string;
    memoryKey?: string;
    memoryType?: AiMemoryRecord['memoryType'];
    category?: AiKnowledgeCategory;
    subject: string;
    factText: string;
    importanceScore?: number;
    isPermanent?: boolean;
  }): Promise<{ success: boolean; memory?: AiMemoryRecord; error?: string }> {
    try {
      const res = await fetch('/api/ai/knowledge/memories', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async deleteMemory(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/ai/knowledge/memories/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async getLearningHistory(): Promise<{
    events: AiLearningEvent[];
    feedback: AiFeedbackRecord[];
    unansweredQueries: AiUnansweredQueryRecord[];
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/learning-history', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { events: [], feedback: [], unansweredQueries: [] };
      const data = await res.json();
      return {
        events: data.events || [],
        feedback: data.feedback || [],
        unansweredQueries: data.unansweredQueries || [],
      };
    } catch {
      return { events: [], feedback: [], unansweredQueries: [] };
    }
  },

  async resolveUnansweredQuery(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/ai/knowledge/unanswered/${encodeURIComponent(id)}/resolve`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async runSelfImprovementScan(): Promise<{
    success: boolean;
    scan?: AiSelfImprovementScanResult;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/self-improve/scan', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async getEvaluationData(): Promise<{
    results: AiEvaluationResult[];
    cases: AiEvaluationCase[];
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/evaluation', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { results: [], cases: [] };
      const data = await res.json();
      return {
        results: data.results || [],
        cases: data.cases || [],
      };
    } catch {
      return { results: [], cases: [] };
    }
  },

  async runEvaluationSuite(): Promise<{
    success: boolean;
    evaluation?: AiEvaluationResult;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/evaluation/run', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  // V2 Autonomous Self-Learning APIs (Conversation Archive, Personal Memory, Research, Gaps, Proactive Questions)
  async searchArchiveConversations(filters?: {
    q?: string;
    topic?: string;
    dateFrom?: string;
    dateTo?: string;
    limit?: number;
  }): Promise<{
    matches: AiHistoricalRecallMatch[];
    conversations: Array<{
      id: string;
      title: string;
      userId?: string;
      userName?: string;
      messageCount: number;
      createdAt: number;
      updatedAt: number;
      lastSnippet: string;
    }>;
  }> {
    try {
      const params = new URLSearchParams();
      if (filters?.q) params.set('q', filters.q);
      if (filters?.topic) params.set('topic', filters.topic);
      if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
      if (filters?.dateTo) params.set('dateTo', filters.dateTo);
      if (filters?.limit) params.set('limit', String(filters.limit));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/ai/knowledge/conversations${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { matches: [], conversations: [] };
      const data = await res.json();
      return {
        matches: data.matches || [],
        conversations: data.conversations || [],
      };
    } catch {
      return { matches: [], conversations: [] };
    }
  },

  async reconstructConversation(id: string): Promise<{
    success: boolean;
    conversation?: SaharConversation;
    summary?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/ai/knowledge/conversations/${encodeURIComponent(id)}/reconstruct`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listPersonalMemories(includeArchived = false): Promise<AiPersonalMemoryRecord[]> {
    try {
      const qs = includeArchived ? '?includeArchived=true' : '';
      const res = await fetch(`/api/ai/knowledge/personal-memory${qs}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.memories || [];
    } catch {
      return [];
    }
  },

  async savePersonalMemory(payload: {
    id?: string;
    category: AiPersonalMemoryCategory;
    title: string;
    content: string;
    factOrAssumption?: 'FACT' | 'ASSUMPTION';
    sensitivityLevel?: 'NORMAL' | 'SENSITIVE_CONFIRM_REQUIRED';
    confirmedByUser?: boolean;
    importanceScore?: number;
  }): Promise<{ success: boolean; memory?: AiPersonalMemoryRecord; error?: string }> {
    try {
      const isEdit = Boolean(payload.id);
      const url = isEdit
        ? `/api/ai/knowledge/personal-memory/${encodeURIComponent(payload.id!)}`
        : '/api/ai/knowledge/personal-memory';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async confirmPersonalMemory(
    id: string,
    confirm = true
  ): Promise<{ success: boolean; memory?: AiPersonalMemoryRecord; deleted?: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/personal-memory/${encodeURIComponent(id)}/confirm`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ confirm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async deletePersonalMemory(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/ai/knowledge/personal-memory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async listResearchRecords(limit = 40): Promise<AiResearchRecord[]> {
    try {
      const res = await fetch(`/api/ai/knowledge/research?limit=${limit}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.records || [];
    } catch {
      return [];
    }
  },

  async runWebResearch(payload: {
    query: string;
    topic?: string;
    forceRefresh?: boolean;
    ttlDays?: number;
  }): Promise<{
    success: boolean;
    record?: AiResearchRecord;
    reusedFromCache?: boolean;
    wasExpiredRefreshed?: boolean;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/research/run', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async refreshResearchRecord(id: string): Promise<{
    success: boolean;
    record?: AiResearchRecord;
    reusedFromCache?: boolean;
    wasExpiredRefreshed?: boolean;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/ai/knowledge/research/${encodeURIComponent(id)}/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listKnowledgeGaps(): Promise<AiKnowledgeGapRecord[]> {
    try {
      const res = await fetch('/api/ai/knowledge/gaps', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.gaps || [];
    } catch {
      return [];
    }
  },

  async scanKnowledgeGaps(): Promise<{
    success: boolean;
    gaps?: AiKnowledgeGapRecord[];
    newQuestionsCreated?: number;
    error?: string;
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/gaps/scan', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async dismissKnowledgeGap(id: string): Promise<{ success: boolean; gap?: AiKnowledgeGapRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/gaps/${encodeURIComponent(id)}/dismiss`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async listProactiveQuestions(): Promise<{
    questions: AiGeneratedQuestionRecord[];
    responses: AiQuestionResponseRecord[];
  }> {
    try {
      const res = await fetch('/api/ai/knowledge/questions', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return { questions: [], responses: [] };
      const data = await res.json();
      return {
        questions: data.questions || [],
        responses: data.responses || [],
      };
    } catch {
      return { questions: [], responses: [] };
    }
  },

  async answerProactiveQuestion(
    id: string,
    answerText: string
  ): Promise<{
    success: boolean;
    question?: AiGeneratedQuestionRecord;
    response?: AiQuestionResponseRecord;
    storedKnowledgeId?: string;
    storedMemoryId?: string;
    nextAdaptiveQuestion?: AiGeneratedQuestionRecord;
    error?: string;
  }> {
    try {
      const res = await fetch(`/api/ai/knowledge/questions/${encodeURIComponent(id)}/answer`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ answerText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async postponeProactiveQuestion(
    id: string,
    hours = 24
  ): Promise<{ success: boolean; question?: AiGeneratedQuestionRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/questions/${encodeURIComponent(id)}/postpone`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({ hours }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async skipProactiveQuestion(
    id: string
  ): Promise<{ success: boolean; question?: AiGeneratedQuestionRecord; error?: string }> {
    try {
      const res = await fetch(`/api/ai/knowledge/questions/${encodeURIComponent(id)}/skip`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },

  async getProactiveConfig(): Promise<AiProactiveConfig | null> {
    try {
      const res = await fetch('/api/ai/knowledge/proactive-config', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.config || null;
    } catch {
      return null;
    }
  },

  async updateProactiveConfig(
    patch: Partial<AiProactiveConfig>
  ): Promise<{ success: boolean; config?: AiProactiveConfig; error?: string }> {
    try {
      const res = await fetch('/api/ai/knowledge/proactive-config', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { success: false, error: data.error || `HTTP ${res.status}` };
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Tarmoq xatosi' };
    }
  },
};



