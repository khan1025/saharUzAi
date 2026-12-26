import { ImageSearchProvider, ImageSearchQuery, RawSearchImageItem } from '../types';
import { CuratedProductImageProvider } from './CuratedProductCatalog';
import { OpenFoodFactsProvider } from './OpenFoodFactsProvider';
import { WebSearchImageProvider } from './WebSearchImageProvider';

export class CompositeImageSearchProvider implements ImageSearchProvider {
  public name = 'CompositeImageSearchProvider';
  private providers: ImageSearchProvider[];

  constructor() {
    this.providers = [
      new CuratedProductImageProvider(),
      new OpenFoodFactsProvider(),
      new WebSearchImageProvider(),
    ];
  }

  public async searchProductImages(query: ImageSearchQuery): Promise<RawSearchImageItem[]> {
    const allResults: RawSearchImageItem[] = [];
    const seenUrls = new Set<string>();

    for (const provider of this.providers) {
      try {
        const results = await provider.searchProductImages(query);
        for (const item of results) {
          if (!item.imageUrl || seenUrls.has(item.imageUrl)) continue;
          seenUrls.add(item.imageUrl);
          allResults.push(item);
        }

        // Keep searching if we don't have at least 3 high-quality options yet
        if (allResults.length >= 3) {
          break;
        }
      } catch (err) {
        console.warn(`[CompositeImageProvider] Provider ${provider.name} warning:`, err);
      }
    }

    return allResults;
  }
}

export const compositeImageProvider = new CompositeImageSearchProvider();
