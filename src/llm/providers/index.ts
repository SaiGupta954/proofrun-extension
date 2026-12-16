import type { LLMProvider } from '../types';
import type { ProviderConfig, ProviderId } from '@/shared/settings';
import type { TestConnectionResult } from '@/shared/messages';
import { fetchJson, ProviderHttpError } from '../http';

const ANTHROPIC_HEADERS = (key: string) => ({
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  // Required for calls made directly from a browser context.
  'anthropic-dangerous-direct-browser-access': 'true',
});

/** Wraps a "list models" call into a timed TestConnectionResult. */
async function probe(
  run: () => Promise<string[]>,
  hintFor?: (status: number) => string | undefined,
): Promise<TestConnectionResult> {
  const started = performance.now();
  try {
    const models = (await run()).sort((a, b) => a.localeCompare(b));
    return { ok: true, latencyMs: Math.round(performance.now() - started), models };
  } catch (err) {
    const status = err instanceof ProviderHttpError ? err.status : 0;
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      models: [],
      error: err instanceof Error ? err.message : String(err),
      hint:
        hintFor?.(status) ??
        (status === 401 || status === 403 ? 'Check that the API key is correct.' : undefined),
    };
  }
}

const requireKey = (cfg: ProviderConfig) => {
  if (!cfg.apiKey.trim()) throw new ProviderHttpError('Add an API key first', 0);
  return cfg.apiKey.trim();
};

export const anthropic: LLMProvider = {
  id: 'anthropic',
  testConnection: (cfg) =>
    probe(async () => {
      const r = await fetchJson<{ data: { id: string }[] }>(
        'https://api.anthropic.com/v1/models?limit=100',
        {
          headers: ANTHROPIC_HEADERS(requireKey(cfg)),
        },
      );
      return r.data.map((m) => m.id);
    }),
};

export const openai: LLMProvider = {
  id: 'openai',
  testConnection: (cfg) =>
    probe(async () => {
      const r = await fetchJson<{ data: { id: string }[] }>('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${requireKey(cfg)}` },
      });
      // Keep chat-capable families; the raw list includes embeddings, tts, etc.
      return r.data
        .map((m) => m.id)
        .filter(
          (id) =>
            /^(gpt-|o\d|chatgpt)/.test(id) &&
            !/(audio|realtime|tts|transcribe|image|search)/.test(id),
        );
    }),
};

export const gemini: LLMProvider = {
  id: 'gemini',
  testConnection: (cfg) =>
    probe(async () => {
      const r = await fetchJson<{
        models: { name: string; supportedGenerationMethods?: string[] }[];
      }>(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
        // Key in a header rather than the query string, so it stays out of URLs.
        { headers: { 'x-goog-api-key': requireKey(cfg) } },
      );
      return r.models
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''));
    }),
};

export const ollama: LLMProvider = {
  id: 'ollama',
  testConnection: (cfg) =>
    probe(
      async () => {
        const base = (cfg.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
        const r = await fetchJson<{ models: { name: string }[] }>(`${base}/api/tags`);
        return r.models.map((m) => m.name);
      },
      (status) =>
        status === 403
          ? 'Ollama rejected the extension origin. Restart it with OLLAMA_ORIGINS="chrome-extension://*".'
          : status === 0
            ? 'Is Ollama running? Try `ollama serve`.'
            : undefined,
    ),
};

export const providers: Record<ProviderId, LLMProvider> = { anthropic, openai, gemini, ollama };
