import { db } from '../services/database';
import { computeComprehensiveAnalytics } from './businessAnalyticsEngine';
import { getTashkentDateString, getTashkentTimeString } from '../utils/tashkentDate';
import { superAdminNotificationEngine } from './superAdminNotificationEngine';
import {
  AiBusinessAdvisorResponse,
  AiPosClosingSummary,
  AiPredictiveForecastReport,
  AiRecommendationItem,
  AiShiftHandoverReport,
  AiSmartReorderItem,
  AiSmartReorderPlan,
  AiTaskRecurrence,
  AiTaskRecord,
  AiTaskStatus,
  AlertPriorityLevel,
  UserAuthContext,
} from './saharAiTypes';

export const AI_TASK_STALE_CUTOFF_HOURS = 24;
export const AI_TASK_DUE_WINDOW_MINUTES = 15;
export const AI_TASK_MAX_RETRY_ATTEMPTS = 3;

function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + days * 86400_000);
  return dt.toISOString().slice(0, 10);
}

function addMonthsToDateStr(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dt.toISOString().slice(0, 10);
}

export function isValidCalendarYmd(ymd?: string | null): boolean {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd.trim())) return false;
  const [y, m, d] = ymd.trim().split('-').map(Number);
  if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

export function normalizeDueTimeHHmm(raw?: string | null): string {
  const s = String(raw || '').trim();
  const m = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  return '18:00';
}

