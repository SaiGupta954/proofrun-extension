import type { TestConnectionResult } from '@/shared/messages';
import type { ProviderConfig, ProviderId } from '@/shared/settings';

/**
 * Every model provider implements this interface so they are swappable.
 * Phase 1 needs only testConnection; decideNextAction arrives with the agent
 * loop in Phase 3.
 */
export interface LLMProvider {
  readonly id: ProviderId;
  testConnection(config: ProviderConfig): Promise<TestConnectionResult>;
}
