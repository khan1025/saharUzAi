import type { Express, Request, Response } from 'express';
import { db } from '../services/database';
import { normalizeRole } from './adminSecurity';
import { processSaharAiChat } from './saharAiEngine';
import { saharAiConversationService } from '../services/saharAiConversationService';
import {
  canUserAccessSaharAi,
  hasAiPermission,
  resolveEffectiveAiPermissions,
} from './saharAiPermissions';
import { saharAiActionEngine } from './saharAiActionEngine';
import {
  formatReportExport,
  generateAndSaveBusinessReport,
  runSystemIntelligenceAudit,
} from './saharAiReportsAndAudit';
import { saharAiKnowledgeBase } from './saharAiKnowledgeBase';
import { saharAiMemoryEngine } from './saharAiMemoryEngine';
import { saharAiLearningEngine } from './saharAiLearningEngine';
import { saharAiPersonalIntelligenceService } from './saharAiPersonalIntelligenceService';
import { saharAiProactiveQuestionEngine } from './saharAiProactiveQuestionEngine';
import { saharAiWebResearchService } from './saharAiWebResearchService';
import { executeSaharAiTool } from './saharAiTools';
import { saharAiInvoiceService } from './saharAiInvoiceService';
import {
  generateDailyBriefing,
  getBriefingConfig,
  getCommandCenterSummary,
  runReconciliationAudit,
  smartSearch,
  updateBriefingConfig,
} from './saharAiAdminCoreService';
import {
  createAiTask,
  generateBusinessAdvisorInsights,
  generatePredictiveForecast,
  generateShiftHandoverReport,
  generateSmartReorderPlan,
  getPosClosingSummary,
  listAiTasks,
  updateAiTask,
} from './saharAiOperationsService';
import {
  getSearchablePriceHistory,
  parseAndPreviewNaturalPriceCommand,
  preparePriceRestorationPreview,
  previewBulkPriceChange,
} from './saharAiPriceManagerService';
import { synthesizeVoiceReply, transcribeVoiceMessage } from './saharAiVoiceService';
import {
  AiPermission,
  AiReportType,
  ChatAttachmentPayload,
  SmartDocumentCategory,
  SmartSearchDomain,
  UserAuthContext,
} from './saharAiTypes';

export interface MountSaharAiDeps {
  authenticateStaffRequest: (req: Request) => { valid: boolean; user?: any; session?: any; error?: string };
  requireRole: (...allowedRoles: string[]) => (req: Request, res: Response, next: () => void) => void;
  requireSuperAdminAuth: (req: Request, res: Response, next: () => void) => void;
  saveDbToDiskAtomic: () => void;
}

const rateBuckets = new Map<string, { windowStartMs: number; count: number }>();

function buildAuthContext(adminUser: any): UserAuthContext {
  return {
    userRole: normalizeRole(adminUser?.role),
    userId: String(adminUser?.id || 'staff'),
    userName: String(adminUser?.name || adminUser?.username || 'Xodim'),
    userPermissions: Array.isArray(adminUser?.permissions) ? adminUser.permissions : [],
    branch: adminUser?.branch,
  };
}

