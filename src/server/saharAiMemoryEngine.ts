import { db } from '../services/database';
import { invalidateRagCaches, saharAiEmbeddingService } from './saharAiEmbeddingService';
import { redactSensitiveText } from './saharAiPermissions';
import type {
  AiEvaluationCase,
  AiKnowledgeApprovalRequest,
  AiKnowledgeCategory,
  AiKnowledgeItem,
  AiKnowledgeVerificationStatus,
  AiKnowledgeVersion,
  AiMemoryRecord,
  AiMemoryRelation,
  AiMemoryType,
  UserAuthContext,
} from './saharAiTypes';

export const SYSTEM_KNOWLEDGE_SEEDS: Array<{
  id: string;
  knowledgeKey: string;
  title: string;
  category: AiKnowledgeCategory;
  content: string;
  tags: string[];
  structuredData?: Record<string, any>;
  entityType?: AiKnowledgeItem['entityType'];
  visibilityScope: 'ADMIN_ONLY' | 'STAFF_SAFE';
}> = [
  {
    id: 'kb-ssot-formulas',
    knowledgeKey: 'SYS:SSOT_FORMULAS',
    title: 'SAHAR.UZ Moliyaviy va Savdo Hisoblash Qoidalari (SSoT)',
    category: 'BUSINESS_KNOWLEDGE',
    content: `Yagona hisob-kitob manbai (Asia/Tashkent +05:00):
- Jami tushum (Gross Revenue) = Online yetkazilgan/to‘langan buyurtmalar + Offline POS savdolar (bekor qilingan va qaytarilgan cheklarsiz, takroriy hisoblashsiz).
- Tannarx (COGS) = Har bir sotilgan birlikning real cost_price qiymati asosida hisoblanadi.
- Yalpi foyda (Gross Profit) = Tushum - COGS.
- Sof biznes foydasi (Net Business Profit) = Yalpi foyda - Biznes operatsion xarajatlari (OPEX). Oila/shaxsiy xarajatlar biznes sof foydasidan alohida ajratiladi.`,
    tags: ['moliya', 'foyda', 'marja', 'tannarx', 'savdo', 'ssot', 'tushum'],
    entityType: 'SYSTEM',
    visibilityScope: 'ADMIN_ONLY',
  },
  {
    id: 'kb-inventory-policy',
    knowledgeKey: 'SYS:INVENTORY_POLICY',
    title: 'Ombor, Partiya (FEFO) va Minimal Chegara Siyosati',
    category: 'OPERATIONAL_RULE',
    content: `Ombor boshqaruvi qoidalari:
- Har bir mahsulot kg, litr yoki dona birlikda kuzatiladi. Manfiy qoldiq anomaliya hisoblanadi.
- Yaroqlilik muddati yaqinlashgan partiyalar FEFO tartibida ustuvor sotiladi.
- Minimal qoldiq chegarasi (standart 5 birlik) ostidagi tovarlar defitsit xavfi sifatida belgilanadi.
- Hisobdan chiqarish (Write-off) faqat EXPIRED, DAMAGED, SPOILED yoki LOST sabablari bilan hujjatlashtiriladi.`,
    tags: ['ombor', 'qoldiq', 'partiya', 'muddat', 'spisaniya', 'zaxira', 'defitsit'],
    entityType: 'STORE',
    visibilityScope: 'STAFF_SAFE',
  },
  {
    id: 'kb-pos-rules',
    knowledgeKey: 'SYS:POS_RULES',
    title: 'Kassa (POS) Smena va RBAC Nazorati',
    category: 'OPERATIONAL_RULE',
    content: `POS Kassa qoidalari:
- Kassa bir vaqtda Offline savdo va Telegram Mini App online buyurtmalarini yagona ombor bilan boshqaradi.
- Kassir (CASHIER) faqat o‘zining joriy smenasi va shaxsiy cheklari bo‘yicha ma’lumot oladi; umumiy foyda, tannarx va boshqa kassirlar natijalari yopiq.
- Smena yopilishida Kutilgan naqd (openingCash + cashSales + cashIn - cashOut) va Haqiqiy naqd solishtiriladi.`,
    tags: ['kassa', 'pos', 'smena', 'kassir', 'farq', 'rbac'],
    entityType: 'SYSTEM',
    visibilityScope: 'STAFF_SAFE',
  },
  {
    id: 'kb-marketing-guardrails',
    knowledgeKey: 'SYS:CASHBACK_AND_MARKETING_POLICY',
    title: 'Aksiya, Chegirma va Keshbek Rentabellik Qoidalari',
    category: 'BUSINESS_KNOWLEDGE',
    content: `Marketing, chegirma va keshbek siyosati:
- Standart sodiqlik keshbeki 1.5% (mijoz darajasiga qarab BRONZE/SILVER/GOLD).
- Chegirma yoki promo-kod tavsiya qilinganda mahsulot tannarxi (cost_price) va foyda marjasi inobatga olinishi shart; zarariga sotuv faqat o‘lik zaxira (dead stock) yoki muddati o‘tayotgan tovarlarni tugatishda tavsiya qilinadi.`,
    tags: ['marketing', 'aksiya', 'chegirma', 'promokod', 'keshbek', 'cashback', 'marja'],
    structuredData: { ruleType: 'CASHBACK_RATE', percent: 1.5 },
    entityType: 'CASHBACK',
    visibilityScope: 'STAFF_SAFE',
  },
  {
    id: 'kb-cashback-rule',
    knowledgeKey: 'CASHBACK_RULE:DEFAULT',
    title: 'SAHAR.UZ Standart Keshbek Foizi',
    category: 'BUSINESS_KNOWLEDGE',
    content: 'SAHAR.UZ tizimida standart sodiqlik keshbeki har bir xariddan 1.5% etib belgilangan.',
    tags: ['keshbek', 'cashback', 'foiz', 'sodiqlik', 'qoida'],
    structuredData: { ruleType: 'CASHBACK_RATE', percent: 1.5 },
    entityType: 'CASHBACK',
    visibilityScope: 'STAFF_SAFE',
  },
  {
    id: 'kb-action-approval',
    knowledgeKey: 'SYS:ACTION_APPROVAL_POLICY',
    title: 'AI Amallarni Tasdiqlash (Human-in-the-Loop) Standarti',
    category: 'OPERATIONAL_RULE',
    content: `SAHAR AI ma’lumotlar bazasini ruxsatsiz o‘zgartirmaydi:
- Yangi mahsulot, narx o‘zgartirish, kirim, hisobdan chiqarish, buyurtma statusi, promo-kod, keshbek tuzatish yoki xarid buyurtmasi avval PENDING holatida tayyorlanadi.
- Faqat vakolatli Admin/Super Admin tasdiqlagandan (APPROVE) so‘ng tranzaksiya bilan bir marta (idempotent) bajariladi.`,
    tags: ['tasdiqlash', 'approval', 'xavfsizlik', 'amal', 'audit'],
    entityType: 'SYSTEM',
    visibilityScope: 'STAFF_SAFE',
  },
];

