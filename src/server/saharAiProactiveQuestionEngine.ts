import { db } from '../services/database';
import { getTashkentDateString, getTashkentTimeString } from '../utils/tashkentDate';
import { normalizeRole } from './adminSecurity';
import { saharAiMemoryEngine } from './saharAiMemoryEngine';
import { saharAiPersonalIntelligenceService } from './saharAiPersonalIntelligenceService';
import type {
  AiGeneratedQuestionRecord,
  AiKnowledgeGapRecord,
  AiKnowledgeGapType,
  AiProactiveConfig,
  AiQuestionResponseRecord,
  UserAuthContext,
} from './saharAiTypes';

function isTimeInQuietHours(hhmm: string, start: string, end: string): boolean {
  const toMin = (t: string) => {
    const [h, m] = String(t || '00:00')
      .split(':')
      .map((n) => parseInt(n, 10) || 0);
    return h * 60 + m;
  };
  const cur = toMin(hhmm);
  const s = toMin(start);
  const e = toMin(end);
  if (s === e) return false;
  if (s < e) return cur >= s && cur < e;
  // Crosses midnight (e.g., 22:00 -> 08:00)
  return cur >= s || cur < e;
}

function calcPriority(importance: number, relevance: number, impact: number): number {
  return Math.round(Math.min(1, Math.max(0, importance * 0.4 + relevance * 0.3 + impact * 0.3)) * 100);
}

