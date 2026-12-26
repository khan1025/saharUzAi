import { useState, useEffect, useCallback } from 'react';
import { db } from '../services/database';

export interface SupportPhoneInfo {
  supportPhone: string;
  cleanSupportPhone: string;
  refreshSupportPhone: () => Promise<void>;
}

/**
 * Centrally manages the store support & contact phone number.
 * - Always reads authoritative configuration from database
 * - Subscribes to reactive real-time database changes
 * - Fetches server-side updates on mount
 * - Formats valid `tel:` link string
 */
export function useSupportPhone(): SupportPhoneInfo {
  const [supportPhone, setSupportPhone] = useState<string>(() => db.getSupportPhone());

  const cleanSupportPhone = supportPhone.replace(/[^\d+]/g, '');

  const refreshSupportPhone = useCallback(async () => {
    try {
      const res = await fetch('/api/system-settings/public');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.support_phone) {
          const fresh = String(data.support_phone).trim();
          db.updateSystemSettings({ support_phone: fresh });
          setSupportPhone(fresh);
          return;
        }
      }
    } catch {
      // Ignore network errors, local DB is already used as source of truth
    }
    setSupportPhone(db.getSupportPhone());
  }, []);

  useEffect(() => {
    // 1. Subscribe to local DB changes (e.g. when Admin saves settings in another tab or view)
    const unsub = db.subscribe(() => {
      setSupportPhone(db.getSupportPhone());
    });

    // 2. Fetch server-side latest configuration
    refreshSupportPhone();

    return () => {
      unsub();
    };
  }, [refreshSupportPhone]);

  return {
    supportPhone,
    cleanSupportPhone,
    refreshSupportPhone,
  };
}
