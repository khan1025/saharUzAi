import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull, isNotNull, lte, or, sql } from 'drizzle-orm';
import type {
  ConversationDto,
  ConversationFolderDto,
  ConversationSummaryDto,
  MessageDto,
  MessageRole,
  MessageStatus,
} from '@sahar-ai/contracts';
import type { DatabaseManager } from '../../db/index.js';
import { conversationFolders, conversations, messages } from '../../db/schema.js';
import { ForbiddenError, NotFoundError, ServiceUnavailableError } from '../../lib/errors.js';

function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function extractTextFromBlocks(blocks: unknown): string {
  if (!Array.isArray(blocks)) return '';
  return blocks
    .map((b) => {
      if (typeof b === 'string') return b;
      if (b && typeof b === 'object' && typeof (b as Record<string, unknown>).text === 'string') {
        return String((b as Record<string, unknown>).text);
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

function toBlocks(text: string) {
  return [{ type: 'text', text }];
}

function mapFolder(row: typeof conversationFolders.$inferSelect): ConversationFolderDto {
  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    color: row.color ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapConversation(row: typeof conversations.$inferSelect, messageCount?: number): ConversationDto {
  return {
    id: row.id,
    ownerId: row.ownerId,
    folderId: row.folderId ?? null,
    title: row.title,
    activeProvider: row.activeProvider ?? null,
    activeModel: row.activeModel ?? null,
    isPinned: row.isPinned,
    isArchived: row.isArchived,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    parentConversationId: row.parentConversationId ?? null,
    branchSourceMessageId: row.branchSourceMessageId ?? null,
    branchLabel: row.branchLabel ?? null,
    summary: {
      shortTermSummary: row.summaryShort ?? null,
      longTermSummary: row.summaryLong ?? null,
      importantDecisions: Array.isArray(row.summaryDecisions)
        ? row.summaryDecisions.map(String)
        : [],
      unresolvedQuestions: Array.isArray(row.summaryUnresolved)
        ? row.summaryUnresolved.map(String)
        : [],
      currentTaskState: row.summaryTaskState ?? null,
      updatedAt: row.summaryUpdatedAt ? row.summaryUpdatedAt.toISOString() : null,
    },
    ...(messageCount !== undefined ? { messageCount } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapMessage(row: typeof messages.$inferSelect): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    rootMessageId: row.rootMessageId ?? row.id,
    parentMessageId: row.parentMessageId ?? null,
    sequenceNo: row.sequenceNo,
    version: row.version,
    isActiveVersion: row.isActiveVersion,
    role: row.role as MessageRole,
    content: extractTextFromBlocks(row.contentBlocks),
    status: row.status as MessageStatus,
    errorCode: row.errorCode ?? null,
    providerUsed: row.providerUsed ?? null,
    modelUsed: row.modelUsed ?? null,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    latencyMs: row.latencyMs ?? null,
    editedAt: row.editedAt ? row.editedAt.toISOString() : null,
    metadata:
      row.metadata && typeof row.metadata === 'object'
        ? (row.metadata as Record<string, unknown>)
        : {},
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ListConversationsOptions {
  search?: string;
  folderId?: string | null;
  includeArchived?: boolean;
  includeDeleted?: boolean;
  limit?: number;
}

export interface CreateMessageInput {
  conversationId: string;
  role: MessageRole;
  content: string;
  parentMessageId?: string | null;
  status?: MessageStatus;
  errorCode?: string | null;
  providerUsed?: string | null;
  modelUsed?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs?: number | null;
  metadata?: Record<string, unknown>;
}

/**
 * Interface for persistent conversation storage.
 * Production implementation strictly requires PostgreSQL — zero silent ephemeral fallback.
 */
export interface IConversationRepository {
  listFolders(ownerId: string): Promise<ConversationFolderDto[]>;
  createFolder(ownerId: string, name: string, color?: string | null): Promise<ConversationFolderDto>;
  deleteFolder(ownerId: string, folderId: string): Promise<void>;

  createConversation(
    ownerId: string,
    input: { title?: string; folderId?: string | null; activeProvider?: string | null; activeModel?: string | null }
  ): Promise<ConversationDto>;
  listConversations(ownerId: string, options?: ListConversationsOptions): Promise<ConversationDto[]>;
  getConversation(ownerId: string, conversationId: string, allowDeleted?: boolean): Promise<ConversationDto>;
  updateConversation(
    ownerId: string,
    conversationId: string,
    patch: {
      title?: string;
      folderId?: string | null;
      isPinned?: boolean;
      isArchived?: boolean;
      activeProvider?: string | null;
      activeModel?: string | null;
    }
  ): Promise<ConversationDto>;
  softDeleteConversation(ownerId: string, conversationId: string): Promise<ConversationDto>;
  restoreConversation(ownerId: string, conversationId: string): Promise<ConversationDto>;
  hardDeleteConversation(ownerId: string, conversationId: string): Promise<void>;
  updateSummary(
    ownerId: string,
    conversationId: string,
    summary: Omit<ConversationSummaryDto, 'updatedAt'>
  ): Promise<ConversationDto>;

  getMessages(ownerId: string, conversationId: string, includeInactiveVersions?: boolean): Promise<MessageDto[]>;
  appendMessage(ownerId: string, input: CreateMessageInput): Promise<MessageDto>;
  editMessage(ownerId: string, conversationId: string, messageId: string, newContent: string): Promise<MessageDto>;
  getMessageVersions(ownerId: string, conversationId: string, messageId: string): Promise<MessageDto[]>;
  updateMessageStatus(
    ownerId: string,
    conversationId: string,
    messageId: string,
    patch: {
      content?: string;
      status: MessageStatus;
      errorCode?: string | null;
      providerUsed?: string | null;
      modelUsed?: string | null;
      inputTokens?: number;
      outputTokens?: number;
      latencyMs?: number | null;
    }
  ): Promise<MessageDto>;
  branchConversation(
    ownerId: string,
    sourceConversationId: string,
    sourceMessageId: string,
    label?: string
  ): Promise<{ conversation: ConversationDto; copiedMessageCount: number }>;
  exportConversation(
    ownerId: string,
    conversationId: string,
    format: 'json' | 'markdown'
  ): Promise<{ filename: string; contentType: string; content: string }>;
}

/**
 * Production PostgreSQL + Drizzle implementation.
 * Throws ServiceUnavailableError (HTTP 503) whenever PostgreSQL is unavailable.
 */
export class PostgresConversationRepository implements IConversationRepository {
  private readonly dbManager: DatabaseManager;
  private readonly onDeleteConversationAttachments?: (
    ownerId: string,
    conversationId: string
  ) => Promise<void>;

  constructor(
    dbManager: DatabaseManager,
    options?: {
      onDeleteConversationAttachments?: (ownerId: string, conversationId: string) => Promise<void>;
    }
  ) {
    this.dbManager = dbManager;
    this.onDeleteConversationAttachments = options?.onDeleteConversationAttachments;
  }

  private assertDb() {
    if (!this.dbManager.isConfigured()) {
      throw new ServiceUnavailableError(
        'PostgreSQL is not configured. Persistent conversation operations require PostgreSQL.'
      );
    }
  }

  private wrapDbError(err: unknown): never {
    if (err instanceof NotFoundError || err instanceof ForbiddenError || err instanceof ServiceUnavailableError) {
      throw err;
    }
    throw new ServiceUnavailableError(
      'PostgreSQL is currently unavailable. Persistent conversation data was NOT silently discarded.'
    );
  }

  private assertOwnedUserId(ownerId: string): void {
    if (!isUuid(ownerId)) {
      throw new ServiceUnavailableError('Authenticated user is not persisted in PostgreSQL yet.');
    }
  }

  public async listFolders(ownerId: string): Promise<ConversationFolderDto[]> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(conversationFolders)
        .where(eq(conversationFolders.ownerId, ownerId))
        .orderBy(asc(conversationFolders.name));
      return rows.map(mapFolder);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async createFolder(
    ownerId: string,
    name: string,
    color?: string | null
  ): Promise<ConversationFolderDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      const [row] = await this.dbManager
        .getDb()
        .insert(conversationFolders)
        .values({ ownerId, name: name.trim(), color: color ?? null })
        .returning();
      return mapFolder(row!);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async deleteFolder(ownerId: string, folderId: string): Promise<void> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      const deleted = await this.dbManager
        .getDb()
        .delete(conversationFolders)
        .where(and(eq(conversationFolders.id, folderId), eq(conversationFolders.ownerId, ownerId)))
        .returning({ id: conversationFolders.id });
      if (deleted.length === 0) throw new NotFoundError('Folder not found');
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async createConversation(
    ownerId: string,
    input: { title?: string; folderId?: string | null; activeProvider?: string | null; activeModel?: string | null }
  ): Promise<ConversationDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      const db = this.dbManager.getDb();
      if (input.folderId) {
        const [folder] = await db
          .select({ id: conversationFolders.id })
          .from(conversationFolders)
          .where(and(eq(conversationFolders.id, input.folderId), eq(conversationFolders.ownerId, ownerId)))
          .limit(1);
        if (!folder) throw new ForbiddenError('Folder not found or not owned by user');
      }

      const [row] = await db
        .insert(conversations)
        .values({
          ownerId,
          folderId: input.folderId ?? null,
          title: input.title?.trim() || 'Yangi suhbat',
          activeProvider: input.activeProvider ?? null,
          activeModel: input.activeModel ?? null,
        })
        .returning();
      return mapConversation(row!, 0);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async listConversations(
    ownerId: string,
    options: ListConversationsOptions = {}
  ): Promise<ConversationDto[]> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      const conditions = [eq(conversations.ownerId, ownerId)];
      if (!options.includeDeleted) {
        conditions.push(isNull(conversations.deletedAt));
      }
      if (!options.includeArchived) {
        conditions.push(eq(conversations.isArchived, false));
      }
      if (options.folderId) {
        conditions.push(eq(conversations.folderId, options.folderId));
      }
      if (options.search && options.search.trim().length > 0) {
        const pattern = `%${escapeIlikePattern(options.search.trim())}%`;
        conditions.push(
          or(
            sql`${conversations.title} ILIKE ${pattern} ESCAPE '\\'`,
            sql`${conversations.summaryShort} ILIKE ${pattern} ESCAPE '\\'`
          )!
        );
      }

      const rows = await this.dbManager
        .getDb()
        .select()
        .from(conversations)
        .where(and(...conditions))
        .orderBy(desc(conversations.isPinned), desc(conversations.updatedAt))
        .limit(Math.min(options.limit ?? 100, 200));

      return rows.map((r) => mapConversation(r));
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async getConversation(
    ownerId: string,
    conversationId: string,
    allowDeleted = false
  ): Promise<ConversationDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      const [row] = await this.dbManager
        .getDb()
        .select()
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .limit(1);
      if (!row) throw new NotFoundError('Conversation not found');
      if (row.ownerId !== ownerId) throw new ForbiddenError('Access denied to this conversation');
      if (!allowDeleted && row.deletedAt) throw new NotFoundError('Conversation has been deleted');
      return mapConversation(row);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async updateConversation(
    ownerId: string,
    conversationId: string,
    patch: {
      title?: string;
      folderId?: string | null;
      isPinned?: boolean;
      isArchived?: boolean;
      activeProvider?: string | null;
      activeModel?: string | null;
    }
  ): Promise<ConversationDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId);
      const db = this.dbManager.getDb();

      if (patch.folderId) {
        const [folder] = await db
          .select({ id: conversationFolders.id })
          .from(conversationFolders)
          .where(and(eq(conversationFolders.id, patch.folderId), eq(conversationFolders.ownerId, ownerId)))
          .limit(1);
        if (!folder) throw new ForbiddenError('Folder not found or not owned by user');
      }

      const [updated] = await db
        .update(conversations)
        .set({
          ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
          ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
          ...(patch.isPinned !== undefined ? { isPinned: patch.isPinned } : {}),
          ...(patch.isArchived !== undefined ? { isArchived: patch.isArchived } : {}),
          ...(patch.activeProvider !== undefined ? { activeProvider: patch.activeProvider } : {}),
          ...(patch.activeModel !== undefined ? { activeModel: patch.activeModel } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)))
        .returning();
      return mapConversation(updated!);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async softDeleteConversation(ownerId: string, conversationId: string): Promise<ConversationDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId, false);
      const [updated] = await this.dbManager
        .getDb()
        .update(conversations)
        .set({ deletedAt: new Date(), isPinned: false, updatedAt: new Date() })
        .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)))
        .returning();
      return mapConversation(updated!);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async restoreConversation(ownerId: string, conversationId: string): Promise<ConversationDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId, true);
      const [updated] = await this.dbManager
        .getDb()
        .update(conversations)
        .set({ deletedAt: null, updatedAt: new Date() })
        .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId), isNotNull(conversations.deletedAt)))
        .returning();
      if (!updated) throw new NotFoundError('Conversation is not in deleted state');
      return mapConversation(updated);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async hardDeleteConversation(ownerId: string, conversationId: string): Promise<void> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId, true);
      if (this.onDeleteConversationAttachments) {
        await this.onDeleteConversationAttachments(ownerId, conversationId);
      }
      await this.dbManager
        .getDb()
        .delete(conversations)
        .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)));
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async updateSummary(
    ownerId: string,
    conversationId: string,
    summary: Omit<ConversationSummaryDto, 'updatedAt'>
  ): Promise<ConversationDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId);
      const [updated] = await this.dbManager
        .getDb()
        .update(conversations)
        .set({
          summaryShort: summary.shortTermSummary,
          summaryLong: summary.longTermSummary,
          summaryDecisions: summary.importantDecisions,
          summaryUnresolved: summary.unresolvedQuestions,
          summaryTaskState: summary.currentTaskState,
          summaryUpdatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(conversations.id, conversationId), eq(conversations.ownerId, ownerId)))
        .returning();
      return mapConversation(updated!);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async getMessages(
    ownerId: string,
    conversationId: string,
    includeInactiveVersions = false
  ): Promise<MessageDto[]> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId);
      const conds = [eq(messages.conversationId, conversationId)];
      if (!includeInactiveVersions) {
        conds.push(eq(messages.isActiveVersion, true));
      }
      const rows = await this.dbManager
        .getDb()
        .select()
        .from(messages)
        .where(and(...conds))
        .orderBy(asc(messages.sequenceNo), asc(messages.version), asc(messages.createdAt));
      return rows.map(mapMessage);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async appendMessage(ownerId: string, input: CreateMessageInput): Promise<MessageDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      return await this.dbManager.withTransaction(async (tx) => {
        const [conv] = await tx
          .select()
          .from(conversations)
          .where(eq(conversations.id, input.conversationId))
          .for('update')
          .limit(1);
        if (!conv || conv.deletedAt) throw new NotFoundError('Conversation not found');
        if (conv.ownerId !== ownerId) throw new ForbiddenError('Access denied to this conversation');

        const seqRes = await tx
          .select({ maxSeq: sql<number>`coalesce(max(${messages.sequenceNo}), 0)::int` })
          .from(messages)
          .where(eq(messages.conversationId, input.conversationId));
        const nextSeq = (seqRes[0]?.maxSeq ?? 0) + 1;
        const msgId = crypto.randomUUID();

        const [saved] = await tx
          .insert(messages)
          .values({
            id: msgId,
            conversationId: input.conversationId,
            rootMessageId: msgId,
            parentMessageId: input.parentMessageId ?? null,
            sequenceNo: nextSeq,
            version: 1,
            isActiveVersion: true,
            role: input.role,
            contentBlocks: toBlocks(input.content),
            status: input.status ?? 'complete',
            errorCode: input.errorCode ?? null,
            providerUsed: input.providerUsed ?? null,
            modelUsed: input.modelUsed ?? null,
            inputTokens: input.inputTokens ?? 0,
            outputTokens: input.outputTokens ?? 0,
            latencyMs: input.latencyMs ?? null,
            metadata: input.metadata ?? {},
          })
          .returning();

        await tx
          .update(conversations)
          .set({ updatedAt: new Date() })
          .where(eq(conversations.id, input.conversationId));

        return mapMessage(saved!);
      });
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async editMessage(
    ownerId: string,
    conversationId: string,
    messageId: string,
    newContent: string
  ): Promise<MessageDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      return await this.dbManager.withTransaction(async (tx) => {
        const [conv] = await tx
          .select()
          .from(conversations)
          .where(eq(conversations.id, conversationId))
          .for('update')
          .limit(1);
        if (!conv || conv.deletedAt) throw new NotFoundError('Conversation not found');
        if (conv.ownerId !== ownerId) throw new ForbiddenError('Access denied');

        const [target] = await tx
          .select()
          .from(messages)
          .where(and(eq(messages.id, messageId), eq(messages.conversationId, conversationId)))
          .limit(1);
        if (!target) throw new NotFoundError('Message not found');

        const rootId = target.rootMessageId ?? target.id;
        const maxVerRes = await tx
          .select({ maxVer: sql<number>`coalesce(max(${messages.version}), 1)::int` })
          .from(messages)
          .where(eq(messages.rootMessageId, rootId));
        const nextVersion = (maxVerRes[0]?.maxVer ?? 1) + 1;

        await tx
          .update(messages)
          .set({ isActiveVersion: false })
          .where(eq(messages.rootMessageId, rootId));

        const [created] = await tx
          .insert(messages)
          .values({
            id: crypto.randomUUID(),
            conversationId,
            rootMessageId: rootId,
            parentMessageId: target.parentMessageId,
            sequenceNo: target.sequenceNo,
            version: nextVersion,
            isActiveVersion: true,
            role: target.role,
            contentBlocks: toBlocks(newContent),
            status: 'complete',
            providerUsed: target.providerUsed,
            modelUsed: target.modelUsed,
            editedAt: new Date(),
            metadata: target.metadata,
          })
          .returning();

        return mapMessage(created!);
      });
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async getMessageVersions(
    ownerId: string,
    conversationId: string,
    messageId: string
  ): Promise<MessageDto[]> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId);
      const db = this.dbManager.getDb();
      const [target] = await db
        .select()
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.conversationId, conversationId)))
        .limit(1);
      if (!target) throw new NotFoundError('Message not found');
      const rootId = target.rootMessageId ?? target.id;

      const versions = await db
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.rootMessageId, rootId)))
        .orderBy(asc(messages.version));
      return versions.map(mapMessage);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async updateMessageStatus(
    ownerId: string,
    conversationId: string,
    messageId: string,
    patch: {
      content?: string;
      status: MessageStatus;
      errorCode?: string | null;
      providerUsed?: string | null;
      modelUsed?: string | null;
      inputTokens?: number;
      outputTokens?: number;
      latencyMs?: number | null;
    }
  ): Promise<MessageDto> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      await this.getConversation(ownerId, conversationId);
      const [updated] = await this.dbManager
        .getDb()
        .update(messages)
        .set({
          ...(patch.content !== undefined ? { contentBlocks: toBlocks(patch.content) } : {}),
          status: patch.status,
          errorCode: patch.errorCode ?? null,
          ...(patch.providerUsed !== undefined ? { providerUsed: patch.providerUsed } : {}),
          ...(patch.modelUsed !== undefined ? { modelUsed: patch.modelUsed } : {}),
          ...(patch.inputTokens !== undefined ? { inputTokens: patch.inputTokens } : {}),
          ...(patch.outputTokens !== undefined ? { outputTokens: patch.outputTokens } : {}),
          ...(patch.latencyMs !== undefined ? { latencyMs: patch.latencyMs } : {}),
        })
        .where(and(eq(messages.id, messageId), eq(messages.conversationId, conversationId)))
        .returning();
      if (!updated) throw new NotFoundError('Message not found');
      return mapMessage(updated);
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async branchConversation(
    ownerId: string,
    sourceConversationId: string,
    sourceMessageId: string,
    label?: string
  ): Promise<{ conversation: ConversationDto; copiedMessageCount: number }> {
    this.assertDb();
    this.assertOwnedUserId(ownerId);
    try {
      return await this.dbManager.withTransaction(async (tx) => {
        const [sourceConv] = await tx
          .select()
          .from(conversations)
          .where(eq(conversations.id, sourceConversationId))
          .limit(1);
        if (!sourceConv || sourceConv.deletedAt) throw new NotFoundError('Source conversation not found');
        if (sourceConv.ownerId !== ownerId) throw new ForbiddenError('Access denied to source conversation');

        const [pivot] = await tx
          .select()
          .from(messages)
          .where(and(eq(messages.id, sourceMessageId), eq(messages.conversationId, sourceConversationId)))
          .limit(1);
        if (!pivot) throw new NotFoundError('Branch source message not found');

        const historyRows = await tx
          .select()
          .from(messages)
          .where(
            and(
              eq(messages.conversationId, sourceConversationId),
              eq(messages.isActiveVersion, true),
              lte(messages.sequenceNo, pivot.sequenceNo)
            )
          )
          .orderBy(asc(messages.sequenceNo));

        const [newConv] = await tx
          .insert(conversations)
          .values({
            ownerId,
            folderId: sourceConv.folderId,
            title: `${sourceConv.title} (${label?.trim() || 'Branch'})`,
            activeProvider: sourceConv.activeProvider,
            activeModel: sourceConv.activeModel,
            parentConversationId: sourceConv.id,
            branchSourceMessageId: pivot.id,
            branchLabel: label?.trim() || 'Branch',
            summaryShort: sourceConv.summaryShort,
            summaryDecisions: sourceConv.summaryDecisions,
          })
          .returning();

        for (const row of historyRows) {
          const newId = crypto.randomUUID();
          await tx.insert(messages).values({
            id: newId,
            conversationId: newConv!.id,
            rootMessageId: newId,
            sequenceNo: row.sequenceNo,
            version: 1,
            isActiveVersion: true,
            role: row.role,
            contentBlocks: row.contentBlocks,
            status: row.status,
            providerUsed: row.providerUsed,
            modelUsed: row.modelUsed,
            inputTokens: row.inputTokens,
            outputTokens: row.outputTokens,
            latencyMs: row.latencyMs,
            metadata: { ...((row.metadata as Record<string, unknown>) ?? {}), branchedFromMessageId: row.id },
          });
        }

        return {
          conversation: mapConversation(newConv!, historyRows.length),
          copiedMessageCount: historyRows.length,
        };
      });
    } catch (err) {
      this.wrapDbError(err);
    }
  }

  public async exportConversation(
    ownerId: string,
    conversationId: string,
    format: 'json' | 'markdown'
  ): Promise<{ filename: string; contentType: string; content: string }> {
    const conversation = await this.getConversation(ownerId, conversationId);
    const msgs = await this.getMessages(ownerId, conversationId, false);
    const safeSlug = conversation.title.toLowerCase().replace(/[^a-z0-9_-]+/gi, '-').slice(0, 48) || 'conversation';

    if (format === 'markdown') {
      const lines = [
        `# ${conversation.title}`,
        `- Conversation ID: ${conversation.id}`,
        `- Created: ${conversation.createdAt}`,
        conversation.parentConversationId ? `- Branched From: ${conversation.parentConversationId}` : '',
        conversation.summary.shortTermSummary ? `\n## Summary\n${conversation.summary.shortTermSummary}` : '',
        '\n## Messages\n',
        ...msgs.map(
          (m) => `### ${m.role.toUpperCase()} (${m.createdAt}${m.modelUsed ? ` · ${m.modelUsed}` : ''})\n\n${m.content}\n`
        ),
      ].filter(Boolean);
      return {
        filename: `${safeSlug}.md`,
        contentType: 'text/markdown; charset=utf-8',
        content: lines.join('\n'),
      };
    }

    return {
      filename: `${safeSlug}.json`,
      contentType: 'application/json; charset=utf-8',
      content: JSON.stringify({ conversation, messages: msgs }, null, 2),
    };
  }
}