export const saharAiProactiveQuestionEngine = {
  getConfig(): AiProactiveConfig {
    return db.getAiProactiveConfig();
  },

  updateConfig(patch: Partial<AiProactiveConfig>, actorName = 'Admin'): AiProactiveConfig {
    return db.updateAiProactiveConfig(patch, actorName);
  },

  /**
   * Scans SAHAR.UZ DB, Knowledge Base, Personal Memory, Research, and Unanswered Queries
   * to identify real missing knowledge gaps and score their importance.
   */
  detectAndScoreGaps(authContext?: UserAuthContext): {
    gaps: AiKnowledgeGapRecord[];
    newQuestionsCreated: AiGeneratedQuestionRecord[];
  } {
    saharAiMemoryEngine.ensureInitialized();
    const role = normalizeRole(authContext?.userRole || 'admin');
    if (role !== 'admin' && role !== 'super_admin') {
      return { gaps: [], newQuestionsCreated: [] };
    }

    const userId = String(authContext?.userId || 'admin');
    const now = new Date().toISOString();
    const existingGaps = db.getAiKnowledgeGaps();
    const byKey = new Map(existingGaps.map((g) => [g.gapKey, g]));
    const newQuestionsCreated: AiGeneratedQuestionRecord[] = [];

    const ensureGapAndQuestion = (spec: {
      gapKey: string;
      gapType: AiKnowledgeGapType;
      title: string;
      description: string;
      targetCategory: AiKnowledgeGapRecord['targetCategory'];
      importance: number;
      relevance: number;
      impact: number;
      relatedEntityId?: string;
      relatedEntityName?: string;
      questionText: string;
      contextExplanation: string;
      topic: string;
      targetMemoryLayer: AiGeneratedQuestionRecord['targetMemoryLayer'];
    }) => {
      const prev = byKey.get(spec.gapKey);
      if (prev && (prev.status === 'RESOLVED' || prev.status === 'DISMISSED')) {
        return;
      }

      const priority = calcPriority(spec.importance, spec.relevance, spec.impact);
      const gapRecord: AiKnowledgeGapRecord = {
        id: prev?.id || `aigap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        gapKey: spec.gapKey,
        gapType: spec.gapType,
        title: spec.title,
        description: spec.description,
        targetCategory: spec.targetCategory,
        importanceScore: spec.importance,
        relevanceScore: spec.relevance,
        businessImpactScore: spec.impact,
        totalPriorityScore: priority,
        status: prev?.status || 'OPEN',
        relatedEntityId: spec.relatedEntityId,
        relatedEntityName: spec.relatedEntityName,
        createdAt: prev?.createdAt || now,
        updatedAt: now,
      };
      db.upsertAiKnowledgeGap(gapRecord);

      const hasPendingOrAskedQuestion = db
        .getAiGeneratedQuestions()
        .some(
          (q) =>
            q.gapId === gapRecord.id &&
            (q.status === 'PENDING' || q.status === 'ASKED' || q.status === 'POSTPONED')
        );
      if (!hasPendingOrAskedQuestion) {
        const qRec = db.upsertAiGeneratedQuestion({
          id: `aipq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          gapId: gapRecord.id,
          targetUserId: userId,
          topic: spec.topic,
          contextExplanation: spec.contextExplanation,
          questionText: spec.questionText,
          targetMemoryLayer: spec.targetMemoryLayer,
          priorityScore: priority,
          status: 'PENDING',
          createdAt: now,
        });
        newQuestionsCreated.push(qRec);
      }
    };

    // 1. Check Products missing cost_price (hurts gross profit & margin accuracy)
    const productsWithoutCost = db
      .getProducts()
      .filter((p) => Number(p.cost_price ?? p.costPrice ?? 0) <= 0 && (p.stock_quantity ?? p.stockQuantity ?? 0) > 0);
    if (productsWithoutCost.length > 0) {
      const sample = productsWithoutCost.slice(0, 3).map((p) => p.name_uz || p.nameUz).join(', ');
      ensureGapAndQuestion({
        gapKey: 'GAP:MISSING_PRODUCT_COST_PRICE',
        gapType: 'MISSING_BUSINESS_INFO',
        title: `${productsWithoutCost.length} ta faol mahsulotda tannarx (cost_price) kiritilmagan`,
        description: `Ushbu tovarlarda sotib olish narxi 0 ko‘rsatilgan: ${sample}. Bu sof foyda hisobini buzishi mumkin.`,
        targetCategory: 'PRICING_KNOWLEDGE',
        importance: 0.95,
        relevance: 0.9,
        impact: 0.95,
        relatedEntityId: productsWithoutCost[0].id,
        relatedEntityName: sample,
        topic: 'pricing',
        contextExplanation: `Bazada ${productsWithoutCost.length} ta tovarda tannarx kiritilmagan (masalan: ${sample}).`,
        questionText: `Tahlil aniqligi uchun ayting-chi: «${productsWithoutCost[0].name_uz}» mahsulotini yetkazib beruvchidan necha so‘mga sotib olasiz?`,
        targetMemoryLayer: 'BUSINESS_MEMORY',
      });
    }

    // 2. Check Suppliers missing phone or payment terms
    const suppliersMissingTerms = db.getSuppliers().filter((s) => !s.phone || s.phone.trim().length < 5);
    if (suppliersMissingTerms.length > 0) {
      const sup = suppliersMissingTerms[0];
      ensureGapAndQuestion({
        gapKey: `GAP:SUPPLIER_DETAILS:${sup.id}`,
        gapType: 'MISSING_SUPPLIER_DETAILS',
        title: `Yetkazib beruvchi «${sup.name}» ma’lumotlari to‘liq emas`,
        description: `Hamkor bo‘yicha telefon raqami yoki to‘lov/yetkazib berish shartlari kiritilmagan.`,
        targetCategory: 'SUPPLIER_KNOWLEDGE',
        importance: 0.72,
        relevance: 0.75,
        impact: 0.7,
        relatedEntityId: sup.id,
        relatedEntityName: sup.name,
        topic: 'suppliers',
        contextExplanation: `«${sup.name}» yetkazib beruvchisi bo‘yicha yetkazish kunlari va to‘lov muddati bilimlar bazasida yo‘q.`,
        questionText: `«${sup.name}» yetkazib beruvchisi bilan to‘lov tartibi (naqd/kredit muddati) va buyurtma yetkazib berish kuni qanday belgilangan?`,
        targetMemoryLayer: 'BUSINESS_MEMORY',
      });
    }

    // 3. Check Cashback tiered / expiration rules
    const hasDetailedCashbackRule = saharAiMemoryEngine
      .listKnowledgeItems({ includeArchived: false })
      .some((k) => k.knowledgeKey.startsWith('CASHBACK_RULE:TIERS'));
    if (!hasDetailedCashbackRule) {
      ensureGapAndQuestion({
        gapKey: 'GAP:CASHBACK_TIER_POLICY',
        gapType: 'UNCLEAR_ADMIN_RULE',
        title: 'VIP / darajali keshbek va bonus amal qilish qoidasi aniqlanmagan',
        description: 'Baza keshbek foizi bor, lekin VIP mijozlar yoki bonus kuydirilish muddati qoidasi kiritilmagan.',
        targetCategory: 'OPERATIONAL_RULE',
        importance: 0.76,
        relevance: 0.8,
        impact: 0.78,
        topic: 'cashback',
        contextExplanation: 'Keshbek bo‘yicha bazaviy foiz mavjud, lekin darajalar va amal qilish muddati ko‘rsatilmagan.',
        questionText: 'SAHAR.UZ da yig‘ilgan keshbek ballari qancha muddatda amal qiladi va VIP mijozlar uchun alohida foiz bormi?',
        targetMemoryLayer: 'PROCEDURAL_MEMORY',
      });
    }

    // 4. Check Personal Expansion Goal without centralized warehouse strategy
    const personalItems = db.getAiPersonalMemories(userId).filter((m) => !m.archived);
    const expansionGoal = personalItems.find((m) => m.memoryKey.includes('EXPANSION_GOAL'));
    const hasWarehouse = personalItems.some((m) => /ombor|warehouse|markaziy/i.test(`${m.title} ${m.content}`));
    if (expansionGoal && !hasWarehouse) {
      ensureGapAndQuestion({
        gapKey: `GAP:EXPANSION_WAREHOUSE:${userId}`,
        gapType: 'MISSING_PERSONAL_INFO',
        title: 'Filiallarni kengaytirish uchun markaziy ombor strategiyasi aniqlanmagan',
        description: 'Yangi filiallar ochish rejangiz bor, ammo markaziy ombor (central warehouse) modeli tanlanmagan.',
        targetCategory: 'PERSONAL_MEMORY',
        importance: 0.94,
        relevance: 0.96,
        impact: 0.92,
        topic: 'strategy_goals',
        contextExplanation: 'Filiallarni kengaytirish rejangiz asosida ta’minot zanjiri modelini bilish muhim.',
        questionText: 'Yangi filiallarni ochishda markaziy ombor (central warehouse) qurishni rejalashtiryapsizmi yoki har bir filial to‘g‘ridan-to‘g‘ri ta’minotchidan oladimi?',
        targetMemoryLayer: 'PERSONAL_MEMORY',
      });
    }

    // 5. Unresolved recurring unanswered queries
    const unresolvedRecurring = db
      .getAiUnansweredQueries(30)
      .filter((q) => !q.resolved && q.count >= 2);
    for (const uq of unresolvedRecurring.slice(0, 2)) {
      ensureGapAndQuestion({
        gapKey: `GAP:UNANSWERED:${uq.id}`,
        gapType: 'UNANSWERED_HISTORICAL_QUESTION',
        title: `Takroriy javobsiz savol (${uq.count} marta): ${uq.query.slice(0, 60)}`,
        description: `Ushbu savolga bilimlar bazasida aniq javob topilmagan: "${uq.query}"`,
        targetCategory: 'BUSINESS_KNOWLEDGE',
        importance: 0.85,
        relevance: 0.88,
        impact: 0.82,
        relatedEntityId: uq.id,
        relatedEntityName: uq.query.slice(0, 50),
        topic: 'general',
        contextExplanation: `Bu savol ${uq.count} marta so‘ralgan, ammo bazada aniq qoida yo‘q.`,
        questionText: `Avval «${uq.query.slice(0, 90)}» haqida so‘ralgan edi. Bu bo‘yicha bizning aniq qoidamiz qanday?`,
        targetMemoryLayer: 'BUSINESS_MEMORY',
      });
    }

    // 6. Expired web research records needing re-verification
    const nowMs = Date.now();
    const expiredResearch = db
      .getAiResearchRecords()
      .slice(0, 20)
      .filter((r) => new Date(r.expiresAt).getTime() <= nowMs && r.verificationStatus !== 'OUTDATED');
    for (const er of expiredResearch.slice(0, 2)) {
      db.upsertAiResearchRecord({ ...er, verificationStatus: 'OUTDATED' });
      ensureGapAndQuestion({
        gapKey: `GAP:OUTDATED_RESEARCH:${er.id}`,
        gapType: 'OUTDATED_RESEARCH',
        title: `Tadqiqot eskirgan: ${er.topic}`,
        description: `«${er.topic}» bo‘yicha internet tadqiqoti amal qilish muddati (${er.expiresAt.slice(0, 10)}) tugagan.`,
        targetCategory: 'RESEARCH_FINDING',
        importance: 0.74,
        relevance: 0.78,
        impact: 0.7,
        relatedEntityId: er.id,
        relatedEntityName: er.topic,
        topic: 'research',
        contextExplanation: 'Avvalgi tadqiqot ma’lumotlari eskirgan bo‘lishi mumkin.',
        questionText: `«${er.topic}» mavzusidagi tadqiqot muddati tugadi — internetdan yangilangan ma’lumotlarni qayta tekshiraymi?`,
        targetMemoryLayer: 'BUSINESS_MEMORY',
      });
    }

    return { gaps: db.getAiKnowledgeGaps(), newQuestionsCreated };
  },

  /**
   * Creates a contextual adaptive follow-up question tailored to what the admin just stated.
   */
  generateAdaptiveFollowUp(params: {
    triggerTopic: string;
    contextText: string;
    gapId?: string;
    parentQuestionId?: string;
    authContext?: UserAuthContext;
  }): AiGeneratedQuestionRecord {
    const userId = String(params.authContext?.userId || 'admin');
    const norm = params.contextText.toLowerCase().replace(/[ʻ‘’`']/g, "'");
    const now = new Date().toISOString();

    let questionText = 'Ushbu jarayon uchun mas’ul xodim yoki KPI mezoni qanday belgilangan?';
    let contextExplanation = 'Jarayon tafsilotlarini aniqlashtirish AI tahlilini yaxshilaydi.';
    let targetMemoryLayer: AiGeneratedQuestionRecord['targetMemoryLayer'] = 'BUSINESS_MEMORY';
    let priorityScore = 82;

    if (params.triggerTopic === 'expansion_warehouse' || /(\d+)\s*(?:ta\s*)?(?:filial|branch)/i.test(norm)) {
      contextExplanation = 'Siz filiallar tarmog‘ini kengaytirishni rejalashtiryapsiz.';
      questionText =
        'Rejangizdagi yangi filiallar uchun yagona markaziy ombor (central warehouse) tashkil qilasizmi yoki har bir filial alohida qabul qiladimi?';
      targetMemoryLayer = 'PERSONAL_MEMORY';
      priorityScore = 94;
    } else if (/markaziy\s*ombor|central\s*warehouse/i.test(norm)) {
      contextExplanation = 'Markaziy ombor strategiyasi qayd etildi.';
      questionText =
        'Markaziy ombordan filiallarga tovar tashishda shaxsiy logistika/kuryer parkidan foydalanasizmi va minimal zaxira chegarasi necha kunlik bo‘ladi?';
      targetMemoryLayer = 'PROCEDURAL_MEMORY';
      priorityScore = 88;
    } else if (/(keshbek|cashback)/i.test(norm)) {
      contextExplanation = 'Keshbek siyosatini to‘liq bilish marketing tavsiyalarini aniqlashtiradi.';
      questionText = 'Mijoz yig‘ilgan keshbekni bitta xaridning maksimal necha foizigacha ishlatishi mumkin?';
      targetMemoryLayer = 'PROCEDURAL_MEMORY';
      priorityScore = 80;
    }

    // Avoid exact duplicate pending question
    const duplicate = db
      .getAiGeneratedQuestions()
      .find(
        (q) =>
          q.targetUserId === userId &&
          (q.status === 'PENDING' || q.status === 'ASKED') &&
          q.questionText === questionText
      );
    if (duplicate) return duplicate;

    return db.upsertAiGeneratedQuestion({
      id: `aipq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      gapId: params.gapId,
      parentQuestionId: params.parentQuestionId,
      targetUserId: userId,
      topic: params.triggerTopic,
      contextExplanation,
      questionText,
      targetMemoryLayer,
      priorityScore,
      status: 'PENDING',
      followUpHints: ['Markaziy ombor bo‘ladi', 'Har filial alohida ishlaydi', 'Keyinroq javob beraman'],
      createdAt: now,
    });
  },

  /**
   * Selects at most ONE non-intrusive proactive question if configuration, quiet hours,
   * daily quota, and session limits permit.
   */
  selectNextProactiveQuestionForChat(
    authContext?: UserAuthContext,
    sessionAskedCount = 0,
    options?: { allowForceInGapSession?: boolean }
  ): AiGeneratedQuestionRecord | undefined {
    const role = normalizeRole(authContext?.userRole || '');
    if (role !== 'admin' && role !== 'super_admin') return undefined;

    const cfg = db.getAiProactiveConfig();
    if (!cfg.enabled || (!cfg.askInOrdinaryChat && !options?.allowForceInGapSession)) return undefined;
    if (sessionAskedCount >= cfg.maxQuestionsPerSession) return undefined;

    const nowTime = getTashkentTimeString().slice(0, 5);
    if (isTimeInQuietHours(nowTime, cfg.quietHoursStart, cfg.quietHoursEnd)) {
      return undefined;
    }

    const userId = String(authContext?.userId || 'admin');
    const todayStr = getTashkentDateString();
    const allQuestions = db.getAiGeneratedQuestions();
    const askedTodayCount = allQuestions.filter(
      (q) => q.targetUserId === userId && q.askedAt && getTashkentDateString(q.askedAt) === todayStr
    ).length;

    if (askedTodayCount >= cfg.maxQuestionsPerDay) return undefined;

    const nowMs = Date.now();
    const eligible = allQuestions
      .filter((q) => {
        if (q.targetUserId !== userId) return false;
        if (q.priorityScore < cfg.minGapPriorityScore) return false;
        if (q.status === 'ANSWERED' || q.status === 'SKIPPED') return false;
        if (q.status === 'POSTPONED' && q.postponeUntil && new Date(q.postponeUntil).getTime() > nowMs) {
          return false;
        }
        return q.status === 'PENDING' || q.status === 'POSTPONED';
      })
      .sort((a, b) => b.priorityScore - a.priorityScore || b.createdAt.localeCompare(a.createdAt));

    const next = eligible[0];
    if (!next) return undefined;

    const asked = db.upsertAiGeneratedQuestion({
      ...next,
      status: 'ASKED',
      askedAt: new Date().toISOString(),
    });

    if (next.gapId) {
      const gap = db.getAiKnowledgeGaps().find((g) => g.id === next.gapId);
      if (gap && gap.status === 'OPEN') {
        db.upsertAiKnowledgeGap({ ...gap, status: 'ASKED', updatedAt: new Date().toISOString() });
      }
    }

    db.insertAiLearningEvent({
      eventType: 'PROACTIVE_QUESTION_ASKED',
      title: `Proaktiv savol: ${next.topic}`,
      summary: next.questionText,
      actorId: userId,
      actorName: authContext?.userName || 'Administrator',
      actorRole: authContext?.userRole || 'admin',
    });

    return asked;
  },

  /**
   * Processes an admin's answer to a proactive question, closes the knowledge gap,
   * stores structured verified memory/knowledge, and optionally creates a follow-up question.
   */
  processQuestionAnswer(
    questionId: string,
    answerText: string,
    authContext: UserAuthContext
  ): {
    success: boolean;
    question?: AiGeneratedQuestionRecord;
    response?: AiQuestionResponseRecord;
    storedKnowledgeId?: string;
    storedMemoryId?: string;
    nextAdaptiveQuestion?: AiGeneratedQuestionRecord;
    error?: string;
  } {
    const role = normalizeRole(authContext.userRole);
    if (role !== 'admin' && role !== 'super_admin') {
      return { success: false, error: 'Proaktiv savollarga javob berish faqat Admin/Super Admin uchun' };
    }
    const question = db.getAiGeneratedQuestionById(questionId);
    if (!question) return { success: false, error: 'Savol topilmadi' };
    const cleanAnswer = String(answerText || '').trim();
    if (!cleanAnswer) return { success: false, error: 'Javob matni bo‘sh bo‘lmasligi kerak' };

    const now = new Date().toISOString();
    let storedKnowledgeId: string | undefined;
    let storedMemoryId: string | undefined;
    const storedMemoryIds: string[] = [];
    const storedKnowledgeIds: string[] = [];

    if (question.targetMemoryLayer === 'PERSONAL_MEMORY') {
      const savedMem = saharAiPersonalIntelligenceService.createOrUpdateManual(
        {
          category: 'IMPORTANT_PLAN',
          title: `${question.topic} — Administrator qarori`,
          content: `${question.questionText} → Javob: ${cleanAnswer}`,
          factOrAssumption: 'FACT',
          sensitivityLevel: 'NORMAL',
          confirmedByUser: true,
          importanceScore: 0.94,
          structuredData: { questionId: question.id, gapId: question.gapId, rawAnswer: cleanAnswer },
        },
        authContext
      );
      if (savedMem.memory) {
        storedMemoryId = savedMem.memory.id;
        storedMemoryIds.push(savedMem.memory.id);
      }
    } else {
      const category =
        question.targetMemoryLayer === 'PROCEDURAL_MEMORY' ? 'PROCEDURAL_RULE' : 'BUSINESS_KNOWLEDGE';
      const kbRes = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
        knowledgeKey: `PROACTIVE:${question.gapId || question.id}`,
        title: `${question.topic} — Tasdiqlangan ma’lumot`,
        content: `Savol: ${question.questionText}\nAdministrator javobi: ${cleanAnswer}`,
        category,
        tags: ['proaktiv_javob', question.topic],
        structuredData: { questionId: question.id, gapId: question.gapId, answerText: cleanAnswer },
        confidenceScore: 0.97,
        importanceScore: 0.92,
        verificationStatus: 'VERIFIED',
        isPermanent: true,
        visibilityScope: 'ADMIN_ONLY',
        sourceType: 'PROACTIVE_QUESTION',
        sourceExcerpt: cleanAnswer,
        reason: 'Proaktiv savolga administrator javobi asosida o‘rganildi',
        actorContext: authContext,
      });
      storedKnowledgeId = kbRes.item.id;
      storedKnowledgeIds.push(kbRes.item.id);

      // Keep product cost synced if missing-cost gap answered with a number
      if (question.gapId) {
        const gap = db.getAiKnowledgeGaps().find((g) => g.id === question.gapId);
        if (gap?.gapType === 'MISSING_BUSINESS_INFO' && gap.relatedEntityId) {
          const numMatch = cleanAnswer.replace(/\s+/g, '').match(/(\d{3,})/);
          if (numMatch) {
            const cost = Number(numMatch[1]);
            if (isFinite(cost) && cost >= 100) {
              db.updateProduct(gap.relatedEntityId, { cost_price: cost, costPrice: cost } as any);
            }
          }
        }
      }
    }

    db.upsertAiGeneratedQuestion({
      ...question,
      status: 'ANSWERED',
      answeredAt: now,
    });

    if (question.gapId) {
      const gap = db.getAiKnowledgeGaps().find((g) => g.id === question.gapId);
      if (gap) {
        db.upsertAiKnowledgeGap({
          ...gap,
          status: 'RESOLVED',
          resolvedKnowledgeId: storedKnowledgeId || storedMemoryId,
          resolvedAt: now,
          updatedAt: now,
        });
      }
    }

    // Check if an adaptive follow-up makes sense
    let nextAdaptiveQuestion: AiGeneratedQuestionRecord | undefined;
    if (/markaziy\s*ombor|central\s*warehouse/i.test(cleanAnswer)) {
      nextAdaptiveQuestion = this.generateAdaptiveFollowUp({
        triggerTopic: 'warehouse_logistics',
        contextText: cleanAnswer,
        parentQuestionId: question.id,
        authContext,
      });
    }

    const respRecord: AiQuestionResponseRecord = {
      id: `aipqr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      questionId: question.id,
      gapId: question.gapId,
      userId: String(authContext.userId || 'admin'),
      userName: authContext.userName || 'Administrator',
      answerText: cleanAnswer,
      extractedFactsCount: Math.max(1, storedKnowledgeIds.length + storedMemoryIds.length),
      storedMemoryIds,
      storedKnowledgeIds,
      nextAdaptiveQuestionId: nextAdaptiveQuestion?.id,
      createdAt: now,
    };
    db.insertAiQuestionResponse(respRecord);

    db.insertAiLearningEvent({
      eventType: 'PROACTIVE_QUESTION_ANSWERED',
      knowledgeItemId: storedKnowledgeId,
      title: `Proaktiv savol yopildi: ${question.topic}`,
      summary: cleanAnswer.slice(0, 140),
      actorId: String(authContext.userId || 'admin'),
      actorName: authContext.userName || 'Administrator',
      actorRole: authContext.userRole || 'admin',
      confidenceScore: 0.97,
    });

    return {
      success: true,
      question: { ...question, status: 'ANSWERED', answeredAt: now },
      response: respRecord,
      storedKnowledgeId,
      storedMemoryId,
      nextAdaptiveQuestion,
    };
  },

  postponeQuestion(questionId: string, hours = 24): { success: boolean; question?: AiGeneratedQuestionRecord } {
    const q = db.getAiGeneratedQuestionById(questionId);
    if (!q) return { success: false };
    const until = new Date(Date.now() + Math.max(1, hours) * 3600_000).toISOString();
    const updated = db.upsertAiGeneratedQuestion({ ...q, status: 'POSTPONED', postponeUntil: until });
    return { success: true, question: updated };
  },

  skipQuestion(questionId: string): { success: boolean; question?: AiGeneratedQuestionRecord } {
    const q = db.getAiGeneratedQuestionById(questionId);
    if (!q) return { success: false };
    const updated = db.upsertAiGeneratedQuestion({ ...q, status: 'SKIPPED' });
    return { success: true, question: updated };
  },

  dismissGap(gapId: string): { success: boolean; gap?: AiKnowledgeGapRecord } {
    const gap = db.getAiKnowledgeGaps().find((g) => g.id === gapId);
    if (!gap) return { success: false };
    const updated = db.upsertAiKnowledgeGap({
      ...gap,
      status: 'DISMISSED',
      updatedAt: new Date().toISOString(),
    });
    return { success: true, gap: updated };
  },
};
