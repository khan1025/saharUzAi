import type {
  PlatformRole,
  WorkflowDefinition,
  WorkflowDryRunResult,
  WorkflowRecord,
  WorkflowStatus,
  WorkflowTriggerConfig,
  WorkflowValidationResult,
  WorkflowVersionRecord,
} from '@sahar-ai/contracts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  ServiceUnavailableError,
  ValidationError,
} from '../../lib/errors.js';
import type { AgentAuditService } from '../agents/audit.js';
import { simulateWorkflowDryRun } from './dryRun.js';
import type { WorkflowStore } from './store.js';
import {
  validateWorkflowDefinition,
  validateWorkflowReferences,
  type WorkflowReferenceChecker,
} from './validator.js';

export interface WorkflowActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId?: string | null;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-_]{1,62}[a-z0-9]$/;

export class WorkflowRegistryService {
  private readonly store: WorkflowStore;
  private readonly auditService: AgentAuditService;
  private readonly triggersFlagEnabled: () => boolean;
  private readonly refChecker?: WorkflowReferenceChecker;

  constructor(deps: {
    store: WorkflowStore;
    auditService: AgentAuditService;
    triggersFlagEnabled: () => boolean;
    refChecker?: WorkflowReferenceChecker;
  }) {
    this.store = deps.store;
    this.auditService = deps.auditService;
    this.triggersFlagEnabled = deps.triggersFlagEnabled;
    this.refChecker = deps.refChecker;
  }

  private assertHumanMutator(actor: WorkflowActorContext): void {
    if (actor.isAgentActor) {
      throw new ForbiddenError(
        'Autonomous AI/agent actors may not create, modify, publish, enable, or archive workflows'
      );
    }
  }

