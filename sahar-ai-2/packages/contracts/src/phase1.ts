import type { UserProfile } from './index.js';

export interface AuthMeResponse {
  user: UserProfile;
  permissions: string[];
  isSuperAdmin: boolean;
}

export interface HealthCheckDetail {
  ok: boolean;
  configured: boolean;
  message: string;
}

export interface ReadinessResponse {
  status: 'ready' | 'degraded' | 'not_ready';
  service: 'sahar-ai-2-api';
  phase: number;
  checks: {
    postgres: HealthCheckDetail & { pgvector?: boolean };
    redis: HealthCheckDetail & { tls?: boolean };
    firebaseAuth: HealthCheckDetail;
    gcsStorage?: HealthCheckDetail;
    malwareScanner?: HealthCheckDetail;
    embeddings?: HealthCheckDetail & { provider?: string; model?: string | null; dimensions?: number };
  };
  timestamp: string;
}

export interface AuditLogEntryDto {
  id: string;
  actorUserId: string | null;
  actorRole: string | null;
  eventType: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'allowed' | 'denied' | 'error' | 'approved' | 'rejected';
  requestId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ModuleStatusDto {
  key: string;
  phase: number;
  status: 'foundation_ready' | 'not_implemented';
  requiresSuperAdmin?: boolean;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: unknown;
  };
}
