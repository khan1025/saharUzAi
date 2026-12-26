import type {
  KnowledgeBaseMembershipRecord,
  KnowledgeBaseRecord,
  KnowledgeBaseStats,
  KnowledgeMembershipLevel,
  KnowledgeMembershipSubjectType,
  KnowledgeVisibility,
} from '@sahar-ai/contracts';
import { ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors.js';
import { REQUIRED_EMBEDDING_DIMENSIONS } from '../memory/embeddingProvider.js';
import type { KnowledgeAuditService } from './audit.js';
import type { KnowledgeActorContext, KnowledgeStore } from './store.js';

const SLUG_RE = /^[a-z0-9][a-z0-9\-_]{1,62}[a-z0-9]$/;
const LEVEL_RANK: Record<KnowledgeMembershipLevel, number> = {
  reader: 1,
  editor: 2,
  manager: 3,
};

/**
 * Layer L2 Knowledge Base Registry & ACL service.
 * Enforces tenant isolation, owner/role/membership access control, and fail-closed mandatory audits.
 */
export class KnowledgeBaseRegistry {
  private readonly store: KnowledgeStore;
  private readonly audit: KnowledgeAuditService;

  constructor(deps: { store: KnowledgeStore; audit: KnowledgeAuditService }) {
    this.store = deps.store;
    this.audit = deps.audit;
  }

  public async resolveEffectiveLevel(
    actor: KnowledgeActorContext,
    kb: KnowledgeBaseRecord
  ): Promise<KnowledgeMembershipLevel | null> {
    if (kb.tenantId !== actor.tenantId) {
      return null;
    }
    if (actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN') {
      return 'manager';
    }
    if (kb.ownerUserId === actor.userId) {
      return 'manager';
    }

    const memberships = await this.store.listMemberships(actor.tenantId, kb.id);
    let best: KnowledgeMembershipLevel | null = null;
    for (const m of memberships) {
      const matched =
        (m.subjectType === 'user' && m.subjectId === actor.userId) ||
        (m.subjectType === 'role' && m.subjectId === actor.role);
      if (matched && (!best || LEVEL_RANK[m.permissionLevel] > LEVEL_RANK[best])) {
        best = m.permissionLevel;
      }
    }
    if (best) return best;

    if (kb.visibility === 'tenant') return 'reader';
    if (kb.visibility === 'role_restricted' && kb.allowedRoles.includes(actor.role)) {
      return 'reader';
    }
    return null;
  }

  public async requireAccess(
    actor: KnowledgeActorContext,
    kbId: string,
    requiredLevel: KnowledgeMembershipLevel
  ): Promise<KnowledgeBaseRecord> {
    const kb = await this.store.findBaseById(actor.tenantId, kbId);
    if (!kb) {
      throw new NotFoundError('Knowledge base not found');
    }
    const level = await this.resolveEffectiveLevel(actor, kb);
    if (!level || LEVEL_RANK[level] < LEVEL_RANK[requiredLevel]) {
      await this.audit.recordMandatoryAudit({
        actorUserId: actor.userId,
        actorRole: actor.role,
        tenantId: actor.tenantId,
        eventType: 'knowledge.base.access_denied',
        resourceType: 'knowledge_base',
        resourceId: kb.id,
        outcome: 'denied',
        requestId: actor.requestId,
        details: { requiredLevel, actualLevel: level ?? 'none' },
      });
      throw new ForbiddenError(`Insufficient knowledge base permissions (requires ${requiredLevel}).`);
    }
    return kb;
  }

  public async createBase(
    actor: KnowledgeActorContext,
    input: {
      slug: string;
      name: string;
      description?: string;
      visibility?: KnowledgeVisibility;
      allowedRoles?: string[];
      chunkSizeTokens?: number;
      chunkOverlapTokens?: number;
      retentionDays?: number | null;
      embeddingModel?: string;
    }
  ): Promise<KnowledgeBaseRecord> {
    const slug = input.slug.trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new ValidationError('Slug must be 3–64 lowercase chars [a-z0-9-_].');
    }
    const chunkSizeTokens = input.chunkSizeTokens ?? 512;
    const chunkOverlapTokens = input.chunkOverlapTokens ?? 64;
    if (chunkSizeTokens < 128 || chunkSizeTokens > 2048) {
      throw new ValidationError('chunkSizeTokens must be between 128 and 2048.');
    }
    if (chunkOverlapTokens < 0 || chunkOverlapTokens >= chunkSizeTokens) {
      throw new ValidationError('chunkOverlapTokens must be >= 0 and less than chunkSizeTokens.');
    }
    if (input.retentionDays !== undefined && input.retentionDays !== null && input.retentionDays < 1) {
      throw new ValidationError('retentionDays must be >= 1 when set.');
    }

    const kb = await this.store.createBase({
      tenantId: actor.tenantId,
      slug,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      visibility: input.visibility ?? 'private',
      allowedRoles: input.allowedRoles ?? [],
      embeddingModel: input.embeddingModel?.trim() || 'gemini-embedding-001',
      embeddingDimensions: REQUIRED_EMBEDDING_DIMENSIONS,
      chunkSizeTokens,
      chunkOverlapTokens,
      retentionDays: input.retentionDays ?? null,
      ownerUserId: actor.userId,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.base.created',
      resourceType: 'knowledge_base',
      resourceId: kb.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { slug: kb.slug, visibility: kb.visibility, embeddingModel: kb.embeddingModel },
    });
    return kb;
  }

  public async listBases(
    actor: KnowledgeActorContext,
    includeArchived = false
  ): Promise<Array<KnowledgeBaseRecord & { stats: KnowledgeBaseStats }>> {
    const all = await this.store.listBases(actor.tenantId, includeArchived);
    const accessible: Array<KnowledgeBaseRecord & { stats: KnowledgeBaseStats }> = [];
    for (const kb of all) {
      const level = await this.resolveEffectiveLevel(actor, kb);
      if (level) {
        const stats = await this.store.getBaseStats(actor.tenantId, kb.id);
        accessible.push({ ...kb, stats });
      }
    }
    return accessible;
  }

  public async getBaseDetail(
    actor: KnowledgeActorContext,
    kbId: string
  ): Promise<{
    base: KnowledgeBaseRecord;
    stats: KnowledgeBaseStats;
    effectivePermission: KnowledgeMembershipLevel;
  }> {
    const base = await this.requireAccess(actor, kbId, 'reader');
    const level = (await this.resolveEffectiveLevel(actor, base))!;
    const stats = await this.store.getBaseStats(actor.tenantId, base.id);
    return { base, stats, effectivePermission: level };
  }

  public async updateBase(
    actor: KnowledgeActorContext,
    kbId: string,
    patch: {
      name?: string;
      description?: string;
      visibility?: KnowledgeVisibility;
      allowedRoles?: string[];
      chunkSizeTokens?: number;
      chunkOverlapTokens?: number;
      retentionDays?: number | null;
    }
  ): Promise<KnowledgeBaseRecord> {
    const current = await this.requireAccess(actor, kbId, 'manager');
    const nextSize = patch.chunkSizeTokens ?? current.chunkSizeTokens;
    const nextOverlap = patch.chunkOverlapTokens ?? current.chunkOverlapTokens;
    if (nextSize < 128 || nextSize > 2048) {
      throw new ValidationError('chunkSizeTokens must be between 128 and 2048.');
    }
    if (nextOverlap < 0 || nextOverlap >= nextSize) {
      throw new ValidationError('chunkOverlapTokens must be >= 0 and less than chunkSizeTokens.');
    }
    if (patch.retentionDays !== undefined && patch.retentionDays !== null && patch.retentionDays < 1) {
      throw new ValidationError('retentionDays must be >= 1 when set.');
    }

    const updated = await this.store.updateBase(actor.tenantId, kbId, {
      name: patch.name?.trim(),
      description: patch.description?.trim(),
      visibility: patch.visibility,
      allowedRoles: patch.allowedRoles,
      chunkSizeTokens: patch.chunkSizeTokens,
      chunkOverlapTokens: patch.chunkOverlapTokens,
      retentionDays: patch.retentionDays,
    });

    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.base.updated',
      resourceType: 'knowledge_base',
      resourceId: updated.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { changedFields: Object.keys(patch) },
    });
    return updated;
  }

  public async archiveBase(
    actor: KnowledgeActorContext,
    kbId: string
  ): Promise<KnowledgeBaseRecord> {
    await this.requireAccess(actor, kbId, 'manager');
    const archived = await this.store.updateBase(actor.tenantId, kbId, {
      archivedAt: new Date(),
    });
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.base.archived',
      resourceType: 'knowledge_base',
      resourceId: archived.id,
      outcome: 'allowed',
      requestId: actor.requestId,
    });
    return archived;
  }

  public async listMemberships(
    actor: KnowledgeActorContext,
    kbId: string
  ): Promise<KnowledgeBaseMembershipRecord[]> {
    await this.requireAccess(actor, kbId, 'manager');
    return this.store.listMemberships(actor.tenantId, kbId);
  }

  public async upsertMembership(
    actor: KnowledgeActorContext,
    kbId: string,
    input: {
      subjectType: KnowledgeMembershipSubjectType;
      subjectId: string;
      permissionLevel: KnowledgeMembershipLevel;
    }
  ): Promise<KnowledgeBaseMembershipRecord> {
    await this.requireAccess(actor, kbId, 'manager');
    const membership = await this.store.upsertMembership({
      tenantId: actor.tenantId,
      kbId,
      subjectType: input.subjectType,
      subjectId: input.subjectId.trim(),
      permissionLevel: input.permissionLevel,
      grantedByUserId: actor.userId,
    });
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.membership.upserted',
      resourceType: 'knowledge_base',
      resourceId: kbId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        subjectType: membership.subjectType,
        subjectId: membership.subjectId,
        permissionLevel: membership.permissionLevel,
      },
    });
    return membership;
  }

  public async removeMembership(
    actor: KnowledgeActorContext,
    kbId: string,
    membershipId: string
  ): Promise<void> {
    await this.requireAccess(actor, kbId, 'manager');
    const removed = await this.store.deleteMembership(actor.tenantId, kbId, membershipId);
    if (!removed) throw new NotFoundError('Knowledge base membership not found');
    await this.audit.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'knowledge.membership.removed',
      resourceType: 'knowledge_base',
      resourceId: kbId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { membershipId },
    });
  }
}