  public async createWorkflow(
    actor: WorkflowActorContext,
    input: {
      slug: string;
      name: string;
      description?: string | null;
      definition: WorkflowDefinition;
      inputSchema?: Record<string, unknown> | null;
      triggerConfig?: WorkflowTriggerConfig;
      requiresApprovalForWrites?: boolean;
      sourceTemplateVersionId?: string | null;
    }
  ): Promise<{ workflow: WorkflowRecord; version: WorkflowVersionRecord }> {
    this.assertHumanMutator(actor);
    const slug = input.slug.trim().toLowerCase();
    if (!SLUG_RE.test(slug)) {
      throw new ValidationError(
        'Workflow slug must be 3-64 lowercase alphanumeric characters, hyphens, or underscores'
      );
    }
    const name = input.name.trim();
    if (name.length < 2 || name.length > 120) {
      throw new ValidationError('Workflow name must be between 2 and 120 characters');
    }

    const created = await this.store.createWorkflowWithDraft({
      tenantId: actor.tenantId,
      slug,
      name,
      description: input.description?.trim() || null,
      definition: input.definition,
      inputSchema: input.inputSchema ?? null,
      triggerConfig: input.triggerConfig ?? { type: 'manual' },
      requiresApprovalForWrites: input.requiresApprovalForWrites ?? true,
      sourceTemplateVersionId: input.sourceTemplateVersionId ?? null,
      createdByUserId: actor.userId,
    });

    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.created',
      resourceType: 'workflow',
      resourceId: created.workflow.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        slug,
        versionId: created.version.id,
        definitionSha256: created.version.definitionSha256,
        isEnabled: false,
        triggersEnabled: false,
      },
    });
    return created;
  }

  public async getWorkflowWithVersions(
    actor: WorkflowActorContext,
    workflowId: string
  ): Promise<{ workflow: WorkflowRecord; versions: WorkflowVersionRecord[] }> {
    const workflow = await this.store.getWorkflow(actor.tenantId, workflowId);
    const versions = await this.store.listVersions(actor.tenantId, workflowId);
    return { workflow, versions };
  }

  public async listWorkflows(
    actor: WorkflowActorContext,
    input: { status?: WorkflowStatus; includeArchived?: boolean; limit?: number; cursor?: string }
  ) {
    return this.store.listWorkflows({
      tenantId: actor.tenantId,
      ...input,
    });
  }

  public async updateWorkflow(
    actor: WorkflowActorContext,
    workflowId: string,
    patch: {
      name?: string;
      description?: string | null;
      isEnabled?: boolean;
      triggersEnabled?: boolean;
      requiresApprovalForWrites?: boolean;
    }
  ): Promise<WorkflowRecord> {
    this.assertHumanMutator(actor);
    const existing = await this.store.getWorkflow(actor.tenantId, workflowId);
    if (existing.archivedAt) {
      throw new ConflictError('Archived workflow cannot be modified');
    }

    if (patch.triggersEnabled === true && !this.triggersFlagEnabled()) {
      await this.auditService.recordMandatoryAudit({
        actorUserId: actor.userId,
        actorRole: actor.role,
        tenantId: actor.tenantId,
        eventType: 'workflow.triggers_enable_blocked',
        resourceType: 'workflow',
        resourceId: workflowId,
        outcome: 'denied',
        requestId: actor.requestId,
        details: { reason: 'WORKFLOW_TRIGGERS_ENABLED=false' },
      });
      throw new ServiceUnavailableError(
        'Automatic workflow triggers are disabled (WORKFLOW_TRIGGERS_ENABLED=false)'
      );
    }

    if (patch.isEnabled === true && !existing.activeVersionId) {
      throw new ConflictError('Cannot enable a workflow before publishing a valid version');
    }

    if (patch.requiresApprovalForWrites === false && actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenError('Only SUPER_ADMIN may change requiresApprovalForWrites policy');
    }

    let nextStatus = existing.status;
    if (patch.isEnabled === true) nextStatus = 'enabled';
    else if (patch.isEnabled === false && existing.activeVersionId) nextStatus = 'disabled';

    const updated = await this.store.updateWorkflow(actor.tenantId, workflowId, {
      name: patch.name?.trim(),
      description: patch.description !== undefined ? patch.description : existing.description,
      isEnabled: patch.isEnabled,
      triggersEnabled: patch.triggersEnabled,
      requiresApprovalForWrites: patch.requiresApprovalForWrites,
      status: nextStatus,
      updatedByUserId: actor.userId,
    });

    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.updated',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        isEnabled: updated.isEnabled,
        triggersEnabled: updated.triggersEnabled,
        status: updated.status,
      },
    });
    return updated;
  }

  public async createDraftVersion(
    actor: WorkflowActorContext,
    workflowId: string,
    input: {
      definition: WorkflowDefinition;
      inputSchema?: Record<string, unknown> | null;
      triggerConfig?: WorkflowTriggerConfig;
    }
  ): Promise<WorkflowVersionRecord> {
    this.assertHumanMutator(actor);
    const ver = await this.store.createDraftVersion({
      tenantId: actor.tenantId,
      workflowId,
      definition: input.definition,
      inputSchema: input.inputSchema ?? null,
      triggerConfig: input.triggerConfig,
      createdByUserId: actor.userId,
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.version_created',
      resourceType: 'workflow_version',
      resourceId: ver.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { workflowId, versionNumber: ver.versionNumber, definitionSha256: ver.definitionSha256 },
    });
    return ver;
  }

  public async updateDraftVersion(
    actor: WorkflowActorContext,
    versionId: string,
    patch: {
      definition?: WorkflowDefinition;
      inputSchema?: Record<string, unknown> | null;
      triggerConfig?: WorkflowTriggerConfig;
    }
  ): Promise<WorkflowVersionRecord> {
    this.assertHumanMutator(actor);
    const updated = await this.store.updateDraftVersion(actor.tenantId, versionId, {
      ...patch,
      status: 'draft',
      validationJson: null,
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.draft_updated',
      resourceType: 'workflow_version',
      resourceId: versionId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { workflowId: updated.workflowId, definitionSha256: updated.definitionSha256 },
    });
    return updated;
  }

  public async validateWorkflowVersion(
    actor: WorkflowActorContext,
    workflowId: string,
    input: { versionId?: string; definition?: WorkflowDefinition }
  ): Promise<WorkflowValidationResult> {
    const workflow = await this.store.getWorkflow(actor.tenantId, workflowId);
    let targetDef = input.definition;
    let targetVersion: WorkflowVersionRecord | null = null;
    if (!targetDef) {
      if (input.versionId) {
        targetVersion = await this.store.getVersion(actor.tenantId, input.versionId);
        if (targetVersion.workflowId !== workflowId) {
          throw new ValidationError('Version does not belong to specified workflow');
        }
      } else {
        const versions = await this.store.listVersions(actor.tenantId, workflowId);
        targetVersion = versions[0] ?? null;
      }
      if (!targetVersion) throw new ValidationError('No workflow version found to validate');
      targetDef = targetVersion.definitionJson;
    }

    const result = validateWorkflowDefinition(targetDef, {
      requiresApprovalForWrites: workflow.requiresApprovalForWrites,
    });
    const refIssues = await validateWorkflowReferences(actor.tenantId, targetDef, this.refChecker);
    const errors = [...result.errors, ...refIssues.filter((i) => i.severity === 'error')];
    const warnings = [...result.warnings, ...refIssues.filter((i) => i.severity === 'warning')];
    const combined: WorkflowValidationResult = {
      ...result,
      valid: errors.length === 0,
      errors,
      warnings,
    };

    if (targetVersion && targetVersion.status === 'draft') {
      await this.store.updateDraftVersion(actor.tenantId, targetVersion.id, {
        validationJson: combined,
        status: combined.valid ? 'validated' : 'draft',
      });
    }
    return combined;
  }

  public async publishWorkflowVersion(
    actor: WorkflowActorContext,
    workflowId: string,
    versionId: string
  ): Promise<{ workflow: WorkflowRecord; version: WorkflowVersionRecord }> {
    this.assertHumanMutator(actor);
    const workflow = await this.store.getWorkflow(actor.tenantId, workflowId);
    if (workflow.archivedAt) throw new ConflictError('Cannot publish an archived workflow');
    const version = await this.store.getVersion(actor.tenantId, versionId);
    if (version.workflowId !== workflowId) {
      throw new ValidationError('Version does not belong to specified workflow');
    }
    if (version.status === 'published') {
      throw new ConflictError('Published workflow versions are immutable');
    }

    // Re-validate unconditionally before publishing
    const validation = await this.validateWorkflowVersion(actor, workflowId, {
      versionId: version.id,
    });
    if (!validation.valid) {
      throw new AppError(
        422,
        'VALIDATION_FAILED',
        'Workflow failed DAG/security validation and cannot be published',
        { errors: validation.errors }
      );
    }

    const result = await this.store.publishVersion({
      tenantId: actor.tenantId,
      workflowId,
      versionId,
      validation,
      publishedByUserId: actor.userId,
    });

    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.published',
      resourceType: 'workflow_version',
      resourceId: result.version.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        workflowId,
        versionNumber: result.version.versionNumber,
        definitionSha256: result.version.definitionSha256,
      },
    });
    return result;
  }

  public async archiveWorkflow(
    actor: WorkflowActorContext,
    workflowId: string
  ): Promise<WorkflowRecord> {
    this.assertHumanMutator(actor);
    const existing = await this.store.getWorkflow(actor.tenantId, workflowId);
    if (existing.archivedAt) return existing;
    const archived = await this.store.updateWorkflow(actor.tenantId, workflowId, {
      status: 'archived',
      isEnabled: false,
      triggersEnabled: false,
      archivedAt: new Date().toISOString(),
      updatedByUserId: actor.userId,
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'workflow.archived',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {},
    });
    return archived;
  }

  public async dryRunWorkflow(
    actor: WorkflowActorContext,
    workflowId: string,
    input: {
      versionId?: string;
      sampleInput?: Record<string, unknown>;
      simulatedApprovalDecision?: 'approved' | 'rejected';
    }
  ): Promise<WorkflowDryRunResult> {
    const workflow = await this.store.getWorkflow(actor.tenantId, workflowId);
    let version: WorkflowVersionRecord | null = null;
    if (input.versionId) {
      version = await this.store.getVersion(actor.tenantId, input.versionId);
      if (version.workflowId !== workflowId) {
        throw new ValidationError('Version does not belong to specified workflow');
      }
    } else if (workflow.activeVersionId) {
      version = await this.store.getVersion(actor.tenantId, workflow.activeVersionId);
    } else {
      const versions = await this.store.listVersions(actor.tenantId, workflowId);
      version = versions[0] ?? null;
    }
    if (!version) throw new ValidationError('No workflow version found for dry-run');

    return simulateWorkflowDryRun({
      workflowId,
      version,
      sampleInput: input.sampleInput ?? {},
      simulatedApprovalDecision: input.simulatedApprovalDecision ?? 'approved',
      requiresApprovalForWrites: workflow.requiresApprovalForWrites,
    });
  }
}
