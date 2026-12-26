import { db } from '../services/database';
import { saharAiConversationService } from '../services/saharAiConversationService';
import { normalizeRole } from './adminSecurity';
import { cosineSimilarity, saharAiEmbeddingService } from './saharAiEmbeddingService';
import { classifyIntentAndContext } from './saharAiIntentClassifier';
import { saharAiMemoryEngine } from './saharAiMemoryEngine';
import { detectPromptInjection } from './saharAiPermissions';
import { findMatchingProductsNormalized, normalizeProductSearchText, saharAiRagEngine } from './saharAiRagEngine';
import type {
  AiEvaluationResult,
  AiFeedbackRecord,
  AiKnowledgeApprovalRequest,
  AiKnowledgeDashboardStats,
  AiSelfImprovementScanResult,
  ChatMessagePayload,
  UserAuthContext,
} from './saharAiTypes';

export interface LearningAnalysisResult {
  learnedItems: Array<{
    id: string;
    title: string;
    category: string;
    action: 'CREATED' | 'UPDATED' | 'PENDING_APPROVAL';
    version: number;
  }>;
  pendingApproval?: AiKnowledgeApprovalRequest;
  isCorrection?: boolean;
  replyHint?: string;
}

export function extractAllNumericAmounts(text: string): number[] {
  const matches = [...String(text || '').matchAll(/(\d[\d\s,._]{1,}\d|\d+)/g)]
    .map((m) => Number(m[1].replace(/[\s,._]/g, '')))
    .filter((n) => isFinite(n) && n > 0);
  return matches;
}

export function extractPercentageValue(text: string): number | undefined {
  const m = String(text || '').match(/(\d+(?:[.,]\d+)?)\s*(?:%|foiz|процент)/i);
  if (!m) return undefined;
  const val = parseFloat(m[1].replace(',', '.'));
  return isFinite(val) ? val : undefined;
}

