import crypto from 'crypto';
import { db } from '../../services/database';
import { connectorRegistry } from './ConnectorRegistry';
import { connectorRuntime } from './ConnectorSDK';
import { credentialVault, sanitizeForLog } from './CredentialVault';
import type {
  IntegrationConfigurationRecord,
  IntegrationWebhookRecord,
  UniversalPaymentStatus,
  WebhookEventQueueRecord,
} from '../../types';

export class WebhookManager {
  public ensureWebhookForConfiguration(cfg: IntegrationConfigurationRecord): IntegrationWebhookRecord | undefined {
    const adapter = connectorRegistry.getAdapter(cfg.connector_id);
    if (!adapter || (!adapter.manifest.webhook_support && !adapter.manifest.callback_support)) {
      return undefined;
    }
    const existing = db
      .getIntegrationWebhooks(cfg.branch_id)
      .find((w) => w.configuration_id === cfg.id);
    const algMap: Record<string, IntegrationWebhookRecord['signature_algorithm']> = {
      MD5_SIGNATURE: 'MD5',
      BASIC_AUTH: 'BASIC_AUTH',
      HMAC_SHA256: 'HMAC_SHA256',
      API_KEY: 'HEADER_SECRET',
      SECRET_KEY: 'HEADER_SECRET',
    };
    const now = new Date().toISOString();
    const rec: IntegrationWebhookRecord = {
      id: existing?.id || `whk_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: cfg.branch_id,
      configuration_id: cfg.id,
      provider_id: cfg.provider_id,
      connector_id: cfg.connector_id,
      endpoint_path: `/api/integration-center/webhooks/${cfg.provider_id}/${cfg.branch_id}`,
      signature_algorithm: algMap[adapter.manifest.authentication_type] || 'HMAC_SHA256',
      secret_credential_id: cfg.credential_id || null,
      event_types: ['payment.paid', 'payment.declined', 'payment.cancelled', 'payment.refunded'],
      enabled: cfg.enabled,
      retry_policy: existing?.retry_policy || { max_retries: 3, backoff_seconds: 30 },
      last_event_at: existing?.last_event_at || null,
      last_response_code: existing?.last_response_code || null,
      error_count: existing?.error_count || 0,
      created_at: existing?.created_at || now,
      updated_at: now,
    };
    return db.upsertIntegrationWebhook(rec);
  }

  public async verifyAndProcessWebhook(params: {
    providerId: string;
    branchId: string;
    configurationId?: string;
    headers: Record<string, string | undefined>;
    body: Record<string, unknown>;
    rawBody?: string;
  }): Promise<{
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    idempotentHit?: boolean;
    eventRecord?: WebhookEventQueueRecord;
  }> {
    const settings = db.getIntegrationSettings();
    const configs = db
      .getIntegrationConfigurations(params.branchId)
      .filter((c) => c.provider_id === params.providerId && c.enabled);
    const cfg = params.configurationId
      ? configs.find((c) => c.id === params.configurationId)
      : configs[0];

    if (!cfg) {
      return {
        success: false,
        statusCode: 404,
        code: 'WEBHOOK_CONFIGURATION_NOT_FOUND',
        error: 'Ushbu filial va provayder uchun faol webhook konfiguratsiyasi topilmadi.',
      };
    }

    const webhookRec = this.ensureWebhookForConfiguration(cfg);
    const adapter = connectorRegistry.getAdapter(cfg.connector_id);
    if (!adapter || !adapter.verifyWebhook) {
      return {
        success: false,
        statusCode: 400,
        code: 'WEBHOOK_UNSUPPORTED',
        error: 'Connector webhook tekshiruvini qo‘llab-quvvatlamaydi.',
      };
    }

    // Timestamp Replay Protection
    const headersLower = Object.fromEntries(
      Object.entries(params.headers || {}).map(([k, v]) => [k.toLowerCase(), v])
    );
    const tsRaw =
      headersLower['x-webhook-timestamp'] ||
      headersLower['x-timestamp'] ||
      params.body.timestamp ||
      params.body.sign_time;
    let timestampVerified = true;
    if (tsRaw !== undefined && tsRaw !== null && String(tsRaw).trim() !== '') {
      const parsedMs =
        typeof tsRaw === 'number'
          ? tsRaw < 1e12
            ? tsRaw * 1000
            : tsRaw
          : /^\d+$/.test(String(tsRaw))
          ? Number(tsRaw) < 1e12
            ? Number(tsRaw) * 1000
            : Number(tsRaw)
          : Date.parse(String(tsRaw));
      if (!Number.isFinite(parsedMs)) {
        timestampVerified = false;
      } else {
        const diffSec = Math.abs(Date.now() - parsedMs) / 1000;
        if (diffSec > settings.webhook_replay_window_seconds) {
          timestampVerified = false;
        }
      }
    }

    const rawEventId = String(
      params.body.event_id || params.body.id || headersLower['x-event-id'] || ''
    ).trim();
    const idempotencyKey = rawEventId ? `${params.providerId}:${params.branchId}:${rawEventId}` : '';

    if (!timestampVerified) {
      const rejectedRec: WebhookEventQueueRecord = {
        id: `wevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        webhook_id: webhookRec?.id || cfg.id,
        branch_id: cfg.branch_id,
        provider_id: cfg.provider_id,
        event_id: rawEventId || `expired_${Date.now()}`,
        idempotency_key: idempotencyKey || `expired_${Date.now()}`,
        event_type: String(params.body.event_type || 'payment.callback'),
        signature_verified: false,
        timestamp_verified: false,
        status: 'REJECTED',
        attempts: 1,
        last_error: 'Webhook vaqt belgisi replay oynasidan tashqarida (replay protection).',
        sanitized_payload: sanitizeForLog(params.body),
        received_at: new Date().toISOString(),
      };
      db.upsertWebhookEventQueue(rejectedRec);
      db.addIntegrationAuditLog({
        id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: cfg.branch_id,
        actor_id: 'webhook_gateway',
        actor_name: `${cfg.provider_id} Webhook`,
        actor_role: 'SYSTEM',
        action: 'WEBHOOK_REJECTED',
        entity_type: 'webhook_event',
        entity_id: rejectedRec.id,
        summary: 'Eskirgan webhook vaqt belgisi sababli replay himoyasi ishga tushdi.',
        created_at: new Date().toISOString(),
      });
      return {
        success: false,
        statusCode: 401,
        code: 'WEBHOOK_TIMESTAMP_EXPIRED',
        error: rejectedRec.last_error!,
        eventRecord: rejectedRec,
      };
    }

