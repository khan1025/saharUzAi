import type { CircuitBreakerState } from '@sahar-ai/contracts';

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeoutMs: number;
  halfOpenSuccessThreshold: number;
}

const DEFAULT_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 3,
  resetTimeoutMs: 30_000,
  halfOpenSuccessThreshold: 1,
};

/**
 * Per-provider Circuit Breaker (closed -> open -> half_open -> closed).
 * Protects chat traffic from hammering failing upstream providers.
 */
export class CircuitBreaker {
  private readonly config: CircuitBreakerConfig;
  private state: CircuitBreakerState = 'closed';
  private consecutiveFailures = 0;
  private halfOpenSuccesses = 0;
  private openedAtMs: number | null = null;
  private readonly nowFn: () => number;

  constructor(config?: Partial<CircuitBreakerConfig>, nowFn: () => number = () => Date.now()) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.nowFn = nowFn;
  }

  public getSnapshot(): {
    state: CircuitBreakerState;
    consecutiveFailures: number;
    openedAtMs: number | null;
  } {
    this.evaluateTransition();
    return {
      state: this.state,
      consecutiveFailures: this.consecutiveFailures,
      openedAtMs: this.openedAtMs,
    };
  }

  public canAttempt(): boolean {
    this.evaluateTransition();
    return this.state !== 'open';
  }

  public recordSuccess(): void {
    this.evaluateTransition();
    if (this.state === 'half_open') {
      this.halfOpenSuccesses++;
      if (this.halfOpenSuccesses >= this.config.halfOpenSuccessThreshold) {
        this.state = 'closed';
        this.consecutiveFailures = 0;
        this.halfOpenSuccesses = 0;
        this.openedAtMs = null;
      }
      return;
    }
    this.consecutiveFailures = 0;
    this.state = 'closed';
    this.openedAtMs = null;
  }

  public recordFailure(): void {
    this.evaluateTransition();
    this.consecutiveFailures++;
    if (this.state === 'half_open') {
      this.state = 'open';
      this.halfOpenSuccesses = 0;
      this.openedAtMs = this.nowFn();
      return;
    }
    if (this.consecutiveFailures >= this.config.failureThreshold) {
      this.state = 'open';
      this.openedAtMs = this.nowFn();
    }
  }

  public reset(): void {
    this.state = 'closed';
    this.consecutiveFailures = 0;
    this.halfOpenSuccesses = 0;
    this.openedAtMs = null;
  }

  private evaluateTransition(): void {
    if (
      this.state === 'open' &&
      this.openedAtMs !== null &&
      this.nowFn() - this.openedAtMs >= this.config.resetTimeoutMs
    ) {
      this.state = 'half_open';
      this.halfOpenSuccesses = 0;
    }
  }
}
