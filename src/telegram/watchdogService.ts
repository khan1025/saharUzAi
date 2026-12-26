/**
 * SAHAR.UZ Telegram Bot Watchdog & Heartbeat Monitor
 * "Sahardan arzon narxlar!"
 * 
 * Responsibilities:
 * - Monitors bot process liveness every 15 seconds
 * - Detects hung polling loops or stuck network connections and auto-recovers
 * - Periodically verifies Telegram API connectivity (getMe)
 * - Keeps Chat Menu Button aligned with current active public WebApp URL
 * - Provides comprehensive diagnostic metrics for /api/telegram/health
 */

import { botService } from './botService';
import { pollingService } from './pollingService';
import { getEffectiveWebAppUrl } from './keyboardService';
import { tunnelService } from '../server/tunnelService';

export interface TelegramBotHealthReport {
  timestamp: string;
  uptimeSeconds: number;
  botConfigured: boolean;
  botInfo: {
    id?: number;
    username?: string;
    first_name?: string;
    is_bot?: boolean;
  } | null;
  polling: ReturnType<typeof pollingService.getHealth>;
  webhook: {
    url: string;
    has_custom_certificate: boolean;
    pending_update_count: number;
    last_error_message?: string;
    last_error_date?: number;
  } | null;
  activeWebAppUrl: string;
  tunnelUrl: string | null;
  watchdog: {
    checksRun: number;
    restartsTriggered: number;
    lastCheckAt: string | null;
    status: 'healthy' | 'degraded' | 'recovering' | 'unconfigured';
    alerts: string[];
  };
}

class TelegramWatchdogService {
  private intervalId: NodeJS.Timeout | null = null;
  private startTime: number = Date.now();
  private checksRun: number = 0;
  private restartsTriggered: number = 0;
  private lastCheckAt: Date | null = null;
  private cachedBotInfo: any = null;
  private lastBotInfoCheck: number = 0;
  private cachedWebhookInfo: any = null;
  private lastWebhookInfoCheck: number = 0;
  private lastSyncedMenuUrl: string | null = null;
  private alerts: string[] = [];

  /**
   * Start the watchdog timer
   */
  public start(): void {
    if (this.intervalId) return;

    console.log('[Telegram Watchdog] 🛡️ Initializing continuous heartbeat monitor (15s interval)');
    // Run first check after 3 seconds
    setTimeout(() => this.runHeartbeatCheck(), 3000);

    this.intervalId = setInterval(() => {
      this.runHeartbeatCheck().catch((err) => {
        console.error('[Telegram Watchdog Heartbeat Error]', err);
      });
    }, 15000);
  }

