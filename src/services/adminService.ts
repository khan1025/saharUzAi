import { db } from './database';
import { Order, Product, Category, Customer, SupportTicket, SystemSettingsRecord } from '../types';
import { authService, safeParseJson } from './authService';
import { telegramService } from './telegramService';

export interface AdminDashboardStats {
  todayOrdersCount: number;
  todaySalesAmount: number;
  todayProfitAmount: number;
  totalOrdersCount: number;
  totalSalesAmount: number;
  totalProfitAmount: number;
  totalCustomersCount: number;
  activeCustomersCount: number;
  newCustomersCount: number;
  newOrdersCount?: number;
  activeDeliveriesCount: number;
  pendingOrdersCount: number;
  deliveringOrdersCount: number;
  inDeliveryOrdersCount?: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  averageOrderValue: number;
  totalProductsCount: number;
  totalCategoriesCount: number;
  lowStockProductsCount: number;
  lowStockProducts: Product[];
  recentOrders?: Order[];
  salesTrend?: Array<{ date: string; label: string; sales: number; orders: number }>;
}

export interface EnrichedCustomer extends Customer {
  ordersCount: number;
  totalSpent: number;
  lastOrderDate: string | null;
  addressesCount: number;
  bonusBalance: number;
  orders?: Order[];
  addresses?: any[];
}

export interface SystemHealthReport {
  status: string;
  uptimeSeconds: number;
  timestamp: string;
  database: {
    file: string;
    recordsCount: {
      products: number;
      orders: number;
      customers: number;
      categories: number;
    };
    readWriteStatus: string;
  };
  telegramBot: {
    configured: boolean;
    superAdminId: string;
    queueLength: number;
  };
  memory: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
  };
}

const getHeaders = () => {
  const token = authService.getAdminToken();
  const initData = telegramService.getTelegramInitData();
  const tgUser = telegramService.getTelegramUser();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['x-admin-token'] = token;
  }
  if (initData) {
    Object.assign(headers, telegramService.getInitDataHeaders(initData, true));
  }
  if (tgUser?.id) {
    headers['x-telegram-user-id'] = String(tgUser.id);
  }
  if (tgUser?.username) {
    headers['x-telegram-username'] = encodeURIComponent(tgUser.username);
  }
  return headers;
};