export function mountSaharAiRoutes(app: Express, deps: MountSaharAiDeps): void {
  const { requireRole, requireSuperAdminAuth, saveDbToDiskAtomic } = deps;

  // SAHAR AI accepts super_admin, admin, operator, cashier (row/permission scoped per role)
  const requireSaharAiAccess = requireRole('super_admin', 'admin', 'operator', 'cashier');
  // Digital Administrator 2.0 & Module 24 are strictly ADMIN & SUPER_ADMIN only
  const requireDigitalAdmin = requireRole('super_admin', 'admin');

  const checkAiRateLimit = (req: Request, res: Response, next: () => void) => {
    const user = (req as any).adminUser;
    const key = String(user?.id || req.ip || 'anon');
    const limit = Math.max(5, Number(db.getAiModelConfig()?.rateLimitPerMinute) || 30);
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now - bucket.windowStartMs > 60_000) {
      rateBuckets.set(key, { windowStartMs: now, count: 1 });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      res.status(429).json({
        success: false,
        error: `So‘rovlar limiti oshib ketdi (daqiqasiga maksimal ${limit} ta so‘rov). Biroz kuting.`,
      });
      return;
    }
    next();
  };

  // =========================================================================
  // 1. UNIVERSAL CHAT ENDPOINTS (/api/ai/chat & /api/admin/sahar-ai/chat)
  // =========================================================================
  const handleChat = async (req: Request, res: Response) => {
    try {
      const adminUser = (req as any).adminUser;
      const authCtx = buildAuthContext(adminUser);

      if (!canUserAccessSaharAi(authCtx.userRole)) {
        res.status(403).json({ success: false, error: 'SAHAR AI ga kirish ruxsat etilmagan (403 Forbidden)' });
        return;
      }

      const {
        messages,
        conversationId,
        attachments,
        pendingQuestionId,
        skipProactiveQuestionId,
        forceResearchRefresh,
        sessionProactiveAskedCount,
      } = req.body || {};
      const validAttachments: ChatAttachmentPayload[] = Array.isArray(attachments)
        ? attachments.filter((a: any) => a && a.mimeType && a.base64Data)
        : [];
      const incomingMessages =
        Array.isArray(messages) && messages.length > 0
          ? messages
          : validAttachments.length > 0
          ? [{ role: 'user', content: 'Mana shu nakladnoyni o‘qib, mahsulotlarni tayyorlab ber.' }]
          : [];

      if (incomingMessages.length === 0) {
        res.status(400).json({ success: false, error: 'Xabarlar ro‘yxati yoki fayl kiritilishi shart' });
        return;
      }

      if (conversationId) {
        const lookup = saharAiConversationService.getConversation(
          String(conversationId),
          authCtx.userId,
          authCtx.userRole
        );
        if (lookup.forbidden) {
          res.status(403).json({ success: false, error: 'Boshqa foydalanuvchi suhbatiga kirish taqiqlangan (403 Forbidden)' });
          return;
        }
      }

      if (skipProactiveQuestionId && saharAiPersonalIntelligenceService.isAuthorizedAdmin(authCtx)) {
        saharAiProactiveQuestionEngine.skipQuestion(String(skipProactiveQuestionId));
      }

      const result = await processSaharAiChat(incomingMessages, authCtx, conversationId, validAttachments, {
        pendingQuestionId: pendingQuestionId ? String(pendingQuestionId) : undefined,
        skipProactiveQuestionId: skipProactiveQuestionId ? String(skipProactiveQuestionId) : undefined,
        forceResearchRefresh: Boolean(forceResearchRefresh),
        sessionProactiveAskedCount: Number(sessionProactiveAskedCount || 0),
      });

      if (conversationId) {
        const lastUserMsg = [...incomingMessages].reverse().find((m) => m.role === 'user');
        if (lastUserMsg) {
          const attNote =
            validAttachments.length > 0
              ? `\n📎 *Yuklangan fayllar:* ${validAttachments.map((a) => a.fileName).join(', ')}`
              : '';
          saharAiConversationService.addMessage(
            String(conversationId),
            {
              role: 'user',
              content: `${String(lastUserMsg.content || '')}${attNote}`,
              attachmentsMeta:
                validAttachments.length > 0
                  ? validAttachments.map((a) => ({ fileName: a.fileName, mimeType: a.mimeType }))
                  : undefined,
            },
            authCtx.userId,
            authCtx.userRole,
            authCtx.userName
          );
        }
        saharAiConversationService.addMessage(
          String(conversationId),
          {
            role: 'assistant',
            content: result.reply,
            toolsUsed: result.toolsUsed,
            intent: result.intent,
            provider: result.provider,
            suggestions: result.suggestions,
            isBusinessQuery: result.toolsUsed.length > 0,
            relatedKnowledgeIds: result.knowledgeSources?.map((k) => k.id),
            researchRecordIds: result.researchRecord ? [result.researchRecord.id] : undefined,
            structuredData: result.structuredData,
            approval: result.approval,
            invoices: result.invoices,
            smartDocuments: result.smartDocuments,
            pricePreview: result.pricePreview,
            searchResult: result.searchResult,
            reconciliation: result.reconciliation,
            dailyBriefing: result.dailyBriefing,
            tasks: result.tasks,
            report: result.report,
            knowledgeSources: result.knowledgeSources,
            learnedItems: result.learnedItems,
            historicalMatches: result.historicalMatches,
            researchRecord: result.researchRecord,
            proactiveQuestion: result.proactiveQuestion,
            personalMemoryUpdates: result.personalMemoryUpdates,
            pendingPersonalConfirmation: result.pendingPersonalConfirmation,
            sourceStrategy: result.sourceStrategy,
            legalMeta: result.legalMeta,
          },
          authCtx.userId,
          authCtx.userRole,
          authCtx.userName
        );
      }

      saveDbToDiskAtomic();

      res.json({
        success: result.success,
        reply: result.reply,
        toolsUsed: result.toolsUsed,
        provider: result.provider,
        model: result.model,
        intent: result.intent,
        reason: result.reason,
        suggestions: result.suggestions || [],
        structuredData: result.structuredData,
        approval: result.approval,
        invoices: result.invoices,
        smartDocuments: result.smartDocuments,
        pricePreview: result.pricePreview,
        searchResult: result.searchResult,
        reconciliation: result.reconciliation,
        dailyBriefing: result.dailyBriefing,
        tasks: result.tasks,
        report: result.report,
        knowledgeSources: result.knowledgeSources,
        learnedItems: result.learnedItems,
        pendingKnowledgeApproval: result.pendingKnowledgeApproval,
        historicalMatches: result.historicalMatches,
        researchRecord: result.researchRecord,
        proactiveQuestion: result.proactiveQuestion,
        personalMemoryUpdates: result.personalMemoryUpdates,
        pendingPersonalConfirmation: result.pendingPersonalConfirmation,
        activeGapsCount: result.activeGapsCount,
        sourceStrategy: result.sourceStrategy,
        legalMeta: result.legalMeta,
        usage: result.usage,
        conversationId,
      });
    } catch (err: any) {
      console.error('[SAHAR AI Chat Error]', err);
      res.status(500).json({ success: false, error: err?.message || 'Ichki server xatosi' });
    }
  };

  app.post('/api/ai/chat', requireSaharAiAccess, checkAiRateLimit, handleChat);
  app.post('/api/admin/sahar-ai/chat', requireSaharAiAccess, checkAiRateLimit, handleChat);

  // =========================================================================
  // 2. CONVERSATION MANAGEMENT (Strict Anti-IDOR Isolation)
  // =========================================================================
  const handleListConversations = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const list = saharAiConversationService.getConversations(authCtx.userId || 'staff', authCtx.userRole);
      const conversations = list.map((c) => {
        const last = c.messages[c.messages.length - 1];
        return {
          id: c.id,
          title: c.title,
          userId: c.userId,
          userName: c.userName,
          createdAt: new Date(c.createdAt).getTime(),
          updatedAt: new Date(c.updatedAt).getTime(),
          messageCount: c.messages.length,
          lastMessageSnippet: last ? String(last.content || '').slice(0, 80) : '',
        };
      });
      res.json({ success: true, conversations });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  const handleCreateConversation = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { title } = req.body || {};
      const conversation = saharAiConversationService.createConversation(
        authCtx.userId || 'staff',
        authCtx.userName,
        title,
        authCtx.userRole
      );
      res.json({ success: true, conversation });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  const handleGetConversation = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const lookup = saharAiConversationService.getConversation(req.params.id, authCtx.userId, authCtx.userRole);
      if (lookup.forbidden) {
        res.status(403).json({ success: false, error: 'Ushbu suhbatga kirish ruxsat etilmagan (403 Forbidden)' });
        return;
      }
      if (!lookup.conversation) {
        res.status(404).json({ success: false, error: 'Suhbat topilmadi' });
        return;
      }
      res.json({ success: true, conversation: lookup.conversation });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  const handleUpdateConversationTitle = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { title } = req.body || {};
      if (!title || !String(title).trim()) {
        res.status(400).json({ success: false, error: 'Yangi sarlavha kiritilmadi' });
        return;
      }
      const result = saharAiConversationService.updateTitle(
        req.params.id,
        String(title),
        authCtx.userId,
        authCtx.userRole
      );
      if (result.forbidden) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan (403 Forbidden)' });
        return;
      }
      if (!result.ok) {
        res.status(404).json({ success: false, error: 'Suhbat topilmadi' });
        return;
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  const handleDeleteConversation = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const result = saharAiConversationService.deleteConversation(req.params.id, authCtx.userId, authCtx.userRole);
      if (result.forbidden) {
        res.status(403).json({ success: false, error: 'Boshqa foydalanuvchi suhbatini o‘chirish mumkin emas (403 Forbidden)' });
        return;
      }
      if (!result.ok) {
        res.status(404).json({ success: false, error: 'Suhbat topilmadi' });
        return;
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  const handleFeedback = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { messageId, rating, comment } = req.body || {};
      if (!messageId || (rating !== 'up' && rating !== 'down')) {
        res.status(400).json({ success: false, error: 'messageId va rating (up|down) majburiy' });
        return;
      }
      const lookup = saharAiConversationService.getConversation(req.params.id, authCtx.userId, authCtx.userRole);
      if (lookup.forbidden) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      const convMsgs = lookup.conversation?.messages || [];
      const targetIdx = convMsgs.findIndex((m) => m.id === String(messageId));
      const targetMsg = targetIdx >= 0 ? convMsgs[targetIdx] : undefined;
      const prevUserMsg =
        targetIdx > 0
          ? [...convMsgs.slice(0, targetIdx)].reverse().find((m) => m.role === 'user')
          : undefined;

      const result = saharAiConversationService.setMessageFeedback(
        req.params.id,
        String(messageId),
        rating,
        comment ? String(comment) : undefined,
        authCtx.userId || 'staff',
        authCtx.userRole
      );
      if (result.forbidden) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      if (!result.ok) {
        res.status(404).json({ success: false, error: 'Suhbat yoki xabar topilmadi' });
        return;
      }

      const fbRes = saharAiLearningEngine.recordUiFeedback({
        conversationId: req.params.id,
        messageId: String(messageId),
        rating,
        comment: comment ? String(comment) : undefined,
        userQuery: prevUserMsg?.content,
        previousAiReply: targetMsg?.content,
        authContext: authCtx,
      });
      saveDbToDiskAtomic();

      res.json({
        success: true,
        feedback: fbRes.feedback,
        knowledgeUpdated: fbRes.knowledgeUpdated,
        knowledgeItemId: fbRes.knowledgeItemId,
        version: fbRes.version,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  app.get('/api/ai/conversations', requireSaharAiAccess, handleListConversations);
  app.post('/api/ai/conversations', requireSaharAiAccess, handleCreateConversation);
  app.get('/api/ai/conversations/:id', requireSaharAiAccess, handleGetConversation);
  app.put('/api/ai/conversations/:id', requireSaharAiAccess, handleUpdateConversationTitle);
  app.put('/api/ai/conversations/:id/title', requireSaharAiAccess, handleUpdateConversationTitle);
  app.delete('/api/ai/conversations/:id', requireSaharAiAccess, handleDeleteConversation);
  app.post('/api/ai/conversations/:id/feedback', requireSaharAiAccess, handleFeedback);

  // Backwards-compatible aliases
  app.get('/api/admin/sahar-ai/conversations', requireSaharAiAccess, handleListConversations);
  app.post('/api/admin/sahar-ai/conversations', requireSaharAiAccess, handleCreateConversation);
  app.get('/api/admin/sahar-ai/conversations/:id', requireSaharAiAccess, handleGetConversation);
  app.put('/api/admin/sahar-ai/conversations/:id/title', requireSaharAiAccess, handleUpdateConversationTitle);
  app.delete('/api/admin/sahar-ai/conversations/:id', requireSaharAiAccess, handleDeleteConversation);

  // =========================================================================
  // 3. SSOT ANALYTICS QUICK METRICS (/api/ai/analytics/:metric)
  // =========================================================================
  const METRIC_TOOL_MAP: Record<string, { tool: string; perm: AiPermission }> = {
    sales: { tool: 'get_today_sales', perm: 'ai.pos.read' },
    finance: { tool: 'get_financial_summary', perm: 'ai.finance.read' },
    inventory: { tool: 'get_inventory_summary', perm: 'ai.inventory.read' },
    pos: { tool: 'get_pos_shift_analytics', perm: 'ai.pos.read' },
    suppliers: { tool: 'get_supplier_analytics', perm: 'ai.suppliers.read' },
    customers: { tool: 'get_customer_statistics', perm: 'ai.customers.read' },
    cashback: { tool: 'get_cashback_statistics', perm: 'ai.customers.read' },
    orders: { tool: 'get_orders_summary', perm: 'ai.orders.read' },
    forecast: { tool: 'get_sales_and_demand_forecast', perm: 'ai.sales.read' },
  };

  app.get('/api/ai/analytics/:metric', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const spec = METRIC_TOOL_MAP[String(req.params.metric || '').toLowerCase()];
      if (!spec) {
        res.status(404).json({ success: false, error: 'Noma’lum analitika metriki' });
        return;
      }
      if (!hasAiPermission(authCtx, spec.perm)) {
        res.status(403).json({ success: false, error: `Ruxsat berilmagan (${spec.perm})` });
        return;
      }
      const toolResult = executeSaharAiTool(spec.tool, req.query as Record<string, any>, authCtx);
      if (toolResult.blocked) {
        res.status(403).json({ success: false, error: toolResult.summary });
        return;
      }
      res.json({ success: true, metric: req.params.metric, result: toolResult });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 4. HUMAN-IN-THE-LOOP ACTION ENGINE (/api/ai/actions/*)
  // =========================================================================
  app.get('/api/ai/actions/pending', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const allPending = saharAiActionEngine.listPending();
      const visible = hasAiPermission(authCtx, 'ai.actions.approve')
        ? allPending
        : allPending.filter((a) => a.requestedById === authCtx.userId);
      res.json({ success: true, actions: visible });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/actions/history', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const all = saharAiActionEngine.listHistory(limit);
      const visible =
        hasAiPermission(authCtx, 'ai.actions.approve') || hasAiPermission(authCtx, 'ai.system.audit')
          ? all
          : all.filter((a) => a.requestedById === authCtx.userId);
      res.json({ success: true, actions: visible });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/actions/:id', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const action = saharAiActionEngine.getActionById(req.params.id);
      if (!action) {
        res.status(404).json({ success: false, error: 'Amal topilmadi' });
        return;
      }
      if (
        !hasAiPermission(authCtx, 'ai.actions.approve') &&
        !hasAiPermission(authCtx, 'ai.system.audit') &&
        action.requestedById !== authCtx.userId
      ) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      res.json({ success: true, action });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/ai/actions/prepare', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { actionType, payload, conversationId } = req.body || {};
      if (!actionType) {
        res.status(400).json({ success: false, error: 'actionType kiritilishi shart' });
        return;
      }
      const result = saharAiActionEngine.prepareAction({
        actionType,
        payload: payload || {},
        authContext: authCtx,
        conversationId,
      });
      if (!result.success) {
        res.status(result.statusCode || 400).json({ success: false, error: result.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, action: result.actionRequest });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/ai/actions/:id/approve', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { editedPayload, comment } = req.body || {};
      const result = saharAiActionEngine.approveAndExecuteAction({
        actionId: req.params.id,
        approverContext: authCtx,
        editedPayload,
        comment,
      });
      saveDbToDiskAtomic();
      if (!result.success) {
        res.status(result.statusCode || 400).json({
          success: false,
          error: result.error,
          action: result.actionRequest,
        });
        return;
      }
      res.json({
        success: true,
        action: result.actionRequest,
        execution: result.execution,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/ai/actions/:id/reject', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { reason } = req.body || {};
      const result = saharAiActionEngine.rejectAction({
        actionId: req.params.id,
        actorContext: authCtx,
        reason,
      });
      saveDbToDiskAtomic();
      if (!result.success) {
        res.status(result.statusCode || 400).json({ success: false, error: result.error });
        return;
      }
      res.json({ success: true, action: result.actionRequest });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 5. STRUCTURED REPORTS & EXPORT (/api/ai/reports/*)
  // =========================================================================
  app.post('/api/ai/reports/generate', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.reports.export')) {
        res.status(403).json({ success: false, error: 'Hisobot yaratish huquqi yo‘q (ai.reports.export)' });
        return;
      }
      const { reportType, period } = req.body || {};
      const report = generateAndSaveBusinessReport({
        reportType: (String(reportType || 'KUNLIK').toUpperCase() as AiReportType),
        period,
        actorId: authCtx.userId || 'admin',
        actorName: authCtx.userName || 'Administrator',
        actorRole: authCtx.userRole || 'admin',
      });
      saveDbToDiskAtomic();
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/reports', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.reports.export')) {
        res.status(403).json({ success: false, error: 'Hisobotlarni ko‘rish huquqi yo‘q' });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      res.json({ success: true, reports: db.getAiReports(limit) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/reports/:id', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.reports.export')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      const report = db.getAiReportById(req.params.id);
      if (!report) {
        res.status(404).json({ success: false, error: 'Hisobot topilmadi' });
        return;
      }
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/reports/:id/download', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.reports.export')) {
        res.status(403).json({ success: false, error: 'Yuklab olish huquqi yo‘q' });
        return;
      }
      const report = db.getAiReportById(req.params.id);
      if (!report) {
        res.status(404).json({ success: false, error: 'Hisobot topilmadi' });
        return;
      }
      const rawFmt = String(req.query.format || 'csv').toLowerCase();
      const format = (['csv', 'xlsx', 'json', 'html'].includes(rawFmt) ? rawFmt : 'csv') as 'csv' | 'xlsx' | 'json' | 'html';
      const exported = formatReportExport(report, format);
      res.setHeader('Content-Type', exported.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.send(exported.content);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 6. SYSTEM INTELLIGENCE AUDIT & ANOMALIES (/api/ai/system/*)
  // =========================================================================
  app.get('/api/ai/system/health', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.system.audit')) {
        res.status(403).json({ success: false, error: 'Tizim auditi ruxsati yo‘q (ai.system.audit)' });
        return;
      }
      const audit = runSystemIntelligenceAudit();
      const alerts = db.getAiSystemAlerts().slice(0, 25);
      res.json({ success: true, health: audit, alerts });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/system/anomalies', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.system.audit')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      const audit = runSystemIntelligenceAudit();
      res.json({
        success: true,
        status: audit.status,
        ssotCheck: audit.ssotCheck,
        anomalies: audit.anomalies,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/system/audit-history', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.system.audit')) {
        res.status(403).json({ success: false, error: 'Audit tarixi faqat Admin / Super Admin uchun' });
        return;
      }
      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
      res.json({ success: true, logs: db.getAiAuditLogs(limit) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 7. KNOWLEDGE BASE (/api/ai/knowledge)
  // =========================================================================
  app.get('/api/ai/knowledge', requireSaharAiAccess, (_req: Request, res: Response) => {
    try {
      res.json({ success: true, documents: saharAiKnowledgeBase.listDocuments(true) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/ai/knowledge', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.system.audit')) {
        res.status(403).json({ success: false, error: 'Bilimlar bazasini tahrirlash huquqi yo‘q' });
        return;
      }
      const { title, category, content, tags, isActive } = req.body || {};
      if (!title || !content) {
        res.status(400).json({ success: false, error: 'title va content majburiy' });
        return;
      }
      const doc = saharAiKnowledgeBase.upsertDocument({
        title: String(title),
        category: category || 'CUSTOM',
        content: String(content),
        tags: Array.isArray(tags) ? tags : [],
        isActive,
        updatedBy: authCtx.userName || authCtx.userId || 'admin',
      });
      db.insertAiAuditLog({
        eventType: 'KNOWLEDGE_UPDATED',
        actorId: authCtx.userId || 'admin',
        actorName: authCtx.userName || 'Admin',
        actorRole: authCtx.userRole || 'admin',
        details: `Bilimlar bazasi hujjati yaratildi: ${doc.title}`,
      });
      saveDbToDiskAtomic();
      res.json({ success: true, document: doc });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/ai/knowledge/:id', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.system.audit')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      const { title, category, content, tags, isActive } = req.body || {};
      if (!title || !content) {
        res.status(400).json({ success: false, error: 'title va content majburiy' });
        return;
      }
      const doc = saharAiKnowledgeBase.upsertDocument({
        id: req.params.id,
        title: String(title),
        category: category || 'CUSTOM',
        content: String(content),
        tags: Array.isArray(tags) ? tags : [],
        isActive,
        updatedBy: authCtx.userName || authCtx.userId || 'admin',
      });
      db.insertAiAuditLog({
        eventType: 'KNOWLEDGE_UPDATED',
        actorId: authCtx.userId || 'admin',
        actorName: authCtx.userName || 'Admin',
        actorRole: authCtx.userRole || 'admin',
        details: `Bilimlar bazasi hujjati yangilandi: ${doc.title}`,
      });
      saveDbToDiskAtomic();
      res.json({ success: true, document: doc });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete('/api/ai/knowledge/:id', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.system.audit')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      const deleted = saharAiKnowledgeBase.deleteDocument(req.params.id);
      if (!deleted) {
        res.status(400).json({ success: false, error: 'Tizim hujjatini o‘chirib bo‘lmaydi yoki hujjat topilmadi' });
        return;
      }
      db.insertAiAuditLog({
        eventType: 'KNOWLEDGE_UPDATED',
        actorId: authCtx.userId || 'admin',
        actorName: authCtx.userName || 'Admin',
        actorRole: authCtx.userRole || 'admin',
        details: `Bilimlar bazasi hujjati o‘chirildi: ${req.params.id}`,
      });
      saveDbToDiskAtomic();
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 8. MODEL CONFIG & USAGE TELEMETRY (Super Admin manage; Staff read own perms)
  // =========================================================================
  app.get('/api/ai/config', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const cfg = db.getAiModelConfig();
      res.json({
        success: true,
        config: cfg,
        role: authCtx.userRole,
        effectivePermissions: Array.from(resolveEffectiveAiPermissions(authCtx)),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/ai/config', requireSuperAdminAuth, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const patch = req.body || {};
      const updated = db.updateAiModelConfig(
        {
          ...(patch.primaryModel ? { primaryModel: String(patch.primaryModel).trim() } : {}),
          ...(patch.fallbackModel ? { fallbackModel: String(patch.fallbackModel).trim() } : {}),
          ...(patch.maxToolIterations !== undefined ? { maxToolIterations: Math.min(8, Math.max(1, Number(patch.maxToolIterations) || 5)) } : {}),
          ...(patch.actionExpiryMinutes !== undefined ? { actionExpiryMinutes: Math.min(180, Math.max(5, Number(patch.actionExpiryMinutes) || 30)) } : {}),
          ...(patch.rateLimitPerMinute !== undefined ? { rateLimitPerMinute: Math.min(120, Math.max(5, Number(patch.rateLimitPerMinute) || 30)) } : {}),
          ...(patch.enableAlgorithmicFallback !== undefined ? { enableAlgorithmicFallback: Boolean(patch.enableAlgorithmicFallback) } : {}),
        },
        authCtx.userName || 'Super Admin'
      );
      db.insertAiAuditLog({
        eventType: 'CONFIG_UPDATED',
        actorId: authCtx.userId || 'adm-super',
        actorName: authCtx.userName || 'Super Admin',
        actorRole: authCtx.userRole || 'super_admin',
        details: `AI model konfiguratsiyasi yangilandi (${updated.primaryModel})`,
      });
      saveDbToDiskAtomic();
      res.json({ success: true, config: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/usage', requireSuperAdminAuth, (req: Request, res: Response) => {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
      const logs = db.getAiUsageLogs(limit);
      const totalTokens = logs.reduce((s, l) => s + (l.totalTokens || 0), 0);
      const avgLatencyMs = logs.length > 0 ? Math.round(logs.reduce((s, l) => s + (l.latencyMs || 0), 0) / logs.length) : 0;
      const errorCount = logs.filter((l) => !l.success).length;
      res.json({
        success: true,
        summary: {
          totalRequests: logs.length,
          totalTokens,
          avgLatencyMs,
          errorCount,
        },
        logs,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 9. AI SMART INVOICE PROCESSING (/api/ai/invoices/*)
  // =========================================================================
  const handleProcessInvoices = async (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.inventory.adjust')) {
        res.status(403).json({
          success: false,
          error: 'Nakladnoy o‘qish va omborga kirim qilish huquqi yo‘q (ai.inventory.adjust)',
        });
        return;
      }

      const body = req.body || {};
      const files: ChatAttachmentPayload[] = Array.isArray(body.files)
        ? body.files
        : body.mimeType && body.base64Data
        ? [{ fileName: body.fileName || 'nakladnoy', mimeType: body.mimeType, base64Data: body.base64Data, extractedText: body.extractedText }]
        : [];

      if (files.length === 0) {
        res.status(400).json({ success: false, error: 'Kamida 1 ta nakladnoy fayli (files[]) yuborilishi shart' });
        return;
      }

      const invoices = await saharAiInvoiceService.processAttachments(
        files,
        authCtx,
        body.conversationId ? String(body.conversationId) : undefined,
        body.branch ? String(body.branch) : authCtx.branch
      );
      saveDbToDiskAtomic();
      res.json({ success: true, invoices });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err?.message || 'Nakladnoyni tahlil qilishda xatolik' });
    }
  };

  app.post('/api/ai/invoices/process', requireSaharAiAccess, handleProcessInvoices);
  app.post('/api/admin/sahar-ai/invoices/process', requireSaharAiAccess, handleProcessInvoices);

  app.get('/api/ai/invoices', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.inventory.adjust')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan (ai.inventory.adjust)' });
        return;
      }
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 60));
      res.json({ success: true, invoices: db.getAiSmartInvoices(limit) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get('/api/ai/invoices/:id', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.inventory.adjust')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan (ai.inventory.adjust)' });
        return;
      }
      const invoice = db.getAiSmartInvoiceById(req.params.id);
      if (!invoice) {
        res.status(404).json({ success: false, error: 'Nakladnoy topilmadi' });
        return;
      }
      res.json({ success: true, invoice });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put('/api/ai/invoices/:id', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.inventory.adjust')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan (ai.inventory.adjust)' });
        return;
      }
      const out = saharAiInvoiceService.updateDraft(req.params.id, req.body || {}, authCtx);
      saveDbToDiskAtomic();
      if (!out.success) {
        res.status(out.statusCode || 400).json({ success: false, error: out.error });
        return;
      }
      res.json({ success: true, invoice: out.invoice });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/ai/invoices/:id/confirm', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.inventory.adjust') || !hasAiPermission(authCtx, 'ai.actions.approve')) {
        res.status(403).json({
          success: false,
          error: 'Omborga kirimni tasdiqlash huquqi yo‘q (ai.inventory.adjust + ai.actions.approve)',
        });
        return;
      }
      const out = saharAiInvoiceService.confirmAndReceive(req.params.id, authCtx, req.body || {});
      saveDbToDiskAtomic();
      if (!out.success) {
        res.status(out.statusCode || 400).json({ success: false, error: out.error, invoice: out.invoice });
        return;
      }
      res.json({ success: true, invoice: out.invoice });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post('/api/ai/invoices/:id/reject', requireSaharAiAccess, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      if (!hasAiPermission(authCtx, 'ai.inventory.adjust')) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan (ai.inventory.adjust)' });
        return;
      }
      const out = saharAiInvoiceService.rejectInvoice(req.params.id, authCtx, req.body?.reason);
      saveDbToDiskAtomic();
      if (!out.success) {
        res.status(out.statusCode || 400).json({ success: false, error: out.error });
        return;
      }
      res.json({ success: true, invoice: out.invoice });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 10. DIGITAL ADMINISTRATOR 2.0 (STRICT ADMIN / SUPER_ADMIN ONLY)
  // =========================================================================

  // P0.1: AI Command Center
  app.get(['/api/ai/command-center', '/api/admin/sahar-ai/command-center'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const dateFilter = req.query.date ? String(req.query.date) : undefined;
      const summary = getCommandCenterSummary(authCtx, dateFilter);
      res.json({ success: true, commandCenter: summary });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P0.2: AI Daily Manager (Briefings + Scheduler Config)
  app.get(['/api/ai/briefings', '/api/admin/sahar-ai/briefings'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 14));
      res.json({ success: true, briefings: db.getAiBriefings(limit), config: getBriefingConfig() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/briefings/generate', '/api/admin/sahar-ai/briefings/generate'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const targetDate = req.body?.date ? String(req.body.date) : undefined;
      const briefing = generateDailyBriefing(authCtx, targetDate);
      saveDbToDiskAtomic();
      res.json({ success: true, briefing });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/briefings/config', '/api/admin/sahar-ai/briefings/config'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ success: true, config: getBriefingConfig() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put(['/api/ai/briefings/config', '/api/admin/sahar-ai/briefings/config'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const patch = req.body || {};
      const updated = updateBriefingConfig(
        {
          ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
          ...(patch.scheduleTimeHHMM ? { scheduleTimeHHMM: String(patch.scheduleTimeHHMM).slice(0, 5) } : {}),
          ...(patch.sendTelegram !== undefined ? { sendTelegram: Boolean(patch.sendTelegram) } : {}),
          ...(patch.includeZeroMetrics !== undefined ? { includeZeroMetrics: Boolean(patch.includeZeroMetrics) } : {}),
        },
        authCtx.userName || 'Admin'
      );
      saveDbToDiskAtomic();
      res.json({ success: true, config: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P0.3: AI Smart Search (15 Domains, RBAC-scoped)
  app.get(['/api/ai/search', '/api/admin/sahar-ai/search'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const q = String(req.query.q || '');
      const domain = (String(req.query.domain || 'ALL').toUpperCase() as SmartSearchDomain);
      const result = smartSearch(q, authCtx, domain);
      res.json({ success: true, searchResult: result });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P0.4: Smart Reconciliation Engine (10 Consistency Checks, Zero Auto-Mutation)
  app.get(['/api/ai/reconciliation', '/api/admin/sahar-ai/reconciliation'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      const report = runReconciliationAudit();
      res.json({ success: true, reconciliation: report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P1.5: AI Task Manager
  app.get(['/api/ai/tasks', '/api/admin/sahar-ai/tasks'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const status = req.query.status ? String(req.query.status).toUpperCase() as any : undefined;
      const priority = req.query.priority ? String(req.query.priority).toUpperCase() as any : undefined;
      res.json({ success: true, tasks: listAiTasks({ status, priority }) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/tasks', '/api/admin/sahar-ai/tasks'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const body = req.body || {};
      if (!body.title || !String(body.title).trim()) {
        res.status(400).json({ success: false, error: 'Vazifa matni/sarlavhasi kiritilishi shart' });
        return;
      }
      const task = createAiTask(body, authCtx);
      saveDbToDiskAtomic();
      res.json({ success: true, task });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  const handleUpdateTask = (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const updated = updateAiTask(req.params.id, req.body || {}, authCtx);
      if (!updated) {
        res.status(404).json({ success: false, error: 'Vazifa topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, task: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  };

  app.patch(['/api/ai/tasks/:id', '/api/admin/sahar-ai/tasks/:id'], requireDigitalAdmin, handleUpdateTask);
  app.put(['/api/ai/tasks/:id', '/api/admin/sahar-ai/tasks/:id'], requireDigitalAdmin, handleUpdateTask);

  app.delete(['/api/ai/tasks/:id', '/api/admin/sahar-ai/tasks/:id'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const ok = db.deleteAiTask(req.params.id);
      if (!ok) {
        res.status(404).json({ success: false, error: 'Vazifa topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P1.6: Smart Reordering & Purchase Planning
  app.get(['/api/ai/reordering', '/api/admin/sahar-ai/reordering'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const horizonDays = Math.min(60, Math.max(3, Number(req.query.horizonDays) || 14));
      res.json({ success: true, plan: generateSmartReorderPlan(horizonDays) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P1.7: POS Closing Assistant & Shift Handover
  app.get(['/api/ai/pos/closing', '/api/admin/sahar-ai/pos/closing'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const date = req.query.date ? String(req.query.date) : undefined;
      const actualCash = req.query.actualCash !== undefined ? Number(req.query.actualCash) : undefined;
      res.json({ success: true, closing: getPosClosingSummary(date, actualCash) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/shift-reports', '/api/admin/sahar-ai/shift-reports'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      res.json({ success: true, reports: db.getAiShiftHandovers(limit) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/shift-reports/generate', '/api/admin/sahar-ai/shift-reports/generate'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { operationalNotes, date } = req.body || {};
      const report = generateShiftHandoverReport(authCtx, operationalNotes, date);
      saveDbToDiskAtomic();
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P2.8: AI Business Advisor (5-Part Structured Insights)
  app.get(['/api/ai/advisor', '/api/admin/sahar-ai/advisor'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ success: true, advisor: generateBusinessAdvisorInsights() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P3.11: Predictive Analytics (with honest INSUFFICIENT_DATA guard)
  app.get(['/api/ai/forecast', '/api/admin/sahar-ai/forecast'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const horizonDays = Math.min(30, Math.max(3, Number(req.query.horizonDays) || 7));
      res.json({ success: true, forecast: generatePredictiveForecast(horizonDays) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P2.9: Extended AI Document Assistant (7 Categories)
  app.post(['/api/ai/documents/process', '/api/admin/sahar-ai/documents/process'], requireDigitalAdmin, async (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const body = req.body || {};
      const files: ChatAttachmentPayload[] = Array.isArray(body.files)
        ? body.files
        : body.mimeType && body.base64Data
        ? [{ fileName: body.fileName || 'hujjat', mimeType: body.mimeType, base64Data: body.base64Data, extractedText: body.extractedText }]
        : [];
      if (files.length === 0) {
        res.status(400).json({ success: false, error: 'Kamida 1 ta hujjat fayli yuborilishi shart' });
        return;
      }
      const categoryHint = body.categoryHint ? (String(body.categoryHint).toUpperCase() as SmartDocumentCategory) : undefined;
      const out = await saharAiInvoiceService.processSmartDocuments(
        files,
        authCtx,
        categoryHint,
        body.conversationId ? String(body.conversationId) : undefined,
        body.branch ? String(body.branch) : authCtx.branch
      );
      saveDbToDiskAtomic();
      res.json({ success: true, documents: out.documents, invoices: out.invoices });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err?.message || 'Hujjatni tahlil qilishda xatolik' });
    }
  });

  app.get(['/api/ai/documents', '/api/admin/sahar-ai/documents'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      res.json({ success: true, documents: db.getAiSmartDocuments(limit) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // P2.10: AI Voice Assistant (UZ/RU STT & Optional TTS)
  app.post(['/api/ai/voice/transcribe', '/api/admin/sahar-ai/voice/transcribe'], requireDigitalAdmin, async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, languageHint } = req.body || {};
      const out = await transcribeVoiceMessage({ audioBase64, mimeType, languageHint });
      if (!out.success) {
        res.status(400).json(out);
        return;
      }
      res.json(out);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/voice/speak', '/api/admin/sahar-ai/voice/speak'], requireDigitalAdmin, async (req: Request, res: Response) => {
    try {
      const { text, voiceName } = req.body || {};
      const out = await synthesizeVoiceReply({ text, voiceName });
      if (!out.success) {
        res.status(400).json(out);
        return;
      }
      res.json(out);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 11. MODULE 24 — AI SMART PRICE MANAGER (/api/ai/prices/*)
  // =========================================================================
  app.post(['/api/ai/prices/preview', '/api/admin/sahar-ai/prices/preview'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const preview = body.commandText
        ? parseAndPreviewNaturalPriceCommand(String(body.commandText))
        : previewBulkPriceChange({
            scopeType: body.scopeType || 'INDIVIDUAL',
            productQuery: body.productQuery,
            brand: body.brand,
            categoryId: body.categoryId,
            categoryQuery: body.categoryQuery,
            includeSubcategories: body.includeSubcategories,
            excludeProductIds: body.excludeProductIds,
            excludeNames: body.excludeNames,
            csvText: body.csvText,
            rows: body.rows,
            adjustment: body.adjustment,
          });
      res.json({ success: true, preview });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/prices/history', '/api/admin/sahar-ai/prices/history'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const history = getSearchablePriceHistory({
        productId: req.query.productId ? String(req.query.productId) : undefined,
        categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
        brand: req.query.brand ? String(req.query.brand) : undefined,
        changedBy: req.query.changedBy ? String(req.query.changedBy) : undefined,
        source: req.query.source ? String(req.query.source) : undefined,
        dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
        dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
        direction: req.query.direction === 'up' || req.query.direction === 'down' ? req.query.direction : undefined,
        query: req.query.q ? String(req.query.q) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 100,
      });
      res.json({ success: true, history });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/prices/restore-preview', '/api/admin/sahar-ai/prices/restore-preview'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const historyIds = Array.isArray(req.body?.historyIds) ? req.body.historyIds.map(String) : [];
      if (historyIds.length === 0) {
        res.status(400).json({ success: false, error: 'Kamida 1 ta narx tarixi yozuvi tanlanishi shart' });
        return;
      }
      const preview = preparePriceRestorationPreview(historyIds);
      res.json({ success: true, preview });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 12. SELF-LEARNING AI INTELLIGENCE & KNOWLEDGE CENTER (ADMIN & SUPER_ADMIN ONLY)
  // =========================================================================

  app.get(['/api/ai/knowledge/dashboard', '/api/admin/sahar-ai/knowledge/dashboard'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ success: true, dashboard: saharAiLearningEngine.getDashboardStats() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/items', '/api/admin/sahar-ai/knowledge/items'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const items = saharAiMemoryEngine.listKnowledgeItems({
        category: req.query.category ? (String(req.query.category) as any) : undefined,
        verificationStatus: req.query.verificationStatus ? (String(req.query.verificationStatus) as any) : undefined,
        includeArchived: req.query.includeArchived === 'true',
        search: req.query.q ? String(req.query.q) : undefined,
        role: authCtx.userRole,
      });
      res.json({ success: true, items });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/items', '/api/admin/sahar-ai/knowledge/items'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const b = req.body || {};
      if (!b.title || !b.content) {
        res.status(400).json({ success: false, error: 'title va content majburiy' });
        return;
      }
      const out = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
        id: b.id ? String(b.id) : undefined,
        knowledgeKey: String(b.knowledgeKey || `MANUAL:${Date.now()}`),
        title: String(b.title),
        content: String(b.content),
        summary: b.summary ? String(b.summary) : undefined,
        category: b.category || 'BUSINESS_KNOWLEDGE',
        tags: Array.isArray(b.tags) ? b.tags : [],
        structuredData: b.structuredData,
        entityType: b.entityType,
        entityId: b.entityId,
        entityName: b.entityName,
        confidenceScore: b.confidenceScore !== undefined ? Number(b.confidenceScore) : 0.95,
        importanceScore: b.importanceScore !== undefined ? Number(b.importanceScore) : 0.85,
        verificationStatus: b.verificationStatus || 'VERIFIED',
        isPermanent: b.isPermanent !== false,
        validUntil: b.validUntil ?? null,
        visibilityScope: b.visibilityScope || 'STAFF_SAFE',
        sourceType: b.sourceType || 'MANUAL_ENTRY',
        reason: b.reason || 'Bilim Markazi orqali kiritildi',
        actorContext: authCtx,
      });
      saveDbToDiskAtomic();
      res.json({ success: true, item: out.item, action: out.action });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put(['/api/ai/knowledge/items/:id', '/api/admin/sahar-ai/knowledge/items/:id'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const existing = db.getAiKnowledgeItemById(req.params.id);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Bilim yozuvi topilmadi' });
        return;
      }
      const b = req.body || {};
      const out = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
        id: existing.id,
        knowledgeKey: b.knowledgeKey || existing.knowledgeKey,
        title: b.title !== undefined ? String(b.title) : existing.title,
        content: b.content !== undefined ? String(b.content) : existing.content,
        summary: b.summary !== undefined ? String(b.summary) : existing.summary,
        category: b.category || existing.category,
        tags: Array.isArray(b.tags) ? b.tags : existing.tags,
        structuredData: b.structuredData !== undefined ? b.structuredData : existing.structuredData,
        confidenceScore: b.confidenceScore !== undefined ? Number(b.confidenceScore) : existing.confidenceScore,
        importanceScore: b.importanceScore !== undefined ? Number(b.importanceScore) : existing.importanceScore,
        verificationStatus: b.verificationStatus || existing.verificationStatus,
        isPermanent: b.isPermanent !== undefined ? Boolean(b.isPermanent) : existing.isPermanent,
        validUntil: b.validUntil !== undefined ? b.validUntil : existing.validUntil,
        visibilityScope: b.visibilityScope || existing.visibilityScope,
        reason: b.reason || 'Bilim Markazida tahrirlandi',
        actorContext: authCtx,
      });
      saveDbToDiskAtomic();
      res.json({ success: true, item: out.item });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/items/:id/archive', '/api/admin/sahar-ai/knowledge/items/:id/archive'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const archived = req.body?.archived !== false;
      const out = saharAiMemoryEngine.archiveKnowledgeItem(req.params.id, archived, authCtx);
      if (!out.success) {
        res.status(400).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, item: out.item });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/items/:id/versions', '/api/admin/sahar-ai/knowledge/items/:id/versions'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const item = db.getAiKnowledgeItemById(req.params.id);
      if (!item) {
        res.status(404).json({ success: false, error: 'Bilim yozuvi topilmadi' });
        return;
      }
      res.json({
        success: true,
        item,
        versions: db.getAiKnowledgeVersions(req.params.id),
        sources: db.getAiKnowledgeSources(req.params.id),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/items/:id/restore', '/api/admin/sahar-ai/knowledge/items/:id/restore'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { versionId } = req.body || {};
      if (!versionId) {
        res.status(400).json({ success: false, error: 'versionId majburiy' });
        return;
      }
      const out = saharAiMemoryEngine.restoreKnowledgeVersion(req.params.id, String(versionId), authCtx);
      if (!out.success) {
        res.status(400).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, item: out.item });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/approvals', '/api/admin/sahar-ai/knowledge/approvals'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const status = req.query.status ? (String(req.query.status).toUpperCase() as any) : undefined;
      res.json({ success: true, approvals: db.getAiKnowledgeApprovals(status) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/approvals/:id/approve', '/api/admin/sahar-ai/knowledge/approvals/:id/approve'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const out = saharAiMemoryEngine.approveKnowledgeProposal(
        req.params.id,
        authCtx,
        req.body?.comment ? String(req.body.comment) : undefined
      );
      if (!out.success) {
        res.status(400).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, approval: out.approval, knowledgeItem: out.knowledgeItem });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/approvals/:id/reject', '/api/admin/sahar-ai/knowledge/approvals/:id/reject'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const out = saharAiMemoryEngine.rejectKnowledgeProposal(
        req.params.id,
        authCtx,
        req.body?.reason ? String(req.body.reason) : undefined
      );
      if (!out.success) {
        res.status(400).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, approval: out.approval });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/memories', '/api/admin/sahar-ai/knowledge/memories'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      saharAiMemoryEngine.ensureInitialized();
      res.json({
        success: true,
        memories: db.getAiMemories(),
        relations: db.getAiMemoryRelations(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/memories', '/api/admin/sahar-ai/knowledge/memories'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const b = req.body || {};
      if (!b.subject || !b.factText) {
        res.status(400).json({ success: false, error: 'subject va factText majburiy' });
        return;
      }
      const memory = saharAiMemoryEngine.upsertMemory({
        id: b.id ? String(b.id) : undefined,
        memoryKey: String(b.memoryKey || `MEM:${Date.now()}`),
        memoryType: b.memoryType || 'LONG_TERM',
        category: b.category || 'BUSINESS_KNOWLEDGE',
        subject: String(b.subject),
        factText: String(b.factText),
        importanceScore: b.importanceScore !== undefined ? Number(b.importanceScore) : 0.85,
        isPermanent: b.isPermanent !== false,
        actorContext: authCtx,
      });
      saveDbToDiskAtomic();
      res.json({ success: true, memory });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete(['/api/ai/knowledge/memories/:id', '/api/admin/sahar-ai/knowledge/memories/:id'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const ok = db.deleteAiMemory(req.params.id);
      if (!ok) {
        res.status(404).json({ success: false, error: 'Xotira topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/learning-history', '/api/admin/sahar-ai/knowledge/learning-history'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        events: db.getAiLearningEvents(100),
        feedback: db.getAiFeedbackRecords(100),
        unansweredQueries: db.getAiUnansweredQueries(50),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/unanswered/:id/resolve', '/api/admin/sahar-ai/knowledge/unanswered/:id/resolve'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const ok = db.resolveAiUnansweredQuery(req.params.id);
      if (!ok) {
        res.status(404).json({ success: false, error: 'So‘rov topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/self-improve/scan', '/api/admin/sahar-ai/knowledge/self-improve/scan'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const scan = saharAiLearningEngine.runSelfImprovementScan(authCtx);
      saveDbToDiskAtomic();
      res.json({ success: true, scan });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/evaluation', '/api/admin/sahar-ai/knowledge/evaluation'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      saharAiMemoryEngine.ensureInitialized();
      res.json({
        success: true,
        results: db.getAiEvaluationResults(20),
        cases: db.getAiEvaluationCases(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/evaluation/run', '/api/admin/sahar-ai/knowledge/evaluation/run'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const evaluation = saharAiLearningEngine.runEvaluationSuite(authCtx);
      saveDbToDiskAtomic();
      res.json({ success: true, evaluation });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // =========================================================================
  // 13. V2 AUTONOMOUS SELF-LEARNING ROUTES (ADMIN & SUPER_ADMIN ONLY)
  // =========================================================================

  // 13.1 Conversation Archive Search & Reconstruction
  app.get(['/api/ai/knowledge/conversations', '/api/admin/sahar-ai/knowledge/conversations'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const q = req.query.q ? String(req.query.q) : undefined;
      const topic = req.query.topic ? String(req.query.topic) : undefined;
      const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
      const dateTo = req.query.dateTo ? String(req.query.dateTo) : undefined;
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));

      const matches = q || topic || dateFrom || dateTo
        ? saharAiConversationService.searchConversationHistory({
            query: q,
            topic,
            dateFrom,
            dateTo,
            includeArchived: true,
            semantic: true,
            userId: authCtx.userId || 'admin',
            userRole: authCtx.userRole || 'admin',
            limit,
          })
        : [];
      const conversations = saharAiConversationService
        .getConversations(authCtx.userId || 'admin', authCtx.userRole || 'admin', true)
        .slice(0, 40)
        .map((c) => ({
          id: c.id,
          title: c.title,
          userId: c.userId,
          userName: c.userName,
          messageCount: c.messages.length,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          lastSnippet: c.messages[c.messages.length - 1]?.content?.slice(0, 120) || '',
        }));
      res.json({ success: true, matches, conversations });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/conversations/:id/reconstruct', '/api/admin/sahar-ai/knowledge/conversations/:id/reconstruct'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const out = saharAiConversationService.reconstructConversation(
        req.params.id,
        authCtx.userId || 'admin',
        authCtx.userRole || 'admin'
      );
      if (out.forbidden) {
        res.status(403).json({ success: false, error: 'Ruxsat berilmagan' });
        return;
      }
      if (!out.conversation) {
        res.status(404).json({ success: false, error: 'Suhbat topilmadi' });
        return;
      }
      res.json({ success: true, conversation: out.conversation, summary: out.summary });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 13.2 Personal Intelligence (Strictly owner-isolated Admin & Super Admin)
  app.get(['/api/ai/knowledge/personal-memory', '/api/admin/sahar-ai/knowledge/personal-memory'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const includeArchived = req.query.includeArchived === 'true';
      const memories = saharAiPersonalIntelligenceService.listForOwner(
        authCtx.userId || 'admin',
        authCtx.userRole || 'admin',
        { includeArchived, includeUnconfirmed: true }
      );
      res.json({ success: true, memories });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/personal-memory', '/api/admin/sahar-ai/knowledge/personal-memory'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const b = req.body || {};
      if (!b.title || !b.content) {
        res.status(400).json({ success: false, error: 'title va content majburiy' });
        return;
      }
      const out = saharAiPersonalIntelligenceService.createOrUpdateManual(
        {
          category: b.category || 'PERSONAL_GOAL',
          title: String(b.title),
          content: String(b.content),
          factOrAssumption: b.factOrAssumption === 'ASSUMPTION' ? 'ASSUMPTION' : 'FACT',
          sensitivityLevel: b.sensitivityLevel === 'SENSITIVE_CONFIRM_REQUIRED' ? 'SENSITIVE_CONFIRM_REQUIRED' : 'NORMAL',
          confirmedByUser: b.confirmedByUser !== false,
          importanceScore: b.importanceScore !== undefined ? Number(b.importanceScore) : 0.9,
        },
        authCtx
      );
      if (!out.success) {
        res.status(403).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, memory: out.memory });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put(['/api/ai/knowledge/personal-memory/:id', '/api/admin/sahar-ai/knowledge/personal-memory/:id'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const b = req.body || {};
      const out = saharAiPersonalIntelligenceService.createOrUpdateManual(
        {
          id: req.params.id,
          category: b.category || 'PERSONAL_GOAL',
          title: String(b.title || ''),
          content: String(b.content || ''),
          factOrAssumption: b.factOrAssumption,
          confirmedByUser: b.confirmedByUser,
          importanceScore: b.importanceScore !== undefined ? Number(b.importanceScore) : undefined,
        },
        authCtx
      );
      if (!out.success) {
        res.status(403).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, memory: out.memory });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/personal-memory/:id/confirm', '/api/admin/sahar-ai/knowledge/personal-memory/:id/confirm'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const confirm = req.body?.confirm !== false;
      const out = saharAiPersonalIntelligenceService.confirmSensitiveMemory(req.params.id, confirm, authCtx);
      if (!out.success) {
        res.status(403).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, memory: out.memory, deleted: out.deleted });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.delete(['/api/ai/knowledge/personal-memory/:id', '/api/admin/sahar-ai/knowledge/personal-memory/:id'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const out = saharAiPersonalIntelligenceService.deleteForOwner(req.params.id, authCtx);
      if (!out.success) {
        res.status(403).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 13.3 Autonomous Web Research Library & Refresh
  app.get(['/api/ai/knowledge/research', '/api/admin/sahar-ai/knowledge/research'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      res.json({ success: true, records: db.getAiResearchRecords().slice(0, limit) });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/research/run', '/api/admin/sahar-ai/knowledge/research/run'], requireDigitalAdmin, async (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { query, topic, forceRefresh, ttlDays } = req.body || {};
      if (!query || !String(query).trim()) {
        res.status(400).json({ success: false, error: 'Tadqiqot savoli (query) majburiy' });
        return;
      }
      const out = await saharAiWebResearchService.researchOrRecall({
        query: String(query),
        topic: topic ? String(topic) : undefined,
        forceRefresh: Boolean(forceRefresh),
        ttlDays: ttlDays ? Number(ttlDays) : undefined,
        authContext: authCtx,
      });
      if (!out.success) {
        res.status(400).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({
        success: true,
        record: out.record,
        reusedFromCache: out.reusedFromCache,
        wasExpiredRefreshed: out.wasExpiredRefreshed,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/research/:id/refresh', '/api/admin/sahar-ai/knowledge/research/:id/refresh'], requireDigitalAdmin, async (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const existing = db.getAiResearchRecordById(req.params.id);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Tadqiqot yozuvi topilmadi' });
        return;
      }
      const out = await saharAiWebResearchService.researchOrRecall({
        query: existing.originalQuestion,
        topic: existing.topic,
        forceRefresh: true,
        authContext: authCtx,
      });
      saveDbToDiskAtomic();
      res.json({
        success: out.success,
        record: out.record,
        reusedFromCache: out.reusedFromCache,
        wasExpiredRefreshed: true,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  // 13.4 Knowledge Gaps & Proactive Questions & Proactive Config
  app.get(['/api/ai/knowledge/gaps', '/api/admin/sahar-ai/knowledge/gaps'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ success: true, gaps: db.getAiKnowledgeGaps() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/gaps/scan', '/api/admin/sahar-ai/knowledge/gaps/scan'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const out = saharAiProactiveQuestionEngine.detectAndScoreGaps(authCtx);
      saveDbToDiskAtomic();
      res.json({ success: true, gaps: out.gaps, newQuestionsCreated: out.newQuestionsCreated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/gaps/:id/dismiss', '/api/admin/sahar-ai/knowledge/gaps/:id/dismiss'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const out = saharAiProactiveQuestionEngine.dismissGap(req.params.id);
      if (!out.success) {
        res.status(404).json({ success: false, error: 'Bo‘shliq topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, gap: out.gap });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/questions', '/api/admin/sahar-ai/knowledge/questions'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({
        success: true,
        questions: db.getAiGeneratedQuestions(),
        responses: db.getAiQuestionResponses(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/questions/:id/answer', '/api/admin/sahar-ai/knowledge/questions/:id/answer'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const { answerText } = req.body || {};
      const out = saharAiProactiveQuestionEngine.processQuestionAnswer(
        req.params.id,
        String(answerText || ''),
        authCtx
      );
      if (!out.success) {
        res.status(400).json({ success: false, error: out.error });
        return;
      }
      saveDbToDiskAtomic();
      res.json({
        success: true,
        question: out.question,
        response: out.response,
        storedKnowledgeId: out.storedKnowledgeId,
        storedMemoryId: out.storedMemoryId,
        nextAdaptiveQuestion: out.nextAdaptiveQuestion,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/questions/:id/postpone', '/api/admin/sahar-ai/knowledge/questions/:id/postpone'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const hours = req.body?.hours ? Number(req.body.hours) : 24;
      const out = saharAiProactiveQuestionEngine.postponeQuestion(req.params.id, hours);
      if (!out.success) {
        res.status(404).json({ success: false, error: 'Savol topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, question: out.question });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.post(['/api/ai/knowledge/questions/:id/skip', '/api/admin/sahar-ai/knowledge/questions/:id/skip'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const out = saharAiProactiveQuestionEngine.skipQuestion(req.params.id);
      if (!out.success) {
        res.status(404).json({ success: false, error: 'Savol topilmadi' });
        return;
      }
      saveDbToDiskAtomic();
      res.json({ success: true, question: out.question });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.get(['/api/ai/knowledge/proactive-config', '/api/admin/sahar-ai/knowledge/proactive-config'], requireDigitalAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ success: true, config: saharAiProactiveQuestionEngine.getConfig() });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });

  app.put(['/api/ai/knowledge/proactive-config', '/api/admin/sahar-ai/knowledge/proactive-config'], requireDigitalAdmin, (req: Request, res: Response) => {
    try {
      const authCtx = buildAuthContext((req as any).adminUser);
      const updated = saharAiProactiveQuestionEngine.updateConfig(req.body || {}, authCtx.userName || 'Admin');
      saveDbToDiskAtomic();
      res.json({ success: true, config: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
}
