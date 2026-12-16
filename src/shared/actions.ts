import { z } from 'zod';

/**
 * The action vocabulary shared by the executor, the debug panel and (from
 * the agent loop) the LLM. The model must answer with exactly one of these.
 */
const ref = z.string().regex(/^e\d+$/, 'ref must look like "e12"');

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('click'), ref }),
  z.object({ type: z.literal('type'), ref, text: z.string(), clear: z.boolean().default(true) }),
  z.object({ type: z.literal('select'), ref, value: z.string() }),
  z.object({ type: z.literal('press'), key: z.string().min(1) }),
  z.object({
    type: z.literal('scroll'),
    direction: z.enum(['up', 'down', 'top', 'bottom']),
    ref: ref.optional(),
  }),
  z.object({ type: z.literal('navigate'), url: z.string().min(1) }),
  z.object({
    type: z.literal('wait'),
    ms: z.number().int().min(0).max(10_000).optional(),
    text: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('assert'),
    description: z.string(),
    expected: z.string(),
    actual: z.string(),
    pass: z.boolean(),
    evidenceRefs: z.array(ref).default([]),
  }),
  z.object({ type: z.literal('done'), summary: z.string() }),
  z.object({ type: z.literal('fail'), reason: z.string() }),
]);

export type Action = z.infer<typeof actionSchema>;
export type ActionType = Action['type'];
/** Actions that touch the page (as opposed to verdicts). */
export type BrowserAction = Extract<
  Action,
  { type: 'click' | 'type' | 'select' | 'press' | 'scroll' | 'navigate' | 'wait' }
>;
export const BROWSER_ACTIONS = [
  'click',
  'type',
  'select',
  'press',
  'scroll',
  'navigate',
  'wait',
] as const;

export function isBrowserAction(a: Action): a is BrowserAction {
  return (BROWSER_ACTIONS as readonly string[]).includes(a.type);
}

export interface ActResult {
  ok: boolean;
  message: string;
  /** True when the page navigated (or reloaded) as a result of the action. */
  navigated?: boolean;
  /** True when a safety rule refused the action. */
  blocked?: boolean;
  /** Viewport point that was acted on, for ripple/evidence. */
  point?: { x: number; y: number };
}

export { describeAction, truncate } from './describe';
