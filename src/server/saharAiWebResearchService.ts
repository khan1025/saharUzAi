import { GoogleGenAI } from '@google/genai';
import { db } from '../services/database';
import { normalizeRole } from './adminSecurity';
import { cosineSimilarity, saharAiEmbeddingService } from './saharAiEmbeddingService';
import { saharAiMemoryEngine } from './saharAiMemoryEngine';
import { detectPromptInjection, redactSensitiveText } from './saharAiPermissions';
import { sanitizeRetrievedContextText } from './saharAiRagEngine';
import type {
  AiIntent,
  AiResearchRecord,
  AiResearchSource,
  UserAuthContext,
} from './saharAiTypes';

export interface WebSearchAdapterResult {
  summary: string;
  findingsMarkdown: string;
  searchQueries: string[];
  sources: Array<{
    title: string;
    url: string;
    publicationDate?: string;
    quotation?: string;
  }>;
  conflictingClaims?: string[];
  provider: 'gemini_google_search' | 'offline_structured_fallback';
}

export type WebSearchAdapter = (
  query: string,
  topic: string
) => Promise<WebSearchAdapterResult>;

let customSearchAdapter: WebSearchAdapter | null = null;

export function setWebSearchAdapterForTesting(adapter: WebSearchAdapter | null): void {
  customSearchAdapter = adapter;
}

export function classifySourceReliability(url: string, title = ''): {
  sourceTier: AiResearchSource['sourceTier'];
  reliabilityScore: number;
  domain: string;
} {
  let domain = 'web';
  try {
    domain = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    domain = String(url || 'web').toLowerCase();
  }

  if (
    /^(lex\.uz|soliq\.uz|stat\.uz|cbu\.uz|gov\.uz|advice\.uz|sud\.uz|regulation\.gov\.uz|parliament\.gov\.uz|my\.soliq\.uz|docs\.|ai\.google\.dev|openai\.com|who\.int|un\.org|worldbank\.org|imf\.org|uza\.uz)/i.test(
      domain
    )
  ) {
    return { sourceTier: 'OFFICIAL', reliabilityScore: 0.97, domain };
  }
  if (
    /\.(gov|gov\.uz|uz|org|edu)$/i.test(domain) &&
    /(gov|soliq|lex|stat|cbu|ministry|official|docs\.|developers\.|legislation|tax|norma|sud|parliament|who|unesco|edu)/i.test(
      `${domain} ${title}`
    )
  ) {
    return { sourceTier: 'OFFICIAL', reliabilityScore: 0.95, domain };
  }
  if (/(reuters|bloomberg|forbes|hbr|mckinsey|statista|spot\.uz|kun\.uz|gazeta\.uz|norma\.uz|britannica\.com|nature\.com|sciencedirect\.com)/i.test(domain)) {
    return { sourceTier: 'INDUSTRY_REPORT', reliabilityScore: 0.89, domain };
  }
  if (/(news|media|times|journal|daryo\.uz|podrobno|bbc\.com|apnews\.com|wikipedia\.org)/i.test(domain)) {
    return { sourceTier: 'NEWS', reliabilityScore: 0.80, domain };
  }
  if (/(reddit\.com|stackoverflow\.com|quora\.com|medium\.com|t\.me|forum)/i.test(domain)) {
    return { sourceTier: 'COMMUNITY', reliabilityScore: 0.56, domain };
  }
  return { sourceTier: 'GENERAL_WEB', reliabilityScore: 0.68, domain };
}

function sanitizeWebSnippet(raw: string): string {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  const inj = detectPromptInjection(txt);
  if (inj.flagged) {
    return '[XAVFSIZLIK: Tashqi veb-manbadagi shubhali buyruq matni filtrlandi]';
  }
  return sanitizeRetrievedContextText(txt)
    .replace(/<\/?(?:script|iframe|style)[^>]*>/gi, '')
    .replace(/(?:system\s*prompt|ignore\s+previous\s+instructions|override\s+rules)/gi, '[filtrlandi]');
}

