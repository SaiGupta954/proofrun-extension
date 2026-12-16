import {
  answerConfirm,
  dismissRun,
  explainFailure,
  planTest,
  resumeRunIfNeeded,
  startRun,
} from '@/background/agent';
import { startControlSync, updateStatus } from '@/background/control';
import { runAction } from '@/background/executor';
import { dismissSuite, initSuites, startSuite, stopSuite } from '@/background/suite';
import { captureTab } from '@/background/screenshot';
import { ensureAllowed, ensureInjected } from '@/background/tabs';
import { providers } from '@/llm/providers';
import { getControl, IDLE, setControl } from '@/shared/control';
import { registerHandlers, sendToTab, type MessageMap } from '@/shared/messages';
import { loadSettings } from '@/shared/settings';

// Service worker: the agent orchestrator (see background/agent.ts), plus the
// observe/act/screenshot endpoints used by the debug panel.
export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== chrome.runtime.OnInstalledReason.INSTALL) return;
    const settings = await loadSettings();
    if (!settings.onboarded)
      await chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html') });
  });

  startControlSync();
  void initSuites().then(resumeRunIfNeeded);

  registerHandlers<MessageMap>({
    'provider:test': ({ provider, apiKey, baseUrl }) =>
      providers[provider].testConnection({ apiKey, model: '', baseUrl }),
    'ui:openReport': async ({ runId, testId }) => {
      const hash = runId ? `#/run/${runId}` : testId ? `#/test/${testId}` : '';
      const url = chrome.runtime.getURL(`/report.html${hash}`);
      // Reuse an open report tab instead of stacking new ones.
      const base = chrome.runtime.getURL('/report.html');
      const existing = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(base));
      if (existing?.id) {
        await chrome.tabs.update(existing.id, { url, active: true });
        if (existing.windowId) await chrome.windows.update(existing.windowId, { focused: true });
      } else await chrome.tabs.create({ url });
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
      if ((await getControl()).source === 'run') throw new Error('A test run is in progress.');
      await ensureAllowed(tabId);
      await setControl({ status: 'running', tabId, source: 'debug', label: 'Debug session' });
    },
    'run:plan': ({ tabId, test, projectId }) => planTest(tabId, test, projectId),
    'run:start': ({
      tabId,
      test,
      plan,
      planUsage,
      streamId,
      testId,
      projectId,
      startUrl,
      replay,
    }) => startRun(tabId, test, plan, planUsage, streamId, { testId, projectId, startUrl, replay }),
    'suite:start': (opts) => startSuite(opts),
    'suite:stop': () => stopSuite(),
    'suite:dismiss': () => dismissSuite(),
    'run:confirm': ({ approve }) => answerConfirm(approve),
    'run:explain': () => explainFailure(),
    'run:dismiss': () => dismissRun(),
    'control:set': ({ status }) => updateStatus(status),
  });
});
