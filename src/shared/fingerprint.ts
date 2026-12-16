import type { ElementInfo, Observation } from './dom';

/**
 * A description of an element that survives page reloads (refs do not):
 * role, accessible name, a few attributes, its position among look-alikes
 * and where it sat on the page. Used by the replay cache to find "the same
 * element" again.
 */
export interface Fingerprint {
  role: string;
  tag: string;
  name: string;
  kind: ElementInfo['kind'];
  type?: string;
  placeholder?: string;
  /** Path + query of a link, without origin. */
  href?: string;
  /** Index among elements with the same role and name. */
  nth: number;
  /** Document position (viewport rect + scroll). */
  x: number;
  y: number;
}

export const normName = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
/** Same name with numbers blanked: "Total: $27.50" ~ "Total: $25.00". */
const shape = (s: string) => normName(s).replace(/\d+([.,]\d+)*/g, '#');
const words = (s: string) =>
  new Set(
    normName(s)
      .split(/[^\p{L}\p{N}#]+/u)
      .filter((w) => w.length > 1),
  );
const hrefPath = (h?: string) => {
  if (!h) return undefined;
  try {
    const u = new URL(h, 'http://x');
    return `${u.pathname}${u.search}`;
  } catch {
    return h;
  }
};

export function fingerprint(el: ElementInfo, obs: Observation): Fingerprint {
  const n = normName(el.name);
  const nth = obs.elements.filter(
    (e) =>
      e.ref !== el.ref &&
      e.role === el.role &&
      normName(e.name) === n &&
      obs.elements.indexOf(e) < obs.elements.indexOf(el),
  ).length;
  return {
    role: el.role,
    tag: el.tag,
    name: el.name.slice(0, 160),
    kind: el.kind,
    type: el.type,
    placeholder: el.placeholder,
    href: hrefPath(el.href),
    nth,
    x: Math.round(el.rect.x),
    y: Math.round(el.rect.y + obs.scroll.y),
  };
}

const CLICKY = new Set(['button', 'link', 'menuitem', 'tab', 'option']);

function score(fp: Fingerprint, el: ElementInfo, obs: Observation): number {
  let s = 0;
  if (el.role === fp.role) s += 3;
  else if (CLICKY.has(el.role) && CLICKY.has(fp.role)) s += 1;
  else s -= 4;
  if (el.tag === fp.tag) s += 1;
  const a = normName(fp.name);
  const b = normName(el.name);
  if (a && a === b) s += 6;
  else if (a && shape(fp.name) === shape(el.name)) s += 5;
  else if (a || b) {
    const wa = words(fp.name);
    const wb = words(el.name);
    const inter = [...wa].filter((w) => wb.has(w)).length;
    const j = inter / Math.max(1, new Set([...wa, ...wb]).size);
    s += j >= 0.5 ? 4 * j : -2;
  }
  if (fp.type && el.type === fp.type) s += 1;
  if (fp.placeholder && el.placeholder === fp.placeholder) s += 2;
  const h = hrefPath(el.href);
  if (fp.href && h) s += h === fp.href ? 2 : -1;
  // Small nudge for elements still near where they were.
  const dist = Math.hypot(el.rect.x - fp.x, el.rect.y + obs.scroll.y - fp.y);
  if (dist < 40) s += 1.5;
  else if (dist < 200) s += 0.5;
  return s;
}

export type MatchResult = { ref: string; score: number } | { ref: null; reason: string };
/** Minimum score for a match; roughly "same role and the same (or same-shaped) name". */
export const MATCH_THRESHOLD = 8;

/** Finds the element a fingerprint describes, or explains why it cannot. */
/** Lower bar for elements cited by a check: their text is what changes; the check itself is re-verified. */
export const EVIDENCE_THRESHOLD = 6.5;

export function matchFingerprint(
  fp: Fingerprint,
  obs: Observation,
  threshold = MATCH_THRESHOLD,
): MatchResult {
  const scored = obs.elements
    .filter((e) => !e.disabled || fp.kind === 'text')
    .map((e) => ({ e, s: score(fp, e, obs) }))
    .filter((x) => x.s >= threshold)
    .sort((x, y) => y.s - x.s);
  const label = `${fp.role} "${fp.name.slice(0, 60)}"`;
  if (!scored.length) return { ref: null, reason: `Could not find the ${label} on this page.` };
  const best = scored[0]!;
  // Several equally good candidates (e.g. three "Add to cart" buttons): use the original order.
  const ties = scored.filter((x) => best.s - x.s < 1.5);
  if (ties.length > 1) {
    const sameName = ties.filter((x) => normName(x.e.name) === normName(fp.name));
    const pick =
      sameName[fp.nth] ??
      (sameName.length ? undefined : ties.sort((p, q) => dist(p.e) - dist(q.e))[0]);
    if (!pick)
      return {
        ref: null,
        reason: `The ${label} is ambiguous on this page (${ties.length} candidates).`,
      };
    return { ref: pick.e.ref, score: pick.s };
  }
  return { ref: best.e.ref, score: best.s };

  function dist(e: ElementInfo) {
    return Math.hypot(e.rect.x - fp.x, e.rect.y + obs.scroll.y - fp.y);
  }
}
