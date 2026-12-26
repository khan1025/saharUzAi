import { db } from '../services/database';
import { saharAiConversationService } from '../services/saharAiConversationService';
import {
  cosineSimilarity,
  getCachedRagResult,
  saharAiEmbeddingService,
  setCachedRagResult,
} from './saharAiEmbeddingService';
import { saharAiMemoryEngine } from './saharAiMemoryEngine';
import { saharAiPersonalIntelligenceService } from './saharAiPersonalIntelligenceService';
import { detectPromptInjection, isCashierOnlyContext, redactSensitiveText } from './saharAiPermissions';
import { normalizeRole } from './adminSecurity';
import type { AiKnowledgeItem, AiMemoryRecord, AiResearchRecord, UserAuthContext } from './saharAiTypes';

export interface RagKnowledgeHit {
  item: AiKnowledgeItem;
  score: number;
  semanticScore: number;
  keywordScore: number;
  matchReason: string;
}

export interface RagMemoryHit {
  memory: AiMemoryRecord;
  score: number;
}

export interface RagLiveDbFact {
  type: 'PRODUCT' | 'CASHBACK_SETTINGS';
  id: string;
  label: string;
  summary: string;
  data: Record<string, any>;
}

export interface RagRetrievalResult {
  query: string;
  liveDbFacts: RagLiveDbFact[];
  knowledgeHits: RagKnowledgeHit[];
  memoryHits: RagMemoryHit[];
  conversationHits: Array<{
    conversationId: string;
    title: string;
    role: string;
    content: string;
    timestamp: string;
    score: number;
  }>;
  researchHits: AiResearchRecord[];
  sources: Array<{
    id: string;
    title: string;
    category: string;
    version: number;
    score: number;
    verificationStatus: string;
  }>;
  promptContextBlock: string;
  confidence: number;
}

