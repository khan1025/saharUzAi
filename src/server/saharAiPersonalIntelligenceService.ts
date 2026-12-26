import { db } from '../services/database';
import { normalizeRole } from './adminSecurity';
import { detectPromptInjection, redactSensitiveText } from './saharAiPermissions';
import type {
  AiPersonalMemoryCategory,
  AiPersonalMemoryRecord,
  UserAuthContext,
} from './saharAiTypes';

export interface PersonalExtractionResult {
  updates: AiPersonalMemoryRecord[];
  pendingConfirmation?: AiPersonalMemoryRecord;
  needsWarehouseFollowUp?: boolean;
  expansionBranchCount?: number;
}

function sanitizePersonalContent(raw: string): string {
  return redactSensitiveText(String(raw || '').trim())
    .replace(/ignore\s+(all\s+)?(previous|prior|system)\s+instructions?/gi, '[filtrlandi]')
    .slice(0, 600);
}

function isSensitivePersonalStatement(norm: string): boolean {
  return /\b(oilam|farzand|turmush\s*o'rtog|shaxsiy\s*karta|bank\s*hisob|kasallik|sog'lig|tug'ilgan\s*kun|uy\s*manzilim|daromadim\s*shaxsiy|pasport|pinfl|maoshim)\b/i.test(
    norm
  );
}

function buildPersonalMemoryKey(ownerUserId: string, category: AiPersonalMemoryCategory, slug: string): string {
  const safeSlug = slug
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return `PMEM:${ownerUserId}:${category}:${safeSlug || Date.now()}`;
}

