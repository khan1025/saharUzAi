import { db } from '../services/database';
import type {
  HardwareCommandJob,
  HardwareDevice,
  HardwareDeviceCategory,
  HardwareIntegrationMaturity,
  HardwareTransportType,
} from '../types';

export const SUPPORTED_HARDWARE_CATEGORIES: Array<{
  category: HardwareDeviceCategory;
  labelUz: string;
  supportedTransports: HardwareTransportType[];
  defaultMaturity: HardwareIntegrationMaturity;
}> = [
  {
    category: 'RECEIPT_PRINTER',
    labelUz: 'Chek printer (ESC/POS 58mm/80mm)',
    supportedTransports: ['USB', 'TCP_IP_LAN', 'COM_RS232', 'WIFI', 'BLE'],
    defaultMaturity: 'LOCAL_AGENT_READY',
  },
  {
    category: 'LABEL_PRINTER',
    labelUz: 'Narx va shtrix-kod etiketka printeri (TSPL/ZPL)',
    supportedTransports: ['USB', 'TCP_IP_LAN', 'COM_RS232'],
    defaultMaturity: 'LOCAL_AGENT_READY',
  },
  {
    category: 'BARCODE_SCANNER',
    labelUz: 'Shtrix-kod skaner (USB HID / COM)',
    supportedTransports: ['USB_HID', 'USB', 'COM_RS232', 'BLE'],
    defaultMaturity: 'LOCAL_AGENT_READY',
  },
  {
    category: 'WEIGHING_SCALE',
    labelUz: 'Elektron tarozi (CAS / Massa-K / Shtrih)',
    supportedTransports: ['COM_RS232', 'TCP_IP_LAN', 'USB'],
    defaultMaturity: 'ADAPTER_INTERFACE_ONLY',
  },
  {
    category: 'FISCAL_REGISTER',
    labelUz: 'Fiskal registrator / OFD modul',
    supportedTransports: ['USB', 'COM_RS232', 'TCP_IP_LAN'],
    defaultMaturity: 'ADAPTER_INTERFACE_ONLY',
  },
  {
    category: 'BANK_PAYMENT_TERMINAL',
    labelUz: 'Bank POS terminali (UzCard / Humo ECR)',
    supportedTransports: ['COM_RS232', 'USB', 'TCP_IP_LAN', 'WIFI'],
    defaultMaturity: 'ADAPTER_INTERFACE_ONLY',
  },
  {
    category: 'CASH_DRAWER',
    labelUz: 'Pul tortmasi (RJ11 / ESC-POS Kick)',
    supportedTransports: ['USB', 'COM_RS232', 'TCP_IP_LAN'],
    defaultMaturity: 'LOCAL_AGENT_READY',
  },
  {
    category: 'CUSTOMER_DISPLAY',
    labelUz: 'Mijoz displeyi (VFD / LCD Pole Display)',
    supportedTransports: ['COM_RS232', 'USB'],
    defaultMaturity: 'ADAPTER_INTERFACE_ONLY',
  },
  {
    category: 'RFID_READER',
    labelUz: 'RFID / Karta o‘quvchi',
    supportedTransports: ['USB_HID', 'COM_RS232', 'BLE'],
    defaultMaturity: 'ADAPTER_INTERFACE_ONLY',
  },
];

export const SUPPORTED_HARDWARE_TRANSPORTS: HardwareTransportType[] = [
  'USB',
  'USB_HID',
  'COM_RS232',
  'TCP_IP_LAN',
  'WIFI',
  'BLE',
];

export function validateTransportConfig(
  transport: HardwareTransportType,
  address?: string,
  port?: number,
  baudRate?: number
): { valid: boolean; error?: string } {
  if (!SUPPORTED_HARDWARE_TRANSPORTS.includes(transport)) {
    return { valid: false, error: `Qo‘llab-quvvatlanmaydigan ulanish turi: ${transport}` };
  }
  if ((transport === 'TCP_IP_LAN' || transport === 'WIFI') && address) {
    if (port !== undefined && (!Number.isFinite(Number(port)) || Number(port) <= 0 || Number(port) > 65535)) {
      return { valid: false, error: 'TCP/IP port 1..65535 oralig‘ida bo‘lishi kerak' };
    }
  }
  if (transport === 'COM_RS232' && baudRate !== undefined) {
    if (!Number.isFinite(Number(baudRate)) || Number(baudRate) < 1200) {
      return { valid: false, error: 'COM port baud_rate kamida 1200 bo‘lishi kerak' };
    }
  }
  return { valid: true };
}

export class HardwarePlatform {
  private agentHeartbeats = new Map<
    string,
    { agent_id: string; branch_id: string; platform: string; hostname?: string; last_seen_at: string; version?: string }
  >();

