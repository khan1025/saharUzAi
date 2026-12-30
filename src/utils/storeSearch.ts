import type { Product } from '../types';
import { matchesProductSearch, normalizeForSearch, toLatin } from './productNameNormalizer';

function words(text: string) {
  return normalizeForSearch(toLatin(text.toLowerCase().replace(/[’ʼʻ]/g, "'")))
    .replace(/\b(?:koka|coca)\s*(?:kola|cola)\b/g, 'coca cola')
    .replace(/\bkola\b/g, 'cola').split(' ').filter(Boolean);
}

// A single substitution, insertion, deletion or transposition. Never correct codes.
function nearby(a: string, b: string) {
  if (Math.abs(a.length-b.length)>1 || a===b) return false;
  if (a.length>b.length) return nearby(b,a);
  let i=0;
  while(i<a.length && a[i]===b[i]) i++;
  if(a.length<b.length) return a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}

export function searchStore(products: Product[], input: string) {
  const query=input.trim();
  if (!query) return {items:products, suggestion:''};
  const tokens=words(query);
  const cola=tokens.includes('cola');
  const allowHint=tokens.length===1 && /^[a-z]{4,24}$/.test(tokens[0]) && !/\d/.test(query);
  const hints=new Map<string,number>();
  const items=products.filter(product=>{
    if (!cola && matchesProductSearch(product,query)) return true;
    if (!cola && !allowHint) return false;
    const name=[product.nameUz,product.name_uz,product.nameRu,product.name_ru,product.brand,...(product.variants ?? []).map(v=>v.variantName)].filter(Boolean).join(' ');
    if (cola) {
      const terms=words(name);
      if (tokens.every(token=>terms.includes(token))) return true;
      if (tokens.length===1) return [product.sku,product.barcode,...(product.variants??[]).flatMap(v=>[v.sku,v.barcode])]
        .some(code=>code?.toLowerCase()===query.toLowerCase());
    }
    if(cola && matchesProductSearch(product,query)) return true;
    if(allowHint) {
      for(const word of new Set(words(name))) {
        if(/^[a-z]{3,25}$/.test(word) && nearby(tokens[0],word))
          hints.set(word,(hints.get(word)??0)+1);
      }
    }
    return false;
  });
  const suggestion=items.length ? '' : ([...hints].sort((a,b)=>b[1]-a[1])[0]?.[0] ?? '');
  return {items,suggestion};
}
