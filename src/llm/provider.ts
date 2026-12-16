import { extractJson, normalizeDecision } from '@/agent/json';
import {
  AGENT_SYSTEM,
  decisionPrompt,
  EXPLAIN_SYSTEM,
  explainPrompt,
  PLAN_SYSTEM,
} from '@/agent/prompts';
import { decisionSchema, planSchema } from '@/agent/schemas';
import type { ContentPart, LLMProvider, Transport, Usage } from './types';

const addUsage = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input,
  output: a.output + b.output,
});
const zero: Usage = { input: 0, output: 0 };
const image = (b64: string): ContentPart => ({ type: 'image', mediaType: 'image/jpeg', data: b64 });

function issues(err: unknown): string {
  if (err && typeof err === 'object' && 'issues' in err)
    return (err as { issues: { path: PropertyKey[]; message: string }[] }).issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.') || 'reply'}: ${i.message}`)
      .join('; ');
  return err instanceof Error ? err.message : String(err);
}

/** Adds the agent-level methods to a transport. Invalid JSON is retried once. */
export function makeProvider(t: Transport): LLMProvider {
  return {
    ...t,

    async extractPlan(cfg, test, page) {
      let usage = zero;
      let note = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await t.complete(cfg, {
          system: PLAN_SYSTEM,
          json: true,
          maxTokens: 2048,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `Page: ${page.title} (${page.url})\n\nTest:\n${test}${note}`,
                },
              ],
            },
          ],
        });
        usage = addUsage(usage, res.usage);
        try {
          return { plan: planSchema.parse(extractJson(res.text)), usage };
        } catch (err) {
          note = `\n\nYour previous reply was invalid (${issues(err)}). Reply with the JSON object only.`;
        }
      }
      throw new Error('The model did not return a valid plan. Try again or pick another model.');
    },

    async decideNextAction(cfg, ctx) {
      let usage = zero;
      let note: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const content: ContentPart[] = [];
        if (ctx.screenshot) content.push(image(ctx.screenshot));
        content.push({ type: 'text', text: decisionPrompt(ctx, note) });
        const res = await t.complete(cfg, {
          system: AGENT_SYSTEM,
          json: true,
          maxTokens: 2048,
          messages: [{ role: 'user', content }],
        });
        usage = addUsage(usage, res.usage);
        try {
          return {
            decision: decisionSchema.parse(normalizeDecision(extractJson(res.text))),
            usage,
            retried: attempt > 0,
          };
        } catch (err) {
          note = `Your previous reply was invalid (${issues(err)}). Reply with exactly one JSON object in the required shape.`;
        }
      }
      throw new Error(`The model returned an invalid action twice (${note ?? ''}).`);
    },

    async explainFailure(cfg, ctx) {
      const content: ContentPart[] = [];
      if (ctx.screenshot) content.push(image(ctx.screenshot));
      content.push({ type: 'text', text: explainPrompt(ctx) });
      const res = await t.complete(cfg, {
        system: EXPLAIN_SYSTEM,
        maxTokens: 700,
        messages: [{ role: 'user', content }],
      });
      return { text: res.text.trim(), usage: res.usage };
    },
  };
}