  public stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    console.log('[Telegram Watchdog] Stopped monitor.');
  }

  /**
   * Heartbeat cycle
   */
  private async runHeartbeatCheck(): Promise<void> {
    this.checksRun++;
    this.lastCheckAt = new Date();
    this.alerts = [];

    const token = botService.getBotToken();
    if (!token) {
      this.alerts.push('TELEGRAM_BOT_TOKEN is not configured in environment variables');
      return;
    }

    // 1. Check Bot API Connectivity periodically (every 60s)
    const now = Date.now();
    if (now - this.lastBotInfoCheck > 60000 || !this.cachedBotInfo) {
      try {
        const info = await botService.getMe();
        if (info && info.ok) {
          this.cachedBotInfo = info.result;
          this.lastBotInfoCheck = now;
        } else {
          this.alerts.push(`Telegram getMe warning: ${info?.description || 'Unknown error'}`);
        }
      } catch (err: any) {
        this.alerts.push(`Telegram API getMe connection error: ${err.message}`);
      }
    }

    // 2. Check Webhook Info (every 60s)
    if (now - this.lastWebhookInfoCheck > 60000 || !this.cachedWebhookInfo) {
      try {
        const hookInfo = await botService.getWebhookInfo();
        if (hookInfo && hookInfo.ok) {
          this.cachedWebhookInfo = hookInfo.result;
          this.lastWebhookInfoCheck = now;

          // Check if webhook has delivery errors from Telegram or is pointing to protected internal ais-dev- environment
          const isProtectedDevUrl = Boolean(hookInfo.result?.url?.includes('ais-dev-'));
          if (hookInfo.result?.last_error_message || isProtectedDevUrl) {
            const errDate = hookInfo.result.last_error_date
              ? new Date(hookInfo.result.last_error_date * 1000).toISOString()
              : 'recently';
            const alertMsg = isProtectedDevUrl
              ? `Telegram Webhook is pointing to protected AI Studio preview domain (${hookInfo.result.url}) which blocks Telegram with HTTP 302 redirects.`
              : `Telegram Webhook delivery error: ${hookInfo.result.last_error_message} (${errDate})`;
            console.warn(`[Telegram Watchdog] ⚠️ ${alertMsg}`);
            this.alerts.push(alertMsg);

            // Auto-recovery: If webhook is failing or points to ais-dev- and mode is not 'webhook_strict', auto-fallback to Long Polling
            const tgMode = (process.env.TELEGRAM_MODE || '').toLowerCase().trim();
            if (tgMode !== 'webhook_strict') {
              console.warn(
                '[Telegram Watchdog] 🚑 Auto-Fallback: Deleting broken webhook and initiating resilient Long Polling to prevent bot downtime...'
              );
              await botService.deleteWebhook();
              this.cachedWebhookInfo = undefined;
              if (!pollingService.getHealth().isRunning) {
                pollingService.start();
                this.restartsTriggered++;
              }
              return;
            }
          }
        }
      } catch {
        // safe ignore
      }
    }

    // 3. Monitor Polling Liveness
    const pollingHealth = pollingService.getHealth();

    // If webhook is empty and not in strict webhook mode, long polling MUST be running
    const hasActiveWebhook = Boolean(this.cachedWebhookInfo?.url);
    const activeMode = (process.env.TELEGRAM_MODE || '').toLowerCase().trim();

    if (!hasActiveWebhook && !pollingHealth.isRunning && activeMode !== 'webhook_strict') {
      console.warn('[Telegram Watchdog] ⚠️ Polling was inactive with no webhook set. Starting polling loop...');
      this.restartsTriggered++;
      this.alerts.push('Polling was inactive. Automatically started by watchdog.');
      pollingService.start();
      return;
    }

    if (pollingHealth.isRunning) {
      if (pollingHealth.status === 'conflict' || pollingHealth.status === 'waiting') {
        // Standby while another active bot instance processes updates
      } else {
        // Check if an active poll fetch has been stuck for >35 seconds without completing
        if (pollingHealth.isPollInFlight && pollingHealth.lastPollStartedAt) {
          const pollAgeMs = now - new Date(pollingHealth.lastPollStartedAt).getTime();
          if (pollAgeMs > 35000) {
            console.warn(`[Telegram Watchdog] Polling cycle inactive for ${Math.round(pollAgeMs / 1000)}s. Restarting...`);
            this.restartsTriggered++;
            this.alerts.push(`Polling cycle was hung for ${Math.round(pollAgeMs / 1000)}s. Restarted.`);
            pollingService.restart('watchdog_hang_detection');
            return;
          }
        }

        // Check for excessive consecutive errors (excluding external standby)
        if (pollingHealth.consecutiveErrors > 8) {
          console.warn(`[Telegram Watchdog] Excessive polling errors (${pollingHealth.consecutiveErrors}). Restarting loop...`);
          this.restartsTriggered++;
          this.alerts.push(`Restarted due to ${pollingHealth.consecutiveErrors} consecutive errors.`);
          pollingService.restart('excessive_consecutive_errors');
          return;
        }
      }
    }

    // 4. Ensure WebApp URL & Menu Button are synced
    const effectiveUrl = getEffectiveWebAppUrl();
    if (effectiveUrl && effectiveUrl.startsWith('https://')) {
      if (this.cachedBotInfo && effectiveUrl !== this.lastSyncedMenuUrl) {
        this.lastSyncedMenuUrl = effectiveUrl;
        botService
          .setChatMenuButton(undefined, effectiveUrl)
          .then((res) => {
            if (res.ok) {
              console.log(`[Telegram Watchdog] 🔄 ChatMenuButton synced with: ${effectiveUrl}`);
            }
          })
          .catch((e) => console.warn('[Telegram Watchdog] Failed to sync menu button:', e?.message));
      }
    }
  }

  /**
   * Comprehensive Health Report
   */
  public async getFullReport(): Promise<TelegramBotHealthReport> {
    const token = botService.getBotToken();
    const isConfigured = Boolean(token && token.length > 10);
    const pollingHealth = pollingService.getHealth();
    const effectiveUrl = getEffectiveWebAppUrl();
    const tunnelUrl = tunnelService.getActiveTunnelUrl();

    let status: TelegramBotHealthReport['watchdog']['status'] = 'healthy';
    if (!isConfigured) {
      status = 'unconfigured';
    } else if (pollingHealth.status === 'error' || pollingHealth.status === 'conflict') {
      status = 'degraded';
    } else if (this.alerts.length > 0) {
      status = 'degraded';
    }

    return {
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - this.startTime) / 1000),
      botConfigured: isConfigured,
      botInfo: this.cachedBotInfo,
      polling: pollingHealth,
      webhook: this.cachedWebhookInfo,
      activeWebAppUrl: effectiveUrl,
      tunnelUrl: tunnelUrl,
      watchdog: {
        checksRun: this.checksRun,
        restartsTriggered: this.restartsTriggered,
        lastCheckAt: this.lastCheckAt ? this.lastCheckAt.toISOString() : null,
        status,
        alerts: this.alerts,
      },
    };
  }
}

export const watchdogService = new TelegramWatchdogService();
