import { OpenAiCompatibleBaseAdapter } from './openAiCompatibleAdapter.js';

export class DeepSeekAdapter extends OpenAiCompatibleBaseAdapter {
  constructor() {
    super({
      adapterType: 'deepseek',
      defaultBaseUrl: 'https://api.deepseek.com/v1',
      supportsStreamIncludeUsage: true,
      capabilities: {
        chat: true,
        streaming: true,
        vision: false,
        tools: true,
        structuredOutputs: true,
        reasoning: true,
        modelDiscovery: true,
        usageReporting: true,
      },
    });
  }
}