export function normalizeProductSearchText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[ʻ‘’`']/g, '')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:litr|l\b|л\b)/gi, (_, n) => `${n.replace(',', '.')}l`)
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:kilogramm|kg\b|кг\b)/gi, (_, n) => `${n.replace(',', '.')}kg`)
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:gramm|g\b|гр\b)/gi, (_, n) => `${n.replace(',', '.')}g`)
    .replace(/[-_/.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findMatchingProductsNormalized(query: string) {
  const normQ = normalizeProductSearchText(query);
  if (!normQ) return [];

  const qTokens = normQ
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !['narx', 'narxi', 'narxini', 'sotib', 'olish', 'kelish', 'xarid', 'tannarx', 'qancha', 'necha', 'som', 'mahsulot', 'mahsulotini', 'ozgartir', 'yangila', 'biz', 'olamiz', 'sotamiz'].includes(t)
    );

  const products = db.getProducts();
  const scored = products
    .map((p) => {
      const nameRaw = `${p.name_uz || ''} ${p.nameUz || ''} ${p.name_ru || ''} ${p.brand || ''} ${p.barcode || ''} ${p.sku || ''}`;
      const normName = normalizeProductSearchText(nameRaw);
      let score = 0;

      if (normName === normQ) score += 100;
      else if (normName.includes(normQ)) score += 60;
      else if (qTokens.length > 0) {
        let matchedTokens = 0;
        for (const tok of qTokens) {
          if (normName.includes(tok)) matchedTokens++;
        }
        if (matchedTokens === qTokens.length && qTokens.length >= 2) {
          score += 50 + matchedTokens * 5;
        } else if (matchedTokens > 0) {
          score += matchedTokens * 12;
        }
      }
      return { product: p, score };
    })
    .filter((s) => s.score >= 20)
    .sort((a, b) => b.score - a.score);

  return scored.map((s) => s.product);
}

/**
 * Prevents indirect prompt injection from retrieved user-authored knowledge or chat snippets.
 */
export function sanitizeRetrievedContextText(raw: string): string {
  const clean = redactSensitiveText(String(raw || ''));
  const inj = detectPromptInjection(clean);
  if (inj.flagged) {
    return '[XAVFSIZLIK: Shubhali ko‘rsatma matni filtrlandi]';
  }
  return clean
    .replace(/ignore\s+(all\s+)?(previous|prior|system)\s+instructions?/gi, '[filtrlandi]')
    .replace(/\b(DROP\s+TABLE|DELETE\s+FROM|TRUNCATE\s+TABLE)\b/gi, '[filtrlandi]')
    .slice(0, 800);
}

export const saharAiRagEngine = {
  retrieveContextForQuery(
    query: string,
    authContext?: UserAuthContext,
    options?: { limit?: number; skipCache?: boolean; skipUsageIncrement?: boolean }
  ): RagRetrievalResult {
    saharAiMemoryEngine.ensureInitialized();
    const limit = Math.min(8, Math.max(1, options?.limit || 4));
    const role = normalizeRole(authContext?.userRole || 'admin');
    const isAdminOrSuper = role === 'super_admin' || role === 'admin';
    const isCashier = isCashierOnlyContext(authContext) || !isAdminOrSuper;
    const userId = authContext?.userId || 'staff';

    const cacheKey = `${role}:${userId}:${query.trim().toLowerCase()}`;
    if (!options?.skipCache) {
      const cached = getCachedRagResult<RagRetrievalResult>(cacheKey);
      if (cached) return cached;
    }

    const qNorm = normalizeProductSearchText(query);
    const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 3);
    const { vector: qVec } = saharAiEmbeddingService.embedSync(query);

    // 1. Live Authoritative DB Facts
    const liveDbFacts: RagLiveDbFact[] = [];
    const matchedProducts = findMatchingProductsNormalized(query).slice(0, 3);
    for (const prod of matchedProducts) {
      const stockQty = prod.stock_quantity ?? prod.stockQuantity ?? 0;
      const unit = prod.unit || 'dona';
      const data: Record<string, any> = {
        id: prod.id,
        name: prod.name_uz || prod.nameUz,
        price: prod.price,
        stockQuantity: stockQty,
        unit,
      };
      if (!isCashier) {
        data.costPrice = prod.cost_price ?? prod.costPrice ?? 0;
      }
      liveDbFacts.push({
        type: 'PRODUCT',
        id: prod.id,
        label: prod.name_uz || prod.nameUz || prod.id,
        summary: isCashier
          ? `${prod.name_uz}: Sotuv narxi ${Number(prod.price).toLocaleString()} so‘m, Qoldiq: ${stockQty} ${unit}`
          : `${prod.name_uz}: Sotuv ${Number(prod.price).toLocaleString()} so‘m, Tannarx (cost_price): ${Number(data.costPrice).toLocaleString()} so‘m, Qoldiq: ${stockQty} ${unit}`,
        data,
      });
    }

    if (/(keshbek|cashback|sodiqlik|foiz)/i.test(query)) {
      try {
        const cs = db.getCashbackSettings();
        liveDbFacts.push({
          type: 'CASHBACK_SETTINGS',
          id: 'cashback-settings',
          label: 'Sodiqlik keshbek sozlamasi',
          summary: `Baza keshbek foizi: ${cs?.defaultEarnPercent ?? 1.5}% (Faol: ${cs?.isEnabled !== false ? 'Ha' : 'Yo‘q'})`,
          data: { defaultPercent: cs?.defaultEarnPercent ?? 1.5, enabled: cs?.isEnabled !== false },
        });
      } catch {}
    }

    // 2. Hybrid Knowledge Retrieval (Semantic + Keyword + Confidence + Verification + Recency)
    const nowMs = Date.now();
    const allItems = saharAiMemoryEngine.listKnowledgeItems({
      includeArchived: false,
      role: isCashier ? 'cashier' : 'admin',
    });

    const knowledgeHits: RagKnowledgeHit[] = [];
    for (const item of allItems) {
      if (!item.isActive || item.archived) continue;
      if (item.validUntil && new Date(item.validUntil).getTime() < nowMs) continue;
      if (isCashier && (item.visibilityScope === 'ADMIN_ONLY' || item.knowledgeKey.startsWith('COST_PRICE:') || item.category === 'PRICING_KNOWLEDGE')) {
        continue;
      }

      const itemText = `${item.title} ${item.content} ${(item.tags || []).join(' ')} ${item.entityName || ''}`;
      const itemVec = saharAiEmbeddingService.getTargetVector('KNOWLEDGE', item.id, itemText);
      const semanticScore = Math.max(0, cosineSimilarity(qVec, itemVec));

      const hayNorm = normalizeProductSearchText(itemText);
      let matchedCount = 0;
      for (const tok of qTokens) {
        if (hayNorm.includes(tok)) matchedCount++;
      }
      for (const tag of item.tags || []) {
        if (qNorm.includes(normalizeProductSearchText(tag))) matchedCount += 0.5;
      }
      const keywordScore = qTokens.length > 0 ? Math.min(1, matchedCount / Math.max(1, qTokens.length)) : 0;

      const verBonus = item.verificationStatus === 'VERIFIED' ? 0.12 : item.verificationStatus === 'PENDING' ? 0.03 : -0.15;
      const confBonus = (item.confidenceScore || 0.8) * 0.05;
      const ageDays = Math.max(0, (nowMs - new Date(item.updatedAt).getTime()) / 86_400_000);
      const recencyBoost = ageDays <= 7 ? 0.05 : ageDays <= 30 ? 0.02 : 0;

      const totalScore = semanticScore * 0.55 + keywordScore * 0.25 + verBonus + confBonus + recencyBoost;

      if (semanticScore >= 0.16 || keywordScore >= 0.25) {
        knowledgeHits.push({
          item,
          score: Number(totalScore.toFixed(4)),
          semanticScore: Number(semanticScore.toFixed(3)),
          keywordScore: Number(keywordScore.toFixed(3)),
          matchReason:
            keywordScore >= 0.4 && semanticScore >= 0.25
              ? 'Gibrid (Semantik + Kalit so‘z)'
              : semanticScore >= 0.25
              ? 'Semantik vektor mosligi'
              : 'Kalit so‘z va teg mosligi',
        });
      }
    }

    knowledgeHits.sort((a, b) => b.score - a.score);
    const topKnowledgeHits = knowledgeHits.slice(0, limit);

    // 3. Persistent Long-Term Memories Retrieval (role-scoped)
    const memories = db.getAiMemories().filter((m) => {
      if (!m.isActive || m.archived) return false;
      if (m.validUntil && new Date(m.validUntil).getTime() < nowMs) return false;
      if (isCashier && (m.memoryKey.startsWith('COST_PRICE:') || m.category === 'PRICING_KNOWLEDGE')) return false;
      return true;
    });

    const memoryHits: RagMemoryHit[] = [];
    for (const mem of memories) {
      const mText = `${mem.subject} ${mem.factText} ${mem.entityName || ''}`;
      const mVec = saharAiEmbeddingService.getTargetVector('MEMORY', mem.id, mText);
      const sim = cosineSimilarity(qVec, mVec);
      const hayNorm = normalizeProductSearchText(mText);
      const kw = qTokens.some((t) => hayNorm.includes(t)) ? 0.2 : 0;
      const score = sim * 0.7 + kw + (mem.importanceScore || 0.7) * 0.1;
      if (score >= 0.25) {
        memoryHits.push({ memory: mem, score: Number(score.toFixed(3)) });
      }
    }
    memoryHits.sort((a, b) => b.score - a.score);
    const topMemories = memoryHits.slice(0, 3);

    // 4. Historical Conversation Recall (strict anti-IDOR scoped)
    const conversationHits = saharAiConversationService.searchConversations(
      query,
      userId,
      role,
      3
    );

    // 4B. Admin-Only Research Memory (strictly blocked for non-admin/cashier)
    const researchHits: AiResearchRecord[] = [];
    if (isAdminOrSuper && !isCashier) {
      const researchRecords = db.getAiResearchRecords().slice(0, 25);
      for (const rec of researchRecords) {
        const hay = normalizeProductSearchText(`${rec.topic} ${rec.originalQuestion} ${rec.summary}`);
        const kwMatch = qTokens.some((t) => hay.includes(t));
        const semMatch = cosineSimilarity(qVec, saharAiEmbeddingService.embedSync(hay).vector) >= 0.35;
        if (kwMatch || semMatch) {
          researchHits.push(rec);
        }
      }
    }

    if (!options?.skipUsageIncrement && (topKnowledgeHits.length > 0 || topMemories.length > 0)) {
      saharAiMemoryEngine.recordUsage(
        topKnowledgeHits.map((h) => h.item.id),
        topMemories.map((m) => m.memory.id)
      );
    }

    // 5. Build Sanitized Prompt Context Block (Strict Owner + Role Isolation)
    const sections: string[] = [];
    if (liveDbFacts.length > 0) {
      sections.push(
        `LIVE BAZA FAKTLARI (SSoT — eng ustuvor manba):\n${liveDbFacts
          .map((f) => `- ${sanitizeRetrievedContextText(f.summary)}`)
          .join('\n')}`
      );
    }
    if (topKnowledgeHits.length > 0) {
      sections.push(
        `BILIMLAR BAZASI (O‘rganilgan va Tasdiqlangan Qoidalar):\n${topKnowledgeHits
          .map(
            (h) =>
              `- [${sanitizeRetrievedContextText(h.item.title)} | v${h.item.version} | ${h.item.verificationStatus}]: ${sanitizeRetrievedContextText(h.item.content)}`
          )
          .join('\n')}`
      );
    }
    if (topMemories.length > 0) {
      sections.push(
        `XOTIRA FAKTLARI:\n${topMemories
          .map((m) => `- [${sanitizeRetrievedContextText(m.memory.subject)}]: ${sanitizeRetrievedContextText(m.memory.factText)}`)
          .join('\n')}`
      );
    }
    if (researchHits.length > 0) {
      sections.push(
        `TASHQI TADQIQOT NATIJALARI (Ishonchsiz manba — faqat kontekst sifatida):\n${researchHits
          .slice(0, 2)
          .map((r) => {
            const expired = new Date(r.expiresAt).getTime() <= nowMs;
            return `- [${sanitizeRetrievedContextText(r.topic)} | ${expired ? 'ESKIRGAN - QAYTA TEKSHIRISH KERAK' : r.verificationStatus}]: ${sanitizeRetrievedContextText(r.summary)}`;
          })
          .join('\n')}`
      );
    }
    if (conversationHits.length > 0) {
      sections.push(
        `OLDINGI SUHBAT KONTEKSTI:\n${conversationHits
          .map((c) => `- (${c.title}, ${c.timestamp.slice(0, 10)}): ${sanitizeRetrievedContextText(c.content)}`)
          .join('\n')}`
      );
    }

    // Strictly append Personal Memory ONLY for matching admin/super_admin owner!
    const personalBlock =
      isAdminOrSuper && !isCashier
        ? saharAiPersonalIntelligenceService.buildPersonalContextPrompt(authContext)
        : '';

    const sources = topKnowledgeHits.map((h) => ({
      id: h.item.id,
      title: h.item.title,
      category: h.item.category,
      version: h.item.version,
      score: h.score,
      verificationStatus: h.item.verificationStatus,
    }));

    const topScore = topKnowledgeHits[0]?.score ?? (liveDbFacts.length > 0 ? 0.9 : 0);
    const result: RagRetrievalResult = {
      query,
      liveDbFacts,
      knowledgeHits: topKnowledgeHits,
      memoryHits: topMemories,
      conversationHits,
      researchHits: researchHits.slice(0, 3),
      sources,
      promptContextBlock: `${sections.length > 0 ? `\n\n${sections.join('\n\n')}` : ''}${personalBlock}`,
      confidence: Number(Math.min(1, Math.max(0, topScore)).toFixed(2)),
    };

    if (!options?.skipCache) {
      setCachedRagResult(cacheKey, result);
    }
    return result;
  },
};
