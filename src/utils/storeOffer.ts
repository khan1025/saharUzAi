import type { Product, ProductVariant } from '../types';

export function canSellVariant(v: ProductVariant) {
  return v.isAvailable !== false && v.status !== 'pending' && v.status !== 'out_of_stock'
    && Number.isFinite(v.price) && v.price > 0 && Number.isFinite(v.stockQuantity) && v.stockQuantity > 0;
}

export function storeOffer(p: Product) {
  const variants = (p.variants ?? []).filter(canSellVariant);
  const first = variants.reduce<ProductVariant | undefined>((best, v) =>
    !best || v.price < best.price ? v : best, undefined);
  const options = !!(p.has_variants || p.hasVariants || p.variants?.length);
  const weighted = !options && !!(p.is_weighted || p.isWeighted || p.unit === 'kg' || p.sale_unit === 'kg');
  const price = options ? first?.price : p.price;
  const old = options ? first?.oldPrice : p.oldPrice ?? p.old_price;
  const available = p.is_available !== false && p.inStock !== false && p.status !== 'out_of_stock'
    && !!price && Number.isFinite(price) && price > 0
    && (options || ((p.stock_quantity ?? Infinity) > 0 && (p.stockQuantity ?? Infinity) > 0));
  return {options, weighted, available, first, price, old, count:variants.length};
}

// Only compare single packs with an explicit mass or volume. A title such as
// "6 x 330 ml" cannot be priced from the last number alone.
export function packInfo(p: Product, price: number, v?: ProductVariant) {
  const weight = p.net_weight ?? p.netWeight;
  const volume = p.net_volume ?? p.netVolume;
  const wUnit = p.net_weight_unit ?? p.netWeightUnit;
  const vUnit = p.net_volume_unit ?? p.netVolumeUnit;
  const units = p.items_per_package ?? p.itemsPerPackage ?? 1;
  const source = v ? v.weight || v.variantName :
    (volume && vUnit ? volume + ' ' + vUnit : weight && wUnit ? weight + ' ' + wUnit :
      p.weight_volume_display || p.weightVolumeDisplay || p.weight_volume ||
      p.nameUz || p.name_uz || p.nameRu || p.name_ru);
  if (!source || !Number.isFinite(price) || price <= 0 || units > 1 ||
      /\d\s*[xх×*+]\s*\d|(?:ml|kg|g|l|г|кг|л|мл)\s*[xх×*+]\s*\d/i.test(source)) return;
  const matches = [...source.matchAll(/(?:^|[\s(—-])(\d+(?:[.,]\d+)?)\s*(kg|кг|gr|g|г|ml|мл|litr|литр|l|л)(?=$|[\s)–—-])/gi)];
  if (matches.length !== 1) return;
  const [,text,raw] = matches[0];
  const n = Number(text.replace(',','.'));
  if (!Number.isFinite(n) || n <= 0) return;
  const unit = raw.toLowerCase();
  const small = /^(g|gr|г|ml|мл)$/.test(unit);
  const litre = /[lл]/.test(unit);
  const amount = small ? n / 1000 : n;
  const per = Math.round(price / amount);
  if (!Number.isSafeInteger(per) || per < 1) return;
  return {size:n, unit:litre ? (small ? 'ml' : 'L') : (small ? 'g' : 'kg'),
    base:litre ? 'L' : 'kg', per};
}
