import { OpenAiCompatibleBaseAdapter } from './openAiCompatibleAdapter.js';

/**
 * Custom OpenAI-compatible provider adapter (e.g., vLLM, Ollama proxy, Together, Fireworks).
 * Enforces strict SSRF validation on custom base URLs.
 */
export class CustomOpenAiAdapter extends OpenAiCompatibleBaseAdapter {
  constructor() {
    super({
      adapterType: 'custom_openai',
      defaultBaseUrl: '',
      requireBaseUrlValidation: true,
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
