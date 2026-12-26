import { AppError } from '../../lib/errors.js';

export interface RetryExecutionOptions {
  idempotent: boolean;
  maxRetries: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  timeoutMs: number;
  parentSignal?: AbortSignal;
  isCancelRequested?: () => Promise<boolean>;
  onRetry?: (attempt: number, error: Error, delayMs: number) => Promise<void> | void;
}

export class AgentCancelledError extends AppError {
  constructor(message = 'Agent execution was cancelled') {
    super(499, 'AGENT_CANCELLED', message);
  }
}

export class AgentTimeoutError extends AppError {
  constructor(message = 'Agent step timed out') {
    super(504, 'AGENT_TIMEOUT', message);
  }
}

function isNonRetryableError(err: unknown): boolean {
  if (
    err instanceof AgentCancelledError ||
    err instanceof AgentTimeoutError
  ) {
    return true;
  }
  if (err instanceof AppError) {
    // Never retry auth, validation, approval, conflict, budget, or audit-fail-closed errors
    return [400, 401, 403, 404, 409, 429, 499, 503].includes(err.statusCode);
  }
  return false;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new AgentCancelledError());
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new AgentCancelledError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Executes a step with strict AbortController timeout, cooperative cancellation,
 * and bounded exponential backoff retry STRICTLY for idempotent operations.
 * Non-idempotent actions are executed at most once (zero blind retries).
 */
export async function executeWithResilience<T>(
  fn: (signal: AbortSignal, attempt: number) => Promise<T>,
  options: RetryExecutionOptions
): Promise<{ result: T; attempts: number }> {
  const allowedRetries = options.idempotent ? Math.max(0, options.maxRetries) : 0;
  const maxAttempts = allowedRetries + 1;
  const baseDelayMs = options.baseDelayMs ?? 150;
  const maxDelayMs = options.maxDelayMs ?? 2000;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.parentSignal?.aborted) {
      throw new AgentCancelledError();
    }
    if (options.isCancelRequested && (await options.isCancelRequested())) {
      throw new AgentCancelledError('Distributed cancellation requested');
    }

    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new AgentTimeoutError(`Step exceeded timeout of ${options.timeoutMs}ms`));
    }, options.timeoutMs);

    const onParentAbort = () => {
      controller.abort(options.parentSignal?.reason ?? new AgentCancelledError());
    };
    if (options.parentSignal) {
      options.parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }

    try {
      const result = await Promise.race([
        fn(controller.signal, attempt),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => reject(controller.signal.reason ?? new AgentCancelledError()),
            { once: true }
          );
        }),
      ]);
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (timedOut) {
        throw err instanceof AgentTimeoutError
          ? err
          : new AgentTimeoutError(`Step exceeded timeout of ${options.timeoutMs}ms`);
      }
      if (options.parentSignal?.aborted) {
        throw new AgentCancelledError();
      }
      if (!options.idempotent || isNonRetryableError(err) || attempt >= maxAttempts) {
        throw err;
      }

      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.floor(Math.random() * Math.max(10, Math.floor(expDelay * 0.25)));
      const delayMs = expDelay + jitter;
      if (options.onRetry) {
        await options.onRetry(
          attempt,
          err instanceof Error ? err : new Error(String(err)),
          delayMs
        );
      }
      await sleepWithAbort(delayMs, controller.signal);
    } finally {
      clearTimeout(timer);
      if (options.parentSignal) {
        options.parentSignal.removeEventListener('abort', onParentAbort);
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Step execution failed');
}
