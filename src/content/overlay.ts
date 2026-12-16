import type { BarState } from '@/shared/messages';

/**
 * In-page overlay, isolated in a shadow root: an animated highlight ring and
 * label that follow the element being acted on, a click ripple, and a floating
 * Pause / Stop control bar. Nothing here intercepts pointer events except the bar.
 */
export const OVERLAY_TAG = 'proofrun-overlay';

const CSS = /* css */ `
:host { all: initial; }
* { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif; }
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; }
.ring {
  position: fixed; border-radius: 10px; opacity: 0; transform: scale(1.12);
  box-shadow: 0 0 0 2px #8b5cf6, 0 0 0 6px rgba(139,92,246,.22), 0 0 28px 4px rgba(139,92,246,.45);
  transition: left .28s cubic-bezier(.2,.9,.3,1.15), top .28s cubic-bezier(.2,.9,.3,1.15),
    width .28s cubic-bezier(.2,.9,.3,1.15), height .28s cubic-bezier(.2,.9,.3,1.15), opacity .2s, transform .35s cubic-bezier(.2,.9,.3,1.3);
}
.ring.on { opacity: 1; transform: scale(1); }
.ring.on::after {
  content: ''; position: absolute; inset: -2px; border-radius: 12px; border: 2px solid rgba(167,139,250,.9);
  animation: pulse 1.4s ease-out infinite;
}
@keyframes pulse { from { opacity: .9; transform: scale(1); } to { opacity: 0; transform: scale(1.18); } }
.label {
  position: fixed; padding: 5px 10px; border-radius: 8px; font-size: 12px; font-weight: 600; line-height: 16px;
  color: #fff; white-space: nowrap; max-width: 320px; overflow: hidden; text-overflow: ellipsis;
  background: linear-gradient(135deg, #8b5cf6, #4f46e5);
  box-shadow: 0 6px 20px -4px rgba(79,70,229,.6), inset 0 1px 0 rgba(255,255,255,.25);
  opacity: 0; transform: translateY(4px); transition: opacity .2s, transform .25s, left .28s, top .28s;
}
.label.on { opacity: 1; transform: none; }
.ripple {
  position: fixed; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%;
  background: rgba(167,139,250,.55); border: 2px solid #a78bfa; animation: ripple .6s ease-out forwards;
}
@keyframes ripple { to { transform: scale(4.2); opacity: 0; } }
.bar {
  position: fixed; left: 50%; bottom: 20px; transform: translate(-50%, 30px); opacity: 0;
  display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 12px; border-radius: 14px;
  width: max-content; max-width: calc(100vw - 24px); white-space: nowrap;
  background: rgba(17,18,24,.82); color: #eef0f7; backdrop-filter: blur(16px) saturate(1.5);
  box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 18px 40px -10px rgba(0,0,0,.6);
  pointer-events: auto; transition: transform .4s cubic-bezier(.2,.9,.3,1.2), opacity .25s; font-size: 12.5px;
}
.bar.on { transform: translate(-50%, 0); opacity: 1; }
.logo { width: 18px; height: 18px; flex: none; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: #34d399; box-shadow: 0 0 8px #34d399; flex: none; }
.dot.paused { background: #fbbf24; box-shadow: 0 0 8px #fbbf24; }
.dot.running { animation: blink 1.2s ease-in-out infinite; }
@keyframes blink { 50% { opacity: .35; } }
.status { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.step { color: #9aa0b4; font-variant-numeric: tabular-nums; }
button {
  all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
  border-radius: 9px; font-size: 12px; font-weight: 600; color: #eef0f7; background: rgba(255,255,255,.08);
  transition: background .15s;
}
button:hover { background: rgba(255,255,255,.16); }
button.stop { background: rgba(244,63,94,.18); color: #fda4af; }
button.stop:hover { background: rgba(244,63,94,.3); }
button svg { width: 12px; height: 12px; flex: none; }
kbd { font: 600 10px/1 inherit; opacity: .6; border: 1px solid currentColor; border-radius: 4px; padding: 2px 3px; }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;

const LOGO = `<svg class="logo" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8B5CF6"/><stop offset="1" stop-color="#4F46E5"/></linearGradient></defs><rect x="1" y="1" width="30" height="30" rx="9" fill="url(#g)"/><path d="M9.5 16.3l4.4 4.4 8.6-9.4" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// SVG rather than unicode glyphs: pages with an odd charset can't garble these.
const ICON = {
  play: '<svg viewBox="0 0 12 12"><path d="M3 1.8v8.4L10 6z" fill="currentColor"/></svg>',
  pause:
    '<svg viewBox="0 0 12 12"><rect x="2.5" y="2" width="2.5" height="8" rx=".6" fill="currentColor"/><rect x="7" y="2" width="2.5" height="8" rx=".6" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 12 12"><rect x="2.5" y="2.5" width="7" height="7" rx="1.2" fill="currentColor"/></svg>',
};

