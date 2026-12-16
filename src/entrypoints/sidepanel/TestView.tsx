import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Sparkles } from 'lucide-react';
import type { Plan } from '@/agent/schemas';
import { PROVIDERS } from '@/llm/catalog';
import { EXAMPLE_PROMPTS } from '@/shared/examples';
import { send } from '@/shared/messages';
import { Button, Card, Kbd, Textarea } from '@/ui/components';
import type { ActiveTab } from '@/ui/hooks/useActiveTab';
import { useActiveRun } from '@/ui/hooks/useRun';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { ProviderDot } from '@/ui/settings/ProviderSettings';
import { Hero } from '@/ui/three/Hero';
import { PlanEditor } from './PlanEditor';
import { RunView } from './RunView';

type Stage = 'compose' | 'planning' | 'review';
type Usage = { input: number; output: number };

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function TestView({ tab, allowed }: { tab: ActiveTab | null; allowed: boolean }) {
  const { settings } = useSettings();
  const { run, loaded } = useActiveRun();
  const [stage, setStage] = useState<Stage>('compose');
  const [draft, setDraft] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planUsage, setPlanUsage] = useState<Usage | undefined>();
  const [starting, setStarting] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const provider = settings.providers[settings.activeProvider];
  const needsKey = PROVIDERS[settings.activeProvider].needsKey && !provider.apiKey;

  const preflight = (): boolean => {
    if (needsKey) {
      toast({
        tone: 'warn',
        title: 'Add an API key first',
        body: 'Open Settings to choose a model.',
      });
      return false;
    }
    if (!tab?.id || !allowed) {
      toast({
        tone: 'warn',
        title: 'This site is not on your allowed list',
        body: 'Add it under Settings → Safety.',
      });
      return false;
    }
    return true;
  };

  const makePlan = async () => {
    if (!draft.trim()) return inputRef.current?.focus();
    if (!preflight()) return;
    setStage('planning');
    try {
      const res = await send('run:plan', { tabId: tab!.id!, test: draft.trim() });
      setPlan(res.plan);
      setPlanUsage(res.usage);
      setStage('review');
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not plan the test', body: errMsg(e) });
      setStage('compose');
    }
  };

  const start = async (test: string, p: Plan, usage?: Usage) => {
    if (!preflight()) return;
    const cleaned: Plan = {
      ...p,
      steps: p.steps.map((s) => s.trim()).filter(Boolean),
      assertions: p.assertions.map((s) => s.trim()).filter(Boolean),
    };
    if (!cleaned.steps.length)
      return toast({ tone: 'warn', title: 'The plan needs at least one step' });
    setStarting(true);
    try {
      await send('run:start', { tabId: tab!.id!, test, plan: cleaned, planUsage: usage });
      setStage('compose');
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not start', body: errMsg(e) });
    } finally {
      setStarting(false);
    }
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

  if (run) {
    return (
      <RunView
        run={run}
        onRerun={() => void start(run.test, run.plan)}
        onNew={() => {
          setDraft(run.test);
          setPlan(null);
          void send('run:dismiss', undefined);
        }}
      />
    );
  }

  if (stage === 'review' && plan)
    return (
      <PlanEditor
        plan={plan}
        onChange={setPlan}
        onBack={() => setStage('compose')}
        onRun={() => void start(draft.trim(), plan, planUsage)}
        starting={starting}
      />
    );

  const planning = stage === 'planning';
  return (
    <>
      <Card className="p-2.5">
        <Textarea
          ref={inputRef}
          rows={5}
          value={draft}
          disabled={planning}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            'Describe a test in plain English…\n\ne.g. Log in as {{TEST_EMAIL}}, add "Blue T-shirt" to the cart, and check the total is $25.00.'
          }
          className="bg-transparent ring-0 hover:ring-0 focus:ring-0"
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
                  setDraft(p.text);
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
