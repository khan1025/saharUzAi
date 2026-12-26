import crypto from 'node:crypto';
import type { KnowledgeVisibility, PlatformRole } from '@sahar-ai/contracts';
import { ForbiddenError, ValidationError } from '../../lib/errors.js';
import type { KnowledgeAuditService, KnowledgeBaseRegistry } from '../knowledge/index.js';
import type { KnowledgeActorContext } from '../knowledge/store.js';

export const MAX_RAG_QUERY_LENGTH = 2000;
export const MAX_RAG_TOP_K = 20;
export const MAX_RAG_TOKEN_BUDGET = 12_000;
export const MIN_RAG_TOKEN_BUDGET = 256;

export interface RagActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId: string | null;
}

export interface PlannedRagQuery {
  normalizedQuery: string;
  querySha256: string;
  tokens: string[];
  requestedKbIds: string[];
  allowedKbIds: string[];
  aclMs: number;
}

/**
 * Normalizes multilingual (UZ/RU/EN) user queries: strips control characters,
 * collapses whitespace, enforces length bounds, and computes a privacy-safe SHA-256.
 */
export function normalizeRagQuery(rawQuery: string): {
  normalizedQuery: string;
  querySha256: string;
  tokens: string[];
} {
  if (typeof rawQuery !== 'string') {
    throw new ValidationError('Query must be a string.');
  }
  const stripped = rawQuery
    // Strip ASCII control chars except whitespace
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length < 2) {
    throw new ValidationError('Query must contain at least 2 non-whitespace characters.');
  }
  if (stripped.length > MAX_RAG_QUERY_LENGTH) {
    throw new ValidationError(`Query exceeds maximum allowed length (${MAX_RAG_QUERY_LENGTH} chars).`);
  }

  const querySha256 = crypto.createHash('sha256').update(stripped, 'utf8').digest('hex');

  // Unicode letter/number tokenization works uniformly across Uzbek (Latin/Cyrillic), Russian, and English.
  const rawTokens = stripped.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const tok of rawTokens) {
    if (tok.length < 2) continue;
    if (!seen.has(tok)) {
      seen.add(tok);
      tokens.push(tok);
    }
    if (tokens.length >= 64) break;
  }

  return { normalizedQuery: stripped, querySha256, tokens };
}

/**
 * Enforces document-level visibility & role ACL in addition to KB-level ACL.
 */
export function isDocumentVisibleToActor(
  actor: RagActorContext,
  doc: {
    ownerId: string;
    visibility: KnowledgeVisibility | string;
    allowedRoles: string[];
  }
): boolean {
  if (actor.role === 'SUPER_ADMIN' || actor.role === 'ADMIN') return true;
  if (doc.ownerId === actor.userId) return true;
  if (doc.visibility === 'tenant' || doc.visibility === 'team') return true;
  if (doc.visibility === 'role_restricted') {
    return doc.allowedRoles.includes(actor.role);
  }
  return false;
}

/**
 * Resolves and authorizes target Knowledge Base IDs strictly BEFORE any retrieval query executes.
 * - Fails closed with 403 + mandatory audit if caller explicitly requests an unauthorized or foreign-tenant KB.
 * - When `requestedKbIds` is omitted/empty, returns only unarchived KBs the caller can read in their tenant.
 */
export class RagQueryPlanner {
  private readonly kbRegistry: KnowledgeBaseRegistry;
  private readonly audit: KnowledgeAuditService;

  constructor(deps: {
    kbRegistry: KnowledgeBaseRegistry;
    audit: KnowledgeAuditService;
  }) {
    this.kbRegistry = deps.kbRegistry;
    this.audit = deps.audit;
  }

  public async resolveAllowedKbIds(
    actor: RagActorContext,
    requestedKbIds?: string[]
  ): Promise<{ requested: string[]; allowed: string[]; aclMs: number }> {
    const started = Date.now();
    const kbActor: KnowledgeActorContext = {
      userId: actor.userId,
      role: actor.role,
      tenantId: actor.tenantId,
      isAgentActor: actor.isAgentActor,
      requestId: actor.requestId,
    };

    const uniqueRequested = Array.from(
      new Set((requestedKbIds ?? []).map((id) => id.trim()).filter(Boolean))
    );

    if (uniqueRequested.length > 0) {
      const allowed: string[] = [];
      for (const kbId of uniqueRequested) {
        try {
          const kb = await this.kbRegistry.requireAccess(kbActor, kbId, 'reader');
          if (!kb.archivedAt) {
            allowed.push(kb.id);
          }
        } catch (err) {
          await this.audit.recordMandatoryAudit({
            actorUserId: actor.userId,
            actorRole: actor.role,
            tenantId: actor.tenantId,
            eventType: 'rag.access_denied',
            resourceType: 'knowledge_base',
            resourceId: kbId,
            outcome: 'denied',
            requestId: actor.requestId,
            details: { reason: err instanceof Error ? err.message : 'Unauthorized KB' },
          });
          throw new ForbiddenError('Access denied to requested knowledge base.');
        }
      }
      return {
        requested: uniqueRequested,
        allowed,
        aclMs: Date.now() - started,
      };
    }

    const accessible = await this.kbRegistry.listBases(kbActor, false);
    return {
      requested: [],
      allowed: accessible.filter((kb) => !kb.archivedAt).map((kb) => kb.id),
      aclMs: Date.now() - started,
    };
  }

  public async plan(
    actor: RagActorContext,
    rawQuery: string,
    requestedKbIds?: string[]
  ): Promise<PlannedRagQuery> {
    const { normalizedQuery, querySha256, tokens } = normalizeRagQuery(rawQuery);
    const { requested, allowed, aclMs } = await this.resolveAllowedKbIds(actor, requestedKbIds);

    return {
      normalizedQuery,
      querySha256,
      tokens,
      requestedKbIds: requested,
      allowedKbIds: allowed,
      aclMs,
    };
  }
}
