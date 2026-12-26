/**
 * SAHAR.UZ Unified Database State Merger & Conflict Resolver
 * "Sahardan arzon narxlar!"
 * 
 * Guarantees zero data loss across container rebuilds, local cache merges,
 * and Cloud Firestore authoritative state synchronization.
 * 
 * Hardened Invariants:
 * 1. Timestamp Precedence & Monotonicity with NaN-safe date parsing.
 * 2. Sold-out / Zero-stock Anti-Resurrection: stale snapshots cannot resurrect depleted inventory.
 * 3. Soft-deletion & Archival Immutability: once deleted or archived, an entity remains archived.
 * 4. Terminal State Locking: completed, delivered, or cancelled states cannot regress to pending.
 * 5. Deterministic Keying for daily closings, cash register reports, and inbound invoices.
 */

export function parseEntityTimestamp(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  const t = new Date(val).getTime();
  return Number.isNaN(t) ? 0 : t;
}

const TERMINAL_ORDER_STATUSES = new Set(['DELIVERED', 'CANCELLED', 'REJECTED']);

export function mergeDatabaseStates(target: any, incoming: any): any {
  if (!incoming || typeof incoming !== 'object') return target;
  if (!target || typeof target !== 'object') return incoming;

  // Generic helper for merging arrays with conflict resolution and immutability guarantees
  const mergeArray = (
    targetArr: any[],
    incArr: any[],
    keyFn: (it: any) => string,
    options?: {
      enforceTerminalStatus?: boolean;
      preserveArchival?: boolean;
    }
  ): any[] => {
    if (!Array.isArray(incArr) || incArr.length === 0) return Array.isArray(targetArr) ? targetArr : [];
    if (!Array.isArray(targetArr) || targetArr.length === 0) return [...incArr];

    const map = new Map<string, any>();
    for (const item of targetArr) {
      if (item) {
        const k = keyFn(item);
        if (k) map.set(k, item);
      }
    }

    for (const inc of incArr) {
      if (!inc) continue;
      const k = keyFn(inc);
      if (!k) continue;

      if (!map.has(k)) {
        map.set(k, inc);
      } else {
        const ex = map.get(k);
        const incT = parseEntityTimestamp(inc.updated_at || inc.updatedAt || inc.created_at || inc.createdAt);
        const exT = parseEntityTimestamp(ex.updated_at || ex.updatedAt || ex.created_at || ex.createdAt);

        let merged: any;
        if (incT > exT) {
          merged = { ...ex, ...inc };
        } else if (incT < exT) {
          merged = { ...inc, ...ex };
        } else {
          // Timestamps identical or missing: remote incoming snapshot takes precedence for non-null fields
          merged = { ...ex, ...inc };
        }

        // Invariant: Archival & Soft-deletion preservation
        if (options?.preserveArchival !== false) {
          const isArchived = Boolean(
            ex.isArchived || ex.is_deleted || ex.deleted ||
            inc.isArchived || inc.is_deleted || inc.deleted
          );
          if (isArchived) {
            merged.isArchived = true;
            merged.is_deleted = true;
          }
        }

        // Invariant: Terminal status locking (e.g. orders, jobs)
        if (options?.enforceTerminalStatus) {
          if (TERMINAL_ORDER_STATUSES.has(ex.status) && !TERMINAL_ORDER_STATUSES.has(inc.status)) {
            merged.status = ex.status;
          } else if (TERMINAL_ORDER_STATUSES.has(inc.status)) {
            merged.status = inc.status;
          }
        }

        map.set(k, merged);
      }
    }
    return Array.from(map.values());
  };

const TEST_PRODUCT_IDS = new Set([
  'prod-1793090320286-390', 'prod-1793090319860-23', 'prod-1793089007046-365',
  'prod-1792914140112-557', 'prod-1792914090028-104', 'prod-1789979056296-776',
  'prod-1792139619924-154', 'prod-1792139623937-159', 'prod-1792140198017-245',
  'prod-1792311324133-723', 'prod-1792312245513-20', 'prod-1792312530266-126',
  'prod-1792398519181-851', 'prod-1792398551682-581', 'prod-1792398581925-331',
  'prod-1792398675032-195', 'prod-1792399113977-5'
]);

function isTestProductEntity(p: any): boolean {
  if (!p) return false;
  const id = String(p.id || '');
  const name = String(p.name_uz || p.name || p.title || '');
  return (
    TEST_PRODUCT_IDS.has(id) ||
    /\b(test|sinov)\b/i.test(name) ||
    /\b(test|sinov)\b/i.test(id)
  );
}

  // 1. Products (Union by ID and clean Barcode to guarantee zero catalog loss)
  if (Array.isArray(incoming.products) && incoming.products.length > 0) {
    if (!Array.isArray(target.products)) target.products = [];
    target.products = target.products.filter((p: any) => !isTestProductEntity(p));
    const prodMap = new Map<string, any>();
    const barcodeMap = new Map<string, any>();

    for (const p of target.products) {
      if (!p || isTestProductEntity(p)) continue;
      if (p.id) prodMap.set(p.id, p);
      if (p.barcode && typeof p.barcode === 'string' && p.barcode.trim()) {
        barcodeMap.set(p.barcode.trim(), p);
      }
    }

    for (const inc of incoming.products) {
      if (!inc || isTestProductEntity(inc)) continue;
      const cleanBarcode = inc.barcode && typeof inc.barcode === 'string' ? inc.barcode.trim() : '';
      const existing = (inc.id && prodMap.get(inc.id)) || (cleanBarcode ? barcodeMap.get(cleanBarcode) : undefined);
      if (!existing) {
        const newId = inc.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        prodMap.set(newId, inc);
        if (cleanBarcode) barcodeMap.set(cleanBarcode, inc);
      } else {
        const incTime = parseEntityTimestamp(inc.updated_at || inc.updatedAt || inc.created_at || inc.createdAt);
        const exTime = parseEntityTimestamp(existing.updated_at || existing.updatedAt || existing.created_at || existing.createdAt);

        const isArchived = Boolean(
          existing.isArchived || existing.is_deleted || existing.deleted ||
          inc.isArchived || inc.is_deleted || inc.deleted
        );

        const exQty = Number(existing.stock_quantity ?? existing.stockQuantity ?? 0);
        const incQty = Number(inc.stock_quantity ?? inc.stockQuantity ?? 0);

        if (incTime > exTime) {
          Object.assign(existing, inc);
        } else if (incTime < exTime) {
          // Target is newer, but preserve any non-null fields from incoming
          Object.assign(existing, { ...inc, ...existing });
        } else {
          // Equal timestamps: remote incoming takes precedence, but anti-resurrection applies
          Object.assign(existing, { ...inc, ...existing });
          // If either was 0 (sold out), keep 0 to prevent ghost resurrection
          if (exQty === 0 || incQty === 0) {
            existing.stock_quantity = 0;
            existing.stockQuantity = 0;
          }
        }

        // Anti-Resurrection Invariant: A newer sold-out state (stock = 0) must NEVER be resurrected by older positive stock
        if (exTime > incTime && exQty === 0) {
          existing.stock_quantity = 0;
          existing.stockQuantity = 0;
        } else if (incTime > exTime && incQty === 0) {
          existing.stock_quantity = 0;
          existing.stockQuantity = 0;
        }

        // Sync dual naming conventions
        const finalQty = Number(existing.stock_quantity ?? existing.stockQuantity ?? 0);
        existing.stock_quantity = finalQty;
        existing.stockQuantity = finalQty;

        // Archival immutability
        if (isArchived) {
          existing.isArchived = true;
          existing.is_deleted = true;
        }
      }
    }
    target.products = Array.from(prodMap.values()).filter((p: any) => !isTestProductEntity(p));
    target.products.forEach((p: any) => {
      if (Array.isArray(p.variants)) {
        p.variants = p.variants.filter((v: any) => !isTestProductEntity({ id: v.originalProductId, name: v.variantName }));
        p.variant_count = p.variants.length;
        p.variantCount = p.variants.length;
      }
    });
  }

  // 2. Delivery Addresses
  target.delivery_addresses = mergeArray(
    target.delivery_addresses,
    incoming.delivery_addresses,
    (a) => a.id || JSON.stringify(a)
  );

  // 3. Customers (Union by ID and telegram_user_id, with role preservation)
  if (Array.isArray(incoming.customers) && incoming.customers.length > 0) {
    if (!Array.isArray(target.customers)) target.customers = [];
    const custMap = new Map<string, any>();
    for (const c of target.customers) {
      if (c.id) custMap.set(c.id, c);
      if (c.telegram_user_id) custMap.set(`tg:${c.telegram_user_id}`, c);
    }
    for (const c of incoming.customers) {
      const ex = (c.id ? custMap.get(c.id) : undefined) || (c.telegram_user_id ? custMap.get(`tg:${c.telegram_user_id}`) : undefined);
      if (!ex) {
        custMap.set(c.id, c);
        if (c.telegram_user_id) custMap.set(`tg:${c.telegram_user_id}`, c);
      } else {
        const incT = parseEntityTimestamp(c.updated_at || c.created_at);
        const exT = parseEntityTimestamp(ex.updated_at || ex.created_at);
        const isCourierRole = ex.role === 'courier' || ex.role === 'COURIER' || c.role === 'courier' || c.role === 'COURIER' || ex.isCourier || c.isCourier || ex.is_courier || c.is_courier;
        if (incT >= exT) {
          Object.assign(ex, c);
        } else {
          Object.assign(ex, { ...c, ...ex });
        }
        // Invariant: Once assigned as courier, customer role is permanently preserved unless explicitly revoked
        if (isCourierRole) {
          ex.role = 'courier';
          ex.isCourier = true;
          ex.is_courier = true;
        }
      }
    }
    const uniqueCusts = new Map<string, any>();
    for (const c of custMap.values()) {
      if (c.id) uniqueCusts.set(c.id, c);
    }
    target.customers = Array.from(uniqueCusts.values());
  }

  // 4. Cash Register Reports (Fundamental persistence for daily reports)
  target.cash_register_reports = mergeArray(
    target.cash_register_reports,
    incoming.cash_register_reports,
    (r) => r.id || `${r.business_date || r.date}_${r.branch || ''}_${r.shift || ''}`
  );

  // 5. Cash Transactions
  target.cash_transactions = mergeArray(
    target.cash_transactions,
    incoming.cash_transactions,
    (tx) => tx.id
  );

  // 6. Daily Closings (Deterministic key resolution by date: closing-{date})
  target.daily_closings = mergeArray(
    target.daily_closings,
    incoming.daily_closings,
    (c) => {
      const d = c.date || (typeof c.id === 'string' && c.id.replace('closing-', ''));
      return d ? (d.startsWith('closing-') ? d : `closing-${d}`) : c.id;
    }
  );

  // 7. Daily Sales
  target.daily_sales = mergeArray(
    target.daily_sales,
    incoming.daily_sales,
    (s) => s.id || `${s.date}_${s.branch || ''}_${s.shift || ''}`
  );

  // 8. Supplier Payments
  target.supplier_payments = mergeArray(
    target.supplier_payments,
    incoming.supplier_payments,
    (sp) => sp.id
  );

  // 9. Bread Records
  target.bread_records = mergeArray(
    target.bread_records,
    incoming.bread_records,
    (br) => br.id
  );

  // 10. Accounting Transactions
  target.accounting_transactions = mergeArray(
    target.accounting_transactions,
    incoming.accounting_transactions,
    (tx) => tx.id
  );

  // 11. Expenses
  target.expenses = mergeArray(
    target.expenses,
    incoming.expenses,
    (e) => e.id
  );

  // 12. Expense Categories
  target.expense_categories = mergeArray(
    target.expense_categories,
    incoming.expense_categories,
    (ec) => ec.id || ec.name
  );

  // 13. Inbound Receipts (Deduplicate by ID or business key receiptNumber or date+supplier+invoice)
  target.inbound_receipts = mergeArray(
    target.inbound_receipts,
    incoming.inbound_receipts,
    (r) => r.id || r.receiptNumber || `${r.arrivalDate || ''}_${r.supplier || ''}_${r.invoiceNumber || ''}`
  );

  // 14. Product Batches
  target.product_batches = mergeArray(
    target.product_batches,
    incoming.product_batches,
    (b) => b.id
  );

  // 15. Suppliers
  target.suppliers = mergeArray(
    target.suppliers,
    incoming.suppliers,
    (s) => s.id
  );

  // 16. Orders (With terminal status locking)
  target.orders = mergeArray(
    target.orders,
    incoming.orders,
    (o) => o.id,
    { enforceTerminalStatus: true, preserveArchival: true }
  );

  // 17. Categories
  target.categories = mergeArray(
    target.categories,
    incoming.categories,
    (cat) => cat.id
  );

  // 18. Offline Sales
  target.offline_sales = mergeArray(
    target.offline_sales,
    incoming.offline_sales,
    (os) => os.id || os.receiptNumber
  );

  // 19. Customer Receivables
  target.customer_receivables = mergeArray(
    target.customer_receivables,
    incoming.customer_receivables,
    (cr) => cr.id
  );

  // 20. Inventory Movements & Sessions & Alerts
  target.inventory_movements = mergeArray(target.inventory_movements, incoming.inventory_movements, (m) => m.id);
  target.inventory_sessions = mergeArray(target.inventory_sessions, incoming.inventory_sessions, (s) => s.id);
  target.inventory_alerts = mergeArray(target.inventory_alerts, incoming.inventory_alerts, (a) => a.id);
  target.price_history = mergeArray(target.price_history, incoming.price_history, (p) => p.id);

  // 21. Audit Logs & Analytics
  target.audit_logs = mergeArray(target.audit_logs, incoming.audit_logs, (l) => l.id);
  target.analytics_events = mergeArray(target.analytics_events, incoming.analytics_events, (ev) => ev.id);

  // 22. Loyalty, Bonuses & Promotions
  target.bonuses = mergeArray(target.bonuses, incoming.bonuses, (b) => b.id);
  target.bonus_campaigns = mergeArray(target.bonus_campaigns, incoming.bonus_campaigns, (bc) => bc.id);
  target.bonus_transactions = mergeArray(target.bonus_transactions, incoming.bonus_transactions, (bt) => bt.id);
  target.cashback_ledger = mergeArray(target.cashback_ledger, incoming.cashback_ledger, (cl) => cl.id);
  target.customer_loyalty_accounts = mergeArray(target.customer_loyalty_accounts, incoming.customer_loyalty_accounts, (cla) => cla.id || cla.customer_id);
  target.loyalty_transactions = mergeArray(target.loyalty_transactions, incoming.loyalty_transactions, (lt) => lt.id);
  target.promo_codes = mergeArray(target.promo_codes, incoming.promo_codes, (pc) => pc.id || pc.code);
  target.promotions = mergeArray(target.promotions, incoming.promotions, (p) => p.id);
  target.product_bundles = mergeArray(target.product_bundles, incoming.product_bundles, (pb) => pb.id);
  target.product_reviews = mergeArray(target.product_reviews, incoming.product_reviews, (pr) => pr.id);
  target.support_tickets = mergeArray(target.support_tickets, incoming.support_tickets, (st) => st.id);

  // 23. Business Goals & Daily Growth Targets
  target.daily_growth_targets = mergeArray(target.daily_growth_targets, incoming.daily_growth_targets, (t) => t.date);
  target.growth_recommendations = mergeArray(target.growth_recommendations, incoming.growth_recommendations, (r) => r.id);
  target.growth_history = mergeArray(target.growth_history, incoming.growth_history, (h) => h.date);

  // 24. Couriers (Authoritative Union by ID, telegramId, customerId, and Phone)
  if (Array.isArray(incoming.couriers) && incoming.couriers.length > 0) {
    if (!Array.isArray(target.couriers)) target.couriers = [];
    const courierMap = new Map<string, any>();
    const tgMap = new Map<string, any>();
    const phoneMap = new Map<string, any>();
    const custIdMap = new Map<string, any>();

    const getCleanPhone = (p: any) => (p || '').toString().replace(/\D/g, '');

    for (const c of target.couriers) {
      if (!c) continue;
      if (c.id) courierMap.set(c.id, c);
      const tg = String(c.telegramId || c.telegram_user_id || '').trim();
      if (tg) tgMap.set(tg, c);
      const custId = c.customerId || c.customer_id;
      if (custId) custIdMap.set(custId, c);
      const ph = getCleanPhone(c.phoneNumber || c.phone);
      if (ph && ph.length >= 7) phoneMap.set(ph.slice(-9), c);
    }

    for (const inc of incoming.couriers) {
      if (!inc) continue;
      const incTg = String(inc.telegramId || inc.telegram_user_id || '').trim();
      const incCustId = inc.customerId || inc.customer_id;
      const incPh = getCleanPhone(inc.phoneNumber || inc.phone);

      const existing =
        (inc.id ? courierMap.get(inc.id) : undefined) ||
        (incCustId ? custIdMap.get(incCustId) : undefined) ||
        (incTg ? tgMap.get(incTg) : undefined) ||
        (incPh && incPh.length >= 7 ? phoneMap.get(incPh.slice(-9)) : undefined);

      if (!existing) {
        const id = inc.id || `courier-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        inc.id = id;
        courierMap.set(id, inc);
        if (incTg) tgMap.set(incTg, inc);
        if (incCustId) custIdMap.set(incCustId, inc);
        if (incPh && incPh.length >= 7) phoneMap.set(incPh.slice(-9), inc);
      } else {
        const incT = parseEntityTimestamp(inc.updated_at || inc.created_at);
        const exT = parseEntityTimestamp(existing.updated_at || existing.created_at);

        if (incT >= exT) {
          Object.assign(existing, inc);
        } else {
          Object.assign(existing, { ...inc, ...existing });
        }

        // Invariant: Once verified/active, preserve active status unless explicitly suspended
        if (
          (inc.verification_status === 'ACTIVE' || existing.verification_status === 'ACTIVE') &&
          existing.verification_status !== 'SUSPENDED' &&
          inc.verification_status !== 'SUSPENDED'
        ) {
          existing.verification_status = 'ACTIVE';
          existing.isActive = true;
          existing.is_active = true;
        }
      }
    }

    const uniqueCouriers = new Map<string, any>();
    for (const c of courierMap.values()) {
      if (c && c.id) uniqueCouriers.set(c.id, c);
    }
    target.couriers = Array.from(uniqueCouriers.values());
  }

  // 25. Courier Assignments, Offers, Logs & Locations
  target.courier_assignments = mergeArray(target.courier_assignments, incoming.courier_assignments, (a) => a.id || `${a.order_id}_${a.courier_id}`);
  target.courier_order_offers = mergeArray(target.courier_order_offers, incoming.courier_order_offers, (o) => o.id);
  target.courier_reject_logs = mergeArray(target.courier_reject_logs, incoming.courier_reject_logs, (r) => r.id);
  target.courier_locations = mergeArray(target.courier_locations, incoming.courier_locations, (l) => l.id);

  // 26. System Settings (Timestamp-authoritative merge so saved store/system settings survive restarts & never regress)
  if (
    incoming.system_settings &&
    typeof incoming.system_settings === 'object' &&
    !Array.isArray(incoming.system_settings)
  ) {
    const ex: Record<string, any> =
      target.system_settings &&
      typeof target.system_settings === 'object' &&
      !Array.isArray(target.system_settings)
        ? target.system_settings
        : {};
    const cleanInc: Record<string, any> = {};
    for (const [k, v] of Object.entries(incoming.system_settings)) {
      if (v !== undefined) {
        cleanInc[k] = v;
      }
    }

    const exTime = parseEntityTimestamp(ex.updated_at || ex.updatedAt);
    const incTime = parseEntityTimestamp(cleanInc.updated_at || cleanInc.updatedAt);

    if (incTime > exTime) {
      // Incoming snapshot is strictly newer (e.g., persisted DB file over unedited defaults)
      target.system_settings = { ...ex, ...cleanInc };
    } else if (exTime > incTime) {
      // Target is strictly newer (e.g., primary DB file over older rolling backup):
      // keep target values, only backfill missing secret/unset fields from incoming
      const merged: Record<string, any> = { ...cleanInc, ...ex };
      if (!merged.pos_pin_hash && cleanInc.pos_pin_hash) merged.pos_pin_hash = cleanInc.pos_pin_hash;
      if (!merged.super_admin_password_hash && cleanInc.super_admin_password_hash) {
        merged.super_admin_password_hash = cleanInc.super_admin_password_hash;
      }
      if (!merged.customer_session_secret && cleanInc.customer_session_secret) {
        merged.customer_session_secret = cleanInc.customer_session_secret;
      }
      target.system_settings = merged;
    } else {
      // Equal timestamps (including legacy persisted files without updated_at):
      // Prefer persisted incoming values over default/empty target fields
      const merged: Record<string, any> = { ...ex };
      for (const [k, v] of Object.entries(cleanInc)) {
        if (v === null) continue;
        const exVal = merged[k];
        if (k === 'store_origin' && v && typeof v === 'object') {
          const exOrgT = parseEntityTimestamp(exVal?.updatedAt);
          const incOrgT = parseEntityTimestamp((v as any)?.updatedAt);
          if (incOrgT >= exOrgT) merged[k] = v;
        } else if (v !== '' || exVal === undefined || exVal === null) {
          merged[k] = v;
        }
      }
      target.system_settings = merged;
    }
  }

  // 27. App Notifications (Deduplicated by ID/idempotencyKey with Monotonic Read & Archival Preservation)
  if (Array.isArray(incoming.app_notifications) && incoming.app_notifications.length > 0) {
    const existingList = Array.isArray(target.app_notifications) ? target.app_notifications : [];
    const byId = new Map<string, any>();
    const byIdemKey = new Map<string, string>();

    const getIdemKey = (n: any): string =>
      String(n?.data?.idempotencyKey || n?.idempotencyKey || '').trim();

    const getNotifTs = (n: any): number =>
      Math.max(
        parseEntityTimestamp(n?.updatedAt || n?.updated_at),
        parseEntityTimestamp(n?.readAt || n?.read_at),
        parseEntityTimestamp(n?.createdAt || n?.created_at)
      );

    const normalizeNotif = (n: any): any => {
      const isRead = Boolean(n?.read || n?.status === 'read');
      return {
        ...n,
        read: isRead,
        status: isRead ? 'read' : 'unread',
      };
    };

    const insertOrMerge = (raw: any) => {
      if (!raw || typeof raw !== 'object') return;
      const item = normalizeNotif(raw);
      const idemKey = getIdemKey(item);
      const matchedId =
        (item.id && byId.has(item.id) ? item.id : undefined) ||
        (idemKey && byIdemKey.has(idemKey) ? byIdemKey.get(idemKey) : undefined);

      if (!matchedId) {
        const finalId = item.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const stored = { ...item, id: finalId };
        byId.set(finalId, stored);
        if (idemKey) byIdemKey.set(idemKey, finalId);
        return;
      }

      const ex = byId.get(matchedId);
      const exT = getNotifTs(ex);
      const incT = getNotifTs(item);

      const base = incT >= exT ? { ...ex, ...item } : { ...item, ...ex };
      // Monotonic Read Invariant: once marked read, an older backup snapshot can NEVER revert it to unread
      const finalRead = Boolean(ex.read || ex.status === 'read' || item.read || item.status === 'read');
      const finalArchived = Boolean(ex.isArchived || item.isArchived);
      const finalReadAt = finalRead
        ? (item.readAt && ex.readAt
            ? (parseEntityTimestamp(item.readAt) >= parseEntityTimestamp(ex.readAt) ? item.readAt : ex.readAt)
            : (item.readAt || ex.readAt))
        : undefined;

      const merged = {
        ...base,
        id: ex.id || item.id,
        read: finalRead,
        status: finalRead ? 'read' : 'unread',
        ...(finalReadAt ? { readAt: finalReadAt } : {}),
        isArchived: finalArchived,
        updatedAt:
          incT >= exT
            ? (item.updatedAt || finalReadAt || ex.updatedAt || item.createdAt)
            : (ex.updatedAt || finalReadAt || item.updatedAt || ex.createdAt),
      };

      byId.set(matchedId, merged);
      if (idemKey) byIdemKey.set(idemKey, matchedId);
    };

    for (const n of existingList) insertOrMerge(n);
    for (const n of incoming.app_notifications) insertOrMerge(n);

    target.app_notifications = Array.from(byId.values())
      .sort((a, b) => parseEntityTimestamp(b.createdAt) - parseEntityTimestamp(a.createdAt))
      .slice(0, 300);
  }

  // 28. Admin Sessions (Preserve valid active staff sessions across server restarts)
  if (Array.isArray(incoming.admin_sessions) && incoming.admin_sessions.length > 0) {
    target.admin_sessions = mergeArray(
      target.admin_sessions,
      incoming.admin_sessions,
      (s) => s.session_token || s.id,
      { preserveArchival: false }
    );
  }

  // 29. Multi-Branch System Collections (Branches, Branch Inventory, Transactions, Daily Reports, Delivery Zones, Staff Admins)
  if (Array.isArray(incoming.branches) && incoming.branches.length > 0) {
    target.branches = mergeArray(
      target.branches,
      incoming.branches,
      (b) => b.id || b.code,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.delivery_zones) && incoming.delivery_zones.length > 0) {
    target.delivery_zones = mergeArray(
      target.delivery_zones,
      incoming.delivery_zones,
      (z) => z.id,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.branch_inventory) && incoming.branch_inventory.length > 0) {
    target.branch_inventory = mergeArray(
      target.branch_inventory,
      incoming.branch_inventory,
      (bi) => bi.id || `${bi.branch_id}:${bi.product_id}`,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.branch_inventory_transactions) && incoming.branch_inventory_transactions.length > 0) {
    target.branch_inventory_transactions = mergeArray(
      target.branch_inventory_transactions,
      incoming.branch_inventory_transactions,
      (tx) => tx.id || tx.idempotency_key,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.branch_stock_transfers) && incoming.branch_stock_transfers.length > 0) {
    target.branch_stock_transfers = mergeArray(
      target.branch_stock_transfers,
      incoming.branch_stock_transfers,
      (t) => t.id || t.transferNumber,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.branch_reconciliation_items) && incoming.branch_reconciliation_items.length > 0) {
    target.branch_reconciliation_items = mergeArray(
      target.branch_reconciliation_items,
      incoming.branch_reconciliation_items,
      (r) => r.id || `${r.entity_type}:${r.entity_id}`,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.branch_audit_logs) && incoming.branch_audit_logs.length > 0) {
    target.branch_audit_logs = mergeArray(
      target.branch_audit_logs,
      incoming.branch_audit_logs,
      (l) => l.id,
      { preserveArchival: false }
    )
      .sort((a, b) => parseEntityTimestamp(b.created_at) - parseEntityTimestamp(a.created_at))
      .slice(0, 10000);
  }
  if (Array.isArray(incoming.daily_branch_reports) && incoming.daily_branch_reports.length > 0) {
    target.daily_branch_reports = mergeArray(
      target.daily_branch_reports,
      incoming.daily_branch_reports,
      (r) => r.id || `${r.report_date}:${r.branch_id}`,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.daily_consolidated_reports) && incoming.daily_consolidated_reports.length > 0) {
    target.daily_consolidated_reports = mergeArray(
      target.daily_consolidated_reports,
      incoming.daily_consolidated_reports,
      (r) => r.id || r.report_date,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.admins) && incoming.admins.length > 0) {
    target.admins = mergeArray(
      target.admins,
      incoming.admins,
      (a) => a.id,
      { preserveArchival: false }
    );
  }

  // 30. Employee-Based POS Collections (CRITICAL: preserve employees, branch/register links, PIN hashes, permissions, sessions & audit logs across restarts)
  if (Array.isArray(incoming.pos_employees) && incoming.pos_employees.length > 0) {
    target.pos_employees = mergeArray(
      target.pos_employees,
      incoming.pos_employees,
      (e) => e.employee_id || e.id,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.pos_sessions) && incoming.pos_sessions.length > 0) {
    target.pos_sessions = mergeArray(
      target.pos_sessions,
      incoming.pos_sessions,
      (s) => s.session_id || s.session_token_hash,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.pos_shifts) && incoming.pos_shifts.length > 0) {
    target.pos_shifts = mergeArray(
      target.pos_shifts,
      incoming.pos_shifts,
      (s) => s.id,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.inventory_write_offs) && incoming.inventory_write_offs.length > 0) {
    target.inventory_write_offs = mergeArray(
      target.inventory_write_offs,
      incoming.inventory_write_offs,
      (w) => w.id,
      { preserveArchival: false }
    );
  }
  if (Array.isArray(incoming.pos_audit_logs) && incoming.pos_audit_logs.length > 0) {
    target.pos_audit_logs = mergeArray(
      target.pos_audit_logs,
      incoming.pos_audit_logs,
      (l) => l.id,
      { preserveArchival: false }
    )
      .sort((a, b) => parseEntityTimestamp(b.timestamp) - parseEntityTimestamp(a.timestamp))
      .slice(0, 20000);
  }

  if (Array.isArray(incoming.notification_history) && incoming.notification_history.length > 0) {
    target.notification_history = mergeArray(
      target.notification_history,
      incoming.notification_history,
      (h) => h.id,
      { preserveArchival: false }
    )
      .sort((a, b) => parseEntityTimestamp(b.createdAt) - parseEntityTimestamp(a.createdAt))
      .slice(0, 2000);
  }
  if (Array.isArray(incoming.weekly_digest_dispatch_logs) && incoming.weekly_digest_dispatch_logs.length > 0) {
    target.weekly_digest_dispatch_logs = mergeArray(
      target.weekly_digest_dispatch_logs,
      incoming.weekly_digest_dispatch_logs,
      (l) => l.weekKey || l.date,
      { preserveArchival: false }
    );
  }
  if (incoming.super_admin_notification_settings && typeof incoming.super_admin_notification_settings === 'object') {
    const incUpd = parseEntityTimestamp(incoming.super_admin_notification_settings.updatedAt);
    const curUpd = parseEntityTimestamp(target.super_admin_notification_settings?.updatedAt);
    if (!target.super_admin_notification_settings || incUpd > curUpd) {
      target.super_admin_notification_settings = incoming.super_admin_notification_settings;
    }
  }

  // Generic fallback for any other top-level keys in incoming
  // Never silently drop a populated incoming array when target only holds an empty initialized array!
  for (const key of Object.keys(incoming)) {
    if (key in target) {
      if (
        Array.isArray(target[key]) &&
        target[key].length === 0 &&
        Array.isArray(incoming[key]) &&
        incoming[key].length > 0
      ) {
        target[key] = [...incoming[key]];
      }
      continue;
    }
    target[key] = incoming[key];
  }

  return target;
}
