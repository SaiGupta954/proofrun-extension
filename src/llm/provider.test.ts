import { describe, expect, it } from 'vitest';
import type { DecisionContext } from '@/agent/schemas';
import { makeProvider } from './provider';
import type { CompletionRequest, Transport } from './types';
import { supportsVision } from './vision';

function scripted(replies: string[]) {
  const seen: CompletionRequest[] = [];
  const t: Transport = {
    id: 'anthropic',
    testConnection: async () => ({ ok: true, latencyMs: 0, models: [] }),
    complete: async (_cfg, req) => {
      seen.push(req);
      return { text: replies.shift() ?? '', usage: { input: 10, output: 5 } };
    },
  };
  return { provider: makeProvider(t), seen };
}

const cfg = { apiKey: 'k', model: 'm' };
const ctx: DecisionContext = {
  test: 'add to cart',
  plan: { title: 't', steps: ['Click add'], assertions: [] },
  history: [],
  observation: {
    url: 'http://localhost/',
    title: 'x',
    viewport: { w: 1, h: 1 },
    scroll: { y: 0, maxY: 0 },
    elements: [],
    truncated: false,
    tookMs: 0,
  },
  screenshot: 'BASE64',
  step: 1,
  maxSteps: 40,
  assertionStatus: [],
};

describe('decideNextAction', () => {
  it('sends the screenshot and parses a valid reply', async () => {
    const { provider, seen } = scripted(['{"thought":"go","action":{"type":"click","ref":"e1"}}']);
    const r = await provider.decideNextAction(cfg, ctx);
    expect(r.decision.action).toEqual({ type: 'click', ref: 'e1' });
    expect(r.retried).toBe(false);
    expect(seen[0]!.messages[0]!.content[0]).toMatchObject({ type: 'image', data: 'BASE64' });
  });

  it('retries once on invalid JSON, telling the model why', async () => {
    const { provider, seen } = scripted([
      'click the button',
      '{"action":{"type":"done","summary":"ok"}}',
    ]);
    const r = await provider.decideNextAction(cfg, ctx);
    expect(r.retried).toBe(true);
    expect(r.usage).toEqual({ input: 20, output: 10 });
    const second = seen[1]!.messages[0]!.content.at(-1);
    expect(second).toMatchObject({ type: 'text' });
    expect((second as { text: string }).text).toContain('previous reply was invalid');
  });

  it('gives up after two invalid replies', async () => {
    const { provider } = scripted(['nope', '{"action":{"type":"hover"}}']);
    await expect(provider.decideNextAction(cfg, ctx)).rejects.toThrow(/invalid action twice/);
  });
});

describe('extractPlan', () => {
  it('parses a plan', async () => {
    const { provider } = scripted([
      '{"title":"Cart","steps":["Log in"],"assertions":["Total is $25"]}',
    ]);
    expect(
      (await provider.extractPlan(cfg, 'test', { url: '', title: '' })).plan.assertions,
    ).toEqual(['Total is $25']);
  });
});

describe('supportsVision', () => {
  it('knows common vision and text-only models', () => {
    expect(supportsVision('anthropic', 'claude-sonnet-5-5')).toBe(true);
    expect(supportsVision('openai', 'gpt-5-mini')).toBe(true);
    expect(supportsVision('openai', 'gpt-3.5-turbo')).toBe(false);
    expect(supportsVision('ollama', 'qwen2.5vl:7b')).toBe(true);
    expect(supportsVision('ollama', 'llama3.1:8b')).toBe(false);
  });
});
