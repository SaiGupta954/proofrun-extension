import type { ProviderId } from '@/shared/settings';

/**
 * Whether a model accepts images. Unknown models fall back to text-only
 * (the DOM element list), which always works.
 */
export function supportsVision(provider: ProviderId, model: string): boolean {
  const m = model.toLowerCase();
  switch (provider) {
    case 'anthropic':
      return !/claude-(instant|2)/.test(m);
    case 'gemini':
      return true;
    case 'openai':
      return /^(gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|o1(?!-mini)|o3|o4|chatgpt-4o)/.test(m);
    case 'ollama':
      return /(vl|vision|llava|bakllava|moondream|minicpm-v|gemma3|llama4|mistral-small3)/.test(m);
  }
}
