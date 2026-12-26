import { Router } from 'express';
import { z } from 'zod';
import { MEMORY_CATEGORIES } from '@sahar-ai/contracts';
import { validateRequest } from '../middleware/validate.js';
import {
  type IMemoryRepository,
  validateMemoryCandidate,
} from '../services/memory/memoryService.js';

const categoryEnum = z.enum([
  'user_preferences',
  'communication_preferences',
  'long_term_goals',
  'projects',
  'business_context',
  'important_decisions',
  'approved_personal_context',
  'recurring_workflows',
]);

const retentionEnum = z.enum(['indefinite', 'days_30', 'days_90', 'days_365', 'session_only']);

const uuidParamSchema = z.object({ id: z.string().uuid() });

const createMemorySchema = z.object({
  content: z.string().min(1).max(4000),
  category: categoryEnum,
  sourceType: z.enum(['user_explicit', 'extracted_candidate', 'imported', 'admin_note']).optional(),
  sourceConversationId: z.string().uuid().nullable().optional(),
  sourceMessageId: z.string().uuid().nullable().optional(),
  confidence: z.number().min(0).max(1).optional(),
  importance: z.number().min(0).max(1).optional(),
  visibility: z.enum(['private', 'workspace_shared']).optional(),
  retentionPolicy: retentionEnum.optional(),
});

const updateMemorySchema = z.object({
  content: z.string().min(1).max(4000).optional(),
  category: categoryEnum.optional(),
  confidence: z.number().min(0).max(1).optional(),
  importance: z.number().min(0).max(1).optional(),
  visibility: z.enum(['private', 'workspace_shared']).optional(),
  retentionPolicy: retentionEnum.optional(),
});

const updateSettingsSchema = z.object({
  memoryEnabled: z.boolean().optional(),
  enabledCategories: z.array(categoryEnum).max(MEMORY_CATEGORIES.length).optional(),
  defaultRetentionPolicy: retentionEnum.optional(),
});

const retrieveSchema = z.object({
  query: z.string().min(1).max(1000),
  limit: z.number().int().min(1).max(20).default(6),
});

const validateSchema = z.object({
  content: z.string().min(1).max(4000),
});

export function createMemoriesRouter(deps: {
  memoryRepo: IMemoryRepository;
  requireAuth: ReturnType<typeof import('../middleware/auth.js').createAuthMiddleware>['requireAuth'];
}) {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/settings', async (req, res, next) => {
    try {
      const settings = await deps.memoryRepo.getSettings(req.authUser!.id);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.put('/settings', validateRequest({ body: updateSettingsSchema }), async (req, res, next) => {
    try {
      const settings = await deps.memoryRepo.updateSettings(req.authUser!.id, req.body);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.post('/validate-candidate', validateRequest({ body: validateSchema }), (req, res) => {
    res.json(validateMemoryCandidate(req.body.content));
  });

  router.post('/retrieve', validateRequest({ body: retrieveSchema }), async (req, res, next) => {
    try {
      const results = await deps.memoryRepo.searchHybrid(
        req.authUser!.id,
        req.body.query,
        req.body.limit
      );
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const cat = req.query.category ? categoryEnum.safeParse(req.query.category) : null;
      const memories = await deps.memoryRepo.listMemories(req.authUser!.id, {
        category: cat?.success ? cat.data : undefined,
        search: req.query.search ? String(req.query.search).slice(0, 160) : undefined,
      });
      res.json({ memories });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', validateRequest({ body: createMemorySchema }), async (req, res, next) => {
    try {
      const memory = await deps.memoryRepo.createMemory(req.authUser!.id, req.body);
      res.status(201).json({ memory });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    validateRequest({ params: uuidParamSchema, body: updateMemorySchema }),
    async (req, res, next) => {
      try {
        const memory = await deps.memoryRepo.updateMemory(
          req.authUser!.id,
          req.params.id!,
          req.body
        );
        res.json({ memory });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete('/:id', validateRequest({ params: uuidParamSchema }), async (req, res, next) => {
    try {
      await deps.memoryRepo.deleteMemory(req.authUser!.id, req.params.id!);
      res.json({ deleted: true, embeddingInvalidated: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
