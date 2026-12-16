import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Play, Sparkles } from 'lucide-react';
import type { Plan } from '@/agent/schemas';
import { PROVIDERS } from '@/llm/catalog';
import { EXAMPLE_PROMPTS } from '@/shared/examples';
import { send } from '@/shared/messages';
import { Button, Card, Kbd, Textarea } from '@/ui/components';
import type { ActiveTab } from '@/ui/hooks/useActiveTab';
import { useComposer } from '@/ui/hooks/useComposer';
import { useActiveRun, useActiveSuite } from '@/ui/hooks/useRun';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { ProviderDot } from '@/ui/settings/ProviderSettings';
import { Hero } from '@/ui/three/Hero';
import { PlanEditor } from './PlanEditor';
import { RunView } from './RunView';
import { SaveTestButton } from './SaveTest';
import { SecretChips } from './SecretChips';
import { SuiteBanner } from './SuiteBanner';
import { errMsg, useRunStarter } from './useRunStarter';

type Usage = { input: number; output: number };

export function TestView({ tab, allowed }: { tab: ActiveTab | null; allowed: boolean }) {
  const { settings } = useSettings();
  const { run, loaded } = useActiveRun();
  const suite = useActiveSuite();
  const c = useComposer();
  const { stage, draft, plan, planUsage } = c;
  const { start: startRun, starting, preflight } = useRunStarter(tab, allowed);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const provider = settings.providers[settings.activeProvider];
  const needsKey = PROVIDERS[settings.activeProvider].needsKey && !provider.apiKey;

  const makePlan = async () => {
    if (!draft.trim()) return inputRef.current?.focus();
    if (!preflight()) return;
    c.set({ stage: 'planning' });
    try {
      const res = await send('run:plan', {
        tabId: tab!.id!,
        test: draft.trim(),
        projectId: c.projectId,
      });
      // A new plan for an edited draft is no longer the saved test's plan.
      c.set({ plan: res.plan, planUsage: res.usage, stage: 'review' });
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not plan the test', body: errMsg(e) });
      c.set({ stage: 'compose' });
    }
  };

  const start = async (test: string, p: Plan, usage?: Usage, testId = c.testId) => {
    const ok = await startRun(test, p, { usage, testId, projectId: c.projectId });
    if (ok) c.set({ stage: 'compose' });
  };

  // ⌘↵: plan from the composer, or run from plan review.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter' || run?.status === 'running') return;
      e.preventDefault();
      if (stage === 'review' && plan) void start(draft.trim(), plan, planUsage);
      else if (stage === 'compose' && !run) void makePlan();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!loaded) return null;

  const suiteBanner = suite && <SuiteBanner suite={suite} />;
  if (run) {
    const inSuite = suite?.status === 'running';
    return (
      <>
        {suiteBanner}
        <RunView
          run={run}
          inSuite={inSuite}
          onRerun={() => void start(run.test, run.plan, undefined, run.testId)}
          onNew={() => {
            c.set({
              draft: run.test,
              plan: null,
              stage: 'compose',
              testId: undefined,
              testName: undefined,
            });
            void send('run:dismiss', undefined).catch((e: Error) =>
              toast({ tone: 'warn', title: e.message }),
            );
          }}
        />
      </>
    );
  }

  if (stage === 'review' && plan)
    return (
      <>
        {suiteBanner}
        <PlanEditor
          plan={plan}
          onChange={(p) => c.set({ plan: p })}
          onBack={() => c.set({ stage: 'compose' })}
          onRun={() => void start(draft.trim(), plan, planUsage)}
          starting={starting}
          savedName={c.testName}
          extra={
            <SaveTestButton
              test={draft.trim()}
              plan={plan}
              startUrl={tab?.url}
              testId={c.testId}
              defaultName={c.testName}
            />
          }
        />
      </>
    );

  const planning = stage === 'planning';
  return (
    <>
      {suiteBanner}
      {c.testName && (
        <div className="text-muted flex items-center gap-2 px-1 text-[12px]">
          <span className="min-w-0 flex-1 truncate">
            Editing <span className="text-fg font-medium">{c.testName}</span>
          </span>
          <button
            type="button"
            className="text-faint hover:text-fg cursor-pointer"
            onClick={c.reset}
          >
            New test instead
          </button>
        </div>
      )}
      <Card className="p-2.5">
        <Textarea
          ref={inputRef}
          rows={5}
          value={draft}
          disabled={planning}
          onChange={(e) => c.set({ draft: e.target.value })}
          placeholder={
            'Describe a test in plain English…\n\ne.g. Log in as {{TEST_EMAIL}}, add "Blue T-shirt" to the cart, and check the total is $25.00.'
          }
          className="bg-transparent ring-0 hover:ring-0 focus:ring-0"
        />
        <SecretChips
          onInsert={(t) =>
            c.set({ draft: `${draft}${draft && !/\s$/.test(draft) ? ' ' : ''}${t}` })
          }
        />
        <div className="border-line/60 mt-1 flex items-center gap-2 border-t pt-2.5">
          <button
            type="button"
            onClick={() => void chrome.runtime.openOptionsPage()}
            className="text-muted hover:bg-surface-2 hover:text-fg inline-flex h-7 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[12px]"
            title="Change model"
          >
            <ProviderDot id={settings.activeProvider} />
            <span className="truncate font-mono text-[11.5px]">{provider.model || 'no model'}</span>
          </button>
          <div className="flex-1" />
          <Button
            variant="primary"
            loading={planning}
            onClick={() => void makePlan()}
            icon={<Play className="size-3.5 fill-current" />}
          >
            {planning ? 'Planning…' : 'Run'} {!planning && <Kbd className="ml-0.5">⌘↵</Kbd>}
          </Button>
        </div>
      </Card>

      {planning && (
        <Card className="space-y-2.5 p-3">
          {[70, 90, 55, 80].map((w, i) => (
            <motion.div
              key={i}
              className="bg-surface-2 h-3 rounded-full"
              style={{ width: `${w}%` }}
              animate={{ opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.12 }}
            />
          ))}
          <div className="text-faint pt-1 text-[11.5px]">
            Reading your test and drafting a plan…
          </div>
        </Card>
      )}

      {needsKey && (
        <button
          type="button"
          onClick={() => void chrome.runtime.openOptionsPage()}
          className="bg-accent/10 ring-accent/25 hover:bg-accent/15 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[12px] ring-1"
        >
          <Sparkles className="text-accent size-4" />
          <span>
            <span className="font-medium">Connect a model</span>
            <span className="text-muted"> to start running tests.</span>
          </span>
        </button>
      )}

      {!planning && (
        <div className="pt-2 text-center">
          <Hero className="mx-auto h-40 w-full" />
          <div className="font-medium">No runs yet</div>
          <p className="text-muted mx-auto mt-1 max-w-[260px] text-[12px]">
            Write a test above, or start from an example.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {EXAMPLE_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  c.set({ draft: p.text });
                  inputRef.current?.focus();
                }}
                className="bg-surface text-muted shadow-card hover:text-fg h-7 cursor-pointer rounded-full px-3 text-[12px] transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