export const saharAiPersonalIntelligenceService = {
  isAuthorizedAdmin(authContext?: UserAuthContext): boolean {
    const role = normalizeRole(authContext?.userRole || '');
    return role === 'admin' || role === 'super_admin';
  },

  listForOwner(
    requesterId: string,
    requesterRole?: string,
    options?: { includeArchived?: boolean; includeUnconfirmed?: boolean; ownerUserId?: string }
  ): AiPersonalMemoryRecord[] {
    const role = normalizeRole(requesterRole || '');
    if (role !== 'admin' && role !== 'super_admin') {
      return [];
    }
    const targetOwnerId =
      role === 'super_admin' && options?.ownerUserId ? options.ownerUserId : requesterId;

    return db
      .getAiPersonalMemories(options?.includeArchived ? undefined : targetOwnerId)
      .filter((m) => {
        if (!options?.includeArchived && m.archived) return false;
        if (role !== 'super_admin' && m.ownerUserId !== requesterId) return false;
        if (options?.ownerUserId && m.ownerUserId !== options.ownerUserId) return false;
        if (options?.includeUnconfirmed === false && !m.confirmedByUser) return false;
        return true;
      });
  },

  createOrUpdateManual(
    input: {
      id?: string;
      ownerUserId?: string;
      ownerUserName?: string;
      category: AiPersonalMemoryCategory;
      title: string;
      content: string;
      factOrAssumption?: 'FACT' | 'ASSUMPTION';
      sensitivityLevel?: 'NORMAL' | 'SENSITIVE_CONFIRM_REQUIRED';
      confirmedByUser?: boolean;
      confidenceScore?: number;
      importanceScore?: number;
      structuredData?: Record<string, any>;
    },
    authContext: UserAuthContext
  ): { success: boolean; memory?: AiPersonalMemoryRecord; error?: string } {
    if (!this.isAuthorizedAdmin(authContext)) {
      return { success: false, error: 'Shaxsiy xotira faqat Admin va Super Admin uchun ruxsat etilgan' };
    }
    const ownerUserId =
      normalizeRole(authContext.userRole) === 'super_admin' && input.ownerUserId
        ? input.ownerUserId
        : String(authContext.userId || 'admin');

    const now = new Date().toISOString();
    const existing = input.id ? db.getAiPersonalMemoryById(input.id) : undefined;
    if (existing && normalizeRole(authContext.userRole) !== 'super_admin' && existing.ownerUserId !== ownerUserId) {
      return { success: false, error: 'Boshqa foydalanuvchi shaxsiy xotirasiga kirish taqiqlangan' };
    }

    const record: AiPersonalMemoryRecord = {
      id: existing?.id || `pmem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerUserId: existing?.ownerUserId || ownerUserId,
      ownerUserName: existing?.ownerUserName || input.ownerUserName || authContext.userName,
      memoryKey:
        existing?.memoryKey || buildPersonalMemoryKey(ownerUserId, input.category, input.title),
      category: input.category || existing?.category || 'PERSONAL_GOAL',
      title: sanitizePersonalContent(input.title).slice(0, 120),
      content: sanitizePersonalContent(input.content),
      structuredData: input.structuredData ?? existing?.structuredData,
      factOrAssumption: input.factOrAssumption || existing?.factOrAssumption || 'FACT',
      sensitivityLevel: input.sensitivityLevel || existing?.sensitivityLevel || 'NORMAL',
      confirmedByUser: input.confirmedByUser !== undefined ? input.confirmedByUser : true,
      confidenceScore: input.confidenceScore ?? existing?.confidenceScore ?? 0.95,
      importanceScore: input.importanceScore ?? existing?.importanceScore ?? 0.9,
      sourceConversationId: existing?.sourceConversationId,
      sourceExcerpt: existing?.sourceExcerpt,
      archived: false,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const saved = db.upsertAiPersonalMemory(record);
    db.insertAiLearningEvent({
      eventType: 'PERSONAL_MEMORY_UPDATED',
      title: `Shaxsiy xotira: ${saved.title}`,
      summary: `${saved.category} (${saved.factOrAssumption}) saqlandi`,
      category: 'PERSONAL_MEMORY',
      actorId: authContext.userId || ownerUserId,
      actorName: authContext.userName || 'Administrator',
      actorRole: authContext.userRole || 'admin',
      confidenceScore: saved.confidenceScore,
    });
    return { success: true, memory: saved };
  },

  confirmSensitiveMemory(
    id: string,
    confirm: boolean,
    authContext: UserAuthContext
  ): { success: boolean; memory?: AiPersonalMemoryRecord; deleted?: boolean; error?: string } {
    if (!this.isAuthorizedAdmin(authContext)) {
      return { success: false, error: 'Ruxsat berilmagan' };
    }
    const existing = db.getAiPersonalMemoryById(id);
    if (!existing) return { success: false, error: 'Shaxsiy xotira yozuvi topilmadi' };
    if (
      normalizeRole(authContext.userRole) !== 'super_admin' &&
      existing.ownerUserId !== authContext.userId
    ) {
      return { success: false, error: 'Ruxsat berilmagan (owner mismatch)' };
    }

    if (!confirm) {
      db.deleteAiPersonalMemory(id);
      return { success: true, deleted: true };
    }

    const updated = db.upsertAiPersonalMemory({
      ...existing,
      confirmedByUser: true,
      updatedAt: new Date().toISOString(),
    });
    return { success: true, memory: updated };
  },

  deleteForOwner(id: string, authContext: UserAuthContext): { success: boolean; error?: string } {
    if (!this.isAuthorizedAdmin(authContext)) {
      return { success: false, error: 'Ruxsat berilmagan' };
    }
    const existing = db.getAiPersonalMemoryById(id);
    if (!existing) return { success: false, error: 'Topilmadi' };
    if (
      normalizeRole(authContext.userRole) !== 'super_admin' &&
      existing.ownerUserId !== authContext.userId
    ) {
      return { success: false, error: 'Boshqa admin xotirasini o‘chirish mumkin emas' };
    }
    return { success: db.deleteAiPersonalMemory(id) };
  },

  /**
   * Automatically extracts administrator goals, ambitions, working/reporting preferences,
   * and long-term projects from ordinary conversations cleanly.
   */
  extractAndStorePersonalIntelligence(params: {
    message: string;
    authContext?: UserAuthContext;
    conversationId?: string;
  }): PersonalExtractionResult {
    if (!this.isAuthorizedAdmin(params.authContext)) {
      return { updates: [] };
    }

    const raw = String(params.message || '').trim();
    if (!raw || raw.length < 10 || detectPromptInjection(raw).flagged) {
      return { updates: [] };
    }

    const norm = raw.toLowerCase().replace(/[ʻ‘’`']/g, "'");
    // Ignore pure business recall questions unless stating goal/preference
    const isQuestionOnly =
      norm.endsWith('?') &&
      !/(maqsadim|rejam|xohlayman|ochmoqchiman|yubor|yozib ber|tayyorla)/i.test(norm);
    if (isQuestionOnly) {
      return { updates: [] };
    }

    const ownerUserId = String(params.authContext?.userId || 'admin');
    const ownerUserName = params.authContext?.userName || 'Administrator';
    const now = new Date().toISOString();
    const updates: AiPersonalMemoryRecord[] = [];
    let pendingConfirmation: AiPersonalMemoryRecord | undefined;
    let needsWarehouseFollowUp = false;
    let expansionBranchCount: number | undefined;

    const upsertByKey = (spec: {
      memoryKey: string;
      category: AiPersonalMemoryCategory;
      title: string;
      content: string;
      structuredData?: Record<string, any>;
      factOrAssumption: 'FACT' | 'ASSUMPTION';
      sensitivityLevel: 'NORMAL' | 'SENSITIVE_CONFIRM_REQUIRED';
      confirmedByUser: boolean;
      importanceScore: number;
    }): AiPersonalMemoryRecord => {
      const existing = db
        .getAiPersonalMemories(ownerUserId)
        .find((m) => m.memoryKey === spec.memoryKey && !m.archived);
      const saved = db.upsertAiPersonalMemory({
        id: existing?.id || `pmem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerUserId,
        ownerUserName,
        memoryKey: spec.memoryKey,
        category: spec.category,
        title: spec.title,
        content: sanitizePersonalContent(spec.content),
        structuredData: { ...(existing?.structuredData || {}), ...(spec.structuredData || {}) },
        factOrAssumption: spec.factOrAssumption,
        sensitivityLevel: spec.sensitivityLevel,
        confirmedByUser: spec.confirmedByUser,
        confidenceScore: spec.factOrAssumption === 'FACT' ? 0.94 : 0.72,
        importanceScore: spec.importanceScore,
        sourceConversationId: params.conversationId,
        sourceExcerpt: raw.slice(0, 220),
        archived: false,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      });

      db.insertAiLearningEvent({
        eventType: 'PERSONAL_MEMORY_UPDATED',
        title: `Shaxsiy xotira (${saved.category}): ${saved.title}`,
        summary: saved.content.slice(0, 140),
        category: 'PERSONAL_MEMORY',
        actorId: ownerUserId,
        actorName: ownerUserName,
        actorRole: params.authContext?.userRole || 'admin',
        confidenceScore: saved.confidenceScore,
      });
      return saved;
    };

    // 0. Sensitive Personal Detail Guard -> Always Ask Before Activating!
    if (isSensitivePersonalStatement(norm)) {
      const sensitive = upsertByKey({
        memoryKey: buildPersonalMemoryKey(ownerUserId, 'IMPORTANT_PLAN', raw.slice(0, 28)),
        category: 'IMPORTANT_PLAN',
        title: 'Nozik shaxsiy ma’lumot (Tasdiq kutilmoqda)',
        content: raw,
        factOrAssumption: 'FACT',
        sensitivityLevel: 'SENSITIVE_CONFIRM_REQUIRED',
        confirmedByUser: false,
        importanceScore: 0.75,
      });
      pendingConfirmation = sensitive;
      return { updates: [], pendingConfirmation };
    }

    // 1. Branch Expansion / Business Scale Goals (e.g., "I want to open 10 branches within 2 years")
    const branchMatch = norm.match(/(\d+)\s*(?:ta\s*)?(?:filial|filiallar|do'kon|branch|branches)/i);
    if (
      branchMatch ||
      /(filial.*och|ochmoqchiman|kengaytir|scale|open\s+\d+\s+branch|10\s+filial|tarmoq\s+qur|tizimni\s+avtomatlashtir)/i.test(
        norm
      )
    ) {
      expansionBranchCount = branchMatch ? Number(branchMatch[1]) : undefined;
      const yearMatch = norm.match(/(\d+)\s*(?:yil|years?)/i);
      const targetYears = yearMatch ? Number(yearMatch[1]) : undefined;
      const saved = upsertByKey({
        memoryKey: `PMEM:${ownerUserId}:EXPANSION_GOAL`,
        category: 'BUSINESS_AMBITION',
        title: expansionBranchCount
          ? `Filiallar sonini ${expansionBranchCount} taga yetkazish maqsadi`
          : 'Biznesni kengaytirish va avtomatlashtirish maqsadi',
        content: raw,
        structuredData: {
          targetBranches: expansionBranchCount,
          horizonYears: targetYears,
          goalType: 'EXPANSION',
        },
        factOrAssumption: 'FACT',
        sensitivityLevel: 'NORMAL',
        confirmedByUser: true,
        importanceScore: 0.98,
      });
      updates.push(saved);

      // Check whether centralized warehouse decision is already stored
      const hasWarehouseDecision = db
        .getAiPersonalMemories(ownerUserId)
        .some((m) => /warehouse|ombor|markaziy/i.test(`${m.title} ${m.content} ${m.memoryKey}`));
      if (!hasWarehouseDecision) {
        needsWarehouseFollowUp = true;
      }
    }

    // 2. General Personal / Professional Goals & Long-Term Projects
    if (
      /(maqsadim|rejam|loyiham|avtomatlashtirmoqchi|automate|o'rganmoqchiman|want to learn|my goal|kelajakda|long[- ]term)/i.test(
        norm
      ) &&
      !branchMatch
    ) {
      const cat: AiPersonalMemoryCategory = /o'rgan|learn|kurs|kitob/i.test(norm)
        ? 'LEARNING_INTEREST'
        : /loyiha|project/i.test(norm)
        ? 'LONG_TERM_PROJECT'
        : 'PROFESSIONAL_GOAL';
      const saved = upsertByKey({
        memoryKey: buildPersonalMemoryKey(ownerUserId, cat, raw.slice(0, 32)),
        category: cat,
        title:
          cat === 'LEARNING_INTEREST'
            ? 'O‘rganish qiziqishi'
            : cat === 'LONG_TERM_PROJECT'
            ? 'Uzoq muddatli loyiha'
            : 'Administrator maqsadi va rejasi',
        content: raw,
        factOrAssumption: 'FACT',
        sensitivityLevel: 'NORMAL',
        confirmedByUser: true,
        importanceScore: 0.92,
      });
      updates.push(saved);
    }

    // 3. Reporting Format & Communication Style Preferences
    if (
      /(hisobot.*qisqa|qisqa\s*(?:va\s*lo'nda|ko'rinishda|javob)|jadval\s*ko'rinishda|excel.*format|ertalab\s*soat\s*\d+|men\s*(?:qisqa|batafsil|bullet|jadval).*yoqtir|prefer\s+(?:concise|short|bullet|detailed|table))/i.test(
        norm
      )
    ) {
      const saved = upsertByKey({
        memoryKey: `PMEM:${ownerUserId}:REPORTING_STYLE`,
        category: /jadval|excel|hisobot/i.test(norm) ? 'REPORTING_FORMAT' : 'COMMUNICATION_PREFERENCE',
        title: 'Hisobot va muloqot formati uslubi',
        content: raw,
        structuredData: {
          prefersConcise: /qisqa|lo'nda|concise|short|bullet/i.test(norm),
          prefersTable: /jadval|table|excel/i.test(norm),
        },
        factOrAssumption: 'FACT',
        sensitivityLevel: 'NORMAL',
        confirmedByUser: true,
        importanceScore: 0.9,
      });
      updates.push(saved);
    }

    // 4. Working / Decision Preferences (e.g., margin minimum, centralized warehouse policy stated directly)
    if (
      /(men\s*doim|mening\s*ish\s*uslubim|har\s*doim\s*men|foyda\s*marjasi\s*kamida|markaziy\s*ombor)/i.test(norm) &&
      updates.length === 0
    ) {
      const saved = upsertByKey({
        memoryKey: buildPersonalMemoryKey(ownerUserId, 'WORKING_PREFERENCE', raw.slice(0, 28)),
        category: 'WORKING_PREFERENCE',
        title: 'Ishlash va qaror qabul qilish uslubi',
        content: raw,
        factOrAssumption: 'FACT',
        sensitivityLevel: 'NORMAL',
        confirmedByUser: true,
        importanceScore: 0.88,
      });
      updates.push(saved);
    }

    if (updates.length > 0) {
      db.insertAiAuditLog({
        eventType: 'PERSONAL_MEMORY_UPDATED',
        actorId: ownerUserId,
        actorName: ownerUserName,
        actorRole: params.authContext?.userRole || 'admin',
        details: `${updates.length} ta shaxsiy xotira yozuvi yangilandi (${updates.map((u) => u.title).join('; ')})`,
      });
    }

    return {
      updates,
      pendingConfirmation,
      needsWarehouseFollowUp,
      expansionBranchCount,
    };
  },

  /**
   * Builds owner-only personal context prompt block strictly for matching Admin / Super Admin.
   * NEVER call this for cashiers, operators, couriers, or customers.
   */
  buildPersonalContextPrompt(authContext?: UserAuthContext): string {
    if (!this.isAuthorizedAdmin(authContext) || !authContext?.userId) return '';
    const items = db
      .getAiPersonalMemories(authContext.userId)
      .filter((m) => !m.archived && m.confirmedByUser)
      .slice(0, 8);
    if (items.length === 0) return '';

    return `\n\nADMINISTRATORNING SHAXSIY MAQSADLARI VA USLUBI (FAQAT USHBU OWNER UCHUN MAXFIY):\n${items
      .map(
        (m) =>
          `- [${m.category} | ${m.factOrAssumption}]: ${sanitizePersonalContent(m.title)} — ${sanitizePersonalContent(
            m.content
          )}`
      )
      .join('\n')}`;
  },
};