    // Event Deduplication / Idempotency check
    if (idempotencyKey) {
      const existingEvt = db
        .getWebhookEventsQueue(cfg.branch_id)
        .find((e) => e.idempotency_key === idempotencyKey && e.status === 'PROCESSED');
      if (existingEvt) {
        return {
          success: true,
          statusCode: 200,
          idempotentHit: true,
          eventRecord: existingEvt,
        };
      }
    }

    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const verifyRes = await connectorRuntime.execute({
      adapter,
      operation: 'VERIFY_WEBHOOK',
      ctx: {
        branchId: cfg.branch_id,
        configuration: cfg,
        credentials: creds,
        environment: cfg.environment,
      },
      sanitizedInput: { eventId: rawEventId || 'auto', providerId: cfg.provider_id },
      fn: () =>
        adapter.verifyWebhook!(
          {
            branchId: cfg.branch_id,
            configuration: cfg,
            credentials: creds,
            environment: cfg.environment,
          },
          {
            headers: params.headers,
            body: params.body,
            rawBody: params.rawBody,
          }
        ),
    });

    if (!verifyRes.verified) {
      const rejectedRec: WebhookEventQueueRecord = {
        id: `wevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        webhook_id: webhookRec?.id || cfg.id,
        branch_id: cfg.branch_id,
        provider_id: cfg.provider_id,
        event_id: verifyRes.eventId,
        idempotency_key: idempotencyKey || `${params.providerId}:${verifyRes.eventId}`,
        event_type: verifyRes.eventType,
        signature_verified: false,
        timestamp_verified: true,
        status: 'REJECTED',
        attempts: 1,
        last_error: verifyRes.errorMessage || 'Signature mismatch',
        sanitized_payload: sanitizeForLog(params.body),
        received_at: new Date().toISOString(),
      };
      db.upsertWebhookEventQueue(rejectedRec);
      if (webhookRec) {
        db.upsertIntegrationWebhook({
          ...webhookRec,
          last_event_at: new Date().toISOString(),
          last_response_code: 401,
          error_count: webhookRec.error_count + 1,
          updated_at: new Date().toISOString(),
        });
      }
      db.addIntegrationAuditLog({
        id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: cfg.branch_id,
        actor_id: 'webhook_gateway',
        actor_name: `${cfg.provider_id} Webhook`,
        actor_role: 'SYSTEM',
        action: 'WEBHOOK_REJECTED',
        entity_type: 'webhook_event',
        entity_id: rejectedRec.id,
        summary: `Webhook imzosi rad etildi: ${verifyRes.errorCode || 'SIGNATURE_ERROR'}`,
        created_at: new Date().toISOString(),
      });
      return {
        success: false,
        statusCode: 401,
        code: verifyRes.errorCode || 'WEBHOOK_SIGNATURE_INVALID',
        error: verifyRes.errorMessage || 'Webhook imzosi noto‘g‘ri.',
        eventRecord: rejectedRec,
      };
    }

    // Verified signature: find transaction belonging strictly to this branch
    const branchTxs = db.getUniversalPaymentTransactions(cfg.branch_id);
    const matchedTx = branchTxs.find(
      (t) =>
        (verifyRes.saharTransactionId && t.transaction_id === verifyRes.saharTransactionId) ||
        (verifyRes.providerTransactionId && t.provider_transaction_id === verifyRes.providerTransactionId)
    );

    if (!matchedTx) {
      const queuedRec: WebhookEventQueueRecord = {
        id: `wevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        webhook_id: webhookRec?.id || cfg.id,
        branch_id: cfg.branch_id,
        provider_id: cfg.provider_id,
        event_id: verifyRes.eventId,
        idempotency_key: idempotencyKey || `${params.providerId}:${verifyRes.eventId}`,
        event_type: verifyRes.eventType,
        signature_verified: true,
        timestamp_verified: true,
        status: 'RETRY_QUEUED',
        attempts: 1,
        last_error: 'Mos tranzaksiya topilmadi — qayta urinish navbatiga qo‘shildi.',
        sanitized_payload: sanitizeForLog(params.body),
        received_at: new Date().toISOString(),
      };
      db.upsertWebhookEventQueue(queuedRec);
      return {
        success: false,
        statusCode: 202,
        code: 'WEBHOOK_RETRY_QUEUED',
        error: queuedRec.last_error!,
        eventRecord: queuedRec,
      };
    }

