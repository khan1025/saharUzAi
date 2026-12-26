import fs from 'fs';
import path from 'path';
import { cosineSimilarity, saharAiEmbeddingService } from '../server/saharAiEmbeddingService';
import type {
  AiActionRequest,
  AiDailyBriefing,
  AiGeneratedQuestionRecord,
  AiHistoricalRecallMatch,
  AiPersonalMemoryRecord,
  AiReconciliationReport,
  AiResearchRecord,
  AiSmartDocumentRecord,
  AiSmartSearchResult,
  AiTaskRecord,
  SmartInvoiceRecord,
  SmartPricePreviewReport,
  StructuredAiDataBlock,
} from '../server/saharAiTypes';

export interface SaharAiMessageFeedback {
  rating: 'up' | 'down';
  comment?: string;
  updatedAt: string;
}

export interface SaharAiMessageAttachmentMeta {
  fileName: string;
  mimeType: string;
}

export interface SaharAiMessage {
  id: string;
  role: 'user' | 'assistant' | 'model';
  content: string;
  timestamp: string;
  topic?: string;
  messageType?: 'QUESTION' | 'ANSWER' | 'DECISION' | 'CORRECTION' | 'RESEARCH' | 'ACTION' | 'SYSTEM_WELCOME';
  toolsUsed?: string[];
  intent?: string;
  provider?: string;
  suggestions?: string[];
  isBusinessQuery?: boolean;
  relatedKnowledgeIds?: string[];
  researchRecordIds?: string[];
  attachmentsMeta?: SaharAiMessageAttachmentMeta[];
  structuredData?: StructuredAiDataBlock;
  approval?: AiActionRequest;
  invoices?: SmartInvoiceRecord[];
  smartDocuments?: AiSmartDocumentRecord[];
  pricePreview?: SmartPricePreviewReport;
  searchResult?: AiSmartSearchResult;
  reconciliation?: AiReconciliationReport;
  dailyBriefing?: AiDailyBriefing;
  tasks?: AiTaskRecord[];
  historicalMatches?: AiHistoricalRecallMatch[];
  researchRecord?: AiResearchRecord;
  proactiveQuestion?: AiGeneratedQuestionRecord;
  personalMemoryUpdates?: AiPersonalMemoryRecord[];
  pendingPersonalConfirmation?: AiPersonalMemoryRecord;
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
    reportType: string;
    title: string;
    period: string;
    rowsCount: number;
  };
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
  feedback?: SaharAiMessageFeedback;
}

export interface SaharAiConversation {
  id: string;
  userId: string;
  userName?: string;
  userRole?: string;
  title: string;
  archived?: boolean;
  messages: SaharAiMessage[];
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const CHATS_FILE = path.join(DATA_DIR, 'sahar_ai_conversations.json');

let conversationsCache: SaharAiConversation[] = [];
let isLoaded = false;

function ensureLoaded() {
  if (isLoaded) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(CHATS_FILE)) {
      const raw = fs.readFileSync(CHATS_FILE, 'utf-8');
      conversationsCache = JSON.parse(raw);
      if (!Array.isArray(conversationsCache)) conversationsCache = [];
    } else {
      conversationsCache = [];
      persistToDisk();
    }
  } catch (err) {
    console.error('[SaharAiConversationService] Error loading chats:', err);
    conversationsCache = [];
  }
  isLoaded = true;
}

function persistToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${CHATS_FILE}.tmp.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(conversationsCache, null, 2), 'utf-8');
    fs.renameSync(tmp, CHATS_FILE);
  } catch (err) {
    console.error('[SaharAiConversationService] Error persisting chats:', err);
  }
}

function isOwnerOrSuperAdmin(conv: SaharAiConversation, requesterId: string, requesterRole?: string): boolean {
  if (!requesterId) return false;
  if (requesterRole === 'super_admin') return true;
  return conv.userId === requesterId;
}