  public registerDevice(input: {
    id?: string;
    branch_id: string;
    register_id?: string | null;
    name: string;
    category: HardwareDeviceCategory;
    transport: HardwareTransportType;
    vendor?: string;
    model?: string;
    adapter_id?: string;
    address?: string;
    port?: number;
    baud_rate?: number;
    metadata?: Record<string, string | number | boolean | null>;
  }): { success: boolean; statusCode: number; error?: string; device?: HardwareDevice } {
    const cleanName = String(input.name || '').trim();
    if (cleanName.length < 2) {
      return { success: false, statusCode: 400, error: 'Qurilma nomi kamida 2 ta belgi bo‘lishi shart' };
    }
    const catMeta = SUPPORTED_HARDWARE_CATEGORIES.find((c) => c.category === input.category);
    if (!catMeta) {
      return { success: false, statusCode: 400, error: `Noma’lum qurilma turi: ${input.category}` };
    }
    const transportCheck = validateTransportConfig(input.transport, input.address, input.port, input.baud_rate);
    if (!transportCheck.valid) {
      return { success: false, statusCode: 400, error: transportCheck.error };
    }

    if (input.register_id) {
      const reg = db.getCashRegisterById(input.register_id);
      if (reg && reg.branch_id !== input.branch_id) {
        return {
          success: false,
          statusCode: 403,
          error: 'Qurilmani boshqa filial kassasiga bog‘lash taqiqlangan (403).',
        };
      }
    }

    const now = new Date().toISOString();
    const id = input.id ? String(input.id).trim() : `hw-${input.branch_id}-${Date.now().toString(36)}`;
    const existing = db.getHardwareDeviceById(id);
    if (existing && existing.branch_id !== input.branch_id) {
      return { success: false, statusCode: 403, error: 'Boshqa filial qurilmasini tahrirlash taqiqlangan' };
    }

    const device: HardwareDevice = {
      id,
      branch_id: input.branch_id,
      register_id: input.register_id ?? existing?.register_id ?? null,
      name: cleanName,
      category: input.category,
      transport: input.transport,
      vendor: input.vendor?.trim(),
      model: input.model?.trim(),
      adapter_id: input.adapter_id?.trim() || `${input.category.toLowerCase()}-${input.transport.toLowerCase()}`,
      integration_maturity: existing?.integration_maturity || catMeta.defaultMaturity,
      address: input.address?.trim(),
      port: input.port !== undefined ? Number(input.port) : existing?.port,
      baud_rate: input.baud_rate !== undefined ? Number(input.baud_rate) : existing?.baud_rate,
      status: existing?.status || 'UNVERIFIED',
      last_seen_at: existing?.last_seen_at || null,
      last_error: existing?.last_error || null,
      metadata: input.metadata || existing?.metadata,
      created_at: existing?.created_at || now,
      updated_at: now,
    };

    const saved = db.upsertHardwareDevice(device);
    return { success: true, statusCode: 200, device: saved };
  }

