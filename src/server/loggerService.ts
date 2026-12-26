/**
 * SAHAR.UZ Centralized Production Logger & Redaction Engine
 * Slogan: "Sahardan arzon narxlar!"
 * 
 * Responsibilities:
 * - Structured logging (timestamp, level, service, endpoint, duration, reqId)
 * - Automatic sensitive data redaction (tokens, passwords, hashes, payment details)
 * - In-memory rolling log buffer for real-time Super Admin diagnostics
 */

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  service: string;
  endpoint?: string;
  method?: string;
  statusCode?: number;
  durationMs?: number;
  message: string;
  error?: string;
  stack?: string;
  metadata?: Record<string, any>;
}

// Sensitive keywords to redact
const SENSITIVE_PATTERNS = [
  /token/i,
  /password/i,
  /hash/i,
  /secret/i,
  /authorization/i,
  /initdata/i,
  /card_?number/i,
  /cvv/i,
  /api_?key/i,
];

class LoggerService {
  private buffer: LogEntry[] = [];
  private readonly maxBufferSize = 500;

  /**
   * Recursively mask sensitive fields in objects
   */
  public redactSensitiveData(data: any): any {
    if (data === null || data === undefined) return data;
    if (typeof data === 'string') {
      // Mask bot token patterns e.g. 123456:ABC-DEF...
      let sanitized = data;
      if (/\d{8,10}:[a-zA-Z0-9_-]{35}/.test(sanitized)) {
        sanitized = sanitized.replace(/\d{8,10}:[a-zA-Z0-9_-]{35}/g, '[REDACTED_TELEGRAM_TOKEN]');
      }
      // Mask 16-digit card numbers (Uzcard, Humo, Visa, MasterCard)
      if (/\b(?:8600|9860|4[0-9]{3}|5[1-5][0-9]{2})[0-9]{12}\b/.test(sanitized)) {
        sanitized = sanitized.replace(/\b(?:8600|9860|4[0-9]{3}|5[1-5][0-9]{2})[0-9]{12}\b/g, '[REDACTED_CARD_NUMBER]');
      }
      return sanitized;
    }
    if (Array.isArray(data)) {
      return data.map((item) => this.redactSensitiveData(item));
    }
    if (typeof data === 'object') {
      const redacted: Record<string, any> = {};
      for (const [key, value] of Object.entries(data)) {
        const isSensitive = SENSITIVE_PATTERNS.some((p) => p.test(key));
        if (isSensitive) {
          redacted[key] = '[REDACTED_SENSITIVE]';
        } else {
          redacted[key] = this.redactSensitiveData(value);
        }
      }
      return redacted;
    }
    return data;
  }

  private writeLog(
    level: LogLevel,
    service: string,
    message: string,
    options?: {
      endpoint?: string;
      method?: string;
      statusCode?: number;
      durationMs?: number;
      error?: any;
      metadata?: Record<string, any>;
    }
  ): LogEntry {
    const now = new Date().toISOString();
    const id = `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    let errMsg: string | undefined;
    let stackMsg: string | undefined;

    if (options?.error) {
      if (options.error instanceof Error) {
        errMsg = options.error.message;
        stackMsg = options.error.stack;
      } else {
        errMsg = String(options.error);
      }
    }

    const entry: LogEntry = {
      id,
      timestamp: now,
      level,
      service,
      endpoint: options?.endpoint,
      method: options?.method,
      statusCode: options?.statusCode,
      durationMs: options?.durationMs,
      message,
      error: errMsg,
      stack: stackMsg,
      metadata: options?.metadata ? this.redactSensitiveData(options.metadata) : undefined,
    };

    // Keep in circular rolling buffer
    this.buffer.unshift(entry);
    if (this.buffer.length > this.maxBufferSize) {
      this.buffer.pop();
    }

    // Terminal formatted output
    const prefix = `[${now}] [${level}] [${service}]`;
    const perf = options?.durationMs !== undefined ? ` (${options.durationMs}ms)` : '';
    const http = options?.method && options?.endpoint ? ` ${options.method} ${options.endpoint}` : '';
    const status = options?.statusCode ? ` -> ${options.statusCode}` : '';

    if (level === 'ERROR' || level === 'CRITICAL') {
      console.error(`${prefix}${http}${status}${perf} 🚨 ${message}`, errMsg || '');
    } else if (level === 'WARN') {
      console.warn(`${prefix}${http}${status}${perf} ⚠️ ${message}`);
    } else {
      console.log(`${prefix}${http}${status}${perf} ${message}`);
    }

    return entry;
  }

  public info(service: string, message: string, metadata?: Record<string, any>) {
    return this.writeLog('INFO', service, message, { metadata });
  }

  public warn(service: string, message: string, metadata?: Record<string, any>) {
    return this.writeLog('WARN', service, message, { metadata });
  }

  public error(service: string, message: string, error?: any, metadata?: Record<string, any>) {
    return this.writeLog('ERROR', service, message, { error, metadata });
  }

  public critical(service: string, message: string, error?: any, metadata?: Record<string, any>) {
    return this.writeLog('CRITICAL', service, message, { error, metadata });
  }

  public http(
    service: string,
    method: string,
    endpoint: string,
    statusCode: number,
    durationMs: number,
    message: string = 'HTTP Request'
  ) {
    const level: LogLevel = statusCode >= 500 ? 'ERROR' : statusCode >= 400 ? 'WARN' : 'INFO';
    return this.writeLog(level, service, message, {
      method,
      endpoint,
      statusCode,
      durationMs,
    });
  }

  public getRecentLogs(limit: number = 100, level?: LogLevel): LogEntry[] {
    if (level) {
      return this.buffer.filter((l) => l.level === level).slice(0, limit);
    }
    return this.buffer.slice(0, limit);
  }

  public clearLogs() {
    this.buffer = [];
  }
}

export const logger = new LoggerService();
