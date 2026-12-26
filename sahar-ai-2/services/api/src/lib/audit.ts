import type { DatabaseManager } from '../db/index.js';
import { auditLogs } from '../db/schema.js';
import { logger } from './logger.js';

export interface AuditEventInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  eventType: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: 'allowed' | 'denied' | 'error' | 'approved' | 'rejected';
  ipAddress?: string | null;
  requestId?: string | null;
  details?: Record<string, unknown>;
}

/**
 * Append-only audit writer. Always emits a structured log line as well so
 * security-relevant events are preserved even if PostgreSQL is offline.
 */
export async function recordAuditEvent(
  dbManager: DatabaseManager | null,
  event: AuditEventInput
): Promise<void> {
  logger.info('audit_event', {
    eventType: event.eventType,
    resourceType: event.resourceType,
    resourceId: event.resourceId ?? null,
    outcome: event.outcome,
    actorRole: event.actorRole ?? null,
    requestId: event.requestId ?? null,
  });

  if (!dbManager || !dbManager.isConfigured()) return;

  try {
    await dbManager.getDb().insert(auditLogs).values({
      actorUserId: event.actorUserId ?? null,
      actorRole: event.actorRole ?? null,
      eventType: event.eventType,
      resourceType: event.resourceType,
      resourceId: event.resourceId ?? null,
      outcome: event.outcome,
      ipAddress: event.ipAddress ?? null,
      requestId: event.requestId ?? null,
      details: event.details ?? {},
    });
  } catch (err) {
    logger.warn('Audit DB write deferred (DB unavailable)', {
      eventType: event.eventType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
