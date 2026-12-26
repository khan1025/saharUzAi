import { OpenAiCompatibleBaseAdapter } from './openAiCompatibleAdapter.js';

export class GroqAdapter extends OpenAiCompatibleBaseAdapter {
  constructor() {
    super({
      adapterType: 'groq',
      defaultBaseUrl: 'https://api.groq.com/openai/v1',
      supportsStreamIncludeUsage: false,
      capabilities: {
        chat: true,
        streaming: true,
        vision: false,
        tools: true,
        structuredOutputs: false,
        reasoning: false,
        modelDiscovery: true,
        usageReporting: true,
      },
    });
  }
}
