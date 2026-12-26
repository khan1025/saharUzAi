import { Router } from 'express';
import { z } from 'zod';
import { ValidationError } from '../lib/errors.js';
import { validateRequest } from '../middleware/validate.js';
import {
  sanitizeFilename,
  type AttachmentSecurityService,
} from '../services/storage/objectStorage.js';

const STRICT_BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function decodeStrictBase64(raw: string): Buffer {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned || !STRICT_BASE64_RE.test(cleaned)) {
    throw new ValidationError('contentBase64 must be valid base64-encoded data');
  }
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0) {
    throw new ValidationError('contentBase64 decoded to empty content');
  }
  return buf;
}

const uploadSchema = z.object({
  filename: z.string().min(1).max(200),
  mimeType: z.string().min(3).max(120),
  contentBase64: z.string().min(1).max(14_000_000),
  conversationId: z.string().uuid().nullable().optional(),
  messageId: z.string().uuid().nullable().optional(),
});

const listQuerySchema = z.object({
  conversationId: z.string().uuid().optional(),
});

const idParamSchema = z.object({ id: z.string().uuid() });

export function createAttachmentsRouter(deps: {
  attachmentService: AttachmentSecurityService;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
}) {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/', validateRequest({ query: listQuerySchema }), async (req, res, next) => {
    try {
      const convId = typeof req.query.conversationId === 'string' ? req.query.conversationId : undefined;
      const attachments = await deps.attachmentService.listForOwner(req.authUser!.id, convId);
      res.json({ attachments });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateRequest({ body: uploadSchema }), async (req, res, next) => {
    try {
      const buffer = decodeStrictBase64(req.body.contentBase64);
      const attachment = await deps.attachmentService.upload({
        ownerId: req.authUser!.id,
        filename: req.body.filename,
        mimeType: req.body.mimeType,
        data: buffer,
        conversationId: req.body.conversationId ?? null,
        messageId: req.body.messageId ?? null,
      });
      res.status(201).json({ attachment });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/download', validateRequest({ params: idParamSchema }), async (req, res, next) => {
    try {
      const { metadata, data } = await deps.attachmentService.getAuthorizedBlob(
        req.authUser!.id,
        req.params.id!
      );
      const safeDownloadName = sanitizeFilename(metadata.filename);
      res.setHeader('Content-Type', metadata.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
      res.send(data);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', validateRequest({ params: idParamSchema }), async (req, res, next) => {
    try {
      await deps.attachmentService.delete(req.authUser!.id, req.params.id!);
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
