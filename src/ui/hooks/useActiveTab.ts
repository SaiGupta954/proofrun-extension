import { useEffect, useState } from 'react';

export interface ActiveTab {
  id?: number;
  windowId?: number;
  url?: string;
  title?: string;
  favIconUrl?: string;
}

/** Tracks the active tab of the current window (used by the side panel). */
export function useActiveTab(): ActiveTab | null {
  const [tab, setTab] = useState<ActiveTab | null>(null);
  useEffect(() => {
    const refresh = async () => {
      const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
      setTab(
        t
          ? { id: t.id, windowId: t.windowId, url: t.url, title: t.title, favIconUrl: t.favIconUrl }
          : null,
      );
    };
    void refresh();
    const onUpdated = (_id: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (info.url || info.title || info.status === 'complete') void refresh();
    };
    const onActivated = () => void refresh();
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.windows.onFocusChanged.addListener(onActivated);
    return () => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.windows.onFocusChanged.removeListener(onActivated);
    };
  }, []);
  return tab;
}
