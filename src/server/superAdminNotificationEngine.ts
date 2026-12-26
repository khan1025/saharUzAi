import { db } from '../services/database';
import {
  ADMIN_NOTIFICATION_CATALOG,
  AdminNotificationCategory,
  DailyReportDispatchLog,
  LegacyCompatiblePriority,
  LegacyNotificationCategoryInput,
  NotificationHistoryEntry,
  NotificationPriority,
  NotificationRecipientRole,
  SuperAdminNotificationSettings,
  getCategoryMeta,
  isTimeInQuietHours,
  mapStaffRoleToNotificationRole,
  normalizeNotificationPriority,
  resolveCanonicalCategoryAndEvent,
  toAppNotificationPriority,
} from '../config/superAdminNotificationConfig';
import type { AppNotification, AppNotificationType } from '../types';
import { toCanonicalStatus } from '../types';
import { checkAndRunScheduledMultiBranchDailyReport } from './branchDailyReportService';

export interface AdminNotificationActor {
  id?: string;
  name?: string;
  role?: string;
  telegramId?: string;
}

export interface DirectTelegramTarget {
  chatId: string;
  role?: NotificationRecipientRole | 'CUSTOMER';
  recipientId?: string;
  recipientLabel?: string;
  replyMarkup?: any;
}

export interface AdminNotificationEventInput {
  category: LegacyNotificationCategoryInput;
  eventKey: string;
  titleUz: string;
  titleRu?: string;
  bodyUz: string;
  bodyRu?: string;
  actor?: AdminNotificationActor;
  actionLabel?: string;
  entityType?: string;
  entityId?: string;
  entityLabel?: string;
  targetModule?: string;
  priority?: LegacyCompatiblePriority;
  branchId?: string;
  branchName?: string;
  targetRoles?: NotificationRecipientRole[];
  directTelegramTargets?: DirectTelegramTarget[];
  skipAdminBroadcast?: boolean; // Useful for purely customer/courier directed events
  templateVars?: Record<string, string | number | undefined>;
  idempotencyKey?: string;
  eventId?: string;
  transactionId?: string;
  taskId?: string;
  orderId?: string;
  occurrenceId?: string;
  aggregateKey?: string;
  aggregateWindowMs?: number;
  superAdminOnly?: boolean;
  isTest?: boolean;
  bypassPolicyForCriticalTest?: boolean;
  extraData?: Record<string, any>;
}

export interface EmitAdminNotificationResult {
  dispatched: boolean;
  skipped?: boolean;
  deduplicated?: boolean;
  aggregated?: boolean;
  reason?: string;
  inAppSent: boolean;
  telegramSent: boolean;
  telegramSentCount?: number;
  telegramFailedCount?: number;
  telegramError?: string;
  notification?: AppNotification;
  historyIds?: string[];
}

export type TelegramSendFn = (
  chatId: string,
  htmlText: string,
  options?: { reply_markup?: any }
) => Promise<{ ok: boolean; error?: string; messageId?: number }>;

const CATEGORY_EMOJI: Record<AdminNotificationCategory, string> = {
  orders: '📦',
  inventory: '🏬',
  products: '🏷️',
  finance: '💰',
  pos: '🧾',
  branches: '🏢',
  customers: '👥',
  delivery: '🚚',
  admins: '🛡️',
  reports: '📊',
  system: '⚙️',
  security: '🔐',
  ai: '🤖',
};

const CATEGORY_TO_NOTIF_TYPE: Record<AdminNotificationCategory, AppNotificationType> = {
  orders: 'ORDER_UPDATE',
  inventory: 'ADMIN_LOW_STOCK',
  products: 'SYSTEM',
  finance: 'SYSTEM',
  pos: 'SYSTEM',
  branches: 'SYSTEM',
  customers: 'SYSTEM',
  delivery: 'ORDER_UPDATE',
  admins: 'SYSTEM',
  reports: 'SYSTEM',
  system: 'SYSTEM',
  security: 'SYSTEM',
  ai: 'SYSTEM',
};

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getTashkentClock(now: Date = new Date()): {
  dateYmd: string;
  timeHHmm: string;
  dayOfWeek: number;
  weekKey: string;
  formattedFull: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour') === '24' ? '00' : get('hour');
  const minute = get('minute');
  const second = get('second');
  const weekdayStr = get('weekday').toLowerCase();
  const weekdayMap: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };
  const dayOfWeek = weekdayMap[weekdayStr.slice(0, 3)] ?? now.getUTCDay();

  // ISO-like Monday week key in Tashkent calendar
  const dObj = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const jan1 = new Date(Date.UTC(Number(year), 0, 1));
  const diffDays = Math.floor((dObj.getTime() - jan1.getTime()) / 86400000);
  const weekNum = Math.max(1, Math.ceil((diffDays + jan1.getUTCDay() + 1) / 7));

  return {
    dateYmd: `${year}-${month}-${day}`,
    timeHHmm: `${hour}:${minute}`,
    dayOfWeek,
    weekKey: `${year}-W${String(weekNum).padStart(2, '0')}`,
    formattedFull: `${day}.${month}.${year} ${hour}:${minute}:${second} (Toshkent)`,
  };
}

interface ResolvedEffectivePolicy {
  category: AdminNotificationCategory;
  eventKey: string;
  enabled: boolean;
  skipReason?: string;
  channels: { inApp: boolean; telegram: boolean; email: boolean };
  priority: NotificationPriority;
  roles: NotificationRecipientRole[];
  branchIds: string[];
  schedule: 'realtime' | 'daily_digest' | 'weekly_digest';
  templateUz?: string;
  templateRu?: string;
  quietHoursActive: boolean;
  allowCriticalOverride: boolean;
}

class SuperAdminNotificationEngine {
  private persistHandler: (() => void) | null = null;
  private notificationBroadcastHandler: ((notification: AppNotification) => void) | null = null;
  private telegramSender: TelegramSendFn | null = null;
  private getSuperAdminChatIdFn: (() => string) | null = null;
  private lastTelegramError: string | null = null;
  private lastTelegramSuccessAt: string | null = null;

  // Lightweight security anomaly trackers (in-memory sliding windows)
  private failedLoginAttempts = new Map<string, number[]>();
  private knownAdminDevices = new Map<string, Set<string>>();
  private schedulerInterval: ReturnType<typeof setInterval> | null = null;
  private retryInFlight = false;
  private instanceOwner = `notif-eng-${process.pid}-${Math.random().toString(36).slice(2, 7)}`;

  public configure(opts: {
    persistHandler?: () => void;
    onNotificationPersisted?: (notification: AppNotification) => void;
    telegramSender?: TelegramSendFn;
    getSuperAdminChatId?: () => string;
  }) {
    if (opts.persistHandler !== undefined) this.persistHandler = opts.persistHandler;
    if (opts.onNotificationPersisted !== undefined) this.notificationBroadcastHandler = opts.onNotificationPersisted;
    if (opts.telegramSender !== undefined) this.telegramSender = opts.telegramSender;
    if (opts.getSuperAdminChatId !== undefined) this.getSuperAdminChatIdFn = opts.getSuperAdminChatId;
  }

