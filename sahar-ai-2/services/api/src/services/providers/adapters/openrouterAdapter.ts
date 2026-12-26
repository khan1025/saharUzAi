import { OpenAiCompatibleBaseAdapter } from './openAiCompatibleAdapter.js';

export class OpenRouterAdapter extends OpenAiCompatibleBaseAdapter {
  constructor() {
    super({
      adapterType: 'openrouter',
      defaultBaseUrl: 'https://openrouter.ai/api/v1',
      supportsStreamIncludeUsage: true,
      extraHeaders: () => ({
        'HTTP-Referer': 'https://sahar-ai.local',
        'X-Title': 'SAHAR AI 2.0',
      }),
      extractProviderCostUsd: (payload) => {
        const usage = payload.usage as Record<string, unknown> | undefined;
        if (usage && typeof usage.cost === 'number' && Number.isFinite(usage.cost) && usage.cost >= 0) {
          return usage.cost;
        }
        return null;
      },
      capabilities: {
        chat: true,
        streaming: true,
        vision: true,
        tools: true,
        structuredOutputs: true,
        reasoning: true,
        modelDiscovery: true,
        usageReporting: true,
      },
    });
  }
}
