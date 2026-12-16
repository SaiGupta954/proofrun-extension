import type { ElementInfo, Observation } from '@/shared/dom';
import { accessibleName, collapse, implicitRole, textOf } from './aria';
import { existingRef, refFor } from './refs';
import { OVERLAY_TAG } from './overlay';

const INTERACTIVE = [
  'a[href]',
  'button',
  'input:not([type=hidden])',
  'select',
  'textarea',
  'summary',
  '[contenteditable=""]',
  '[contenteditable=true]',
  '[tabindex]:not([tabindex="-1"])',
  ...[
    'button',
    'link',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'combobox',
    'textbox',
    'searchbox',
    'slider',
    'spinbutton',
    'treeitem',
  ].map((r) => `[role=${r}]`),
].join(',');

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'HEAD',
  'META',
  'LINK',
  'svg',
  'PATH',
  'IFRAME',
]);
const ANNOUNCE =
  '[role=alert],[role=status],[aria-live=assertive],[aria-live=polite],h1,h2,h3,h4,h5,h6';

const MAX_TEXT_LEN = 140;
const MAX_WALK = 8000;

/** Depth-first walk over the DOM, descending into open shadow roots. */
function* walk(root: ParentNode): Generator<Element> {
  const stack: Element[] = Array.from(root.children).reverse();
  let seen = 0;
  while (stack.length && seen++ < MAX_WALK) {
    const el = stack.pop()!;
    if (SKIP_TAGS.has(el.tagName) || el.tagName.toLowerCase() === OVERLAY_TAG) continue;
    yield el;
    const kids = el.shadowRoot
      ? [...Array.from(el.shadowRoot.children), ...Array.from(el.children)]
      : Array.from(el.children);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
  }
}

