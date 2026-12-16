import type { Settings } from './settings';

export const pricingKey = (provider: string, model: string) => `${provider}:${model}`;

/** Estimated USD cost, or undefined when no price is set for this model. */
export function estimateCost(
  usage: { input: number; output: number },
  pricing: Settings['pricing'],
  provider: string,
  model: string,
): number | undefined {
  const p = pricing[pricingKey(provider, model)];
  if (!p || (p.input === 0 && p.output === 0)) return undefined;
  return (usage.input / 1e6) * p.input + (usage.output / 1e6) * p.output;
}

export const formatCost = (usd: number) =>
  usd < 0.01 ? `<$0.01` : `$${usd.toFixed(usd < 1 ? 3 : 2)}`;
