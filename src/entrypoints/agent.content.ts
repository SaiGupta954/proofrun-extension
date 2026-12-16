import { act, settle } from '@/content/act';
import { maskSecrets } from '@/content/mask';
import { observe } from '@/content/observe';
import { Overlay } from '@/content/overlay';
import { resolveRef } from '@/content/refs';
import { registerHandlers, send, type ContentMessageMap } from '@/shared/messages';

declare global {
  interface Window {
    __proofrun?: boolean;
  }
}

/**
 * Observer + actor + overlay. Not registered in the manifest: the background
 * injects it on demand, and only into tabs whose domain is on the allow list.
 */
export default defineContentScript({
  matches: ['<all_urls>'],
  registration: 'runtime',
  main() {
    if (window.__proofrun) return; // already injected into this page
    window.__proofrun = true;

    const overlay = new Overlay({
      onPause: () => void send('control:set', { status: 'paused' }),
      onResume: () => void send('control:set', { status: 'running' }),
      onStop: () => void send('control:set', { status: 'stopping' }),
    });

    registerHandlers<ContentMessageMap>({
      'dom:ping': () => true,
      'dom:observe': ({ maxElements }) => observe(maxElements),
      'dom:act': async ({ action, label, prepare }) => {
        const result = await act(action, label, overlay, prepare);
        if (!prepare && result.ok) await settle();
        return result;
      },
      'dom:highlight': ({ ref, label }) => {
        const el = resolveRef(ref);
        if (!el) return false;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        overlay.highlight(el, label);
        return true;
      },
      'dom:settle': ({ timeoutMs }) => settle(timeoutMs),
      'dom:mask': async ({ values }) => {
        const n = maskSecrets(values);
        if (n) await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return n;
      },
      'overlay:bar': (state) => overlay.setBar(state),
      'overlay:ripple': ({ x, y }) => overlay.ripple(x, y),
      'overlay:clear': () => overlay.clear(),
      'overlay:visibility': async ({ hidden }) => {
        overlay.setHidden(hidden);
        // Two frames so the change is painted before a screenshot is taken.
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      },
    });
  },
});
