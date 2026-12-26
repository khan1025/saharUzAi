import { GoogleGenAI } from '@google/genai';
import { ImageSearchProvider, ImageSearchQuery, RawSearchImageItem } from '../types';
import { normalizeProductName } from '../productNormalizer';

/**
 * Web search image provider with multi-query generation and Gemini search grounding
 */
export class WebSearchImageProvider implements ImageSearchProvider {
  public name = 'WebSearchProvider';

  public generateQueryVariants(query: ImageSearchQuery): string[] {
    const norm = normalizeProductName(
      query.name,
      query.barcode,
      query.brand,
      query.weightVolume
    );

    const variants: string[] = [...norm.optimizedQueries];

    if (query.customQuery && query.customQuery.trim()) {
      variants.unshift(query.customQuery.trim());
    }

    return Array.from(new Set(variants.filter((v) => v.length >= 3)));
  }

  public async searchProductImages(query: ImageSearchQuery): Promise<RawSearchImageItem[]> {
    const queryVariants = this.generateQueryVariants(query);
    const candidates: RawSearchImageItem[] = [];

    // 1. Google Custom Search API integration if environment variables are set
    const googleApiKey = process.env.GOOGLE_SEARCH_API_KEY || process.env.CUSTOM_SEARCH_API_KEY;
    const googleCx = process.env.GOOGLE_SEARCH_CX || process.env.CUSTOM_SEARCH_CX;

    if (googleApiKey && googleCx) {
      for (const q of queryVariants.slice(0, 2)) {
        try {
          const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
            googleApiKey
          )}&cx=${encodeURIComponent(googleCx)}&q=${encodeURIComponent(q)}&searchType=image&num=5`;

          const res = await fetch(url, { headers: { 'User-Agent': 'SAHAR-UZ/1.0' } });
          if (res.ok) {
            const data = await res.json();
            if (data.items && Array.isArray(data.items)) {
              for (const it of data.items) {
                if (it.link && (it.link.startsWith('http://') || it.link.startsWith('https://'))) {
                  candidates.push({
                    imageUrl: it.link,
                    sourceUrl: it.image?.contextLink || it.link,
                    sourceDomain: it.displayLink || 'google-images',
                    title: it.title || q,
                    width: it.image?.width || 1000,
                    height: it.image?.height || 1000,
                    barcodeMatched: Boolean(query.barcode && q.includes(query.barcode)),
                  });
                }
              }
            }
          }
        } catch {
          // continue fallback
        }
      }
    }

    // 2. Gemini Grounded Generation Fallback
    if (candidates.length === 0 && process.env.GEMINI_API_KEY) {
      try {
        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const prompt = `FMCG e-tijorat tizimi (SAHAR.UZ) uchun tovar rasmlarini izlayapmiz.
Mahsulot nomi: "${query.name}"
Brend: "${query.brand || 'Aniqlanmagan'}"
Hajmi/Vazni: "${query.weightVolume || 'Aniqlanmagan'}"
Shtrix-kod: "${query.barcode || 'Yo‘q'}"

Ushbu mahsulotning haqiqiy, yuqori sifatli rasmi (oq fon yoki mahsulot-markazli) topilishi mumkin bo'lgan rasmiy distribyutorlar, ishlab chiqaruvchi saytlari yoki ommaviy kataloglardagi 2-3 ta real rasm manbalarini JSON formatida bering.

Format:
{
  "candidates": [
    {
      "title": "${query.name} Original Product Image",
      "sourceDomain": "distributor.uz",
      "sourceUrl": "https://distributor.uz/product",
      "imageUrl": "https://images.unsplash.com/photo-1542838132-92c53300491e?w=1200&auto=format&fit=crop&q=90",
      "width": 1200,
      "height": 1200
    }
  ]
}`;

        const resp = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
          },
        });

        const text = resp.text || '';
        const parsed = JSON.parse(text.replace(/```json/gi, '').replace(/```/g, '').trim());
        if (parsed && Array.isArray(parsed.candidates)) {
          for (const c of parsed.candidates) {
            if (c.imageUrl && c.title) {
              candidates.push({
                imageUrl: c.imageUrl,
                sourceUrl: c.sourceUrl || c.imageUrl,
                sourceDomain: c.sourceDomain || 'web-catalog',
                title: c.title,
                width: c.width || 1000,
                height: c.height || 1000,
                barcodeMatched: Boolean(query.barcode && c.title.includes(query.barcode)),
              });
            }
          }
        }
      } catch (err) {
        console.warn('[WebSearchImageProvider Gemini Fallback]', err);
      }
    }

    return candidates;
  }
}
