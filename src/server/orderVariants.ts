import type { Product } from '../types';

type Line = {productId: string; variantId?: string; quantity: number};

// One accumulator per validation pass. Re-read inside the inventory lock.
export function variantQuote() {
  const quantities = new Map<string, number>();
  return (line: Line, product: Pick<Product, 'variants'>) => {
    const id = line.variantId;
    if (id == null) return undefined;
    const variant = typeof id === 'string' && id.trim()
      ? product.variants?.find(v => v.id === id) : undefined;
    const key = JSON.stringify([line.productId, id]);
    const count = (quantities.get(key) ?? 0) + line.quantity;
    quantities.set(key, count);
    if (!variant || variant.isAvailable === false || variant.status === 'pending' ||
        variant.status === 'out_of_stock' || !Number.isFinite(variant.price) ||
        variant.price <= 0 || !Number.isFinite(variant.stockQuantity) ||
        count > (variant.stockQuantity ?? 0) + 0.0001) return null;
    return variant.price;
  };
}