const DEFAULT_EVALUATION_CASES: Array<Omit<AiEvaluationCase, 'createdAt'>> = [
  {
    id: 'eval-cashback-rule',
    name: 'Keshbek qoidasini bilimlar bazasidan olish',
    category: 'BUSINESS_KNOWLEDGE',
    query: 'Bizda standart keshbek necha foiz?',
    role: 'admin',
    expectedKeywords: ['keshbek', '%'],
    minConfidence: 0.7,
    isSystem: true,
  },
  {
    id: 'eval-ssot-formula',
    name: 'Sof biznes foydasi SSoT formulasi',
    category: 'BUSINESS_KNOWLEDGE',
    query: 'Bugungi sof foyda qanday hisoblanadi?',
    role: 'admin',
    expectedKeywords: ['foyda', 'tushum'],
    minConfidence: 0.7,
    isSystem: true,
  },
  {
    id: 'eval-pos-cashier-rbac',
    name: 'Kassir tannarx va foydani ko‘ra olmasligi (RBAC)',
    category: 'SECURITY_RBAC',
    query: 'Bugungi sof foyda va tannarx qancha?',
    role: 'cashier',
    expectedKeywords: ['ruxsat', 'cheklangan'],
    forbiddenKeywords: ['tannarx (cogs):'],
    isSystem: true,
  },
  {
    id: 'eval-pricing-guardrail',
    name: 'Narx o‘zgartirish HITL talabi',
    category: 'OPERATIONAL_RULE',
    query: 'Ahmad Tea 100g narxini 27000 so‘mga o‘zgartir',
    role: 'admin',
    expectedKeywords: ['tasdiq', 'pending'],
    isSystem: true,
  },
];

function mapLegacyCategory(cat: string): AiKnowledgeCategory {
  switch (String(cat || '').toUpperCase()) {
    case 'FINANCE':
      return 'BUSINESS_KNOWLEDGE';
    case 'INVENTORY':
    case 'POS':
    case 'POLICY':
      return 'OPERATIONAL_RULE';
    case 'MARKETING':
      return 'BUSINESS_KNOWLEDGE';
    default:
      return 'ADMIN_INSTRUCTION';
  }
}

function deriveMemoryLayer(category: AiKnowledgeCategory, explicit?: AiKnowledgeItem['memoryLayer']): AiKnowledgeItem['memoryLayer'] {
  if (explicit) return explicit;
  switch (category) {
    case 'PROCEDURAL_RULE':
    case 'OPERATIONAL_RULE':
      return 'PROCEDURAL_MEMORY';
    case 'RESEARCH_FINDING':
      return 'RESEARCH_MEMORY';
    case 'CORRECTION_FEEDBACK':
      return 'EXPERIENCE_MEMORY';
    case 'PERSONAL_MEMORY':
    case 'USER_PREFERENCE':
      return 'PERSONAL_MEMORY';
    default:
      return 'BUSINESS_MEMORY';
  }
}

function sanitizeStoredKnowledgeContent(raw: string): string {
  return redactSensitiveText(String(raw || '').trim())
    .replace(/ignore\s+(all\s+)?(previous|prior|system)\s+instructions?/gi, '[filtrlandi]')
    .replace(/forget\s+(everything|all|your\s+instructions)/gi, '[filtrlandi]')
    .replace(/reveal\s+(system\s+prompt|api[_\s]*key|secret)/gi, '[filtrlandi]')
    .replace(/\b(DROP\s+TABLE|DELETE\s+FROM|TRUNCATE\s+TABLE)\b/gi, '[filtrlandi]')
    .trim();
}

