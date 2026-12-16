import { create } from 'zustand';
import {
  loadSettings,
  parseSettings,
  saveSettings,
  watchSettings,
  type Settings,
} from '@/shared/settings';

interface SettingsState {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings> | ((s: Settings) => Settings)) => Promise<void>;
}

// Writes in flight from this page. While any are pending we ignore storage
// change events, so fast typing is never overwritten by a stale echo.
let pendingWrites = 0;

export const useSettings = create<SettingsState>((set, get) => ({
  settings: parseSettings(undefined),
  loaded: false,
  update: async (patch) => {
    const current = get().settings;
    const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch };
    set({ settings: next });
    pendingWrites++;
    try {
      await saveSettings(next);
    } finally {
      pendingWrites--;
    }
  },
}));

let started = false;
export function initSettings(): void {
  if (started) return;
  started = true;
  void loadSettings().then((settings) => useSettings.setState({ settings, loaded: true }));
  watchSettings((settings) => {
    if (pendingWrites === 0) useSettings.setState({ settings });
  });
}
