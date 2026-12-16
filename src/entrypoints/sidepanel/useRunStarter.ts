import { useState } from 'react';
import type { Plan } from '@/agent/schemas';
import { PROVIDERS } from '@/llm/catalog';
import { isUrlAllowed } from '@/shared/domains';
import { send } from '@/shared/messages';
import type { ActiveTab } from '@/ui/hooks/useActiveTab';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Usage = { input: number; output: number };

/** Checks shared by planning, running and suites. */
export function usePreflight(tab: ActiveTab | null, allowed: boolean) {
  const { settings } = useSettings();
  const needsKey =
    PROVIDERS[settings.activeProvider].needsKey &&
    !settings.providers[settings.activeProvider].apiKey;
  return (opts: { navigatingTo?: string } = {}): boolean => {
    if (needsKey) {
      toast({
        tone: 'warn',
        title: 'Add an API key first',
        body: 'Open Settings to choose a model.',
      });
      return false;
    }
    // Any tab can start a task: Proofrun asks before it reads or opens a site
    // that is not allowed. A saved test's start page must already be allowed.
    void allowed;
    const ok = opts.navigatingTo ? isUrlAllowed(opts.navigatingTo, settings.allowedDomains) : true;
    if (!tab?.id || !ok) {
      toast({
        tone: 'warn',
        title: 'This site is not on your allowed list',
        body: 'Add it under Settings → Safety.',
      });
      return false;
    }
    return true;
  };
}

/** Starts a run on the side panel's tab, with optional video. */
export function useRunStarter(tab: ActiveTab | null, allowed: boolean) {
  const { settings } = useSettings();
  const preflight = usePreflight(tab, allowed);
  const [starting, setStarting] = useState(false);

  const start = async (
    test: string,
    p: Plan,
    opts: {
      usage?: Usage;
      testId?: string;
      projectId?: string;
      startUrl?: string;
      replay?: boolean;
    } = {},
  ): Promise<boolean> => {
    // tabCapture needs the user's click, so the stream id is requested first,
    // before anything else is awaited.
    let streamId: string | undefined;
    if (settings.recordVideo && tab?.id) {
      try {
        streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      } catch (e) {
        toast({
          tone: 'warn',
          title: 'Running without video',
          body: `${errMsg(e)} Click the Proofrun toolbar icon on this tab once, then run again.`,
        });
      }
    }
    if (!preflight({ navigatingTo: opts.startUrl })) return false;
    const cleaned: Plan = {
      ...p,
      steps: p.steps.map((s) => s.trim()).filter(Boolean),
      assertions: p.assertions.map((s) => s.trim()).filter(Boolean),
    };
    if (!cleaned.steps.length) {
      toast({ tone: 'warn', title: 'The plan needs at least one step' });
      return false;
    }
    setStarting(true);
    try {
      await send('run:start', {
        tabId: tab!.id!,
        test,
        plan: cleaned,
        planUsage: opts.usage,
        streamId,
        testId: opts.testId,
        startUrl: opts.startUrl,
        replay: opts.replay,
        projectId: opts.projectId,
      });
      return true;
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not start', body: errMsg(e) });
      return false;
    } finally {
      setStarting(false);
    }
  };
  return { start, starting, preflight };
}
