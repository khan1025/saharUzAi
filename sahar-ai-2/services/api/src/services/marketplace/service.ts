import type {
  MarketplaceCategory,
  MarketplaceCompatibilityReport,
  MarketplaceEventType,
  MarketplaceInstallationRecord,
  MarketplacePackageEnvelope,
  MarketplacePackagePreview,
  MarketplaceSource,
  MarketplaceTemplateRecord,
  MarketplaceTemplateVersionRecord,
  PlatformRole,
  WorkflowRecord,
  WorkflowVersionRecord,
} from '@sahar-ai/contracts';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  ValidationError,
} from '../../lib/errors.js';
import type { AgentAuditService } from '../agents/audit.js';
import type { WorkflowRegistryService, WorkflowReferenceChecker } from '../workflows/index.js';
import {
  buildPortableEnvelopeFromWorkflow,
  inspectAndValidatePackage,
  serializePackageDeterministic,
} from './securityScanner.js';
import type { MarketplaceStore } from './store.js';

export interface MarketplaceActorContext {
  userId: string;
  role: PlatformRole;
  tenantId: string;
  isAgentActor: boolean;
  requestId?: string | null;
}

export class MarketplaceService {
  private readonly store: MarketplaceStore;
  private readonly workflowRegistry: WorkflowRegistryService;
  private readonly auditService: AgentAuditService;
  private readonly refChecker?: WorkflowReferenceChecker;

  constructor(deps: {
    store: MarketplaceStore;
    workflowRegistry: WorkflowRegistryService;
    auditService: AgentAuditService;
    refChecker?: WorkflowReferenceChecker;
  }) {
    this.store = deps.store;
    this.workflowRegistry = deps.workflowRegistry;
    this.auditService = deps.auditService;
    this.refChecker = deps.refChecker;
  }

  private assertHumanActor(actor: MarketplaceActorContext): void {
    if (actor.isAgentActor) {
      throw new ForbiddenError(
        'Autonomous AI/agent actors may not import, export, install, publish, or disable marketplace packages'
      );
    }
  }

  public async listTemplates(
    actor: MarketplaceActorContext,
    filter: {
      source?: MarketplaceSource;
      category?: MarketplaceCategory;
      verifiedOnly?: boolean;
      search?: string;
      sort?: 'updated' | 'name' | 'category';
      limit?: number;
      cursor?: string;
    }
  ) {
    return this.store.listTemplates({
      tenantId: actor.tenantId,
      ...filter,
    });
  }

  public async getTemplateDetail(
    actor: MarketplaceActorContext,
    templateId: string,
    versionId?: string
  ): Promise<{
    template: MarketplaceTemplateRecord;
    version: MarketplaceTemplateVersionRecord | null;
    versions: MarketplaceTemplateVersionRecord[];
    compatibility: MarketplaceCompatibilityReport | null;
  }> {
    const template = await this.store.getTemplate(actor.tenantId, templateId);
    const versions = await this.store.listTemplateVersions(actor.tenantId, templateId);
    const version = versionId
      ? versions.find((v) => v.id === versionId) ??
        (await this.store.getTemplateVersion(actor.tenantId, templateId, versionId))
      : versions.find((v) => v.id === template.activeVersionId) ?? versions[0] ?? null;

    let compatibility: MarketplaceCompatibilityReport | null = null;
    if (version) {
      const inspection = await inspectAndValidatePackage({
        tenantId: actor.tenantId,
        rawEnvelope: { manifest: version.manifestJson, packageSha256: version.packageSha256 },
        requireDigestMatch: false,
        refChecker: this.refChecker,
      });
      compatibility = inspection.compatibility;
    }
    return { template, version, versions, compatibility };
  }

