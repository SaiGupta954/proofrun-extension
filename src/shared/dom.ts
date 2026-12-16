/**
 * What the agent "sees": a compact, numbered list of elements rather than raw
 * HTML. Produced by the content script, formatted here for the model and UI.
 */
export interface ElementInfo {
  ref: string;
  kind: 'interactive' | 'text';
  role: string;
  name: string;
  tag: string;
  type?: string;
  value?: string;
  placeholder?: string;
  href?: string;
  checked?: boolean;
  disabled?: boolean;
  required?: boolean;
  level?: number;
  options?: string[];
  /** Outside the current viewport (scroll to reach it). */
  offscreen?: boolean;
  rect: { x: number; y: number; w: number; h: number };
}

export interface Observation {
  url: string;
  title: string;
  viewport: { w: number; h: number };
  scroll: { y: number; maxY: number };
  focusedRef?: string;
  elements: ElementInfo[];
  /** True when the element cap was hit. */
  truncated: boolean;
  tookMs: number;
}

const q = (s: string) => JSON.stringify(s);

export function formatElement(e: ElementInfo): string {
  const role = e.role === 'heading' && e.level ? `heading(${e.level})` : e.role;
  const parts = [`[${e.ref}] ${role}`];
  if (e.name) parts.push(q(e.name));
  if (e.type && !['text', 'submit', 'button'].includes(e.type)) parts.push(`type=${e.type}`);
  if (e.value !== undefined && e.value !== '') parts.push(`value=${q(e.value)}`);
  if (e.placeholder && e.placeholder !== e.name) parts.push(`placeholder=${q(e.placeholder)}`);
  if (e.href) parts.push(`href=${q(e.href)}`);
  if (e.options?.length) parts.push(`options=[${e.options.map(q).join(', ')}]`);
  if (e.checked) parts.push('checked');
  if (e.disabled) parts.push('disabled');
  if (e.required) parts.push('required');
  if (e.offscreen) parts.push('(offscreen)');
  return parts.join(' ');
}

/** The text block the model receives for one observation. */
export function formatObservation(o: Observation): string {
  const lines = [
    `URL: ${o.url}`,
    `Title: ${o.title}`,
    `Scroll: ${Math.round(o.scroll.y)} of ${Math.round(o.scroll.maxY)}px`,
    o.focusedRef ? `Focused: ${o.focusedRef}` : '',
    'Elements:',
    ...o.elements.map(formatElement),
    o.truncated ? '(more elements not shown; scroll to see others)' : '',
  ];
  return lines.filter(Boolean).join('\n');
}
