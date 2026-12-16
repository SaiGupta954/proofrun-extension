import { describe, expect, it } from 'vitest';
import { parseSettings, redactSettings } from './settings';

describe('settings', () => {
  it('fills every provider default from nothing', () => {
    const s = parseSettings(undefined);
    expect(s.providers.anthropic.model).toBe('claude-sonnet-5-5');
    expect(s.providers.ollama.baseUrl).toBe('http://localhost:11434');
    expect(s.maxSteps).toBe(40);
    expect(s.onboarded).toBe(false);
  });

  it('keeps stored values and fills missing ones', () => {
    const s = parseSettings({
      onboarded: true,
      providers: { openai: { apiKey: 'k', model: 'm' } },
    });
    expect(s.onboarded).toBe(true);
    expect(s.providers.openai.apiKey).toBe('k');
    expect(s.providers.gemini.model).toBe('gemini-2.5-flash');
  });

  it('falls back to defaults on garbage', () => {
    const s = parseSettings({
      maxSteps: 'lots',
      providers: { anthropic: { apiKey: 'kept', model: 'x' } },
    });
    expect(s.maxSteps).toBe(40);
    expect(s.providers.anthropic.apiKey).toBe('kept');
  });

  it('redacts keys', () => {
    const s = parseSettings({ providers: { anthropic: { apiKey: 'sk-ant-secret', model: 'x' } } });
    expect(JSON.stringify(redactSettings(s))).not.toContain('sk-ant-secret');
  });
});
