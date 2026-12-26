import crypto from 'node:crypto';
import { and, desc, eq, lte } from 'drizzle-orm';
import type {
  AgentScheduleOverlapPolicy,
  AgentScheduleRecord,
  PlatformRole,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { automations } from '../../db/schema.js';
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import { redactMcpSecrets } from '../mcp/audit.js';
import type { AgentAuditService } from './audit.js';
import type { AgentCoordinator } from './coordination.js';

/**
 * Safe minimal cron/interval schedule calculator (zero eval, zero shell).
 * Supported formats:
 * - "@hourly", "@daily", "@weekly"
 * - "every:<N>m" (min 5m, max 1440m) or "every:<N>h" (min 1h, max 168h)
 * - 5-field numeric cron with step/wildcard on minute/hour (e.g. "0 9 * * *" or every-N-minute step)
 */
export function computeNextRunAt(expr: string, fromDate = new Date()): Date {
  const trimmed = expr.trim().toLowerCase();
  if (trimmed === '@hourly') {
    return new Date(fromDate.getTime() + 60 * 60 * 1000);
  }
  if (trimmed === '@daily') {
    return new Date(fromDate.getTime() + 24 * 60 * 60 * 1000);
  }
  if (trimmed === '@weekly') {
    return new Date(fromDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  }

  const everyMin = /^every:(\d{1,4})m$/.exec(trimmed);
  if (everyMin) {
    const mins = Number(everyMin[1]);
    if (mins < 5 || mins > 1440) {
      throw new ValidationError('Interval minutes must be between 5 and 1440');
    }
    return new Date(fromDate.getTime() + mins * 60 * 1000);
  }

  const everyHour = /^every:(\d{1,3})h$/.exec(trimmed);
  if (everyHour) {
    const hrs = Number(everyHour[1]);
    if (hrs < 1 || hrs > 168) {
      throw new ValidationError('Interval hours must be between 1 and 168');
    }
    return new Date(fromDate.getTime() + hrs * 60 * 60 * 1000);
  }

  const cronParts = trimmed.split(/\s+/);
  if (cronParts.length === 5) {
    const [minField, hourField] = cronParts;
    const stepMin = /^\*\/(\d{1,2})$/.exec(minField ?? '');
    if (stepMin) {
      const step = Number(stepMin[1]);
      if (step < 5 || step > 59) {
        throw new ValidationError('Cron minute step must be between 5 and 59');
      }
      return new Date(fromDate.getTime() + step * 60 * 1000);
    }
    if (/^\d{1,2}$/.test(minField ?? '') && /^\d{1,2}$/.test(hourField ?? '')) {
      const minute = Number(minField);
      const hour = Number(hourField);
      if (minute < 0 || minute > 59 || hour < 0 || hour > 23) {
        throw new ValidationError('Invalid cron hour/minute value');
      }
      const next = new Date(fromDate.getTime());
      next.setUTCSeconds(0, 0);
      next.setUTCHours(hour, minute, 0, 0);
      if (next.getTime() <= fromDate.getTime()) {
        next.setUTCDate(next.getUTCDate() + 1);
      }
      return next;
    }
    if (minField === '0' && hourField === '*') {
      const next = new Date(fromDate.getTime());
      next.setUTCMinutes(0, 0, 0);
      next.setUTCHours(next.getUTCHours() + 1);
      return next;
    }
  }

  throw new ValidationError(
    'Unsupported schedule expression. Use @hourly, @daily, @weekly, every:<N>m, every:<N>h, "0 9 * * *", or "*/15 * * * *"'
  );
}

/**
 * Scheduled Task Framework extending Phase 1 `automations`.
 * Uses Redis distributed lock + idempotency window so multiple replicas
 * NEVER double-fire the same scheduled task.
 * Schedules default to disabled (`isEnabled: false`) and `requiresApproval: true`.
 */
export class AgentSchedulerService {
  private readonly dbManager: DatabaseManager | null;
  private readonly coordinator: AgentCoordinator;
  private readonly auditService: AgentAuditService;
  private readonly schedulerEnabled: boolean;
  private readonly strictMode: boolean;
  private readonly devSchedules = new Map<string, AgentScheduleRecord>();
  private loopTimer: NodeJS.Timeout | null = null;
  private loopTickInFlight = false;

  constructor(deps: {
    dbManager: DatabaseManager | null;
    coordinator: AgentCoordinator;
    auditService: AgentAuditService;
    schedulerEnabled: boolean;
    strictMode: boolean;
  }) {
    this.dbManager = deps.dbManager;
    this.coordinator = deps.coordinator;
    this.auditService = deps.auditService;
    this.schedulerEnabled = deps.schedulerEnabled;
    this.strictMode = deps.strictMode;
  }

  public isEnabled(): boolean {
    return this.schedulerEnabled;
  }

  public async createSchedule(input: {
    tenantId: string;
    ownerId: string;
    ownerRole: PlatformRole;
    agentDefinitionId?: string | null;
    name: string;
    cronExpression: string;
    timezone?: string;
    goal: string;
    overlapPolicy?: AgentScheduleOverlapPolicy;
    maxConcurrentRuns?: number;
    requestId?: string | null;
  }): Promise<AgentScheduleRecord> {
    const nextRunAt = computeNextRunAt(input.cronExpression);
    const maxConcurrentRuns = Math.min(Math.max(1, input.maxConcurrentRuns ?? 1), 10);
    const overlapPolicy: AgentScheduleOverlapPolicy = input.overlapPolicy ?? 'skip';
    const safeGoal = redactMcpSecrets(input.goal.trim());
    const triggerConfig = { goal: safeGoal };

    if (this.dbManager?.isConfigured()) {
      try {
        const [row] = await this.dbManager
          .getDb()
          .insert(automations)
          .values({
            tenantId: input.tenantId,
            ownerId: input.ownerId,
            agentDefinitionId: input.agentDefinitionId ?? null,
            name: input.name.trim(),
            triggerType: 'schedule',
            cronExpression: input.cronExpression.trim(),
            timezone: (input.timezone ?? 'UTC').trim(),
            triggerConfig,
            workflowSteps: [],
            // Safe defaults: disabled and requires human approval
            requiresApproval: true,
            isEnabled: false,
            maxConcurrentRuns,
            overlapPolicy,
            nextRunAt,
          })
          .returning();
        if (!row) throw new Error('automations insert returned no row');
        const rec = mapScheduleRow(row);
        await this.auditService.recordMandatoryAudit({
          actorUserId: input.ownerId,
          actorRole: input.ownerRole,
          tenantId: input.tenantId,
          eventType: 'agent.schedule_created',
          resourceType: 'automation',
          resourceId: rec.id,
          outcome: 'allowed',
          requestId: input.requestId,
          details: { cronExpression: rec.cronExpression, isEnabled: false },
        });
        return rec;
      } catch (err) {
        if (err instanceof ServiceUnavailableError) throw err;
        throw new ServiceUnavailableError('Failed to persist schedule');
      }
    }

    if (this.strictMode) {
      throw new ServiceUnavailableError('PostgreSQL is required for scheduled agent tasks');
    }

    const now = new Date().toISOString();
    const rec: AgentScheduleRecord = {
      id: crypto.randomUUID(),
      tenantId: input.tenantId,
      ownerId: input.ownerId,
      agentDefinitionId: input.agentDefinitionId ?? null,
      name: input.name.trim(),
      triggerType: 'schedule',
      cronExpression: input.cronExpression.trim(),
      timezone: (input.timezone ?? 'UTC').trim(),
      triggerConfig,
      workflowSteps: [],
      requiresApproval: true,
      isEnabled: false,
      maxConcurrentRuns,
      overlapPolicy,
      nextRunAt: nextRunAt.toISOString(),
      lastRunAt: null,
      lastRunId: null,
      lastErrorRedacted: null,
      createdAt: now,
      updatedAt: now,
    };
    this.devSchedules.set(rec.id, rec);
    await this.auditService.recordMandatoryAudit({
      actorUserId: input.ownerId,
      actorRole: input.ownerRole,
      tenantId: input.tenantId,
      eventType: 'agent.schedule_created',
      resourceType: 'automation',
      resourceId: rec.id,
      outcome: 'allowed',
      requestId: input.requestId,
      details: { cronExpression: rec.cronExpression, isEnabled: false },
    });
    return rec;
  }

  public async listSchedules(tenantId: string): Promise<AgentScheduleRecord[]> {
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(automations)
        .where(eq(automations.tenantId, tenantId))
        .orderBy(desc(automations.updatedAt));
      return rows.map(mapScheduleRow);
    }
    return Array.from(this.devSchedules.values())
      .filter((s) => s.tenantId === tenantId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public async getSchedule(scheduleId: string, tenantId: string): Promise<AgentScheduleRecord> {
    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(automations)
        .where(eq(automations.id, scheduleId))
        .limit(1);
      if (!row) throw new NotFoundError('Schedule not found');
      if (row.tenantId !== tenantId) {
        throw new ForbiddenError('Cross-tenant access to schedule is denied');
      }
      return mapScheduleRow(row);
    }
    const found = this.devSchedules.get(scheduleId);
    if (!found) throw new NotFoundError('Schedule not found');
    if (found.tenantId !== tenantId) {
      throw new ForbiddenError('Cross-tenant access to schedule is denied');
    }
    return found;
  }

  public async setScheduleEnabled(
    scheduleId: string,
    tenantId: string,
    isEnabled: boolean,
    actor: { userId: string; role: PlatformRole; requestId?: string | null }
  ): Promise<AgentScheduleRecord> {
    const existing = await this.getSchedule(scheduleId, tenantId);
    const nextRunAt =
      isEnabled && existing.cronExpression ? computeNextRunAt(existing.cronExpression) : null;

    if (this.dbManager?.isConfigured()) {
      const [row] = await this.dbManager
        .getDb()
        .update(automations)
        .set({
          isEnabled,
          ...(nextRunAt ? { nextRunAt } : {}),
          updatedAt: new Date(),
        })
        .where(eq(automations.id, scheduleId))
        .returning();
      if (!row) throw new NotFoundError('Schedule not found');
      const rec = mapScheduleRow(row);
      await this.auditService.recordMandatoryAudit({
        actorUserId: actor.userId,
        actorRole: actor.role,
        tenantId,
        eventType: isEnabled ? 'agent.schedule_enabled' : 'agent.schedule_disabled',
        resourceType: 'automation',
        resourceId: rec.id,
        outcome: 'allowed',
        requestId: actor.requestId,
      });
      return rec;
    }

    const updated: AgentScheduleRecord = {
      ...existing,
      isEnabled,
      nextRunAt: nextRunAt ? nextRunAt.toISOString() : existing.nextRunAt,
      updatedAt: new Date().toISOString(),
    };
    this.devSchedules.set(scheduleId, updated);
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId,
      eventType: isEnabled ? 'agent.schedule_enabled' : 'agent.schedule_disabled',
      resourceType: 'automation',
      resourceId: updated.id,
      outcome: 'allowed',
      requestId: actor.requestId,
    });
    return updated;
  }

  /**
   * Starts a periodic due-schedule tick loop strictly when AGENT_SCHEDULER_ENABLED=true.
   * No-op when disabled so default deployments never auto-execute scheduled tasks.
   */
  public startLoop(input: {
    intervalMs?: number;
    triggerRun: (schedule: AgentScheduleRecord, idempotencyKey: string) => Promise<{ runId: string }>;
    onTickError?: (err: unknown) => void;
  }): boolean {
    if (!this.schedulerEnabled || this.loopTimer) {
      return false;
    }
    const safeInterval = Math.max(5_000, input.intervalMs ?? 30_000);
    this.loopTimer = setInterval(() => {
      if (this.loopTickInFlight) return;
      this.loopTickInFlight = true;
      void this.runDueTick({ triggerRun: input.triggerRun })
        .catch((err) => {
          input.onTickError?.(err);
        })
        .finally(() => {
          this.loopTickInFlight = false;
        });
    }, safeInterval);
    this.loopTimer.unref?.();
    return true;
  }

  public stopLoop(): void {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  /**
   * Executes due schedules once across the cluster using a Redis lease lock,
   * concurrency slot enforcement, and owner-bound idempotency keys.
   * On failure before completion, safely releases ONLY this worker's owned
   * in-flight idempotency claim so retries never stay stuck for 24 hours.
   */
  public async runDueTick(input: {
    now?: Date;
    forceWhenDisabledForTest?: boolean;
    inFlightTtlMs?: number;
    completedTtlMs?: number;
    releaseOnFailure?: boolean;
    triggerRun: (schedule: AgentScheduleRecord, idempotencyKey: string) => Promise<{ runId: string }>;
  }): Promise<{
    locked: boolean;
    triggered: number;
    skipped: number;
    failed: number;
    releasedKeys: string[];
    runIds: string[];
  }> {
    if (!this.schedulerEnabled && !input.forceWhenDisabledForTest) {
      return { locked: false, triggered: 0, skipped: 0, failed: 0, releasedKeys: [], runIds: [] };
    }

    const lease = await this.coordinator.acquireLease('scheduler:tick', 30_000);
    if (!lease) {
      return { locked: false, triggered: 0, skipped: 0, failed: 0, releasedKeys: [], runIds: [] };
    }

    const now = input.now ?? new Date();
    const inFlightTtlMs = Math.max(1_000, input.inFlightTtlMs ?? 5 * 60 * 1000);
    const completedTtlMs = Math.max(inFlightTtlMs, input.completedTtlMs ?? 24 * 60 * 60 * 1000);
    const releaseOnFailure = input.releaseOnFailure ?? true;
    const runIds: string[] = [];
    const releasedKeys: string[] = [];
    let skipped = 0;
    let failed = 0;

    try {
      const due = await this.listDueSchedules(now);
      for (const sched of due) {
        const windowBucket = sched.nextRunAt
          ? Math.floor(Date.parse(sched.nextRunAt) / 60_000)
          : Math.floor(now.getTime() / 60_000);
        const idemKey = `sched:${sched.tenantId}:${sched.id}:${windowBucket}`;
        const ownerToken = `in_flight:${crypto.randomUUID()}`;
        const claimed = await this.coordinator.claimIdempotencyKey(
          idemKey,
          inFlightTtlMs,
          ownerToken
        );
        if (!claimed) {
          skipped++;
          continue;
        }

        const slotBucket = `sched:${sched.tenantId}:${sched.id}`;
        const maxConcurrent = Math.min(Math.max(1, sched.maxConcurrentRuns || 1), 10);
        const slotAcquired = await this.coordinator.acquireConcurrencySlot(
          slotBucket,
          maxConcurrent,
          inFlightTtlMs
        );
        if (!slotAcquired) {
          // Concurrency limit / overlap policy reached: release our own unstarted claim
          await this.coordinator.releaseIdempotencyKeyIfOwned(idemKey, ownerToken);
          releasedKeys.push(idemKey);
          skipped++;
          continue;
        }

        try {
          const { runId } = await input.triggerRun(sched, idemKey);
          await this.coordinator.markIdempotencyCompletedIfOwned(
            idemKey,
            ownerToken,
            runId,
            completedTtlMs
          );
          const next = sched.cronExpression ? computeNextRunAt(sched.cronExpression, now) : null;
          await this.markScheduleRun(sched.id, {
            lastRunAt: now,
            lastRunId: runId,
            nextRunAt: next,
            lastErrorRedacted: null,
          });
          runIds.push(runId);
        } catch (err) {
          failed++;
          if (releaseOnFailure) {
            const released = await this.coordinator.releaseIdempotencyKeyIfOwned(
              idemKey,
              ownerToken
            );
            if (released) {
              releasedKeys.push(idemKey);
            }
          }
          const safeErr = redactMcpSecrets(err instanceof Error ? err.message : String(err));
          // Keep nextRunAt unchanged/retryable when released on failure; otherwise advance.
          const next = releaseOnFailure
            ? sched.nextRunAt
              ? new Date(sched.nextRunAt)
              : now
            : sched.cronExpression
              ? computeNextRunAt(sched.cronExpression, now)
              : null;
          await this.markScheduleRun(sched.id, {
            lastRunAt: now,
            nextRunAt: next,
            lastErrorRedacted: safeErr,
          });
        } finally {
          await this.coordinator.releaseConcurrencySlot(slotBucket).catch(() => {});
        }
      }
      return { locked: true, triggered: runIds.length, skipped, failed, releasedKeys, runIds };
    } finally {
      await this.coordinator.releaseLease(lease).catch(() => {});
    }
  }

  private async listDueSchedules(now: Date): Promise<AgentScheduleRecord[]> {
    if (this.dbManager?.isConfigured()) {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(automations)
        .where(
          and(
            eq(automations.isEnabled, true),
            eq(automations.triggerType, 'schedule'),
            lte(automations.nextRunAt, now)
          )
        )
        .limit(50);
      return rows.map(mapScheduleRow);
    }
    return Array.from(this.devSchedules.values()).filter(
      (s) =>
        s.isEnabled &&
        s.triggerType === 'schedule' &&
        s.nextRunAt !== null &&
        Date.parse(s.nextRunAt) <= now.getTime()
    );
  }

  private async markScheduleRun(
    scheduleId: string,
    patch: {
      lastRunAt: Date;
      lastRunId?: string | null;
      nextRunAt?: Date | null;
      lastErrorRedacted?: string | null;
    }
  ): Promise<void> {
    if (this.dbManager?.isConfigured()) {
      await this.dbManager
        .getDb()
        .update(automations)
        .set({
          lastRunAt: patch.lastRunAt,
          ...(patch.lastRunId !== undefined ? { lastRunId: patch.lastRunId } : {}),
          ...(patch.nextRunAt !== undefined ? { nextRunAt: patch.nextRunAt } : {}),
          ...(patch.lastErrorRedacted !== undefined
            ? { lastErrorRedacted: patch.lastErrorRedacted }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(automations.id, scheduleId));
      return;
    }
    const existing = this.devSchedules.get(scheduleId);
    if (!existing) return;
    this.devSchedules.set(scheduleId, {
      ...existing,
      lastRunAt: patch.lastRunAt.toISOString(),
      ...(patch.lastRunId !== undefined ? { lastRunId: patch.lastRunId } : {}),
      ...(patch.nextRunAt !== undefined
        ? { nextRunAt: patch.nextRunAt ? patch.nextRunAt.toISOString() : null }
        : {}),
      ...(patch.lastErrorRedacted !== undefined
        ? { lastErrorRedacted: patch.lastErrorRedacted }
        : {}),
      updatedAt: new Date().toISOString(),
    });
  }
}

function mapScheduleRow(row: typeof automations.$inferSelect): AgentScheduleRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ownerId: row.ownerId,
    agentDefinitionId: row.agentDefinitionId,
    name: row.name,
    triggerType: row.triggerType as AgentScheduleRecord['triggerType'],
    cronExpression: row.cronExpression,
    timezone: row.timezone,
    triggerConfig: (row.triggerConfig ?? {}) as Record<string, unknown>,
    workflowSteps: Array.isArray(row.workflowSteps) ? row.workflowSteps : [],
    requiresApproval: row.requiresApproval,
    isEnabled: row.isEnabled,
    maxConcurrentRuns: row.maxConcurrentRuns,
    overlapPolicy: row.overlapPolicy as AgentScheduleOverlapPolicy,
    nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    lastRunId: row.lastRunId,
    lastErrorRedacted: row.lastErrorRedacted,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
