import type { ActResult, BrowserAction } from '@/shared/actions';
import { describeAction } from '@/shared/describe';
import { checkSensitiveTyping, classifyField } from '@/shared/sensitive';
import { accessibleName, collapse } from './aria';
import { deepActiveElement } from './observe';
import type { Overlay } from './overlay';
import { resolveRef } from './refs';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

type Field = HTMLInputElement | HTMLTextAreaElement;

/** Resolves when the DOM has been quiet for `quietMs`, or after `timeoutMs`. */
export function settle(timeoutMs = 2000, quietMs = 250): Promise<void> {
  return new Promise((resolve) => {
    let timer = setTimeout(done, quietMs);
    const hard = setTimeout(done, timeoutMs);
    const mo = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(done, quietMs);
    });
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() {
      mo.disconnect();
      clearTimeout(timer);
      clearTimeout(hard);
      resolve();
    }
  });
}

/** Sets a value the way a user would, so React/Vue controlled inputs notice. */
function setNativeValue(el: Field, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
}

function keyInit(key: string): KeyboardEventInit {
  const codes: Record<string, [string, number]> = {
    Enter: ['Enter', 13],
    Tab: ['Tab', 9],
    Escape: ['Escape', 27],
    Backspace: ['Backspace', 8],
    Delete: ['Delete', 46],
    ArrowUp: ['ArrowUp', 38],
    ArrowDown: ['ArrowDown', 40],
    ArrowLeft: ['ArrowLeft', 37],
    ArrowRight: ['ArrowRight', 39],
    ' ': ['Space', 32],
    Space: ['Space', 32],
  };
  const [code, keyCode] = codes[key] ?? [
    key.length === 1 ? `Key${key.toUpperCase()}` : key,
    key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
  ];
  return {
    key: key === 'Space' ? ' ' : key,
    code,
    keyCode,
    which: keyCode,
    bubbles: true,
    cancelable: true,
    composed: true,
  } as KeyboardEventInit;
}

function center(el: Element) {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
}

/** Text fields may be wrapped (label, div); find the real editable target. */
function editableTarget(el: Element): Field | HTMLElement | null {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el;
  if ((el as HTMLElement).isContentEditable) return el as HTMLElement;
  if (el instanceof HTMLLabelElement && el.control) return editableTarget(el.control);
  return el.querySelector<HTMLElement>(
    'input:not([type=hidden]), textarea, [contenteditable=""], [contenteditable=true]',
  );
}

function labelText(el: Element): string {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
    ? accessibleName(el)
    : '';
}

function dispatchClick(el: Element, x: number, y: number) {
  const base = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: x,
    clientY: y,
    button: 0,
    view: window,
  };
  el.dispatchEvent(new PointerEvent('pointerover', { ...base, pointerType: 'mouse' }));
  el.dispatchEvent(new MouseEvent('mouseover', base));
  el.dispatchEvent(new PointerEvent('pointerdown', { ...base, pointerType: 'mouse', buttons: 1 }));
  el.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
  if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  el.dispatchEvent(new PointerEvent('pointerup', { ...base, pointerType: 'mouse' }));
  el.dispatchEvent(new MouseEvent('mouseup', base));
  el.dispatchEvent(new MouseEvent('click', { ...base, detail: 1 }));
}

function tabbables(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      'a[href],button,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"]),[contenteditable=true]',
    ),
  ).filter((e) => !(e as HTMLButtonElement).disabled && e.checkVisibility());
}

function fail(message: string, extra: Partial<ActResult> = {}): ActResult {
  return { ok: false, message, ...extra };
}