export const adminService = {
  // 1. Authoritative Identity Verification
  async verifySuperAdminSession(initData?: string, tgId?: string, tgUsername?: string): Promise<{
    isSuperAdmin: boolean;
    token: string | null;
    user: any | null;
  }> {
    const rawInit = initData || telegramService.getTelegramInitData();
    const rawTg = tgId || (telegramService.getTelegramUser()?.id ? String(telegramService.getTelegramUser()?.id) : undefined);
    const rawUsername = tgUsername || telegramService.getTelegramUsername();
    try {
      const res = await fetch('/api/auth/super-admin/verify-identity', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ initData: rawInit, telegramUserId: rawTg, username: rawUsername }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.isSuperAdmin && data.token) {
          authService.setAdminToken(data.token);
          db.setAdminSession(true, data.user);
        }
        return data;
      }
    } catch {
      // Fallback
    }

    // Fallback using active authenticated session only
    const session = authService.getAdminSession();
    const isSuper = Boolean(session.isAuthenticated && session.user?.role === 'super_admin') || authService.isSuperAdmin();
    return {
      isSuperAdmin: isSuper,
      token: isSuper ? authService.getAdminToken() : null,
      user: isSuper ? session.user : null,
    };
  },

  // 2. Dashboard Live Statistics
  async fetchAuthoritativeStats(): Promise<AdminDashboardStats> {
    try {
      const res = await fetch('/api/admin/stats', {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.stats) return data.stats;
      }
    } catch {
      // fallback to local calculation
    }
    return this.getDashboardStats();
  },

  getDashboardStats(): AdminDashboardStats {
    const orders = db.getOrders();
    const products = db.getProducts();
    const categories = db.getCategories();
    const customers = db.getCustomers();
    const todayStr = new Date().toISOString().split('T')[0];

    const todayOrders = orders.filter((o) => {
      const orderDate = (o.created_at || (o as any).createdAt || '').split('T')[0];
      return orderDate === todayStr;
    });

    const todaySales = todayOrders.filter((o) => o.status !== 'Bekor qilindi').reduce((sum, o) => sum + (o.total || 0), 0);
    const totalSales = orders.filter((o) => o.status !== 'Bekor qilindi').reduce((sum, o) => sum + (o.total || 0), 0);

    const newOrders = orders.filter((o) => o.status === 'Yangi');
    const acceptedOrders = orders.filter((o) => o.status === 'Qabul qilingan');
    const preparingOrders = orders.filter((o) => o.status === 'Tayyorlanmoqda');
    const inDeliveryOrders = orders.filter((o) => o.status === 'Yetkazib berilmoqda');
    const completedOrders = orders.filter((o) => o.status === 'Yetkazildi');
    const cancelledOrders = orders.filter((o) => o.status === 'Bekor qilindi');

    const activeDeliveriesCount = inDeliveryOrders.length + preparingOrders.length + acceptedOrders.length;
    
    const activeCustomerIds = new Set(
      orders.filter((o) => o.status !== 'Bekor qilindi').map((o) => o.customer_id || (o as any).customerId).filter(Boolean)
    );

    const validOrders = orders.filter((o) => o.status !== 'Bekor qilindi');
    const averageOrderValue = validOrders.length > 0 ? Math.round(totalSales / validOrders.length) : 0;

    const lowStock = products.filter((p) => {
      const stock = p.stock_quantity !== undefined ? p.stock_quantity : ((p as any).stockQuantity || 0);
      const threshold = p.low_stock_threshold !== undefined ? p.low_stock_threshold : ((p as any).lowStockThreshold || 10);
      return stock <= threshold;
    });

    const recentOrders = [...orders]
      .sort((a, b) => new Date(b.created_at || (b as any).createdAt || 0).getTime() - new Date(a.created_at || (a as any).createdAt || 0).getTime())
      .slice(0, 10);

    return {
      todayOrdersCount: todayOrders.length,
      todaySalesAmount: todaySales,
      todayProfitAmount: Math.round(todaySales * 0.18),
      totalOrdersCount: orders.length,
      totalSalesAmount: totalSales,
      totalProfitAmount: Math.round(totalSales * 0.18),
      totalCustomersCount: customers.length,
      activeCustomersCount: activeCustomerIds.size,
      newCustomersCount: customers.length,
      activeDeliveriesCount,
      pendingOrdersCount: newOrders.length,
      newOrdersCount: newOrders.length,
      deliveringOrdersCount: inDeliveryOrders.length,
      inDeliveryOrdersCount: inDeliveryOrders.length,
      completedOrdersCount: completedOrders.length,
      cancelledOrdersCount: cancelledOrders.length,
      averageOrderValue,
      totalProductsCount: products.length,
      totalCategoriesCount: categories.length,
      lowStockProductsCount: lowStock.length,
      lowStockProducts: lowStock,
      recentOrders,
    };
  },

  // 3. Orders Management
  async fetchOrders(status?: string, q?: string): Promise<Order[]> {
    try {
      const params = new URLSearchParams();
      if (status && status !== 'ALL' && status !== 'Barchasi') params.append('status', status);
      if (q) params.append('q', q);

      const res = await fetch(`/api/admin/orders?${params.toString()}`, {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.orders) return data.orders;
      }
    } catch {}

    let orders = db.getOrders();
    if (status && status !== 'ALL' && status !== 'Barchasi') {
      orders = orders.filter((o) => o.status === status);
    }
    if (q) {
      const s = q.toLowerCase();
      orders = orders.filter((o) =>
        (o.id && o.id.toLowerCase().includes(s)) ||
        (o.order_number && o.order_number.toLowerCase().includes(s)) ||
        (o.customer_name && o.customer_name.toLowerCase().includes(s)) ||
        (o.customer_phone && o.customer_phone.includes(s))
      );
    }
    return orders;
  },

  async updateOrderStatus(orderId: string, status: string, note?: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ status, note }),
      });
      if (res.ok) {
        db.updateOrderStatus(orderId, status as any, note);
        return true;
      }
    } catch {}

    db.updateOrderStatus(orderId, status as any, note);
    return true;
  },

  // 4. Customers Management
  async fetchCustomers(q?: string): Promise<EnrichedCustomer[]> {
    try {
      const params = new URLSearchParams();
      if (q) params.append('q', q);

      const res = await fetch(`/api/admin/customers?${params.toString()}`, {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.customers) return data.customers;
      }
    } catch {}

    const customers = db.getCustomers();
    const orders = db.getOrders();
    return customers.map((c) => {
      const custOrders = orders.filter((o) => o.customer_id === c.id || (o as any).customerId === c.id);
      const totalSpent = custOrders.filter((o) => o.status !== 'Bekor qilindi').reduce((sum, o) => sum + (o.total || 0), 0);
      const lastOrder = [...custOrders].sort(
        (a, b) => new Date(b.created_at || (b as any).createdAt || 0).getTime() - new Date(a.created_at || (a as any).createdAt || 0).getTime()
      )[0];
      return {
        ...c,
        ordersCount: custOrders.length,
        totalSpent,
        lastOrderDate: lastOrder?.created_at || null,
        addressesCount: 0,
        bonusBalance: (c as any).loyaltyPoints || 0,
      };
    });
  },

  async fetchCustomerDetails(id: string): Promise<EnrichedCustomer | null> {
    try {
      const res = await fetch(`/api/admin/customers/${id}`, {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.customer) return data.customer;
      }
    } catch {}

    const customer = db.getCustomerById(id);
    if (!customer) return null;
    const orders = db.getOrdersByCustomer(customer.id);
    const addresses = db.getAddressesByCustomer(customer.id, customer.telegram_user_id);
    return {
      ...customer,
      ordersCount: orders.length,
      totalSpent: orders.filter((o) => o.status !== 'Bekor qilindi').reduce((sum, o) => sum + (o.total || 0), 0),
      lastOrderDate: orders[0]?.created_at || null,
      addressesCount: addresses.length,
      bonusBalance: (customer as any).loyaltyPoints || 0,
      orders,
      addresses,
    };
  },

  // 5. Products Management
  async createProduct(product: Partial<Product>): Promise<Product> {
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(product),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.product) {
          db.insertProduct(data.product);
          return data.product;
        }
      }
    } catch {}
    return db.insertProduct(product as any);
  },

  async updateProduct(id: string, updates: Partial<Product>): Promise<Product | null> {
    try {
      const res = await fetch(`/api/admin/products/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.product) {
          db.updateProduct(id, updates);
          return data.product;
        }
      }
    } catch {}
    return db.updateProduct(id, updates);
  },

  async archiveProduct(id: string, reason?: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/products/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
        body: JSON.stringify({ reason: reason || 'Admin tomonidan arxivlandi' }),
      });
      if (res.ok) {
        db.archiveProduct(id, reason);
        return true;
      }
    } catch {}
    return db.archiveProduct(id, reason);
  },

  async restoreProduct(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/products/${id}/restore`, {
        method: 'POST',
        headers: getHeaders(),
      });
      if (res.ok) {
        db.restoreProduct(id);
        return true;
      }
    } catch {}
    return db.restoreProduct(id);
  },

  async setProductVisibility(id: string, visibility: 'VISIBLE' | 'HIDDEN'): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/products/${id}/visibility`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ visibility }),
      });
      if (res.ok) {
        db.setProductCustomerVisibility(id, visibility);
        return true;
      }
    } catch {}
    return db.setProductCustomerVisibility(id, visibility);
  },

  async deleteProduct(id: string): Promise<boolean> {
    // Intercepted by Data Retention Policy -> Archives product safely
    return this.archiveProduct(id);
  },

  // 6. Categories Management
  async createCategory(category: Partial<Category>): Promise<Category> {
    try {
      const res = await fetch('/api/admin/categories', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(category),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.category) {
          db.insertCategory(data.category);
          return data.category;
        }
      }
    } catch {}
    return db.insertCategory(category as any);
  },

  async updateCategory(id: string, updates: Partial<Category>): Promise<Category | null> {
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.category) {
          db.updateCategory(id, updates);
          return data.category;
        }
      }
    } catch {}
    return db.updateCategory(id, updates);
  },

  async deleteCategory(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/categories/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      if (res.ok) {
        db.deleteCategory(id);
        return true;
      }
    } catch {}
    return db.deleteCategory(id);
  },

  // 7. Support Tickets
  async fetchSupportTickets(): Promise<SupportTicket[]> {
    try {
      const res = await fetch('/api/admin/support-tickets', {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.tickets) return data.tickets;
      }
    } catch {}
    return db.getSupportTickets ? db.getSupportTickets() : [];
  },

  async updateTicketStatus(id: string, status: 'Yangi' | 'Ko‘rib chiqilmoqda' | 'Hal qilindi', notes?: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/support-tickets/${id}/status`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ status, notes }),
      });
      if (res.ok) {
        if (db.updateSupportTicketStatus) db.updateSupportTicketStatus(id, status, notes);
        return true;
      }
    } catch {}
    if (db.updateSupportTicketStatus) return db.updateSupportTicketStatus(id, status, notes);
    return true;
  },

  async createSupportTicket(ticket: { name: string; phone: string; subject: string; message: string }): Promise<SupportTicket> {
    const tgUser = telegramService.getTelegramUser();
    try {
      const res = await fetch('/api/support-tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...ticket, telegramUserId: tgUser?.id ? String(tgUser.id) : undefined }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ticket) return data.ticket;
      }
    } catch {}
    return db.insertSupportTicket({
      ...ticket,
      telegram_user_id: tgUser?.id ? String(tgUser.id) : undefined,
    });
  },

  // 8. System Health & Backup
  async fetchSystemHealth(): Promise<SystemHealthReport | null> {
    try {
      const res = await fetch('/api/admin/system/health', {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.health) return data.health;
      }
    } catch {}
    return null;
  },

  async triggerDatabaseBackup(): Promise<boolean> {
    try {
      const res = await fetch('/api/admin/system/backup', {
        method: 'POST',
        headers: getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  // 9. Admin Team Management
  async fetchAdmins(): Promise<any[]> {
    try {
      const res = await fetch('/api/admin/admins', {
        headers: getHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.admins)) {
          return data.admins;
        }
      }
    } catch {}
    return db.getAdmins();
  },

  async createAdmin(adminData: any): Promise<boolean> {
    try {
      const res = await fetch('/api/admin/admins', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(adminData),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async updateAdmin(id: string, updates: any): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/admins/${id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify(updates),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async deleteAdmin(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/admin/admins/${id}`, {
        method: 'DELETE',
        headers: getHeaders(),
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async fetchSystemSettingsResult(): Promise<{
    success: boolean;
    settings?: SystemSettingsRecord;
    error?: string;
    status?: number;
  }> {
    try {
      const doReq = () =>
        fetch('/api/admin/system-settings', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: getHeaders(),
        });
      let res = await doReq();
      if (res.status === 401) {
        const rec = await authService.recoverStaffSession(true);
        if (rec.recovered) {
          res = await doReq();
        }
      }
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.ok && data?.success && data.settings) {
        db.updateSystemSettings(data.settings);
        return { success: true, settings: data.settings, status: res.status };
      }
      return {
        success: false,
        error: data?.error || `Sozlamalarni serverdan yuklab bo‘lmadi (${res.status})`,
        status: res.status,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server bilan ulanishda xatolik yuz berdi',
      };
    }
  },

  async fetchSystemSettings(): Promise<SystemSettingsRecord | null> {
    const result = await this.fetchSystemSettingsResult();
    if (result.success && result.settings) {
      return result.settings;
    }
    return db.getSystemSettings();
  },

  async updateSystemSettings(
    updates: Partial<SystemSettingsRecord>
  ): Promise<{ success: boolean; settings?: SystemSettingsRecord; error?: string; status?: number }> {
    try {
      const doReq = () =>
        fetch('/api/admin/system-settings', {
          method: 'PUT',
          credentials: 'include',
          cache: 'no-store',
          headers: getHeaders(),
          body: JSON.stringify(updates),
        });
      let res = await doReq();
      if (res.status === 401) {
        const rec = await authService.recoverStaffSession(true);
        if (rec.recovered) {
          res = await doReq();
        }
      }
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.ok && data?.success && data.settings) {
        db.updateSystemSettings(data.settings);
        return { success: true, settings: data.settings, status: res.status };
      }
      return {
        success: false,
        error: data?.error || `Sozlamalarni saqlab bo‘lmadi (${res.status})`,
        status: res.status,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server bilan ulanishda xatolik',
      };
    }
  },

  async fetchPosAuthConfig(): Promise<{
    pos_pin_enabled: boolean;
    has_pos_pin: boolean;
    pos_pin_length: 4 | 6 | null;
    pos_pin_updated_at: string | null;
  }> {
    try {
      const res = await fetch('/api/pos/auth/config', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const parsed = await safeParseJson(res);
      if (res.ok && parsed.data?.success) {
        const cfg = {
          pos_pin_enabled: Boolean(parsed.data.pos_pin_enabled),
          has_pos_pin: Boolean(parsed.data.has_pos_pin),
          pos_pin_length: parsed.data.pos_pin_length || null,
          pos_pin_updated_at: parsed.data.pos_pin_updated_at || null,
        };
        db.updateSystemSettings({
          pos_pin_enabled: cfg.pos_pin_enabled,
          has_pos_pin: cfg.has_pos_pin,
          ...(cfg.pos_pin_length ? { pos_pin_length: cfg.pos_pin_length } : {}),
          ...(cfg.pos_pin_updated_at ? { pos_pin_updated_at: cfg.pos_pin_updated_at } : {}),
        });
        return cfg;
      }
    } catch {
      // Fallback to local db state
    }
    const local = db.getSystemSettings();
    return {
      pos_pin_enabled: Boolean(local.pos_pin_enabled),
      has_pos_pin: Boolean(local.has_pos_pin),
      pos_pin_length: local.pos_pin_length || null,
      pos_pin_updated_at: local.pos_pin_updated_at || null,
    };
  },

  async updatePosPinSecurity(
    enabled: boolean,
    pin?: string
  ): Promise<{
    success: boolean;
    pos_pin_enabled?: boolean;
    has_pos_pin?: boolean;
    pos_pin_length?: 4 | 6 | null;
    pos_pin_updated_at?: string | null;
    error?: string;
  }> {
    try {
      const doReq = () =>
        fetch('/api/admin/security/pos-pin', {
          method: 'PUT',
          credentials: 'include',
          headers: getHeaders(),
          body: JSON.stringify({
            enabled,
            ...(pin ? { pin: pin.trim() } : {}),
          }),
        });
      let res = await doReq();
      if (res.status === 401) {
        const rec = await authService.recoverStaffSession(true);
        if (rec.recovered) {
          res = await doReq();
        }
      }
      const parsed = await safeParseJson(res);
      const data = parsed.data;
      if (res.ok && data?.success) {
        if (data.settings) {
          db.updateSystemSettings(data.settings);
        } else {
          db.updateSystemSettings({
            pos_pin_enabled: Boolean(data.pos_pin_enabled),
            has_pos_pin: Boolean(data.has_pos_pin),
            pos_pin_length: data.pos_pin_length || undefined,
            pos_pin_updated_at: data.pos_pin_updated_at || undefined,
          });
        }
        return {
          success: true,
          pos_pin_enabled: Boolean(data.pos_pin_enabled),
          has_pos_pin: Boolean(data.has_pos_pin),
          pos_pin_length: data.pos_pin_length || null,
          pos_pin_updated_at: data.pos_pin_updated_at || null,
        };
      }
      return {
        success: false,
        error: data?.error || `Sozlamani saqlab bo‘lmadi (${res.status})`,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Tarmoq xatosi yuz berdi',
      };
    }
  },

  resetDatabaseToInitial(): void {
    db.resetToFactory();
  },
};