    // Amount tamper check
    if (
      typeof verifyRes.amount === 'number' &&
      verifyRes.amount > 0 &&
      Math.abs(verifyRes.amount - matchedTx.amount) > 0.01
    ) {
      const rejectedAmt: WebhookEventQueueRecord = {
        id: `wevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        webhook_id: webhookRec?.id || cfg.id,
        branch_id: cfg.branch_id,
        provider_id: cfg.provider_id,
        event_id: verifyRes.eventId,
        idempotency_key: idempotencyKey || `${params.providerId}:${verifyRes.eventId}`,
        event_type: verifyRes.eventType,
        signature_verified: true,
        timestamp_verified: true,
        status: 'REJECTED',
        attempts: 1,
        last_error: `Summa mos emas (kutilgan: ${matchedTx.amount}, webhook: ${verifyRes.amount})`,
        sanitized_payload: sanitizeForLog(params.body),
        received_at: new Date().toISOString(),
      };
      db.upsertWebhookEventQueue(rejectedAmt);
      return {
        success: false,
        statusCode: 409,
        code: 'WEBHOOK_AMOUNT_MISMATCH',
        error: rejectedAmt.last_error!,
        eventRecord: rejectedAmt,
      };
    }

    const prevStatus = matchedTx.status;
    const nextStatus: UniversalPaymentStatus = verifyRes.targetStatus || 'PAID';
    const updatedTx = db.upsertUniversalPaymentTransaction({
      ...matchedTx,
      status: nextStatus,
      provider_transaction_id: verifyRes.providerTransactionId || matchedTx.provider_transaction_id,
      paid_at: nextStatus === 'PAID' ? matchedTx.paid_at || new Date().toISOString() : matchedTx.paid_at,
      updated_at: new Date().toISOString(),
    });

    db.addPaymentEvent({
      id: `pevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      transaction_id: updatedTx.transaction_id,
      branch_id: updatedTx.branch_id,
      event_type: 'WEBHOOK_VERIFIED_UPDATE',
      from_status: prevStatus,
      to_status: nextStatus,
      message: `${cfg.provider_id} server webhook tasdiqladi (${verifyRes.eventType})`,
      actor: 'webhook_gateway',
      created_at: new Date().toISOString(),
    });

