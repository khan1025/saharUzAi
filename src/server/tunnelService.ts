/**
 * SAHAR.UZ Cloudflare Zero-Friction Production Tunnel Service
 * 
 * Provides resilient, auto-healing public HTTPS connectivity for:
 * 1. Telegram Mini App (Web App buttons)
 * 2. Telegram Webhooks (if webhook mode is chosen with custom domain)
 * 3. 24/7 Auto-Recovery against Cloudflare Error 1033 and process crashes
 * 
 * Slogan: "Sahardan arzon narxlar!"
 */

import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import dgram from 'node:dgram';
import dns from 'node:dns';

let tunnelProcess: ChildProcess | null = null;
let adoptedTunnelPid: number | null = null;
let currentTunnelUrl: string | null = null;
let isStarting = false;
let isStoppingIntentionally = false;
let retryTimer: NodeJS.Timeout | null = null;
let watchdogInterval: NodeJS.Timeout | null = null;
let tunnelStartTime: number = 0;
let lastRestartTime: number = 0;
let restartsCount: number = 0;
let consecutiveErrors: number = 0;
let lastHealthCheckAt: string | null = null;
let lastHealthStatus: 'healthy' | 'unhealthy' | 'starting' = 'starting';
let cachedVersion: string | null = null;

const MIN_RESTART_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes minimum between auto-restarts
const WARMUP_GRACE_PERIOD_MS = 45 * 1000; // 45 seconds warmup after tunnel start
const MAX_CONSECUTIVE_ERRORS = 5; // 5 consecutive failures before considering restart

const TUNNEL_URL_FILE = path.join('/tmp', 'sahar_active_tunnel_url.txt');
const TUNNEL_PID_FILE = path.join('/tmp', 'sahar_cloudflared.pid');
const TUNNEL_LOG_FILE = path.join('/tmp', 'sahar_cloudflared.log');
const MAX_LOG_LINES = 100;
const recentLogs: string[] = [];

