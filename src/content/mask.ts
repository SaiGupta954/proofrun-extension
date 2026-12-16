/**
 * Hides secret values on screen while a screenshot is taken: text fields
 * holding a secret are drawn as dots, and short text elements containing one
 * are blurred. Everything is restored right after the capture.
 */
const masked: { el: HTMLElement; prop: string; prev: string; prio: string }[] = [];

function setStyle(el: HTMLElement, prop: string, value: string) {
  masked.push({
    el,
    prop,
    prev: el.style.getPropertyValue(prop),
    prio: el.style.getPropertyPriority(prop),
  });
  el.style.setProperty(prop, value, 'important');
}

function* allRoots(root: Document | ShadowRoot): Generator<Document | ShadowRoot> {
  yield root;
  for (const el of root.querySelectorAll('*')) if (el.shadowRoot) yield* allRoots(el.shadowRoot);
}

export function maskSecrets(values: string[]): number {
  for (const m of masked.splice(0)) m.el.style.setProperty(m.prop, m.prev, m.prio);
  const vals = values.filter((v) => v.length >= 3);
  if (!vals.length) return 0;
  const has = (t: string | null | undefined) => !!t && vals.some((v) => t.includes(v));
  let count = 0;
  for (const root of allRoots(document)) {
    for (const el of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input, textarea',
    )) {
      if (el.type === 'password' || !has(el.value)) continue;
      setStyle(el, '-webkit-text-security', 'disc');
      setStyle(el, 'color', 'transparent');
      setStyle(el, 'text-shadow', '0 0 7px rgba(127,127,127,.9)');
      count++;
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const parents = new Set<HTMLElement>();
    for (let n = walker.nextNode(); n; n = walker.nextNode())
      if (has(n.nodeValue) && n.parentElement) parents.add(n.parentElement);
    for (const el of parents) {
      if (
        el === document.body ||
        el === document.documentElement ||
        el.closest('script,style,noscript')
      )
        continue;
      setStyle(el, 'filter', 'blur(6px)');
      count++;
    }
  }
  return count;
}
