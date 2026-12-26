import crypto from 'node:crypto';
import type { DatabaseManager } from '../../db/index.js';
import { auditLogs } from '../../db/schema.js';
import { ServiceUnavailableError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { redactMcpSecrets } from '../mcp/audit.js';

export type KnowledgeAuditOutcome = 'allowed' | 'denied' | 'error' | 'approved' | 'rejected';

export interface KnowledgeAuditEvent {
  actorUserId: string | null;
  actorRole: string | null;
  tenantId: string;
  eventType: string;
  resourceType: string;
  resourceId: string | null;
  outcome: KnowledgeAuditOutcome;
  requestId?: string | null;
  details?: Record<string, unknown>;
}

export type KnowledgeAuditSink = (event: KnowledgeAuditEvent) => Promise<void>;

function isUuid(value?: string | null): boolean {
  return Boolean(
    value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export interface KnowledgeAuditEntry {
  id: string;
  eventType: string;
  actorUserId: string | null;
  actorRole: string | null;
  tenantId: string;
  resourceType: string;
  resourceId: string | null;
  outcome: KnowledgeAuditOutcome;
  requestId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

/**
 * Layer L2 fail-closed mandatory audit logger for the Knowledge Base Engine.
 * Redacts secrets recursively before persisting to `audit_logs`.
 * Throws HTTP 503 if audit storage fails so sensitive mutations never bypass audit.
 */
export class KnowledgeAuditService {
  private readonly dbManager: DatabaseManager;
  private readonly strictMode: boolean;
  private readonly auditSink?: KnowledgeAuditSink;
  private readonly devEntries: KnowledgeAuditEntry[] = [];

  constructor(deps: {
    dbManager: DatabaseManager;
    strictMode: boolean;
    auditSink?: KnowledgeAuditSink;
  }) {
    this.dbManager = deps.dbManager;
    this.strictMode = deps.strictMode;
    this.auditSink = deps.auditSink;
  }

  public async recordMandatoryAudit(event: KnowledgeAuditEvent): Promise<void> {
    const redactedDetails = redactMcpSecrets({
      ...(event.details ?? {}),
      tenantId: event.tenantId,
      ...(event.actorUserId && !isUuid(event.actorUserId)
        ? { actorExternalId: event.actorUserId }
        : {}),
    }) as Record<string, unknown>;

    const normalizedEvent: KnowledgeAuditEvent = {
      ...event,
      details: redactedDetails,
    };

    try {
      if (this.auditSink) {
        await this.auditSink(normalizedEvent);
        return;
      }

      if (this.dbManager.isConfigured()) {
        await this.dbManager
          .getDb()
          .insert(auditLogs)
          .values({
            actorUserId: isUuid(event.actorUserId) ? event.actorUserId : null,
            actorRole: event.actorRole,
            eventType: event.eventType,
            resourceType: event.resourceType,
            resourceId: event.resourceId,
            outcome: event.outcome,
            requestId: event.requestId ?? null,
            details: redactedDetails,
          });
        return;
      }

      if (this.strictMode) {
        throw new ServiceUnavailableError(
          'PostgreSQL audit store is required in staging/production.'
        );
      }

      this.devEntries.push({
        id: crypto.randomUUID(),
        eventType: event.eventType,
        actorUserId: event.actorUserId,
        actorRole: event.actorRole,
        tenantId: event.tenantId,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        outcome: event.outcome,
        requestId: event.requestId ?? null,
        details: redactedDetails,
        createdAt: new Date().toISOString(),
      });
      if (this.devEntries.length > 2000) {
        this.devEntries.splice(0, this.devEntries.length - 2000);
      }
    } catch (err) {
      logger.error('knowledge_mandatory_audit_failed', {
        eventType: event.eventType,
        resourceType: event.resourceType,
        error: err instanceof Error ? err.message : 'Unknown audit failure',
      });
      if (err instanceof ServiceUnavailableError) {
        throw err;
      }
      throw new ServiceUnavailableError(
        'Mandatory audit logging failed. Knowledge operation aborted.'
      );
    }
  }

  public getDevEntries(): KnowledgeAuditEntry[] {
    return [...this.devEntries];
  }
}