export async function act(
  action: BrowserAction,
  labelOverride: string | undefined,
  overlay: Overlay,
  prepare = false,
): Promise<ActResult> {
  switch (action.type) {
    case 'click':
    case 'type':
    case 'select': {
      const el = resolveRef(action.ref);
      if (!el)
        return fail(
          `Element ${action.ref} is no longer on the page. Observe again to get fresh refs.`,
        );
      const label = labelOverride ?? describeAction(action, accessibleName(el));
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      await nextFrame();
      overlay.highlight(el, label);
      await sleep(320); // let the ring land so the action is visible on video

      if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true')
        return fail(`${action.ref} is disabled.`);
      const point = center(el);

      if (action.type === 'click') {
        const hit = document.elementFromPoint(point.x, point.y);
        const covered = hit && hit !== el && !el.contains(hit) && !hit.contains(el);
        const note = covered ? ` (note: it appears covered by <${hit.tagName.toLowerCase()}>)` : '';
        if (prepare) return { ok: true, message: `Ready to click ${action.ref}${note}`, point };
        overlay.ripple(point.x, point.y);
        dispatchClick(el, point.x, point.y);
        return { ok: true, message: `Clicked ${action.ref}${note}`, point };
      }

      if (action.type === 'select') {
        if (!(el instanceof HTMLSelectElement))
          return fail(
            `${action.ref} is not a native <select>. Click it to open a custom dropdown, then click the option.`,
          );
        const want = action.value.trim().toLowerCase();
        const opts = Array.from(el.options);
        const opt =
          opts.find((o) => o.value === action.value) ??
          opts.find((o) => collapse(o.text).toLowerCase() === want) ??
          opts.find((o) => collapse(o.text).toLowerCase().includes(want));
        if (!opt)
          return fail(
            `No option matching "${action.value}". Options: ${opts.map((o) => collapse(o.text)).join(', ')}`,
          );
        el.focus();
        el.value = opt.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, message: `Selected "${collapse(opt.text)}"`, point };
      }

      // type
      const target = editableTarget(el);
      if (!target) return fail(`${action.ref} is not a text field.`);
      const kind = classifyField({
        autocomplete: target.getAttribute('autocomplete') ?? undefined,
        name: target.getAttribute('name') ?? undefined,
        id: target.id,
        placeholder: target.getAttribute('placeholder') ?? undefined,
        label: labelText(target) || (target.getAttribute('aria-label') ?? undefined),
      });
      if (kind) {
        const verdict = checkSensitiveTyping(kind, action.text, location.hostname);
        if (!verdict.allowed) return fail(verdict.reason!, { blocked: true });
      }
      target.focus({ preventScroll: true });
      if (prepare) {
        // Trusted input path: clear here, the background inserts text via CDP.
        if (action.clear) clearField(target);
        return { ok: true, message: `Ready to type into ${action.ref}`, point: center(target) };
      }
      await typeInto(target, action.text, action.clear);
      return {
        ok: true,
        message: `Typed ${action.text.length} characters into ${action.ref}`,
        point,
      };
    }

    case 'press': {
      const target = deepActiveElement() ?? document.body;
      if (prepare) return { ok: true, message: 'Ready' };
      overlay.highlight(target, labelOverride ?? describeAction(action));
      const init = keyInit(action.key);
      const down = target.dispatchEvent(new KeyboardEvent('keydown', init));
      if (init.key!.length === 1 || init.key === 'Enter')
        target.dispatchEvent(new KeyboardEvent('keypress', init));
      if (down) defaultKeyBehavior(target, init.key!);
      target.dispatchEvent(new KeyboardEvent('keyup', init));
      return { ok: true, message: `Pressed ${action.key}` };
    }

    case 'scroll': {
      if (action.ref) {
        const el = resolveRef(action.ref);
        if (!el) return fail(`Element ${action.ref} is no longer on the page.`);
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        overlay.highlight(el, labelOverride ?? describeAction(action, accessibleName(el)));
      } else {
        const doc = document.scrollingElement ?? document.documentElement;
        const top = {
          up: doc.scrollTop - innerHeight * 0.8,
          down: doc.scrollTop + innerHeight * 0.8,
          top: 0,
          bottom: doc.scrollHeight,
        }[action.direction];
        window.scrollTo({ top, behavior: 'smooth' });
      }
      await sleep(450);
      return {
        ok: true,
        message: `Scrolled ${action.ref ? `to ${action.ref}` : action.direction}`,
      };
    }

    case 'wait': {
      if (action.text) {
        const needle = action.text.toLowerCase();
        const deadline = Date.now() + (action.ms ?? 8000);
        while (Date.now() < deadline) {
          if (document.body.innerText.toLowerCase().includes(needle))
            return { ok: true, message: `Found "${action.text}"` };
          await sleep(250);
        }
        return fail(
          `"${action.text}" did not appear within ${Math.round((action.ms ?? 8000) / 1000)}s`,
        );
      }
      await sleep(action.ms ?? 1000);
      return { ok: true, message: `Waited ${action.ms ?? 1000} ms` };
    }

    case 'navigate':
      return fail('navigate is handled by the background worker');
  }
}

function clearField(target: Field | HTMLElement) {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    setNativeValue(target, '');
    target.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }),
    );
  } else {
    document.getSelection()?.selectAllChildren(target);
    document.execCommand('delete');
  }
}

async function typeInto(target: Field | HTMLElement, text: string, clear: boolean) {
  if (clear) clearField(target);
  // Short strings are typed key by key (realistic, visible on video); long ones in one go.
  const perChar = text.length <= 60;
  const chunks = perChar ? Array.from(text) : [text];
  for (const ch of chunks) {
    const init = keyInit(ch.length === 1 ? ch : 'Unidentified');
    target.dispatchEvent(new KeyboardEvent('keydown', init));
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      setNativeValue(target, target.value + ch);
      target.dispatchEvent(
        new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }),
      );
    } else {
      document.execCommand('insertText', false, ch);
    }
    target.dispatchEvent(new KeyboardEvent('keyup', init));
    if (perChar) await sleep(14);
  }
  target.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Synthetic key events have no default action, so emulate the common ones. */
function defaultKeyBehavior(target: Element, key: string) {
  if (key === 'Enter') {
    if (target instanceof HTMLInputElement && target.form) target.form.requestSubmit();
    else if (
      target instanceof HTMLButtonElement ||
      target instanceof HTMLAnchorElement ||
      target.getAttribute('role') === 'button'
    )
      (target as HTMLElement).click();
  } else if (key === 'Tab') {
    const list = tabbables();
    const i = list.indexOf(target as HTMLElement);
    list[(i + 1) % list.length]?.focus();
  } else if (
    key === ' ' &&
    (target instanceof HTMLButtonElement ||
      (target instanceof HTMLInputElement && ['checkbox', 'radio'].includes(target.type)))
  ) {
    target.click();
  }
}
