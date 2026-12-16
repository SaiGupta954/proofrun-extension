import { describeAction, type ActResult, type BrowserAction } from '@/shared/actions';
import { isUrlAllowed } from '@/shared/domains';
import { sendToTab } from '@/shared/messages';
import { loadSettings } from '@/shared/settings';
import { cdpClick, cdpInsertText, cdpPress } from './cdp';
import { ensureAllowed, ensureInjected, waitForLoad } from './tabs';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Executes one browser action in a tab. Every action re-checks the allow
 * list, because the previous action may have navigated somewhere else.
 */
export async function runAction(
  tabId: number,
  action: BrowserAction,
  label?: string,
): Promise<ActResult> {
  const settings = await loadSettings();

  if (action.type === 'navigate') {
    // Leaving a page is always fine; only the destination must be allowed.
    const tab = await chrome.tabs.get(tabId);
    let url: string;
    try {
      url = new URL(action.url, /^https?:/.test(tab.url ?? '') ? tab.url : undefined).href;
    } catch {
      return { ok: false, message: `Invalid URL: ${action.url}` };
    }
    if (!isUrlAllowed(url, settings.allowedDomains))
      return {
        ok: false,
        blocked: true,
        message: `${new URL(url).host} is not on your allowed domains.`,
      };
    await chrome.tabs.update(tabId, { url });
    await sleep(100);
    await waitForLoad(tabId);
    return {
      ok: true,
      message: `Opened ${label?.replace(/^Opening /, '') ?? url}`,
      navigated: true,
    };
  }

  const tab = await ensureAllowed(tabId);
  await ensureInjected(tabId);
  const before = tab.url;
  const trusted =
    settings.inputMode === 'debugger' && ['click', 'type', 'press'].includes(action.type);
  let result: ActResult;

  try {
    if (trusted) {
      result = await sendToTab(tabId, 'dom:act', { action, label, prepare: true });
      if (!result.ok) return result;
      if (action.type === 'click' && result.point) {
        await sendToTab(tabId, 'overlay:ripple', result.point);
        await cdpClick(tabId, result.point.x, result.point.y);
      } else if (action.type === 'type') {
        await cdpInsertText(tabId, action.text);
      } else if (action.type === 'press') {
        await cdpPress(tabId, action.key);
      }
      result = {
        ...result,
        message:
          result.message.replace(/^Ready to /, '').replace(/^\w/, (c) => c.toUpperCase()) +
          ' (trusted input)',
      };
      await sendToTab(tabId, 'dom:settle', {}).catch(() => {});
    } else {
      result = await sendToTab(tabId, 'dom:act', { action, label });
    }
  } catch (err) {
    // The message channel closes when the action unloads the page; that is a success.
    const now = await chrome.tabs.get(tabId);
    if (now.status !== 'loading' && now.url === before) throw err;
    result = { ok: true, message: `${label ?? describeAction(action)} — page navigated` };
  }

  await sleep(60);
  const after = await chrome.tabs.get(tabId);
  if (after.status === 'loading' || after.url !== before) {
    await waitForLoad(tabId);
    result.navigated = true;
  }
  return result;
}