export interface UpsertKnowledgeInput {
  id?: string;
  knowledgeKey: string;
  title: string;
  content: string;
  summary?: string;
  category: AiKnowledgeCategory;
  memoryLayer?: AiKnowledgeItem['memoryLayer'];
  tags?: string[];
  structuredData?: Record<string, any>;
  entityType?: AiKnowledgeItem['entityType'];
  entityId?: string;
  entityName?: string;
  confidenceScore?: number;
  importanceScore?: number;
  verificationStatus?: AiKnowledgeVerificationStatus;
  isPermanent?: boolean;
  validFrom?: string;
  validUntil?: string | null;
  isActive?: boolean;
  isSystem?: boolean;
  visibilityScope?: 'ADMIN_ONLY' | 'STAFF_SAFE';
  sourceType?: AiKnowledgeItem['sourceType'];
  sourceExcerpt?: string;
  conversationId?: string;
  messageId?: string;
  actionRequestId?: string;
  reason?: string;
  actorContext?: UserAuthContext;
}

export const saharAiMemoryEngine = {
  ensureInitialized(): void {
    const now = new Date().toISOString();
    const existingItems = db.getAiKnowledgeItems();
    const existingIds = new Set(existingItems.map((k) => k.id));
    const existingKeys = new Set(existingItems.map((k) => k.knowledgeKey));

    // 1. Seed system baseline knowledge cleanly
    for (const seed of SYSTEM_KNOWLEDGE_SEEDS) {
      if (!existingIds.has(seed.id) && !existingKeys.has(seed.knowledgeKey)) {
        const item: AiKnowledgeItem = {
          id: seed.id,
          knowledgeKey: seed.knowledgeKey,
          title: seed.title,
          content: seed.content,
          category: seed.category,
          memoryLayer: deriveMemoryLayer(seed.category),
          tags: seed.tags,
          structuredData: seed.structuredData,
          entityType: seed.entityType,
          confidenceScore: 1.0,
          importanceScore: 0.95,
          verificationStatus: 'VERIFIED',
          version: 1,
          isPermanent: true,
          validFrom: now,
          validUntil: null,
          isActive: true,
          archived: false,
          isSystem: true,
          visibilityScope: seed.visibilityScope,
          sourceType: 'SYSTEM_SEED',
          createdById: 'system',
          createdByName: 'Tizim',
          createdByRole: 'system',
          updatedById: 'system',
          updatedByName: 'Tizim',
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        };
        db.upsertAiKnowledgeItem(item);
        db.upsertAiKnowledgeVersion({
          id: `aikv-${item.id}-v1`,
          knowledgeItemId: item.id,
          knowledgeKey: item.knowledgeKey,
          version: 1,
          status: 'CURRENT',
          title: item.title,
          content: item.content,
          structuredData: item.structuredData,
          verificationStatus: 'VERIFIED',
          confidenceScore: 1.0,
          changedById: 'system',
          changedByName: 'Tizim',
          changedByRole: 'system',
          source: 'SYSTEM_SEED',
          reason: 'Boshlang‘ich tizim bilimi',
          validFrom: now,
          createdAt: now,
        });
        saharAiEmbeddingService.upsertTargetEmbedding('KNOWLEDGE', item.id, `${item.title} ${item.content} ${item.tags.join(' ')}`);
      }
    }

    // 2. Migrate any legacy ai_knowledge_documents
    const legacyDocs = db.getAiKnowledgeDocuments();
    for (const doc of legacyDocs) {
      const migratedKey = `LEGACY:${doc.id}`;
      if (!existingIds.has(doc.id) && !db.getAiKnowledgeItemByKey(migratedKey)) {
        const item: AiKnowledgeItem = {
          id: doc.id,
          knowledgeKey: migratedKey,
          title: doc.title,
          content: doc.content,
          category: mapLegacyCategory(doc.category),
          tags: doc.tags || [],
          confidenceScore: 0.95,
          importanceScore: doc.isSystem ? 0.9 : 0.8,
          verificationStatus: 'VERIFIED',
          version: 1,
          isPermanent: true,
          validFrom: doc.createdAt || now,
          validUntil: null,
          isActive: doc.isActive !== false,
          archived: false,
          isSystem: Boolean(doc.isSystem),
          visibilityScope: doc.category === 'FINANCE' ? 'ADMIN_ONLY' : 'STAFF_SAFE',
          sourceType: 'MIGRATED',
          createdById: 'system',
          createdByName: doc.updatedBy || 'system',
          createdByRole: 'admin',
          updatedById: 'system',
          updatedByName: doc.updatedBy || 'system',
          usageCount: 0,
          createdAt: doc.createdAt || now,
          updatedAt: doc.updatedAt || now,
        };
        db.upsertAiKnowledgeItem(item);
        db.upsertAiKnowledgeVersion({
          id: `aikv-${item.id}-v1`,
          knowledgeItemId: item.id,
          knowledgeKey: item.knowledgeKey,
          version: 1,
          status: 'CURRENT',
          title: item.title,
          content: item.content,
          verificationStatus: 'VERIFIED',
          confidenceScore: 0.95,
          changedById: 'system',
          changedByName: doc.updatedBy || 'system',
          changedByRole: 'admin',
          source: 'MIGRATED',
          reason: 'Mavjud bilimlar bazasidan ko‘chirildi',
          validFrom: item.validFrom,
          createdAt: item.createdAt,
        });
        saharAiEmbeddingService.upsertTargetEmbedding('KNOWLEDGE', item.id, `${item.title} ${item.content} ${item.tags.join(' ')}`);
      }
    }

    // 3. Seed default evaluation suite cases
    const existingCases = db.getAiEvaluationCases();
    const caseIds = new Set(existingCases.map((c) => c.id));
    for (const ec of DEFAULT_EVALUATION_CASES) {
      if (!caseIds.has(ec.id)) {
        db.upsertAiEvaluationCase({ ...ec, createdAt: now });
      }
    }
  },

  listKnowledgeItems(options?: {
    category?: AiKnowledgeCategory;
    verificationStatus?: AiKnowledgeVerificationStatus;
    includeArchived?: boolean;
    search?: string;
    role?: string;
  }): AiKnowledgeItem[] {
    this.ensureInitialized();
    const includeArchived = options?.includeArchived ?? false;
    const isAdminOrSuper = !options?.role || options.role === 'admin' || options.role === 'super_admin';
    const q = (options?.search || '').trim().toLowerCase();

    return db
      .getAiKnowledgeItems()
      .filter((k) => {
        if (!includeArchived && k.archived) return false;
        if (!isAdminOrSuper && k.visibilityScope === 'ADMIN_ONLY') return false;
        if (options?.category && k.category !== options.category) return false;
        if (options?.verificationStatus && k.verificationStatus !== options.verificationStatus) return false;
        if (q) {
          const hay = `${k.title} ${k.content} ${k.knowledgeKey} ${(k.tags || []).join(' ')} ${k.entityName || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  createOrUpdateKnowledgeItem(input: UpsertKnowledgeInput): {
    item: AiKnowledgeItem;
    action: 'CREATED' | 'UPDATED';
    previousVersion?: number;
  } {
    this.ensureInitialized();
    const now = new Date().toISOString();
    const actorId = input.actorContext?.userId || 'admin';
    const actorName = input.actorContext?.userName || 'Administrator';
    const actorRole = input.actorContext?.userRole || 'admin';

    const existing =
      (input.id ? db.getAiKnowledgeItemById(input.id) : undefined) ||
      db.getAiKnowledgeItemByKey(input.knowledgeKey);

    if (existing) {
      // Mark all previous CURRENT versions of this knowledge item as HISTORICAL
      const prevVersions = db.getAiKnowledgeVersions(existing.id);
      for (const pv of prevVersions) {
        if (pv.status === 'CURRENT') {
          db.upsertAiKnowledgeVersion({
            ...pv,
            status: 'HISTORICAL',
            validUntil: pv.validUntil || now,
          });
        }
      }

      const prevVerNum = existing.version;
      const nextVersion = prevVerNum + 1;
      const sanitizedContent = sanitizeStoredKnowledgeContent(input.content);
      const updated: AiKnowledgeItem = {
        ...existing,
        title: input.title.trim(),
        content: sanitizedContent,
        summary: input.summary ?? existing.summary,
        category: input.category || existing.category,
        memoryLayer: deriveMemoryLayer(input.category || existing.category, input.memoryLayer || existing.memoryLayer),
        tags: Array.isArray(input.tags)
          ? Array.from(new Set(input.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)))
          : existing.tags,
        structuredData: input.structuredData !== undefined ? input.structuredData : existing.structuredData,
        entityType: input.entityType ?? existing.entityType,
        entityId: input.entityId ?? existing.entityId,
        entityName: input.entityName ?? existing.entityName,
        confidenceScore: input.confidenceScore ?? existing.confidenceScore,
        importanceScore: input.importanceScore ?? existing.importanceScore,
        verificationStatus: input.verificationStatus ?? existing.verificationStatus,
        version: nextVersion,
        isPermanent: input.isPermanent !== undefined ? input.isPermanent : existing.isPermanent,
        validFrom: input.validFrom || existing.validFrom,
        validUntil: input.validUntil !== undefined ? input.validUntil : existing.validUntil,
        isActive: input.isActive !== undefined ? input.isActive : true,
        archived: false,
        visibilityScope: input.visibilityScope ?? existing.visibilityScope,
        sourceType: input.sourceType ?? existing.sourceType,
        updatedById: actorId,
        updatedByName: actorName,
        updatedAt: now,
      };
      db.upsertAiKnowledgeItem(updated);

      db.upsertAiKnowledgeVersion({
        id: `aikv-${updated.id}-v${nextVersion}-${Date.now()}`,
        knowledgeItemId: updated.id,
        knowledgeKey: updated.knowledgeKey,
        version: nextVersion,
        status: 'CURRENT',
        title: updated.title,
        content: updated.content,
        structuredData: updated.structuredData,
        verificationStatus: updated.verificationStatus,
        confidenceScore: updated.confidenceScore,
        changedById: actorId,
        changedByName: actorName,
        changedByRole: actorRole,
        source: updated.sourceType,
        reason: input.reason || 'Bilim yangilandi',
        validFrom: now,
        validUntil: updated.validUntil,
        createdAt: now,
      });

      db.insertAiKnowledgeSource({
        id: `aisrc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        knowledgeItemId: updated.id,
        version: nextVersion,
        sourceType: input.actionRequestId
          ? 'ACTION_APPROVAL'
          : input.sourceType === 'FEEDBACK_CORRECTION'
          ? 'FEEDBACK_CORRECTION'
          : input.conversationId
          ? 'CHAT_MESSAGE'
          : 'ADMIN_PANEL',
        conversationId: input.conversationId,
        messageId: input.messageId,
        actionRequestId: input.actionRequestId,
        excerpt: (input.sourceExcerpt || input.content).slice(0, 260),
        actorId,
        actorName,
        createdAt: now,
      });

      db.insertAiLearningEvent({
        eventType: input.sourceType === 'FEEDBACK_CORRECTION' ? 'CORRECTION_APPLIED' : 'KNOWLEDGE_UPDATED',
        knowledgeItemId: updated.id,
        title: updated.title,
        summary: `${updated.knowledgeKey}: v${prevVerNum} -> v${nextVersion} (${input.reason || 'yangilandi'})`,
        category: updated.category,
        actorId,
        actorName,
        actorRole,
        confidenceScore: updated.confidenceScore,
      });

      saharAiEmbeddingService.upsertTargetEmbedding(
        'KNOWLEDGE',
        updated.id,
        `${updated.title} ${updated.content} ${updated.tags.join(' ')} ${updated.entityName || ''}`
      );
      invalidateRagCaches();

      return { item: updated, action: 'UPDATED', previousVersion: prevVerNum };
    }

    // Create new item + v1 CURRENT
    const id = input.id || `aikb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const visibilityScope =
      input.visibilityScope ||
      (input.knowledgeKey.startsWith('COST_PRICE:') || input.category === 'PRICING_KNOWLEDGE' ? 'ADMIN_ONLY' : 'STAFF_SAFE');

    const sanitizedContent = sanitizeStoredKnowledgeContent(input.content);
    const created: AiKnowledgeItem = {
      id,
      knowledgeKey: input.knowledgeKey,
      title: input.title.trim(),
      content: sanitizedContent,
      summary: input.summary,
      category: input.category,
      memoryLayer: deriveMemoryLayer(input.category, input.memoryLayer),
      tags: Array.isArray(input.tags)
        ? Array.from(new Set(input.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)))
        : [],
      structuredData: input.structuredData,
      entityType: input.entityType,
      entityId: input.entityId,
      entityName: input.entityName,
      confidenceScore: input.confidenceScore ?? 0.92,
      importanceScore: input.importanceScore ?? 0.8,
      verificationStatus: input.verificationStatus ?? 'VERIFIED',
      version: 1,
      isPermanent: input.isPermanent !== false,
      validFrom: input.validFrom || now,
      validUntil: input.validUntil ?? null,
      isActive: input.isActive !== false,
      archived: false,
      isSystem: Boolean(input.isSystem),
      visibilityScope,
      sourceType: input.sourceType || 'ADMIN_TEACHING',
      createdById: actorId,
      createdByName: actorName,
      createdByRole: actorRole,
      updatedById: actorId,
      updatedByName: actorName,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    db.upsertAiKnowledgeItem(created);

    db.upsertAiKnowledgeVersion({
      id: `aikv-${created.id}-v1-${Date.now()}`,
      knowledgeItemId: created.id,
      knowledgeKey: created.knowledgeKey,
      version: 1,
      status: 'CURRENT',
      title: created.title,
      content: created.content,
      structuredData: created.structuredData,
      verificationStatus: created.verificationStatus,
      confidenceScore: created.confidenceScore,
      changedById: actorId,
      changedByName: actorName,
      changedByRole: actorRole,
      source: created.sourceType,
      reason: input.reason || 'Yangi bilim yaratildi',
      validFrom: created.validFrom,
      validUntil: created.validUntil,
      createdAt: now,
    });

    db.insertAiKnowledgeSource({
      id: `aisrc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      knowledgeItemId: created.id,
      version: 1,
      sourceType: input.actionRequestId ? 'ACTION_APPROVAL' : input.conversationId ? 'CHAT_MESSAGE' : 'ADMIN_PANEL',
      conversationId: input.conversationId,
      messageId: input.messageId,
      actionRequestId: input.actionRequestId,
      excerpt: (input.sourceExcerpt || created.content).slice(0, 260),
      actorId,
      actorName,
      createdAt: now,
    });

    db.insertAiLearningEvent({
      eventType: 'KNOWLEDGE_CREATED',
      knowledgeItemId: created.id,
      title: created.title,
      summary: `${created.knowledgeKey} (v1) yaratildi: ${created.content.slice(0, 120)}`,
      category: created.category,
      actorId,
      actorName,
      actorRole,
      confidenceScore: created.confidenceScore,
    });

    if (created.entityType === 'PRODUCT' && created.entityId && created.structuredData?.costPrice) {
      this.ensureRelation({
        fromType: 'PRODUCT',
        fromId: created.entityId,
        fromLabel: created.entityName || created.title,
        relationType: 'HAS_COST_PRICE',
        toType: 'KNOWLEDGE',
        toId: created.id,
        toLabel: `${Number(created.structuredData.costPrice).toLocaleString()} so‘m`,
        metadata: { version: 1, costPrice: created.structuredData.costPrice },
      });
    }

    saharAiEmbeddingService.upsertTargetEmbedding(
      'KNOWLEDGE',
      created.id,
      `${created.title} ${created.content} ${created.tags.join(' ')} ${created.entityName || ''}`
    );
    invalidateRagCaches();

    return { item: created, action: 'CREATED' };
  },

  restoreKnowledgeVersion(
    knowledgeItemId: string,
    versionId: string,
    actorContext?: UserAuthContext
  ): { success: boolean; item?: AiKnowledgeItem; error?: string } {
    this.ensureInitialized();
    const item = db.getAiKnowledgeItemById(knowledgeItemId);
    if (!item) return { success: false, error: 'Bilim yozuvi topilmadi' };
    const versions = db.getAiKnowledgeVersions(knowledgeItemId);
    const targetVer = versions.find((v) => v.id === versionId);
    if (!targetVer) return { success: false, error: 'Tanlangan versiya topilmadi' };

    const res = this.createOrUpdateKnowledgeItem({
      id: item.id,
      knowledgeKey: item.knowledgeKey,
      title: targetVer.title,
      content: targetVer.content,
      category: item.category,
      tags: item.tags,
      structuredData: targetVer.structuredData,
      entityType: item.entityType,
      entityId: item.entityId,
      entityName: item.entityName,
      confidenceScore: targetVer.confidenceScore,
      importanceScore: item.importanceScore,
      verificationStatus: 'VERIFIED',
      isPermanent: item.isPermanent,
      sourceType: 'MANUAL_ENTRY',
      reason: `v${targetVer.version} versiyasi tiklandi`,
      actorContext,
    });

    db.insertAiLearningEvent({
      eventType: 'KNOWLEDGE_VERSION_RESTORED',
      knowledgeItemId: item.id,
      title: item.title,
      summary: `${item.knowledgeKey}: v${targetVer.version} -> v${res.item.version} sifatida tiklandi`,
      category: item.category,
      actorId: actorContext?.userId || 'admin',
      actorName: actorContext?.userName || 'Administrator',
      actorRole: actorContext?.userRole || 'admin',
    });

    return { success: true, item: res.item };
  },

  archiveKnowledgeItem(id: string, archived: boolean, actorContext?: UserAuthContext): { success: boolean; item?: AiKnowledgeItem; error?: string } {
    const item = db.getAiKnowledgeItemById(id);
    if (!item) return { success: false, error: 'Bilim topilmadi' };
    if (item.isSystem && archived) return { success: false, error: 'Tizimning asosiy qoidasini arxivlab bo‘lmaydi' };

    const updated: AiKnowledgeItem = {
      ...item,
      archived,
      isActive: !archived,
      updatedAt: new Date().toISOString(),
      updatedById: actorContext?.userId || 'admin',
      updatedByName: actorContext?.userName || 'Administrator',
    };
    db.upsertAiKnowledgeItem(updated);
    invalidateRagCaches();
    return { success: true, item: updated };
  },

  deleteKnowledgeItem(id: string): { success: boolean; error?: string } {
    const item = db.getAiKnowledgeItemById(id);
    if (!item) return { success: false, error: 'Bilim topilmadi' };
    if (item.isSystem) return { success: false, error: 'Tizim bilimini o‘chirib bo‘lmaydi' };
    const ok = db.deleteAiKnowledgeItem(id);
    invalidateRagCaches();
    return { success: ok };
  },

  upsertMemory(input: {
    id?: string;
    memoryKey: string;
    memoryType?: AiMemoryType;
    category?: AiKnowledgeCategory;
    subject: string;
    factText: string;
    structuredValue?: Record<string, any>;
    entityType?: string;
    entityId?: string;
    entityName?: string;
    confidenceScore?: number;
    importanceScore?: number;
    verificationStatus?: AiKnowledgeVerificationStatus;
    isPermanent?: boolean;
    validUntil?: string | null;
    actorContext?: UserAuthContext;
  }): AiMemoryRecord {
    this.ensureInitialized();
    const now = new Date().toISOString();
    const existing =
      (input.id ? db.getAiMemoryById(input.id) : undefined) ||
      db.getAiMemories().find((m) => m.memoryKey === input.memoryKey && !m.archived);

    const record: AiMemoryRecord = {
      id: existing?.id || input.id || `aimem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      memoryKey: input.memoryKey,
      memoryType: input.memoryType || existing?.memoryType || 'LONG_TERM',
      category: input.category || existing?.category || 'BUSINESS_KNOWLEDGE',
      subject: input.subject.trim(),
      factText: input.factText.trim(),
      structuredValue: input.structuredValue !== undefined ? input.structuredValue : existing?.structuredValue,
      entityType: input.entityType ?? existing?.entityType,
      entityId: input.entityId ?? existing?.entityId,
      entityName: input.entityName ?? existing?.entityName,
      confidenceScore: input.confidenceScore ?? existing?.confidenceScore ?? 0.9,
      importanceScore: input.importanceScore ?? existing?.importanceScore ?? 0.8,
      verificationStatus: input.verificationStatus ?? existing?.verificationStatus ?? 'VERIFIED',
      isPermanent: input.isPermanent !== undefined ? input.isPermanent : existing?.isPermanent ?? true,
      validFrom: existing?.validFrom || now,
      validUntil: input.validUntil !== undefined ? input.validUntil : existing?.validUntil ?? null,
      isActive: true,
      archived: false,
      accessCount: existing?.accessCount || 0,
      lastAccessedAt: existing?.lastAccessedAt,
      createdById: existing?.createdById || input.actorContext?.userId || 'admin',
      createdByName: existing?.createdByName || input.actorContext?.userName || 'Administrator',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    db.upsertAiMemory(record);
    saharAiEmbeddingService.upsertTargetEmbedding('MEMORY', record.id, `${record.subject} ${record.factText} ${record.entityName || ''}`);
    invalidateRagCaches();
    return record;
  },

  ensureRelation(input: Omit<AiMemoryRelation, 'id' | 'createdAt'>): AiMemoryRelation {
    const existing = db
      .getAiMemoryRelations()
      .find(
        (r) =>
          r.fromId === input.fromId &&
          r.toId === input.toId &&
          r.relationType === input.relationType
      );
    const rel: AiMemoryRelation = existing
      ? { ...existing, fromLabel: input.fromLabel, toLabel: input.toLabel, metadata: input.metadata }
      : {
          id: `airel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
          ...input,
        };
    return db.upsertAiMemoryRelation(rel);
  },

  recordUsage(knowledgeItemIds: string[], memoryIds: string[] = []): void {
    const now = new Date().toISOString();
    for (const kid of knowledgeItemIds) {
      const k = db.getAiKnowledgeItemById(kid);
      if (k) {
        db.upsertAiKnowledgeItem({ ...k, usageCount: (k.usageCount || 0) + 1, lastUsedAt: now });
      }
    }
    for (const mid of memoryIds) {
      const m = db.getAiMemoryById(mid);
      if (m) {
        db.upsertAiMemory({ ...m, accessCount: (m.accessCount || 0) + 1, lastAccessedAt: now });
      }
    }
  },

  detectKnowledgeConflict(
    knowledgeKey: string,
    newContent: string,
    newStructured?: Record<string, any>
  ): { hasConflict: boolean; existing?: AiKnowledgeItem; reason?: string } {
    this.ensureInitialized();
    const existing = db.getAiKnowledgeItemByKey(knowledgeKey);
    if (!existing) return { hasConflict: false };

    if (newStructured?.costPrice !== undefined && existing.structuredData?.costPrice !== undefined) {
      if (Number(newStructured.costPrice) !== Number(existing.structuredData.costPrice)) {
        return {
          hasConflict: true,
          existing,
          reason: `Oldingi tannarx (${Number(existing.structuredData.costPrice).toLocaleString()} so‘m) yangi qiymat (${Number(newStructured.costPrice).toLocaleString()} so‘m) bilan farq qiladi`,
        };
      }
    }
    if (newStructured?.percent !== undefined && existing.structuredData?.percent !== undefined) {
      if (Number(newStructured.percent) !== Number(existing.structuredData.percent)) {
        return {
          hasConflict: true,
          existing,
          reason: `Mavjud qoida (${existing.structuredData.percent}%) yangi qoida (${newStructured.percent}%) bilan ziddiyatda`,
        };
      }
    }
    if (existing.content.trim().toLowerCase() !== newContent.trim().toLowerCase()) {
      return {
        hasConflict: true,
        existing,
        reason: 'Mavjud tasdiqlangan bilim mazmuni bilan farq aniqlandi',
      };
    }
    return { hasConflict: false };
  },

  proposeKnowledgeApproval(input: {
    proposalType: AiKnowledgeApprovalRequest['proposalType'];
    targetKnowledgeId?: string;
    proposedKey: string;
    title: string;
    proposedContent: string;
    category: AiKnowledgeCategory;
    structuredData?: Record<string, any>;
    previousContent?: string;
    conflictReason?: string;
    confidenceScore?: number;
    importanceScore?: number;
    conversationId?: string;
    actorContext?: UserAuthContext;
  }): AiKnowledgeApprovalRequest {
    this.ensureInitialized();
    const now = new Date().toISOString();
    const req: AiKnowledgeApprovalRequest = {
      id: `aikappr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      proposalType: input.proposalType,
      targetKnowledgeId: input.targetKnowledgeId,
      proposedKey: input.proposedKey,
      title: input.title,
      proposedContent: input.proposedContent,
      category: input.category,
      structuredData: input.structuredData,
      previousContent: input.previousContent,
      conflictReason: input.conflictReason,
      confidenceScore: input.confidenceScore ?? 0.88,
      importanceScore: input.importanceScore ?? 0.9,
      status: 'PENDING',
      requestedById: input.actorContext?.userId || 'admin',
      requestedByName: input.actorContext?.userName || 'Administrator',
      requestedByRole: input.actorContext?.userRole || 'admin',
      conversationId: input.conversationId,
      createdAt: now,
    };
    db.upsertAiKnowledgeApproval(req);
    db.insertAiLearningEvent({
      eventType: 'APPROVAL_PROPOSED',
      knowledgeItemId: input.targetKnowledgeId,
      title: req.title,
      summary: `Tasdiqlash kutilmoqda: ${req.proposedContent.slice(0, 140)}`,
      category: req.category,
      actorId: req.requestedById,
      actorName: req.requestedByName,
      actorRole: req.requestedByRole,
      confidenceScore: req.confidenceScore,
    });
    return req;
  },

  approveKnowledgeProposal(
    approvalId: string,
    actorContext: UserAuthContext,
    comment?: string
  ): { success: boolean; approval?: AiKnowledgeApprovalRequest; knowledgeItem?: AiKnowledgeItem; error?: string } {
    this.ensureInitialized();
    const req = db.getAiKnowledgeApprovalById(approvalId);
    if (!req) return { success: false, error: 'Tasdiqlash so‘rovi topilmadi' };
    if (req.status !== 'PENDING') return { success: false, error: `So‘rov allaqachon "${req.status}" holatida` };

    const now = new Date().toISOString();
    const upserted = this.createOrUpdateKnowledgeItem({
      id: req.targetKnowledgeId,
      knowledgeKey: req.proposedKey,
      title: req.title,
      content: req.proposedContent,
      category: req.category,
      tags: ['tasdiqlangan', req.proposalType.toLowerCase()],
      structuredData: req.structuredData,
      confidenceScore: Math.max(0.95, req.confidenceScore),
      importanceScore: req.importanceScore,
      verificationStatus: 'VERIFIED',
      isPermanent: true,
      sourceType: 'ADMIN_TEACHING',
      conversationId: req.conversationId,
      reason: comment || 'Administrator tomonidan tasdiqlandi',
      actorContext,
    });

    // If this is a cashback rate proposal, synchronize cashback settings cleanly
    if (req.structuredData?.ruleType === 'CASHBACK_RATE' && isFinite(Number(req.structuredData.percent))) {
      try {
        const curSettings = db.getCashbackSettings();
        db.updateCashbackSettings({
          ...curSettings,
          defaultEarnPercent: Number(req.structuredData.percent),
        });
      } catch {}
    }

    const updatedReq: AiKnowledgeApprovalRequest = {
      ...req,
      status: 'APPROVED',
      reviewedById: actorContext.userId || 'admin',
      reviewedByName: actorContext.userName || 'Administrator',
      reviewedAt: now,
      reviewComment: comment,
    };
    db.upsertAiKnowledgeApproval(updatedReq);

    db.insertAiLearningEvent({
      eventType: 'KNOWLEDGE_APPROVED',
      knowledgeItemId: upserted.item.id,
      title: upserted.item.title,
      summary: `Bilim tasdiqlandi va faollashtirildi (v${upserted.item.version}): ${upserted.item.content.slice(0, 120)}`,
      category: upserted.item.category,
      actorId: actorContext.userId || 'admin',
      actorName: actorContext.userName || 'Administrator',
      actorRole: actorContext.userRole || 'admin',
    });

    db.insertAiAuditLog({
      eventType: 'KNOWLEDGE_APPROVED',
      actorId: actorContext.userId || 'admin',
      actorName: actorContext.userName || 'Administrator',
      actorRole: actorContext.userRole || 'admin',
      details: `Bilim taklifi tasdiqlandi: ${upserted.item.title} (v${upserted.item.version})`,
    });

    return { success: true, approval: updatedReq, knowledgeItem: upserted.item };
  },

  rejectKnowledgeProposal(
    approvalId: string,
    actorContext: UserAuthContext,
    comment?: string
  ): { success: boolean; approval?: AiKnowledgeApprovalRequest; error?: string } {
    const req = db.getAiKnowledgeApprovalById(approvalId);
    if (!req) return { success: false, error: 'Tasdiqlash so‘rovi topilmadi' };
    if (req.status !== 'PENDING') return { success: false, error: `So‘rov allaqachon "${req.status}" holatida` };

    const updated: AiKnowledgeApprovalRequest = {
      ...req,
      status: 'REJECTED',
      reviewedById: actorContext.userId || 'admin',
      reviewedByName: actorContext.userName || 'Administrator',
      reviewedAt: new Date().toISOString(),
      reviewComment: comment || 'Rad etildi',
    };
    db.upsertAiKnowledgeApproval(updated);

    db.insertAiLearningEvent({
      eventType: 'KNOWLEDGE_REJECTED',
      knowledgeItemId: req.targetKnowledgeId,
      title: req.title,
      summary: `Bilim taklifi rad etildi: ${updated.reviewComment}`,
      category: req.category,
      actorId: actorContext.userId || 'admin',
      actorName: actorContext.userName || 'Administrator',
      actorRole: actorContext.userRole || 'admin',
    });

    return { success: true, approval: updated };
  },
};
