import { registerHandlers } from '@/shared/messages';
import { providers } from '@/llm/providers';
import { loadSettings } from '@/shared/settings';

// Service worker: in later phases this becomes the agent orchestrator.
export default defineBackground(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== chrome.runtime.OnInstalledReason.INSTALL) return;
    const settings = await loadSettings();
    if (!settings.onboarded)
      await chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html') });
  });

  registerHandlers({
    'provider:test': ({ provider, apiKey, baseUrl }) =>
      providers[provider].testConnection({ apiKey, model: '', baseUrl }),
    'ui:openReport': async ({ runId }) => {
      const url = chrome.runtime.getURL(`/report.html${runId ? `#/run/${runId}` : ''}`);
      await chrome.tabs.create({ url });
    },
  });
});
