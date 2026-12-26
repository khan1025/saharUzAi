import { ImageSearchProvider, ImageSearchQuery, RawSearchImageItem } from '../types';

/**
 * OpenFoodFacts global open database provider for real food, beverage & grocery product images
 * Slogan: "Sahardan arzon narxlar!"
 */
export class OpenFoodFactsProvider implements ImageSearchProvider {
  public name = 'OpenFoodFacts';

  private resolveBestImageUrl(product: any): { highResUrl: string; thumbUrl?: string } | null {
    if (!product) return null;

    // Check selected images structure first (often contains highest resolution display images)
    let bestUrl =
      product.selected_images?.front?.display?.en ||
      product.selected_images?.front?.display?.ru ||
      product.selected_images?.front?.display?.uz ||
      product.image_front_url ||
      product.image_url;

    if (!bestUrl && product.images) {
      // Find front image in images dict
      const frontKey = Object.keys(product.images).find((k) => k.startsWith('front_') || k === 'front');
      if (frontKey && product.images[frontKey]?.rev) {
        // e.g. code: 4680036912629 -> path: 468/003/691/2629
        const code = String(product.code || '').replace(/\D/g, '');
        if (code.length >= 8) {
          const p1 = code.slice(0, 3);
          const p2 = code.slice(3, 6);
          const p3 = code.slice(6, 9);
          const p4 = code.slice(9);
          bestUrl = `https://images.openfoodfacts.org/images/products/${p1}/${p2}/${p3}/${p4}/front_en.${product.images[frontKey].rev}.full.jpg`;
        }
      }
    }

    if (!bestUrl) return null;

    // Convert .400.jpg or .200.jpg to .full.jpg for crisp quality
    let highResUrl = bestUrl;
    if (highResUrl.includes('.400.jpg')) {
      highResUrl = highResUrl.replace('.400.jpg', '.full.jpg');
    } else if (highResUrl.includes('.200.jpg')) {
      highResUrl = highResUrl.replace('.200.jpg', '.full.jpg');
    }

    return {
      highResUrl,
      thumbUrl: product.image_front_small_url || product.image_front_thumb_url || bestUrl,
    };
  }

  public async searchProductImages(query: ImageSearchQuery): Promise<RawSearchImageItem[]> {
    const candidates: RawSearchImageItem[] = [];
    const barcode = (query.barcode || '').trim().replace(/[^0-9]/g, '');

    const browserHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 SAHAR.UZ/2.0',
      Accept: 'application/json',
    };

    // 1. Primary search: exact Barcode lookup
    if (barcode && barcode.length >= 8) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);

        const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json`, {
          signal: controller.signal,
          headers: browserHeaders,
        });
        clearTimeout(timeout);

        if (res.ok) {
          const data = await res.json();
          if (data && data.status === 1 && data.product) {
            const p = data.product;
            const title = p.product_name || p.product_name_ru || p.product_name_en || query.name;
            const brand = p.brands || '';
            const quantity = p.quantity || '';
            const fullTitle = `${title} ${brand} ${quantity}`.trim();

            const imgUrls = this.resolveBestImageUrl(p);
            if (imgUrls?.highResUrl) {
              candidates.push({
                imageUrl: imgUrls.highResUrl,
                sourceUrl: `https://world.openfoodfacts.org/product/${barcode}`,
                sourceDomain: 'openfoodfacts.org',
                title: fullTitle,
                width: 1000,
                height: 1000,
                barcodeMatched: true,
                licenseInfo: 'Open Database License (ODbL) / Open Food Facts',
              });

              if (imgUrls.thumbUrl && imgUrls.thumbUrl !== imgUrls.highResUrl) {
                candidates.push({
                  imageUrl: imgUrls.thumbUrl,
                  sourceUrl: `https://world.openfoodfacts.org/product/${barcode}`,
                  sourceDomain: 'openfoodfacts.org',
                  title: `${fullTitle} (Standard)`,
                  width: 400,
                  height: 400,
                  barcodeMatched: true,
                  licenseInfo: 'Open Database License (ODbL) / Open Food Facts',
                });
              }
            }
          }
        }
      } catch {
        // Silently continue
      }
    }

    // 2. Secondary search: text query search if no barcode candidate was found
    if (candidates.length === 0 && query.name && query.name.trim().length >= 3) {
      try {
        const searchTerm = (query.customQuery || query.name)
          .replace(/[^\w\s\u0400-\u04FF]/gi, ' ')
          .trim();

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);

        const searchUrl = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          searchTerm
        )}&search_simple=1&action=process&json=1&page_size=4`;

        const res = await fetch(searchUrl, {
          signal: controller.signal,
          headers: browserHeaders,
        });
        clearTimeout(timeout);

        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.products)) {
            for (const p of data.products) {
              const imgUrls = this.resolveBestImageUrl(p);
              if (imgUrls?.highResUrl) {
                const title = p.product_name || p.product_name_ru || p.product_name_en || query.name;
                const brand = p.brands || '';
                const fullTitle = `${title} ${brand}`.trim();

                candidates.push({
                  imageUrl: imgUrls.highResUrl,
                  sourceUrl: `https://world.openfoodfacts.org/product/${p.code || ''}`,
                  sourceDomain: 'openfoodfacts.org',
                  title: fullTitle,
                  width: 1000,
                  height: 1000,
                  barcodeMatched: Boolean(barcode && p.code === barcode),
                  licenseInfo: 'Open Database License (ODbL) / Open Food Facts',
                });

                if (candidates.length >= 3) break;
              }
            }
          }
        }
      } catch {
        // Silently continue
      }
    }

    return candidates;
  }
}
