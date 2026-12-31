import type { CartItem, Product, Order, OrderItem, LoyaltyTransaction } from '../types';
import { canSellVariant, storeOffer } from './storeOffer';

export function reorderKey(item: {productId: string; variantId?: string}) {
  return item.variantId ? JSON.stringify([item.productId,item.variantId]) : item.productId;
}

export function reorderPack(p: Product, line: OrderItem) {
  const variantId = line.variant_id || line.variantId;
  const variant = p.variants?.find(v => v.id === variantId);
  const offer = storeOffer(p);
  const available = offer.available && p.customer_visibility !== 'HIDDEN' && p.status !== 'archived'
    && p.is_active !== false && (variantId ? !!variant && canSellVariant(variant) : !offer.options);
  const stock = available ? Math.min(variant?.stockQuantity ?? Infinity,
    p.stock_quantity ?? p.stockQuantity ?? variant?.stockQuantity ?? 0) : 0;
  const price = variantId ? variant?.price : p.price;
  return { variantId, variantName: variant?.variantName || line.variant_name_snapshot,
    price, stock, old:variantId ? variant?.oldPrice : p.old_price ?? p.oldPrice };
}

export function basketSavings(cart:CartItem[]) {
  return Math.round(cart.reduce((sum,line)=>{
    const v = line.variantId || line.variant_id;
    const old = v ? line.product.variants?.find(x=>x.id===v)?.oldPrice :
      line.product.oldPrice ?? line.product.old_price;
    if (!old || !Number.isFinite(old) || old <= line.product.price || line.bundle_id) return sum;
    return sum + (old-line.product.price)*line.quantity;
  },0));
}

const pairings = [
  [/non\b|хлеб|батон/i, /sariyog|pishloq|масло|сыр/i],
  [/choy|чай|qahva|кофе/i, /pechen|печен|shakar|сахар|shokolad|шоколад/i],
  [/sut\b|молоко/i, /yorma|хлопья|pechen|печен/i],
  [/cola|кола|pepsi|пепси|fanta|фанта/i, /chips|чипс|lays|lay.s|yong.oq|орех/i],
  [/guruch|рис\b/i, /sabzi|piyoz|морков|лук/i],
] as const;
const name = (p:Product) => [p.nameUz,p.name_uz,p.nameRu,p.name_ru].join(' ');
export function suggestForBasket(cart:CartItem[], products:Product[]) {
  if (!cart.length) return [];
  const excluded = new Set(cart.map(i=>i.product.id));
  const groups = new Set(cart.map(i=>i.product.category_id || i.product.categoryId).filter(Boolean));
  const inCart = cart.map(i=>name(i.product)).join(' ');
  const matches = pairings.flatMap(([a,b])=>a.test(inCart)?[b]:b.test(inCart)?[a]:[]);
  const paired:Product[]=[], related:Product[]=[];
  for (const p of products) {
    if (excluded.has(p.id) || p.is_active===false || p.isVariantChild || p.is_variant_child ||
      p.status==='archived' || p.customer_visibility==='HIDDEN' || ('visibility' in p && p.visibility==='HIDDEN') ||
      (p.lifecycle_status && p.lifecycle_status!=='ACTIVE')) continue;
    const pairedItem=matches.some(pattern=>pattern.test(name(p)));
    if (!pairedItem && !groups.has(p.category_id || p.categoryId)) continue;
    if (!storeOffer(p).available) continue;
    excluded.add(p.id);
    (pairedItem ? paired : related).push(p);
    if (paired.length===2) break;
  }
  return paired.concat(related).slice(0,2);
}

export function loyaltyCredit(tx: Pick<LoyaltyTransaction,'type'|'points'>) {
  return tx.type !== 'REDEEMED' && tx.type !== 'EXPIRED' && tx.points >= 0;
}

export function exactOrder(orders:Order[], value:string) {
  const key=value.trim().replace(/^(?:[#№]|no\.?)\s*/i,'').toLowerCase();
  if (!key) return undefined;
  return orders.find(o=>o.id?.toLowerCase()===key) || orders.find(o=>{
    const number=(o.order_number || o.orderNumber || '').toLowerCase().replace(/^[#№]\s*/,'');
    return number && number.replace(/^shr-/,'')===key.replace(/^shr-/,'');
  });
}
