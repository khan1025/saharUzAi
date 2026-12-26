import {
  CustomerReturnRecord,
  SupplierReturnRecord,
  ReturnReasonDef,
  ReturnsKPIData,
} from '../types';
import { db } from './database';

import { authService } from './authService';

class ReturnsService {
  private getHeaders(): HeadersInit {
    return authService.getAdminAuthHeaders();
  }

  // --- KPI Metrics ---
  public async getKPI(): Promise<ReturnsKPIData> {
    try {
      const res = await fetch('/api/returns/kpi', { headers: this.getHeaders() });
      const data = await res.json();
      if (data.success && data.kpi) return data.kpi;
    } catch {
      // fallback
    }
    return db.getReturnsKPI();
  }

  // --- Customer Returns ---
  public async searchSale(query: string) {
    try {
      const res = await fetch(`/api/returns/search-sale?q=${encodeURIComponent(query)}`, {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      if (data.success && data.result) return data.result;
    } catch {
      // fallback
    }
    return db.searchSaleForReturn(query);
  }

  public async getCustomerReturns(filters?: {
    status?: string;
    search?: string;
    branch?: string;
    customerId?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ returns: CustomerReturnRecord[]; total: number }> {
    try {
      const q = new URLSearchParams();
      if (filters?.status) q.set('status', filters.status);
      if (filters?.search) q.set('search', filters.search);
      if (filters?.branch) q.set('branch', filters.branch);
      if (filters?.customerId) q.set('customerId', filters.customerId);
      if (filters?.limit) q.set('limit', String(filters.limit));
      if (filters?.offset) q.set('offset', String(filters.offset));

      const res = await fetch(`/api/returns/customer?${q.toString()}`, {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      if (data.success) return { returns: data.returns, total: data.total };
    } catch {
      // fallback
    }
    return db.getCustomerReturns(filters);
  }

  public async getCustomerReturnById(id: string): Promise<CustomerReturnRecord | null> {
    try {
      const res = await fetch(`/api/returns/customer/${encodeURIComponent(id)}`, {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      if (data.success && data.record) return data.record;
    } catch {
      // fallback
    }
    return db.getCustomerReturnById(id) || null;
  }

  public async createCustomerReturn(
    payload: any
  ): Promise<{ success: boolean; record?: CustomerReturnRecord; error?: string }> {
    try {
      const res = await fetch('/api/returns/customer', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
        }
        return data;
      }
      return { success: false, error: data.error || 'Qaytarish yaratishda xatolik' };
    } catch (e: any) {
      // fallback
      const local = db.createCustomerReturn(payload);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
      }
      return local;
    }
  }

  public async approveCustomerReturn(
    id: string,
    approvedBy: string
  ): Promise<{ success: boolean; record?: CustomerReturnRecord; error?: string }> {
    try {
      const res = await fetch(`/api/returns/customer/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ approvedBy }),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
        }
        return data;
      }
      return { success: false, error: data.error || 'Tasdiqlashda xatolik' };
    } catch {
      const local = db.approveCustomerReturn(id, approvedBy);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
      }
      return local;
    }
  }

  public async rejectCustomerReturn(
    id: string,
    rejectedBy: string,
    reason: string
  ): Promise<{ success: boolean; record?: CustomerReturnRecord; error?: string }> {
    try {
      const res = await fetch(`/api/returns/customer/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ rejectedBy, reason }),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
        }
        return data;
      }
      return { success: false, error: data.error || 'Rad etishda xatolik' };
    } catch {
      const local = db.rejectCustomerReturn(id, rejectedBy, reason);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
      }
      return local;
    }
  }

  // --- Supplier Returns ---
  public async searchIntake(query: string) {
    try {
      const res = await fetch(`/api/returns/search-intake?q=${encodeURIComponent(query)}`, {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      if (data.success && data.result) return data.result;
    } catch {
      // fallback
    }
    return db.searchIntakeForReturn(query);
  }

  public async getSupplierReturns(filters?: {
    status?: string;
    supplierId?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ returns: SupplierReturnRecord[]; total: number }> {
    try {
      const q = new URLSearchParams();
      if (filters?.status) q.set('status', filters.status);
      if (filters?.supplierId) q.set('supplierId', filters.supplierId);
      if (filters?.search) q.set('search', filters.search);
      if (filters?.limit) q.set('limit', String(filters.limit));
      if (filters?.offset) q.set('offset', String(filters.offset));

      const res = await fetch(`/api/returns/supplier?${q.toString()}`, {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      if (data.success) return { returns: data.returns, total: data.total };
    } catch {
      // fallback
    }
    return db.getSupplierReturns(filters);
  }

  public async getSupplierReturnById(id: string): Promise<SupplierReturnRecord | null> {
    try {
      const res = await fetch(`/api/returns/supplier/${encodeURIComponent(id)}`, {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      if (data.success && data.record) return data.record;
    } catch {
      // fallback
    }
    return db.getSupplierReturnById(id) || null;
  }

  public async createSupplierReturn(
    payload: any
  ): Promise<{ success: boolean; record?: SupplierReturnRecord; error?: string }> {
    try {
      const res = await fetch('/api/returns/supplier', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
        }
        return data;
      }
      return { success: false, error: data.error || 'Qaytarish yaratishda xatolik' };
    } catch (e: any) {
      const local = db.createSupplierReturn(payload);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
      }
      return local;
    }
  }

  public async approveSupplierReturn(
    id: string,
    approvedBy: string
  ): Promise<{ success: boolean; record?: SupplierReturnRecord; error?: string }> {
    try {
      const res = await fetch(`/api/returns/supplier/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ approvedBy }),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
          window.dispatchEvent(new CustomEvent('sahar:inventory-updated'));
        }
        return data;
      }
      return { success: false, error: data.error || 'Tasdiqlashda xatolik' };
    } catch {
      const local = db.approveSupplierReturn(id, approvedBy);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
      }
      return local;
    }
  }

  public async rejectSupplierReturn(
    id: string,
    rejectedBy: string,
    reason: string
  ): Promise<{ success: boolean; record?: SupplierReturnRecord; error?: string }> {
    try {
      const res = await fetch(`/api/returns/supplier/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({ rejectedBy, reason }),
      });
      const data = await res.json();
      if (data.success) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
        }
        return data;
      }
      return { success: false, error: data.error || 'Rad etishda xatolik' };
    } catch {
      const local = db.rejectSupplierReturn(id, rejectedBy, reason);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sahar:returns-updated'));
      }
      return local;
    }
  }

  // --- Reasons & Settings ---
  public async getReturnReasons(category?: string): Promise<ReturnReasonDef[]> {
    try {
      const q = category ? `?category=${encodeURIComponent(category)}` : '';
      const res = await fetch(`/api/returns/reasons${q}`, { headers: this.getHeaders() });
      const data = await res.json();
      if (data.success && data.reasons) return data.reasons;
    } catch {
      // fallback
    }
    return db.getReturnReasons(category as any);
  }

  public async addReturnReason(payload: any): Promise<ReturnReasonDef> {
    try {
      const res = await fetch('/api/returns/reasons', {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success && data.reason) return data.reason;
    } catch {
      // fallback
    }
    return db.addReturnReason(payload);
  }

  public async updateReturnReason(id: string, payload: any): Promise<ReturnReasonDef | null> {
    try {
      const res = await fetch(`/api/returns/reasons/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: this.getHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success && data.reason) return data.reason;
    } catch {
      // fallback
    }
    return db.updateReturnReason(id, payload);
  }

  public async getSettings() {
    try {
      const res = await fetch('/api/returns/settings', { headers: this.getHeaders() });
      const data = await res.json();
      if (data.success && data.settings) return data.settings;
    } catch {
      // fallback
    }
    return db.getReturnSettings();
  }

  public async updateSettings(settings: any) {
    try {
      const res = await fetch('/api/returns/settings', {
        method: 'PATCH',
        headers: this.getHeaders(),
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (data.success && data.settings) return data.settings;
    } catch {
      // fallback
    }
    return db.updateReturnSettings(settings);
  }
}

export const returnsService = new ReturnsService();
