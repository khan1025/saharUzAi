import crypto from 'crypto';
import { db } from '../../services/database';
import { connectorRegistry } from './ConnectorRegistry';
import { connectorRuntime } from './ConnectorSDK';
import type {
  IntegrationConfigurationRecord,
  IntegrationReceiptPrintLog,
  ReceiptDocumentType,
} from '../../types';

export class ReceiptOrchestrator {
  public resolvePrinterForRegister(
    branchId: string,
    registerId: string,
    receiptType: ReceiptDocumentType
  ): IntegrationConfigurationRecord | undefined {
    const regAssignments = db
      .getRegisterIntegrations(branchId, registerId)
      .filter((r) => r.enabled && r.provider_category === 'PRINTER');

    const matchingByType = regAssignments.find(
      (r) => !r.receipt_types || r.receipt_types.length === 0 || r.receipt_types.includes(receiptType)
    );
    const chosen = matchingByType || regAssignments.find((r) => r.is_default) || regAssignments[0];
    if (chosen) {
      const cfg = db.getIntegrationConfigurationById(chosen.configuration_id);
      if (cfg && cfg.enabled && cfg.branch_id === branchId) return cfg;
    }

    const branchPrinters = db
      .getIntegrationConfigurations(branchId)
      .filter((c) => c.enabled && c.provider_category === 'PRINTER');
    return branchPrinters[0];
  }

  public async printSingleDocument(params: {
    branchId: string;
    registerId: string;
    receiptType: ReceiptDocumentType;
    referenceId: string;
    payload: Record<string, unknown>;
    isDuplicate?: boolean;
    actor: { id: string; name: string; role: string };
  }): Promise<{
    ok: boolean;
    log: IntegrationReceiptPrintLog;
    error?: string;
  }> {
    const printerCfg = this.resolvePrinterForRegister(
      params.branchId,
      params.registerId,
      params.receiptType
    );

    const existingDupCount = db
      .getIntegrationReceiptPrintLogs(params.branchId, 500)
      .filter(
        (l) => l.reference_id === params.referenceId && l.receipt_type === params.receiptType
      ).length;

    const printerName =
      String(printerCfg?.config_values?.printer_name || printerCfg?.display_name || '') ||
      'Default Register Printer (Queue)';

    let ok = true;
    let errorMessage: string | null = null;

    if (printerCfg) {
      const adapter = connectorRegistry.getAdapter(printerCfg.connector_id);
      if (adapter?.printReceipt) {
        try {
          const res = await connectorRuntime.execute({
            adapter,
            operation: 'PRINT_RECEIPT',
            ctx: {
              branchId: params.branchId,
              configuration: printerCfg,
              credentials: {},
              environment: printerCfg.environment,
            },
            sanitizedInput: {
              receiptType: params.receiptType,
              referenceId: params.referenceId,
              isDuplicate: Boolean(params.isDuplicate),
            },
            fn: () =>
              adapter.printReceipt!(
                {
                  branchId: params.branchId,
                  configuration: printerCfg,
                  credentials: {},
                  environment: printerCfg.environment,
                },
                {
                  receiptType: params.receiptType,
                  referenceId: params.referenceId,
                  payload: params.payload,
                }
              ),
          });
          if (!res.ok) {
            ok = false;
            errorMessage = res.errorMessage || 'Printer javob bermadi.';
          }
        } catch (err: any) {
          ok = false;
          errorMessage = err?.message || 'Printer xatosi.';
        }
      }
    }

    const log: IntegrationReceiptPrintLog = {
      id: `rprt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      branch_id: params.branchId,
      register_id: params.registerId,
      printer_config_id: printerCfg?.id || null,
      printer_name: printerName,
      receipt_type: params.receiptType,
      reference_id: params.referenceId,
      is_duplicate: Boolean(params.isDuplicate),
      duplicate_count: params.isDuplicate ? existingDupCount : 0,
      status: ok ? 'SENT' : 'FAILED',
      error_message: errorMessage,
      created_by: params.actor.name,
      created_at: new Date().toISOString(),
    };
    db.addIntegrationReceiptPrintLog(log);

    if (params.isDuplicate) {
      db.addIntegrationAuditLog({
        id: `iaud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        branch_id: params.branchId,
        actor_id: params.actor.id,
        actor_name: params.actor.name,
        actor_role: params.actor.role,
        action: 'RECEIPT_DUPLICATED',
        entity_type: 'receipt_print',
        entity_id: log.id,
        summary: `Dublikat chek (${params.receiptType}) qayta chop etildi (#${log.duplicate_count}) — fiskal operatsiya takrorlanmadi.`,
        metadata: {
          reference_id: params.referenceId,
          register_id: params.registerId,
          printer_name: printerName,
        },
        created_at: new Date().toISOString(),
      });
    }

    return { ok, log, error: errorMessage || undefined };
  }

  public async printSaleDocuments(params: {
    branchId: string;
    registerId: string;
    saleReferenceId: string;
    bankSlipPayload?: Record<string, unknown> | null;
    fiscalReceiptPayload?: Record<string, unknown> | null;
    saleReceiptPayload?: Record<string, unknown> | null;
    actor: { id: string; name: string; role: string };
  }): Promise<{
    logs: IntegrationReceiptPrintLog[];
    warnings: string[];
  }> {
    const settings = db.getIntegrationSettings();
    const logs: IntegrationReceiptPrintLog[] = [];
    const warnings: string[] = [];

    if (params.bankSlipPayload && settings.auto_print_bank_slip) {
      const r = await this.printSingleDocument({
        branchId: params.branchId,
        registerId: params.registerId,
        receiptType: 'BANK_TERMINAL_RECEIPT',
        referenceId: params.saleReferenceId,
        payload: params.bankSlipPayload,
        actor: params.actor,
      });
      logs.push(r.log);
      if (!r.ok && r.error) warnings.push(`Bank cheki: ${r.error}`);
    }

    if (params.fiscalReceiptPayload && settings.auto_print_fiscal_receipt) {
      const r = await this.printSingleDocument({
        branchId: params.branchId,
        registerId: params.registerId,
        receiptType: 'FISCAL_RECEIPT',
        referenceId: params.saleReferenceId,
        payload: params.fiscalReceiptPayload,
        actor: params.actor,
      });
      logs.push(r.log);
      if (!r.ok && r.error) warnings.push(`Fiskal chek: ${r.error}`);
    }

    if (params.saleReceiptPayload && settings.auto_print_sale_receipt) {
      const r = await this.printSingleDocument({
        branchId: params.branchId,
        registerId: params.registerId,
        receiptType: 'SAHAR_SALE_RECEIPT',
        referenceId: params.saleReferenceId,
        payload: params.saleReceiptPayload,
        actor: params.actor,
      });
      logs.push(r.log);
      if (!r.ok && r.error) warnings.push(`SAHAR savdo cheki: ${r.error}`);
    }

    return { logs, warnings };
  }
}

export const receiptOrchestrator = new ReceiptOrchestrator();
