/**
 * SAHAR.UZ — PRODUCTION-READY POS AUDIO & ORDER NOTIFICATION SYSTEM
 * 
 * Slogan: "Sahardan arzon narxlar!"
 * 
 * Triple-Layer Playback Pipeline:
 * Layer 1: In-Memory Pre-decoded Web Audio API AudioBuffer (Zero-latency, 100% resilient across WebKit/iOS/Android/Desktop)
 * Layer 2: Pre-warmed HTMLAudioElement (Fallback for legacy environments)
 * Layer 3: Mathematical Multi-Harmonic Web Audio Bell Synthesizer (Zero asset dependency, E5->B5->G#6->E6->B6)
 * 
 * Features:
 * - 10-point comprehensive diagnostic report on test button click
 * - Immediate auto-unlock on first user interaction (touch, click, keydown)
 * - Safe asynchronous Web Audio API decoding with ArrayBuffer cloning for WebKit
 * - Strict anti-spam, order ID deduplication, and sequential audio queue
 * - Full Mobile & Telegram Mini App Haptic Feedback integration
 * - LocalStorage persistence of sound state and volume
 * - Reactive state subscribers for real-time UI status updates
 */

import { db } from './database';
import { authService } from './authService';

export interface SaharAudioOrderEvent {
  orderId: string;
  orderNumber: string;
  branch: string;
  total: number;
  subtotal?: number;
  deliveryMethod?: string;
  customerName?: string;
  customerPhone?: string;
  itemsCount?: number;
  createdAt: string;
  timestamp: string;
  eventType?: 'NEW_ORDER_CREATED' | 'ORDER_STATUS_UPDATED';
}

export interface AudioDiagnostics {
  soundEnabled: boolean;
  volume: number;
  muted: boolean;
  audioUrl: string;
  audioElementExists: boolean;
  audioElementReadyState: number;
  audioContextState: string;
  audioBufferLoaded: boolean;
  engineUsed: string;
  playbackSuccess: boolean;
  elapsedMs: number;
  errorMessage?: string;
  errorName?: string;
}

export interface AudioTestResult {
  success: boolean;
  message: string;
  diagnostics: AudioDiagnostics;
}

export interface AudioStatusInfo {
  enabled: boolean;
  ready: boolean;
  statusText: 'ready' | 'disabled' | 'error' | 'unlocked';
  volume: number;
  muted: boolean;
  audioContextState: string;
  preloaded: boolean;
  engine: string;
}

type OrderEventListener = (event: SaharAudioOrderEvent) => void;
type StatusChangeListener = (status: AudioStatusInfo) => void;

class SaharAudioService {
  private static instance: SaharAudioService;

  // Settings
  private soundEnabled: boolean = true;
  private volume: number = 0.9;

  // Audio Engines
  private audioElement: HTMLAudioElement | null = null;
  private audioContext: AudioContext | null = null;
  private audioBuffer: AudioBuffer | null = null;
  private isBufferLoading: boolean = false;
  private activeAudioUrl: string = '/assets/sounds/sahar-new-order.mp3';
  private elementCanPlay: boolean = false;
  private isUnlocked: boolean = false;

  // Spam protection & deduplication
  private lastSoundPlayedAt: number = 0;
  private readonly SOUND_COOLDOWN_MS = 2000;
  private processedOrderIds = new Set<string>();

  // Queue for multiple simultaneous orders
  private orderSoundQueue: Array<{ orderId?: string; branch?: string }> = [];
  private isProcessingQueue: boolean = false;

  // Reactive listeners
  private orderListeners: Set<OrderEventListener> = new Set();
  private statusListeners: Set<StatusChangeListener> = new Set();
  private sseEventSource: EventSource | null = null;
  private currentBranch: string = '';
  private userRole: string = 'cashier';

  private constructor() {
    this.initSettings();
    if (typeof window !== 'undefined') {
      this.initAudioElement();
      this.setupAutoUnlock();
      // Pre-fetch and decode audio asset into memory
      this.preloadAudioBuffer();
    }
  }

  public static getInstance(): SaharAudioService {
    if (!SaharAudioService.instance) {
      SaharAudioService.instance = new SaharAudioService();
    }
    return SaharAudioService.instance;
  }

