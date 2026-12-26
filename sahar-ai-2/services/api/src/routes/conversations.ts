import { Router } from 'express';
import { z } from 'zod';
import { validateRequest } from '../middleware/validate.js';
import type { IConversationRepository } from '../services/conversations/conversationService.js';
import { buildStructuredSummary } from '../services/context/contextManager.js';

const uuidParamSchema = z.object({ id: z.string().uuid() });
const msgParamSchema = z.object({ id: z.string().uuid(), messageId: z.string().uuid() });
const folderParamSchema = z.object({ folderId: z.string().uuid() });

const createFolderSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().max(24).nullable().optional(),
});

const createConversationSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  folderId: z.string().uuid().nullable().optional(),
  activeProvider: z.string().max(64).nullable().optional(),
  activeModel: z.string().max(160).nullable().optional(),
});

const updateConversationSchema = z.object({
  title: z.string().min(1).max(160).optional(),
  folderId: z.string().uuid().nullable().optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  activeProvider: z.string().max(64).nullable().optional(),
  activeModel: z.string().max(160).nullable().optional(),
});

const listQuerySchema = z.object({
  search: z.string().max(160).optional(),
  folderId: z.string().uuid().optional(),
  includeArchived: z.enum(['true', 'false']).optional(),
  includeDeleted: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

const appendMessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string().min(1).max(32_000),
  parentMessageId: z.string().uuid().nullable().optional(),
  providerUsed: z.string().max(64).nullable().optional(),
  modelUsed: z.string().max(160).nullable().optional(),
});

const editMessageSchema = z.object({
  content: z.string().min(1).max(32_000),
});

const branchSchema = z.object({
  sourceMessageId: z.string().uuid(),
  label: z.string().min(1).max(80).optional(),
});

const exportQuerySchema = z.object({
  format: z.enum(['json', 'markdown']).default('json'),
});

export function createConversationsRouter(deps: {
  conversationRepo: IConversationRepository;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
}) {
  const router = Router();
  router.use(deps.requireAuth);

  // Folders
  router.get('/folders', async (req, res, next) => {
    try {
      const folders = await deps.conversationRepo.listFolders(req.authUser!.id);
      res.json({ folders });
    } catch (err) {
      next(err);
    }
  });

  router.post('/folders', validateRequest({ body: createFolderSchema }), async (req, res, next) => {
    try {
      const folder = await deps.conversationRepo.createFolder(
        req.authUser!.id,
        req.body.name,
        req.body.color ?? null
      );
      res.status(201).json({ folder });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/folders/:folderId',
    validateRequest({ params: folderParamSchema }),
    async (req, res, next) => {
      try {
        await deps.conversationRepo.deleteFolder(req.authUser!.id, req.params.folderId!);
        res.json({ deleted: true });
      } catch (err) {
        next(err);
      }
    }
  );

  // Conversations CRUD + search
  router.get('/', validateRequest({ query: listQuerySchema }), async (req, res, next) => {
    try {
      const rows = await deps.conversationRepo.listConversations(req.authUser!.id, {
        search: req.query.search ? String(req.query.search) : undefined,
        folderId: req.query.folderId ? String(req.query.folderId) : undefined,
        includeArchived: req.query.includeArchived === 'true',
        includeDeleted: req.query.includeDeleted === 'true',
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({ conversations: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateRequest({ body: createConversationSchema }), async (req, res, next) => {
    try {
      const conversation = await deps.conversationRepo.createConversation(req.authUser!.id, req.body);
      res.status(201).json({ conversation });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', validateRequest({ params: uuidParamSchema }), async (req, res, next) => {
    try {
      const conversation = await deps.conversationRepo.getConversation(req.authUser!.id, req.params.id!);
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    validateRequest({ params: uuidParamSchema, body: updateConversationSchema }),
    async (req, res, next) => {
      try {
        const conversation = await deps.conversationRepo.updateConversation(
          req.authUser!.id,
          req.params.id!,
          req.body
        );
        res.json({ conversation });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete('/:id', validateRequest({ params: uuidParamSchema }), async (req, res, next) => {
    try {
      const conversation = await deps.conversationRepo.softDeleteConversation(
        req.authUser!.id,
        req.params.id!
      );
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/restore', validateRequest({ params: uuidParamSchema }), async (req, res, next) => {
    try {
      const conversation = await deps.conversationRepo.restoreConversation(
        req.authUser!.id,
        req.params.id!
      );
      res.json({ conversation });
    } catch (err) {
      next(err);
    }
  });

  // Export
  router.get(
    '/:id/export',
    validateRequest({ params: uuidParamSchema, query: exportQuerySchema }),
    async (req, res, next) => {
      try {
        const format = (req.query.format === 'markdown' ? 'markdown' : 'json') as 'json' | 'markdown';
        const exported = await deps.conversationRepo.exportConversation(
          req.authUser!.id,
          req.params.id!,
          format
        );
        res.setHeader('Content-Type', exported.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
        res.send(exported.content);
      } catch (err) {
        next(err);
      }
    }
  );

  // Branch from an earlier message (non-destructive transaction)
  router.post(
    '/:id/branch',
    validateRequest({ params: uuidParamSchema, body: branchSchema }),
    async (req, res, next) => {
      try {
        const branched = await deps.conversationRepo.branchConversation(
          req.authUser!.id,
          req.params.id!,
          req.body.sourceMessageId,
          req.body.label
        );
        res.status(201).json(branched);
      } catch (err) {
        next(err);
      }
    }
  );

  // Smart summary refresh (non-destructive; never overwrites original messages)
  router.post('/:id/summarize', validateRequest({ params: uuidParamSchema }), async (req, res, next) => {
    try {
      const msgs = await deps.conversationRepo.getMessages(req.authUser!.id, req.params.id!, false);
      const summary = buildStructuredSummary(msgs);
      const conversation = await deps.conversationRepo.updateSummary(
        req.authUser!.id,
        req.params.id!,
        summary
      );
      res.json({ conversation, summary: conversation.summary });
    } catch (err) {
      next(err);
    }
  });

  // Messages & Version history
  router.get('/:id/messages', validateRequest({ params: uuidParamSchema }), async (req, res, next) => {
    try {
      const includeAll = req.query.includeVersions === 'true';
      const rows = await deps.conversationRepo.getMessages(req.authUser!.id, req.params.id!, includeAll);
      res.json({ messages: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/:id/messages',
    validateRequest({ params: uuidParamSchema, body: appendMessageSchema }),
    async (req, res, next) => {
      try {
        const message = await deps.conversationRepo.appendMessage(req.authUser!.id, {
          conversationId: req.params.id!,
          ...req.body,
        });
        res.status(201).json({ message });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/messages/:messageId',
    validateRequest({ params: msgParamSchema, body: editMessageSchema }),
    async (req, res, next) => {
      try {
        const message = await deps.conversationRepo.editMessage(
          req.authUser!.id,
          req.params.id!,
          req.params.messageId!,
          req.body.content
        );
        res.json({ message });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/messages/:messageId/versions',
    validateRequest({ params: msgParamSchema }),
    async (req, res, next) => {
      try {
        const versions = await deps.conversationRepo.getMessageVersions(
          req.authUser!.id,
          req.params.id!,
          req.params.messageId!
        );
        res.json({ versions });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
