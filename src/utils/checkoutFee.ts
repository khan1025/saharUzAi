import type { DeliveryMethod } from '../types';

export function deliveryPrice(method: DeliveryMethod, standard: number, express: number,
  branch: { eligible?: boolean; delivery_fee?: number; is_default_branch?: boolean } | null,
  hasDistance: boolean) {
  if (method === 'pickup') return 0;
  if (branch?.eligible && !(hasDistance && branch.is_default_branch) &&
      typeof branch.delivery_fee === 'number' && Number.isFinite(branch.delivery_fee) &&
      branch.delivery_fee >= 0) return branch.delivery_fee;
  return method === 'express_30min' ? express : standard;
}
