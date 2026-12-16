import type { TestConnectionResult } from '@/shared/messages';
import type { ProviderConfig, ProviderId } from '@/shared/settings';
import type { Decision, DecisionContext, ExplainContext, Plan } from '@/agent/schemas';

export type ContentPart =
  { type: 'text'; text: string } | { type: 'image'; mediaType: string; data: string };
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: ContentPart[];
}

export interface CompletionRequest {
  system: string;
  messages: ChatMessage[];
  maxTokens: number;
  /** Ask the provider for a JSON object, where it supports that natively. */
  json?: boolean;
}

export interface Usage {
  input: number;
  output: number;
}

export interface CompletionResult {
  text: string;
  usage: Usage;
}

/** The HTTP-specific part each provider implements. */
export interface Transport {
  id: ProviderId;
  testConnection(config: ProviderConfig): Promise<TestConnectionResult>;
  complete(config: ProviderConfig, req: CompletionRequest): Promise<CompletionResult>;
}

/**
 * Every model provider implements this interface so they are swappable. The
 * agent-level methods are shared (see provider.ts) and built on complete().
 */
export interface LLMProvider extends Transport {
  decideNextAction(
    config: ProviderConfig,
    ctx: DecisionContext,
  ): Promise<{ decision: Decision; usage: Usage; retried: boolean }>;
  extractPlan(
    config: ProviderConfig,
    test: string,
    page: { url: string; title: string },
  ): Promise<{ plan: Plan; usage: Usage }>;
  explainFailure(
    config: ProviderConfig,
    ctx: ExplainContext,
  ): Promise<{ text: string; usage: Usage }>;
}