  public enqueueCommand(params: {
    branchId: string;
    deviceId: string;
    commandType: string;
    payload?: Record<string, any>;
    idempotencyKey?: string;
    actor?: { id?: string; name?: string };
  }): {
    success: boolean;
    statusCode: number;
    code?: string;
    error?: string;
    idempotentHit?: boolean;
    job?: HardwareCommandJob;
  } {
    const device = db.getHardwareDeviceById(params.deviceId);
    if (!device) {
      return { success: false, statusCode: 404, code: 'DEVICE_NOT_FOUND', error: 'Qurilma topilmadi' };
    }
    if (device.branch_id !== params.branchId) {
      return {
        success: false,
        statusCode: 403,
        code: 'BRANCH_ACCESS_DENIED',
        error: 'Boshqa filial qurilmasiga buyruq yuborish taqiqlangan (403).',
      };
    }

    if (params.idempotencyKey) {
      const existing = db
        .getHardwareCommandQueue({ branchId: params.branchId, deviceId: device.id })
        .find((j) => j.idempotency_key === params.idempotencyKey);
      if (existing) {
        return { success: true, statusCode: 200, idempotentHit: true, job: existing };
      }
    }

    const now = new Date().toISOString();
    const job: HardwareCommandJob = {
      id: `hwcmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      branch_id: device.branch_id,
      register_id: device.register_id || null,
      device_id: device.id,
      category: device.category,
      command_type: String(params.commandType || 'HEALTH_PING').trim().toUpperCase(),
      payload: params.payload || {},
      status: 'QUEUED',
      attempts: 0,
      max_attempts: 3,
      idempotency_key: params.idempotencyKey,
      last_error: null,
      created_by: params.actor?.name || params.actor?.id || 'system',
      created_at: now,
      updated_at: now,
      completed_at: null,
    };

    const saved = db.upsertHardwareCommandJob(job);
    return { success: true, statusCode: 200, job: saved };
  }

  public recordAgentHeartbeat(input: {
    agent_id: string;
    branch_id: string;
    platform?: string;
    hostname?: string;
    version?: string;
    device_statuses?: Array<{ device_id: string; status: 'ONLINE' | 'OFFLINE' | 'ERROR'; error?: string }>;
  }) {
    const now = new Date().toISOString();
    const record = {
      agent_id: String(input.agent_id || 'win-pos-agent-1'),
      branch_id: input.branch_id,
      platform: String(input.platform || 'win32'),
      hostname: input.hostname,
      version: input.version || '2.0.0',
      last_seen_at: now,
    };
    this.agentHeartbeats.set(`${record.branch_id}:${record.agent_id}`, record);

    if (Array.isArray(input.device_statuses)) {
      for (const st of input.device_statuses) {
        const dev = db.getHardwareDeviceById(st.device_id);
        if (dev && dev.branch_id === input.branch_id) {
          dev.status = st.status;
          dev.last_seen_at = now;
          dev.last_error = st.error || null;
          dev.updated_at = now;
          db.upsertHardwareDevice(dev);
        }
      }
    }
    return record;
  }

  public pollAgentCommands(branchId: string, agentId: string, limit = 10): HardwareCommandJob[] {
    this.recordAgentHeartbeat({ agent_id: agentId, branch_id: branchId, platform: 'win32' });
    const queued = db
      .getHardwareCommandQueue({ branchId })
      .filter((j) => j.status === 'QUEUED' || j.status === 'RETRYING')
      .slice(0, Math.min(25, Math.max(1, limit)));

    const now = new Date().toISOString();
    const claimed: HardwareCommandJob[] = [];
    for (const job of queued) {
      job.status = 'DISPATCHED';
      job.attempts = (job.attempts || 0) + 1;
      job.updated_at = now;
      db.upsertHardwareCommandJob(job);
      claimed.push(job);
    }
    return claimed;
  }

  public ackAgentCommand(
    jobId: string,
    branchId: string,
    outcome: { ok: boolean; error?: string; responsePayload?: Record<string, any> }
  ): { success: boolean; statusCode: number; error?: string; job?: HardwareCommandJob } {
    const job = db.getHardwareCommandQueue().find((j) => j.id === jobId);
    if (!job) {
      return { success: false, statusCode: 404, error: 'Buyruq topilmadi' };
    }
    if (job.branch_id !== branchId) {
      return { success: false, statusCode: 403, error: 'Boshqa filial buyrug‘ini tasdiqlash taqiqlangan' };
    }

    const now = new Date().toISOString();
    if (outcome.ok) {
      job.status = 'ACKED';
      job.completed_at = now;
      job.last_error = null;
      if (outcome.responsePayload) {
        job.payload = { ...job.payload, ack_result: outcome.responsePayload };
      }
      const dev = db.getHardwareDeviceById(job.device_id);
      if (dev) {
        dev.status = 'ONLINE';
        dev.last_seen_at = now;
        dev.last_error = null;
        dev.updated_at = now;
        db.upsertHardwareDevice(dev);
      }
    } else {
      const canRetry = (job.attempts || 1) < (job.max_attempts || 3);
      job.status = canRetry ? 'RETRYING' : 'FAILED';
      job.last_error = outcome.error || 'Qurilma javob bermadi';
      const dev = db.getHardwareDeviceById(job.device_id);
      if (dev && !canRetry) {
        dev.status = 'ERROR';
        dev.last_error = job.last_error;
        dev.updated_at = now;
        db.upsertHardwareDevice(dev);
      }
    }
    job.updated_at = now;
    db.upsertHardwareCommandJob(job);
    return { success: true, statusCode: 200, job };
  }

  public getHealthSnapshot(branchId?: string) {
    const devices = db.getHardwareDevices(branchId);
    const jobs = db.getHardwareCommandQueue({ branchId });
    const nowMs = Date.now();
    const agents = Array.from(this.agentHeartbeats.values())
      .filter((a) => !branchId || branchId === 'ALL' || a.branch_id === branchId)
      .map((a) => ({
        ...a,
        is_online: nowMs - new Date(a.last_seen_at).getTime() < 90_000,
      }));

    return {
      total_devices: devices.length,
      online: devices.filter((d) => d.status === 'ONLINE').length,
      offline: devices.filter((d) => d.status === 'OFFLINE').length,
      error: devices.filter((d) => d.status === 'ERROR').length,
      unverified: devices.filter((d) => d.status === 'UNVERIFIED').length,
      queued_commands: jobs.filter((j) => j.status === 'QUEUED' || j.status === 'DISPATCHED' || j.status === 'RETRYING').length,
      failed_commands: jobs.filter((j) => j.status === 'FAILED').length,
      agents,
      devices,
    };
  }
}

export const hardwarePlatform = new HardwarePlatform();