export function buildTashkentDueAtIso(dueDate: string, dueTime: string): string | null {
  if (!isValidCalendarYmd(dueDate)) return null;
  const hhmm = normalizeDueTimeHHmm(dueTime);
  const parsed = new Date(`${dueDate.trim()}T${hhmm}:00+05:00`);
  if (isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function computeTaskOccurrenceId(task: { dueDate: string; dueTime?: string }): string {
  const d = isValidCalendarYmd(task.dueDate) ? task.dueDate.trim() : 'invalid-date';
  const t = normalizeDueTimeHHmm(task.dueTime).replace(':', '');
  return `${d}_${t}`;
}

export function isTerminalAiTaskStatus(status?: string): boolean {
  return status === 'COMPLETED' || status === 'CANCELLED' || status === 'ARCHIVED';
}

export function computeAiTaskLifecycleStatus(
  task: Pick<AiTaskRecord, 'status' | 'dueDate' | 'dueTime'>,
  now: Date = new Date()
): AiTaskStatus {
  if (isTerminalAiTaskStatus(task.status)) {
    return task.status;
  }
  const dueIso = buildTashkentDueAtIso(task.dueDate, task.dueTime);
  if (!dueIso) return 'OVERDUE';
  const dueMs = new Date(dueIso).getTime();
  const nowMs = now.getTime();
  const diffMs = nowMs - dueMs;
  if (diffMs > AI_TASK_DUE_WINDOW_MINUTES * 60_000) {
    return 'OVERDUE';
  }
  if (diffMs >= 0) {
    return 'DUE';
  }
  if (dueMs - nowMs <= 60 * 60_000) {
    return 'UPCOMING';
  }
  return task.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'PENDING';
}

export function enrichAiTaskRecord(task: AiTaskRecord, now: Date = new Date()): AiTaskRecord {
  const dueTime = normalizeDueTimeHHmm(task.dueTime);
  const dueAtUtc = buildTashkentDueAtIso(task.dueDate, dueTime) || task.dueAtUtc;
  const occurrenceId = task.occurrenceId || computeTaskOccurrenceId({ dueDate: task.dueDate, dueTime });
  const computedStatus = computeAiTaskLifecycleStatus({ status: task.status, dueDate: task.dueDate, dueTime }, now);

  let staleSuppressed = Boolean(task.staleSuppressed);
  let staleReason = task.staleReason;
  let quarantinedAt = task.quarantinedAt;

  if (!isTerminalAiTaskStatus(computedStatus)) {
    if (!dueAtUtc) {
      staleSuppressed = true;
      staleReason = 'Noto‘g‘ri yoki yaroqsiz sana formati — qo‘lda tekshirish kerak';
      quarantinedAt = quarantinedAt || now.toISOString();
    } else {
      const ageMs = now.getTime() - new Date(dueAtUtc).getTime();
      if (ageMs > AI_TASK_STALE_CUTOFF_HOURS * 3600_000) {
        staleSuppressed = true;
        staleReason = `Muddat ${Math.round(ageMs / 3600_000)} soat avval o‘tib ketgan (> ${AI_TASK_STALE_CUTOFF_HOURS} soat) — Telegram spam oldini olish uchun karantinda`;
        quarantinedAt = quarantinedAt || now.toISOString();
      }
    }
  } else {
    staleSuppressed = false;
  }

  return {
    ...task,
    taskId: task.taskId || task.id,
    occurrenceId,
    dueTime,
    dueAtUtc: dueAtUtc || undefined,
    timezone: 'Asia/Tashkent',
    status: computedStatus,
    staleSuppressed,
    staleReason,
    quarantinedAt,
  };
}

// =========================================================================
// 1. AI TASK MANAGER & SCHEDULER
// =========================================================================
export function parseNaturalLanguageTask(
  text: string,
  authContext: UserAuthContext,
  now: Date = new Date()
): {
  title: string;
  description: string;
  dueDate: string;
  dueTime: string;
  priority: AlertPriorityLevel;
  recurrence: AiTaskRecurrence;
  relatedModule: string;
} {
  const clean = String(text || '').trim();
  const lower = clean.toLowerCase();
  const today = getTashkentDateString(now);

  let dueDate = today;
  const isoMatch = clean.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch && isValidCalendarYmd(isoMatch[1])) {
    dueDate = isoMatch[1];
  } else if (lower.includes('ertaga') || lower.includes('завтра')) {
    dueDate = addDaysToDateStr(today, 1);
  } else if (lower.includes('indin') || lower.includes('послезавтра')) {
    dueDate = addDaysToDateStr(today, 2);
  } else if (lower.includes('keyingi hafta') || lower.includes('следующей неделе')) {
    dueDate = addDaysToDateStr(today, 7);
  }

  let dueTime = '18:00';
  const timeMatch = clean.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (timeMatch) {
    dueTime = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
  } else {
    const hourWordMatch = lower.match(/(?:soat|в)\s*(\d{1,2})\b/);
    if (hourWordMatch) {
      const hr = Math.min(23, Math.max(0, Number(hourWordMatch[1])));
      dueTime = `${String(hr).padStart(2, '0')}:00`;
    }
  }

  let priority: AlertPriorityLevel = 'MEDIUM';
  if (/(shoshilinch|zudlik|kritik|срочно|немедленно|bugun albatta)/i.test(lower)) {
    priority = 'CRITICAL';
  } else if (/(muhim|zarur|важно|high)/i.test(lower)) {
    priority = 'HIGH';
  } else if (/(past|keyinroq|low)/i.test(lower)) {
    priority = 'LOW';
  }

  let recurrence: AiTaskRecurrence = 'NONE';
  if (/(har kuni|kunlik|ежедневно|каждый день)/i.test(lower)) {
    recurrence = 'DAILY';
  } else if (/(har hafta|haftalik|еженедельно|каждую неделю)/i.test(lower)) {
    recurrence = 'WEEKLY';
  } else if (/(har oy|oylik|ежемесячно|каждый месяц)/i.test(lower)) {
    recurrence = 'MONTHLY';
  }

  let relatedModule = 'GENERAL';
  if (/(ombor|zaxira|sklad|kirim|nakladnoy|tovar)/i.test(lower)) relatedModule = 'INVENTORY';
  else if (/(kassa|smena|pos|chek|kassir)/i.test(lower)) relatedModule = 'POS';
  else if (/(narx|marja|tannarx|chegirma)/i.test(lower)) relatedModule = 'PRICING';
  else if (/(mijoz|keshbek|buyurtma|kuryer)/i.test(lower)) relatedModule = 'ORDERS';
  else if (/(yetkazib|ta’minotchi|taminotchi|qarz|xarid)/i.test(lower)) relatedModule = 'SUPPLIERS';
  else if (/(moliya|foyda|xarajat|balans)/i.test(lower)) relatedModule = 'FINANCE';

  const title = clean
    .replace(/^(eslatma qo['‘`]?sh|vazifa yarat|vazifa qo['‘`]?sh|zadacha|напомни|создай задачу)[:\s-]*/i, '')
    .trim() || clean;

  return {
    title: title.slice(0, 140),
    description: `${clean} (Yaratuvchi: ${authContext.userName || 'Admin'})`,
    dueDate,
    dueTime,
    priority,
    recurrence,
    relatedModule,
  };
}

export function listAiTasks(filters?: { status?: AiTaskStatus | 'ACTIVE' | 'QUARANTINED'; priority?: AlertPriorityLevel }): AiTaskRecord[] {
  const now = new Date();
  const tasks = db.getAiTasks().map((t) => {
    const enriched = enrichAiTaskRecord(t, now);
    if (
      enriched.status !== t.status ||
      enriched.occurrenceId !== t.occurrenceId ||
      enriched.dueAtUtc !== t.dueAtUtc ||
      Boolean(enriched.staleSuppressed) !== Boolean(t.staleSuppressed)
    ) {
      db.upsertAiTask({ ...enriched, updatedAt: now.toISOString() });
    }
    return enriched;
  });

  return tasks.filter((t) => {
    if (filters?.status) {
      if (filters.status === 'QUARANTINED') {
        if (!t.staleSuppressed || isTerminalAiTaskStatus(t.status)) return false;
      } else if (filters.status === 'ACTIVE') {
        if (isTerminalAiTaskStatus(t.status)) return false;
      } else if (filters.status === 'PENDING') {
        if (!['PENDING', 'TODO', 'UPCOMING', 'DUE', 'IN_PROGRESS'].includes(t.status)) return false;
      } else if (t.status !== filters.status) {
        return false;
      }
    }
    if (filters?.priority && t.priority !== filters.priority) return false;
    return true;
  });
}

export function getAiTasksReviewSummary(now: Date = new Date()): {
  staleTasks: AiTaskRecord[];
  activeCount: number;
  quarantinedCount: number;
} {
  const all = db.getAiTasks().map((t) => enrichAiTaskRecord(t, now));
  const staleTasks = all.filter((t) => t.staleSuppressed && !isTerminalAiTaskStatus(t.status));
  const activeCount = all.filter((t) => !isTerminalAiTaskStatus(t.status) && !t.staleSuppressed).length;
  return {
    staleTasks,
    activeCount,
    quarantinedCount: staleTasks.length,
  };
}

export function createAiTask(
  input: {
    title: string;
    description?: string;
    dueDate?: string;
    dueTime?: string;
    priority?: AlertPriorityLevel;
    recurrence?: AiTaskRecurrence;
    relatedModule?: string;
    assignedAdminId?: string;
    assignedAdminName?: string;
  },
  authContext: UserAuthContext
): AiTaskRecord {
  const now = new Date();
  const parsed = parseNaturalLanguageTask(input.title, authContext, now);
  const dueDate = input.dueDate ? String(input.dueDate).trim() : parsed.dueDate;
  if (!isValidCalendarYmd(dueDate)) {
    throw new Error(`Noto‘g‘ri sana formati ("${dueDate}"). YYYY-MM-DD (Asia/Tashkent) ko‘rinishida kiriting.`);
  }
  const dueTime = normalizeDueTimeHHmm(input.dueTime || parsed.dueTime);
  const nowIso = now.toISOString();
  const id = `aitask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const initialStatus = computeAiTaskLifecycleStatus({ status: 'PENDING', dueDate, dueTime }, now);
  const rawTask: AiTaskRecord = {
    id,
    taskId: id,
    occurrenceId: computeTaskOccurrenceId({ dueDate, dueTime }),
    title: parsed.title,
    description: input.description || parsed.description,
    assignedAdminId: input.assignedAdminId || authContext.userId || 'admin',
    assignedAdminName: input.assignedAdminName || authContext.userName || 'Administrator',
    priority: input.priority || parsed.priority,
    dueDate,
    dueTime,
    dueAtUtc: buildTashkentDueAtIso(dueDate, dueTime) || undefined,
    timezone: 'Asia/Tashkent',
    status: initialStatus,
    recurrence: input.recurrence || parsed.recurrence,
    relatedModule: input.relatedModule || parsed.relatedModule,
    reminderRetryCount: 0,
    createdById: authContext.userId || 'admin',
    createdByName: authContext.userName || 'Administrator',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return db.upsertAiTask(enrichAiTaskRecord(rawTask, now));
}

function spawnNextRecurringOccurrence(
  sourceTask: AiTaskRecord,
  nextDate: string,
  authContext?: UserAuthContext,
  now: Date = new Date()
): AiTaskRecord | null {
  if (!isValidCalendarYmd(nextDate)) return null;
  const rootId = sourceTask.parentTaskId || sourceTask.id;
  const dueTime = normalizeDueTimeHHmm(sourceTask.dueTime);
  const occId = computeTaskOccurrenceId({ dueDate: nextDate, dueTime });

  const alreadyExists = db
    .getAiTasks()
    .some(
      (t) =>
        (t.parentTaskId === rootId || t.id === rootId) &&
        t.dueDate === nextDate &&
        normalizeDueTimeHHmm(t.dueTime) === dueTime &&
        t.status !== 'CANCELLED' &&
        t.status !== 'ARCHIVED'
    );
  if (alreadyExists) return null;

  const nowIso = now.toISOString();
  const newId = `aitask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const initialStatus = computeAiTaskLifecycleStatus({ status: 'UPCOMING', dueDate: nextDate, dueTime }, now);
  const spawned: AiTaskRecord = {
    ...sourceTask,
    id: newId,
    taskId: newId,
    parentTaskId: rootId,
    occurrenceId: occId,
    dueDate: nextDate,
    dueTime,
    dueAtUtc: buildTashkentDueAtIso(nextDate, dueTime) || undefined,
    timezone: 'Asia/Tashkent',
    status: initialStatus,
    reminderSentAt: undefined,
    lastNotifiedOccurrenceId: undefined,
    reminderRetryCount: 0,
    lastReminderError: undefined,
    staleSuppressed: false,
    staleReason: undefined,
    quarantinedAt: undefined,
    completedAt: undefined,
    cancelledAt: undefined,
    archivedAt: undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdById: authContext?.userId || sourceTask.createdById,
    createdByName: authContext?.userName || sourceTask.createdByName,
  };
  return db.upsertAiTask(enrichAiTaskRecord(spawned, now));
}

export function updateAiTask(
  id: string,
  patch: Partial<AiTaskRecord>,
  authContext: UserAuthContext
): AiTaskRecord | null {
  const existing = db.getAiTaskById(id);
  if (!existing) return null;

  const now = new Date();
  const nowIso = now.toISOString();
  const nextDueDate = patch.dueDate ? String(patch.dueDate).trim() : existing.dueDate;
  if (!isValidCalendarYmd(nextDueDate)) {
    throw new Error(`Noto‘g‘ri sana formati ("${nextDueDate}"). YYYY-MM-DD kiriting.`);
  }
  const nextDueTime = normalizeDueTimeHHmm(patch.dueTime || existing.dueTime);
  const scheduleChanged = nextDueDate !== existing.dueDate || nextDueTime !== existing.dueTime;

  let nextStatus = patch.status || existing.status;
  if (scheduleChanged && !isTerminalAiTaskStatus(nextStatus) && !patch.status) {
    nextStatus = computeAiTaskLifecycleStatus({ status: 'PENDING', dueDate: nextDueDate, dueTime: nextDueTime }, now);
  }

  const updatedRaw: AiTaskRecord = {
    ...existing,
    ...patch,
    dueDate: nextDueDate,
    dueTime: nextDueTime,
    dueAtUtc: buildTashkentDueAtIso(nextDueDate, nextDueTime) || undefined,
    timezone: 'Asia/Tashkent',
    occurrenceId: computeTaskOccurrenceId({ dueDate: nextDueDate, dueTime: nextDueTime }),
    status: nextStatus,
    staleSuppressed: isTerminalAiTaskStatus(nextStatus)
      ? false
      : scheduleChanged
      ? false
      : patch.staleSuppressed ?? existing.staleSuppressed,
    staleReason: isTerminalAiTaskStatus(nextStatus) || scheduleChanged ? undefined : patch.staleReason ?? existing.staleReason,
    quarantinedAt: isTerminalAiTaskStatus(nextStatus) || scheduleChanged ? undefined : patch.quarantinedAt ?? existing.quarantinedAt,
    updatedAt: nowIso,
    completedAt: nextStatus === 'COMPLETED' ? existing.completedAt || nowIso : existing.completedAt,
    cancelledAt: nextStatus === 'CANCELLED' ? existing.cancelledAt || nowIso : existing.cancelledAt,
    archivedAt: nextStatus === 'ARCHIVED' ? existing.archivedAt || nowIso : existing.archivedAt,
  };

  const finalTask = enrichAiTaskRecord(updatedRaw, now);
  db.upsertAiTask(finalTask);

  // If recurring task transitions into COMPLETED, schedule the next occurrence cleanly
  if (existing.status !== 'COMPLETED' && finalTask.status === 'COMPLETED' && existing.recurrence !== 'NONE') {
    const nextDate =
      existing.recurrence === 'DAILY'
        ? addDaysToDateStr(nextDueDate, 1)
        : existing.recurrence === 'WEEKLY'
        ? addDaysToDateStr(nextDueDate, 7)
        : addMonthsToDateStr(nextDueDate, 1);
    spawnNextRecurringOccurrence(finalTask, nextDate, authContext, now);
  }

  return finalTask;
}

export async function runAiTaskSchedulerOnce(options?: {
  now?: Date;
  instanceId?: string;
  persistHandler?: () => void;
}): Promise<{
  ran: boolean;
  skippedReason?: string;
  processed: number;
  sent: number;
  deduplicated: number;
  staleQuarantined: number;
  recurringSpawned: number;
  failed: number;
}> {
  const now = options?.now || new Date();
  const instanceId = options?.instanceId || `sched-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
  const lockAcquired = db.acquireSchedulerLock('ai_task_scheduler', instanceId, 45_000);
  if (!lockAcquired) {
    return {
      ran: false,
      skippedReason: 'lock_held',
      processed: 0,
      sent: 0,
      deduplicated: 0,
      staleQuarantined: 0,
      recurringSpawned: 0,
      failed: 0,
    };
  }

  let processed = 0;
  let sent = 0;
  let deduplicated = 0;
  let staleQuarantined = 0;
  let recurringSpawned = 0;
  let failed = 0;

  try {
    const todayYmd = getTashkentDateString(now);
    const yesterdayYmd = addDaysToDateStr(todayYmd, -1);
    const snapshotTasks = [...db.getAiTasks()];

    for (const rawTask of snapshotTasks) {
      processed++;
      // Never touch or notify terminal tasks
      if (isTerminalAiTaskStatus(rawTask.status)) {
        continue;
      }

      const task = enrichAiTaskRecord(rawTask, now);
      if (
        task.status !== rawTask.status ||
        task.occurrenceId !== rawTask.occurrenceId ||
        task.dueAtUtc !== rawTask.dueAtUtc ||
        Boolean(task.staleSuppressed) !== Boolean(rawTask.staleSuppressed)
      ) {
        db.upsertAiTask({ ...task, updatedAt: now.toISOString() });
      }

      // Daily/Weekly/Monthly roll-forward: if yesterday's recurring occurrence was already notified, spawn today's occurrence cleanly
      if (
        task.recurrence !== 'NONE' &&
        task.dueDate < todayYmd &&
        (task.dueDate === yesterdayYmd || task.lastNotifiedOccurrenceId === task.occurrenceId)
      ) {
        const rollDate =
          task.recurrence === 'DAILY'
            ? task.dueDate === yesterdayYmd
              ? todayYmd
              : addDaysToDateStr(task.dueDate, 1)
            : task.recurrence === 'WEEKLY'
            ? addDaysToDateStr(task.dueDate, 7)
            : addMonthsToDateStr(task.dueDate, 1);

        if (rollDate <= todayYmd || task.lastNotifiedOccurrenceId === task.occurrenceId) {
          const spawned = spawnNextRecurringOccurrence(task, rollDate, undefined, now);
          if (spawned) {
            recurringSpawned++;
            // Evaluate the newly spawned task in the same tick if it is already due today!
            if (spawned.dueDate === todayYmd && (spawned.status === 'DUE' || spawned.status === 'OVERDUE') && !spawned.staleSuppressed) {
              const spawnOccId = spawned.occurrenceId || computeTaskOccurrenceId(spawned);
              const spawnIdem = `op:ai:task_reminder:${spawned.id}:${spawnOccId}`;
              const existingRec = db.getIdempotencyRecord(spawnIdem);
              if (!existingRec && spawned.lastNotifiedOccurrenceId !== spawnOccId) {
                const res = await superAdminNotificationEngine.emit({
                  category: 'ai',
                  eventKey: 'ai_task_reminder',
                  titleUz: `⏰ SAHAR AI Vazifa Eslatmasi: ${spawned.title}`,
                  bodyUz: `Muddat: ${spawned.dueDate} ${spawned.dueTime} (Asia/Tashkent)\nMuhimlik: ${spawned.priority}\nBo‘lim: ${spawned.relatedModule}`,
                  actor: { id: 'scheduler', name: 'SAHAR AI', role: 'super_admin' },
                  actionLabel: 'AI takroriy vazifa eslatmasi',
                  entityType: 'ai_task',
                  entityId: spawned.id,
                  entityLabel: spawned.title,
                  branchId: (spawned as any).branchId,
                  targetModule: 'sahar_ai',
                  priority: spawned.priority === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
                  idempotencyKey: spawnIdem,
                  taskId: spawned.id,
                  occurrenceId: spawnOccId,
                });
                if (res.dispatched || res.telegramSent || res.inAppSent) {
                  sent++;
                  db.upsertAiTask({
                    ...spawned,
                    reminderSentAt: now.toISOString(),
                    lastNotifiedOccurrenceId: spawnOccId,
                    updatedAt: now.toISOString(),
                  });
                } else if (res.deduplicated) {
                  deduplicated++;
                }
              }
            }
          }
        }
      }

      // Stale / impossible date quarantine (>24h past due): never spam Telegram!
      if (task.staleSuppressed) {
        staleQuarantined++;
        continue;
      }

      // Only notify when task is DUE or within active OVERDUE (<24h) window
      if (task.status !== 'DUE' && task.status !== 'OVERDUE') {
        continue;
      }

      const occId = task.occurrenceId || computeTaskOccurrenceId(task);
      const idempotencyKey = `op:ai:task_reminder:${task.id}:${occId}`;
      const retryCount = Number(task.reminderRetryCount) || 0;

      // Bounded retry guard (max 3 attempts) & per-occurrence duplicate prevention
      const existingIdem = db.getIdempotencyRecord(idempotencyKey);
      if (task.lastNotifiedOccurrenceId === occId || (existingIdem && existingIdem.status !== 'FAILED')) {
        deduplicated++;
        db.upsertIdempotencyRecord({
          ...(existingIdem || {
            idempotencyKey,
            eventId: `dup-task-${task.id}-${occId}`,
            category: 'ai',
            eventKey: 'ai_task_reminder',
            taskId: task.id,
            occurrenceId: occId,
            status: 'SENT',
            deliveryAttempts: 1,
            duplicateHits: 0,
          }),
          duplicateHits: (existingIdem?.duplicateHits || 0) + 1,
          lastSeenAt: now.toISOString(),
        });
        continue;
      }

      if (retryCount >= AI_TASK_MAX_RETRY_ATTEMPTS) {
        continue;
      }

      const res = await superAdminNotificationEngine.emit({
        category: 'ai',
        eventKey: 'ai_task_reminder',
        titleUz: `⏰ SAHAR AI Vazifa Eslatmasi: ${task.title}`,
        bodyUz: `Muddat: ${task.dueDate} ${task.dueTime} (Asia/Tashkent)\nMuhimlik: ${task.priority}\nBo‘lim: ${task.relatedModule}`,
        actor: { id: 'scheduler', name: 'SAHAR AI', role: 'super_admin' },
        actionLabel: 'AI vazifa eslatmasi',
        entityType: 'ai_task',
        entityId: task.id,
        entityLabel: task.title,
        branchId: (task as any).branchId,
        targetModule: 'sahar_ai',
        priority: task.priority === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
        idempotencyKey,
        taskId: task.id,
        occurrenceId: occId,
      });

      if (res.deduplicated) {
        deduplicated++;
        db.upsertAiTask({
          ...task,
          lastNotifiedOccurrenceId: occId,
          updatedAt: now.toISOString(),
        });
      } else if (res.dispatched || res.skipped) {
        // SENT or explicitly skipped by Super Admin Notification Policy (e.g., Telegram OFF): do NOT loop forever
        if (res.dispatched) sent++;
        db.upsertAiTask({
          ...task,
          reminderSentAt: now.toISOString(),
          lastNotifiedOccurrenceId: occId,
          lastReminderError: undefined,
          updatedAt: now.toISOString(),
        });
      } else {
        failed++;
        db.upsertAiTask({
          ...task,
          reminderRetryCount: retryCount + 1,
          lastReminderError: res.telegramError || res.reason || 'Bildirishnoma yuborishda xatolik',
          updatedAt: now.toISOString(),
        });
      }
    }

    options?.persistHandler?.();
    return {
      ran: true,
      processed,
      sent,
      deduplicated,
      staleQuarantined,
      recurringSpawned,
      failed,
    };
  } finally {
    db.releaseSchedulerLock('ai_task_scheduler', instanceId);
  }
}

// =========================================================================
// 2. SMART REORDERING & PURCHASE PLANNING
// =========================================================================
export function generateSmartReorderPlan(horizonDays: number = 14): AiSmartReorderPlan {
  const safeHorizon = Math.min(60, Math.max(3, Number(horizonDays) || 14));
  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.is_active !== false);
  const orders = db.getOrders().filter((o) => !String(o.status).toLowerCase().includes('bekor') && !String(o.status).toLowerCase().includes('cancel'));
  const offlineSales = db.getOfflineSales().filter((s) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED');
  const openPos = db.getPurchaseOrders().filter((po) => po.status !== 'RECEIVED' && po.status !== 'CANCELLED');
  const receipts = db.getInboundReceipts().filter((r) => r.status !== 'REVERSED');
  const suppliers = db.getSuppliers();

  const nowMs = Date.now();
  const d30Ms = nowMs - 30 * 86400_000;
  const d7Ms = nowMs - 7 * 86400_000;

  const sold30d = new Map<string, number>();
  const sold7d = new Map<string, number>();

  for (const o of orders) {
    const ts = new Date(o.created_at || (o as any).createdAt || 0).getTime();
    if (ts < d30Ms) continue;
    for (const it of o.items || []) {
      const pid = String(it.product_id || it.productId || '');
      if (!pid) continue;
      const qty = Number(it.quantity || 0);
      sold30d.set(pid, (sold30d.get(pid) || 0) + qty);
      if (ts >= d7Ms) sold7d.set(pid, (sold7d.get(pid) || 0) + qty);
    }
  }

  for (const s of offlineSales) {
    const ts = new Date(s.device_created_at || s.createdAt || 0).getTime();
    if (ts < d30Ms) continue;
    for (const it of s.items || []) {
      const pid = String(it.productId || '');
      if (!pid) continue;
      const qty = Number(it.quantity || 0);
      sold30d.set(pid, (sold30d.get(pid) || 0) + qty);
      if (ts >= d7Ms) sold7d.set(pid, (sold7d.get(pid) || 0) + qty);
    }
  }

  const pendingPoQty = new Map<string, number>();
  for (const po of openPos) {
    for (const it of po.items || []) {
      const rem = Math.max(0, Number(it.expectedQuantity || 0) - Number(it.receivedQuantity || 0));
      pendingPoQty.set(it.productId, (pendingPoQty.get(it.productId) || 0) + rem);
    }
  }

  const items: AiSmartReorderItem[] = [];

  for (const p of products) {
    const curStock = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
    const threshold = Number((p as any).low_stock_threshold ?? 5);
    const qty30 = sold30d.get(p.id) || 0;
    const qty7 = sold7d.get(p.id) || 0;
    const avg30 = qty30 / 30;
    const vel7 = qty7 / 7;
    const effectiveDailyVel = Math.max(avg30, vel7);

    const pendingQty = pendingPoQty.get(p.id) || 0;
    const daysLeft = effectiveDailyVel > 0 ? Math.round((curStock / effectiveDailyVel) * 10) / 10 : null;
    const targetNeed = Math.max(threshold * 2, Math.ceil(effectiveDailyVel * safeHorizon));
    const recommendedQty = Math.max(0, Math.ceil(targetNeed - curStock - pendingQty));

    const needsReorder = curStock <= threshold || (daysLeft !== null && daysLeft <= Math.min(7, safeHorizon));
    if (!needsReorder || recommendedQty <= 0) continue;

    // Supplier & Purchase Price history
    const prodReceipts: Array<{ supplierId?: string; supplierName: string; cost: number; ts: number }> = [];
    for (const r of receipts) {
      const matchedItem = (r.items || []).find((it) => it.productId === p.id || (p.barcode && it.barcode === p.barcode));
      if (matchedItem && Number(matchedItem.costPrice) > 0) {
        prodReceipts.push({
          supplierId: r.supplierId,
          supplierName: r.supplier || 'Asosiy ta’minotchi',
          cost: Number(matchedItem.costPrice),
          ts: new Date(r.arrivalDate || r.createdAt || 0).getTime(),
        });
      }
    }
    prodReceipts.sort((a, b) => b.ts - a.ts);

    const latestRec = prodReceipts[0];
    const prevRec = prodReceipts[1];
    const matchedSup = latestRec
      ? suppliers.find((s) => s.id === latestRec.supplierId || s.name.toLowerCase() === latestRec.supplierName.toLowerCase())
      : suppliers[0];

    const latestPrice = latestRec?.cost ?? (Number(p.cost_price ?? p.costPrice ?? 0) || undefined);
    const prevPrice = prevRec?.cost;
    const unitCostEstimate = latestPrice || Math.round(Number(p.price || 0) * 0.75);

    let urgency: AlertPriorityLevel = 'MEDIUM';
    if (curStock <= 0) urgency = 'CRITICAL';
    else if ((daysLeft !== null && daysLeft <= 3) || curStock <= 2) urgency = 'HIGH';

    items.push({
      productId: p.id,
      productName: p.name_uz || p.nameUz || 'Mahsulot',
      barcode: p.barcode,
      unit: p.unit || 'dona',
      currentQuantity: curStock,
      avgDailySales: Math.round(avg30 * 100) / 100,
      recent7dDailyVelocity: Math.round(vel7 * 100) / 100,
      estimatedDaysRemaining: daysLeft,
      pendingInboundQty: pendingQty,
      recommendedPurchaseQty: recommendedQty,
      preferredSupplierId: matchedSup?.id,
      preferredSupplierName: matchedSup?.name || latestRec?.supplierName || 'Aniqlanmagan',
      previousPurchasePrice: prevPrice,
      latestPurchasePrice: latestPrice,
      estimatedPurchaseCost: Math.round(recommendedQty * unitCostEstimate),
      urgency,
      reason:
        curStock <= 0
          ? 'Omborda tugagan (0 qoldiq)'
          : daysLeft !== null
          ? `[TAXMIN] Joriy sotuv tezligida ~${daysLeft} kunga yetadi`
          : `Minimal chegara (${threshold}) dan past`,
      isEstimate: true,
    });
  }

  const orderWeight = (u: AlertPriorityLevel) => (u === 'CRITICAL' ? 0 : u === 'HIGH' ? 1 : u === 'MEDIUM' ? 2 : 3);
  items.sort((a, b) => orderWeight(a.urgency) - orderWeight(b.urgency) || b.estimatedPurchaseCost - a.estimatedPurchaseCost);

  const sliced = items.slice(0, 50);
  return {
    generatedAt: new Date().toISOString(),
    horizonDays: safeHorizon,
    itemsCount: sliced.length,
    totalEstimatedCostUzs: sliced.reduce((s, it) => s + it.estimatedPurchaseCost, 0),
    items: sliced,
  };
}

// =========================================================================
// 3. AI CASH REGISTER ASSISTANT & SHIFT HANDOVER
// =========================================================================
export function getPosClosingSummary(date?: string, actualCash?: number): AiPosClosingSummary {
  const targetDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTashkentDateString();
  const pos = db.getPosDashboardReport({ date: targetDate });
  const shifts = db.getPosShifts().filter((s) => s.business_date === targetDate || s.status === 'OPEN');
  const activeShift = shifts.find((s) => s.status === 'OPEN') || pos.activeShift || null;
  const closedShiftsToday = shifts.filter((s) => s.status === 'CLOSED' && s.business_date === targetDate).length;

  const offSales = db
    .getOfflineSales({ startDate: targetDate, endDate: targetDate })
    .filter((s) => s.status !== 'CANCELLED');

  const cashierMap = new Map<
    string,
    { cashierId: string; cashierName: string; checksCount: number; totalSales: number; cashAmount: number; cardAmount: number; electronicAmount: number; refundsAmount: number }
  >();

  let discountsTotal = 0;
  for (const s of offSales) {
    const cid = s.cashierId || 'unknown';
    const cname = s.cashierName || 'Kassir';
    if (!cashierMap.has(cid)) {
      cashierMap.set(cid, {
        cashierId: cid,
        cashierName: cname,
        checksCount: 0,
        totalSales: 0,
        cashAmount: 0,
        cardAmount: 0,
        electronicAmount: 0,
        refundsAmount: 0,
      });
    }
    const entry = cashierMap.get(cid)!;
    discountsTotal += Number(s.discountAmount || 0);
    const refunded = s.status === 'REFUNDED' ? Number(s.netPaidAmount ?? s.totalAmount ?? 0) : Number(s.refundedAmount || 0);
    entry.refundsAmount += refunded;
    if (s.status !== 'REFUNDED') {
      const net = Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0));
      entry.checksCount++;
      entry.totalSales += net;
      const pm = String(s.paymentMethod || 'CASH').toUpperCase();
      if (pm === 'CASH') entry.cashAmount += net;
      else if (pm === 'CARD' || pm === 'TERMINAL') entry.cardAmount += net;
      else entry.electronicAmount += net;
    }
  }

  const expectedDrawerCash = activeShift ? Number(activeShift.expected_cash || 0) : Number(pos.totals.cashAmount || 0);
  const reportedActualCash = actualCash !== undefined ? Number(actualCash) : activeShift?.actual_cash;
  const cashDiscrepancyUzs =
    reportedActualCash !== undefined ? Math.round(reportedActualCash - expectedDrawerCash) : 0;

  const discrepancies: string[] = [];
  if (Math.abs(cashDiscrepancyUzs) > 0) {
    discrepancies.push(
      `Kassa naqd farqi: kutilgan ${expectedDrawerCash.toLocaleString()} so‘m vs haqiqiy ${Number(reportedActualCash).toLocaleString()} so‘m (${cashDiscrepancyUzs > 0 ? '+' : ''}${cashDiscrepancyUzs.toLocaleString()} so‘m)`
    );
  }
  if (activeShift) {
    const ageH = Math.round((Date.now() - new Date(activeShift.opened_at).getTime()) / 3600_000);
    if (ageH >= 16) {
      discrepancies.push(`Smena #${activeShift.shift_number} (${activeShift.cashier_name}) ${ageH} soatdan beri ochiq.`);
    }
  }

  const recentOperations = offSales.slice(0, 10).map((s) => ({
    id: s.id,
    type: `POS ${s.paymentMethod} #${s.receiptNumber}`,
    amount: Number(s.netPaidAmount ?? s.totalAmount ?? 0),
    actor: s.cashierName || 'Kassir',
    timestamp: s.createdAt || s.device_created_at || new Date().toISOString(),
  }));

  return {
    date: targetDate,
    activeShift,
    closedShiftsToday,
    cashierBreakdown: Array.from(cashierMap.values()),
    totals: {
      realizedRevenue: Math.round(pos.totals.realizedRevenue || 0),
      offlineRevenue: Math.round(pos.offline.revenue || 0),
      onlineRevenue: Math.round(pos.online.realizedRevenue || 0),
      cashAmount: Math.round(pos.totals.cashAmount || 0),
      cardAmount: Math.round(pos.totals.cardAmount || 0),
      electronicAmount: Math.round((pos.totals.clickAmount || 0) + (pos.totals.paymeAmount || 0)),
      discountsTotal: Math.round(discountsTotal),
      returnsAmount: Math.round(pos.totals.refundedAmount || 0),
      expectedDrawerCash,
      reportedActualCash,
      cashDiscrepancyUzs,
    },
    discrepancies,
    recentOperations,
  };
}

export function generateShiftHandoverReport(
  authContext: UserAuthContext,
  operationalNotes?: string,
  date?: string
): AiShiftHandoverReport {
  const shiftDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : getTashkentDateString();
  const closing = getPosClosingSummary(shiftDate);
  const pos = db.getPosDashboardReport({ date: shiftDate });
  const returnsToday = db
    .getCustomerReturns()
    .returns.filter((r) => (r.createdAt || '').startsWith(shiftDate) && r.workflowStatus !== 'REJECTED');
  const openTasks = listAiTasks().filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED');
  const negStockCount = db.getProducts(true).filter((p) => !p.is_deleted && Number(p.stock_quantity ?? 0) < 0).length;

  const report: AiShiftHandoverReport = {
    id: `aihandover-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    shiftDate,
    shiftId: closing.activeShift?.id,
    shiftNumber: closing.activeShift ? String(closing.activeShift.shift_number) : undefined,
    preparedById: authContext.userId || 'admin',
    preparedByName: authContext.userName || 'Administrator',
    status: 'DRAFT',
    salesDuringShift: closing.totals.realizedRevenue,
    transactionsCount: pos.totals.totalTransactions,
    cashTotal: closing.totals.cashAmount,
    cardTotal: closing.totals.cardAmount,
    electronicTotal: closing.totals.electronicAmount,
    returnsCount: returnsToday.length,
    returnsAmount: returnsToday.reduce((s, r) => s + Number(r.totalRefundAmount || 0), 0),
    pendingOrdersCount: pos.online.pendingOrdersCount,
    unresolvedIssues: [...closing.discrepancies],
    inventoryDiscrepanciesCount: negStockCount,
    uncompletedTasksCount: openTasks.length,
    operationalNotes: operationalNotes?.trim() || `${shiftDate} kunlik smena topshirish loyihasi.`,
    createdAt: new Date().toISOString(),
  };

  return db.upsertAiShiftHandover(report);
}

// =========================================================================
// 4. AI BUSINESS ADVISOR (5-PART STRUCTURED INSIGHTS)
// =========================================================================
export function generateBusinessAdvisorInsights(): AiBusinessAdvisorResponse {
  const analytics30 = computeComprehensiveAnalytics('30d');
  const reorderPlan = generateSmartReorderPlan(14);
  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.is_active !== false);
  const insights: AiRecommendationItem[] = [];

  // Insight 1: Top-selling stockout or low stock
  const riskyTop = analytics30.topSellingProducts.filter((p) => p.currentStock <= 5);
  if (riskyTop.length > 0) {
    const first = riskyTop[0];
    insights.push({
      id: 'adv-top-stockout',
      priority: first.currentStock <= 0 ? 'CRITICAL' : 'HIGH',
      title: `Eng xaridorgir tovarda zaxira xavfi: ${first.name}`,
      observation: `"${first.name}" oxirgi 30 kunda ${first.unitsSold} dona sotilgan, lekin qoldig‘i hozir atigi ${first.currentStock} dona.`,
      supportingData: `30 kunlik tushum: ${first.revenue.toLocaleString()} so‘m | Foyda: ${first.profit.toLocaleString()} so‘m | Jami xavfdagi xit tovarlar: ${riskyTop.length} ta.`,
      businessImpact: 'Do‘kon lokomotiv tovarining tugashi savat o‘rtacha cheki va kunlik tushumni bevosita pasaytiradi.',
      recommendedAction: `Smart Reordering orqali "${first.name}" uchun kamida 14 kunlik zaxira buyurtmasini tayyorlang.`,
      expectedResult: `[TAXMIN] Oylik ~${first.revenue.toLocaleString()} so‘mlik savdo oqimi saqlab qolinadi.`,
      isEstimate: true,
      targetTab: 'intake',
      isSuperEngineTab: true,
    });
  }

  // Insight 2: Low or negative margin products
  const lowMargins = products
    .filter((p) => (p.cost_price || 0) > 0 && p.price > 0)
    .map((p) => ({
      p,
      margin: ((p.price - (p.cost_price || 0)) / p.price) * 100,
    }))
    .filter((x) => x.margin < 10)
    .sort((a, b) => a.margin - b.margin);

  if (lowMargins.length > 0) {
    const worst = lowMargins[0];
    insights.push({
      id: 'adv-low-margin',
      priority: worst.margin <= 0 ? 'CRITICAL' : 'HIGH',
      title: 'Past va manfiy marjali mahsulotlar narxini optimallashtirish',
      observation: `${lowMargins.length} ta mahsulotda yalpi marja 10% dan past (eng past: "${worst.p.name_uz}" — ${worst.margin.toFixed(1)}%).`,
      supportingData: `Sotuv narxi: ${worst.p.price.toLocaleString()} so‘m | Tannarx: ${(worst.p.cost_price || 0).toLocaleString()} so‘m.`,
      businessImpact: 'Kassa xarajatlari, yetkazib berish va keshbekdan so‘ng ushbu tovarlar sof zarar keltirishi mumkin.',
      recommendedAction: 'Module 24 Smart Price Manager orqali minimal 15-18% marjani hisoblab ko‘rib chiqing (tasdiq asosida).',
      expectedResult: `[TAXMIN] Yalpi foyda marjasi +2%–4% ga yaxshilanishi mumkin.`,
      isEstimate: true,
      targetTab: 'pricing',
      isSuperEngineTab: true,
    });
  }

  // Insight 3: Dead / zero-cost inventory capital
  const highStockSlow = analytics30.bottomSellingProducts.filter((p) => p.currentStock >= 15);
  if (highStockSlow.length > 0) {
    const sample = highStockSlow[0];
    insights.push({
      id: 'adv-slow-stock',
      priority: 'MEDIUM',
      title: 'Aylanmasi sekin qoldiqlardan aylanma mablag‘ni bo‘shatish',
      observation: `${highStockSlow.length} ta mahsulotda yuqori qoldiq bo‘lishiga qaramay sotuv juda past.`,
      supportingData: `Misol: "${sample.name}" — qoldiq ${sample.currentStock} dona, 30 kunlik sotuv ${sample.unitsSold} dona.`,
      businessImpact: 'Ombordagi mablag‘ muzlab turibdi va yaroqlilik muddati xavfi oshadi.',
      recommendedAction: 'Ushbu guruhga 5-10% lik maqsadli aksiya yoki promo-kod tayyorlash tavsiya etiladi.',
      expectedResult: '[TAXMIN] Sekin aylanuvchi zaxiralar tezroq naqd pulga aylanadi.',
      isEstimate: true,
      targetTab: 'marketing',
      isSuperEngineTab: true,
    });
  }

  // Insight 4: Reorder budget summary
  if (reorderPlan.itemsCount > 0) {
    insights.push({
      id: 'adv-reorder-budget',
      priority: 'HIGH',
      title: '14 kunlik xarid byudjeti va zaxira rejasi',
      observation: `${reorderPlan.itemsCount} ta mahsulotni zaxiralash uchun taxminiy xarid rejasi aniqlandi.`,
      supportingData: `Taxminiy umumiy xarid qiymati: ${reorderPlan.totalEstimatedCostUzs.toLocaleString()} so‘m.`,
      businessImpact: 'Oldindan byudjet ajratilmasa, ta’minot uzilishlari yuzaga keladi.',
      recommendedAction: 'Smart Reordering ro‘yxatidan eng kritik tovarlarga PO (xarid buyurtmasi) yuboring.',
      expectedResult: '[TAXMIN] Kelgusi 2 hafta davomida uzluksiz assortiment ta’minlanadi.',
      isEstimate: true,
      targetTab: 'intake',
      isSuperEngineTab: true,
    });
  }

  // Insight 5: Revenue trend & conversion
  insights.push({
    id: 'adv-rev-trend',
    priority: 'INFO',
    title: '30 kunlik savdo dinamikasi va takroriy xaridlar tahlili',
    observation: `Oxirgi 30 kunda jami ${Math.round(analytics30.kpis.grossRevenue).toLocaleString()} so‘m tushum (${analytics30.kpis.totalOrders} ta buyurtma) qayd etildi.`,
    supportingData: `O‘rtacha chek: ${Math.round(analytics30.kpis.averageCheck).toLocaleString()} so‘m | Takroriy xarid ulushi: ${analytics30.kpis.repeatPurchaseRatePercent}%.`,
    businessImpact: 'Mijozlarni qayta xaridga rag‘batlantirish marketing xarajatini kamaytiradi.',
    recommendedAction: 'Keshbek va haftalik chegirma takliflarini top xaridorlarga yo‘naltiring.',
    expectedResult: '[TAXMIN] Takroriy buyurtmalar sonini barqaror oshirish.',
    isEstimate: true,
    targetTab: 'statistics',
    isSuperEngineTab: true,
  });

  return {
    generatedAt: new Date().toISOString(),
    periodAnalyzed: '30d',
    insights,
  };
}

// =========================================================================
// 5. PREDICTIVE ANALYTICS ENGINE ([PROGNOZ] + HONEST INSUFFICIENT_DATA)
// =========================================================================
export function generatePredictiveForecast(horizonDays: number = 7): AiPredictiveForecastReport {
  const safeHorizon = Math.min(30, Math.max(3, Number(horizonDays) || 7));
  const today = getTashkentDateString();
  const orders = db.getOrders().filter((o) => !String(o.status).toLowerCase().includes('bekor') && !String(o.status).toLowerCase().includes('cancel'));
  const offlineSales = db.getOfflineSales().filter((s) => s.status !== 'CANCELLED' && s.status !== 'REFUNDED');

  const dailyRev = new Map<string, number>();
  for (const o of orders) {
    const dt = o.business_date || getTashkentDateString(o.created_at || (o as any).createdAt);
    if (dt) dailyRev.set(dt, (dailyRev.get(dt) || 0) + Number(o.total || 0));
  }
  for (const s of offlineSales) {
    const dt = s.business_date || getTashkentDateString(s.device_created_at || s.createdAt);
    if (dt) dailyRev.set(dt, (dailyRev.get(dt) || 0) + Math.max(0, Number(s.netPaidAmount ?? s.totalAmount ?? 0) - Number(s.refundedAmount || 0)));
  }

  // Last 14 calendar days up to yesterday/today
  const historySeries: Array<{ date: string; actualRevenue: number; isForecast: false }> = [];
  for (let i = 13; i >= 0; i--) {
    const dStr = addDaysToDateStr(today, -i);
    historySeries.push({ date: dStr, actualRevenue: Math.round(dailyRev.get(dStr) || 0), isForecast: false });
  }

  const activeDays = Array.from(dailyRev.entries()).filter(([, val]) => val > 0);
  const historyDaysUsed = activeDays.length;

  const completeness: AiPredictiveForecastReport['completeness'] =
    historyDaysUsed >= 14 ? 'COMPLETE' : historyDaysUsed >= 5 ? 'PARTIAL' : 'INSUFFICIENT_DATA';

  if (completeness === 'INSUFFICIENT_DATA') {
    const sumActive = activeDays.reduce((s, [, v]) => s + v, 0);
    const avg = historyDaysUsed > 0 ? Math.round(sumActive / historyDaysUsed) : 0;
    const reorderPlan = generateSmartReorderPlan(safeHorizon);
    return {
      generatedAt: new Date().toISOString(),
      horizonDays: safeHorizon,
      historyDaysUsed,
      completeness: 'INSUFFICIENT_DATA',
      confidencePercent: historyDaysUsed * 8,
      disclaimer: `[PROGNOZ — MA’LUMOT YETARLI EMAS] Bazada atigi ${historyDaysUsed} kunlik faol savdo tarixi mavjud (ishonchli statistik prognoz uchun kamida 5-14 kunlik savdo tarixi zarur).`,
      metrics: {
        avgDailyRevenue: avg,
        projectedRevenueTotal: avg * safeHorizon,
        projectedDailyRevenue: avg,
        projectedCashInflow: Math.round(avg * safeHorizon * 0.92),
        projectedPurchaseNeedUzs: reorderPlan.totalEstimatedCostUzs,
      },
      revenueSeries: historySeries,
      topDemandForecasts: [],
    };
  }

  // Weighted average + gentle linear slope over recent 14 days
  const activeVals = activeDays.sort((a, b) => a[0].localeCompare(b[0])).slice(-14).map(([, v]) => v);
  const n = activeVals.length;
  const avgDailyRevenue = Math.round(activeVals.reduce((s, v) => s + v, 0) / n);
  const recentAvg = Math.round(activeVals.slice(-Math.min(5, n)).reduce((s, v) => s + v, 0) / Math.min(5, n));
  const earlierAvg = Math.round(activeVals.slice(0, Math.min(5, n)).reduce((s, v) => s + v, 0) / Math.min(5, n));
  const trendRatio = earlierAvg > 0 ? Math.max(-0.25, Math.min(0.25, (recentAvg - earlierAvg) / earlierAvg)) : 0;
  const projectedDailyRevenue = Math.max(0, Math.round(avgDailyRevenue * (1 + trendRatio * 0.4)));
  const projectedRevenueTotal = projectedDailyRevenue * safeHorizon;

  const forecastSeries: AiPredictiveForecastReport['revenueSeries'] = [...historySeries];
  for (let i = 1; i <= safeHorizon; i++) {
    const dStr = addDaysToDateStr(today, i);
    const est = projectedDailyRevenue;
    forecastSeries.push({
      date: dStr,
      forecastRevenue: est,
      lowerBound: Math.round(est * 0.85),
      upperBound: Math.round(est * 1.15),
      isForecast: true,
    });
  }

  const reorderPlan = generateSmartReorderPlan(safeHorizon);
  const pos7 = db.getPosDashboardReport({
    startDate: addDaysToDateStr(today, -7),
    endDate: today,
  });
  const total7 = Math.max(1, pos7.totals.realizedRevenue);
  const cashAndCardRatio = Math.min(1, (pos7.totals.cashAmount + pos7.totals.cardAmount + pos7.totals.clickAmount + pos7.totals.paymeAmount) / total7);

  // Product demand forecasts
  const products = db.getProducts(true).filter((p) => !p.is_deleted && p.is_active !== false);
  const d30Ms = Date.now() - 30 * 86400_000;
  const soldMap = new Map<string, number>();
  for (const o of orders) {
    if (new Date(o.created_at || (o as any).createdAt || 0).getTime() < d30Ms) continue;
    for (const it of o.items || []) {
      const pid = String(it.product_id || it.productId || '');
      if (pid) soldMap.set(pid, (soldMap.get(pid) || 0) + Number(it.quantity || 0));
    }
  }
  for (const s of offlineSales) {
    if (new Date(s.device_created_at || s.createdAt || 0).getTime() < d30Ms) continue;
    for (const it of s.items || []) {
      const pid = String(it.productId || '');
      if (pid) soldMap.set(pid, (soldMap.get(pid) || 0) + Number(it.quantity || 0));
    }
  }

  const topDemandForecasts = products
    .map((p) => {
      const totalSold = soldMap.get(p.id) || 0;
      if (totalSold <= 0) return null;
      const dailyAvg = Math.round((totalSold / Math.max(1, Math.min(30, historyDaysUsed))) * 100) / 100;
      const stock = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
      return {
        productId: p.id,
        name: p.name_uz || p.nameUz || 'Mahsulot',
        currentStock: stock,
        dailyAvgUnits: dailyAvg,
        projectedDemandUnits: Math.ceil(dailyAvg * safeHorizon),
        daysUntilDepletion: dailyAvg > 0 ? Math.round((stock / dailyAvg) * 10) / 10 : null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort((a, b) => b.projectedDemandUnits - a.projectedDemandUnits)
    .slice(0, 12);

  const confidencePercent = Math.min(92, Math.round(45 + historyDaysUsed * 1.5));

  return {
    generatedAt: new Date().toISOString(),
    horizonDays: safeHorizon,
    historyDaysUsed,
    completeness,
    confidencePercent,
    disclaimer: `[PROGNOZ] Barcha kelajak ko‘rsatkichlari oxirgi ${historyDaysUsed} kunlik haqiqiy tarixga asoslangan statistik taxmindir.`,
    metrics: {
      avgDailyRevenue,
      projectedRevenueTotal,
      projectedDailyRevenue,
      projectedCashInflow: Math.round(projectedRevenueTotal * cashAndCardRatio),
      projectedPurchaseNeedUzs: reorderPlan.totalEstimatedCostUzs,
    },
    revenueSeries: forecastSeries,
    topDemandForecasts,
  };
}