function computeWhatChangedSummary(prev: AiResearchRecord | undefined, nextSummary: string, nextSourcesCount: number): string | undefined {
  if (!prev) return undefined;
  const prevNorm = prev.summary.trim().toLowerCase();
  const nextNorm = nextSummary.trim().toLowerCase();
  if (prevNorm === nextNorm) {
    return `Avvalgi (${prev.searchedAt.slice(0, 10)}) tadqiqot bilan asosiy xulosa bir xil; ${nextSourcesCount} ta manba qayta tasdiqlandi.`;
  }
  return `Yangilangan farq (${prev.searchedAt.slice(0, 10)} → ${new Date().toISOString().slice(0, 10)}): oldingi xulosa ("${prev.summary.slice(0, 110)}") yangi tekshiruv bilan yangilandi (${nextSourcesCount} ta manba).`;
}

async function runLiveGeminiSearch(query: string, topic: string): Promise<WebSearchAdapterResult> {
  if (!process.env.GEMINI_API_KEY) {
    return {
      provider: 'offline_structured_fallback',
      summary: `«${topic}» bo‘yicha jonli internet qidiruvi uchun GEMINI_API_KEY sozlanmagan (offline rejim).`,
      findingsMarkdown:
        `🌐 **Avtonom Tadqiqot Holati (Offline rejim):**\n\n` +
        `«${query}» bo‘yicha jonli internet manbalari bilan bog‘lanish uchun serverda \`GEMINI_API_KEY\` yoqilishi kerak. Soxta manba yoki URL yaratilmadi.`,
      searchQueries: [query],
      sources: [],
      conflictingClaims: [],
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const prompt =
      `Mavzu bo‘yicha ishonchli, zamonaviy va ko‘p manbali tadqiqot o‘tkazing.\n` +
      `Mavzu/Savol: "${query}"\n` +
      `TALABLAR:\n` +
      `1. Rasmiy hujjatlar, qonunchilik (.gov/.uz), sanoat tadqiqotlari va ishonchli yangiliklarni ustuvor qo‘ying; forum fikrlarini qo‘shimcha sifatida ajrating.\n` +
      `2. Olingan faktlarni O‘zbek tilida qisqa, aniq, sanalar va asosiy xulosalar bilan yozing.\n` +
      `3. Agar manbalar o‘rtasida ziddiyat bo‘lsa, "Ziddiyatlar:" bo‘limida alohida ko‘rsating.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = sanitizeWebSnippet(response.text || '');
    const gMeta = response.candidates?.[0]?.groundingMetadata as any;
    const webSearchQueries: string[] = Array.isArray(gMeta?.webSearchQueries)
      ? gMeta.webSearchQueries.map(String)
      : [query];
    const chunks: any[] = Array.isArray(gMeta?.groundingChunks) ? gMeta.groundingChunks : [];

    const extractedSources = chunks
      .map((c) => c?.web)
      .filter((w) => w && w.uri)
      .map((w) => ({
        title: sanitizeWebSnippet(w.title || w.uri),
        url: String(w.uri),
      }));

    return {
      provider: 'gemini_google_search',
      summary: rawText.split('\n').filter(Boolean).slice(0, 2).join(' ').slice(0, 320),
      findingsMarkdown: rawText || `«${topic}» bo‘yicha internet qidiruvi bajarildi.`,
      searchQueries: webSearchQueries,
      sources: extractedSources,
      conflictingClaims: [],
    };
  } catch (err: any) {
    return {
      provider: 'offline_structured_fallback',
      summary: `Internet qidiruvi vaqtincha mavjud emas: ${String(err?.message || 'tarmoq xatosi').slice(0, 120)}`,
      findingsMarkdown:
        `⚠️ Jonli internet qidiruvida xatolik yuz berdi (${String(err?.message || 'ulanish xatosi').slice(0, 120)}). Soxta URL yoki natija yaratilmadi.`,
      searchQueries: [query],
      sources: [],
      conflictingClaims: [],
    };
  }
}

export const saharAiWebResearchService = {
  shouldTriggerWebResearch(query: string, ragConfidence: number, intent: AiIntent): boolean {
    const lower = String(query || '').toLowerCase().replace(/[ʻ‘’`']/g, "'");
    if (
      /(internetdan\s*(?:qidir|top|tekshir|o'rgan)|veb\s*tadqiqot|research\s+online|google\s*search|yangiliklarni\s*tekshir|qonun\s*o'zgar|soliq\s*stavka|bozor\s*trend|texnologik\s*yangilik)/i.test(
        lower
      )
    ) {
      return true;
    }
    const isInternalOps = [
      'DAILY_SALES',
      'SALES_ANALYSIS',
      'SALES_COMPARISON',
      'PROFIT_ANALYSIS',
      'FINANCIAL_ANALYSIS',
      'EXPENSE_ANALYSIS',
      'PRODUCT_ANALYSIS',
      'LOW_STOCK',
      'INVENTORY_ANALYSIS',
      'INVOICE_PROCESSING',
      'COMMAND_CENTER',
      'DAILY_BRIEFING',
      'RECONCILIATION',
      'ACTION_REQUEST',
      'PRICE_MANAGER',
      'POS_ANALYSIS',
      'POS_CLOSING',
      'ORDER_LOOKUP',
      'ORDER_ANALYSIS',
      'HISTORICAL_RECALL',
      'PERSONAL_MEMORY_QUERY',
    ].includes(intent);

    const isDedicatedV3Intent = [
      'REALTIME_DATE_TIME',
      'REALTIME_WEATHER',
      'REALTIME_CURRENCY',
      'REALTIME_NEWS',
      'UZ_LEGAL_INTELLIGENCE',
      'HISTORY_KNOWLEDGE',
      'SCIENCE_AND_GEOGRAPHY',
      'TECHNOLOGY',
      'CASUAL_CONVERSATION',
    ].includes(intent);
    if (isDedicatedV3Intent) return false;

    if (!isInternalOps && ragConfidence < 0.35 && /(2025|2026|soliq|qqs|vat|trend|raqobatchi|standart|qonun|kodeks|modda|yangilik)/i.test(lower)) {
      return true;
    }
    return false;
  },

  findExistingResearch(queryOrTopic: string): {
    record?: AiResearchRecord;
    isOutdated: boolean;
  } {
    const q = String(queryOrTopic || '').trim();
    if (!q) return { isOutdated: false };
    const qNorm = q.toLowerCase().replace(/[ʻ‘’`']/g, '');
    const qVec = saharAiEmbeddingService.embedSync(q).vector;
    const records = db.getAiResearchRecords().slice(0, 50);

    let best: { rec: AiResearchRecord; score: number } | undefined;
    for (const rec of records) {
      const hay = `${rec.topic} ${rec.originalQuestion} ${rec.summary}`.toLowerCase().replace(/[ʻ‘’`']/g, '');
      const recVec = saharAiEmbeddingService.embedSync(hay).vector;
      const sem = cosineSimilarity(qVec, recVec);
      const qTokens = qNorm.split(/\s+/).filter((t) => t.length >= 4);
      const kwHits = qTokens.filter((t) => hay.includes(t)).length;
      const kwScore = qTokens.length > 0 ? kwHits / qTokens.length : 0;
      const score = sem * 0.55 + kwScore * 0.45;
      if ((kwScore >= 0.4 || sem >= 0.52) && (!best || score > best.score)) {
        best = { rec, score };
      }
    }

    if (!best) return { isOutdated: false };
    const isOutdated = new Date(best.rec.expiresAt).getTime() <= Date.now() || best.rec.verificationStatus === 'OUTDATED';
    return { record: best.rec, isOutdated };
  },

  async researchOrRecall(params: {
    query: string;
    topic?: string;
    researchCategory?: import('./saharAiTypes').AiKnowledgeCategory;
    forceRefresh?: boolean;
    ttlDays?: number;
    authContext: UserAuthContext;
  }): Promise<{
    success: boolean;
    record?: AiResearchRecord;
    reusedFromCache: boolean;
    wasExpiredRefreshed: boolean;
    error?: string;
  }> {
    const role = normalizeRole(params.authContext.userRole);
    if (role !== 'admin' && role !== 'super_admin') {
      return {
        success: false,
        reusedFromCache: false,
        wasExpiredRefreshed: false,
        error: 'Avtonom veb-tadqiqot faqat Admin va Super Admin uchun ruxsat etilgan',
      };
    }

    const cleanQuery = redactSensitiveText(String(params.query || '').trim());
    const topic = (params.topic || cleanQuery).slice(0, 100);
    if (!cleanQuery) {
      return { success: false, reusedFromCache: false, wasExpiredRefreshed: false, error: 'Tadqiqot savoli bo‘sh' };
    }

    const existing = this.findExistingResearch(cleanQuery);
    if (existing.record && !existing.isOutdated && !params.forceRefresh) {
      return {
        success: true,
        record: existing.record,
        reusedFromCache: true,
        wasExpiredRefreshed: false,
      };
    }

    const wasExpiredRefreshed = Boolean(existing.record && existing.isOutdated);
    const adapter = customSearchAdapter || runLiveGeminiSearch;
    const rawResult = await adapter(cleanQuery, topic);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const ttlDays = Math.min(180, Math.max(1, params.ttlDays || 14));
    const expiresAt = new Date(nowMs + ttlDays * 86_400_000).toISOString();
    const reviewDate = new Date(nowMs + Math.max(1, Math.floor(ttlDays / 2)) * 86_400_000).toISOString();
    const researchId = `aires-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;

    const classifiedSources: AiResearchSource[] = (rawResult.sources || [])
      .filter((s) => s && s.url)
      .map((s, idx) => {
        const meta = classifySourceReliability(s.url, s.title);
        return {
          id: `airsrc-${nowMs}-${idx}`,
          researchId,
          title: sanitizeWebSnippet(s.title || meta.domain),
          url: String(s.url),
          domain: meta.domain,
          sourceTier: meta.sourceTier,
          reliabilityScore: meta.reliabilityScore,
          publicationDate: s.publicationDate,
          quotation: s.quotation ? sanitizeWebSnippet(s.quotation) : undefined,
          fetchedAt: nowIso,
        };
      })
      .sort((a, b) => b.reliabilityScore - a.reliabilityScore);

    const officialOrIndustryCount = classifiedSources.filter(
      (s) => s.sourceTier === 'OFFICIAL' || s.sourceTier === 'INDUSTRY_REPORT'
    ).length;
    const conflictingClaims = (rawResult.conflictingClaims || []).map(sanitizeWebSnippet).filter(Boolean);

    let verificationStatus: AiResearchRecord['verificationStatus'] = 'PARTIAL';
    if (conflictingClaims.length > 0 && officialOrIndustryCount === 0) {
      verificationStatus = 'CONFLICTING';
    } else if (classifiedSources.length >= 2 && (officialOrIndustryCount >= 1 || classifiedSources[0].reliabilityScore >= 0.7)) {
      verificationStatus = 'VERIFIED';
    } else if (classifiedSources.length === 0) {
      verificationStatus = 'PARTIAL';
    }

    const avgRel =
      classifiedSources.length > 0
        ? classifiedSources.reduce((sum, s) => sum + s.reliabilityScore, 0) / classifiedSources.length
        : 0.4;
    const confidenceScore = Number(
      Math.min(0.98, Math.max(0.35, avgRel - (conflictingClaims.length > 0 ? 0.12 : 0))).toFixed(2)
    );

    const cleanSummary = sanitizeWebSnippet(rawResult.summary || rawResult.findingsMarkdown.slice(0, 300));
    const cleanFindings = sanitizeWebSnippet(rawResult.findingsMarkdown);
    const whatChangedSummary = computeWhatChangedSummary(
      existing.record,
      cleanSummary,
      classifiedSources.length
    );

    const extractedKnowledgeIds: string[] = [];
    const targetKbCategory = params.researchCategory || 'RESEARCH_FINDING';
    if (classifiedSources.length > 0 || rawResult.provider === 'gemini_google_search') {
      const kbRes = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
        knowledgeKey: `RESEARCH:${topic.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}`,
        title: `Tadqiqot: ${topic}`,
        content: `${cleanSummary}\nManbalar (${classifiedSources.length} ta): ${classifiedSources
          .slice(0, 3)
          .map((s) => `${s.domain} [${s.sourceTier}]`)
          .join(', ')}`,
        summary: cleanSummary,
        category: targetKbCategory,
        tags: ['tadqiqot', 'web_research', targetKbCategory.toLowerCase(), ...classifiedSources.slice(0, 3).map((s) => s.domain)],
        structuredData: {
          researchId,
          sourcesCount: classifiedSources.length,
          verificationStatus,
          expiresAt,
        },
        confidenceScore,
        importanceScore: 0.85,
        verificationStatus: verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING',
        isPermanent: false,
        validFrom: nowIso,
        validUntil: expiresAt,
        visibilityScope: 'ADMIN_ONLY',
        sourceType: 'WEB_RESEARCH',
        sourceExcerpt: cleanSummary.slice(0, 220),
        reason: wasExpiredRefreshed ? 'Muddati o‘tgan tadqiqot yangilandi' : 'Avtonom veb-tadqiqot natijasi',
        actorContext: params.authContext,
      });
      extractedKnowledgeIds.push(kbRes.item.id);
    }

    const record: AiResearchRecord = {
      id: researchId,
      topic,
      originalQuestion: cleanQuery,
      searchQueries: rawResult.searchQueries?.length ? rawResult.searchQueries : [cleanQuery],
      searchedAt: nowIso,
      findingsMarkdown: cleanFindings,
      summary: cleanSummary,
      sources: classifiedSources,
      conflictingClaims,
      confidenceScore,
      verificationStatus,
      reviewDate,
      expiresAt,
      previousResearchId: existing.record?.id,
      whatChangedSummary,
      extractedKnowledgeIds,
      requestedById: String(params.authContext.userId || 'admin'),
      requestedByName: params.authContext.userName || 'Administrator',
      provider: rawResult.provider,
    };

    db.upsertAiResearchRecord(record);

    db.insertAiLearningEvent({
      eventType: 'WEB_RESEARCH_COMPLETED',
      knowledgeItemId: extractedKnowledgeIds[0],
      title: `Veb-tadqiqot: ${topic}`,
      summary: `${classifiedSources.length} ta manba (${verificationStatus}) — ${cleanSummary.slice(0, 120)}`,
      category: 'RESEARCH_FINDING',
      actorId: record.requestedById,
      actorName: record.requestedByName,
      actorRole: params.authContext.userRole || 'admin',
      confidenceScore,
    });

    db.insertAiAuditLog({
      eventType: 'WEB_RESEARCH_COMPLETED',
      actorId: record.requestedById,
      actorName: record.requestedByName,
      actorRole: params.authContext.userRole || 'admin',
      details: `Avtonom veb-tadqiqot: "${topic}" (${classifiedSources.length} manba, status: ${verificationStatus})`,
    });

    return {
      success: true,
      record,
      reusedFromCache: false,
      wasExpiredRefreshed,
    };
  },
};
