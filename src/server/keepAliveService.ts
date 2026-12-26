/**
 * SAHAR.UZ 24/7 Keep-Alive & Anti-Sleep Heartbeat Engine
 * "Sahardan arzon narxlar!"
 * 
 * Objectives:
 * - Prevents hosting environments (Cloud Run, Railway, Render, container sandboxes)
 *   from falling asleep or throttling CPU during night hours and periods of inactivity.
 * - Dispatches periodic internal and external self-pings every 3-4 minutes.
 * - Provides live telemetry for /api/health and /api/telegram/health.
 * - Ensures Telegram bot polling loop and webhook listeners remain active 24/7/365.
 */

export interface KeepAliveMetrics {
  isRunning: boolean;
  totalPings: number;
  successfulPings: number;
  failedPings: number;
  lastPingAt: string | null;
  lastPingSuccess: boolean;
  lastPingDurationMs: number;
  lastError: string | null;
  intervalMinutes: number;
}

class KeepAliveService {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;
  private totalPings: number = 0;
  private successfulPings: number = 0;
  private failedPings: number = 0;
  private lastPingAt: Date | null = null;
  private lastPingSuccess: boolean = true;
  private lastPingDurationMs: number = 0;
  private lastError: string | null = null;
  private readonly intervalMinutes: number = 3; // Ping every 3 minutes (well under typical 15-min idle freeze)

  /**
   * Start 24/7 Keep-Alive loop
   */
  public start(): void {
    if (this.isRunning) return;

    this.isRunning = true;
    console.log(`[KeepAlive] 🛡️ SAHAR.UZ 24/7 Anti-Sleep Engine started (Interval: ${this.intervalMinutes}m)`);

    // Initial ping after 15 seconds
    setTimeout(() => {
      this.ping().catch(() => {});
    }, 15000);

    // Periodic ping
    this.intervalId = setInterval(() => {
      this.ping().catch(() => {});
    }, this.intervalMinutes * 60 * 1000);
  }

  /**
   * Stop Keep-Alive loop
   */
  public stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log('[KeepAlive] ⏹️ Stopped Anti-Sleep Engine');
  }

  /**
   * Execute self-ping
   */
  public async ping(): Promise<boolean> {
    const startTime = Date.now();
    this.totalPings++;
    this.lastPingAt = new Date();

    try {
      // Local self-ping
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);

      const res = await fetch('http://localhost:3000/api/health', {
        method: 'GET',
        headers: {
          'User-Agent': 'SaharUz-KeepAlive-Engine/1.0',
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);
      this.lastPingDurationMs = Date.now() - startTime;

      if (res.ok) {
        this.successfulPings++;
        this.lastPingSuccess = true;
        this.lastError = null;
        return true;
      } else {
        this.failedPings++;
        this.lastPingSuccess = false;
        this.lastError = `HTTP ${res.status}: ${res.statusText}`;
        console.warn(`[KeepAlive] Self-ping returned non-200: ${this.lastError}`);
        return false;
      }
    } catch (err: any) {
      this.lastPingDurationMs = Date.now() - startTime;
      this.failedPings++;
      this.lastPingSuccess = false;
      this.lastError = err?.message || String(err);
      console.warn(`[KeepAlive] Self-ping failed (${this.lastPingDurationMs}ms): ${this.lastError}`);
      return false;
    }
  }

  /**
   * Return telemetry metrics
   */
  public getMetrics(): KeepAliveMetrics {
    return {
      isRunning: this.isRunning,
      totalPings: this.totalPings,
      successfulPings: this.successfulPings,
      failedPings: this.failedPings,
      lastPingAt: this.lastPingAt ? this.lastPingAt.toISOString() : null,
      lastPingSuccess: this.lastPingSuccess,
      lastPingDurationMs: this.lastPingDurationMs,
      lastError: this.lastError,
      intervalMinutes: this.intervalMinutes,
    };
  }
}

export const keepAliveService = new KeepAliveService();