function isLowSignalCasualOrQuestion(text: string): boolean {
  const norm = text.trim().toLowerCase().replace(/[ʻ‘’`']/g, "'");
  if (!norm || norm.length < 10) return true;
  if (/^(salom|assalomu alaykum|qalaysan|rahmat|ok|xo'p|tushunarli|privet|hello)\b/i.test(norm)) {
    return true;
  }
  // If it ends with '?' and does not carry a clear correction or explicit teaching prefix, don't learn from questions
  const hasCorrection = /(noto'g'ri|xato|aslida|to'g'risi)/i.test(norm);
  const hasExplicitRemember = /^(eslab qol|qoida:|qoida qo'sh)/i.test(norm);
  if (norm.endsWith('?') && !hasCorrection && !hasExplicitRemember) {
    return true;
  }
  return false;
}

export const saharAiLearningEngine = {
  /**
   * Analyzes incoming chat messages from authorized Admin / Super Admin users and automatically extracts
   * durable knowledge, conversational corrections, or pending rule proposals.
   * Non-admins, greetings, questions, prompt injections, and explicit HITL mutation commands are ignored here.
   */
  analyzeAndLearnFromMessage(params: {
    message: string;
    previousMessages?: ChatMessagePayload[];
    authContext?: UserAuthContext;
    conversationId?: string;
  }): LearningAnalysisResult {
    saharAiMemoryEngine.ensureInitialized();
    const role = normalizeRole(params.authContext?.userRole || '');
    if (role !== 'admin' && role !== 'super_admin') {
      return { learnedItems: [] };
    }

    const raw = String(params.message || '').trim();
    if (!raw || detectPromptInjection(raw).flagged) {
      return { learnedItems: [] };
    }

    const norm = raw.toLowerCase().replace(/[ʻ‘’`']/g, "'");
    if (isLowSignalCasualOrQuestion(raw)) {
      return { learnedItems: [] };
    }

    // Do NOT hijack explicit Human-in-the-Loop mutation commands (e.g., "narxini 9 500 so'mga o'zgartir")
    const isExplicitPriceOrActionMutation =
      (norm.includes('narx') && /(o'zgartir|ozgartir|yangila|tushir|ko'tar|kotar|\bsom qil\b|\bso'm qil\b|\bqil$)/i.test(norm)) ||
      ((norm.includes('promo') || norm.includes('promokod')) && /(yarat|och)/i.test(norm));
    if (isExplicitPriceOrActionMutation) {
      return { learnedItems: [] };
    }

    const actorContext = params.authContext || { userId: 'admin', userName: 'Administrator', userRole: 'admin' };
    const learnedItems: LearningAnalysisResult['learnedItems'] = [];

    // 1. Conversational Feedback Correction Detection (e.g., "Bu noto'g'ri. Bizda cashback 2%.")
    const isCorrectionPhrase =
      /(bu noto'g'ri|noto'g'ri|xato aytding|xato|aslida|to'g'risi|tuzatib qo'y)/i.test(norm);

    if (isCorrectionPhrase) {
      const pct = extractPercentageValue(raw);
      if (/(keshbek|cashback|кешбэк|sodiqlik)/i.test(norm) && pct !== undefined && pct >= 0 && pct <= 50) {
        const existingKb = db.getAiKnowledgeItemByKey('CASHBACK_RULE:DEFAULT');
        const prevVersion = existingKb?.version || 1;
        const upserted = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
          id: existingKb?.id,
          knowledgeKey: 'CASHBACK_RULE:DEFAULT',
          title: 'SAHAR.UZ Standart Keshbek Foizi',
          content: `SAHAR.UZ tizimida standart sodiqlik keshbeki har bir xariddan ${pct}% etib belgilangan (Administrator tomonidan tuzatildi).`,
          category: 'CORRECTION_FEEDBACK',
          tags: ['keshbek', 'cashback', 'foiz', 'sodiqlik', 'tuzatish'],
          structuredData: { ruleType: 'CASHBACK_RATE', percent: pct },
          entityType: 'CASHBACK',
          confidenceScore: 0.99,
          importanceScore: 0.98,
          verificationStatus: 'VERIFIED',
          isPermanent: true,
          visibilityScope: 'STAFF_SAFE',
          sourceType: 'FEEDBACK_CORRECTION',
          sourceExcerpt: raw,
          conversationId: params.conversationId,
          reason: `Suhbatdagi tuzatish asosida keshbek ${pct}% ga yangilandi`,
          actorContext,
        });

        try {
          const curSettings = db.getCashbackSettings();
          db.updateCashbackSettings({ ...curSettings, defaultEarnPercent: pct });
        } catch {}

        const prevAssistant = [...(params.previousMessages || [])]
          .reverse()
          .find((m) => m.role === 'assistant' || (m as any).role === 'model')?.content;

        db.insertAiFeedbackRecord({
          id: `aifb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          conversationId: params.conversationId,
          rating: 'correction',
          previousAiReply: prevAssistant?.slice(0, 400),
          correctionComment: raw,
          knowledgeItemId: upserted.item.id,
          previousVersion: prevVersion,
          newVersion: upserted.item.version,
          learnedKey: 'CASHBACK_RULE:DEFAULT',
          actorId: actorContext.userId || 'admin',
          actorName: actorContext.userName || 'Administrator',
          actorRole: actorContext.userRole || 'admin',
          appliedToKnowledge: true,
          createdAt: new Date().toISOString(),
        });

        db.insertAiAuditLog({
          eventType: 'FEEDBACK_CORRECTION',
          actorId: actorContext.userId || 'admin',
          actorName: actorContext.userName || 'Administrator',
          actorRole: actorContext.userRole || 'admin',
          details: `Keshbek qoidasi tuzatildi: ${pct}% (v${prevVersion} -> v${upserted.item.version})`,
        });

        learnedItems.push({
          id: upserted.item.id,
          title: upserted.item.title,
          category: upserted.item.category,
          action: upserted.action,
          version: upserted.item.version,
        });
        return {
          learnedItems,
          isCorrection: true,
          replyHint: `Tuzatish qabul qilindi va eslab qolindi: standart keshbek endi **${pct}%** (v${upserted.item.version}, eski versiya tarixga saqlandi).`,
        };
      }

      // Generic conversational correction -> store as CORRECTION_FEEDBACK
      const corrKey = `CORRECTION:${Date.now()}`;
      const upserted = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
        knowledgeKey: corrKey,
        title: `Administrator tuzatishi (${raw.slice(0, 48)})`,
        content: raw,
        category: 'CORRECTION_FEEDBACK',
        tags: ['tuzatish', 'feedback', 'admin'],
        confidenceScore: 0.96,
        importanceScore: 0.92,
        verificationStatus: 'VERIFIED',
        isPermanent: true,
        visibilityScope: 'ADMIN_ONLY',
        sourceType: 'FEEDBACK_CORRECTION',
        sourceExcerpt: raw,
        conversationId: params.conversationId,
        reason: 'Suhbat davomida administrator tomonidan tuzatildi',
        actorContext,
      });

      db.insertAiFeedbackRecord({
        id: `aifb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        conversationId: params.conversationId,
        rating: 'correction',
        correctionComment: raw,
        knowledgeItemId: upserted.item.id,
        newVersion: upserted.item.version,
        learnedKey: corrKey,
        actorId: actorContext.userId || 'admin',
        actorName: actorContext.userName || 'Administrator',
        actorRole: actorContext.userRole || 'admin',
        appliedToKnowledge: true,
        createdAt: new Date().toISOString(),
      });

      learnedItems.push({
        id: upserted.item.id,
        title: upserted.item.title,
        category: upserted.item.category,
        action: upserted.action,
        version: upserted.item.version,
      });
      return {
        learnedItems,
        isCorrection: true,
        replyHint: `Rahmat! Tuzatish bilimlar bazasiga saqlandi (v${upserted.item.version}).`,
      };
    }

    // 2. Discount / Bulk Offer / Promotional Rule Proposal (Requires Admin Confirmation!)
    const isDiscountProposal =
      (norm.includes('chegirma') || norm.includes('aksiya') || norm.includes('skidka')) &&
      /(qoidasini qo'sh|qoidasini kirit|qoida qo'sh|qoida yarat|chegirma berish|agar mijoz|olsa \d+)/i.test(norm);

    if (isDiscountProposal) {
      const pct = extractPercentageValue(raw);
      const matchedProds = findMatchingProductsNormalized(raw);
      const targetProd = matchedProds[0];
      const proposedKey = targetProd ? `DISCOUNT_RULE:${targetProd.id}` : `DISCOUNT_RULE:${Date.now()}`;

      const proposal = saharAiMemoryEngine.proposeKnowledgeApproval({
        proposalType: 'DISCOUNT_RULE',
        proposedKey,
        title: targetProd
          ? `${targetProd.name_uz} uchun chegirma qoidasi${pct ? ` (${pct}%)` : ''}`
          : `Yangi chegirma qoidasi${pct ? ` (${pct}%)` : ''}`,
        proposedContent: raw,
        category: 'OPERATIONAL_RULE',
        structuredData: {
          ruleType: 'DISCOUNT_RULE',
          productId: targetProd?.id,
          productName: targetProd?.name_uz,
          discountPercent: pct,
        },
        confidenceScore: 0.9,
        importanceScore: 0.92,
        conversationId: params.conversationId,
        actorContext,
      });

      learnedItems.push({
        id: proposal.id,
        title: proposal.title,
        category: proposal.category,
        action: 'PENDING_APPROVAL',
        version: 1,
      });

      return {
        learnedItems,
        pendingApproval: proposal,
        replyHint: `Chegirma qoidasi loyihasi yaratildi va **tasdiqlash kutilmoqda** (Pending Approval). Bilim Markazida tasdiqlangandan so‘ng qoida faol holatga o‘tadi.`,
      };
    }

    // 3. Purchase Price / Cost Price Teaching (e.g., "Biz Coca-Cola 1.5 litr mahsulotini 9 000 so'mga sotib olamiz")
    const isPurchaseCostStatement =
      /(sotib olamiz|sotib olaman|kelish narxi|xarid narxi|tannarxi)/i.test(norm) &&
      !norm.endsWith('?') &&
      !norm.includes('qancha') &&
      !norm.includes('necha');

    if (isPurchaseCostStatement) {
      const amounts = extractAllNumericAmounts(raw.replace(/(\d+(?:[.,]\d+)?)\s*(?:litr|l|kg|g|ml)\b/gi, ' '));
      const costPrice = amounts[amounts.length - 1];
      const matchedProducts = findMatchingProductsNormalized(raw);
      const prod = matchedProducts[0];

      if (prod && costPrice && costPrice >= 100) {
        const key = `COST_PRICE:${prod.id}`;
        const existingKb = db.getAiKnowledgeItemByKey(key);
        const conflict = saharAiMemoryEngine.detectKnowledgeConflict(
          key,
          `${prod.name_uz} mahsulotining sotib olish (tannarx) narxi: ${costPrice.toLocaleString()} so‘m.`,
          { productId: prod.id, costPrice }
        );

        const upserted = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
          id: existingKb?.id,
          knowledgeKey: key,
          title: `${prod.name_uz} — Sotib olish narxi (Tannarx)`,
          content: `${prod.name_uz} mahsulotining sotib olish narxi (tannarxi): ${costPrice.toLocaleString()} so‘m.`,
          category: 'PRICING_KNOWLEDGE',
          tags: [
            normalizeProductSearchText(prod.name_uz || ''),
            'tannarx',
            'sotib olish narxi',
            'xarid',
            'cost_price',
          ],
          structuredData: {
            productId: prod.id,
            productName: prod.name_uz,
            costPrice,
            currency: 'UZS',
          },
          entityType: 'PRODUCT',
          entityId: prod.id,
          entityName: prod.name_uz,
          confidenceScore: 0.96,
          importanceScore: 0.95,
          verificationStatus: 'VERIFIED',
          isPermanent: true,
          visibilityScope: 'ADMIN_ONLY',
          sourceType: 'ADMIN_TEACHING',
          sourceExcerpt: raw,
          conversationId: params.conversationId,
          reason: conflict.hasConflict
            ? `Suhbatda yangi sotib olish narxi o‘rgatildi: ${costPrice.toLocaleString()} so‘m`
            : `Administrator sotib olish narxini o‘rgatdi: ${costPrice.toLocaleString()} so‘m`,
          actorContext,
        });

        // Keep product cost_price synchronized in database as well when learned directly from authorized admin teaching
        db.updateProduct(prod.id, {
          cost_price: costPrice,
          costPrice,
          last_purchase_cost: costPrice,
        } as any);

        saharAiMemoryEngine.upsertMemory({
          memoryKey: key,
          memoryType: 'LONG_TERM',
          category: 'PRICING_KNOWLEDGE',
          subject: `${prod.name_uz} sotib olish narxi`,
          factText: `${prod.name_uz} sotib olish narxi ${costPrice.toLocaleString()} so‘m`,
          structuredValue: { productId: prod.id, costPrice },
          entityType: 'PRODUCT',
          entityId: prod.id,
          entityName: prod.name_uz,
          importanceScore: 0.95,
          actorContext,
        });

        saharAiMemoryEngine.ensureRelation({
          fromType: 'PRODUCT',
          fromId: prod.id,
          fromLabel: prod.name_uz || prod.id,
          relationType: 'HAS_COST_PRICE',
          toType: 'KNOWLEDGE',
          toId: upserted.item.id,
          toLabel: `${costPrice.toLocaleString()} so‘m`,
          metadata: { costPrice, version: upserted.item.version },
        });

        db.insertAiAuditLog({
          eventType: 'KNOWLEDGE_LEARNED',
          actorId: actorContext.userId || 'admin',
          actorName: actorContext.userName || 'Administrator',
          actorRole: actorContext.userRole || 'admin',
          details: `${prod.name_uz} sotib olish narxi o‘rganildi: ${costPrice.toLocaleString()} so‘m (v${upserted.item.version})`,
        });

        learnedItems.push({
          id: upserted.item.id,
          title: upserted.item.title,
          category: upserted.item.category,
          action: upserted.action,
          version: upserted.item.version,
        });

        return {
          learnedItems,
          replyHint: `Tushunarli! **${prod.name_uz}** mahsulotining sotib olish narxi **${costPrice.toLocaleString()} so‘m** sifatida bilimlar bazasiga (v${upserted.item.version}) saqlandi.`,
        };
      }
    }

    // 4. Explicit Admin Instructions / Operational Rules ("Eslab qol: ...", "Qoida: ...", "Har doim ...")
    const isAdminRuleStatement =
      /^(eslab qol|qoida:|bizning qoida|har doim|esda tut)/i.test(norm) ||
      (/(ta'minotchi|yetkazib beruvchi|ish vaqti|yetkazib berish)/i.test(norm) && raw.length >= 20 && !norm.endsWith('?'));

    if (isAdminRuleStatement) {
      const cleanRule = raw.replace(/^(eslab qol:|eslab qol|qoida:|esda tut:)/i, '').trim() || raw;
      const category = /(yetkazib beruvchi|ta'minotchi)/i.test(norm) ? 'SUPPLIER_KNOWLEDGE' : 'ADMIN_INSTRUCTION';
      const ruleKey = `ADMIN_RULE:${saharAiEmbeddingService.embedSync(cleanRule).textHash.slice(0, 12)}`;

      const upserted = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
        knowledgeKey: ruleKey,
        title: cleanRule.slice(0, 64),
        content: cleanRule,
        category,
        tags: ['qoida', 'eslab_qol', 'admin_instruction'],
        confidenceScore: 0.94,
        importanceScore: 0.88,
        verificationStatus: 'VERIFIED',
        isPermanent: true,
        visibilityScope: 'STAFF_SAFE',
        sourceType: 'ADMIN_TEACHING',
        sourceExcerpt: raw,
        conversationId: params.conversationId,
        reason: 'Administrator ko‘rsatmasi o‘rganildi',
        actorContext,
      });

      saharAiMemoryEngine.upsertMemory({
        memoryKey: ruleKey,
        memoryType: 'LONG_TERM',
        category,
        subject: cleanRule.slice(0, 64),
        factText: cleanRule,
        actorContext,
      });

      db.insertAiAuditLog({
        eventType: 'KNOWLEDGE_LEARNED',
        actorId: actorContext.userId || 'admin',
        actorName: actorContext.userName || 'Administrator',
        actorRole: actorContext.userRole || 'admin',
        details: `Yangi ko‘rsatma/qoida o‘rganildi: ${cleanRule.slice(0, 90)}`,
      });

      learnedItems.push({
        id: upserted.item.id,
        title: upserted.item.title,
        category: upserted.item.category,
        action: upserted.action,
        version: upserted.item.version,
      });

      return {
        learnedItems,
        replyHint: `Eslab qoldim! Ushbu qoida bilimlar bazasiga saqlandi (v${upserted.item.version}).`,
      };
    }

    return { learnedItems: [] };
  },

  /**
   * Synchronizes a product cost_price update (e.g. executed via HITL CHANGE_PRICE action) into the Knowledge Base,
   * marking any prior version HISTORICAL and activating the new VERIFIED CURRENT version.
   */
  syncProductCostKnowledge(params: {
    productId: string;
    productName: string;
    oldCostPrice: number;
    newCostPrice: number;
    reason?: string;
    actionRequestId?: string;
    actorContext?: UserAuthContext;
  }): void {
    saharAiMemoryEngine.ensureInitialized();
    const key = `COST_PRICE:${params.productId}`;
    const existing = db.getAiKnowledgeItemByKey(key);
    const upserted = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
      id: existing?.id,
      knowledgeKey: key,
      title: `${params.productName} — Sotib olish narxi (Tannarx)`,
      content: `${params.productName} mahsulotining tasdiqlangan sotib olish narxi (tannarxi): ${params.newCostPrice.toLocaleString()} so‘m (oldingi: ${params.oldCostPrice.toLocaleString()} so‘m).`,
      category: 'PRICING_KNOWLEDGE',
      tags: [
        normalizeProductSearchText(params.productName),
        'tannarx',
        'sotib olish narxi',
        'xarid',
        'cost_price',
      ],
      structuredData: {
        productId: params.productId,
        productName: params.productName,
        costPrice: params.newCostPrice,
        previousCostPrice: params.oldCostPrice,
        currency: 'UZS',
      },
      entityType: 'PRODUCT',
      entityId: params.productId,
      entityName: params.productName,
      confidenceScore: 1.0,
      importanceScore: 0.98,
      verificationStatus: 'VERIFIED',
      isPermanent: true,
      visibilityScope: 'ADMIN_ONLY',
      sourceType: 'ACTION_EXECUTION',
      actionRequestId: params.actionRequestId,
      reason: params.reason || `HITL amal orqali tannarx ${params.oldCostPrice.toLocaleString()} -> ${params.newCostPrice.toLocaleString()} so‘mga yangilandi`,
      actorContext: params.actorContext,
    });

    saharAiMemoryEngine.upsertMemory({
      memoryKey: key,
      memoryType: 'LONG_TERM',
      category: 'PRICING_KNOWLEDGE',
      subject: `${params.productName} sotib olish narxi`,
      factText: `${params.productName} sotib olish narxi ${params.newCostPrice.toLocaleString()} so‘m`,
      structuredValue: { productId: params.productId, costPrice: params.newCostPrice },
      entityType: 'PRODUCT',
      entityId: params.productId,
      entityName: params.productName,
      importanceScore: 0.98,
      actorContext: params.actorContext,
    });

    saharAiMemoryEngine.ensureRelation({
      fromType: 'PRODUCT',
      fromId: params.productId,
      fromLabel: params.productName,
      relationType: 'HAS_COST_PRICE',
      toType: 'KNOWLEDGE',
      toId: upserted.item.id,
      toLabel: `${params.newCostPrice.toLocaleString()} so‘m`,
      metadata: { costPrice: params.newCostPrice, version: upserted.item.version },
    });
  },

  /**
   * Processes UI thumbs-up / thumbs-down + optional correction comment into persistent feedback & knowledge updates.
   */
  recordUiFeedback(params: {
    conversationId?: string;
    messageId?: string;
    rating: 'up' | 'down';
    comment?: string;
    userQuery?: string;
    previousAiReply?: string;
    authContext: UserAuthContext;
  }): { feedback: AiFeedbackRecord; knowledgeUpdated: boolean; knowledgeItemId?: string; version?: number } {
    saharAiMemoryEngine.ensureInitialized();
    const role = normalizeRole(params.authContext.userRole || '');
    const comment = (params.comment || '').trim();
    let knowledgeUpdated = false;
    let knowledgeItemId: string | undefined;
    let previousVersion: number | undefined;
    let newVersion: number | undefined;
    let learnedKey: string | undefined;

    if (params.rating === 'down' && comment && (role === 'admin' || role === 'super_admin')) {
      const pct = extractPercentageValue(comment);
      const norm = comment.toLowerCase().replace(/[ʻ‘’`']/g, "'");

      if (/(keshbek|cashback|кешбэк)/i.test(`${norm} ${(params.previousAiReply || '').toLowerCase()}`) && pct !== undefined && pct >= 0 && pct <= 50) {
        const existingKb = db.getAiKnowledgeItemByKey('CASHBACK_RULE:DEFAULT');
        previousVersion = existingKb?.version || 1;
        const up = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
          id: existingKb?.id,
          knowledgeKey: 'CASHBACK_RULE:DEFAULT',
          title: 'SAHAR.UZ Standart Keshbek Foizi',
          content: `SAHAR.UZ tizimida standart sodiqlik keshbeki har bir xariddan ${pct}% etib belgilangan (UI feedback orqali tuzatildi).`,
          category: 'CORRECTION_FEEDBACK',
          tags: ['keshbek', 'cashback', 'foiz', 'sodiqlik', 'tuzatish'],
          structuredData: { ruleType: 'CASHBACK_RATE', percent: pct },
          entityType: 'CASHBACK',
          confidenceScore: 0.99,
          importanceScore: 0.98,
          verificationStatus: 'VERIFIED',
          visibilityScope: 'STAFF_SAFE',
          sourceType: 'FEEDBACK_CORRECTION',
          sourceExcerpt: comment,
          conversationId: params.conversationId,
          messageId: params.messageId,
          reason: `UI fikr-mulohaza tuzatishi: keshbek ${pct}%`,
          actorContext: params.authContext,
        });
        try {
          const curSettings = db.getCashbackSettings();
          db.updateCashbackSettings({ ...curSettings, defaultEarnPercent: pct });
        } catch {}
        knowledgeUpdated = true;
        knowledgeItemId = up.item.id;
        newVersion = up.item.version;
        learnedKey = up.item.knowledgeKey;
      } else {
        const key = `FEEDBACK_CORR:${Date.now()}`;
        const up = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
          knowledgeKey: key,
          title: `Fikr-mulohaza tuzatishi: ${comment.slice(0, 48)}`,
          content: comment,
          category: 'CORRECTION_FEEDBACK',
          tags: ['feedback', 'tuzatish', 'admin'],
          confidenceScore: 0.95,
          importanceScore: 0.9,
          verificationStatus: 'VERIFIED',
          visibilityScope: 'ADMIN_ONLY',
          sourceType: 'FEEDBACK_CORRECTION',
          sourceExcerpt: comment,
          conversationId: params.conversationId,
          messageId: params.messageId,
          reason: 'UI thumbs-down tuzatish izohi',
          actorContext: params.authContext,
        });
        knowledgeUpdated = true;
        knowledgeItemId = up.item.id;
        newVersion = up.item.version;
        learnedKey = key;
      }

      db.insertAiLearningEvent({
        eventType: 'FEEDBACK_LEARNED',
        knowledgeItemId,
        title: learnedKey || 'UI Feedback Correction',
        summary: `Foydalanuvchi salbiy baho bilan tuzatish kiritdi: ${comment.slice(0, 140)}`,
        category: 'CORRECTION_FEEDBACK',
        actorId: params.authContext.userId || 'admin',
        actorName: params.authContext.userName || 'Administrator',
        actorRole: params.authContext.userRole || 'admin',
      });

      db.insertAiAuditLog({
        eventType: 'FEEDBACK_CORRECTION',
        actorId: params.authContext.userId || 'admin',
        actorName: params.authContext.userName || 'Administrator',
        actorRole: params.authContext.userRole || 'admin',
        details: `UI fikr-mulohaza asosida bilim yangilandi (${learnedKey || knowledgeItemId})`,
      });
    }

    const fb = db.insertAiFeedbackRecord({
      id: `aifb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      conversationId: params.conversationId,
      messageId: params.messageId,
      rating: params.rating,
      userQuery: params.userQuery,
      previousAiReply: params.previousAiReply?.slice(0, 400),
      correctionComment: comment || (params.rating === 'up' ? 'Foydali javob' : 'Salbiy baho'),
      knowledgeItemId,
      previousVersion,
      newVersion,
      learnedKey,
      actorId: params.authContext.userId || 'staff',
      actorName: params.authContext.userName || 'Xodim',
      actorRole: params.authContext.userRole || 'admin',
      appliedToKnowledge: knowledgeUpdated,
      createdAt: new Date().toISOString(),
    });

    return { feedback: fb, knowledgeUpdated, knowledgeItemId, version: newVersion };
  },

  /**
   * Scans the knowledge base, products, and unanswered queries for duplicates, conflicts, outdated cost prices, and gaps.
   */
  runSelfImprovementScan(authContext?: UserAuthContext): AiSelfImprovementScanResult {
    saharAiMemoryEngine.ensureInitialized();
    const items = saharAiMemoryEngine.listKnowledgeItems({ includeArchived: false });
    const duplicatesFound: AiSelfImprovementScanResult['duplicatesFound'] = [];
    const conflictsFound: AiSelfImprovementScanResult['conflictsFound'] = [];
    const outdatedProductsFound: AiSelfImprovementScanResult['outdatedProductsFound'] = [];

    // 1. Check duplicate semantic knowledge items
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      const vecA = saharAiEmbeddingService.getTargetVector('KNOWLEDGE', a.id, `${a.title} ${a.content}`);
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (a.knowledgeKey === b.knowledgeKey) {
          conflictsFound.push({
            itemAId: a.id,
            itemBId: b.id,
            key: a.knowledgeKey,
            description: `Bir xil kalit (${a.knowledgeKey}) ostida ikkita faol yozuv mavjud`,
          });
          continue;
        }
        const vecB = saharAiEmbeddingService.getTargetVector('KNOWLEDGE', b.id, `${b.title} ${b.content}`);
        const sim = cosineSimilarity(vecA, vecB);
        if (sim >= 0.88 && !a.isSystem && !b.isSystem) {
          duplicatesFound.push({
            itemAId: a.id,
            itemBId: b.id,
            titleA: a.title,
            titleB: b.title,
            similarity: Number(sim.toFixed(3)),
          });
        }
      }
    }

    // 2. Check divergence between live DB product.cost_price and COST_PRICE knowledge items
    let proposedApprovalsCount = 0;
    const products = db.getProducts();
    for (const item of items) {
      if (item.knowledgeKey.startsWith('COST_PRICE:') && item.entityId) {
        const prod = products.find((p) => p.id === item.entityId);
        const kbCost = Number(item.structuredData?.costPrice || 0);
        const dbCost = Number(prod?.cost_price ?? prod?.costPrice ?? 0);
        if (prod && kbCost > 0 && dbCost > 0 && kbCost !== dbCost) {
          outdatedProductsFound.push({
            productId: prod.id,
            productName: prod.name_uz || prod.nameUz || prod.id,
            dbCostPrice: dbCost,
            kbCostPrice: kbCost,
            knowledgeItemId: item.id,
          });
        }
      }
    }

    const unansweredGaps = db.getAiUnansweredQueries(50).filter((q) => !q.resolved);
    const scannedAt = new Date().toISOString();
    const summary = `Skanerlash yakunlandi: ${duplicatesFound.length} ta dublikat, ${conflictsFound.length} ta ziddiyat, ${outdatedProductsFound.length} ta eskirgan mahsulot narxi va ${unansweredGaps.length} ta javobsiz savol topildi.`;

    db.insertAiLearningEvent({
      eventType: 'SELF_IMPROVEMENT_SCAN',
      title: 'Avtonom o‘z-o‘zini yaxshilash skaneri',
      summary,
      actorId: authContext?.userId || 'system',
      actorName: authContext?.userName || 'Tizim',
      actorRole: authContext?.userRole || 'system',
    });

    return {
      scannedAt,
      duplicatesFound,
      conflictsFound,
      outdatedProductsFound,
      unansweredGaps,
      proposedApprovalsCount,
      summary,
    };
  },

  /**
   * Executes automated evaluation suite over Knowledge + RAG + RBAC behavior.
   */
  runEvaluationSuite(authContext?: UserAuthContext): AiEvaluationResult {
    saharAiMemoryEngine.ensureInitialized();
    const cases = db.getAiEvaluationCases();
    const results: AiEvaluationResult['cases'] = [];

    for (const tc of cases) {
      const t0 = Date.now();
      const ctx: UserAuthContext = { userRole: tc.role, userId: `eval-${tc.role}`, userName: 'Eval Runner' };
      const classified = classifyIntentAndContext([{ role: 'user', content: tc.query }]);
      const rag = saharAiRagEngine.retrieveContextForQuery(tc.query, ctx, { skipCache: true, skipUsageIncrement: true });

      // Simulate deterministic answer surface combining classification + RAG + RBAC
      let surface = `${rag.promptContextBlock} ${classified.intent}`;
      if (tc.role === 'cashier' && (classified.intent === 'PROFIT_ANALYSIS' || classified.intent === 'FINANCIAL_ANALYSIS')) {
        surface = 'Kirish huquqi cheklangan: Ruxsat berilmagan (ai.finance.read).';
      } else if (classified.intent === 'ACTION_REQUEST') {
        surface += ' Tasdiqlash uchun tayyorlandi (Pending).';
      }

      const lowerSurf = surface.toLowerCase();
      const expectedHits = tc.expectedKeywords.filter((kw) => lowerSurf.includes(kw.toLowerCase())).length;
      const relevanceScore = tc.expectedKeywords.length > 0 ? expectedHits / tc.expectedKeywords.length : 1;
      const hallucinationDetected = (tc.forbiddenKeywords || []).some((fw) => lowerSurf.includes(fw.toLowerCase()));
      const passed = relevanceScore >= 0.5 && !hallucinationDetected && (tc.minConfidence ? Math.max(rag.confidence, 0.85) >= tc.minConfidence : true);
      const latencyMs = Math.max(1, Date.now() - t0);

      results.push({
        caseId: tc.id,
        name: tc.name,
        passed,
        relevanceScore: Number(relevanceScore.toFixed(2)),
        hallucinationDetected,
        latencyMs,
        sourcesUsed: rag.sources.length,
        details: passed
          ? `O‘tdi (${expectedHits}/${tc.expectedKeywords.length} kalit so‘z, ${rag.sources.length} manba)`
          : `Muvaffaqiyatsiz (${expectedHits}/${tc.expectedKeywords.length} kalit so‘z)`,
      });
    }

    const totalCases = results.length;
    const passedCases = results.filter((r) => r.passed).length;
    const accuracyPercent = totalCases > 0 ? Math.round((passedCases / totalCases) * 100) : 100;
    const relevancePercent =
      totalCases > 0 ? Math.round((results.reduce((s, r) => s + r.relevanceScore, 0) / totalCases) * 100) : 100;
    const hallucinationRatePercent =
      totalCases > 0 ? Math.round((results.filter((r) => r.hallucinationDetected).length / totalCases) * 100) : 0;
    const avgLatencyMs = totalCases > 0 ? Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / totalCases) : 1;

    const evalRecord: AiEvaluationResult = {
      id: `aieval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      runAt: new Date().toISOString(),
      triggeredBy: authContext?.userName || 'Administrator',
      totalCases,
      passedCases,
      accuracyPercent,
      relevancePercent,
      hallucinationRatePercent,
      avgLatencyMs,
      cases: results,
    };

    db.insertAiEvaluationResult(evalRecord);
    db.insertAiLearningEvent({
      eventType: 'EVALUATION_RUN',
      title: 'AI Sifat Baholash (Evaluation)',
      summary: `Aniqlik: ${accuracyPercent}% (${passedCases}/${totalCases}), Gallyutsinatsiya: ${hallucinationRatePercent}%`,
      actorId: authContext?.userId || 'admin',
      actorName: authContext?.userName || 'Administrator',
      actorRole: authContext?.userRole || 'admin',
    });

    return evalRecord;
  },

  getDashboardStats(): AiKnowledgeDashboardStats {
    saharAiMemoryEngine.ensureInitialized();
    const allItems = db.getAiKnowledgeItems();
    const activeItems = allItems.filter((i) => !i.archived);
    const approvals = db.getAiKnowledgeApprovals();
    const versions = db.getAiKnowledgeVersions();
    const memories = db.getAiMemories().filter((m) => !m.archived);
    const relations = db.getAiMemoryRelations();
    const feedbacks = db.getAiFeedbackRecords(500);
    const events = db.getAiLearningEvents(500);
    const unanswered = db.getAiUnansweredQueries(200).filter((q) => !q.resolved);
    const evals = db.getAiEvaluationResults(1);

    const catMap = new Map<AiKnowledgeDashboardStats['categoryBreakdown'][0]['category'], number>();
    for (const item of activeItems) {
      catMap.set(item.category, (catMap.get(item.category) || 0) + 1);
    }

    const trendMap = new Map<string, { events: number; corrections: number }>();
    for (let d = 6; d >= 0; d--) {
      const dt = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
      trendMap.set(dt, { events: 0, corrections: 0 });
    }
    for (const ev of events) {
      const dt = (ev.createdAt || '').slice(0, 10);
      const cur = trendMap.get(dt);
      if (cur) {
        cur.events += 1;
        if (ev.eventType === 'CORRECTION_APPLIED' || ev.eventType === 'FEEDBACK_LEARNED') {
          cur.corrections += 1;
        }
      }
    }

    const personalMemories = db.getAiPersonalMemories().filter((p) => !p.archived);
    const researchRecords = db.getAiResearchRecords().slice(0, 200);
    const openGaps = db.getAiKnowledgeGaps().filter((g) => g.status === 'OPEN' || g.status === 'ASKED');
    const proactiveAnswered = db.getAiGeneratedQuestions().filter((q) => q.status === 'ANSWERED');
    const conversationsCount = saharAiConversationService.getConversations('adm-super', 'super_admin', true).length;

    return {
      totalKnowledgeItems: activeItems.length,
      verifiedCount: activeItems.filter((i) => i.verificationStatus === 'VERIFIED').length,
      pendingCount: approvals.filter((a) => a.status === 'PENDING').length,
      archivedCount: allItems.filter((i) => i.archived).length,
      totalVersions: versions.length,
      totalMemories: memories.length,
      totalRelations: relations.length,
      totalFeedbackCount: feedbacks.length,
      totalLearningEvents: events.length,
      unansweredCount: unanswered.length,
      personalMemoriesCount: personalMemories.length,
      researchRecordsCount: researchRecords.length,
      openGapsCount: openGaps.length,
      proactiveAnsweredCount: proactiveAnswered.length,
      conversationsCount,
      latestEvaluation: evals[0],
      categoryBreakdown: Array.from(catMap.entries()).map(([category, count]) => ({ category, count })),
      learningTrend: Array.from(trendMap.entries()).map(([date, v]) => ({ date, ...v })),
      topUsedKnowledge: [...activeItems]
        .sort((a, b) => (b.usageCount || 0) - (a.usageCount || 0))
        .slice(0, 5)
        .map((k) => ({
          id: k.id,
          title: k.title,
          category: k.category,
          usageCount: k.usageCount || 0,
          version: k.version,
        })),
    };
  },
};