function isPidAlive(pid: number | null | undefined): boolean {
  if (!pid || !Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readTrackedPid(): number | null {
  try {
    if (!fs.existsSync(TUNNEL_PID_FILE)) return null;
    const raw = fs.readFileSync(TUNNEL_PID_FILE, 'utf-8').trim();
    const pid = Number(raw);
    return Number.isInteger(pid) && pid > 1 ? pid : null;
  } catch {
    return null;
  }
}

function isTunnelProcessAlive(): boolean {
  if (tunnelProcess && !tunnelProcess.killed && tunnelProcess.exitCode === null) {
    return true;
  }
  if (adoptedTunnelPid && isPidAlive(adoptedTunnelPid)) {
    return true;
  }
  const filePid = readTrackedPid();
  if (filePid && isPidAlive(filePid)) {
    adoptedTunnelPid = filePid;
    return true;
  }
  return false;
}

function appendLog(line: string) {
  const timestamp = new Date().toISOString();
  const formatted = `[${timestamp}] ${line}`;
  recentLogs.push(formatted);
  if (recentLogs.length > MAX_LOG_LINES) {
    recentLogs.shift();
  }
}

export const tunnelService = {
  /**
   * Returns current active Cloudflare Tunnel URL if running
   */
  getActiveTunnelUrl(): string | null {
    if (currentTunnelUrl && currentTunnelUrl.startsWith('https://')) {
      return currentTunnelUrl;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as any).__dynamicWebAppUrl) {
      return (globalThis as any).__dynamicWebAppUrl;
    }
    if (process.env.TUNNEL_WEBAPP_URL && process.env.TUNNEL_WEBAPP_URL.startsWith('https://')) {
      return process.env.TUNNEL_WEBAPP_URL;
    }
    try {
      if (fs.existsSync(TUNNEL_URL_FILE)) {
        const fileUrl = fs.readFileSync(TUNNEL_URL_FILE, 'utf-8').trim();
        if (fileUrl.startsWith('https://')) {
          return fileUrl;
        }
      }
    } catch {
      // safe ignore
    }
    return null;
  },

  /**
   * Find available cloudflared binary, or download automatically if missing
   */
  async ensureBinary(): Promise<string | null> {
    const existing = this.getBinaryPath();
    if (existing) {
      this.detectVersion(existing);
      return existing;
    }

    try {
      const binDir = path.join(process.cwd(), 'bin');
      if (!fs.existsSync(binDir)) {
        fs.mkdirSync(binDir, { recursive: true });
      }
      const targetPath = path.join(binDir, 'cloudflared');
      console.log('[TunnelService] 📥 Downloading latest cloudflared binary...');
      appendLog('Downloading latest cloudflared binary...');
      
      const arch = process.arch === 'arm64' ? 'cloudflared-linux-arm64' : 'cloudflared-linux-amd64';
      const { execSync } = await import('node:child_process');
      execSync(
        `curl -s -L -o "${targetPath}" https://github.com/cloudflare/cloudflared/releases/latest/download/${arch} && chmod +x "${targetPath}"`,
        { timeout: 30000 }
      );
      if (fs.existsSync(targetPath)) {
        console.log('[TunnelService] ✅ cloudflared binary ready at:', targetPath);
        appendLog(`cloudflared binary ready at: ${targetPath}`);
        this.detectVersion(targetPath);
        return targetPath;
      }
    } catch (err: any) {
      console.warn('[TunnelService] Failed to auto-download cloudflared:', err?.message);
      appendLog(`Failed to auto-download cloudflared: ${err?.message}`);
    }
    return this.getBinaryPath();
  },

  /**
   * Detect and cache cloudflared version
   */
  detectVersion(binaryPath: string): void {
    if (cachedVersion) return;
    try {
      const { execSync } = require('node:child_process');
      const out = execSync(`"${binaryPath}" --version`, { timeout: 4000 }).toString().trim();
      cachedVersion = out;
      appendLog(`Detected: ${out}`);
    } catch {
      cachedVersion = 'cloudflared (version detection skipped)';
    }
  },

  /**
   * Find available cloudflared binary
   */
  getBinaryPath(): string | null {
    const candidates = [
      path.join(process.cwd(), 'bin', 'cloudflared'),
      '/tmp/cloudflared',
      '/usr/local/bin/cloudflared',
      '/usr/bin/cloudflared',
    ];

    for (const p of candidates) {
      if (fs.existsSync(p)) {
        try {
          fs.accessSync(p, fs.constants.X_OK);
          return p;
        } catch {
          // not executable
        }
      }
    }
    return null;
  },

  /**
   * Update Telegram Bot menu button via direct Telegram API call
   */
  async updateTelegramMenuButton(url: string): Promise<boolean> {
    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (!token) return false;

    try {
      const resp = await fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          menu_button: {
            type: 'web_app',
            text: '🛍️ Buyurtma berish',
            web_app: { url },
          },
        }),
      });
      const data = await resp.json() as any;
      if (data && data.ok) {
        console.log(`[TunnelService] ✅ Telegram Bot Menu Button set to: ${url}`);
        appendLog(`Telegram Bot Menu Button updated to: ${url}`);
        return true;
      } else {
        console.warn('[TunnelService] Telegram setChatMenuButton error:', data?.description);
        appendLog(`Telegram setChatMenuButton rejected: ${data?.description}`);
        return false;
      }
    } catch (err: any) {
      console.warn('[TunnelService] Failed to notify Telegram API:', err?.message);
      appendLog(`Telegram API network error: ${err?.message}`);
      return false;
    }
  },

  /**
   * Start or maintain the tunnel process
   */
  async start(): Promise<string | null> {
    if (currentTunnelUrl && isTunnelProcessAlive()) {
      return currentTunnelUrl;
    }

    if (isStarting) {
      return currentTunnelUrl;
    }

    // Reuse an already-running detached cloudflared tunnel across server restarts
    // so open Telegram Mini App sessions NEVER receive Cloudflare HTTP 530!
    try {
      const existingPid = readTrackedPid();
      const existingUrl = fs.existsSync(TUNNEL_URL_FILE)
        ? fs.readFileSync(TUNNEL_URL_FILE, 'utf-8').trim()
        : '';
      if (existingPid && isPidAlive(existingPid) && existingUrl.startsWith('https://')) {
        let probeOk = false;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          const resp = await fetch(`${existingUrl}/api/health`, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Sahar-Tunnel-ReuseCheck/1.0' },
          });
          clearTimeout(timer);
          probeOk = resp.status === 200;
        } catch {
          probeOk = false;
        }
        if (probeOk) {
          adoptedTunnelPid = existingPid;
          currentTunnelUrl = existingUrl;
          tunnelStartTime = Date.now() - WARMUP_GRACE_PERIOD_MS;
          lastHealthStatus = 'healthy';
          process.env.TUNNEL_WEBAPP_URL = existingUrl;
          if (typeof globalThis !== 'undefined') {
            (globalThis as any).__dynamicWebAppUrl = existingUrl;
          }
          console.log(`[TunnelService] ♻️ Reusing existing live tunnel (PID=${existingPid}): ${existingUrl}`);
          appendLog(`Reused live detached tunnel (PID=${existingPid}): ${existingUrl}`);
          this.startWatchdog();
          return existingUrl;
        }
        // Existing detached process is dead or returning 530 — clean it up before spawning fresh
        try {
          process.kill(existingPid, 'SIGTERM');
        } catch {}
        try {
          if (fs.existsSync(TUNNEL_PID_FILE)) fs.unlinkSync(TUNNEL_PID_FILE);
        } catch {}
      }
    } catch {
      // safe fallback to starting a fresh tunnel
    }

    const binary = await this.ensureBinary();
    if (!binary) {
      console.warn('[TunnelService] cloudflared binary not found, relying on configured fallback URLs.');
      appendLog('cloudflared binary not found');
      return null;
    }

    isStarting = true;
    isStoppingIntentionally = false;

    // Check if Cloudflare Named Tunnel token is configured
    const tunnelToken = (process.env.CLOUDFLARE_TUNNEL_TOKEN || process.env.TUNNEL_TOKEN || '').trim();
    const isNamedTunnel = Boolean(tunnelToken && tunnelToken.length > 20);

    // If no Named Tunnel token is provided, and a permanent production URL is already configured
    // (e.g. sahar.uz, Cloud Run native HTTPS), do NOT spawn ephemeral trycloudflare quick tunnel.
    // Quick tunnels resolve to random *.trycloudflare.com hostnames that trigger Cloudflare Error 1033.
    // Only skip quick tunnel if explicitly disabled or running natively on Cloud Run with an active .run.app domain
    const isExplicitlyDisabled = process.env.DISABLE_TUNNEL === 'true';
    const isNativeCloudRun = Boolean(
      process.env.K_SERVICE &&
      (process.env.TELEGRAM_WEBAPP_URL?.includes('.run.app') || process.env.WEBAPP_URL?.includes('.run.app'))
    );

    const isProduction = process.env.NODE_ENV === 'production';
    const isCustomDomainSet = Boolean(process.env.TELEGRAM_WEBAPP_URL?.includes('sahar.uz') || process.env.WEBAPP_URL?.includes('sahar.uz'));
    const isDevTunnelExplicitlyAllowed = process.env.ENABLE_DEV_TUNNEL === 'true';

    // Fast DNS check to see if sahar.uz is actually resolving on public internet
    let isSaharUzResolving = false;
    try {
      isSaharUzResolving = await new Promise<boolean>((res) => {
        const timer = setTimeout(() => res(false), 1500);
        dns.lookup('sahar.uz', (err, addr) => {
          clearTimeout(timer);
          res(!err && Boolean(addr));
        });
      });
    } catch {
      isSaharUzResolving = false;
    }

    if (!isNamedTunnel && (isExplicitlyDisabled || isNativeCloudRun || ((isProduction || isCustomDomainSet) && isSaharUzResolving && !isDevTunnelExplicitlyAllowed))) {
      console.log('[TunnelService] ℹ️ Production environment active & sahar.uz DNS confirmed resolving. Ephemeral quick tunnel disabled.');
      appendLog('Production domain sahar.uz resolving cleanly. Ephemeral quick tunnel disabled.');
      isStarting = false;
      return null;
    }

    if (!isSaharUzResolving && !isNamedTunnel) {
      console.log('[TunnelService] ⚠️ sahar.uz DNS is NOT yet resolving on public internet. Launching resilient live tunnel fallback so Telegram Mini App does not show iOS white-screen...');
      appendLog('sahar.uz DNS not yet live. Spawning live HTTPS tunnel fallback.');
    }

    return new Promise((resolve) => {
      try {
        let spawnArgs: string[];
        if (isNamedTunnel) {
          console.log('[TunnelService] 🚀 Spawning Cloudflare Named Production Tunnel with token...');
          appendLog('Starting Cloudflare Named Tunnel with token...');
          spawnArgs = ['tunnel', '--no-autoupdate', 'run', '--token', tunnelToken];
        } else {
          console.log('[TunnelService] 🌐 Spawning Cloudflare Quick Tunnel on port 3000 (protocol: http2)...');
          appendLog('Starting Cloudflare Quick Tunnel on port 3000 (protocol: http2)...');
          spawnArgs = ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', 'http://127.0.0.1:3000'];
        }

        // Open a dedicated log file so cloudflared can run detached without receiving SIGPIPE
        // when server.ts restarts (preserves the same public URL and prevents Cloudflare HTTP 530!)
        let logFd: number | null = null;
        try {
          fs.writeFileSync(TUNNEL_LOG_FILE, '', 'utf-8');
          logFd = fs.openSync(TUNNEL_LOG_FILE, 'a');
        } catch {
          logFd = null;
        }

        const proc = spawn(binary, spawnArgs, {
          detached: true,
          stdio: logFd !== null ? ['ignore', logFd, logFd] : ['ignore', 'pipe', 'pipe'],
        });
        if (logFd !== null) {
          try {
            fs.closeSync(logFd);
          } catch {}
        }
        tunnelProcess = proc;
        adoptedTunnelPid = proc.pid || null;
        tunnelStartTime = Date.now();
        if (proc.pid) {
          try {
            fs.writeFileSync(TUNNEL_PID_FILE, String(proc.pid), 'utf-8');
          } catch {}
        }
        // Detach from parent event loop so cloudflared keeps serving localhost:3000 across server restarts
        try {
          proc.unref();
        } catch {}

        let resolved = false;
        let lastLogReadOffset = 0;
        let logPollInterval: NodeJS.Timeout | null = null;

        const processLogText = (text: string) => {
          if (proc !== tunnelProcess) return;
          const cleanText = text.trim();
          if (cleanText) {
            const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);
            for (const line of lines) {
              appendLog(`[cloudflared] ${line}`);
            }
          }

          if (isNamedTunnel && !resolved) {
            resolved = true;
            isStarting = false;
            if (logPollInterval) {
              clearInterval(logPollInterval);
              logPollInterval = null;
            }
            const configuredDomain = process.env.TELEGRAM_WEBAPP_URL || process.env.CUSTOM_WEBAPP_URL || 'https://sahar.uz';
            currentTunnelUrl = configuredDomain.replace(/\/$/, '');
            process.env.TUNNEL_WEBAPP_URL = currentTunnelUrl;
            if (typeof globalThis !== 'undefined') {
              (globalThis as any).__dynamicWebAppUrl = currentTunnelUrl;
            }
            try {
              fs.writeFileSync(TUNNEL_URL_FILE, currentTunnelUrl, 'utf-8');
            } catch {}
            console.log(`[TunnelService] ✅ Named Tunnel Connected to: ${currentTunnelUrl}`);
            appendLog(`Named Tunnel active: ${currentTunnelUrl}`);
            this.updateTelegramMenuButton(currentTunnelUrl);
            this.startWatchdog();
            resolve(currentTunnelUrl);
            return;
          }

          const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
          if (match && !resolved) {
            resolved = true;
            isStarting = false;
            if (logPollInterval) {
              clearInterval(logPollInterval);
              logPollInterval = null;
            }
            currentTunnelUrl = match[0].trim();
            process.env.TUNNEL_WEBAPP_URL = currentTunnelUrl;
            if (typeof globalThis !== 'undefined') {
              (globalThis as any).__dynamicWebAppUrl = currentTunnelUrl;
            }

            try {
              fs.writeFileSync(TUNNEL_URL_FILE, currentTunnelUrl, 'utf-8');
            } catch {
              // safe ignore
            }

            console.log(`[TunnelService] ✅ Live Public Tunnel Established: ${currentTunnelUrl}`);
            appendLog(`Live Quick Tunnel active: ${currentTunnelUrl}`);

            this.updateTelegramMenuButton(currentTunnelUrl);
            this.startWatchdog();
            resolve(currentTunnelUrl);
          }
        };

        if (logFd !== null) {
          logPollInterval = setInterval(() => {
            try {
              if (!fs.existsSync(TUNNEL_LOG_FILE)) return;
              const buf = fs.readFileSync(TUNNEL_LOG_FILE);
              if (buf.length > lastLogReadOffset) {
                const chunk = buf.subarray(lastLogReadOffset).toString('utf-8');
                lastLogReadOffset = buf.length;
                processLogText(chunk);
              }
            } catch {
              // safe ignore
            }
          }, 250);
        } else {
          proc.stdout?.on('data', (chunk: Buffer) => processLogText(chunk.toString()));
          proc.stderr?.on('data', (chunk: Buffer) => processLogText(chunk.toString()));
        }

        proc.on('exit', (code, signal) => {
          if (proc !== tunnelProcess) return;
          if (logPollInterval) {
            clearInterval(logPollInterval);
            logPollInterval = null;
          }
          const exitedUrl = currentTunnelUrl;
          console.warn(`[TunnelService] ⚠️ Tunnel process exited (code=${code}, signal=${signal})`);
          appendLog(`Process exited (code=${code}, signal=${signal})`);
          currentTunnelUrl = null;
          tunnelProcess = null;
          adoptedTunnelPid = null;
          isStarting = false;
          if (
            typeof globalThis !== 'undefined' &&
            exitedUrl &&
            (globalThis as any).__dynamicWebAppUrl === exitedUrl
          ) {
            delete (globalThis as any).__dynamicWebAppUrl;
          }
          if (process.env.TUNNEL_WEBAPP_URL === exitedUrl) {
            delete process.env.TUNNEL_WEBAPP_URL;
          }
          try {
            if (fs.existsSync(TUNNEL_URL_FILE)) fs.unlinkSync(TUNNEL_URL_FILE);
            if (fs.existsSync(TUNNEL_PID_FILE)) fs.unlinkSync(TUNNEL_PID_FILE);
          } catch {
            // safe
          }

          if (!isStoppingIntentionally && !retryTimer) {
            restartsCount++;
            console.log(`[TunnelService] 🔄 Auto-recovering tunnel (Restart #${restartsCount})...`);
            appendLog(`Scheduling auto-restart #${restartsCount} in 3s...`);
            retryTimer = setTimeout(() => {
              retryTimer = null;
              this.start().catch((e) => console.warn('[TunnelService Auto-Restart Error]', e));
            }, 3000);
          }
        });

        proc.on('error', (err) => {
          if (proc !== tunnelProcess) return;
          if (logPollInterval) {
            clearInterval(logPollInterval);
            logPollInterval = null;
          }
          console.warn('[TunnelService Process Error]', err);
          appendLog(`Process error: ${err.message}`);
          isStarting = false;
          if (!resolved) {
            resolved = true;
            resolve(null);
          }
        });

        // Safety timeout (20s)
        setTimeout(() => {
          if (!resolved) {
            resolved = true;
            isStarting = false;
            if (logPollInterval) {
              clearInterval(logPollInterval);
              logPollInterval = null;
            }
            resolve(currentTunnelUrl);
          }
        }, 20000);
      } catch (err: any) {
        console.warn('[TunnelService Startup Exception]', err);
        appendLog(`Startup exception: ${err?.message}`);
        isStarting = false;
        resolve(null);
      }
    });
  },

  /**
   * Health Check & Auto-Recovery Watchdog
   * Continuously verifies tunnel health from the public internet
   * Detects Cloudflare Error 1033, DNS unresolvability, or dropped sockets
   */
  startWatchdog(): void {
    if (watchdogInterval) return;

    watchdogInterval = setInterval(async () => {
      await this.runHealthCheck();
    }, 30000);

    // Initial check after warmup grace period (45s) to allow Anycast DNS propagation
    setTimeout(() => this.runHealthCheck(), WARMUP_GRACE_PERIOD_MS);
  },

  /**
   * Run single health check cycle against public endpoint
   */
  async runHealthCheck(): Promise<boolean> {
    lastHealthCheckAt = new Date().toISOString();

    // 1. If process is dead, trigger restart
    if (!isTunnelProcessAlive()) {
      if (!isStoppingIntentionally) {
        console.warn('[TunnelService Watchdog] ⚠️ Process died or is missing. Restarting...');
        appendLog('Watchdog detected missing process. Triggering restart...');
        lastHealthStatus = 'unhealthy';
        await this.restart();
        return false;
      }
      return false;
    }

    // 2. Warmup grace period: allow the newly established tunnel time to stabilize
    const uptime = Date.now() - tunnelStartTime;
    if (uptime < WARMUP_GRACE_PERIOD_MS) {
      lastHealthStatus = 'starting';
      return true;
    }

    // 3. If quick tunnel is running, test public resolution
    const activeUrl = this.getActiveTunnelUrl();
    if (!activeUrl) {
      lastHealthStatus = 'starting';
      return false;
    }

    // 4. Verify local backend health first (http://127.0.0.1:3000/api/health)
    try {
      const localResp = await fetch('http://127.0.0.1:3000/api/health', {
        headers: { 'User-Agent': 'Sahar-Tunnel-Watchdog/Local' },
      });
      if (!localResp.ok) {
        // If local server is not ready or busy, tunnel is not the problem
        return false;
      }
    } catch {
      return false;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const resp = await fetch(`${activeUrl}/api/health`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Sahar-Tunnel-Watchdog/2.0' },
      });
      clearTimeout(timeoutId);

      // Cloudflare Error 1033 returns HTTP 530 or 502 with CF HTML error
      if (resp.status === 200) {
        consecutiveErrors = 0;
        lastHealthStatus = 'healthy';
        return true;
      } else {
        consecutiveErrors++;
        lastHealthStatus = 'unhealthy';
        console.warn(`[TunnelService Watchdog] ⚠️ Public URL health check returned HTTP ${resp.status} (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS})`);
        appendLog(`Health check returned HTTP ${resp.status} (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS})`);
      }
    } catch (err: any) {
      consecutiveErrors++;
      lastHealthStatus = 'unhealthy';
      console.warn(`[TunnelService Watchdog] ⚠️ Health check ping error (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}): ${err?.message}`);
      appendLog(`Health check failed (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}): ${err?.message}`);
    }

    // Auto-recovery only if MAX_CONSECUTIVE_ERRORS reached and not in cooldown
    if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS && !isStoppingIntentionally) {
      const timeSinceLastRestart = Date.now() - lastRestartTime;
      if (timeSinceLastRestart < MIN_RESTART_INTERVAL_MS) {
        console.warn(`[TunnelService Watchdog] ⏳ Auto-recovery in cooldown (${Math.round((MIN_RESTART_INTERVAL_MS - timeSinceLastRestart) / 1000)}s remaining). Suppressing restart to maintain URL stability.`);
        consecutiveErrors = 0;
        return false;
      }

      console.warn('[TunnelService Watchdog] 🚨 Cloudflare Tunnel failure (Error 1033 / Unreachable) confirmed! Executing Auto-Recovery...');
      appendLog(`Auto-recovering tunnel due to ${MAX_CONSECUTIVE_ERRORS} consecutive failed health checks (Error 1033)...`);
      consecutiveErrors = 0;
      lastRestartTime = Date.now();
      await this.restart();
      return false;
    }

    return false;
  },

  /**
   * Restart active tunnel (Clean shutdown + fresh handshake)
   */
  async restart(): Promise<string | null> {
    const oldProc = tunnelProcess;
    this.stop();
    restartsCount++;
    lastRestartTime = Date.now();

    // Wait for the old process to fully exit (up to 3s)
    if (oldProc) {
      await new Promise<void>((res) => {
        if (oldProc.killed || oldProc.exitCode !== null) return res();
        const timer = setTimeout(() => res(), 3000);
        oldProc.once('exit', () => {
          clearTimeout(timer);
          res();
        });
      });
    }

    // Small delay to ensure port and network sockets are freed
    await new Promise((r) => setTimeout(r, 1000));
    return this.start();
  },

  /**
   * Stop active tunnel gracefully
   */
  stop(): void {
    isStoppingIntentionally = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (watchdogInterval) {
      clearInterval(watchdogInterval);
      watchdogInterval = null;
    }
    if (tunnelProcess) {
      try {
        tunnelProcess.kill('SIGTERM');
      } catch {}
      tunnelProcess = null;
    }
    const trackedPid = adoptedTunnelPid || readTrackedPid();
    if (trackedPid && isPidAlive(trackedPid)) {
      try {
        process.kill(trackedPid, 'SIGTERM');
      } catch {}
    }
    adoptedTunnelPid = null;
    const prevUrl = currentTunnelUrl;
    currentTunnelUrl = null;
    isStarting = false;
    if (typeof globalThis !== 'undefined' && (!prevUrl || (globalThis as any).__dynamicWebAppUrl === prevUrl)) {
      delete (globalThis as any).__dynamicWebAppUrl;
    }
    if (prevUrl && process.env.TUNNEL_WEBAPP_URL === prevUrl) {
      delete process.env.TUNNEL_WEBAPP_URL;
    }
    try {
      if (fs.existsSync(TUNNEL_URL_FILE)) fs.unlinkSync(TUNNEL_URL_FILE);
      if (fs.existsSync(TUNNEL_PID_FILE)) fs.unlinkSync(TUNNEL_PID_FILE);
    } catch {
      // safe
    }
    appendLog('Tunnel stopped intentionally');
  },

  /**
   * Diagnostic Outbound Connectivity Tests
   * Tests TCP 443 (HTTP/2), UDP 7844 (QUIC), and DNS
   */
  async testConnectivity(): Promise<{
    tcp443: boolean;
    udp7844: boolean;
    dnsCloudflare: boolean;
    dnsTelegram: boolean;
    details: Record<string, any>;
  }> {
    const results = {
      tcp443: false,
      udp7844: false,
      dnsCloudflare: false,
      dnsTelegram: false,
      details: {} as Record<string, any>,
    };

    // 1. Test DNS Cloudflare
    try {
      await new Promise<void>((resolve, reject) => {
        dns.lookup('region1.v2.argotunnel.com', (err, address) => {
          if (err) reject(err);
          else {
            results.dnsCloudflare = true;
            results.details.cloudflareIp = address;
            resolve();
          }
        });
      });
    } catch (e: any) {
      results.details.dnsCloudflareError = e.message;
    }

    // 2. Test DNS Telegram
    try {
      await new Promise<void>((resolve, reject) => {
        dns.lookup('api.telegram.org', (err, address) => {
          if (err) reject(err);
          else {
            results.dnsTelegram = true;
            results.details.telegramIp = address;
            resolve();
          }
        });
      });
    } catch (e: any) {
      results.details.dnsTelegramError = e.message;
    }

    // 3. Test TCP 443
    try {
      await new Promise<void>((resolve, reject) => {
        const socket = net.createConnection(443, 'region1.v2.argotunnel.com');
        socket.setTimeout(4000);
        socket.on('connect', () => {
          results.tcp443 = true;
          socket.end();
          resolve();
        });
        socket.on('error', (err) => {
          socket.destroy();
          reject(err);
        });
        socket.on('timeout', () => {
          socket.destroy();
          reject(new Error('TCP 443 timeout'));
        });
      });
    } catch (e: any) {
      results.details.tcp443Error = e.message;
    }

    // 4. Test UDP 7844 socket
    try {
      await new Promise<void>((resolve, reject) => {
        const client = dgram.createSocket('udp4');
        client.send(Buffer.from([0]), 7844, 'region1.v2.argotunnel.com', (err) => {
          if (err) {
            client.close();
            reject(err);
          } else {
            results.udp7844 = true;
            client.close();
            resolve();
          }
        });
      });
    } catch (e: any) {
      results.details.udp7844Error = e.message;
    }

    return results;
  },

  /**
   * Return recent log lines for debugging Cloudflare Error 1033
   */
  getRecentLogs(): string[] {
    return [...recentLogs];
  },

  /**
   * Comprehensive Tunnel Diagnostics Report
   */
  async getStatus(): Promise<{
    isRunning: boolean;
    mode: 'named_token' | 'quick_tunnel';
    activeUrl: string | null;
    cloudflaredVersion: string;
    uptimeSeconds: number;
    restartsCount: number;
    consecutiveErrors: number;
    lastHealthCheckAt: string | null;
    lastHealthStatus: 'healthy' | 'unhealthy' | 'starting';
    recentLogs: string[];
    connectivity: any;
  }> {
    const isNamed = Boolean(process.env.CLOUDFLARE_TUNNEL_TOKEN || process.env.TUNNEL_TOKEN);
    const connectivity = await this.testConnectivity();
    const isRunning = isTunnelProcessAlive();

    let combinedLogs = recentLogs.slice(-25);
    try {
      if (fs.existsSync(TUNNEL_LOG_FILE)) {
        const fileLines = fs
          .readFileSync(TUNNEL_LOG_FILE, 'utf-8')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(-20)
          .map((l) => `[cloudflared] ${l}`);
        if (fileLines.length > 0) {
          combinedLogs = [...recentLogs.slice(-10), ...fileLines].slice(-25);
        }
      }
    } catch {}

    return {
      isRunning,
      mode: isNamed ? 'named_token' : 'quick_tunnel',
      activeUrl: this.getActiveTunnelUrl(),
      cloudflaredVersion: cachedVersion || 'cloudflared (latest)',
      uptimeSeconds: tunnelStartTime ? Math.floor((Date.now() - tunnelStartTime) / 1000) : 0,
      restartsCount,
      consecutiveErrors,
      lastHealthCheckAt,
      lastHealthStatus,
      recentLogs: combinedLogs,
      connectivity,
    };
  },
};
