import { getControl, IDLE, setControl, watchControl, type ControlState } from '@/shared/control';
import { sendToTab } from '@/shared/messages';
import { detach } from './cdp';
import { ensureAllowed, ensureInjected } from './tabs';

/**
 * Keeps the in-page control bar in sync with the run control state, and
 * re-shows it after the page navigates (navigation drops the content script).
 */
async function pushBar(state: ControlState) {
  if (state.tabId === undefined || state.status === 'idle') return;
  try {
    await ensureAllowed(state.tabId);
    await ensureInjected(state.tabId);
    await sendToTab(state.tabId, 'overlay:bar', {
      visible: true,
      status: state.status,
      label: state.label,
      step: state.step,
      maxSteps: state.maxSteps,
    });
  } catch {
    /* tab gone or not allowed anymore */
  }
}

async function hideBar(tabId: number) {
  await sendToTab(tabId, 'overlay:clear', undefined).catch(() => {});
}

export function startControlSync() {
  let lastTab: number | undefined;
  watchControl(async (state) => {
    if (lastTab !== undefined && (state.status === 'idle' || state.tabId !== lastTab)) {
      await hideBar(lastTab);
      await detach(lastTab);
    }
    // Debug sessions have no agent loop to acknowledge a stop, so finish it here.
    if (state.status === 'stopping' && state.source === 'debug') return setControl(IDLE);
    lastTab = state.status === 'idle' ? undefined : state.tabId;
    await pushBar(state);
  });

  chrome.tabs.onUpdated.addListener(async (tabId, info) => {
    if (info.status !== 'complete') return;
    const state = await getControl();
    if (state.tabId === tabId && state.status !== 'idle') await pushBar(state);
  });

  chrome.tabs.onRemoved.addListener(async (tabId) => {
    const state = await getControl();
    if (state.tabId === tabId) await setControl(IDLE);
  });
}

export async function updateStatus(status: ControlState['status']) {
  const state = await getControl();
  if (state.status === 'idle') return;
  await setControl({ ...state, status });
}
