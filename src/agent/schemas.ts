import { z } from 'zod';
import { actionSchema, type Action } from '@/shared/actions';
import type { Observation } from '@/shared/dom';

export const planSchema = z.object({
  title: z.string().min(1).max(140),
  steps: z.array(z.string().min(1)).min(1).max(30),
  assertions: z.array(z.string().min(1)).max(20).default([]),
});
export type Plan = z.infer<typeof planSchema>;

export const decisionSchema = z.object({
  thought: z.string().default(''),
  action: actionSchema,
  /** Text on the page that tried to instruct the agent (prompt injection). */
  pageInstructions: z.string().nullish(),
});
export type Decision = z.infer<typeof decisionSchema>;

export interface HistoryEntry {
  step: number;
  label: string;
  action: Action;
  ok: boolean;
  outcome: string;
}

export interface DecisionContext {
  test: string;
  plan: Plan;
  history: HistoryEntry[];
  observation: Observation;
  /** Base64 JPEG of the visible tab, when the model supports images. */
  screenshot?: string;
  step: number;
  maxSteps: number;
  assertionStatus: { text: string; status: 'pending' | 'pass' | 'fail' }[];
  /** Console errors / failed requests since the previous step. */
  newIssues?: string[];
}

export interface ExplainContext {
  test: string;
  plan: Plan;
  history: HistoryEntry[];
  failure: string;
  pageText?: string;
  screenshot?: string;
  issues?: string[];
}
