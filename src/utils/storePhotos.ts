import type { Product } from '../types';

// Generic seed pictures reviewed against the catalogue. Only suppress the original
// ID + stock-image pair. Replacement photos and other products are unaffected.
const seedPhotos: Record<string, string> = {
  "mb-prod-water": "/photo-1542838132-92c53300491e",
  "mb-prod-coffee": "/photo-1542838132-92c53300491e",
  "mb-prod-tea": "/photo-1542838132-92c53300491e",
  "prod-piyoz-1": "/photo-1618512496248-a07fe83aa8cb",
  "prod-ich-1": "/photo-1622483767028-3f66f32aef97",
  "prod-ich-coca-05": "/photo-1622483767028-3f66f32aef97",
  "prod-ich-coca-zero": "/photo-1554866585-cd94860890b7",
  "prod-ich-2": "/photo-1624517452488-04869289c4ca",
  "prod-ich-3": "/photo-1625772299848-391b6a87d7b3",
  "prod-ich-4": "/photo-1622483767028-3f66f32aef97",
  "prod-1791876650468-774": "/photo-1606312619070-d48b4c652a52",
  "prod-1791876586927-139": "/photo-1587049352846-4a222e784d38",
  "prod-1791713852637-270": "/photo-1488477181946-6428a0291777",
  "prod-1791713852620-854": "/photo-1488477181946-6428a0291777",
  "prod-1791713852604-688": "/photo-1559561853-08451507cbe7",
  "prod-1791713852583-91": "/photo-1559561853-08451507cbe7",
  "prod-1791713852562-79": "/photo-1559561853-08451507cbe7",
  "prod-1791713852235-967": "/photo-1488477181946-6428a0291777",
  "prod-1791713852017-201": "/photo-1614632537423-1e6c2e7e0aab",
  "prod-1791713851994-268": "/photo-1614632537423-1e6c2e7e0aab",
  "prod-1791713851974-609": "/photo-1614632537423-1e6c2e7e0aab",
  "prod-1791713851717-637": "/photo-1509440159596-0249088772ff",
  "prod-1791713851693-227": "/photo-1612927601601-6638404737ce",
  "prod-1791713851671-437": "/photo-1612927601601-6638404737ce",
  "prod-1791713851402-40": "/photo-1606312619070-d48b4c652a52",
  "prod-1791713851380-387": "/photo-1522337360788-8b13dee7a37e",
  "prod-1791713851357-211": "/photo-1522337360788-8b13dee7a37e",
  "prod-1791713851335-354": "/photo-1584308666744-24d5c474f2ae",
  "prod-1791713851040-812": "/photo-1556881286-fc6915169721",
  "prod-1791713851023-407": "/photo-1556881286-fc6915169721",
  "prod-1791713850965-629": "/photo-1625772299848-391b6a87d7b3",
  "prod-1791713850948-868": "/photo-1513558161293-cdaf765ed2fd"
};

export function storePhotos(p:Product, option?:string) {
  const photos = new Set<string>();
  for (const value of [option, ...(['MISSING','REJECTED'].includes(p.image_verification_status || '') ? [] : [p.image,...(p.images || [])])]) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const url=value.trim();
    if (seedPhotos[p.id] && url.split(/[?#]/,1)[0] === 'https://images.unsplash.com'+seedPhotos[p.id]) continue;
    photos.add(url);
  }
  return [...photos];
}
