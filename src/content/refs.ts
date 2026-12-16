/**
 * Stable element refs ("e1", "e2", …). An element keeps its ref for as long
 * as it stays in the DOM, so refs survive between observations of one page.
 */
const toRef = new WeakMap<Element, string>();
const fromRef = new Map<string, WeakRef<Element>>();
let counter = 0;

export function refFor(el: Element): string {
  let ref = toRef.get(el);
  if (!ref) {
    ref = `e${++counter}`;
    toRef.set(el, ref);
    fromRef.set(ref, new WeakRef(el));
  }
  return ref;
}

export function existingRef(el: Element | null): string | undefined {
  return el ? toRef.get(el) : undefined;
}

export function resolveRef(ref: string): Element | null {
  const el = fromRef.get(ref)?.deref();
  if (el?.isConnected) return el;
  fromRef.delete(ref);
  return null;
}
