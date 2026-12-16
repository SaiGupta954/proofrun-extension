/**
 * Trusted input via the Chrome DevTools Protocol (chrome.debugger). Events
 * sent this way are isTrusted=true, which some apps require. Attaching shows
 * Chrome's "is debugging this browser" banner, so it is opt-in.
 */
const attached = new Set<number>();

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId !== undefined) attached.delete(source.tabId);
});

export async function attach(tabId: number): Promise<void> {
  if (attached.has(tabId)) return;
  await chrome.debugger.attach({ tabId }, '1.3');
  attached.add(tabId);
}

export async function detach(tabId: number): Promise<void> {
  if (!attached.has(tabId)) return;
  attached.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
}

export function isAttached(tabId: number): boolean {
  return attached.has(tabId);
}

export function cdp<T = unknown>(tabId: number, method: string, params?: object): Promise<T> {
  return chrome.debugger.sendCommand({ tabId }, method, params) as Promise<T>;
}

export async function cdpClick(tabId: number, x: number, y: number): Promise<void> {
  await attach(tabId);
  const base = { x, y, button: 'left', clickCount: 1 } as const;
  await cdp(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp(tabId, 'Input.dispatchMouseEvent', { ...base, type: 'mousePressed' });
  await cdp(tabId, 'Input.dispatchMouseEvent', { ...base, type: 'mouseReleased' });
}

export async function cdpInsertText(tabId: number, text: string): Promise<void> {
  await attach(tabId);
  await cdp(tabId, 'Input.insertText', { text });
}

const KEYS: Record<string, { code: string; keyCode: number; text?: string }> = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Tab: { code: 'Tab', keyCode: 9 },
  Escape: { code: 'Escape', keyCode: 27 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Space: { code: 'Space', keyCode: 32, text: ' ' },
};

export async function cdpPress(tabId: number, key: string): Promise<void> {
  await attach(tabId);
  const k =
    KEYS[key] ??
    (key.length === 1
      ? { code: `Key${key.toUpperCase()}`, keyCode: key.toUpperCase().charCodeAt(0), text: key }
      : null);
  if (!k) throw new Error(`Unsupported key "${key}"`);
  const common = {
    key: key === 'Space' ? ' ' : key,
    code: k.code,
    windowsVirtualKeyCode: k.keyCode,
  };
  await cdp(tabId, 'Input.dispatchKeyEvent', {
    ...common,
    type: k.text ? 'keyDown' : 'rawKeyDown',
    text: k.text,
  });
  await cdp(tabId, 'Input.dispatchKeyEvent', { ...common, type: 'keyUp' });
}
