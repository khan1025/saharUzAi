import { OpenAiCompatibleBaseAdapter } from './openAiCompatibleAdapter.js';

export class OpenAiAdapter extends OpenAiCompatibleBaseAdapter {
  constructor() {
    super({
      adapterType: 'openai',
      defaultBaseUrl: 'https://api.openai.com/v1',
      supportsStreamIncludeUsage: true,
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
