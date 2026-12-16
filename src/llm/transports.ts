import type { TestConnectionResult } from '@/shared/messages';
import type { ProviderConfig } from '@/shared/settings';
import { fetchJson, ProviderHttpError } from './http';
import type { ChatMessage, CompletionResult, Transport } from './types';

const ANTHROPIC_HEADERS = (key: string) => ({
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  'content-type': 'application/json',
  // Required for calls made directly from a browser context.
  'anthropic-dangerous-direct-browser-access': 'true',
});

const COMPLETION_TIMEOUT = 90_000;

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
const requireModel = (cfg: ProviderConfig) => {
  if (!cfg.model.trim()) throw new ProviderHttpError('Choose a model first', 0);
  return cfg.model.trim();
};

export const anthropic: Transport = {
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
  async complete(cfg, req) {
    const body = {
      model: requireModel(cfg),
      max_tokens: req.maxTokens,
      system: req.system,
      messages: req.messages.map((m) => ({
        role: m.role,
        content: m.content.map((p) =>
          p.type === 'text'
            ? { type: 'text', text: p.text }
            : { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } },
        ),
      })),
    };
    const r = await fetchJson<{
      content: { type: string; text?: string }[];
      usage: { input_tokens: number; output_tokens: number };
    }>(
      'https://api.anthropic.com/v1/messages',
      { method: 'POST', headers: ANTHROPIC_HEADERS(requireKey(cfg)), body: JSON.stringify(body) },
      COMPLETION_TIMEOUT,
    );
    return {
      text: r.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text ?? '')
        .join(''),
      usage: { input: r.usage.input_tokens, output: r.usage.output_tokens },
    };
  },
};

export const openai: Transport = {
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
  async complete(cfg, req) {
    const body = {
      model: requireModel(cfg),
      max_completion_tokens: req.maxTokens,
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: req.system },
        ...req.messages.map((m) => ({
          role: m.role,
          content: m.content.map((p) =>
            p.type === 'text'
              ? { type: 'text', text: p.text }
              : {
                  type: 'image_url',
                  image_url: { url: `data:${p.mediaType};base64,${p.data}`, detail: 'low' },
                },
          ),
        })),
      ],
    };
    const r = await fetchJson<{
      choices: { message: { content: string | null } }[];
      usage?: { prompt_tokens: number; completion_tokens: number };
    }>(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${requireKey(cfg)}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      COMPLETION_TIMEOUT,
    );
    return {
      text: r.choices[0]?.message.content ?? '',
      usage: { input: r.usage?.prompt_tokens ?? 0, output: r.usage?.completion_tokens ?? 0 },
    };
  },
};

export const gemini: Transport = {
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
  async complete(cfg, req) {
    const model = encodeURIComponent(requireModel(cfg));
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: req.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: m.content.map((p) =>
          p.type === 'text'
            ? { text: p.text }
            : { inline_data: { mime_type: p.mediaType, data: p.data } },
        ),
      })),
      generationConfig: {
        maxOutputTokens: req.maxTokens,
        ...(req.json ? { responseMimeType: 'application/json' } : {}),
      },
    };
    const r = await fetchJson<{
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    }>(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'x-goog-api-key': requireKey(cfg), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      COMPLETION_TIMEOUT,
    );
    const text = r.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    return {
      text,
      usage: {
        input: r.usageMetadata?.promptTokenCount ?? 0,
        output: r.usageMetadata?.candidatesTokenCount ?? 0,
      },
    };
  },
};

const ollamaBase = (cfg: ProviderConfig) =>
  (cfg.baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
const ollamaHint = (status: number) =>
  status === 403
    ? 'Ollama rejected the extension origin. Restart it with OLLAMA_ORIGINS="chrome-extension://*".'
    : status === 0
      ? 'Is Ollama running? Try `ollama serve`.'
      : undefined;

/** Tokens of context requested from Ollama: system prompt + history + a trimmed page. */
export const OLLAMA_CONTEXT = 8192;

export const ollama: Transport = {
  id: 'ollama',
  testConnection: (cfg) =>
    probe(async () => {
      const r = await fetchJson<{ models: { name: string }[] }>(`${ollamaBase(cfg)}/api/tags`);
      return r.models.map((m) => m.name);
    }, ollamaHint),
  async complete(cfg, req) {
    const toOllama = (m: ChatMessage) => ({
      role: m.role,
      content: m.content
        .filter((p) => p.type === 'text')
        .map((p) => (p as { text: string }).text)
        .join('\n'),
      images: m.content.filter((p) => p.type === 'image').map((p) => (p as { data: string }).data),
    });
    const body = {
      model: requireModel(cfg),
      stream: false,
      ...(req.json ? { format: 'json' } : {}),
      // Ollama's default context (4k tokens) is too small for a page; keep the
      // model loaded between steps so each one does not pay the load time again.
      keep_alive: '30m',
      options: { num_predict: req.maxTokens, num_ctx: OLLAMA_CONTEXT },
      messages: [{ role: 'system', content: req.system }, ...req.messages.map(toOllama)],
    };
    try {
      const r = await fetchJson<{
        message: { content: string };
        prompt_eval_count?: number;
        eval_count?: number;
      }>(
        `${ollamaBase(cfg)}/api/chat`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
        180_000, // local models can be slow
      );
      return {
        text: r.message.content,
        usage: { input: r.prompt_eval_count ?? 0, output: r.eval_count ?? 0 },
      } satisfies CompletionResult;
    } catch (err) {
      const hint = err instanceof ProviderHttpError ? ollamaHint(err.status) : undefined;
      throw hint
        ? new ProviderHttpError(
            `${(err as Error).message}. ${hint}`,
            (err as ProviderHttpError).status,
          )
        : err;
    }
  },
};
