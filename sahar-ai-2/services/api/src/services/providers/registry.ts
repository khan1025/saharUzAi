import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type {
  CustomHttpMapping,
  ModelRegistryEntry,
  ProviderAdapterType,
  ProviderCapabilities,
  ProviderConnectionStatus,
  ProviderKeySource,
  ProviderPublicRecord,
} from '@sahar-ai/contracts';
import { type AppEnv, isStrictEnvironment } from '../../config/env.js';
import type { DatabaseManager } from '../../db/index.js';
import { aiModels, aiProviders } from '../../db/schema.js';
import { ServiceUnavailableError, ValidationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { validateOutboundUrl } from '../../lib/urlGuard.js';
import { recordAuditEvent } from '../../lib/audit.js';
import { buildMaskedHint, type SecretVaultService, type VaultAuditActor } from '../vault/secretVault.js';
import { CircuitBreaker } from '../router/circuitBreaker.js';
import type { AIProviderAdapter, HealthCheckResult } from './types.js';
import { GeminiAdapter } from './adapters/geminiAdapter.js';
import { AnthropicAdapter } from './adapters/anthropicAdapter.js';
import { OpenAiAdapter } from './adapters/openaiAdapter.js';
import { DeepSeekAdapter } from './adapters/deepseekAdapter.js';
import { GroqAdapter } from './adapters/groqAdapter.js';
import { OpenRouterAdapter } from './adapters/openrouterAdapter.js';
import { CustomOpenAiAdapter } from './adapters/customOpenAiAdapter.js';
import { CustomHttpAdapter } from './adapters/customHttpAdapter.js';

export interface InternalProviderRecord {
  id: string;
  slug: string;
  displayName: string;
  adapterType: ProviderAdapterType;
  baseUrl: string | null;
  isEnabled: boolean;
  isCustom: boolean;
  selectedModelId: string | null;
  fallbackChain: string[];
  customHttpMapping: CustomHttpMapping | null;
  lastStatus: ProviderConnectionStatus;
  lastLatencyMs: number | null;
  lastTestedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorCode: ProviderPublicRecord['health']['lastErrorCode'];
  updatedAt: string;
}

export function createAdapterForType(adapterType: ProviderAdapterType): AIProviderAdapter {
  switch (adapterType) {
    case 'gemini':
      return new GeminiAdapter();
    case 'anthropic':
      return new AnthropicAdapter();
    case 'openai':
      return new OpenAiAdapter();
    case 'deepseek':
      return new DeepSeekAdapter();
    case 'groq':
      return new GroqAdapter();
    case 'openrouter':
      return new OpenRouterAdapter();
    case 'custom_openai':
      return new CustomOpenAiAdapter();
    case 'custom_http':
      return new CustomHttpAdapter();
  }
}

function vaultRefKeyForProvider(slug: string): string {
  return `provider:${slug}:api_key`;
}

const DEFAULT_BUILT_IN_PROVIDERS: Array<{
  slug: string;
  displayName: string;
  adapterType: ProviderAdapterType;
  baseUrl: string | null;
  fallbackChain: string[];
}> = [
  {
    slug: 'gemini',
    displayName: 'Google Gemini',
    adapterType: 'gemini',
    baseUrl: null,
    fallbackChain: ['anthropic', 'openai', 'openrouter'],
  },
  {
    slug: 'anthropic',
    displayName: 'Anthropic Claude',
    adapterType: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    fallbackChain: ['gemini', 'openai', 'openrouter'],
  },
  {
    slug: 'openai',
    displayName: 'OpenAI',
    adapterType: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    fallbackChain: ['gemini', 'anthropic', 'openrouter'],
  },
  {
    slug: 'deepseek',
    displayName: 'DeepSeek',
    adapterType: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    fallbackChain: ['openrouter', 'openai', 'gemini'],
  },
  {
    slug: 'groq',
    displayName: 'Groq',
    adapterType: 'groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    fallbackChain: ['gemini', 'openai'],
  },
  {
    slug: 'openrouter',
    displayName: 'OpenRouter',
    adapterType: 'openrouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    fallbackChain: ['gemini', 'anthropic', 'openai'],
  },
];

/**
 * Valid initial Gemini catalog (pricing intentionally marked verified: false so no
 * unverified prices are ever treated as authoritative).
 * Other providers use real /models discovery or explicit manual model registration.
 */
const INITIAL_MODELS: ModelRegistryEntry[] = [
  {
    id: 'gemini:gemini-helium',
    providerSlug: 'gemini',
    modelId: 'gemini-helium',
    displayName: 'Gemini Helium (General Default)',
    contextWindow: 1_000_000,
    inputModalities: ['text', 'image', 'audio'],
    outputModalities: ['text', 'json'],
    supportsStreaming: true,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    supportsReasoning: true,
    pricing: {
      inputCostPer1m: null,
      outputCostPer1m: null,
      cachedInputCostPer1m: null,
      currency: 'USD',
      verified: false,
      sourceNote: 'Configure verified billing rates manually before using cost-based estimates.',
    },
    availabilityStatus: 'unverified',
    lastVerifiedAt: null,
    routingPriority: 10,
    speedTier: 'fast',
    qualityTier: 'high',
    isEnabled: true,
    isManual: false,
  },
  {
    id: 'gemini:gemini-4-neon',
    providerSlug: 'gemini',
    modelId: 'gemini-4-neon',
    displayName: 'Gemini 4 Neon (Deep Coding & Agents)',
    contextWindow: 1_000_000,
    inputModalities: ['text', 'image'],
    outputModalities: ['text', 'json'],
    supportsStreaming: true,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    supportsReasoning: true,
    pricing: {
      inputCostPer1m: null,
      outputCostPer1m: null,
      cachedInputCostPer1m: null,
      currency: 'USD',
      verified: false,
    },
    availabilityStatus: 'unverified',
    lastVerifiedAt: null,
    routingPriority: 20,
    speedTier: 'balanced',
    qualityTier: 'high',
    isEnabled: true,
    isManual: false,
  },
  {
    id: 'gemini:gemini-4-carbon',
    providerSlug: 'gemini',
    modelId: 'gemini-4-carbon',
    displayName: 'Gemini 4 Carbon (Deep Reasoning)',
    contextWindow: 1_000_000,
    inputModalities: ['text', 'image'],
    outputModalities: ['text', 'json'],
    supportsStreaming: true,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    supportsReasoning: true,
    pricing: {
      inputCostPer1m: null,
      outputCostPer1m: null,
      cachedInputCostPer1m: null,
      currency: 'USD',
      verified: false,
    },
    availabilityStatus: 'unverified',
    lastVerifiedAt: null,
    routingPriority: 30,
    speedTier: 'slow',
    qualityTier: 'high',
    isEnabled: true,
    isManual: false,
  },
  {
    id: 'gemini:gemini-3.5-flash-lite',
    providerSlug: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    displayName: 'Gemini 3.5 Flash Lite (Fast / High Volume)',
    contextWindow: 1_000_000,
    inputModalities: ['text', 'image'],
    outputModalities: ['text', 'json'],
    supportsStreaming: true,
    supportsTools: true,
    supportsStructuredOutputs: true,
    supportsVision: true,
    supportsReasoning: false,
    pricing: {
      inputCostPer1m: null,
      outputCostPer1m: null,
      cachedInputCostPer1m: null,
      currency: 'USD',
      verified: false,
    },
    availabilityStatus: 'unverified',
    lastVerifiedAt: null,
    routingPriority: 15,
    speedTier: 'fast',
    qualityTier: 'economy',
    isEnabled: true,
    isManual: false,
  },
];

export class ProviderRegistryService {
  private readonly env: AppEnv;
  private readonly dbManager: DatabaseManager | null;
  private readonly vault: SecretVaultService;
  private readonly circuitBreakers = new Map<string, CircuitBreaker>();
  private readonly providers = new Map<string, InternalProviderRecord>();
  private readonly models = new Map<string, ModelRegistryEntry>();
  private readonly fetchImpl?: typeof fetch;
  private readonly adapterFactory: (adapterType: ProviderAdapterType) => AIProviderAdapter;

  constructor(deps: {
    env: AppEnv;
    dbManager: DatabaseManager | null;
    vault: SecretVaultService;
    fetchImpl?: typeof fetch;
    adapterFactory?: (adapterType: ProviderAdapterType) => AIProviderAdapter;
  }) {
    this.env = deps.env;
    this.dbManager = deps.dbManager;
    this.vault = deps.vault;
    this.fetchImpl = deps.fetchImpl;
    this.adapterFactory = deps.adapterFactory ?? createAdapterForType;

    const now = new Date().toISOString();
    for (const def of DEFAULT_BUILT_IN_PROVIDERS) {
      const hasEnvKey = Boolean(this.env.providerEnvKeys[def.slug]);
      this.providers.set(def.slug, {
        id: crypto.randomUUID(),
        slug: def.slug,
        displayName: def.displayName,
        adapterType: def.adapterType,
        baseUrl: def.baseUrl,
        isEnabled: hasEnvKey,
        isCustom: false,
        selectedModelId: def.slug === 'gemini' ? 'gemini-helium' : null,
        fallbackChain: [...def.fallbackChain],
        customHttpMapping: null,
        lastStatus: hasEnvKey ? 'disconnected' : 'unconfigured',
        lastLatencyMs: null,
        lastTestedAt: null,
        lastSuccessAt: null,
        lastError: null,
        lastErrorCode: null,
        updatedAt: now,
      });
      this.circuitBreakers.set(def.slug, new CircuitBreaker());
    }

    for (const model of INITIAL_MODELS) {
      this.models.set(model.id, { ...model, pricing: { ...model.pricing } });
    }
  }

  public getCircuitBreaker(slug: string): CircuitBreaker {
    let cb = this.circuitBreakers.get(slug);
    if (!cb) {
      cb = new CircuitBreaker();
      this.circuitBreakers.set(slug, cb);
    }
    return cb;
  }

  public getInternalProvider(slug: string): InternalProviderRecord | null {
    return this.providers.get(slug) ?? null;
  }

  public listInternalProviders(): InternalProviderRecord[] {
    return Array.from(this.providers.values());
  }

  public listModels(providerSlug?: string): ModelRegistryEntry[] {
    const all = Array.from(this.models.values());
    return providerSlug ? all.filter((m) => m.providerSlug === providerSlug) : all;
  }

  public getModel(providerSlug: string, modelId: string): ModelRegistryEntry | null {
    return this.models.get(`${providerSlug}:${modelId}`) ?? null;
  }

  public upsertModel(
    providerSlug: string,
    input: {
      modelId: string;
      displayName: string;
      contextWindow?: number | null;
      inputModalities?: Array<'text' | 'image' | 'audio' | 'file'>;
      outputModalities?: Array<'text' | 'audio' | 'json'>;
      supportsStreaming?: boolean;
      supportsTools?: boolean;
      supportsStructuredOutputs?: boolean;
      supportsVision?: boolean;
      supportsReasoning?: boolean;
      inputCostPer1m?: number | null;
      outputCostPer1m?: number | null;
      cachedInputCostPer1m?: number | null;
      pricingVerified?: boolean;
      speedTier?: 'fast' | 'balanced' | 'slow' | 'unknown';
      qualityTier?: 'high' | 'standard' | 'economy' | 'unknown';
      routingPriority?: number;
      isEnabled?: boolean;
      isManual?: boolean;
    }
  ): ModelRegistryEntry {
    const provider = this.providers.get(providerSlug);
    if (!provider) {
      throw new Error(`Provider "${providerSlug}" not found`);
    }
    const id = `${providerSlug}:${input.modelId}`;
    const existing = this.models.get(id);
    const caps = this.getCapabilitiesForAdapter(provider.adapterType);

    const entry: ModelRegistryEntry = {
      id,
      providerSlug,
      modelId: input.modelId,
      displayName: input.displayName,
      contextWindow: input.contextWindow ?? existing?.contextWindow ?? null,
      inputModalities: input.inputModalities ?? existing?.inputModalities ?? ['text'],
      outputModalities: input.outputModalities ?? existing?.outputModalities ?? ['text'],
      supportsStreaming: Boolean(input.supportsStreaming ?? existing?.supportsStreaming ?? caps.streaming) && caps.streaming,
      supportsTools: Boolean(input.supportsTools ?? existing?.supportsTools ?? caps.tools) && caps.tools,
      supportsStructuredOutputs:
        Boolean(input.supportsStructuredOutputs ?? existing?.supportsStructuredOutputs ?? caps.structuredOutputs) &&
        caps.structuredOutputs,
      supportsVision: Boolean(input.supportsVision ?? existing?.supportsVision ?? caps.vision) && caps.vision,
      supportsReasoning: Boolean(input.supportsReasoning ?? existing?.supportsReasoning ?? caps.reasoning),
      pricing: {
        inputCostPer1m: input.inputCostPer1m !== undefined ? input.inputCostPer1m : (existing?.pricing.inputCostPer1m ?? null),
        outputCostPer1m: input.outputCostPer1m !== undefined ? input.outputCostPer1m : (existing?.pricing.outputCostPer1m ?? null),
        cachedInputCostPer1m:
          input.cachedInputCostPer1m !== undefined
            ? input.cachedInputCostPer1m
            : (existing?.pricing.cachedInputCostPer1m ?? null),
        currency: 'USD',
        verified: Boolean(input.pricingVerified ?? existing?.pricing.verified ?? false),
        sourceNote: input.pricingVerified ? 'Manually verified by SUPER_ADMIN' : existing?.pricing.sourceNote,
      },
      availabilityStatus: existing?.availabilityStatus ?? 'unverified',
      lastVerifiedAt: existing?.lastVerifiedAt ?? null,
      routingPriority: input.routingPriority ?? existing?.routingPriority ?? 100,
      speedTier: input.speedTier ?? existing?.speedTier ?? 'unknown',
      qualityTier: input.qualityTier ?? existing?.qualityTier ?? 'unknown',
      isEnabled: input.isEnabled ?? existing?.isEnabled ?? true,
      isManual: input.isManual ?? existing?.isManual ?? true,
    };

    this.models.set(id, entry);
    if (!provider.selectedModelId && entry.isEnabled) {
      provider.selectedModelId = entry.modelId;
    }
    return entry;
  }

  public deleteModel(providerSlug: string, modelId: string): boolean {
    const id = `${providerSlug}:${modelId}`;
    const deleted = this.models.delete(id);
    const provider = this.providers.get(providerSlug);
    if (deleted && provider && provider.selectedModelId === modelId) {
      const next = this.listModels(providerSlug).find((m) => m.isEnabled);
      provider.selectedModelId = next?.modelId ?? null;
    }
    return deleted;
  }

  public getCapabilitiesForAdapter(adapterType: ProviderAdapterType): ProviderCapabilities {
    return this.adapterFactory(adapterType).getCapabilities();
  }

  public async getKeyPresence(slug: string): Promise<{
    source: ProviderKeySource;
    maskedHint: string | null;
    vaultKeyVersion: number | null;
  }> {
    const refKey = vaultRefKeyForProvider(slug);
    const summary = await this.vault.getSecretSummary(refKey);
    if (summary) {
      return {
        source: 'vault',
        maskedHint: summary.maskedHint,
        vaultKeyVersion: summary.keyVersion,
      };
    }

    const envKey = this.env.providerEnvKeys[slug];
    if (envKey && envKey.trim().length > 0) {
      return {
        source: 'env',
        maskedHint: buildMaskedHint(envKey),
        vaultKeyVersion: null,
      };
    }

    return { source: 'missing', maskedHint: null, vaultKeyVersion: null };
  }

  public async resolveKeyInfo(slug: string): Promise<{
    source: ProviderKeySource;
    maskedHint: string | null;
    vaultKeyVersion: number | null;
    plaintext: string | null;
  }> {
    const refKey = vaultRefKeyForProvider(slug);
    const summary = await this.vault.getSecretSummary(refKey);
    if (summary) {
      const plaintext = await this.vault.getSecretPlaintext(refKey);
      return {
        source: 'vault',
        maskedHint: summary.maskedHint,
        vaultKeyVersion: summary.keyVersion,
        plaintext,
      };
    }

    const envKey = this.env.providerEnvKeys[slug];
    if (envKey && envKey.trim().length > 0) {
      return {
        source: 'env',
        maskedHint: buildMaskedHint(envKey),
        vaultKeyVersion: null,
        plaintext: envKey.trim(),
      };
    }

    return { source: 'missing', maskedHint: null, vaultKeyVersion: null, plaintext: null };
  }

  private async persistProviderToDb(record: InternalProviderRecord): Promise<void> {
    if (!this.dbManager || !this.dbManager.isConfigured()) return;
    const caps = this.getCapabilitiesForAdapter(record.adapterType);
    const metadata = {
      selectedModelId: record.selectedModelId,
      fallbackChain: record.fallbackChain,
      customHttpMapping: record.customHttpMapping,
      isCustom: record.isCustom,
      lastStatus: record.lastStatus,
      lastLatencyMs: record.lastLatencyMs,
      lastTestedAt: record.lastTestedAt,
      lastSuccessAt: record.lastSuccessAt,
      lastError: record.lastError,
      lastErrorCode: record.lastErrorCode,
    };
    try {
      const [saved] = await this.dbManager
        .getDb()
        .insert(aiProviders)
        .values({
          id: record.id,
          slug: record.slug,
          displayName: record.displayName,
          adapterType: record.adapterType,
          baseUrl: record.baseUrl,
          isEnabled: record.isEnabled,
          supportsStream: caps.streaming,
          supportsVision: caps.vision,
          supportsTools: caps.tools,
          metadata,
          updatedAt: new Date(record.updatedAt),
        })
        .onConflictDoUpdate({
          target: aiProviders.slug,
          set: {
            displayName: record.displayName,
            baseUrl: record.baseUrl,
            isEnabled: record.isEnabled,
            supportsStream: caps.streaming,
            supportsVision: caps.vision,
            supportsTools: caps.tools,
            metadata,
            updatedAt: new Date(record.updatedAt),
          },
        })
        .returning({ id: aiProviders.id });
      if (saved) record.id = saved.id;
    } catch (err) {
      logger.error('provider_persist_db_failed', {
        slug: record.slug,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new ServiceUnavailableError('Unable to persist provider configuration to PostgreSQL.');
    }
  }

  public async persistModelToDb(entry: ModelRegistryEntry): Promise<void> {
    if (!this.dbManager || !this.dbManager.isConfigured()) return;
    const provider = this.providers.get(entry.providerSlug);
    if (!provider) return;
    await this.persistProviderToDb(provider);
    try {
      await this.dbManager
        .getDb()
        .insert(aiModels)
        .values({
          providerId: provider.id,
          modelId: entry.modelId,
          displayName: entry.displayName,
          capabilities: {
            streaming: entry.supportsStreaming,
            tools: entry.supportsTools,
            structuredOutputs: entry.supportsStructuredOutputs,
            vision: entry.supportsVision,
            reasoning: entry.supportsReasoning,
          },
          inputCostPer1m: String(entry.pricing.inputCostPer1m ?? 0),
          outputCostPer1m: String(entry.pricing.outputCostPer1m ?? 0),
          cachedInputCostPer1m:
            entry.pricing.cachedInputCostPer1m !== null ? String(entry.pricing.cachedInputCostPer1m) : null,
          contextWindow: entry.contextWindow ?? 128000,
          routingPriority: entry.routingPriority,
          isEnabled: entry.isEnabled,
          inputModalities: entry.inputModalities,
          outputModalities: entry.outputModalities,
          supportsStreaming: entry.supportsStreaming,
          supportsTools: entry.supportsTools,
          supportsStructuredOutputs: entry.supportsStructuredOutputs,
          supportsVision: entry.supportsVision,
          supportsReasoning: entry.supportsReasoning,
          pricingVerified: entry.pricing.verified,
          availabilityStatus: entry.availabilityStatus,
          speedTier: entry.speedTier,
          qualityTier: entry.qualityTier,
          isManual: entry.isManual,
          lastVerifiedAt: entry.lastVerifiedAt ? new Date(entry.lastVerifiedAt) : null,
        })
        .onConflictDoUpdate({
          target: [aiModels.providerId, aiModels.modelId],
          set: {
            displayName: entry.displayName,
            inputCostPer1m: String(entry.pricing.inputCostPer1m ?? 0),
            outputCostPer1m: String(entry.pricing.outputCostPer1m ?? 0),
            cachedInputCostPer1m:
              entry.pricing.cachedInputCostPer1m !== null ? String(entry.pricing.cachedInputCostPer1m) : null,
            contextWindow: entry.contextWindow ?? 128000,
            routingPriority: entry.routingPriority,
            isEnabled: entry.isEnabled,
            supportsStreaming: entry.supportsStreaming,
            supportsTools: entry.supportsTools,
            supportsStructuredOutputs: entry.supportsStructuredOutputs,
            supportsVision: entry.supportsVision,
            supportsReasoning: entry.supportsReasoning,
            pricingVerified: entry.pricing.verified,
            availabilityStatus: entry.availabilityStatus,
            speedTier: entry.speedTier,
            qualityTier: entry.qualityTier,
            isManual: entry.isManual,
            lastVerifiedAt: entry.lastVerifiedAt ? new Date(entry.lastVerifiedAt) : null,
          },
        });
    } catch (err) {
      logger.error('model_persist_db_failed', {
        providerSlug: entry.providerSlug,
        modelId: entry.modelId,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new ServiceUnavailableError('Unable to persist model entry to PostgreSQL.');
    }
  }

  public async deleteModelFromDb(providerSlug: string, modelId: string): Promise<void> {
    if (!this.dbManager || !this.dbManager.isConfigured()) return;
    const provider = this.providers.get(providerSlug);
    if (!provider) return;
    try {
      await this.dbManager
        .getDb()
        .delete(aiModels)
        .where(and(eq(aiModels.providerId, provider.id), eq(aiModels.modelId, modelId)));
      await this.persistProviderToDb(provider);
    } catch (err) {
      logger.error('model_delete_db_failed', {
        providerSlug,
        modelId,
        error: err instanceof Error ? err.message : String(err),
      });
      throw new ServiceUnavailableError('Unable to delete model entry from PostgreSQL.');
    }
  }

  public async hydrateFromDb(): Promise<void> {
    if (!this.dbManager || !this.dbManager.isConfigured()) return;
    const db = this.dbManager.getDb();
    const rows = await db.select().from(aiProviders);
    const idToSlug = new Map<string, string>();
    for (const r of rows) {
      const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>;
      idToSlug.set(r.id, r.slug);
      this.providers.set(r.slug, {
        id: r.id,
        slug: r.slug,
        displayName: r.displayName,
        adapterType: r.adapterType as ProviderAdapterType,
        baseUrl: r.baseUrl ?? null,
        isEnabled: r.isEnabled,
        isCustom: Boolean(meta.isCustom),
        selectedModelId: typeof meta.selectedModelId === 'string' ? meta.selectedModelId : null,
        fallbackChain: Array.isArray(meta.fallbackChain) ? meta.fallbackChain.map(String) : [],
        customHttpMapping: (meta.customHttpMapping as CustomHttpMapping | null) ?? null,
        lastStatus: (meta.lastStatus as ProviderConnectionStatus) ?? 'disconnected',
        lastLatencyMs: typeof meta.lastLatencyMs === 'number' ? meta.lastLatencyMs : null,
        lastTestedAt: typeof meta.lastTestedAt === 'string' ? meta.lastTestedAt : null,
        lastSuccessAt: typeof meta.lastSuccessAt === 'string' ? meta.lastSuccessAt : null,
        lastError: typeof meta.lastError === 'string' ? meta.lastError : null,
        lastErrorCode: (meta.lastErrorCode as ProviderPublicRecord['health']['lastErrorCode']) ?? null,
        updatedAt: r.updatedAt.toISOString(),
      });
      if (!this.circuitBreakers.has(r.slug)) {
        this.circuitBreakers.set(r.slug, new CircuitBreaker());
      }
    }

    const modelRows = await db.select().from(aiModels);
    for (const m of modelRows) {
      const slug = idToSlug.get(m.providerId);
      if (!slug) continue;
      this.models.set(`${slug}:${m.modelId}`, {
        id: `${slug}:${m.modelId}`,
        providerSlug: slug,
        modelId: m.modelId,
        displayName: m.displayName,
        contextWindow: m.contextWindow,
        inputModalities: Array.isArray(m.inputModalities)
          ? (m.inputModalities as ModelRegistryEntry['inputModalities'])
          : ['text'],
        outputModalities: Array.isArray(m.outputModalities)
          ? (m.outputModalities as ModelRegistryEntry['outputModalities'])
          : ['text'],
        supportsStreaming: m.supportsStreaming,
        supportsTools: m.supportsTools,
        supportsStructuredOutputs: m.supportsStructuredOutputs,
        supportsVision: m.supportsVision,
        supportsReasoning: m.supportsReasoning,
        pricing: {
          inputCostPer1m: m.pricingVerified ? Number(m.inputCostPer1m) : null,
          outputCostPer1m: m.pricingVerified ? Number(m.outputCostPer1m) : null,
          cachedInputCostPer1m:
            m.pricingVerified && m.cachedInputCostPer1m !== null ? Number(m.cachedInputCostPer1m) : null,
          currency: 'USD',
          verified: m.pricingVerified,
        },
        availabilityStatus: m.availabilityStatus as ModelRegistryEntry['availabilityStatus'],
        lastVerifiedAt: m.lastVerifiedAt ? m.lastVerifiedAt.toISOString() : null,
        routingPriority: m.routingPriority,
        speedTier: m.speedTier as ModelRegistryEntry['speedTier'],
        qualityTier: m.qualityTier as ModelRegistryEntry['qualityTier'],
        isEnabled: m.isEnabled,
        isManual: m.isManual,
      });
    }
  }

  public async getInitializedAdapter(slug: string): Promise<{
    provider: InternalProviderRecord;
    adapter: AIProviderAdapter;
    keySource: ProviderKeySource;
  }> {
    const provider = this.providers.get(slug);
    if (!provider) {
      throw new Error(`Provider "${slug}" not found`);
    }
    const keyInfo = await this.resolveKeyInfo(slug);
    const adapter = this.adapterFactory(provider.adapterType);
    adapter.init({
      slug: provider.slug,
      displayName: provider.displayName,
      adapterType: provider.adapterType,
      apiKey: keyInfo.plaintext,
      baseUrl: provider.baseUrl,
      timeoutMs: this.env.aiDefaultTimeoutMs,
      allowPrivateUrls: this.env.aiAllowPrivateUrls,
      isProduction: isStrictEnvironment(this.env),
      customHttpMapping: provider.customHttpMapping,
      fetchImpl: this.fetchImpl,
    });
    return { provider, adapter, keySource: keyInfo.source };
  }

  public async toPublicRecord(slug: string): Promise<ProviderPublicRecord | null> {
    const provider = this.providers.get(slug);
    if (!provider) return null;

    // Use metadata-only key presence check — NEVER decrypt secrets just to list providers
    const keyInfo = await this.getKeyPresence(slug);
    const cb = this.getCircuitBreaker(slug).getSnapshot();
    const capabilities = this.getCapabilitiesForAdapter(provider.adapterType);

    let effectiveStatus = provider.lastStatus;
    if (keyInfo.source === 'missing') {
      effectiveStatus = 'unconfigured';
    } else if (cb.state === 'open') {
      effectiveStatus = 'degraded';
    }

    return {
      id: provider.id,
      slug: provider.slug,
      displayName: provider.displayName,
      adapterType: provider.adapterType,
      baseUrl: provider.baseUrl,
      isEnabled: provider.isEnabled,
      isCustom: provider.isCustom,
      keySource: keyInfo.source,
      maskedKeyHint: keyInfo.maskedHint,
      vaultKeyVersion: keyInfo.vaultKeyVersion,
      selectedModelId: provider.selectedModelId,
      capabilities,
      health: {
        status: effectiveStatus,
        latencyMs: provider.lastLatencyMs,
        lastTestedAt: provider.lastTestedAt,
        lastSuccessAt: provider.lastSuccessAt,
        lastError: provider.lastError,
        lastErrorCode: provider.lastErrorCode,
        circuitState: cb.state,
        consecutiveFailures: cb.consecutiveFailures,
      },
      models: this.listModels(slug),
      fallbackChain: [...provider.fallbackChain],
      customHttpMapping: provider.customHttpMapping,
      updatedAt: provider.updatedAt,
    };
  }

  public async listPublicProviders(): Promise<ProviderPublicRecord[]> {
    const records: ProviderPublicRecord[] = [];
    for (const slug of this.providers.keys()) {
      const pub = await this.toPublicRecord(slug);
      if (pub) records.push(pub);
    }
    return records;
  }

  public async createCustomProvider(
    input: {
      slug: string;
      displayName: string;
      adapterType: 'custom_openai' | 'custom_http';
      baseUrl: string;
      apiKey?: string;
      selectedModelId?: string;
      customHttpMapping?: CustomHttpMapping;
      fallbackChain?: string[];
    },
    actor?: VaultAuditActor
  ): Promise<ProviderPublicRecord> {
    if (this.providers.has(input.slug)) {
      throw new Error(`Provider slug "${input.slug}" already exists`);
    }

    // Enforce SSRF protection before saving custom URLs
    validateOutboundUrl(input.baseUrl, {
      allowPrivate: this.env.aiAllowPrivateUrls,
      requireHttpsInProd: true,
      isProduction: isStrictEnvironment(this.env),
    });

    if (input.fallbackChain) {
      const unknown = input.fallbackChain.filter((s) => s !== input.slug && !this.providers.has(s));
      if (unknown.length > 0) {
        throw new ValidationError(`Unknown fallback provider slug(s): ${unknown.join(', ')}`);
      }
    }

    const now = new Date().toISOString();
    const record: InternalProviderRecord = {
      id: crypto.randomUUID(),
      slug: input.slug,
      displayName: input.displayName,
      adapterType: input.adapterType,
      baseUrl: input.baseUrl.replace(/\/+$/, ''),
      isEnabled: Boolean(input.apiKey),
      isCustom: true,
      selectedModelId: input.selectedModelId ?? null,
      fallbackChain: input.fallbackChain ?? ['gemini', 'openai'],
      customHttpMapping: input.customHttpMapping ?? null,
      lastStatus: input.apiKey ? 'disconnected' : 'unconfigured',
      lastLatencyMs: null,
      lastTestedAt: null,
      lastSuccessAt: null,
      lastError: null,
      lastErrorCode: null,
      updatedAt: now,
    };

    await this.persistProviderToDb(record);
    this.providers.set(record.slug, record);
    this.circuitBreakers.set(record.slug, new CircuitBreaker());

    if (input.apiKey) {
      await this.vault.setSecret(vaultRefKeyForProvider(record.slug), input.apiKey, actor);
    }
    if (input.selectedModelId) {
      const model = this.upsertModel(record.slug, {
        modelId: input.selectedModelId,
        displayName: input.selectedModelId,
        isManual: true,
        isEnabled: true,
      });
      await this.persistModelToDb(model);
    }

    await recordAuditEvent(this.dbManager, {
      actorUserId: actor?.userId && /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
      actorRole: actor?.role ?? null,
      eventType: 'provider.custom_created',
      resourceType: 'ai_provider',
      resourceId: record.slug,
      outcome: 'allowed',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
      details: { adapterType: input.adapterType, hasInitialKey: Boolean(input.apiKey) },
    });

    return (await this.toPublicRecord(record.slug))!;
  }

  public async updateProviderConfig(
    slug: string,
    patch: {
      isEnabled?: boolean;
      displayName?: string;
      baseUrl?: string | null;
      selectedModelId?: string | null;
      fallbackChain?: string[];
      customHttpMapping?: CustomHttpMapping | null;
    },
    actor?: VaultAuditActor
  ): Promise<ProviderPublicRecord> {
    const provider = this.providers.get(slug);
    if (!provider) {
      throw new Error(`Provider "${slug}" not found`);
    }

    if (patch.baseUrl !== undefined && patch.baseUrl !== null && patch.baseUrl.trim() !== '') {
      validateOutboundUrl(patch.baseUrl, {
        allowPrivate: this.env.aiAllowPrivateUrls,
        requireHttpsInProd: true,
        isProduction: isStrictEnvironment(this.env),
      });
      provider.baseUrl = patch.baseUrl.trim().replace(/\/+$/, '');
    }

    if (patch.isEnabled === true) {
      const keyInfo = await this.getKeyPresence(slug);
      if (keyInfo.source === 'missing') {
        throw new ValidationError(
          `Cannot enable provider "${slug}" without a configured API key in the Secret Vault or environment.`
        );
      }
    }

    if (Array.isArray(patch.fallbackChain)) {
      const unknown = patch.fallbackChain.filter((s) => s !== slug && !this.providers.has(s));
      if (unknown.length > 0) {
        throw new ValidationError(`Unknown fallback provider slug(s): ${unknown.join(', ')}`);
      }
    }

    if (typeof patch.displayName === 'string') provider.displayName = patch.displayName;
    if (typeof patch.isEnabled === 'boolean') provider.isEnabled = patch.isEnabled;
    if (patch.selectedModelId !== undefined) provider.selectedModelId = patch.selectedModelId;
    if (Array.isArray(patch.fallbackChain)) {
      provider.fallbackChain = patch.fallbackChain.filter((s) => s !== slug);
    }
    if (patch.customHttpMapping !== undefined) provider.customHttpMapping = patch.customHttpMapping;
    provider.updatedAt = new Date().toISOString();

    await this.persistProviderToDb(provider);

    await recordAuditEvent(this.dbManager, {
      actorUserId: actor?.userId && /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
      actorRole: actor?.role ?? null,
      eventType: 'provider.config_updated',
      resourceType: 'ai_provider',
      resourceId: slug,
      outcome: 'allowed',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
      details: {
        isEnabled: provider.isEnabled,
        selectedModelId: provider.selectedModelId,
        fallbackChain: provider.fallbackChain,
      },
    });

    return (await this.toPublicRecord(slug))!;
  }

  public async setProviderKey(slug: string, apiKey: string, actor?: VaultAuditActor) {
    const provider = this.providers.get(slug);
    if (!provider) throw new Error(`Provider "${slug}" not found`);
    const summary = await this.vault.setSecret(vaultRefKeyForProvider(slug), apiKey, actor);
    provider.lastStatus = 'disconnected';
    provider.lastError = null;
    provider.lastErrorCode = null;
    provider.updatedAt = new Date().toISOString();
    await this.persistProviderToDb(provider);
    return summary;
  }

  public async deleteProviderKey(slug: string, actor?: VaultAuditActor): Promise<boolean> {
    const provider = this.providers.get(slug);
    if (!provider) throw new Error(`Provider "${slug}" not found`);
    const deleted = await this.vault.deleteSecret(vaultRefKeyForProvider(slug), actor);
    const envFallback = Boolean(this.env.providerEnvKeys[slug]);
    provider.lastStatus = envFallback ? 'disconnected' : 'unconfigured';
    if (!envFallback) provider.isEnabled = false;
    provider.updatedAt = new Date().toISOString();
    await this.persistProviderToDb(provider);
    return deleted;
  }

  public async testConnection(slug: string, actor?: VaultAuditActor): Promise<{
    result: HealthCheckResult;
    provider: ProviderPublicRecord;
  }> {
    const { provider, adapter, keySource } = await this.getInitializedAdapter(slug);
    if (keySource === 'missing') {
      const checkedAt = new Date().toISOString();
      provider.lastStatus = 'unconfigured';
      provider.lastTestedAt = checkedAt;
      provider.lastError = 'API key is missing. Add a key in the Vault or environment variables.';
      provider.lastErrorCode = 'MISSING_API_KEY';
      return {
        result: {
          ok: false,
          latencyMs: 0,
          checkedAt,
          error: {
            code: 'MISSING_API_KEY',
            message: provider.lastError,
            providerSlug: slug,
            retryable: false,
          },
        },
        provider: (await this.toPublicRecord(slug))!,
      };
    }

    const result = await adapter.healthCheck();
    provider.lastTestedAt = result.checkedAt;
    provider.lastLatencyMs = result.latencyMs;
    if (result.ok) {
      provider.lastStatus = 'connected';
      provider.lastSuccessAt = result.checkedAt;
      provider.lastError = null;
      provider.lastErrorCode = null;
      this.getCircuitBreaker(slug).recordSuccess();
    } else {
      provider.lastStatus = 'error';
      provider.lastError = result.error?.message ?? 'Connection check failed';
      provider.lastErrorCode = result.error?.code ?? 'UPSTREAM_ERROR';
      this.getCircuitBreaker(slug).recordFailure();
    }
    provider.updatedAt = result.checkedAt;
    await this.persistProviderToDb(provider);

    await recordAuditEvent(this.dbManager, {
      actorUserId: actor?.userId && /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
      actorRole: actor?.role ?? null,
      eventType: 'provider.connection_tested',
      resourceType: 'ai_provider',
      resourceId: slug,
      outcome: result.ok ? 'allowed' : 'error',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
      details: { ok: result.ok, latencyMs: result.latencyMs, errorCode: result.error?.code ?? null },
    });

    return { result, provider: (await this.toPublicRecord(slug))! };
  }

  public async discoverAndMergeModels(slug: string, actor?: VaultAuditActor): Promise<{
    discoveredCount: number;
    models: ModelRegistryEntry[];
    supported: boolean;
  }> {
    const { provider, adapter } = await this.getInitializedAdapter(slug);
    if (!adapter.getCapabilities().modelDiscovery) {
      return {
        discoveredCount: 0,
        models: this.listModels(slug),
        supported: false,
      };
    }

    const discovered = await adapter.discoverModels();
    for (const m of discovered) {
      const existing = this.models.get(m.id);
      const merged: ModelRegistryEntry = {
        ...m,
        // Preserve admin-curated manual flags/pricing if already verified
        pricing: existing?.pricing.verified ? existing.pricing : m.pricing,
        routingPriority: existing?.routingPriority ?? m.routingPriority,
        isEnabled: existing?.isEnabled ?? true,
        isManual: false,
      };
      this.models.set(m.id, merged);
      await this.persistModelToDb(merged);
    }
    if (!provider.selectedModelId && discovered[0]) {
      provider.selectedModelId = discovered[0].modelId;
      await this.persistProviderToDb(provider);
    }

    await recordAuditEvent(this.dbManager, {
      actorUserId: actor?.userId && /^[0-9a-f-]{36}$/i.test(actor.userId) ? actor.userId : null,
      actorRole: actor?.role ?? null,
      eventType: 'provider.models_discovered',
      resourceType: 'ai_provider',
      resourceId: slug,
      outcome: 'allowed',
      ipAddress: actor?.ipAddress ?? null,
      requestId: actor?.requestId ?? null,
      details: { discoveredCount: discovered.length },
    });

    return {
      discoveredCount: discovered.length,
      models: this.listModels(slug),
      supported: true,
    };
  }

  public recordRuntimeSuccess(slug: string, latencyMs: number): void {
    const p = this.providers.get(slug);
    if (p) {
      p.lastStatus = 'connected';
      p.lastLatencyMs = latencyMs;
      p.lastSuccessAt = new Date().toISOString();
      p.lastError = null;
      p.lastErrorCode = null;
      p.updatedAt = p.lastSuccessAt;
    }
    this.getCircuitBreaker(slug).recordSuccess();
  }

  public recordRuntimeFailure(
    slug: string,
    errorCode: ProviderPublicRecord['health']['lastErrorCode'],
    message: string
  ): void {
    const p = this.providers.get(slug);
    if (p) {
      p.lastStatus = 'error';
      p.lastError = message.slice(0, 400);
      p.lastErrorCode = errorCode;
      p.updatedAt = new Date().toISOString();
    }
    this.getCircuitBreaker(slug).recordFailure();
  }
}
