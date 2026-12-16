import type { ProviderId } from '@/shared/settings';

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  vendor: string;
  needsKey: boolean;
  keyPlaceholder: string;
  keyUrl?: string;
  /** Suggested models; the full list is fetched by "Test connection". */
  suggestedModels: string[];
  /** Hue used for the provider's accent dot. */
  hue: number;
  note?: string;
}

export const PROVIDERS: Record<ProviderId, ProviderMeta> = {
  anthropic: {
    id: 'anthropic',
    name: 'Claude',
    vendor: 'Anthropic',
    needsKey: true,
    keyPlaceholder: 'sk-ant-…',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    suggestedModels: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'],
    hue: 22,
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    vendor: 'OpenAI',
    needsKey: true,
    keyPlaceholder: 'sk-…',
    keyUrl: 'https://platform.openai.com/api-keys',
    suggestedModels: ['gpt-5-mini', 'gpt-5'],
    hue: 160,
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    vendor: 'Google',
    needsKey: true,
    keyPlaceholder: 'AIza…',
    keyUrl: 'https://aistudio.google.com/apikey',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro'],
    hue: 215,
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama',
    vendor: 'Local · free',
    needsKey: false,
    keyPlaceholder: '',
    suggestedModels: ['qwen2.5vl:7b', 'llama3.2-vision', 'llama3.1:8b'],
    hue: 0,
    note: 'Runs on your machine at no cost. Start Ollama with OLLAMA_ORIGINS="chrome-extension://*" so the extension may call it.',
  },
};
