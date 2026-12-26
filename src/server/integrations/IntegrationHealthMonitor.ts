import crypto from 'crypto';
import { db } from '../../services/database';
import { connectorRegistry } from './ConnectorRegistry';
import { credentialVault } from './CredentialVault';
import type { IntegrationConfigurationRecord, IntegrationHealthStatus } from '../../types';

export class IntegrationHealthMonitor {
  public async checkConfigurationHealth(params: {
    configurationId: string;
    actor?: { id: string; name: string; role: string };
  }): Promise<{
    success: boolean;
    status: IntegrationHealthStatus;
    latencyMs: number;
    message: string;
    configuration?: IntegrationConfigurationRecord;
  }> {
    const cfg = db.getIntegrationConfigurationById(params.configurationId);
    if (!cfg) {
      return {
        success: false,
        status: 'OFFLINE',
        latencyMs: 0,
        message: 'Konfiguratsiya topilmadi.',
      };
    }

    if (!cfg.enabled) {
      const updated = db.upsertIntegrationConfiguration({
        ...cfg,
        health_status: 'DISABLED',
        last_health_check_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      return {
        success: false,
        status: 'DISABLED',
        latencyMs: 1,
        message: 'Integratsiya administrator tomonidan o‘chirilgan.',
        configuration: updated,
      };
    }

    const adapter = connectorRegistry.getAdapter(cfg.connector_id);
    if (!adapter) {
      return {
        success: false,
        status: 'OFFLINE',
        latencyMs: 1,
        message: `Connector (${cfg.connector_id}) registry da topilmadi.`,
      };
    }

    const creds = credentialVault.decryptForServerRuntime(cfg.id);
    const res = await adapter.testConnection({
      branchId: cfg.branch_id,
      configuration: cfg,
      credentials: creds,
      environment: cfg.environment,
    });

    const now = new Date().toISOString();
    const updated = db.upsertIntegrationConfiguration({
      ...cfg,
      health_status: res.status,
      last_health_check_at: now,
      last_successful_connection_at: res.ok ? now : cfg.last_successful_connection_at,
      last_error: res.ok ? null : res.message,
      response_time_ms: res.latencyMs,
      updated_at: now,
    });

    db.addIntegrationHealthLog({
      id: `ihlt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: cfg.branch_id,
      configuration_id: cfg.id,
      connector_id: cfg.connector_id,
      status: res.status,
      response_time_ms: res.latencyMs,
      message: res.message,
      error_code: res.errorCode || null,
      checked_at: now,
    });

    if (params.actor) {
      db.addIntegrationAuditLog({
        id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: cfg.branch_id,
        actor_id: params.actor.id,
        actor_name: params.actor.name,
        actor_role: params.actor.role,
        action: 'CONNECTION_TESTED',
        entity_type: 'integration_configuration',
        entity_id: cfg.id,
        summary: `${cfg.display_name} ulanish testi: ${res.status} (${res.latencyMs}ms)`,
        created_at: now,
      });
    }

    return {
      success: res.ok,
      status: res.status,
      latencyMs: res.latencyMs,
      message: res.message,
      configuration: updated,
    };
  }

  public getHealthDashboard(branchId?: string): {
    total_configurations: number;
    status_counts: Record<IntegrationHealthStatus, number>;
    avg_latency_ms: number;
    alerts: Array<{ severity: 'CRITICAL' | 'WARNING' | 'INFO'; title: string; detail: string; configuration_id?: string }>;
    recent_logs: ReturnType<typeof db.getIntegrationHealthLogs>;
  } {
    const configs = db.getIntegrationConfigurations(branchId);
    const status_counts: Record<IntegrationHealthStatus, number> = {
      ONLINE: 0,
      OFFLINE: 0,
      DEGRADED: 0,
      UNVERIFIED: 0,
      CONFIGURATION_REQUIRED: 0,
      AUTH_FAILED: 0,
      SDK_REQUIRED: 0,
      DISABLED: 0,
    };

    let latencySum = 0;
    let latencyCount = 0;
    const alerts: Array<{ severity: 'CRITICAL' | 'WARNING' | 'INFO'; title: string; detail: string; configuration_id?: string }> = [];

    for (const c of configs) {
      status_counts[c.health_status] = (status_counts[c.health_status] || 0) + 1;
      if (typeof c.response_time_ms === 'number') {
        latencySum += c.response_time_ms;
        latencyCount++;
      }
      if (c.enabled && (c.health_status === 'OFFLINE' || c.health_status === 'AUTH_FAILED')) {
        alerts.push({
          severity: 'CRITICAL',
          title: `${c.display_name} — ${c.health_status}`,
          detail: c.last_error || 'Ulanish uzilgan yoki autentifikatsiya xatosi.',
          configuration_id: c.id,
        });
      } else if (c.enabled && c.health_status === 'SDK_REQUIRED') {
        alerts.push({
          severity: 'WARNING',
          title: `${c.display_name} — SDK_REQUIRED`,
          detail: 'Rasmiy bank/OFD SDK yoki sertifikat ulanmagan (ADAPTER_INTERFACE_ONLY).',
          configuration_id: c.id,
        });
      } else if (c.enabled && c.health_status === 'CONFIGURATION_REQUIRED') {
        alerts.push({
          severity: 'WARNING',
          title: `${c.display_name} — Sozlash chala`,
          detail: c.last_error || 'Majburiy maydonlar to‘ldirilmagan.',
          configuration_id: c.id,
        });
      }
    }

    const creds = db.getIntegrationCredentials(branchId);
    const soonThreshold = Date.now() + 14 * 24 * 60 * 60 * 1000;
    for (const cr of creds) {
      if (cr.expires_at && Date.parse(cr.expires_at) <= soonThreshold) {
        alerts.push({
          severity: 'WARNING',
          title: `Kalit muddati yaqinlashmoqda (${cr.provider_id})`,
          detail: `Tugash sanasi: ${cr.expires_at}`,
          configuration_id: cr.configuration_id,
        });
      }
    }

    const failedFiscal = db
      .getFiscalTransactions(branchId)
      .filter((f) => f.status === 'FISCAL_RETRY_REQUIRED' || f.status === 'FISCAL_FAILED').length;
    if (failedFiscal > 0) {
      alerts.push({
        severity: 'CRITICAL',
        title: `${failedFiscal} ta fiskal chek navbatda`,
        detail: 'To‘lov qabul qilingan, ammo fiskal chek qayta yuborilishi (retry) kerak.',
      });
    }

    const deadWebhooks = db
      .getWebhookEventsQueue(branchId, 'DEAD_LETTER').length;
    if (deadWebhooks > 0) {
      alerts.push({
        severity: 'WARNING',
        title: `${deadWebhooks} ta webhook Dead Letter Queue da`,
        detail: 'Qayta urinishlar tugagan webhook hodisalari mavjud.',
      });
    }

    return {
      total_configurations: configs.length,
      status_counts,
      avg_latency_ms: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
      alerts,
      recent_logs: db.getIntegrationHealthLogs(branchId, 50),
    };
  }
}

export const integrationHealthMonitor = new IntegrationHealthMonitor();
