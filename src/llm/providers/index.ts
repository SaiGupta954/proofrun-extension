import type { ProviderId } from '@/shared/settings';
import { makeProvider } from '../provider';
import * as transports from '../transports';
import type { LLMProvider } from '../types';

export const providers: Record<ProviderId, LLMProvider> = {
  anthropic: makeProvider(transports.anthropic),
  openai: makeProvider(transports.openai),
  gemini: makeProvider(transports.gemini),
  ollama: makeProvider(transports.ollama),
};
