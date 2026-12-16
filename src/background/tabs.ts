import { isUrlAllowed } from '@/shared/domains';
import { sendToTab } from '@/shared/messages';
import { loadSettings } from '@/shared/settings';

export async function getTab(tabId: number): Promise<chrome.tabs.Tab> {
  return chrome.tabs.get(tabId);
}

/** Throws unless the tab's current URL is on the user's allow list. */
export async function ensureAllowed(tabId: number): Promise<chrome.tabs.Tab> {
  const [tab, settings] = await Promise.all([getTab(tabId), loadSettings()]);
  if (!tab.url || !isUrlAllowed(tab.url, settings.allowedDomains)) {
    let host = tab.url ?? 'this page';
    try {
      host = new URL(host).host;
    } catch {
      /* keep raw */
    }
    throw new Error(`${host} is not on your allowed domains. Add it in Settings → Safety.`);
  }
  return tab;
}

/** Injects the content script if it is not already running in the tab. */
export async function ensureInjected(tabId: number): Promise<void> {
  try {
    await sendToTab(tabId, 'dom:ping', undefined);
    return;
  } catch {
    /* not injected yet */
  }
  await waitForLoad(tabId, 10_000);
  await chrome.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/agent.js'] });
}

/** Resolves when the tab finishes loading (or immediately if it already has). */
export function waitForLoad(tabId: number, timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    const onUpdated = (id: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (id === tabId && info.status === 'complete') finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    void chrome.tabs.get(tabId).then((t) => t.status === 'complete' && finish(), finish);
  });
}