  public async previewPackage(
    actor: MarketplaceActorContext,
    rawEnvelope: unknown
  ): Promise<MarketplacePackagePreview> {
    const preview = await inspectAndValidatePackage({
      tenantId: actor.tenantId,
      rawEnvelope,
      requireDigestMatch: false,
      refChecker: this.refChecker,
    });
    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'preview',
      packageSha256: preview.computedSha256,
      outcome: preview.valid ? 'allowed' : 'denied',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: {
        slug: preview.metadata?.slug ?? null,
        valid: preview.valid,
        findingCount: preview.findings.length,
      },
    });
    return preview;
  }

  public async validatePackage(
    actor: MarketplaceActorContext,
    rawEnvelope: unknown
  ): Promise<MarketplacePackagePreview> {
    const preview = await inspectAndValidatePackage({
      tenantId: actor.tenantId,
      rawEnvelope,
      requireDigestMatch: true,
      refChecker: this.refChecker,
    });
    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'validate',
      packageSha256: preview.computedSha256,
      outcome: preview.valid ? 'allowed' : 'denied',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: {
        slug: preview.metadata?.slug ?? null,
        valid: preview.valid,
        digestValid: preview.digestValid,
        findingCount: preview.findings.length,
      },
    });
    return preview;
  }

  public async importTemplate(
    actor: MarketplaceActorContext,
    input: {
      packageEnvelope: unknown;
      sourceLabel?: string;
    }
  ): Promise<{
    template: MarketplaceTemplateRecord;
    version: MarketplaceTemplateVersionRecord;
    preview: MarketplacePackagePreview;
  }> {
    this.assertHumanActor(actor);

    const preview = await inspectAndValidatePackage({
      tenantId: actor.tenantId,
      rawEnvelope: input.packageEnvelope,
      requireDigestMatch: true,
      refChecker: this.refChecker,
    });

    if (!preview.valid || !preview.metadata) {
      await this.store.recordEvent({
        tenantId: actor.tenantId,
        eventType: 'import',
        packageSha256: preview.computedSha256,
        outcome: 'denied',
        actorUserId: actor.userId,
        actorRole: actor.role,
        requestId: actor.requestId,
        summary: {
          slug: preview.metadata?.slug ?? null,
          reason: 'SECURITY_OR_VALIDATION_FAILED',
          errorCodes: preview.findings
            .filter((f) => f.severity === 'error')
            .map((f) => f.code)
            .slice(0, 12),
        },
      });
      await this.auditService.recordMandatoryAudit({
        actorUserId: actor.userId,
        actorRole: actor.role,
        tenantId: actor.tenantId,
        eventType: 'marketplace.import_rejected',
        resourceType: 'marketplace_package',
        resourceId: preview.computedSha256,
        outcome: 'denied',
        requestId: actor.requestId,
        details: {
          errorCodes: preview.findings.filter((f) => f.severity === 'error').map((f) => f.code),
        },
      });
      throw new AppError(
        422,
        'PACKAGE_VALIDATION_FAILED',
        'Marketplace package failed security, integrity, or DAG validation',
        { findings: preview.findings }
      );
    }

    const envelopeObj = input.packageEnvelope as MarketplacePackageEnvelope;
    const manifest = structuredClone(envelopeObj.manifest);
    if (input.sourceLabel?.trim()) {
      manifest.provenance = {
        ...manifest.provenance,
        sourceLabel: input.sourceLabel.trim().slice(0, 120),
      };
    }
    // Always re-hash the normalized stored manifest
    const canonicalStoredSha = preview.digestValid && !input.sourceLabel?.trim()
      ? preview.computedSha256
      : (await inspectAndValidatePackage({
          tenantId: actor.tenantId,
          rawEnvelope: { manifest },
          requireDigestMatch: false,
        })).computedSha256;

    const created = await this.store.createImportedTemplateVersion({
      tenantId: actor.tenantId,
      manifest,
      packageSha256: canonicalStoredSha,
      securityScanStatus: 'passed',
      securityFindings: preview.findings,
      createdByUserId: actor.userId,
    });

    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'import',
      templateId: created.template.id,
      templateVersionId: created.version.id,
      packageSha256: created.version.packageSha256,
      outcome: 'allowed',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: {
        slug: created.template.slug,
        versionSemver: created.version.versionSemver,
        sourceVerified: false,
        isEnabled: false,
      },
    });

    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'marketplace.template_imported',
      resourceType: 'marketplace_template',
      resourceId: created.template.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        versionId: created.version.id,
        packageSha256: created.version.packageSha256,
        sourceVerified: false,
        isEnabled: false,
      },
    });

    return { ...created, preview };
  }

  public async installTemplate(
    actor: MarketplaceActorContext,
    input: {
      templateId: string;
      versionId?: string;
      slug: string;
      name?: string;
      parameterBindings?: Record<string, unknown>;
      idempotencyKey: string;
    }
  ): Promise<{
    replayed: boolean;
    installation: MarketplaceInstallationRecord;
    draftWorkflow: WorkflowRecord;
    draftVersion: WorkflowVersionRecord;
  }> {
    this.assertHumanActor(actor);
    const idempotencyKey = input.idempotencyKey?.trim();
    if (!idempotencyKey || idempotencyKey.length < 4 || idempotencyKey.length > 128) {
      throw new ValidationError(
        'Idempotency-Key header (4-128 characters) is required to install a template'
      );
    }

    const template = await this.store.getTemplate(actor.tenantId, input.templateId);
    if (template.status === 'disabled' || template.archivedAt) {
      throw new ConflictError('Disabled or archived templates cannot be installed');
    }

    const existingInst = await this.store.findInstallationByIdempotencyKey(
      actor.tenantId,
      idempotencyKey
    );
    if (existingInst) {
      if (
        existingInst.templateId !== template.id ||
        !existingInst.installedWorkflowId
      ) {
        throw new ConflictError('Idempotency-Key was already used for a different installation');
      }
      const wfData = await this.workflowRegistry.getWorkflowWithVersions(
        actor,
        existingInst.installedWorkflowId
      );
      return {
        replayed: true,
        installation: existingInst,
        draftWorkflow: wfData.workflow,
        draftVersion: wfData.versions[0]!,
      };
    }

    const versions = await this.store.listTemplateVersions(actor.tenantId, template.id);
    const version = input.versionId
      ? versions.find((v) => v.id === input.versionId) ??
        (await this.store.getTemplateVersion(actor.tenantId, template.id, input.versionId))
      : versions.find((v) => v.id === template.activeVersionId) ?? versions[0];

    if (!version) {
      throw new ConflictError('No template version available to install');
    }
    if (version.securityScanStatus !== 'passed') {
      throw new ConflictError('Template version has not passed security validation');
    }

    // Re-validate package bindings do not contain raw secrets!
    const bindings = input.parameterBindings ?? {};
    const bindingCheck = await inspectAndValidatePackage({
      tenantId: actor.tenantId,
      rawEnvelope: {
        manifest: version.manifestJson,
        packageSha256: version.packageSha256,
        parameterBindings: bindings,
      },
      requireDigestMatch: true,
      refChecker: this.refChecker,
    });
    if (!bindingCheck.valid) {
      throw new AppError(
        422,
        'PACKAGE_VALIDATION_FAILED',
        'Template or parameter bindings failed security verification before install',
        { findings: bindingCheck.findings }
      );
    }

    // ALWAYS creates a draft, disabled workflow with triggers OFF and approval gates ON!
    const createdWf = await this.workflowRegistry.createWorkflow(actor, {
      slug: input.slug,
      name: input.name?.trim() || `${template.name} (Draft)`,
      description: template.summary,
      definition: version.manifestJson.workflowDefinition,
      requiresApprovalForWrites: true,
      sourceTemplateVersionId: version.id,
      triggerConfig: { type: 'manual', enabled: false },
    });

    const installation = await this.store.createInstallation({
      tenantId: actor.tenantId,
      templateId: template.id,
      templateVersionId: version.id,
      installedWorkflowId: createdWf.workflow.id,
      parameterBindings: bindings,
      idempotencyKey,
      installedByUserId: actor.userId,
    });

    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'install',
      templateId: template.id,
      templateVersionId: version.id,
      workflowId: createdWf.workflow.id,
      packageSha256: version.packageSha256,
      outcome: 'allowed',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: {
        workflowSlug: createdWf.workflow.slug,
        status: 'draft_disabled',
        isEnabled: false,
      },
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'marketplace.template_installed',
      resourceType: 'marketplace_installation',
      resourceId: installation.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: {
        templateId: template.id,
        templateVersionId: version.id,
        workflowId: createdWf.workflow.id,
        isEnabled: false,
      },
    });

    return {
      replayed: false,
      installation,
      draftWorkflow: createdWf.workflow,
      draftVersion: createdWf.version,
    };
  }

  public async exportTemplate(
    actor: MarketplaceActorContext,
    templateId: string,
    versionId?: string
  ): Promise<{
    envelope: MarketplacePackageEnvelope;
    canonicalJson: string;
    packageSha256: string;
  }> {
    this.assertHumanActor(actor);
    const detail = await this.getTemplateDetail(actor, templateId, versionId);
    if (!detail.version) throw new ConflictError('Template has no exportable version');

    const envelope = buildPortableEnvelopeFromWorkflow({
      slug: detail.template.slug,
      name: detail.template.name,
      summary: detail.template.summary,
      description: detail.template.description,
      category: detail.template.category,
      versionSemver: detail.version.versionSemver,
      authorLabel: detail.version.manifestJson.metadata.authorLabel,
      tags: detail.template.tags,
      workflowDefinition: detail.version.manifestJson.workflowDefinition,
      sourceType: detail.template.source === 'platform_curated' ? 'platform_curated' : 'internal_template',
      sourceLabel: detail.version.manifestJson.provenance.sourceLabel,
      parameters: detail.version.manifestJson.parameters,
      exportedAt: detail.version.manifestJson.provenance.exportedAt,
    });

    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'export',
      templateId: detail.template.id,
      templateVersionId: detail.version.id,
      packageSha256: envelope.packageSha256,
      outcome: 'allowed',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: { slug: detail.template.slug, versionSemver: detail.version.versionSemver },
    });

    return {
      envelope,
      canonicalJson: serializePackageDeterministic(envelope),
      packageSha256: envelope.packageSha256,
    };
  }

  public async exportWorkflow(
    actor: MarketplaceActorContext,
    input: {
      workflowId: string;
      versionId?: string;
      category?: MarketplaceCategory;
      versionSemver?: string;
      summary?: string;
      authorLabel?: string;
      tags?: string[];
    }
  ): Promise<{
    envelope: MarketplacePackageEnvelope;
    canonicalJson: string;
    packageSha256: string;
  }> {
    this.assertHumanActor(actor);
    const wfData = await this.workflowRegistry.getWorkflowWithVersions(actor, input.workflowId);
    const ver = input.versionId
      ? wfData.versions.find((v) => v.id === input.versionId)
      : wfData.versions.find((v) => v.id === wfData.workflow.activeVersionId) ??
        wfData.versions[0];
    if (!ver) throw new ConflictError('Workflow has no version available to export');

    const envelope = buildPortableEnvelopeFromWorkflow({
      slug: wfData.workflow.slug,
      name: wfData.workflow.name,
      summary: input.summary?.trim() || wfData.workflow.description || wfData.workflow.name,
      description: wfData.workflow.description,
      category: input.category ?? 'general',
      versionSemver: input.versionSemver?.trim() || `${ver.versionNumber}.0.0`,
      authorLabel: input.authorLabel?.trim() || 'Tenant Workspace',
      tags: input.tags ?? [],
      workflowDefinition: ver.definitionJson,
      sourceType: 'workflow_export',
      sourceLabel: 'SAHAR AI 2.0 Workflow Export',
      exportedAt: ver.createdAt,
    });

    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'export',
      workflowId: wfData.workflow.id,
      packageSha256: envelope.packageSha256,
      outcome: 'allowed',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: {
        workflowSlug: wfData.workflow.slug,
        versionNumber: ver.versionNumber,
      },
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'marketplace.workflow_exported',
      resourceType: 'workflow',
      resourceId: wfData.workflow.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { packageSha256: envelope.packageSha256 },
    });

    return {
      envelope,
      canonicalJson: serializePackageDeterministic(envelope),
      packageSha256: envelope.packageSha256,
    };
  }

  public async publishTemplate(
    actor: MarketplaceActorContext,
    input: { templateId: string; versionId: string; scope: 'internal' | 'platform' }
  ) {
    this.assertHumanActor(actor);
    if (input.scope === 'platform' && actor.role !== 'SUPER_ADMIN') {
      throw new ForbiddenError('Only SUPER_ADMIN may publish templates to the global platform catalog');
    }
    const published = await this.store.publishTemplateVersion({
      tenantId: actor.tenantId,
      templateId: input.templateId,
      versionId: input.versionId,
      scope: input.scope,
      publishedByUserId: actor.userId,
    });
    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'publish',
      templateId: published.template.id,
      templateVersionId: published.version.id,
      packageSha256: published.version.packageSha256,
      outcome: 'allowed',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: { scope: input.scope, sourceVerified: published.template.sourceVerified },
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'marketplace.template_published',
      resourceType: 'marketplace_template',
      resourceId: published.template.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { scope: input.scope, versionId: published.version.id },
    });
    return published;
  }

  public async disableTemplate(
    actor: MarketplaceActorContext,
    templateId: string,
    reason?: string
  ) {
    this.assertHumanActor(actor);
    const tpl = await this.store.disableTemplate(actor.tenantId, templateId);
    await this.store.recordEvent({
      tenantId: actor.tenantId,
      eventType: 'disable',
      templateId: tpl.id,
      outcome: 'allowed',
      actorUserId: actor.userId,
      actorRole: actor.role,
      requestId: actor.requestId,
      summary: { reason: reason?.slice(0, 200) ?? 'admin_disabled' },
    });
    await this.auditService.recordMandatoryAudit({
      actorUserId: actor.userId,
      actorRole: actor.role,
      tenantId: actor.tenantId,
      eventType: 'marketplace.template_disabled',
      resourceType: 'marketplace_template',
      resourceId: tpl.id,
      outcome: 'allowed',
      requestId: actor.requestId,
      details: { reason: reason?.slice(0, 200) ?? null },
    });
    return tpl;
  }

  public async listInstallations(
    actor: MarketplaceActorContext,
    input: { limit?: number; cursor?: string }
  ) {
    return this.store.listInstallations({ tenantId: actor.tenantId, ...input });
  }

  public async listHistory(
    actor: MarketplaceActorContext,
    input: { eventType?: MarketplaceEventType; limit?: number; cursor?: string }
  ) {
    return this.store.listHistory({ tenantId: actor.tenantId, ...input });
  }
}