function inferMessageTopic(content: string, intent?: string): string {
  const norm = String(content || '').toLowerCase().replace(/[ʻ‘’`']/g, "'");
  if (/(keshbek|cashback|sodiqlik)/i.test(norm) || intent === 'CASHBACK_ANALYSIS') return 'cashback';
  if (/(yetkazib beruvchi|ta'minotchi|taminotchi|supplier|postavshik)/i.test(norm) || intent === 'SUPPLIER_ANALYSIS') return 'suppliers';
  if (/(narx|marja|tannarx|cost_price)/i.test(norm) || intent === 'PRICE_MANAGER') return 'pricing';
  if (/(ombor|qoldiq|zaxira|nakladnoy|kirim)/i.test(norm) || intent === 'INVENTORY_ANALYSIS' || intent === 'INVOICE_PROCESSING') return 'inventory';
  if (/(foyda|moliya|xarajat|opex|tushum)/i.test(norm) || intent === 'PROFIT_ANALYSIS' || intent === 'FINANCIAL_ANALYSIS') return 'finance';
  if (/(filial|kengaytir|maqsad|loyiha|reja)/i.test(norm) || intent === 'BUSINESS_EXPANSION' || intent === 'BUSINESS_GROWTH') return 'strategy_goals';
  if (/(buyurtma|kuryer|yetkazish)/i.test(norm) || intent === 'ORDER_LOOKUP' || intent === 'ORDER_ANALYSIS') return 'orders';
  if (/(kassa|smena|kassir|pos)/i.test(norm) || intent === 'POS_ANALYSIS' || intent === 'POS_CLOSING') return 'pos';
  if (intent === 'WEB_RESEARCH') return 'research';
  if (intent === 'HISTORY_KNOWLEDGE' || /(jahon urush|amir temur|tarix)/i.test(norm)) return 'history';
  if (intent === 'UZ_LEGAL_INTELLIGENCE' || /(mehnat kodeks|soliq kodeks|modda|lex\.uz|qonun)/i.test(norm)) return 'legal';
  if (intent === 'REALTIME_NEWS' || /(yangilik|xabarlar)/i.test(norm)) return 'news';
  if (intent === 'REALTIME_WEATHER' || /(ob-havo|harorat)/i.test(norm)) return 'weather';
  if (intent === 'REALTIME_CURRENCY' || /(dollar kurs|valyuta kurs|yevro kurs)/i.test(norm)) return 'currency';
  if (intent === 'TECHNOLOGY' || intent === 'PROGRAMMING' || /(sun'iy intellekt|\bai\b|texnologiy|dasturlash)/i.test(norm)) return 'technology';
  if (intent === 'SCIENCE_AND_GEOGRAPHY' || /(geografiya|fizika|biologiya|salomatlik|kosmos)/i.test(norm)) return 'science';
  return 'general';
}

function inferMessageType(msg: Omit<SaharAiMessage, 'id' | 'timestamp'>): SaharAiMessage['messageType'] {
  if (msg.messageType) return msg.messageType;
  if (msg.researchRecord) return 'RESEARCH';
  if (msg.approval) return 'ACTION';
  if (msg.intent === 'KNOWLEDGE_CORRECTION') return 'CORRECTION';
  if (msg.role === 'user') return 'QUESTION';
  return 'ANSWER';
}

export const saharAiConversationService = {
  /**
   * Forces reload from disk (used after server restart or atomic recovery tests).
   */
  reload(): void {
    isLoaded = false;
    conversationsCache = [];
    ensureLoaded();
  },

  flush(): void {
    ensureLoaded();
    persistToDisk();
  },

  getConversations(userId: string, userRole?: string, includeArchived = false): SaharAiConversation[] {
    ensureLoaded();
    const visible = conversationsCache.filter((c) => {
      if (!includeArchived && c.archived) return false;
      if (userRole === 'super_admin') return true;
      return c.userId === userId;
    });
    return visible.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  },

  /**
   * Strict anti-IDOR accessor: checks userId ownership (unless super_admin).
   */
  getConversation(
    id: string,
    requesterId?: string,
    requesterRole?: string
  ): { conversation?: SaharAiConversation; forbidden?: boolean } {
    ensureLoaded();
    const chat = conversationsCache.find((c) => c.id === id);
    if (!chat) return {};
    if (requesterId && !isOwnerOrSuperAdmin(chat, requesterId, requesterRole)) {
      return { forbidden: true };
    }
    return { conversation: chat };
  },

  createConversation(
    userId: string,
    userName?: string,
    initialTitle?: string,
    userRole?: string
  ): SaharAiConversation {
    ensureLoaded();
    const now = new Date().toISOString();
    const newChat: SaharAiConversation = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: userId || 'admin',
      userName: userName || 'Xodim',
      userRole: userRole || 'admin',
      title: initialTitle?.trim() || 'Yangi suhbat',
      archived: false,
      messages: [
        {
          id: `msg-init-${Date.now()}`,
          role: 'assistant',
          topic: 'general',
          messageType: 'SYSTEM_WELCOME',
          content:
            userRole === 'cashier'
              ? `Salom! Men **SAHAR AI**.\nSizning joriy smenangiz, shaxsiy kassa savdolaringiz va ombor qoldig‘ini tekshirishda yordam beraman.`
              : `Salom! Men **SAHAR AI** — sizning universal biznes va operatsion yordamchingizman.\nSAHAR.UZ savdolari, moliya va sof foyda, ombor, yetkazib beruvchilar, kassa, hisobotlar hamda tizim auditi bo‘yicha istalgan savolingizni berishingiz mumkin.`,
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    conversationsCache.unshift(newChat);
    persistToDisk();
    return newChat;
  },

  updateTitle(
    id: string,
    title: string,
    requesterId?: string,
    requesterRole?: string
  ): { ok: boolean; forbidden?: boolean } {
    ensureLoaded();
    const chat = conversationsCache.find((c) => c.id === id);
    if (!chat) return { ok: false };
    if (requesterId && !isOwnerOrSuperAdmin(chat, requesterId, requesterRole)) {
      return { ok: false, forbidden: true };
    }
    chat.title = title.trim();
    chat.updatedAt = new Date().toISOString();
    persistToDisk();
    return { ok: true };
  },

  addMessage(
    id: string,
    message: Omit<SaharAiMessage, 'id' | 'timestamp'>,
    requesterId?: string,
    requesterRole?: string,
    requesterName?: string
  ): { message?: SaharAiMessage; forbidden?: boolean } {
    ensureLoaded();
    let chat = conversationsCache.find((c) => c.id === id);
    const now = new Date().toISOString();

    if (chat && requesterId && !isOwnerOrSuperAdmin(chat, requesterId, requesterRole)) {
      return { forbidden: true };
    }

    if (!chat) {
      chat = this.createConversation(requesterId || 'admin', requesterName || 'Administrator', undefined, requesterRole);
    }

    const fullMsg: SaharAiMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ...message,
      topic: message.topic || inferMessageTopic(message.content, message.intent),
      messageType: inferMessageType(message),
    };

    chat.messages.push(fullMsg);
    chat.updatedAt = now;

    if (chat.title === 'Yangi suhbat' && message.role === 'user') {
      const cleanTitle = message.content.slice(0, 36).trim();
      chat.title = cleanTitle.length > 0 ? (cleanTitle.length >= 36 ? `${cleanTitle}...` : cleanTitle) : 'Suhbat';
    }

    persistToDisk();
    return { message: fullMsg };
  },

  setMessageFeedback(
    conversationId: string,
    messageId: string,
    rating: 'up' | 'down',
    comment: string | undefined,
    requesterId: string,
    requesterRole?: string
  ): { ok: boolean; forbidden?: boolean } {
    ensureLoaded();
    const chat = conversationsCache.find((c) => c.id === conversationId);
    if (!chat) return { ok: false };
    if (!isOwnerOrSuperAdmin(chat, requesterId, requesterRole)) {
      return { ok: false, forbidden: true };
    }
    const msg = chat.messages.find((m) => m.id === messageId);
    if (!msg) return { ok: false };
    msg.feedback = {
      rating,
      comment: comment?.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };
    chat.updatedAt = new Date().toISOString();
    persistToDisk();
    return { ok: true };
  },

  deleteConversation(
    id: string,
    requesterId?: string,
    requesterRole?: string
  ): { ok: boolean; forbidden?: boolean } {
    ensureLoaded();
    const chat = conversationsCache.find((c) => c.id === id);
    if (!chat) return { ok: false };
    if (requesterId && !isOwnerOrSuperAdmin(chat, requesterId, requesterRole)) {
      return { ok: false, forbidden: true };
    }
    conversationsCache = conversationsCache.filter((c) => c.id !== id);
    persistToDisk();
    return { ok: true };
  },

  clearAllForUser(userId: string): void {
    ensureLoaded();
    conversationsCache = conversationsCache.filter((c) => c.userId !== userId);
    persistToDisk();
  },

  /**
   * V2 Full-Text + Semantic + Date/Topic Historical Conversation Search.
   * Respects strict anti-IDOR boundary: non-super_admin users ONLY retrieve snippets from their own conversations.
   */
  searchConversationHistory(options: {
    query?: string;
    dateFrom?: string;
    dateTo?: string;
    topic?: string;
    semantic?: boolean;
    includeArchived?: boolean;
    excludeConversationId?: string;
    userId: string;
    userRole?: string;
    limit?: number;
  }): AiHistoricalRecallMatch[] {
    ensureLoaded();
    const limit = Math.min(30, Math.max(1, options.limit || 10));
    const qRaw = String(options.query || '').trim();
    const qNorm = qRaw.toLowerCase().replace(/[ʻ‘’`']/g, '');
    const stopWords = new Set([
      'nima', 'nimalar', 'qanday', 'qachon', 'haqida', 'boyicha', 'uchun', 'bilan', 'oldingi', 'otgan', 'avval',
      'soragan', 'soraganmidim', 'gaplashgan', 'gaplashdik', 'muhokama', 'qilgan', 'edik', 'edim', 'edimi',
      'edi', 'dedim', 'bergan', 'qaror', 'qabul', 'savol', 'aytgan', 'suhbat', 'suhbatda', 'mavzuda', 'tarixidan',
      'what', 'did', 'ask', 'last', 'month', 'before', 'about', 'discuss', 'decision', 'made', 'что', 'мы',
    ]);
    const qTokens = qNorm
      .split(/[^a-zа-яё0-9]+/i)
      .filter((t) => t.length >= 3 && !stopWords.has(t));

    const useSemantic = options.semantic !== false && qTokens.length > 0;
    const qVec = useSemantic ? saharAiEmbeddingService.embedSync(qTokens.join(' ') || qRaw).vector : [];

    const fromMs = options.dateFrom ? new Date(options.dateFrom).getTime() : undefined;
    const toMs = options.dateTo ? new Date(options.dateTo).getTime() : undefined;

    const visibleConvs = conversationsCache.filter((c) => {
      if (!options.includeArchived && c.archived) return false;
      if (options.excludeConversationId && c.id === options.excludeConversationId) return false;
      if (options.userRole === 'super_admin') return true;
      return c.userId === options.userId;
    });

    const matches: AiHistoricalRecallMatch[] = [];

    for (const conv of visibleConvs) {
      const msgs = conv.messages || [];
      for (let i = 0; i < msgs.length; i++) {
        const msg = msgs[i];
        if (!msg.content || msg.messageType === 'SYSTEM_WELCOME') continue;

        const tsMs = new Date(msg.timestamp).getTime();
        if (fromMs !== undefined && !Number.isNaN(fromMs) && tsMs < fromMs) continue;
        if (toMs !== undefined && !Number.isNaN(toMs) && tsMs > toMs) continue;

        const inferredTopic = msg.topic || inferMessageTopic(msg.content, msg.intent);
        if (options.topic && inferredTopic !== options.topic) continue;

        let score = 0;
        if (qRaw.length === 0) {
          // Date/topic browse mode
          score = 1;
        } else {
          const hay = msg.content.toLowerCase().replace(/[ʻ‘’`']/g, '');
          let tokenHits = 0;
          for (const tok of qTokens) {
            if (hay.includes(tok)) tokenHits += 1;
          }
          if (qTokens.length === 0 && hay.includes(qNorm)) {
            tokenHits = 1;
          }
          const keywordScore = qTokens.length > 0 ? tokenHits / qTokens.length : tokenHits;
          let semScore = 0;
          if (useSemantic && qVec.length > 0) {
            const mVec = saharAiEmbeddingService.embedSync(msg.content.slice(0, 500)).vector;
            semScore = Math.max(0, cosineSimilarity(qVec, mVec));
          }
          score = Number((keywordScore * 0.72 + semScore * 0.28).toFixed(3));
          const minThreshold = qTokens.length > 0 ? 0.26 : 0.2;
          if (tokenHits === 0 && semScore < 0.65) continue;
          if (score < minThreshold) continue;
        }

        let pairedQuestion: string | undefined;
        let pairedAnswer: string | undefined;
        if (msg.role === 'user') {
          pairedQuestion = msg.content;
          const nextAssistant = msgs.slice(i + 1).find((m) => m.role === 'assistant' || m.role === 'model');
          if (nextAssistant) pairedAnswer = nextAssistant.content.slice(0, 450);
        } else {
          pairedAnswer = msg.content.slice(0, 450);
          const prevUser = [...msgs.slice(0, i)].reverse().find((m) => m.role === 'user');
          if (prevUser) pairedQuestion = prevUser.content;
        }

        matches.push({
          conversationId: conv.id,
          conversationTitle: conv.title,
          messageId: msg.id,
          topic: inferredTopic,
          messageType: msg.messageType || inferMessageType(msg),
          role: msg.role,
          content: msg.content.slice(0, 450),
          pairedQuestion,
          pairedAnswer,
          timestamp: msg.timestamp,
          score,
          relatedKnowledgeIds: msg.relatedKnowledgeIds,
          researchRecordIds: msg.researchRecordIds,
        });
      }
    }

    // Deduplicate by messageId and prioritize user/question pairs + highest score + newest timestamp
    return matches
      .sort((a, b) => b.score - a.score || b.timestamp.localeCompare(a.timestamp))
      .slice(0, limit);
  },

  reconstructConversation(
    id: string,
    requesterId: string,
    requesterRole?: string
  ): { conversation?: SaharAiConversation; summary?: { totalMessages: number; topics: string[]; firstAt: string; lastAt: string }; forbidden?: boolean } {
    const lookup = this.getConversation(id, requesterId, requesterRole);
    if (lookup.forbidden) return { forbidden: true };
    if (!lookup.conversation) return {};
    const conv = lookup.conversation;
    const topics: string[] = Array.from(
      new Set(
        conv.messages
          .map((m) => String(m.topic || inferMessageTopic(m.content, m.intent) || ''))
          .filter((t): t is string => t.length > 0)
      )
    );
    return {
      conversation: conv,
      summary: {
        totalMessages: conv.messages.length,
        topics,
        firstAt: conv.createdAt,
        lastAt: conv.updatedAt,
      },
    };
  },

  /**
   * Role- & user-scoped search across historical conversations for RAG grounding.
   * Respects anti-IDOR boundary: non-super_admin users ONLY retrieve snippets from their own conversations.
   */
  searchConversations(
    query: string,
    userId: string,
    userRole?: string,
    limit = 4
  ): Array<{ conversationId: string; title: string; role: string; content: string; timestamp: string; score: number }> {
    const hits = this.searchConversationHistory({
      query,
      userId,
      userRole,
      limit,
      semantic: true,
    });
    return hits.map((h) => ({
      conversationId: h.conversationId,
      title: h.conversationTitle,
      role: h.role,
      content: h.content.slice(0, 320),
      timestamp: h.timestamp,
      score: h.score,
    }));
  },
};