  /**
   * Load saved sound settings from localStorage
   */
  private initSettings(): void {
    if (typeof window === 'undefined') return;
    try {
      const savedEnabled = localStorage.getItem('sahar_pos_sound_enabled');
      this.soundEnabled = savedEnabled !== null ? savedEnabled === 'true' : true;

      const savedVol = localStorage.getItem('sahar_pos_sound_volume');
      if (savedVol !== null) {
        const parsed = parseFloat(savedVol);
        if (!isNaN(parsed) && parsed >= 0.05 && parsed <= 1) {
          this.volume = parsed;
        }
      }
    } catch (e) {
      console.warn('[SAHAR AUDIO] Failed to read localStorage settings:', e);
      this.soundEnabled = true;
    }
  }

  /**
   * Safe getter or constructor for AudioContext
   */
  private getOrCreateAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioContext || this.audioContext.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.audioContext = new AudioCtx();
        } catch (e) {
          console.warn('[SAHAR AUDIO] AudioContext creation error:', e);
        }
      }
    }
    return this.audioContext;
  }

  /**
   * Create and configure preloaded HTMLAudioElement (Layer 2)
   */
  private initAudioElement(): void {
    try {
      this.audioElement = new Audio();
      this.audioElement.preload = 'auto';
      this.audioElement.volume = this.volume;
      this.audioElement.muted = false;
      this.audioElement.src = this.activeAudioUrl;

      this.audioElement.addEventListener('canplaythrough', () => {
        this.elementCanPlay = true;
        this.notifyStatusSubscribers();
      });

      this.audioElement.addEventListener('error', (e) => {
        console.warn('[SAHAR AUDIO] HTMLAudioElement asset load warning:', e);
      });
    } catch (err) {
      console.warn('[SAHAR AUDIO] HTMLAudioElement init error:', err);
    }
  }

  /**
   * Decode audio data safely across Safari/WebKit engines
   */
  private async safeDecodeAudioData(ctx: AudioContext, buffer: ArrayBuffer): Promise<AudioBuffer> {
    return new Promise<AudioBuffer>((resolve, reject) => {
      // Clone buffer because WebKit decodeAudioData detaches the input ArrayBuffer
      const copy = buffer.slice(0);
      const promise = ctx.decodeAudioData(
        copy,
        (decoded) => resolve(decoded),
        (err) => reject(err)
      );
      if (promise && typeof promise.then === 'function') {
        promise.then(resolve).catch(reject);
      }
    });
  }

  /**
   * Preload and decode audio asset into memory (Layer 1)
   */
  private async preloadAudioBuffer(): Promise<boolean> {
    if (this.audioBuffer) return true;
    if (this.isBufferLoading) return false;
    this.isBufferLoading = true;

    const urls = [
      '/assets/sounds/sahar-new-order.mp3',
      '/assets/sounds/sahar-new-order.wav',
      '/assets/sounds/sahar-new-order.ogg',
    ];

    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) {
          console.warn(`[SAHAR AUDIO] Preload fetch failed for ${url} (HTTP ${res.status})`);
          continue;
        }

        const arrayBuf = await res.arrayBuffer();
        if (!arrayBuf || arrayBuf.byteLength === 0) continue;

        const ctx = this.getOrCreateAudioContext();
        if (ctx) {
          this.audioBuffer = await this.safeDecodeAudioData(ctx, arrayBuf);
          this.activeAudioUrl = url;
          this.isBufferLoading = false;
          this.notifyStatusSubscribers();
          console.log(`[SAHAR AUDIO] ✅ Pre-decoded audio buffer ready: ${url} (${(arrayBuf.byteLength / 1024).toFixed(1)} KB)`);
          return true;
        }
      } catch (err: any) {
        console.warn(`[SAHAR AUDIO] Preload decode error for ${url}:`, err?.message || err);
      }
    }

    this.isBufferLoading = false;
    return false;
  }

  /**
   * Automatic unlock on first user gesture across mobile & desktop browsers
   */
  private setupAutoUnlock(): void {
    const unlockHandler = () => {
      this.unlockAudio();
      window.removeEventListener('click', unlockHandler);
      window.removeEventListener('touchstart', unlockHandler);
      window.removeEventListener('keydown', unlockHandler);
    };

    window.addEventListener('click', unlockHandler, { once: true, passive: true });
    window.addEventListener('touchstart', unlockHandler, { once: true, passive: true });
    window.addEventListener('keydown', unlockHandler, { once: true, passive: true });
  }

  /**
   * Unlock Web Audio Context and prime playback engine
   */
  public async unlockAudio(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const ctx = this.getOrCreateAudioContext();
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume();
      }

      // Play 1-sample silence to prime WebKit/iOS WebAudio engine
      if (ctx && ctx.state === 'running') {
        try {
          const silentBuffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = silentBuffer;
          source.connect(ctx.destination);
          source.start(0);
        } catch {
          // ignore silent prime error
        }
      }

      if (!this.audioBuffer) {
        this.preloadAudioBuffer().catch(() => {});
      }

      this.isUnlocked = true;
      this.notifyStatusSubscribers();
      return true;
    } catch (err: any) {
      console.warn('[SAHAR AUDIO] Audio unlock exception:', err?.message || err);
      return false;
    }
  }

  /**
   * Check if sound notifications are enabled
   */
  public isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  /**
   * Toggle or set sound enabled state with persistence
   */
  public setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    try {
      localStorage.setItem('sahar_pos_sound_enabled', enabled ? 'true' : 'false');
    } catch {
      // ignore
    }
    this.notifyStatusSubscribers();
  }

  /**
   * Get current volume (0.05 to 1.0)
   */
  public getVolume(): number {
    return this.volume;
  }

  /**
   * Set volume with persistence
   */
  public setVolume(vol: number): void {
    this.volume = Math.max(0.05, Math.min(1, vol));
    if (this.audioElement) {
      this.audioElement.volume = this.volume;
    }
    try {
      localStorage.setItem('sahar_pos_sound_volume', this.volume.toString());
    } catch {
      // ignore
    }
    this.notifyStatusSubscribers();
  }

  /**
   * Subscribe to real-time audio status changes
   */
  public subscribeStatus(listener: StatusChangeListener): () => void {
    this.statusListeners.add(listener);
    // Send immediate initial status
    listener(this.getStatus());
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private notifyStatusSubscribers(): void {
    const status = this.getStatus();
    this.statusListeners.forEach((fn) => {
      try {
        fn(status);
      } catch (e) {
        console.error('[SAHAR AUDIO] Status subscriber error:', e);
      }
    });
  }

  /**
   * Get current comprehensive status
   */
  public getStatus(): AudioStatusInfo {
    const ctxState = this.audioContext ? this.audioContext.state : 'uninitialized';
    const isReady = this.soundEnabled && (!!this.audioBuffer || this.elementCanPlay || ctxState === 'running');
    return {
      enabled: this.soundEnabled,
      ready: isReady,
      statusText: !this.soundEnabled ? 'disabled' : isReady ? 'ready' : 'unlocked',
      volume: this.volume,
      muted: this.audioElement ? this.audioElement.muted : false,
      audioContextState: ctxState,
      preloaded: !!this.audioBuffer || this.elementCanPlay,
      engine: this.audioBuffer ? 'DecodedBuffer' : this.elementCanPlay ? 'HTML5Audio' : 'Synthesizer',
    };
  }

  /**
   * Trigger Telegram Mini App and mobile standard haptic feedback
   */
  public triggerHapticFeedback(): void {
    try {
      // 1. Telegram WebApp Haptic Feedback
      const tg = (window as any).Telegram?.WebApp;
      if (tg?.HapticFeedback) {
        tg.HapticFeedback.notificationOccurred('success');
        setTimeout(() => {
          tg.HapticFeedback?.impactOccurred('medium');
        }, 120);
        return;
      }

      // 2. Browser standard Navigator Vibrate
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([150, 70, 180]);
      }
    } catch (e) {
      console.warn('[SAHAR AUDIO] Haptic feedback non-fatal error:', e);
    }
  }

  /**
   * Core multi-layer playback engine:
   * Layer 1: In-memory pre-decoded AudioBuffer (0ms, 100% reliable)
   * Layer 2: Pre-warmed HTMLAudioElement
   * Layer 3: Synthesized Web Audio chime (Pure math fallback)
   */
  private async executePlayback(vol: number): Promise<{ success: boolean; engine: string; error?: any }> {
    const effectiveVol = Math.max(0.05, Math.min(1.0, vol));

    // Layer 1: In-memory pre-decoded AudioBuffer (Fastest, 100% reliable)
    const ctx = this.getOrCreateAudioContext();
    if (ctx) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        if (this.audioBuffer) {
          const source = ctx.createBufferSource();
          source.buffer = this.audioBuffer;

          const gainNode = ctx.createGain();
          gainNode.gain.setValueAtTime(effectiveVol, ctx.currentTime);

          source.connect(gainNode);
          gainNode.connect(ctx.destination);

          source.start(0);
          return { success: true, engine: 'WebAudio-DecodedBuffer' };
        }
      } catch (waErr: any) {
        console.warn('[SAHAR AUDIO] Layer 1 (AudioBuffer) playback warning:', waErr?.message || waErr);
      }
    }

    // Layer 2: Pre-warmed HTMLAudioElement
    if (this.audioElement) {
      try {
        this.audioElement.currentTime = 0;
        this.audioElement.volume = effectiveVol;
        this.audioElement.muted = false;

        const playPromise = this.audioElement.play();
        if (playPromise !== undefined) {
          await playPromise;
          return { success: true, engine: 'HTML5-AudioElement' };
        }
      } catch (htmlErr: any) {
        console.warn('[SAHAR AUDIO] Layer 2 (HTMLAudioElement) failed:', htmlErr?.message || htmlErr);
      }
    }

    // Layer 3: Mathematical Sahar.uz Bell Synthesizer (Zero asset dependency)
    if (ctx) {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const synthOk = this.synthesizeSaharSound(ctx, effectiveVol);
        if (synthOk) {
          return { success: true, engine: 'WebAudio-Synthesizer' };
        }
      } catch (synthErr: any) {
        console.warn('[SAHAR AUDIO] Layer 3 (Synthesizer) error:', synthErr?.message || synthErr);
        return { success: false, engine: 'None', error: synthErr };
      }
    }

    return {
      success: false,
      engine: 'None',
      error: new Error('Barcha audio ijro mexanizmlari muvaffaqiyatsiz bo‘ldi.'),
    };
  }

  /**
   * Fallback Web Audio API Synthesizer:
   * Bespoke Sahar.uz 5-note retail signature melody (E5 -> B5 -> G#6 -> E6 -> B6)
   * with acoustic harmonic overtones and safe linear timing ramps.
   */
  private synthesizeSaharSound(ctx: AudioContext, vol: number): boolean {
    const baseTime = Math.max(ctx.currentTime, 0) + 0.05;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(vol * 0.5, baseTime);
    masterGain.connect(ctx.destination);

    // Warm Sahar.uz Signature Melody:
    const notes = [
      { start: 0.00, freq: 659.25, dur: 0.8, gain: 0.9 },   // E5 (Warm fundamental)
      { start: 0.35, freq: 987.77, dur: 0.8, gain: 0.95 },  // B5 (Bright fifth)
      { start: 0.70, freq: 1661.22, dur: 1.1, gain: 1.0 },  // G#6 (Signature high bell)
      { start: 1.10, freq: 1318.51, dur: 0.75, gain: 0.8 }, // E6 (Spark)
      { start: 1.35, freq: 1975.53, dur: 1.2, gain: 0.85 }, // B6 (Crescendo sparkle)
    ];

    notes.forEach((n) => {
      const noteStart = baseTime + n.start;

      // 1. Sine wave (Fundamental tone)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, noteStart);

      gain.gain.setValueAtTime(0.0001, noteStart);
      gain.gain.linearRampToValueAtTime(n.gain * 0.5 * vol, noteStart + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + n.dur);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(noteStart);
      osc.stop(noteStart + n.dur + 0.05);

      // 2. Triangle wave (2.0x overtone bell chime)
      const oscHarmonic = ctx.createOscillator();
      const gainHarmonic = ctx.createGain();
      oscHarmonic.type = 'triangle';
      oscHarmonic.frequency.setValueAtTime(n.freq * 2.0, noteStart);

      gainHarmonic.gain.setValueAtTime(0.0001, noteStart);
      gainHarmonic.gain.linearRampToValueAtTime(n.gain * 0.2 * vol, noteStart + 0.015);
      gainHarmonic.gain.exponentialRampToValueAtTime(0.0001, noteStart + (n.dur * 0.5));

      oscHarmonic.connect(gainHarmonic);
      gainHarmonic.connect(masterGain);
      oscHarmonic.start(noteStart);
      oscHarmonic.stop(noteStart + (n.dur * 0.5) + 0.05);
    });

    return true;
  }

  /**
   * Explicitly play Test Sound and perform 10-point diagnostics
   */
  public async playTestSound(): Promise<AudioTestResult> {
    const startTime = performance.now();

    // 1. Direct gesture unlock
    await this.unlockAudio();

    // 2. Snapshot system state before playback
    const ctx = this.audioContext;
    const ctxState = ctx ? ctx.state : 'uninitialized';
    const readyState = this.audioElement ? this.audioElement.readyState : -1;
    const isMuted = this.audioElement ? this.audioElement.muted : false;

    // 3. Play sound (unconditional, it's an explicit test!)
    const result = await this.executePlayback(this.volume);
    this.triggerHapticFeedback();

    const elapsed = Math.round(performance.now() - startTime);

    // 4. Formulate 10-point diagnostic record
    const diagnostics: AudioDiagnostics = {
      soundEnabled: this.soundEnabled,
      volume: this.volume,
      muted: isMuted,
      audioUrl: this.activeAudioUrl,
      audioElementExists: !!this.audioElement,
      audioElementReadyState: readyState,
      audioContextState: ctxState,
      audioBufferLoaded: !!this.audioBuffer,
      engineUsed: result.engine,
      playbackSuccess: result.success,
      elapsedMs: elapsed,
      errorMessage: result.error?.message,
      errorName: result.error?.name,
    };

    // 5. Rich structured console diagnostic output
    console.log(
      `%c[SAHAR AUDIO DIAGNOSTICS]%c\n` +
      `├── enabled: ${diagnostics.soundEnabled}\n` +
      `├── volume: ${(diagnostics.volume * 100).toFixed(0)}% (muted: ${diagnostics.muted})\n` +
      `├── audioContextState: "${diagnostics.audioContextState}"\n` +
      `├── audioBufferLoaded: ${diagnostics.audioBufferLoaded}\n` +
      `├── audioElementReadyState: ${diagnostics.audioElementReadyState}\n` +
      `├── engineUsed: "${diagnostics.engineUsed}"\n` +
      `├── playbackResult: ${diagnostics.playbackSuccess ? 'SUCCESS (OK)' : 'FAILED'}\n` +
      `└── latency: ${diagnostics.elapsedMs}ms` +
      (diagnostics.errorMessage ? `\n└── error: [${diagnostics.errorName}] ${diagnostics.errorMessage}` : ''),
      'color: #10B981; font-weight: bold;',
      'color: inherit;'
    );

    return {
      success: result.success,
      message: result.success
        ? `🔊 Sahar.uz bildirishnoma signali muvaffaqiyatli chalindi (${result.engine})`
        : `🔴 Ovoz xatosi: ${result.error?.message || 'Brauzer ovozni chekladi. Iltimos ekranga teging.'}`,
      diagnostics,
    };
  }

  /**
   * Play unique Sahar.uz New Order Sound with deduplication, anti-spam, and queueing
   */
  public async playNewOrderSound(options?: {
    isTest?: boolean;
    orderId?: string;
    branch?: string;
  }): Promise<boolean> {
    const isTest = options?.isTest === true;
    const orderId = options?.orderId;

    if (!this.soundEnabled && !isTest) {
      return false;
    }

    // Deduplication check: do not play multiple times for the exact same order
    if (orderId && !isTest) {
      if (this.processedOrderIds.has(orderId)) {
        return false;
      }
      this.processedOrderIds.add(orderId);
      if (this.processedOrderIds.size > 500) {
        const oldest = this.processedOrderIds.values().next().value;
        if (oldest) this.processedOrderIds.delete(oldest);
      }
    }

    if (isTest) {
      const res = await this.executePlayback(this.volume);
      this.triggerHapticFeedback();
      return res.success;
    }

    // Push into ordered sound queue
    this.orderSoundQueue.push({ orderId, branch: options?.branch });
    this.processSoundQueue();
    return true;
  }

  /**
   * Process ordered sound queue sequentially with spacing
   */
  private async processSoundQueue(): Promise<void> {
    if (this.isProcessingQueue || this.orderSoundQueue.length === 0) return;
    this.isProcessingQueue = true;

    while (this.orderSoundQueue.length > 0) {
      const nextItem = this.orderSoundQueue.shift();
      const now = Date.now();
      const timeSinceLast = now - this.lastSoundPlayedAt;

      if (timeSinceLast < this.SOUND_COOLDOWN_MS) {
        await new Promise((r) => setTimeout(r, this.SOUND_COOLDOWN_MS - timeSinceLast));
      }

      this.lastSoundPlayedAt = Date.now();
      await this.executePlayback(this.volume);
      this.triggerHapticFeedback();

      // Controlled replay interval for multiple orders arriving at once
      if (this.orderSoundQueue.length > 0) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    this.isProcessingQueue = false;
  }

  /**
   * Subscribe to order SSE events without re-initializing stream
   */
  public onOrderEvent(listener: OrderEventListener): () => void {
    this.orderListeners.add(listener);
    return () => {
      this.orderListeners.delete(listener);
    };
  }

  /**
   * Connect to Real-Time SSE order stream
   */
  public connectOrderStream(options: {
    branch?: string;
    role?: string;
    onOrder?: OrderEventListener;
  }): () => void {
    if (typeof window === 'undefined') return () => {};

    const prevBranch = this.currentBranch;
    const prevRole = this.userRole;
    if (options.branch) this.currentBranch = options.branch;
    if (options.role) this.userRole = options.role;
    if (options.onOrder) {
      this.orderListeners.add(options.onOrder);
    }

    const needsReconnect =
      !this.sseEventSource ||
      this.sseEventSource.readyState === EventSource.CLOSED ||
      (options.branch && options.branch !== prevBranch) ||
      (options.role && options.role !== prevRole);

    const setupSSE = () => {
      try {
        if (this.sseEventSource) {
          this.sseEventSource.close();
        }

        const params = new URLSearchParams();
        if (this.currentBranch) params.append('branch', this.currentBranch);
        if (this.userRole) params.append('role', this.userRole);
        const adminToken = authService.getAdminToken();
        if (adminToken) {
          params.append('token', adminToken);
        }
        const tgInitData = (window as any).Telegram?.WebApp?.initData;
        if (typeof tgInitData === 'string' && tgInitData.trim()) {
          params.append('initData', tgInitData.trim());
        }

        const url = `/api/realtime/orders?${params.toString()}`;
        this.sseEventSource = new EventSource(url);

        this.sseEventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'NEW_ORDER_CREATED') {
              const orderEvt: SaharAudioOrderEvent = {
                orderId: data.orderId,
                orderNumber: data.orderNumber,
                branch: data.branch,
                total: data.total,
                subtotal: data.subtotal,
                deliveryMethod: data.deliveryMethod,
                customerName: data.customerName,
                customerPhone: data.customerPhone,
                itemsCount: data.itemsCount,
                createdAt: data.createdAt,
                timestamp: data.timestamp,
                eventType: 'NEW_ORDER_CREATED',
              };

              // Branch permission filter for cashiers
              if (this.userRole === 'cashier' && this.currentBranch) {
                const curNorm = this.currentBranch.toLowerCase().trim();
                const ordNorm = (orderEvt.branch || '').toLowerCase().trim();
                if (curNorm && ordNorm && curNorm !== ordNorm && !curNorm.includes(ordNorm) && !ordNorm.includes(curNorm)) {
                  return;
                }
              }

              // Persist live order into local cache and notify all Admin Engine views immediately
              if (data.order && data.order.id) {
                try {
                  db.upsertOrder(data.order);
                } catch {}
              }
              window.dispatchEvent(new CustomEvent('sahar:order-created', { detail: { order: data.order, event: orderEvt } }));
              window.dispatchEvent(new CustomEvent('sahar:orders-updated'));

              // Play unique Sahar sound
              this.playNewOrderSound({ orderId: orderEvt.orderId, branch: orderEvt.branch });

              // Notify component listeners
              this.orderListeners.forEach((fn) => {
                try {
                  fn(orderEvt);
                } catch (e) {
                  console.error('[SAHAR AUDIO] Listener callback error:', e);
                }
              });
            } else if (data.type === 'ORDER_STATUS_UPDATED') {
              const orderEvt: SaharAudioOrderEvent = {
                orderId: data.orderId,
                orderNumber: data.orderNumber,
                branch: data.branch,
                total: data.order?.total || 0,
                subtotal: data.order?.subtotal || 0,
                deliveryMethod: data.order?.delivery_method || 'standard',
                customerName: data.order?.customer_name || data.order?.customerName || 'Mijoz',
                customerPhone: data.order?.customer_phone || data.order?.customerPhone || '',
                itemsCount: Array.isArray(data.order?.items) ? data.order.items.length : 1,
                createdAt: data.order?.created_at || new Date().toISOString(),
                timestamp: data.timestamp || new Date().toISOString(),
                eventType: 'ORDER_STATUS_UPDATED',
              };

              if (data.order && data.order.id) {
                try {
                  db.upsertOrder(data.order);
                } catch {}
              }
              window.dispatchEvent(new CustomEvent('sahar:order-status-changed', { detail: { order: data.order, event: orderEvt } }));
              window.dispatchEvent(new CustomEvent('sahar:orders-updated'));

              this.orderListeners.forEach((fn) => {
                try {
                  fn(orderEvt);
                } catch (e) {
                  console.error('[SAHAR AUDIO] Status listener callback error:', e);
                }
              });
            } else if (data.type === 'NOTIFICATION_CREATED') {
              if (data.notification && data.notification.id) {
                try {
                  db.upsertAppNotification(data.notification, false);
                } catch {}
              }
              window.dispatchEvent(
                new CustomEvent('sahar:notifications-updated', {
                  detail: {
                    ...(data.counts || {}),
                    source: 'sse',
                    action: 'created',
                    notification: data.notification,
                  },
                })
              );
            } else if (data.type === 'NOTIFICATIONS_UPDATED') {
              try {
                if (data.action === 'read' && data.notificationId) {
                  if (data.notification && data.notification.id) {
                    db.upsertAppNotification(data.notification, false);
                  } else {
                    db.markNotificationAsRead(data.notificationId, 'admin');
                  }
                } else if (data.action === 'mark_all_read') {
                  db.markAllAdminOperationalNotificationsAsRead(authService.isSuperAdmin());
                } else if (data.action === 'archive' && data.notificationId) {
                  db.archiveNotification(data.notificationId, 'admin');
                } else if (data.action === 'delete' && data.notificationId) {
                  db.deleteAppNotification(data.notificationId, 'admin');
                }
              } catch {}
              window.dispatchEvent(
                new CustomEvent('sahar:notifications-updated', {
                  detail: {
                    ...(data.counts || {}),
                    source: 'sse',
                    action: data.action,
                    notificationId: data.notificationId,
                  },
                })
              );
            }
          } catch (err) {
            console.warn('[SAHAR AUDIO] SSE message parse error:', err);
          }
        };

        this.sseEventSource.onerror = (e) => {
          console.warn('[SAHAR AUDIO] SSE connection state issue (browser will auto-reconnect):', e);
        };
      } catch (err) {
        console.warn('[SAHAR AUDIO] SSE initialization exception:', err);
      }
    };

    if (needsReconnect) {
      setupSSE();
    }

    return () => {
      if (options.onOrder) {
        this.orderListeners.delete(options.onOrder);
      }
    };
  }

  /**
   * Disconnect and cleanup active streams
   */
  public disconnect(): void {
    if (this.sseEventSource) {
      this.sseEventSource.close();
      this.sseEventSource = null;
    }
    this.orderListeners.clear();
    this.statusListeners.clear();
  }
}

export const saharAudioService = SaharAudioService.getInstance();
