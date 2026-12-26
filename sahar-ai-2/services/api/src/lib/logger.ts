const LEVEL_ORDER = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
} as const;

type LogLevel = keyof typeof LEVEL_ORDER;

const REDACTED_KEYS = new Set([
  'authorization',
  'authstring',
  'bearer',
  'cookie',
  'set-cookie',
  'password',
  'token',
  'idtoken',
  'id_token',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'apikey',
  'api_key',
  'secret',
  'dek',
  'masterkey',
  'master_key',
  'vault_master_key',
  'vault_previous_master_keys',
  'wrappeddekb64',
  'wrapped_dek_b64',
  'ciphertext_b64',
  'sql_password',
  'sql_admin_password',
  'redis_password',
  'embedding_api_key',
  'gemini_api_key',
  'anthropic_api_key',
  'openai_api_key',
  'deepseek_api_key',
  'groq_api_key',
  'openrouter_api_key',
  'x-api-key',
]);

function redact(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redact(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export class StructuredLogger {
  private readonly minPriority: number;

  constructor(level: LogLevel = 'info') {
    this.minPriority = LEVEL_ORDER[level];
  }

  private emit(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (LEVEL_ORDER[level] < this.minPriority) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      service: 'sahar-ai-2-api',
      msg: message,
      ...(context ? (redact(context) as Record<string, unknown>) : {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }

  debug(msg: string, ctx?: Record<string, unknown>): void {
    this.emit('debug', msg, ctx);
  }
  info(msg: string, ctx?: Record<string, unknown>): void {
    this.emit('info', msg, ctx);
  }
  warn(msg: string, ctx?: Record<string, unknown>): void {
    this.emit('warn', msg, ctx);
  }
  error(msg: string, ctx?: Record<string, unknown>): void {
    this.emit('error', msg, ctx);
  }
}

export const logger = new StructuredLogger(
  (process.env.LOG_LEVEL as LogLevel) || 'info'
);
