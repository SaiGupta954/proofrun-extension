/**
 * Pulls the first JSON object out of a model reply, tolerating code fences
 * and chatter before/after it.
 */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf('{');
  if (start < 0) throw new Error('no JSON object in reply');
  // Scan for the matching close brace, respecting strings.
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new Error('unterminated JSON object in reply');
}

/** Repairs common near-misses before schema validation. */
export function normalizeDecision(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  let obj = raw as Record<string, unknown>;
  // Action given at the top level instead of under "action".
  if (!('action' in obj) && typeof obj.type === 'string') {
    const { thought, pageInstructions, ...action } = obj;
    obj = { thought, pageInstructions, action };
  }
  const action = obj.action as Record<string, unknown> | undefined;
  if (action && typeof action === 'object') {
    // Refs as numbers or "[e12]".
    if (typeof action.ref === 'number') action.ref = `e${action.ref}`;
    if (typeof action.ref === 'string') action.ref = action.ref.replace(/^\[|\]$/g, '').trim();
    if (Array.isArray(action.evidenceRefs))
      action.evidenceRefs = action.evidenceRefs.map((r) =>
        typeof r === 'number' ? `e${r}` : String(r).replace(/^\[|\]$/g, ''),
      );
    if (action.type === 'assert' && typeof action.pass === 'string')
      action.pass = action.pass === 'true';
  }
  return obj;
}
