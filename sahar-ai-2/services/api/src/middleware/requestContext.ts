import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { logger } from '../lib/logger.js';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incomingId = req.headers['x-request-id'];
  const trimmed = typeof incomingId === 'string' ? incomingId.trim() : '';
  const requestId = SAFE_REQUEST_ID_RE.test(trimmed) ? trimmed : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    logger.info('http_request', {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
      actorRole: req.authUser?.role ?? null,
    });
  });

  next();
}