  public getTelegramStatus() {
    const tokenConfigured = Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim()) || Boolean(this.telegramSender);
    const chatId = this.resolveSuperAdminChatId();
    const maskedChatId = chatId
      ? chatId.length > 4
        ? `${chatId.slice(0, 2)}***${chatId.slice(-3)}`
        : '***'
      : null;
    return {
      configured: tokenConfigured,
      superAdminLinked: Boolean(chatId),
      superAdminChatIdMasked: maskedChatId,
      healthy: tokenConfigured && Boolean(chatId) && !this.lastTelegramError,
      lastError: this.lastTelegramError,
      lastSuccessAt: this.lastTelegramSuccessAt,
    };
  }

  private resolveSuperAdminChatId(): string {
    if (this.getSuperAdminChatIdFn) {
      const id = String(this.getSuperAdminChatIdFn() || '').trim();
      if (id) return id;
    }
    const envId = String(process.env.SUPER_ADMIN_ID || process.env.SUPER_ADMIN_TELEGRAM_ID || '').trim();
    if (envId) return envId;
    const superAdmin = db.getAdmins().find((a) => a.role === 'super_admin' && a.telegram_id);
    return superAdmin?.telegram_id ? String(superAdmin.telegram_id).trim() : '';
  }

  private resolveEventMeta(category: AdminNotificationCategory, eventKey: string) {
    const catMeta = getCategoryMeta(category);
    const evMeta = catMeta?.events.find((e) => e.key === eventKey);
    return { catMeta, evMeta };
  }

  /**
   * Resolves effective rules combining Global Settings -> Category -> Individual Event -> Branch Override -> Quiet Hours.
   */
  public resolveEffectivePolicy(
    settings: SuperAdminNotificationSettings,
    rawCategory: LegacyNotificationCategoryInput,
    rawEventKey: string,
    branchId?: string,
    clockTimeHHmm?: string
  ): ResolvedEffectivePolicy {
    const { category, eventKey } = resolveCanonicalCategoryAndEvent(rawCategory, rawEventKey);
    const { evMeta } = this.resolveEventMeta(category, eventKey);
    const catSetting = settings.categories?.[category];
    const evConfig = catSetting?.eventConfigs?.[eventKey];

    const defaultPriority = evMeta?.priority || 'MEDIUM';
    const defaultRoles = evMeta?.defaultRoles || ['SUPER_ADMIN'];

    let enabled = true;
    let skipReason: string | undefined;

    if (!catSetting || !catSetting.enabled) {
      enabled = false;
      skipReason = 'category_disabled';
    } else if (catSetting.events?.[eventKey] === false || evConfig?.enabled === false) {
      enabled = false;
      skipReason = 'event_disabled';
    }

    let channels = {
      inApp: Boolean(evConfig?.channels?.inApp ?? catSetting?.channels?.inApp ?? true),
      telegram: Boolean(evConfig?.channels?.telegram ?? catSetting?.channels?.telegram ?? true),
      email: Boolean(evConfig?.channels?.email ?? catSetting?.channels?.email ?? false),
    };

    if (category === 'reports' && eventKey === 'daily_summary_report' && settings.dailyReport) {
      if (!settings.dailyReport.enabled) {
        enabled = false;
        skipReason = 'daily_report_disabled';
      }
      channels = {
        inApp: Boolean(settings.dailyReport.channels?.inApp),
        telegram: Boolean(settings.dailyReport.channels?.telegram),
        email: Boolean(settings.dailyReport.channels?.email),
      };
    }

    if (category === 'reports' && eventKey === 'weekly_digest_report' && settings.weeklyDigest) {
      if (!settings.weeklyDigest.enabled) {
        enabled = false;
        skipReason = 'weekly_digest_disabled';
      }
      channels = {
        inApp: Boolean(settings.weeklyDigest.channels?.inApp),
        telegram: Boolean(settings.weeklyDigest.channels?.telegram),
        email: Boolean(settings.weeklyDigest.channels?.email),
      };
    }

    let priority: NotificationPriority = evConfig?.priority || defaultPriority;
    let roles: NotificationRecipientRole[] =
      Array.isArray(evConfig?.roles) && evConfig.roles.length > 0 ? evConfig.roles : defaultRoles;
    const branchIds: string[] = Array.isArray(evConfig?.branchIds) ? evConfig.branchIds : [];
    let schedule: 'realtime' | 'daily_digest' | 'weekly_digest' = evConfig?.schedule || 'realtime';
    let templateUz = evConfig?.templateUz;
    let templateRu = evConfig?.templateRu;

    // Event-level branch whitelist check
    if (enabled && branchIds.length > 0 && branchId && !branchIds.includes(branchId)) {
      enabled = false;
      skipReason = 'branch_filtered';
    }

    // Apply per-branch override policy if branchId exists
    const brOverride = branchId ? settings.branchOverrides?.[branchId] : undefined;
    if (brOverride) {
      if (brOverride.enabled === false) {
        enabled = false;
        skipReason = 'branch_notifications_disabled';
      } else {
        const brCat = brOverride.categories?.[category];
        if (brCat) {
          if (brCat.enabled === false) {
            enabled = false;
            skipReason = 'branch_category_disabled';
          }
          if (brCat.channels) {
            channels = {
              inApp: typeof brCat.channels.inApp === 'boolean' ? brCat.channels.inApp : channels.inApp,
              telegram: typeof brCat.channels.telegram === 'boolean' ? brCat.channels.telegram : channels.telegram,
              email: typeof brCat.channels.email === 'boolean' ? brCat.channels.email : channels.email,
            };
          }
          const brEvBool = brCat.events?.[eventKey];
          const brEvCfg = brCat.eventConfigs?.[eventKey];
          if (brEvBool === false || brEvCfg?.enabled === false) {
            enabled = false;
            skipReason = 'branch_event_disabled';
          } else if (brEvBool === true || brEvCfg?.enabled === true) {
            // Branch override may re-enable if global category is active
            if (catSetting?.enabled) {
              enabled = true;
              skipReason = undefined;
            }
          }
          if (brEvCfg) {
            if (brEvCfg.channels) {
              channels = {
                inApp: typeof brEvCfg.channels.inApp === 'boolean' ? brEvCfg.channels.inApp : channels.inApp,
                telegram: typeof brEvCfg.channels.telegram === 'boolean' ? brEvCfg.channels.telegram : channels.telegram,
                email: typeof brEvCfg.channels.email === 'boolean' ? brEvCfg.channels.email : channels.email,
              };
            }
            if (brEvCfg.priority) priority = normalizeNotificationPriority(brEvCfg.priority);
            if (Array.isArray(brEvCfg.roles) && brEvCfg.roles.length > 0) roles = brEvCfg.roles;
            if (brEvCfg.schedule) schedule = brEvCfg.schedule;
            if (brEvCfg.templateUz) templateUz = brEvCfg.templateUz;
            if (brEvCfg.templateRu) templateRu = brEvCfg.templateRu;
          }
        }
      }
    }

    // Quiet Hours evaluation
    const qh = {
      ...settings.quietHours,
      ...(brOverride?.quietHours || {}),
    };
    const nowHHmm = clockTimeHHmm || getTashkentClock().timeHHmm;
    const quietHoursActive = Boolean(
      qh?.enabled && isTimeInQuietHours(nowHHmm, qh.startTime || '23:00', qh.endTime || '07:00')
    );

    if (enabled && !channels.inApp && !channels.telegram && !channels.email) {
      enabled = false;
      skipReason = 'all_channels_disabled';
    }

    return {
      category,
      eventKey,
      enabled,
      skipReason,
      channels,
      priority,
      roles,
      branchIds,
      schedule,
      templateUz,
      templateRu,
      quietHoursActive,
      allowCriticalOverride: qh?.allowCriticalOverride !== false,
    };
  }

  private renderTemplate(
    template: string | undefined,
    fallback: string,
    vars: Record<string, string | number | undefined>
  ): string {
    if (!template || !template.trim()) return fallback;
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, key) => {
      const val = vars[key];
      return val !== undefined && val !== null ? String(val) : '';
    });
  }

  private resolveBranchMeta(branchId?: string, branchName?: string): { branchId?: string; branchName?: string } {
    if (!branchId && !branchName) return {};
    const branch = branchId ? db.getBranchById(branchId) : db.resolveBranchRef(branchName);
    return {
      branchId: branch?.id || branchId,
      branchName: branch?.name || branchName || branchId,
    };
  }

  private resolveTelegramRecipientsForRoles(
    roles: NotificationRecipientRole[],
    branchId?: string,
    directTargets?: DirectTelegramTarget[],
    superAdminOnly?: boolean
  ): Array<{ chatId: string; role: NotificationRecipientRole | 'CUSTOMER'; recipientId?: string; recipientLabel: string; replyMarkup?: any }> {
    const out = new Map<
      string,
      { chatId: string; role: NotificationRecipientRole | 'CUSTOMER'; recipientId?: string; recipientLabel: string; replyMarkup?: any }
    >();

    // Explicit direct targets (e.g. specific assigned courier or customer)
    if (Array.isArray(directTargets)) {
      for (const dt of directTargets) {
        const cleanChat = String(dt.chatId || '').trim();
        if (!cleanChat) continue;
        out.set(cleanChat, {
          chatId: cleanChat,
          role: dt.role || 'CUSTOMER',
          recipientId: dt.recipientId,
          recipientLabel: dt.recipientLabel || cleanChat,
          replyMarkup: dt.replyMarkup,
        });
      }
    }

    const roleSet = new Set(roles);
    const superChat = this.resolveSuperAdminChatId();
    if (superChat && (superAdminOnly || roleSet.has('SUPER_ADMIN'))) {
      out.set(superChat, {
        chatId: superChat,
        role: 'SUPER_ADMIN',
        recipientId: 'adm-super',
        recipientLabel: 'Super Admin',
      });
    }

    if (!superAdminOnly) {
      const admins = db.getAdmins();
      for (const adm of admins) {
        if (!adm || adm.is_active === false || adm.status === 'Nofaol') continue;
        const tgId = String(adm.telegram_id || '').trim();
        if (!tgId) continue;
        const notifRole = mapStaffRoleToNotificationRole(adm.role);
        if (!roleSet.has(notifRole)) continue;
        if (notifRole !== 'SUPER_ADMIN' && branchId && adm.branch_id && adm.branch_id !== branchId) {
          continue;
        }
        if (!out.has(tgId)) {
          out.set(tgId, {
            chatId: tgId,
            role: notifRole,
            recipientId: adm.id,
            recipientLabel: adm.name || adm.username || notifRole,
          });
        }
      }

      if (roleSet.has('COURIER') && (!directTargets || directTargets.length === 0)) {
        const couriers = db.getCouriers?.() || [];
        for (const c of couriers) {
          const tgId = String(c.telegramId || (c as any).telegram_id || '').trim();
          if (!tgId || String(c.status || '').toUpperCase() === 'INACTIVE') continue;
          if (branchId && (c as any).branch_id && (c as any).branch_id !== branchId) continue;
          if (!out.has(tgId)) {
            out.set(tgId, {
              chatId: tgId,
              role: 'COURIER',
              recipientId: c.id,
              recipientLabel: c.fullName || 'Kuryer',
            });
          }
        }
      }
    }

    return Array.from(out.values());
  }

  private formatTelegramHtml(
    category: AdminNotificationCategory,
    eventKey: string,
    titleText: string,
    bodyText: string,
    input: AdminNotificationEventInput,
    formattedTime: string,
    branchName?: string
  ): string {
    const emoji = CATEGORY_EMOJI[category] || '🔔';
    const { catMeta, evMeta } = this.resolveEventMeta(category, eventKey);
    const catLabel = catMeta?.labelUz || category;
    const lines: string[] = [
      `${emoji} <b>${escapeHtml(titleText)}</b>`,
      `<i>Bo‘lim: ${escapeHtml(catLabel)}${branchName ? ` • Filial: ${escapeHtml(branchName)}` : ''}</i>`,
      '',
      escapeHtml(bodyText),
    ];

    const metaLines: string[] = [];
    if (input.isTest) {
      metaLines.push(`🧪 <b>Turi:</b> TEST BILDIRISHNOMA`);
    }
    if (input.actor?.name) {
      const roleStr = input.actor.role ? ` (${escapeHtml(input.actor.role)})` : '';
      metaLines.push(`👤 <b>Bajardi:</b> ${escapeHtml(input.actor.name)}${roleStr}`);
    }
    if (input.actionLabel || evMeta?.labelUz) {
      metaLines.push(`⚡ <b>Amal:</b> ${escapeHtml(input.actionLabel || evMeta?.labelUz || eventKey)}`);
    }
    if (input.entityLabel || input.entityId) {
      metaLines.push(`🎯 <b>Obyekt:</b> ${escapeHtml(input.entityLabel || input.entityId || '')}`);
    }
    metaLines.push(`🕒 <b>Vaqt:</b> ${escapeHtml(formattedTime)}`);

    if (metaLines.length > 0) {
      lines.push('', ...metaLines);
    }

    return lines.join('\n');
  }

  public async sendTelegramToChat(
    chatId: string,
    htmlText: string,
    options?: { reply_markup?: any }
  ): Promise<{ ok: boolean; error?: string; messageId?: number }> {
    const targetChat = String(chatId || '').trim();
    if (!targetChat) {
      return { ok: false, error: 'Telegram Chat ID mavjud emas' };
    }

    try {
      if (this.telegramSender) {
        const res = await this.telegramSender(targetChat, htmlText, options);
        if (res.ok) {
          this.lastTelegramError = null;
          this.lastTelegramSuccessAt = new Date().toISOString();
          return res;
        }
        this.lastTelegramError = res.error || 'Telegram yuborishda xatolik';
        return { ok: false, error: this.lastTelegramError };
      }

      const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      if (!token) {
        return { ok: false, error: 'TELEGRAM_BOT_TOKEN sozlanmagan' };
      }

      const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: targetChat,
          text: htmlText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          ...(options?.reply_markup ? { reply_markup: options.reply_markup } : {}),
        }),
      });
      const json: any = await resp.json().catch(() => ({}));
      if (resp.ok && json?.ok) {
        this.lastTelegramError = null;
        this.lastTelegramSuccessAt = new Date().toISOString();
        return { ok: true, messageId: json?.result?.message_id };
      }
      const errMsg = json?.description || `HTTP ${resp.status}`;
      this.lastTelegramError = errMsg;
      return { ok: false, error: errMsg };
    } catch (err: any) {
      const errMsg = err?.message || 'Telegram tarmoq xatoligi';
      this.lastTelegramError = errMsg;
      return { ok: false, error: errMsg };
    }
  }

  /**
   * Centralized Pipeline:
   * Receive Event -> Settings & Branch Check -> Role & Channel Filtering -> Quiet Hours & Priority Check
   * -> Template Render -> Dispatch & Queue Retry -> History Persistence
   */
  public async emit(input: AdminNotificationEventInput): Promise<EmitAdminNotificationResult> {
    const now = new Date();
    const clock = getTashkentClock(now);
    const settings = db.getSuperAdminNotificationSettings();
    const { branchId, branchName } = this.resolveBranchMeta(input.branchId, input.branchName);
    const policy = this.resolveEffectivePolicy(settings, input.category, input.eventKey, branchId, clock.timeHHmm);

    const { catMeta, evMeta } = this.resolveEventMeta(policy.category, policy.eventKey);
    const targetModule = input.targetModule || evMeta?.targetModule || catMeta?.targetModule || 'dashboard';
    const effectivePriority = input.priority ? normalizeNotificationPriority(input.priority) : policy.priority;
    const superAdminOnly = input.superAdminOnly ?? Boolean(catMeta?.superAdminOnly);
    const eventLabelUz = evMeta?.labelUz || input.actionLabel || policy.eventKey;
    const eventId = input.eventId || `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const templateVars: Record<string, string | number | undefined> = {
      title: input.titleUz,
      body: input.bodyUz,
      branch: branchName || 'Barcha filiallar',
      actor: input.actor?.name || 'Tizim',
      entity: input.entityLabel || input.entityId || '',
      time: clock.formattedFull,
      priority: effectivePriority,
      ...(input.templateVars || {}),
    };

    const renderedTitle = input.titleUz;
    const renderedBody = this.renderTemplate(policy.templateUz, input.bodyUz, templateVars);

    const idempotencyKey = (
      input.idempotencyKey ||
      (input.eventId ? `op:${policy.category}:${policy.eventKey}:ev:${input.eventId}` : '') ||
      (input.transactionId ? `op:${policy.category}:${policy.eventKey}:tx:${input.transactionId}` : '')
    ).trim();

    const derivedOrderId =
      input.orderId || (input.entityType === 'order' ? input.entityId : undefined);
    const derivedTaskId =
      input.taskId || (input.entityType === 'ai_task' ? input.entityId : undefined);

    const historyIds: string[] = [];
    const recordHistory = (entry: Omit<NotificationHistoryEntry, 'id' | 'createdAt' | 'updatedAt'>) => {
      const h = db.addNotificationHistoryEntry({
        ...entry,
        taskId: entry.taskId ?? derivedTaskId,
        orderId: entry.orderId ?? derivedOrderId,
        occurrenceId: entry.occurrenceId ?? input.occurrenceId,
      });
      historyIds.push(h.id);
      return h;
    };

    // 1. Strict idempotency check BEFORE any dispatch using persistent registry + full history
    if (idempotencyKey && !input.isTest) {
      const existingRegistry = db.hasNotificationIdempotencyKey(idempotencyKey);
      const existingNotif = db.getAppNotifications().find((n) => {
        const meta = (n.data || {}) as Record<string, any>;
        return String(meta.idempotencyKey || '').trim() === idempotencyKey;
      });

      if (existingRegistry || existingNotif) {
        const priorDuplicateRows = db
          .getNotificationHistory({ limit: 500 })
          .items.filter((h) => h.idempotencyKey === idempotencyKey && h.isDuplicate).length;
        // Record up to 5 suppressed duplicate audit rows per key so Notification History shows duplicate tracking without bloating disk
        if (priorDuplicateRows < 5) {
          recordHistory({
            eventId,
            idempotencyKey,
            category: policy.category,
            eventKey: policy.eventKey,
            eventLabelUz,
            priority: effectivePriority,
            branchId,
            branchName,
            recipientRole: policy.roles[0] || 'SUPER_ADMIN',
            recipientLabel: 'Dublikat bloklandi',
            channel: 'system',
            status: 'SKIPPED',
            title: renderedTitle,
            body: renderedBody,
            skipReason: 'idempotent_duplicate',
            isDuplicate: true,
            retryCount: 0,
            maxRetries: 0,
            isTest: input.isTest,
          });
          this.persistHandler?.();
        }
        return {
          dispatched: false,
          deduplicated: true,
          reason: 'idempotent_duplicate',
          inAppSent: false,
          telegramSent: false,
          notification: existingNotif,
          historyIds,
        };
      }
    }

    // 2. Policy disabled -> log SKIPPED explicitly (and register idempotency if provided)
    if (!policy.enabled && !input.bypassPolicyForCriticalTest) {
      recordHistory({
        eventId,
        idempotencyKey: idempotencyKey || undefined,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority: effectivePriority,
        branchId,
        branchName,
        recipientRole: policy.roles[0] || 'SUPER_ADMIN',
        recipientLabel: 'Admin / Telegram',
        channel: 'system',
        status: 'SKIPPED',
        title: renderedTitle,
        body: renderedBody,
        skipReason: policy.skipReason || 'disabled_by_settings',
        retryCount: 0,
        maxRetries: 0,
        isTest: input.isTest,
      });
      if (idempotencyKey && !input.isTest) {
        db.registerNotificationIdempotencyKey({
          key: idempotencyKey,
          eventId,
          eventKey: policy.eventKey,
          category: policy.category,
          channel: 'system',
          status: 'SKIPPED',
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          taskId: derivedTaskId,
          orderId: derivedOrderId,
          occurrenceId: input.occurrenceId,
        });
      }
      this.persistHandler?.();
      return {
        dispatched: false,
        skipped: true,
        reason: policy.skipReason || 'disabled_by_settings',
        inAppSent: false,
        telegramSent: false,
        historyIds,
      };
    }

    // 3. Scheduled Digest suppression for non-digest realtime calls (unless explicitly reports/test)
    if (
      !input.isTest &&
      policy.category !== 'reports' &&
      (policy.schedule === 'daily_digest' || policy.schedule === 'weekly_digest')
    ) {
      recordHistory({
        eventId,
        idempotencyKey: idempotencyKey || undefined,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority: effectivePriority,
        branchId,
        branchName,
        recipientRole: policy.roles[0] || 'SUPER_ADMIN',
        recipientLabel: 'Digest navbati',
        channel: 'system',
        status: 'SKIPPED',
        title: renderedTitle,
        body: renderedBody,
        skipReason: `deferred_to_${policy.schedule}`,
        retryCount: 0,
        maxRetries: 0,
      });
      this.persistHandler?.();
      return {
        dispatched: false,
        skipped: true,
        reason: `deferred_to_${policy.schedule}`,
        inAppSent: false,
        telegramSent: false,
        historyIds,
      };
    }

    // 4. Aggregation window for repetitive alerts
    if (input.aggregateKey && input.aggregateWindowMs && input.aggregateWindowMs > 0 && !input.isTest) {
      const cutoff = now.getTime() - input.aggregateWindowMs;
      const existingAgg = db.getAppNotifications().find((n) => {
        if (n.isArchived) return false;
        const meta = (n.data || {}) as Record<string, any>;
        return (
          meta.audience === 'ADMIN' &&
          meta.aggregateKey === input.aggregateKey &&
          new Date(n.createdAt).getTime() >= cutoff
        );
      });
      if (existingAgg) {
        const meta = (existingAgg.data || {}) as Record<string, any>;
        const nextCount = (Number(meta.aggregatedCount) || 1) + 1;
        existingAgg.data = {
          ...meta,
          aggregatedCount: nextCount,
          lastOccurredAt: now.toISOString(),
        };
        existingAgg.bodyUz = `${renderedBody} (Oxirgi oynada ${nextCount} marta qayd etildi)`;
        existingAgg.read = false;
        existingAgg.status = 'unread';
        existingAgg.updatedAt = now.toISOString();
        this.persistHandler?.();
        return {
          dispatched: true,
          aggregated: true,
          inAppSent: true,
          telegramSent: false,
          notification: existingAgg,
        };
      }
    }

    // 5. In-App Channel (Admin Panel)
    let inAppSent = false;
    let createdNotif: AppNotification | undefined;
    const effectiveRoles = input.targetRoles && input.targetRoles.length > 0 ? input.targetRoles : policy.roles;

    if (policy.channels.inApp && !input.skipAdminBroadcast) {
      const notifType: AppNotificationType =
        policy.eventKey === 'product_out_of_stock'
          ? 'ADMIN_OUT_OF_STOCK'
          : policy.eventKey === 'product_low_stock'
          ? 'ADMIN_LOW_STOCK'
          : CATEGORY_TO_NOTIF_TYPE[policy.category] || 'SYSTEM';

      const beforeIds = new Set(db.getAppNotifications().map((n) => n.id));
      createdNotif = db.addAppNotification({
        customerId: undefined,
        type: notifType,
        titleUz: renderedTitle,
        titleRu: input.titleRu || renderedTitle,
        bodyUz: renderedBody,
        bodyRu: input.bodyRu || renderedBody,
        messageUz: renderedBody,
        messageRu: input.bodyRu || renderedBody,
        deepLink: targetModule,
        priority: toAppNotificationPriority(effectivePriority),
        data: {
          ...(input.extraData || {}),
          audience: 'ADMIN',
          superAdminOnly,
          category: policy.category,
          categoryLabelUz: catMeta?.labelUz || policy.category,
          eventKey: policy.eventKey,
          eventLabelUz,
          actionLabel: input.actionLabel || eventLabelUz,
          actorId: input.actor?.id,
          actorName: input.actor?.name,
          actorRole: input.actor?.role,
          entityType: input.entityType,
          entityId: input.entityId,
          entityLabel: input.entityLabel,
          branchId,
          branchName,
          roles: effectiveRoles,
          targetModule,
          idempotencyKey: idempotencyKey || undefined,
          eventId,
          transactionId: input.transactionId,
          aggregateKey: input.aggregateKey,
          aggregatedCount: 1,
          occurredAt: now.toISOString(),
          occurredAtTashkent: clock.formattedFull,
          isTest: input.isTest,
        },
      });
      inAppSent = !beforeIds.has(createdNotif.id);
      if (inAppSent) {
        recordHistory({
          eventId,
          idempotencyKey: idempotencyKey ? `${idempotencyKey}:inApp` : undefined,
          category: policy.category,
          eventKey: policy.eventKey,
          eventLabelUz,
          priority: effectivePriority,
          branchId,
          branchName,
          recipientRole: superAdminOnly ? 'SUPER_ADMIN' : effectiveRoles[0] || 'ADMIN',
          recipientLabel: branchName ? `Admin Panel (${branchName})` : 'Admin Panel',
          channel: 'inApp',
          status: 'SENT',
          title: renderedTitle,
          body: renderedBody,
          retryCount: 0,
          maxRetries: 0,
          sentAt: now.toISOString(),
          isTest: input.isTest,
          metadata: { notificationId: createdNotif.id },
        });
        this.persistHandler?.();
        try {
          this.notificationBroadcastHandler?.(createdNotif);
        } catch (broadcastErr) {
          console.warn('[SuperAdminNotificationEngine] Broadcast callback error:', broadcastErr);
        }
      }
    } else if (!policy.channels.inApp && !input.skipAdminBroadcast) {
      recordHistory({
        eventId,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority: effectivePriority,
        branchId,
        branchName,
        recipientRole: effectiveRoles[0] || 'ADMIN',
        recipientLabel: 'Admin Panel',
        channel: 'inApp',
        status: 'SKIPPED',
        title: renderedTitle,
        body: renderedBody,
        skipReason: 'channel_inapp_disabled',
        retryCount: 0,
        maxRetries: 0,
        isTest: input.isTest,
      });
    }

    // 6. Email Channel (Future-ready cleanly logged)
    if (policy.channels.email) {
      recordHistory({
        eventId,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority: effectivePriority,
        branchId,
        branchName,
        recipientRole: effectiveRoles[0] || 'ADMIN',
        recipientLabel: 'Email',
        channel: 'email',
        status: 'SKIPPED',
        title: renderedTitle,
        body: renderedBody,
        skipReason: 'email_provider_not_configured',
        retryCount: 0,
        maxRetries: 0,
        isTest: input.isTest,
      });
    }

    // 7. Telegram Channel (Role + Branch filtered, Quiet Hours enforced, Queue Retry tracked)
    let telegramSent = false;
    let telegramSentCount = 0;
    let telegramFailedCount = 0;
    let telegramError: string | undefined;

    const quietSuppressed =
      !input.isTest &&
      policy.quietHoursActive &&
      !(effectivePriority === 'CRITICAL' && policy.allowCriticalOverride);

    if (!policy.channels.telegram) {
      recordHistory({
        eventId,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority: effectivePriority,
        branchId,
        branchName,
        recipientRole: effectiveRoles[0] || 'SUPER_ADMIN',
        recipientLabel: 'Telegram',
        channel: 'telegram',
        status: 'SKIPPED',
        title: renderedTitle,
        body: renderedBody,
        skipReason: 'channel_telegram_disabled',
        retryCount: 0,
        maxRetries: 0,
        isTest: input.isTest,
      });
    } else if (quietSuppressed) {
      recordHistory({
        eventId,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority: effectivePriority,
        branchId,
        branchName,
        recipientRole: effectiveRoles[0] || 'SUPER_ADMIN',
        recipientLabel: 'Telegram',
        channel: 'telegram',
        status: 'SKIPPED',
        title: renderedTitle,
        body: renderedBody,
        skipReason: 'quiet_hours',
        retryCount: 0,
        maxRetries: 0,
        isTest: input.isTest,
      });
    } else {
      const recipients = this.resolveTelegramRecipientsForRoles(
        effectiveRoles,
        branchId,
        input.directTelegramTargets,
        superAdminOnly
      );

      if (recipients.length === 0) {
        telegramError = 'Telegram qabul qiluvchi (chat_id) topilmadi';
        recordHistory({
          eventId,
          category: policy.category,
          eventKey: policy.eventKey,
          eventLabelUz,
          priority: effectivePriority,
          branchId,
          branchName,
          recipientRole: effectiveRoles[0] || 'SUPER_ADMIN',
          recipientLabel: 'Telegram (Biriktirilmagan)',
          channel: 'telegram',
          status: 'FAILED',
          title: renderedTitle,
          body: renderedBody,
          errorReason: telegramError,
          retryCount: 0,
          maxRetries: 0,
          isTest: input.isTest,
        });
      } else {
        const htmlText = this.formatTelegramHtml(
          policy.category,
          policy.eventKey,
          renderedTitle,
          renderedBody,
          input,
          clock.formattedFull,
          branchName
        );

        for (const rec of recipients) {
          const hist = recordHistory({
            eventId,
            idempotencyKey: idempotencyKey ? `${idempotencyKey}:tg:${rec.chatId}` : undefined,
            category: policy.category,
            eventKey: policy.eventKey,
            eventLabelUz,
            priority: effectivePriority,
            branchId,
            branchName,
            recipientRole: rec.role,
            recipientId: rec.recipientId,
            recipientLabel: rec.recipientLabel,
            channel: 'telegram',
            status: 'PENDING',
            title: renderedTitle,
            body: renderedBody,
            retryCount: 0,
            maxRetries: 3,
            isTest: input.isTest,
            metadata: {
              chatId: rec.chatId,
              htmlText,
              replyMarkup: rec.replyMarkup,
            },
          });

          const tgRes = await this.sendTelegramToChat(
            rec.chatId,
            htmlText,
            rec.replyMarkup ? { reply_markup: rec.replyMarkup } : undefined
          );
          if (tgRes.ok) {
            telegramSent = true;
            telegramSentCount++;
            db.updateNotificationHistoryEntry(hist.id, {
              status: 'SENT',
              sentAt: new Date().toISOString(),
              errorReason: undefined,
            });
          } else {
            telegramFailedCount++;
            telegramError = tgRes.error;
            const retryable = !String(tgRes.error || '').includes('sozlanmagan');
            db.updateNotificationHistoryEntry(hist.id, {
              status: retryable ? 'RETRYING' : 'FAILED',
              errorReason: tgRes.error || 'Telegram xatosi',
              nextRetryAt: retryable ? new Date(Date.now() + 30_000).toISOString() : undefined,
            });
          }
        }
      }
    }

    if (idempotencyKey && !input.isTest) {
      db.registerNotificationIdempotencyKey({
        key: idempotencyKey,
        eventId,
        eventKey: policy.eventKey,
        category: policy.category,
        channel: telegramSent ? 'telegram' : inAppSent ? 'inApp' : 'system',
        status: telegramSent || inAppSent ? 'SENT' : telegramFailedCount > 0 ? 'RETRYING' : 'SKIPPED',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        taskId: derivedTaskId,
        orderId: derivedOrderId,
        occurrenceId: input.occurrenceId,
      });
    }

    this.persistHandler?.();

    return {
      dispatched: inAppSent || telegramSent,
      inAppSent,
      telegramSent,
      telegramSentCount,
      telegramFailedCount,
      telegramError,
      notification: createdNotif,
      historyIds,
    };
  }

  /**
   * Unified helper for direct Telegram dispatches (customer order updates, cashback receipts, online payment receipts, courier alerts)
   * ensuring they honor Centralized Notification Center settings & Quiet Hours and record into Notification History.
   */
  public async dispatchTargetedTelegram(params: {
    category: LegacyNotificationCategoryInput;
    eventKey: string;
    chatId: string | number;
    recipientRole: NotificationRecipientRole | 'CUSTOMER';
    recipientId?: string;
    recipientLabel: string;
    titleUz: string;
    htmlText: string;
    plainBodyUz?: string;
    replyMarkup?: any;
    branchId?: string;
    branchName?: string;
    priority?: LegacyCompatiblePriority;
    idempotencyKey?: string;
    metadata?: Record<string, any>;
  }): Promise<{ ok: boolean; skipped?: boolean; reason?: string; error?: string; messageId?: number; historyId?: string }> {
    const now = new Date();
    const clock = getTashkentClock(now);
    const settings = db.getSuperAdminNotificationSettings();
    const { branchId, branchName } = this.resolveBranchMeta(params.branchId, params.branchName);
    const policy = this.resolveEffectivePolicy(settings, params.category, params.eventKey, branchId, clock.timeHHmm);
    const { evMeta } = this.resolveEventMeta(policy.category, policy.eventKey);
    const eventLabelUz = evMeta?.labelUz || policy.eventKey;
    const priority = params.priority ? normalizeNotificationPriority(params.priority) : policy.priority;
    const chatStr = String(params.chatId || '').trim();
    const eventId = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    if (!policy.enabled || !policy.channels.telegram) {
      const h = db.addNotificationHistoryEntry({
        eventId,
        idempotencyKey: params.idempotencyKey,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority,
        branchId,
        branchName,
        recipientRole: params.recipientRole,
        recipientId: params.recipientId,
        recipientLabel: params.recipientLabel,
        channel: 'telegram',
        status: 'SKIPPED',
        title: params.titleUz,
        body: params.plainBodyUz || params.titleUz,
        skipReason: policy.skipReason || 'channel_telegram_disabled',
        retryCount: 0,
        maxRetries: 0,
        metadata: params.metadata,
      });
      this.persistHandler?.();
      return { ok: false, skipped: true, reason: policy.skipReason || 'channel_telegram_disabled', historyId: h.id };
    }

    const quietSuppressed =
      policy.quietHoursActive &&
      !(priority === 'CRITICAL' && policy.allowCriticalOverride);

    if (quietSuppressed) {
      const h = db.addNotificationHistoryEntry({
        eventId,
        idempotencyKey: params.idempotencyKey,
        category: policy.category,
        eventKey: policy.eventKey,
        eventLabelUz,
        priority,
        branchId,
        branchName,
        recipientRole: params.recipientRole,
        recipientId: params.recipientId,
        recipientLabel: params.recipientLabel,
        channel: 'telegram',
        status: 'SKIPPED',
        title: params.titleUz,
        body: params.plainBodyUz || params.titleUz,
        skipReason: 'quiet_hours',
        retryCount: 0,
        maxRetries: 0,
        metadata: params.metadata,
      });
      this.persistHandler?.();
      return { ok: false, skipped: true, reason: 'quiet_hours', historyId: h.id };
    }

    const hist = db.addNotificationHistoryEntry({
      eventId,
      idempotencyKey: params.idempotencyKey,
      category: policy.category,
      eventKey: policy.eventKey,
      eventLabelUz,
      priority,
      branchId,
      branchName,
      recipientRole: params.recipientRole,
      recipientId: params.recipientId,
      recipientLabel: params.recipientLabel,
      channel: 'telegram',
      status: 'PENDING',
      title: params.titleUz,
      body: params.plainBodyUz || params.titleUz,
      retryCount: 0,
      maxRetries: 3,
      metadata: {
        ...(params.metadata || {}),
        chatId: chatStr,
        htmlText: params.htmlText,
        replyMarkup: params.replyMarkup,
      },
    });

    const res = await this.sendTelegramToChat(
      chatStr,
      params.htmlText,
      params.replyMarkup ? { reply_markup: params.replyMarkup } : undefined
    );

    if (res.ok) {
      db.updateNotificationHistoryEntry(hist.id, {
        status: 'SENT',
        sentAt: new Date().toISOString(),
        errorReason: undefined,
      });
      this.persistHandler?.();
      return { ok: true, messageId: res.messageId, historyId: hist.id };
    }

    const retryable = !String(res.error || '').includes('sozlanmagan');
    db.updateNotificationHistoryEntry(hist.id, {
      status: retryable ? 'RETRYING' : 'FAILED',
      errorReason: res.error || 'Telegram xatoligi',
      nextRetryAt: retryable ? new Date(Date.now() + 30_000).toISOString() : undefined,
    });
    this.persistHandler?.();
    return { ok: false, error: res.error, historyId: hist.id };
  }

  public emitAsync(input: AdminNotificationEventInput): void {
    this.emit(input).catch((err) => {
      console.warn('[SuperAdminNotificationEngine] Non-blocking emit notice:', err?.message || err);
    });
  }

  /**
   * Sends a test notification through the central pipeline and records delivery outcome.
   */
  public async sendTestNotification(params: {
    category?: LegacyNotificationCategoryInput;
    eventKey?: string;
    branchId?: string;
    actor?: AdminNotificationActor;
    channel?: 'both' | 'telegram' | 'inApp';
  }): Promise<EmitAdminNotificationResult> {
    const resolved = resolveCanonicalCategoryAndEvent(params.category || 'system', params.eventKey || 'system_error');
    const { catMeta, evMeta } = this.resolveEventMeta(resolved.category, resolved.eventKey);
    const { branchId, branchName } = this.resolveBranchMeta(params.branchId);
    const clock = getTashkentClock();

    const wantTelegram = params.channel !== 'inApp';
    const wantInApp = params.channel !== 'telegram';

    const titleUz = `🧪 Test bildirishnoma — ${evMeta?.labelUz || resolved.eventKey}`;
    const bodyUz = `Bu "${catMeta?.labelUz || resolved.category}" bo‘limi (${evMeta?.labelUz || resolved.eventKey}) uchun test xabaridir.${
      branchName ? `\nFilial: ${branchName}` : ''
    }\nVaqt: ${clock.formattedFull}`;

    // Use standard emit so policy check is respected, but if channel explicitly chosen and only testing connectivity:
    const res = await this.emit({
      category: resolved.category,
      eventKey: resolved.eventKey,
      titleUz,
      bodyUz,
      actor: params.actor,
      actionLabel: 'Test bildirishnoma',
      entityType: 'notification_test',
      entityId: `${resolved.category}:${resolved.eventKey}`,
      entityLabel: evMeta?.labelUz || resolved.eventKey,
      branchId,
      branchName,
      skipAdminBroadcast: !wantInApp,
      priority: 'HIGH',
      isTest: true,
      bypassPolicyForCriticalTest: true,
    });

    if (!wantTelegram && res.telegramSentCount) {
      return { ...res, telegramSent: false };
    }
    return res;
  }

  /**
   * Retries a single FAILED / RETRYING NotificationHistoryEntry.
   */
  public async retryHistoryEntry(historyId: string): Promise<{ success: boolean; entry?: NotificationHistoryEntry; error?: string }> {
    const found = db.getNotificationHistory({ limit: 2000 }).items.find((h) => h.id === historyId);
    if (!found) {
      return { success: false, error: 'Bildirishnoma tarixi topilmadi' };
    }
    if (found.channel !== 'telegram') {
      return { success: false, error: 'Faqat Telegram kanali xabarlarini qayta yuborish mumkin' };
    }
    const chatId = String(found.metadata?.chatId || this.resolveSuperAdminChatId() || '').trim();
    const htmlText =
      String(found.metadata?.htmlText || '').trim() ||
      `🔔 <b>${escapeHtml(found.title)}</b>\n\n${escapeHtml(found.body)}`;

    const nextAttempt = (found.retryCount || 0) + 1;
    const tgRes = await this.sendTelegramToChat(
      chatId,
      htmlText,
      found.metadata?.replyMarkup ? { reply_markup: found.metadata.replyMarkup } : undefined
    );

    if (tgRes.ok) {
      const updated = db.updateNotificationHistoryEntry(found.id, {
        status: 'SENT',
        retryCount: nextAttempt,
        sentAt: new Date().toISOString(),
        nextRetryAt: undefined,
        errorReason: undefined,
      });
      this.persistHandler?.();
      return { success: true, entry: updated || undefined };
    }

    const maxRetries = found.maxRetries || 3;
    const exhausted = nextAttempt >= maxRetries || String(tgRes.error || '').includes('sozlanmagan');
    const backoffMs = Math.min(300_000, 30_000 * Math.pow(2, nextAttempt));
    const updated = db.updateNotificationHistoryEntry(found.id, {
      status: exhausted ? 'FAILED' : 'RETRYING',
      retryCount: nextAttempt,
      errorReason: tgRes.error || 'Qayta yuborish muvaffaqiyatsiz',
      nextRetryAt: exhausted ? undefined : new Date(Date.now() + backoffMs).toISOString(),
    });
    this.persistHandler?.();
    return { success: false, entry: updated || undefined, error: tgRes.error };
  }

  /**
   * Background & manual batch retry worker.
   */
  public async processPendingRetries(options?: { includeFailed?: boolean }): Promise<{
    processed: number;
    succeeded: number;
    failed: number;
  }> {
    if (this.retryInFlight) return { processed: 0, succeeded: 0, failed: 0 };
    this.retryInFlight = true;
    let processed = 0;
    let succeeded = 0;
    let failed = 0;

    try {
      const nowMs = Date.now();
      const candidates = db
        .getNotificationHistory({ limit: 500 })
        .items.filter((h) => {
          if (h.channel !== 'telegram') return false;
          if (h.status === 'RETRYING') {
            return !h.nextRetryAt || new Date(h.nextRetryAt).getTime() <= nowMs;
          }
          if (options?.includeFailed && h.status === 'FAILED') {
            return true;
          }
          return false;
        })
        .slice(0, 20);

      for (const item of candidates) {
        processed++;
        const r = await this.retryHistoryEntry(item.id);
        if (r.success) succeeded++;
        else failed++;
      }
    } finally {
      this.retryInFlight = false;
    }

    return { processed, succeeded, failed };
  }

  public recordFailedLogin(identifier: string, ip?: string, reason?: string): void {
    const key = `${String(identifier || 'unknown').toLowerCase()}|${ip || 'unknown'}`;
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const list = (this.failedLoginAttempts.get(key) || []).filter((ts) => now - ts < windowMs);
    list.push(now);
    this.failedLoginAttempts.set(key, list);

    if (list.length >= 3) {
      const bucket = Math.floor(now / windowMs);
      this.emitAsync({
        category: 'security',
        eventKey: 'multiple_failed_logins',
        titleUz: `⚠️ Ko‘p marta muvaffaqiyatsiz kirish urinishi (${list.length} marta)`,
        bodyUz: `"${identifier}" hisobiga IP ${ip || 'noma’lum'} orqali 15 daqiqa ichida ${list.length} marta noto‘g‘ri kirish urinishi qayd etildi.${reason ? ` Sabab: ${reason}` : ''}`,
        actionLabel: 'Muvaffaqiyatsiz login urinishi',
        entityType: 'security_login',
        entityId: identifier,
        entityLabel: `${identifier} (${ip || 'IP noma’lum'})`,
        targetModule: 'security',
        priority: 'CRITICAL',
        idempotencyKey: `op:security:multiple_failed_logins:${key}:${bucket}`,
      });
    }
  }

  public recordAdminLoginDevice(admin: AdminNotificationActor, ip?: string, userAgent?: string): void {
    const adminKey = admin.id || admin.name || 'admin';
    const fp = `${ip || 'unknown'}|${String(userAgent || '').slice(0, 60)}`;
    let known = this.knownAdminDevices.get(adminKey);
    if (!known) {
      known = new Set<string>([fp]);
      this.knownAdminDevices.set(adminKey, known);
      return;
    }
    if (!known.has(fp)) {
      known.add(fp);
      const clock = getTashkentClock();
      this.emitAsync({
        category: 'security',
        eventKey: 'unknown_device_login',
        titleUz: `🔐 Noma’lum qurilmadan admin kirishi: ${admin.name || adminKey}`,
        bodyUz: `${admin.name || 'Admin'} yangi qurilma/IP (${ip || 'noma’lum'}) orqali tizimga kirdi. Qurilma: ${String(userAgent || 'Aniqlanmadi').slice(0, 80)}`,
        actor: admin,
        actionLabel: 'Yangi qurilmadan kirish',
        entityType: 'admin_session',
        entityId: adminKey,
        entityLabel: `${admin.name || adminKey} — ${ip || 'IP noma’lum'}`,
        targetModule: 'security',
        priority: 'CRITICAL',
        idempotencyKey: `op:security:unknown_device:${adminKey}:${fp}:${clock.dateYmd}`,
      });
    }
  }

  public computeDailyMetrics(dateYmd: string): {
    total_sales: number;
    online_sales: number;
    offline_sales: number;
    orders_count: number;
    cancelled_orders: number;
    completed_tx_count: number;
    avg_check: number;
    net_profit: number | null;
    gross_profit: number;
    expenses_total: number;
    cashback_earned: number;
    cashback_redeemed: number;
    out_of_stock_count: number;
    low_stock_count: number;
    admin_activity_count: number;
    dataCompleteness: {
      isComplete: boolean;
      hasActivity: boolean;
      profitEstimated: boolean;
      missingCostItemsCount: number;
      missingItemsOrdersCount: number;
      unclosedPosShiftsCount: number;
      warnings: string[];
    };
  } {
    const toDateYmd = (iso?: string, fallbackDate?: string) => {
      if (fallbackDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate)) return fallbackDate;
      if (!iso) return '';
      try {
        return getTashkentClock(new Date(iso)).dateYmd;
      } catch {
        return '';
      }
    };

    const allOrders = db.getOrders().filter((o: any) => !o.is_test && !o.is_demo && !o.is_fake && !o.is_archived);
    const todayOrders = allOrders.filter(
      (o: any) => toDateYmd(o.created_at || o.createdAt, o.business_date) === dateYmd
    );
    const cancelledOrders = todayOrders.filter((o: any) => {
      const st = String(o.status || '').toLowerCase();
      return st.includes('bekor') || st.includes('cancel') || st.includes('rad et');
    });
    const activeOrders = todayOrders.filter((o: any) => !cancelledOrders.includes(o));
    const onlineSales = activeOrders.reduce((sum: number, o: any) => sum + (Number(o.total) || 0), 0);

    const allOffline = db.getOfflineSales().filter((s: any) => !s.is_test && !s.is_demo && !s.is_fake);
    const todayOffline = allOffline.filter(
      (s: any) =>
        s.status !== 'REFUNDED' &&
        s.status !== 'CANCELLED' &&
        toDateYmd(s.createdAt || s.device_created_at, s.business_date) === dateYmd
    );
    const offlineSales = todayOffline.reduce(
      (sum: number, s: any) => sum + (Number(s.finalAmount ?? s.totalAmount) || 0),
      0
    );

    const totalSales = onlineSales + offlineSales;
    const completedTxCount = activeOrders.length + todayOffline.length;
    const avgCheck = completedTxCount > 0 ? Math.round(totalSales / completedTxCount) : 0;

    const productById = new Map(db.getProducts().map((p: any) => [p.id, p]));
    let grossMargin = 0;
    let missingCostItemsCount = 0;
    let missingItemsOrdersCount = 0;

    for (const s of todayOffline as any[]) {
      const items = Array.isArray(s.items) ? s.items : [];
      if (items.length === 0) {
        missingItemsOrdersCount++;
      } else {
        for (const it of items) {
          const prod = productById.get(it.productId || it.product_id);
          const sellPrice = Number(it.price ?? prod?.price ?? 0);
          const rawCost = it.cost_price ?? prod?.cost_price ?? prod?.costPrice;
          const hasCost = rawCost !== undefined && rawCost !== null && Number(rawCost) > 0;
          if (!hasCost) {
            missingCostItemsCount++;
            continue;
          }
          grossMargin += (sellPrice - Number(rawCost)) * (Number(it.quantity) || 1);
        }
      }
    }
    for (const o of activeOrders as any[]) {
      const items = Array.isArray(o.items) ? o.items : [];
      if (items.length === 0) {
        missingItemsOrdersCount++;
      } else {
        for (const it of items) {
          const prod = productById.get(it.productId || it.product_id);
          const sellPrice = Number(it.price ?? prod?.price ?? 0);
          const rawCost = it.cost_price ?? prod?.cost_price ?? prod?.costPrice;
          const hasCost = rawCost !== undefined && rawCost !== null && Number(rawCost) > 0;
          if (!hasCost) {
            missingCostItemsCount++;
            continue;
          }
          grossMargin += (sellPrice - Number(rawCost)) * (Number(it.quantity) || 1);
        }
      }
    }

    const todayExpenses = (db.getExpenses?.() || [])
      .filter((e: any) => toDateYmd(e.created_at || e.date) === dateYmd)
      .reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0);

    const profitReliable = missingCostItemsCount === 0 && missingItemsOrdersCount === 0;
    const netProfit = profitReliable ? Math.round(grossMargin - todayExpenses) : null;

    const ledger = (db.getCashbackLedger?.() || []).filter(
      (t: any) => toDateYmd(t.createdAt || t.created_at) === dateYmd
    );
    const cashbackEarned = ledger
      .filter((t: any) => String(t.type || '').toUpperCase().includes('EARN'))
      .reduce((sum: number, t: any) => sum + Math.abs(Number(t.amount) || 0), 0);
    const cashbackRedeemed = ledger
      .filter((t: any) => String(t.type || '').toUpperCase().includes('REDEEM'))
      .reduce((sum: number, t: any) => sum + Math.abs(Number(t.amount) || 0), 0);

    const activeProducts = db.getProducts().filter(
      (p: any) => p.lifecycle_status !== 'ARCHIVED' && p.is_active !== false && !p.is_deleted
    );
    const outOfStockCount = activeProducts.filter(
      (p: any) => Number(p.stock_quantity ?? p.stockQuantity ?? 0) <= 0
    ).length;
    const lowStockCount = activeProducts.filter((p: any) => {
      const qty = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
      const th = Number(p.low_stock_threshold ?? p.lowStockThreshold ?? 10);
      return qty > 0 && qty <= th;
    }).length;

    const adminActivityCount = (db.getAuditLogs?.() || []).filter(
      (l: any) => toDateYmd(l.timestamp || l.created_at) === dateYmd
    ).length;

    const unclosedPosShiftsCount = (db.getPosShifts?.() || []).filter(
      (sh: any) => sh.status === 'OPEN' && (!sh.business_date || sh.business_date <= dateYmd)
    ).length;

    const hasActivity = completedTxCount > 0 || todayOrders.length > 0 || todayExpenses > 0;
    const warnings: string[] = [];
    if (!hasActivity) {
      warnings.push(`${dateYmd} sanasi uchun savdo va kassa tranzaksiyalari qayd etilmagan (ma’lumot yetarli emas).`);
    }
    if (missingCostItemsCount > 0) {
      warnings.push(`${missingCostItemsCount} ta sotilgan pozitsiyada tannarx (cost_price) kiritilmagan — sof foyda aniq hisoblanmadi.`);
    }
    if (missingItemsOrdersCount > 0) {
      warnings.push(`${missingItemsOrdersCount} ta buyurtma/cheqda mahsulotlar ro‘yxati bo‘sh — marja to‘liq emas.`);
    }
    if (unclosedPosShiftsCount > 0) {
      warnings.push(`${unclosedPosShiftsCount} ta POS kassa smenasi hali yopilmagan.`);
    }

    return {
      total_sales: totalSales,
      online_sales: onlineSales,
      offline_sales: offlineSales,
      orders_count: todayOrders.length,
      cancelled_orders: cancelledOrders.length,
      completed_tx_count: completedTxCount,
      avg_check: avgCheck,
      net_profit: netProfit,
      gross_profit: Math.round(grossMargin),
      expenses_total: Math.round(todayExpenses),
      cashback_earned: cashbackEarned,
      cashback_redeemed: cashbackRedeemed,
      out_of_stock_count: outOfStockCount,
      low_stock_count: lowStockCount,
      admin_activity_count: adminActivityCount,
      dataCompleteness: {
        isComplete: warnings.length === 0,
        hasActivity,
        profitEstimated: !profitReliable,
        missingCostItemsCount,
        missingItemsOrdersCount,
        unclosedPosShiftsCount,
        warnings,
      },
    };
  }

  public async checkAndDispatchDailyReport(options?: {
    now?: Date;
    force?: boolean;
  }): Promise<{
    sent: boolean;
    skipped?: boolean;
    reason?: string;
    dateYmd: string;
    log?: DailyReportDispatchLog;
    notification?: AppNotification;
  }> {
    const now = options?.now || new Date();
    const clock = getTashkentClock(now);
    const lockOwner = `${this.instanceOwner}:daily_report:${clock.dateYmd}`;
    if (!db.acquireSchedulerLock('daily_digest_report', lockOwner, 55_000)) {
      return { sent: false, skipped: true, reason: 'locked_by_another_instance', dateYmd: clock.dateYmd };
    }

    try {
      const settings = db.getSuperAdminNotificationSettings();
      const dr = settings.dailyReport;

      if (!dr.enabled) {
        return { sent: false, skipped: true, reason: 'daily_report_disabled', dateYmd: clock.dateYmd };
      }
      if (!dr.channels.inApp && !dr.channels.telegram) {
        return { sent: false, skipped: true, reason: 'daily_report_channels_disabled', dateYmd: clock.dateYmd };
      }
      if (!options?.force && clock.timeHHmm < dr.time) {
        return { sent: false, skipped: true, reason: 'before_scheduled_time', dateYmd: clock.dateYmd };
      }
      const dailyIdemKey = `op:daily_report:${clock.dateYmd}`;
      if (db.hasDailyReportSentForDate(clock.dateYmd) || db.hasNotificationIdempotencyKey(dailyIdemKey)) {
        return { sent: false, skipped: true, reason: 'already_sent_today', dateYmd: clock.dateYmd };
      }

      const metrics = this.computeDailyMetrics(clock.dateYmd);
      const fmt = (n: number) => `${Math.round(n).toLocaleString('uz-UZ')} so‘m`;
      const lines: string[] = [];

      if (dr.metrics.total_sales) {
        lines.push(
          metrics.dataCompleteness.hasActivity
            ? `• Umumiy savdo: ${fmt(metrics.total_sales)}`
            : `• Umumiy savdo: Ma’lumot yo‘q (0 ta tranzaksiya)`
        );
      }
      if (dr.metrics.online_sales) lines.push(`• Online savdo: ${fmt(metrics.online_sales)}`);
      if (dr.metrics.offline_sales) lines.push(`• Offline kassa savdosi: ${fmt(metrics.offline_sales)}`);
      if (dr.metrics.orders_count) lines.push(`• Buyurtmalar soni: ${metrics.orders_count} ta`);
      if (dr.metrics.cancelled_orders) lines.push(`• Bekor qilingan buyurtmalar: ${metrics.cancelled_orders} ta`);
      if (dr.metrics.avg_check) lines.push(`• O‘rtacha chek: ${fmt(metrics.avg_check)}`);
      if (dr.metrics.net_profit) {
        lines.push(
          metrics.net_profit !== null
            ? `• Sof foyda: ${fmt(metrics.net_profit)}`
            : `• Sof foyda: Ma’lumot yetarli emas (${metrics.dataCompleteness.missingCostItemsCount} ta tannarxsiz pozitsiya)`
        );
      }
      if (dr.metrics.cashback) {
        lines.push(
          `• Cashback: +${fmt(metrics.cashback_earned)} hisoblandi / -${fmt(metrics.cashback_redeemed)} ishlatildi`
        );
      }
      if (dr.metrics.inventory_status) {
        lines.push(
          `• Ombor holati: ${metrics.out_of_stock_count} ta tugagan, ${metrics.low_stock_count} ta kam qolgan`
        );
      }
      if (dr.metrics.admin_activity) {
        lines.push(`• Adminlar faoliyati: ${metrics.admin_activity_count} ta qayd etilgan amal`);
      }

      if (metrics.dataCompleteness.warnings.length > 0) {
        lines.push('', '⚠️ Ma’lumot to‘liqligi tekshiruvi:');
        for (const w of metrics.dataCompleteness.warnings) {
          lines.push(`  - ${w}`);
        }
      }

      const bodyUz =
        lines.length > 0
          ? lines.join('\n')
          : 'Kunlik hisobot faol, lekin hech qaysi metrika tanlanmagan.';

      const emitRes = await this.emit({
        category: 'reports',
        eventKey: 'daily_summary_report',
        titleUz: `📊 Kunlik hisobot — ${clock.dateYmd}`,
        bodyUz,
        actionLabel: `Kunlik avtomatik hisobot (${dr.time})`,
        entityType: 'daily_report',
        entityId: clock.dateYmd,
        entityLabel: `SAHAR.UZ ${clock.dateYmd}`,
        targetModule: 'reports',
        priority: 'HIGH',
        superAdminOnly: true,
        idempotencyKey: dailyIdemKey,
        extraData: {
          reportDate: clock.dateYmd,
          scheduledTime: dr.time,
          timezone: dr.timezone,
          metrics,
          dataCompleteness: metrics.dataCompleteness,
        },
      });

      const log: DailyReportDispatchLog = {
        date: clock.dateYmd,
        sentAt: now.toISOString(),
        notificationId: emitRes.notification?.id,
        inAppSent: emitRes.inAppSent,
        telegramSent: emitRes.telegramSent,
        telegramError: emitRes.telegramError,
        metricsSnapshot: {
          total_sales: metrics.total_sales,
          online_sales: metrics.online_sales,
          offline_sales: metrics.offline_sales,
          orders_count: metrics.orders_count,
          cancelled_orders: metrics.cancelled_orders,
        },
      };

      db.recordDailyReportSent(log);
      this.persistHandler?.();

      return {
        sent: emitRes.dispatched,
        dateYmd: clock.dateYmd,
        log,
        notification: emitRes.notification,
      };
    } finally {
      db.releaseSchedulerLock('daily_digest_report', lockOwner);
    }
  }

  public async checkAndDispatchWeeklyDigest(options?: {
    now?: Date;
    force?: boolean;
  }): Promise<{
    sent: boolean;
    skipped?: boolean;
    reason?: string;
    weekKey: string;
    notification?: AppNotification;
  }> {
    const now = options?.now || new Date();
    const clock = getTashkentClock(now);
    const settings = db.getSuperAdminNotificationSettings();
    const wd = settings.weeklyDigest;

    if (!wd?.enabled) {
      return { sent: false, skipped: true, reason: 'weekly_digest_disabled', weekKey: clock.weekKey };
    }
    if (!wd.channels.inApp && !wd.channels.telegram) {
      return { sent: false, skipped: true, reason: 'weekly_digest_channels_disabled', weekKey: clock.weekKey };
    }
    if (!options?.force) {
      if (clock.dayOfWeek !== wd.dayOfWeek) {
        return { sent: false, skipped: true, reason: 'wrong_day_of_week', weekKey: clock.weekKey };
      }
      if (clock.timeHHmm < wd.time) {
        return { sent: false, skipped: true, reason: 'before_scheduled_time', weekKey: clock.weekKey };
      }
      if (db.hasWeeklyDigestSentForWeek(clock.weekKey)) {
        return { sent: false, skipped: true, reason: 'already_sent_this_week', weekKey: clock.weekKey };
      }
    }

    // Aggregate last 7 calendar days
    let totalSales = 0;
    let onlineSales = 0;
    let offlineSales = 0;
    let ordersCount = 0;
    let cancelledOrders = 0;
    let netProfit = 0;
    let latestInvOut = 0;
    let latestInvLow = 0;

    for (let d = 0; d < 7; d++) {
      const dt = new Date(now.getTime() - d * 86400_000);
      const ymd = getTashkentClock(dt).dateYmd;
      const m = this.computeDailyMetrics(ymd);
      totalSales += m.total_sales;
      onlineSales += m.online_sales;
      offlineSales += m.offline_sales;
      ordersCount += m.orders_count;
      cancelledOrders += m.cancelled_orders;
      netProfit += m.net_profit ?? m.gross_profit - m.expenses_total;
      if (d === 0) {
        latestInvOut = m.out_of_stock_count;
        latestInvLow = m.low_stock_count;
      }
    }

    const fmt = (n: number) => `${Math.round(n).toLocaleString('uz-UZ')} so‘m`;
    const lines = [
      `📅 Hafta: ${clock.weekKey} (oxirgi 7 kun)`,
      wd.metrics.total_sales ? `• Umumiy savdo: ${fmt(totalSales)}` : null,
      wd.metrics.online_sales ? `• Online savdo: ${fmt(onlineSales)}` : null,
      wd.metrics.offline_sales ? `• Offline POS savdo: ${fmt(offlineSales)}` : null,
      wd.metrics.orders_count ? `• Jami buyurtmalar: ${ordersCount} ta` : null,
      wd.metrics.cancelled_orders ? `• Bekor qilinganlar: ${cancelledOrders} ta` : null,
      wd.metrics.net_profit ? `• Taxminiy sof foyda: ${fmt(netProfit)}` : null,
      wd.metrics.inventory_status ? `• Ombor holati: ${latestInvOut} ta tugagan, ${latestInvLow} ta kam qolgan` : null,
    ].filter(Boolean) as string[];

    const emitRes = await this.emit({
      category: 'reports',
      eventKey: 'weekly_digest_report',
      titleUz: `📈 Haftalik xulosa (Weekly Digest) — ${clock.weekKey}`,
      bodyUz: lines.join('\n'),
      actionLabel: `Haftalik avtomatik hisobot (${wd.time})`,
      entityType: 'weekly_digest',
      entityId: clock.weekKey,
      entityLabel: `SAHAR.UZ ${clock.weekKey}`,
      targetModule: 'reports',
      priority: 'MEDIUM',
      superAdminOnly: true,
      idempotencyKey: `op:weekly_digest:${clock.weekKey}`,
    });

    db.recordWeeklyDigestSent({
      weekKey: clock.weekKey,
      date: clock.dateYmd,
      sentAt: now.toISOString(),
      notificationId: emitRes.notification?.id,
      inAppSent: emitRes.inAppSent,
      telegramSent: emitRes.telegramSent,
      telegramError: emitRes.telegramError,
      metricsSnapshot: { total_sales: totalSales, orders_count: ordersCount },
    });
    this.persistHandler?.();

    return {
      sent: emitRes.dispatched,
      weekKey: clock.weekKey,
      notification: emitRes.notification,
    };
  }

  public markOrderDelayResolved(orderId: string, status: string, now: Date = new Date()): void {
    const prev = db.getOrderDelayMonitorState(orderId);
    if (prev && !prev.resolvedAt) {
      db.upsertOrderDelayMonitorState({
        ...prev,
        lastStatus: String(toCanonicalStatus(status)),
        resolvedAt: now.toISOString(),
      });
    }
  }

  public getStaleDelayedOrders(now: Date = new Date()): Array<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    status: string;
    total: number;
    ageMinutes: number;
    ageHours: number;
    createdAt: string;
    staleFlaggedAt?: string;
  }> {
    const settings = db.getSuperAdminNotificationSettings();
    const staleCutoffHours = Math.max(2, Number(settings.delayedOrderStaleCutoffHours) || 24);
    const staleCutoffMs = staleCutoffHours * 3600_000;
    const terminalStatuses = new Set(['DELIVERED', 'CANCELLED', 'REJECTED', 'REFUNDED']);
    const result: Array<{
      orderId: string;
      orderNumber: string;
      customerName: string;
      status: string;
      total: number;
      ageMinutes: number;
      ageHours: number;
      createdAt: string;
      staleFlaggedAt?: string;
    }> = [];

    for (const order of db.getOrders() as any[]) {
      if (order.is_archived || order.is_test || order.is_demo || order.is_fake) continue;
      const canon = String(toCanonicalStatus(order.status));
      if (terminalStatuses.has(canon)) continue;
      const createdTs = new Date(order.created_at || order.createdAt || 0).getTime();
      if (!createdTs) continue;
      const ageMs = now.getTime() - createdTs;
      const state = db.getOrderDelayMonitorState(order.id);
      if (ageMs >= staleCutoffMs || state?.isStaleIssue) {
        result.push({
          orderId: order.id,
          orderNumber: String(order.order_number || order.orderNumber || order.id),
          customerName: order.customer?.name || order.customerName || 'Mijoz',
          status: order.status,
          total: Number(order.total || 0),
          ageMinutes: Math.round(ageMs / 60000),
          ageHours: Math.round((ageMs / 3600_000) * 10) / 10,
          createdAt: order.created_at || order.createdAt,
          staleFlaggedAt: state?.staleFlaggedAt,
        });
      }
    }
    return result.sort((a, b) => b.ageMinutes - a.ageMinutes);
  }

  public async checkDelayedOrders(now: Date = new Date()): Promise<number> {
    const lockOwner = `${this.instanceOwner}:order_delay`;
    if (!db.acquireSchedulerLock('order_delay_monitor', lockOwner, 55_000)) {
      return 0;
    }

    try {
      const settings = db.getSuperAdminNotificationSettings();
      const thresholdMin = Math.max(1, Number(settings.delayedOrderThresholdMinutes) || 30);
      const thresholdMs = thresholdMin * 60 * 1000;
      const repeatIntervalMin = Math.max(0, Number(settings.delayedOrderRepeatIntervalMinutes) || 0);
      const staleCutoffHours = Math.max(2, Number(settings.delayedOrderStaleCutoffHours) || 24);
      const staleCutoffMs = staleCutoffHours * 3600_000;
      const terminalStatuses = new Set(['DELIVERED', 'CANCELLED', 'REJECTED', 'REFUNDED']);
      const activeMonitorStatuses = new Set([
        'NEW',
        'CONFIRMED',
        'PREPARING',
        'READY',
        'COURIER_ASSIGNED',
        'ON_THE_WAY',
      ]);

      let alerted = 0;
      for (const order of db.getOrders() as any[]) {
        if (order.is_archived || order.is_test || order.is_demo || order.is_fake) continue;

        const canon = String(toCanonicalStatus(order.status));
        const prevState = db.getOrderDelayMonitorState(order.id);

        if (terminalStatuses.has(canon) || !activeMonitorStatuses.has(canon)) {
          if (prevState && !prevState.resolvedAt) {
            db.upsertOrderDelayMonitorState({
              ...prevState,
              lastStatus: canon,
              resolvedAt: now.toISOString(),
            });
          }
          continue;
        }

        const createdTs = new Date(order.created_at || order.createdAt || 0).getTime();
        if (!createdTs) continue;
        const ageMs = now.getTime() - createdTs;
        if (ageMs < thresholdMs) continue;

        const waitedMin = Math.round(ageMs / 60000);
        const orderNum = String(order.order_number || order.orderNumber || order.id);

        // Quarantine very old active orders instead of repeating Telegram spam forever
        if (ageMs >= staleCutoffMs) {
          if (!prevState?.isStaleIssue) {
            db.upsertOrderDelayMonitorState({
              orderId: order.id,
              orderNumber: orderNum,
              lastStatus: canon,
              lastAlertedAt: prevState?.lastAlertedAt || now.toISOString(),
              lastOccurrenceKey: prevState?.lastOccurrenceKey || `stale:${order.id}`,
              alertCount: prevState?.alertCount || 0,
              isStaleIssue: true,
              staleFlaggedAt: prevState?.staleFlaggedAt || now.toISOString(),
              waitedMinutesAtLastAlert: waitedMin,
            });
          }
          continue;
        }

        const isActiveEpisodeSameStatus = Boolean(
          prevState && !prevState.resolvedAt && prevState.lastStatus === canon
        );

        if (isActiveEpisodeSameStatus) {
          if (repeatIntervalMin === 0) {
            // Strictly once per status episode
            continue;
          }
          const lastAlertTs = new Date(prevState!.lastAlertedAt || 0).getTime();
          const minsSinceLast = (now.getTime() - lastAlertTs) / 60000;
          if (minsSinceLast < repeatIntervalMin) {
            continue;
          }
        }

        const bucket =
          repeatIntervalMin > 0
            ? `:b${Math.max(0, Math.floor((waitedMin - thresholdMin) / repeatIntervalMin))}`
            : '';
        const occurrenceKey = `occ:${order.id}:${canon}${bucket}`;
        const idempotencyKey = `op:orders:order_delayed:${occurrenceKey}`;

        if (db.hasNotificationIdempotencyKey(idempotencyKey)) {
          continue;
        }

        const res = await this.emit({
          category: 'orders',
          eventKey: 'order_delayed',
          titleUz: `⏰ Kechikayotgan buyurtma: #${orderNum}`,
          bodyUz: `Buyurtma #${orderNum} (${order.status}) ${waitedMin} daqiqadan beri kutilmoqda (chegara: ${thresholdMin} daqiqa).`,
          actionLabel: 'Buyurtma kechikishi aniqlandi',
          entityType: 'order',
          entityId: order.id,
          entityLabel: `#${orderNum}`,
          branchId: order.branch_id || order.branchId,
          targetModule: 'orders',
          priority: 'HIGH',
          idempotencyKey,
          orderId: order.id,
          occurrenceId: occurrenceKey,
        });

        if (!res.deduplicated) {
          db.upsertOrderDelayMonitorState({
            orderId: order.id,
            orderNumber: orderNum,
            lastStatus: canon,
            lastAlertedAt: now.toISOString(),
            lastOccurrenceKey: occurrenceKey,
            alertCount: (prevState?.alertCount || 0) + 1,
            isStaleIssue: false,
            resolvedAt: undefined,
            waitedMinutesAtLastAlert: waitedMin,
          });
          if (res.dispatched) alerted++;
        }
      }
      return alerted;
    } finally {
      db.releaseSchedulerLock('order_delay_monitor', lockOwner);
    }
  }

  public startScheduler(): void {
    if (this.schedulerInterval) return;
    const runTick = () => {
      this.checkAndDispatchDailyReport().catch((err) => {
        console.warn('[DailyReport Scheduler Notice]', err?.message || err);
      });
      this.checkAndDispatchWeeklyDigest().catch((err) => {
        console.warn('[WeeklyDigest Scheduler Notice]', err?.message || err);
      });
      checkAndRunScheduledMultiBranchDailyReport({
        persistCallback: this.persistHandler || undefined,
      }).catch((err) => {
        console.warn('[MultiBranch DailyReport Scheduler Notice]', err?.message || err);
      });
      this.checkDelayedOrders().catch((err) => {
        console.warn('[DelayedOrder Monitor Notice]', err?.message || err);
      });
      this.processPendingRetries().catch((err) => {
        console.warn('[NotificationRetry Worker Notice]', err?.message || err);
      });
    };
    setTimeout(runTick, 15000);
    this.schedulerInterval = setInterval(runTick, 60000);
  }

  public stopScheduler(): void {
    if (this.schedulerInterval) {
      clearInterval(this.schedulerInterval);
      this.schedulerInterval = null;
    }
  }
}

export const superAdminNotificationEngine = new SuperAdminNotificationEngine();
export { ADMIN_NOTIFICATION_CATALOG };