export interface OverlayCallbacks {
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

export class Overlay {
  private host: HTMLElement;
  private ring: HTMLDivElement;
  private label: HTMLDivElement;
  private bar: HTMLDivElement;
  private layer: HTMLDivElement;
  private target: Element | null = null;
  private raf = 0;
  private bar_: BarState = { visible: false };

  constructor(private cb: OverlayCallbacks) {
    this.host = document.createElement(OVERLAY_TAG);
    const root = this.host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="layer"><div class="ring"></div><div class="label"></div></div><div class="bar" role="toolbar" aria-label="Proofrun controls"></div>`;
    this.layer = root.querySelector('.layer')!;
    this.ring = root.querySelector('.ring')!;
    this.label = root.querySelector('.label')!;
    this.bar = root.querySelector('.bar')!;
    this.bar.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest('button')?.dataset.action;
      if (action === 'pause') this.cb.onPause();
      if (action === 'resume') this.cb.onResume();
      if (action === 'stop') this.cb.onStop();
    });
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('scroll', this.position, { capture: true, passive: true });
    window.addEventListener('resize', this.position, { passive: true });
    this.mount();
  }

  private mount() {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  private onKey = (e: KeyboardEvent) => {
    // Esc in the page stops a run, but only while a run is active.
    if (e.key === 'Escape' && e.isTrusted && this.bar_.visible && this.bar_.status !== 'idle') {
      this.cb.onStop();
    }
  };

  highlight(el: Element, text?: string) {
    this.mount();
    this.target = el;
    this.ring.classList.remove('on');
    void this.ring.offsetWidth; // restart the pop-in transition
    this.ring.classList.add('on');
    this.label.textContent = text ?? '';
    this.label.classList.toggle('on', !!text);
    cancelAnimationFrame(this.raf);
    const follow = () => {
      this.position();
      if (this.target) this.raf = requestAnimationFrame(follow);
    };
    follow();
  }

  /** Moves ring + label onto the target. Runs every frame, and on scroll/resize
   * because rAF is paused while the tab is in the background. */
  private position = () => {
    if (!this.target) return;
    if (!this.target.isConnected) return this.clearHighlight();
    const r = this.target.getBoundingClientRect();
    const pad = 4;
    Object.assign(this.ring.style, {
      left: `${r.left - pad}px`,
      top: `${r.top - pad}px`,
      width: `${r.width + pad * 2}px`,
      height: `${r.height + pad * 2}px`,
    });
    const above = r.top > 34;
    Object.assign(this.label.style, {
      left: `${Math.max(8, Math.min(r.left - pad, innerWidth - 330))}px`,
      top: `${above ? r.top - pad - 30 : r.bottom + pad + 6}px`,
    });
  };

  clearHighlight() {
    cancelAnimationFrame(this.raf);
    this.target = null;
    this.ring.classList.remove('on');
    this.label.classList.remove('on');
  }

  ripple(x: number, y: number) {
    this.mount();
    const r = document.createElement('div');
    r.className = 'ripple';
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    this.layer.appendChild(r);
    setTimeout(() => r.remove(), 700);
  }

  setBar(state: BarState) {
    this.mount();
    this.bar_ = state;
    if (!state.visible) {
      this.bar.classList.remove('on');
      return;
    }
    const paused = state.status === 'paused';
    const step = state.step
      ? `<span class="step">${state.step}${state.maxSteps ? `/${state.maxSteps}` : ''}</span>`
      : '';
    this.bar.innerHTML = `${LOGO}<span class="dot ${paused ? 'paused' : 'running'}"></span><span class="status"></span>${step}
      ${paused ? `<button data-action="resume">${ICON.play} Resume</button>` : `<button data-action="pause">${ICON.pause} Pause</button>`}
      <button class="stop" data-action="stop">${ICON.stop} Stop <kbd>esc</kbd></button>`;
    // textContent, not innerHTML, for anything that came from the page or model.
    this.bar.querySelector('.status')!.textContent = paused ? 'Paused' : (state.label ?? 'Running');
    // Force a reflow so the entrance transition plays without waiting for a frame.
    void this.bar.offsetWidth;
    this.bar.classList.add('on');
  }

  /** Hide everything briefly so screenshots show the page, not our chrome. */
  setHidden(hidden: boolean) {
    this.host.style.visibility = hidden ? 'hidden' : '';
  }

  clear() {
    this.clearHighlight();
    this.setBar({ visible: false });
  }
}