    const processedRec: WebhookEventQueueRecord = {
      id: `wevt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      webhook_id: webhookRec?.id || cfg.id,
      branch_id: cfg.branch_id,
      provider_id: cfg.provider_id,
      event_id: verifyRes.eventId,
      idempotency_key: idempotencyKey || `${params.providerId}:${verifyRes.eventId}`,
      event_type: verifyRes.eventType,
      signature_verified: true,
      timestamp_verified: true,
      status: 'PROCESSED',
      attempts: 1,
      sanitized_payload: sanitizeForLog(params.body),
      received_at: new Date().toISOString(),
      processed_at: new Date().toISOString(),
    };
    db.upsertWebhookEventQueue(processedRec);

    if (webhookRec) {
      db.upsertIntegrationWebhook({
        ...webhookRec,
        last_event_at: new Date().toISOString(),
        last_response_code: 200,
        updated_at: new Date().toISOString(),
      });
    }

    db.addIntegrationAuditLog({
      id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: cfg.branch_id,
      actor_id: 'webhook_gateway',
      actor_name: `${cfg.provider_id} Webhook`,
      actor_role: 'SYSTEM',
      action: 'WEBHOOK_VERIFIED',
      entity_type: 'webhook_event',
      entity_id: processedRec.id,
      summary: `Webhook tasdiqlandi va ${updatedTx.transaction_id} holati ${nextStatus} ga o‘zgardi.`,
      created_at: new Date().toISOString(),
    });

    return {
      success: true,
      statusCode: 200,
      eventRecord: processedRec,
    };
  }

  public retryQueuedEvent(params: {
    eventRecordId: string;
    branchId: string;
    actor: { id: string; name: string; role: string };
  }): {
    success: boolean;
    statusCode: number;
    eventRecord?: WebhookEventQueueRecord;
    error?: string;
  } {
    const evt = db.getWebhookEventsQueue('ALL').find((e) => e.id === params.eventRecordId);
    if (!evt) {
      return { success: false, statusCode: 404, error: 'Webhook hodisasi topilmadi.' };
    }
    if (evt.branch_id !== params.branchId && params.actor.role !== 'SUPER_ADMIN') {
      return { success: false, statusCode: 403, error: 'Boshqa filial webhookini qayta ishlatish taqiqlanadi.' };
    }
    const webhook = db.getIntegrationWebhooks(evt.branch_id).find((w) => w.id === evt.webhook_id);
    const maxRetries = webhook?.retry_policy?.max_retries ?? 3;
    const nextAttempts = evt.attempts + 1;

    const payloadTxId = evt.sanitized_payload?.transaction_id
      ? String(evt.sanitized_payload.transaction_id)
      : '';
    const tx = payloadTxId ? db.getUniversalPaymentTransactionById(payloadTxId) : undefined;

    if (tx && tx.branch_id === evt.branch_id) {
      db.upsertUniversalPaymentTransaction({
        ...tx,
        status: 'PAID',
        paid_at: tx.paid_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      const updated = db.upsertWebhookEventQueue({
        ...evt,
        attempts: nextAttempts,
        status: 'PROCESSED',
        last_error: null,
        processed_at: new Date().toISOString(),
      });
      db.addIntegrationAuditLog({
        id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: evt.branch_id,
        actor_id: params.actor.id,
        actor_name: params.actor.name,
        actor_role: params.actor.role,
        action: 'WEBHOOK_RETRIED',
        entity_type: 'webhook_event',
        entity_id: updated.id,
        summary: `Webhook qayta ishlandi (#${nextAttempts}) -> PROCESSED`,
        created_at: new Date().toISOString(),
      });
      return { success: true, statusCode: 200, eventRecord: updated };
    }

    const nextStatus: WebhookEventQueueRecord['status'] =
      nextAttempts >= maxRetries ? 'DEAD_LETTER' : 'RETRY_QUEUED';
    const updated = db.upsertWebhookEventQueue({
      ...evt,
      attempts: nextAttempts,
      status: nextStatus,
      last_error:
        nextStatus === 'DEAD_LETTER'
          ? `Maksimal urinishlar (${maxRetries}) tugadi — Dead Letter Queue ga o‘tkazildi.`
          : evt.last_error,
    });
    return {
      success: false,
      statusCode: 202,
      eventRecord: updated,
      error: updated.last_error || undefined,
    };
  }
}

export const webhookManager = new WebhookManager();
