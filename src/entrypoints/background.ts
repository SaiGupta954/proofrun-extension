import { startControlSync, updateStatus } from '@/background/control';
import { runAction } from '@/background/executor';
import { captureTab } from '@/background/screenshot';
import { ensureAllowed, ensureInjected } from '@/background/tabs';
import { providers } from '@/llm/providers';
import { IDLE, setControl } from '@/shared/control';
import { registerHandlers, sendToTab, type MessageMap } from '@/shared/messages';
import { loadSettings } from '@/shared/settings';

// Service worker: the agent orchestrator. Phase 2 exposes observe/act/screenshot
// for the debug panel; the agent loop arrives in Phase 3.
export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== chrome.runtime.OnInstalledReason.INSTALL) return;
    const settings = await loadSettings();
    if (!settings.onboarded)
      await chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html') });
  });

  startControlSync();

  registerHandlers<MessageMap>({
    'provider:test': ({ provider, apiKey, baseUrl }) =>
      providers[provider].testConnection({ apiKey, model: '', baseUrl }),
    'ui:openReport': async ({ runId }) => {
      const url = chrome.runtime.getURL(`/report.html${runId ? `#/run/${runId}` : ''}`);
      await chrome.tabs.create({ url });
    },
    'debug:observe': async ({ tabId }) => {
      await ensureAllowed(tabId);
      await ensureInjected(tabId);
      return sendToTab(tabId, 'dom:observe', {});
    },
    'debug:screenshot': async ({ tabId }) => {
      await ensureAllowed(tabId);
      await ensureInjected(tabId);
      return captureTab(tabId);
    },
    'debug:act': ({ tabId, action }) => runAction(tabId, action),
    'debug:highlight': async ({ tabId, ref }) => {
      await ensureAllowed(tabId);
      await ensureInjected(tabId);
      return sendToTab(tabId, 'dom:highlight', { ref });
    },
    'debug:session': async ({ tabId, on }) => {
      if (!on) return setControl(IDLE);
      await ensureAllowed(tabId);
      await setControl({ status: 'running', tabId, source: 'debug', label: 'Debug session' });
    },
    'control:set': ({ status }) => updateStatus(status),
  });
});