function isVisible(el: Element, rect: DOMRect): boolean {
  if (rect.width < 1 || rect.height < 1) return false;
  if (el.closest('[aria-hidden=true]')) return false;
  return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

function ownText(el: Element): string {
  let s = '';
  for (const n of Array.from(el.childNodes)) if (n.nodeType === Node.TEXT_NODE) s += n.textContent;
  return collapse(s);
}

function inViewport(r: DOMRect): boolean {
  return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
}

function describe(el: Element, rect: DOMRect, kind: ElementInfo['kind']): ElementInfo {
  const tag = el.tagName.toLowerCase();
  const role = kind === 'text' && !el.matches(ANNOUNCE) ? 'text' : implicitRole(el);
  const info: ElementInfo = {
    ref: refFor(el),
    kind,
    role: role === 'generic' ? 'clickable' : role,
    name: '',
    tag,
    rect: {
      x: Math.round(rect.x),
      y: Math.round(rect.y),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    },
  };
  if (!inViewport(rect)) info.offscreen = true;

  if (kind === 'text') {
    info.name = textOf(el).slice(0, MAX_TEXT_LEN);
    if (/^h[1-6]$/.test(tag)) info.level = Number(tag[1]);
    return info;
  }

  info.name = accessibleName(el).slice(0, 100);
  if (el instanceof HTMLInputElement) {
    info.type = el.type;
    if (el.type === 'checkbox' || el.type === 'radio') info.checked = el.checked;
    // Password values are never exposed to the model, only their length.
    else if (el.type === 'password')
      info.value = el.value ? '•'.repeat(Math.min(el.value.length, 8)) : '';
    else info.value = el.value.slice(0, 80);
    if (el.placeholder) info.placeholder = el.placeholder.slice(0, 60);
    if (el.required) info.required = true;
  } else if (el instanceof HTMLTextAreaElement) {
    info.value = el.value.slice(0, 80);
    if (el.placeholder) info.placeholder = el.placeholder.slice(0, 60);
  } else if (el instanceof HTMLSelectElement) {
    info.value = el.selectedOptions[0]?.text ?? '';
    info.options = Array.from(el.options)
      .slice(0, 15)
      .map((o) => collapse(o.text));
  } else if (el instanceof HTMLAnchorElement && el.getAttribute('href')) {
    const href = el.getAttribute('href')!;
    if (!href.startsWith('javascript:')) info.href = href.slice(0, 80);
  }
  const ariaChecked =
    el.getAttribute('aria-checked') ??
    el.getAttribute('aria-pressed') ??
    el.getAttribute('aria-selected');
  if (ariaChecked === 'true') info.checked = true;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true')
    info.disabled = true;
  return info;
}

export function observe(maxElements = 300): Observation {
  const started = performance.now();
  const interactive: ElementInfo[] = [];
  const texts: ElementInfo[] = [];
  const interactiveEls = new Set<Element>();
  const textCandidates: Element[] = [];

  for (const el of walk(document)) {
    const matches = el.matches(INTERACTIVE);
    // Clickable divs (React onClick etc.) are only detectable by their cursor.
    const pointer =
      !matches &&
      getComputedStyle(el).cursor === 'pointer' &&
      (!el.parentElement || getComputedStyle(el.parentElement).cursor !== 'pointer');
    if (matches || pointer) {
      // Skip controls nested in an already-listed control (e.g. span in a button).
      let p = el.parentElement;
      let nested = false;
      for (let i = 0; p && i < 6; i++, p = p.parentElement)
        if (interactiveEls.has(p)) nested = true;
      if (nested && !matches) continue;
      const rect = el.getBoundingClientRect();
      if (!isVisible(el, rect)) continue;
      interactiveEls.add(el);
      interactive.push(describe(el, rect, 'interactive'));
    } else if (el.tagName !== 'LABEL' && (ownText(el) || el.matches(ANNOUNCE))) {
      // Labels are skipped: their text is already the name of the control they label.
      textCandidates.push(el);
    }
  }

  // Text: lift each text-bearing element to the largest short ancestor so
  // "Total: <b>$25.00</b>" becomes one entry. Stop at anything containing a control.
  const hasControl = new Set<Element>();
  for (const el of interactiveEls)
    for (let p = el.parentElement; p && !hasControl.has(p); p = p.parentElement) hasControl.add(p);
  const chosen = new Set<Element>();
  for (const el of textCandidates) {
    let insideControl = false;
    for (let p: Element | null = el; p; p = p.parentElement)
      if (interactiveEls.has(p)) insideControl = true;
    if (insideControl) continue;
    let t = el;
    while (
      t.parentElement &&
      t.parentElement !== document.body &&
      !hasControl.has(t.parentElement) &&
      textOf(t.parentElement).length <= 100
    )
      t = t.parentElement;
    if (chosen.has(t)) continue;
    // A live region or alert that wraps controls (e.g. <main aria-live>) is a layout
    // container, not a message: its text is listed piece by piece instead.
    if (hasControl.has(t)) continue;
    const rect = t.getBoundingClientRect();
    if (!inViewport(rect) || !isVisible(t, rect)) continue;
    if (!textOf(t)) continue;
    chosen.add(t);
  }
  // Drop entries contained in another chosen entry.
  for (const t of chosen)
    for (let p = t.parentElement; p; p = p.parentElement) if (chosen.has(p)) chosen.delete(t);
  for (const t of chosen) texts.push(describe(t, t.getBoundingClientRect(), 'text'));

  // Keep document order; prefer on-screen controls when we must cut.
  const all = [...interactive, ...texts].sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  let elements = all;
  let truncated = false;
  if (all.length > maxElements) {
    truncated = true;
    const onscreen = all.filter((e) => !e.offscreen);
    const off = all.filter((e) => e.offscreen && e.kind === 'interactive');
    elements = [...onscreen, ...off]
      .slice(0, maxElements)
      .sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  }

  const doc = document.scrollingElement ?? document.documentElement;
  return {
    url: location.href,
    title: document.title,
    viewport: { w: innerWidth, h: innerHeight },
    scroll: { y: doc.scrollTop, maxY: Math.max(0, doc.scrollHeight - innerHeight) },
    focusedRef: existingRef(deepActiveElement()),
    elements,
    truncated,
    tookMs: Math.round(performance.now() - started),
  };
}

export function deepActiveElement(): Element | null {
  let a: Element | null = document.activeElement;
  while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
  return a === document.body ? null : a;
}
