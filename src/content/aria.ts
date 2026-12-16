/** Lightweight role and accessible-name computation (not a full ARIA spec implementation). */
const collapse = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

export function implicitRole(el: Element): string {
  const explicit = el.getAttribute('role')?.split(' ')[0];
  if (explicit) return explicit;
  const tag = el.tagName.toLowerCase();
  switch (tag) {
    case 'a':
      return el.hasAttribute('href') ? 'link' : 'generic';
    case 'button':
    case 'summary':
      return 'button';
    case 'select':
      return (el as HTMLSelectElement).multiple ? 'listbox' : 'combobox';
    case 'textarea':
      return 'textbox';
    case 'img':
      return 'img';
    case 'option':
      return 'option';
    case 'input': {
      const t = ((el as HTMLInputElement).type || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(t)) return 'button';
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      if (t === 'range') return 'slider';
      if (t === 'number') return 'spinbutton';
      if (t === 'search') return 'searchbox';
      return 'textbox';
    }
  }
  if (/^h[1-6]$/.test(tag)) return 'heading';
  if ((el as HTMLElement).isContentEditable) return 'textbox';
  return 'generic';
}

const NO_TEXT = new Set(['SELECT', 'TEXTAREA', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
/** Elements that start a new line of text, so "<h3>Tee</h3><p>Soft</p>" reads "Tee Soft". */
const BREAKS = new Set(
  'ADDRESS ARTICLE ASIDE BLOCKQUOTE BR DD DIV DL DT FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION TABLE TD TH TR UL'.split(
    ' ',
  ),
);

/** textContent minus the contents of form controls (a <select>'s options are not its label). */
export function textOf(root: Node | null): string {
  if (!root) return '';
  if (root.nodeType === Node.TEXT_NODE) return collapse(root.textContent);
  let out = '';
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === Node.TEXT_NODE) out += c.textContent;
      else if (c.nodeType === Node.ELEMENT_NODE && !NO_TEXT.has((c as Element).tagName)) {
        const br = BREAKS.has((c as Element).tagName);
        if (br) out += ' ';
        walk(c);
        if (br) out += ' ';
      }
    }
  };
  walk(root);
  return collapse(out);
}

export function accessibleName(el: Element): string {
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const root = el.getRootNode() as Document | ShadowRoot;
    const text = labelledBy
      .split(/\s+/)
      .map((id) => textOf(root.getElementById?.(id) ?? null))
      .join(' ');
    if (collapse(text)) return collapse(text);
  }
  const aria = collapse(el.getAttribute('aria-label'));
  if (aria) return aria;

  const tag = el.tagName.toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') {
    const input = el as HTMLInputElement;
    if (['button', 'submit', 'reset'].includes(input.type))
      return collapse(input.value) || (input.type === 'submit' ? 'Submit' : '');
    if (input.type === 'image') return collapse(input.alt);
    const labels = input.labels ? Array.from(input.labels).map(textOf).filter(Boolean) : [];
    if (labels.length) return labels.join(' ');
    return collapse(el.getAttribute('title')) || collapse(input.placeholder ?? '');
  }
  if (tag === 'img')
    return collapse((el as HTMLImageElement).alt) || collapse(el.getAttribute('title'));

  const text = textOf(el);
  if (text) return text;
  // Icon-only controls: fall back to a child image alt / svg title.
  const img = el.querySelector('img[alt], svg title, [aria-label]');
  return (
    collapse(img?.getAttribute('alt')) ||
    collapse(img?.getAttribute('aria-label')) ||
    textOf(img) ||
    collapse(el.getAttribute('title'))
  );
}

export { collapse };
