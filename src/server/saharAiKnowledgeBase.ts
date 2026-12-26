import { db } from '../services/database';
import { saharAiMemoryEngine } from './saharAiMemoryEngine';
import type { AiKnowledgeCategory, AiKnowledgeDocument, AiKnowledgeItem } from './saharAiTypes';

function toLegacyCategory(cat: AiKnowledgeCategory): AiKnowledgeDocument['category'] {
  switch (cat) {
    case 'BUSINESS_KNOWLEDGE':
    case 'PRICING_KNOWLEDGE':
      return 'FINANCE';
    case 'PRODUCT_KNOWLEDGE':
    case 'SUPPLIER_KNOWLEDGE':
      return 'INVENTORY';
    case 'OPERATIONAL_RULE':
      return 'POLICY';
    default:
      return 'CUSTOM';
  }
}

function fromLegacyCategory(cat: AiKnowledgeDocument['category']): AiKnowledgeCategory {
  switch (cat) {
    case 'FINANCE':
      return 'BUSINESS_KNOWLEDGE';
    case 'INVENTORY':
      return 'PRODUCT_KNOWLEDGE';
    case 'POS':
    case 'POLICY':
      return 'OPERATIONAL_RULE';
    case 'MARKETING':
      return 'BUSINESS_KNOWLEDGE';
    default:
      return 'ADMIN_INSTRUCTION';
  }
}

function itemToLegacyDoc(item: AiKnowledgeItem): AiKnowledgeDocument {
  return {
    id: item.id,
    title: item.title,
    category: toLegacyCategory(item.category),
    content: item.content,
    tags: item.tags || [],
    isActive: item.isActive && !item.archived,
    isSystem: item.isSystem,
    updatedBy: item.updatedByName || 'system',
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/**
 * Legacy-compatible facade bridging /api/ai/knowledge onto saharAiMemoryEngine.
 */
export const saharAiKnowledgeBase = {
  ensureSeeded(): void {
    saharAiMemoryEngine.ensureInitialized();
  },

  listDocuments(includeInactive = false): AiKnowledgeDocument[] {
    this.ensureSeeded();
    const items = saharAiMemoryEngine.listKnowledgeItems({ includeArchived: includeInactive });
    return (includeInactive ? items : items.filter((i) => i.isActive && !i.archived)).map(itemToLegacyDoc);
  },

  upsertDocument(input: {
    id?: string;
    title: string;
    category: AiKnowledgeDocument['category'];
    content: string;
    tags?: string[];
    isActive?: boolean;
    updatedBy: string;
  }): AiKnowledgeDocument {
    this.ensureSeeded();
    const existing = input.id ? db.getAiKnowledgeItemById(input.id) : undefined;
    const key = existing?.knowledgeKey || `MANUAL:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const res = saharAiMemoryEngine.createOrUpdateKnowledgeItem({
      id: existing?.id,
      knowledgeKey: key,
      title: input.title,
      content: input.content,
      category: existing?.category || fromLegacyCategory(input.category),
      tags: input.tags || existing?.tags || [],
      isActive: input.isActive !== false,
      sourceType: 'MANUAL_ENTRY',
      reason: 'Bilimlar bazasi orqali saqlandi',
      actorContext: { userId: input.updatedBy, userName: input.updatedBy, userRole: 'admin' },
    });
    return itemToLegacyDoc(res.item);
  },

  deleteDocument(id: string): boolean {
    const res = saharAiMemoryEngine.deleteKnowledgeItem(id);
    if (res.success) return true;
    return db.deleteAiKnowledgeDocument(id);
  },

  searchRelevant(query: string, limit = 3): AiKnowledgeDocument[] {
    const docs = this.listDocuments(false);
    const q = (query || '').toLowerCase();
    if (!q) return docs.slice(0, limit);

    const scored = docs.map((d) => {
      let score = 0;
      const hay = `${d.title} ${d.content}`.toLowerCase();
      for (const tag of d.tags || []) {
        if (q.includes(tag)) score += 3;
      }
      for (const word of q.split(/\s+/).filter((w) => w.length >= 4)) {
        if (hay.includes(word)) score += 1;
      }
      return { doc: d, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.doc);
  },
};
