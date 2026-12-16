import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertOctagon,
  Bot,
  CheckCircle2,
  ChevronDown,
  Circle,
  Lightbulb,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  ShieldAlert,
  Square,
  Wand2,
  XCircle,
} from 'lucide-react';
import { send } from '@/shared/messages';
import type { AssertionResult, RunRecord, RunStep, StepStatus } from '@/shared/run';
import { Badge, Button, Card, Thumb, type Tone } from '@/ui/components';
import { useControl, useNow } from '@/ui/hooks/useRun';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { estimateCost, formatCost } from '@/shared/cost';
import { isSeriousNetwork } from '@/shared/telemetry';
import { ConsolePanel, NetworkPanel, VideoPanel } from './Evidence';
import { ExportMenu } from './ExportMenu';
import { SaveTestButton } from './SaveTest';
import { cn } from '@/ui/lib/cn';

const STEP_TONE: Record<StepStatus, Tone> = {
  thinking: 'accent',
  running: 'info',
  ok: 'pass',
  pass: 'pass',
  failed: 'fail',
  fail: 'fail',
  blocked: 'warn',
};
const STEP_LABEL: Record<StepStatus, string> = {
  thinking: 'thinking',
  running: 'running',
  ok: 'ok',
  pass: 'PASS',
  failed: 'failed',
  fail: 'FAIL',
  blocked: 'blocked',
};

const fmtDuration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};
const fmtTokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

/** Latest result per plan assertion (plus any extra checks), in plan order. */
function assertionRows(run: RunRecord): { text: string; result?: AssertionResult }[] {
  const rows = run.plan.assertions.map((text, i) => ({
    text,
    result: [...run.assertions].reverse().find((a) => a.planIndex === i),
  }));
  const extras = run.assertions
    .filter((a) => a.planIndex < 0)
    .map((a) => ({ text: a.description, result: a }));
  return [...rows, ...extras];
}

/** How much of the run came from the replay cache, and where the AI took over. */
function ReplaySummary({ run }: { run: RunRecord }) {
  const r = run.replay!;
  const running = run.status === 'running';
  const healed = r.healed;
  return (
    <div
      className={cn(
        'flex gap-2.5 rounded-xl px-3 py-2.5 text-[12px] ring-1',
        healed ? 'bg-warn/10 ring-warn/30' : 'bg-accent/10 ring-accent/25',
      )}
    >
      {healed ? (
        <Wand2 className="text-warn mt-0.5 size-4 shrink-0" />
      ) : (
        <Repeat className="text-accent mt-0.5 size-4 shrink-0" />
      )}
      <div className="min-w-0">
        <div className={cn('font-medium', healed ? 'text-warn' : 'text-accent')}>
          {healed
            ? `Self-healed at step ${healed.step}`
            : running
              ? 'Replaying the last passing run'
              : 'Replayed from cache'}
        </div>
        <div className="text-muted">
          {r.replayed} step{r.replayed === 1 ? '' : 's'} replayed without the model
          {r.aiChecks ? ` · ${r.aiChecks} check${r.aiChecks === 1 ? '' : 's'} by the AI` : ''}
          {run.llmCalls
            ? ` · ${run.llmCalls} model call${run.llmCalls === 1 ? '' : 's'}`
            : ' · no model calls'}
        </div>
        {healed && (
          <div className="text-muted mt-1">
            {healed.reason}
            {!running &&
              (run.status === 'passed'
                ? ' The AI finished the test and the cache was updated.'
                : ' The cache was kept as it was.')}
          </div>
        )}
      </div>
    </div>
  );
}

/** The PASS/FAIL summary shown once a run ends. */
function Verdict({ run }: { run: RunRecord }) {
  const rows = assertionRows(run);
  const checked = rows.filter((r) => r.result);
  const passed = checked.filter((r) => r.result!.pass).length;
  const consoleErrors = run.console.filter((c) => c.level === 'error').length;
  const seriousNet = run.network.filter(isSeriousNetwork).length;
  const ok = run.status === 'passed';
  const Icon = ok ? CheckCircle2 : run.status === 'stopped' ? Square : XCircle;
  const parts = [
    rows.length ? `${passed}/${rows.length} assertions passed` : 'no assertions',
    consoleErrors ? `${consoleErrors} console error${consoleErrors > 1 ? 's' : ''}` : '',
    run.network.length
      ? `${run.network.length} failed request${run.network.length > 1 ? 's' : ''}${seriousNet ? ` (${seriousNet} serious)` : ''}`
      : '',
  ].filter(Boolean);
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
      className={cn(
        'mt-3 flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1',
        ok
          ? 'bg-pass/10 ring-pass/30'
          : run.status === 'stopped'
            ? 'bg-surface-2 ring-line'
            : 'bg-fail/10 ring-fail/30',
      )}
    >
      <Icon
        className={cn(
          'size-7 shrink-0',
          ok ? 'text-pass' : run.status === 'stopped' ? 'text-muted' : 'text-fail',
        )}
      />
      <div className="min-w-0">
        <div
          className={cn(
            'text-[15px] font-semibold tracking-tight',
            ok ? 'text-pass' : run.status === 'stopped' ? 'text-fg' : 'text-fail',
          )}
        >
          {ok
            ? 'PASS'
            : run.status === 'stopped'
              ? 'STOPPED'
              : run.status === 'error'
                ? 'ERROR'
                : 'FAIL'}
        </div>
        <div className="text-muted text-[11.5px]">{parts.join(' · ')}</div>
      </div>
    </motion.div>
  );
}

function Header({ run }: { run: RunRecord }) {
  const control = useControl();
  const running = run.status === 'running';
  const paused = running && control.status === 'paused' && !run.pendingConfirm;
  const now = useNow(running);
  const elapsed = (run.endedAt ?? now) - run.startedAt;
  const lastStep = run.steps.at(-1)?.index ?? 0;
  const { settings } = useSettings();
  const cost = estimateCost(run.usage, settings.pricing, run.provider, run.model);

  const status: { tone: Tone; label: string } = running
    ? paused
      ? { tone: 'warn', label: 'Paused' }
      : { tone: 'accent', label: 'Running' }
    : run.status === 'passed'
      ? { tone: 'pass', label: 'Passed' }
      : run.status === 'failed'
        ? { tone: 'fail', label: 'Failed' }
        : run.status === 'stopped'
          ? { tone: 'neutral', label: 'Stopped' }
          : { tone: 'fail', label: 'Error' };

  return (
    <Card
      className={cn(
        'p-3 transition-shadow duration-500',
        run.status === 'passed' &&
          'shadow-[0_0_0_1px_hsl(var(--pass)/.45),0_10px_30px_-10px_hsl(var(--pass)/.5)]',
        (run.status === 'failed' || run.status === 'error') &&
          'shadow-[0_0_0_1px_hsl(var(--fail)/.45),0_10px_30px_-10px_hsl(var(--fail)/.5)]',
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Badge tone={status.tone} dot pulse={running && !paused}>
              {status.label}
            </Badge>
            <span className="text-faint truncate text-[11.5px]">
              {run.provider} · {run.model}
              {!run.vision && ' · text only'}
              {run.replay && ' · replay'}
            </span>
          </div>
          <div className="mt-1.5 text-[14px] leading-snug font-semibold">{run.plan.title}</div>
        </div>
      </div>
      {!running && <Verdict run={run} />}
      <div className="text-faint mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
        <div>
          <div className="text-fg text-[13px] font-medium tabular-nums">
            {lastStep}
            <span className="text-faint">/{run.maxSteps}</span>
          </div>
          steps
        </div>
        <div>
          <div className="text-fg text-[13px] font-medium tabular-nums">{fmtDuration(elapsed)}</div>
          duration
        </div>
        <div title={`${run.usage.input} in · ${run.usage.output} out · ${run.llmCalls} calls`}>
          <div className="text-fg text-[13px] font-medium tabular-nums">
            {fmtTokens(run.usage.input + run.usage.output)}
          </div>
          tokens{cost !== undefined && <span> · {formatCost(cost)}</span>}
        </div>
      </div>
      {running && (
        <div className="mt-3 flex gap-2">
          <Button
            className="flex-1"
            icon={
              paused ? (
                <Play className="size-3.5 fill-current" />
              ) : (
                <Pause className="size-3.5 fill-current" />
              )
            }
            disabled={!!run.pendingConfirm}
            onClick={() => void send('control:set', { status: paused ? 'running' : 'paused' })}
          >
            {paused ? 'Resume' : 'Pause'}
          </Button>
          <Button
            className="flex-1"
            variant="danger"
            icon={<Square className="size-3 fill-current" />}
            onClick={() => void send('control:set', { status: 'stopping' })}
          >
            Stop <span className="text-[10.5px] opacity-70">esc</span>
          </Button>
        </div>
      )}
    </Card>
  );
}

function ConfirmBanner({ run }: { run: RunRecord }) {
  const pc = run.pendingConfirm;
  if (!pc || pc.answer !== undefined) return null;
  let host = '';
  try {
    host = new URL(run.steps.at(-1)?.url ?? '').host;
  } catch {
    /* ignore */
  }
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-warn/10 ring-warn/40 rounded-xl p-3 ring-1"
    >
      <div className="flex gap-2">
        <ShieldAlert className="text-warn mt-0.5 size-4 shrink-0" />
        <div className="min-w-0">
          {pc.site ? (
            <>
              <div className="text-warn font-medium">Allow Proofrun on {pc.site}?</div>
              <div className="text-muted mt-0.5 text-[12px]">
                To continue, the agent needs to open and use{' '}
                <span className="text-fg font-medium">{pc.site}</span>. If you allow it, the site is
                added to your allowed list (Settings → Safety).
              </div>
            </>
          ) : (
            <>
              <div className="text-warn font-medium">Confirm this action</div>
              <div className="text-muted mt-0.5 text-[12px]">
                <span className="text-fg font-medium">{pc.label}</span> looks final or destructive
                {host && ` on ${host}`}.
              </div>
            </>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void send('run:confirm', { approve: false })}
        >
          {pc.site ? 'Don’t allow' : 'Don’t do it'}
        </Button>
        <Button
          size="sm"
          variant="primary"
          onClick={() => void send('run:confirm', { approve: true })}
        >
          {pc.site ? `Allow ${pc.site}` : 'Allow once'}
        </Button>
      </div>
    </motion.div>
  );
}

function Assertions({ run }: { run: RunRecord }) {
  const rows = assertionRows(run);
  const [open, setOpen] = useState<number | null>(null);
  if (!rows.length) return null;
  return (
    <Card className="p-1.5">
      <div className="text-faint px-1.5 pt-1 pb-1.5 text-[11px] font-medium tracking-wide uppercase">
        Assertions
      </div>
      {rows.map((row, i) => {
        const r = row.result;
        const Icon = !r ? Circle : r.pass ? CheckCircle2 : XCircle;
        return (
          <div key={i}>
            <button
              type="button"
              disabled={!r}
              onClick={() => setOpen(open === i ? null : i)}
              className="hover:bg-surface-2 flex w-full cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1.5 text-left disabled:cursor-default disabled:hover:bg-transparent"
            >
              <Icon
                className={cn(
                  'mt-0.5 size-4 shrink-0',
                  !r ? 'text-faint' : r.pass ? 'text-pass' : 'text-fail',
                )}
              />
              <span className={cn('min-w-0 flex-1 text-[12.5px]', !r && 'text-muted')}>
                {row.text}
              </span>
              {r && (
                <ChevronDown
                  className={cn(
                    'text-faint mt-0.5 size-3.5 shrink-0 transition-transform',
                    open === i && 'rotate-180',
                  )}
                />
              )}
            </button>
            <AnimatePresence initial={false}>
              {r && open === i && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-bg-elev ring-line mb-1.5 ml-7.5 space-y-1 rounded-lg p-2.5 text-[12px] ring-1">
                    <div>
                      <span className="text-faint">Expected </span>
                      {r.expected}
                    </div>
                    <div>
                      <span className="text-faint">Saw </span>
                      <span className={r.pass ? 'text-pass' : 'text-fail'}>{r.actual}</span>
                    </div>
                    {r.downgraded && <div className="text-warn">{r.downgraded}</div>}
                    {r.evidence.length > 0 && (
                      <div className="text-muted font-mono text-[11px]">
                        {r.evidence.map((e) => (
                          <div key={e} className="truncate">
                            {e}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <Thumb id={r.screenshotId} className="h-14 w-24" />
                      <span className="text-faint text-[11px]">Step {r.step} screenshot</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </Card>
  );
}

function StepCard({
  step,
  run,
  isLastFailure,
}: {
  step: RunStep;
  run: RunRecord;
  isLastFailure: boolean;
}) {
  const [explaining, setExplaining] = useState(false);
  const bad = step.status === 'failed' || step.status === 'fail';
  const canExplain = isLastFailure && run.status !== 'running';

  const explain = async () => {
    setExplaining(true);
    try {
      await send('run:explain', undefined);
    } catch (e) {
      toast({
        tone: 'fail',
        title: 'Could not explain',
        body: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setExplaining(false);
    }
  };

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      className="relative pl-6"
    >
      <span
        className={cn(
          'ring-bg absolute top-3.5 left-[5px] size-[11px] rounded-full ring-[3px]',
          {
            pass: 'bg-pass',
            fail: 'bg-fail',
            warn: 'bg-warn',
            info: 'bg-info',
            accent: 'bg-accent',
            neutral: 'bg-faint',
          }[STEP_TONE[step.status]],
          (step.status === 'thinking' || step.status === 'running') && 'animate-pulse',
        )}
      />
      <Card
        className={cn(
          'p-2.5',
          bad && 'shadow-[0_0_0_1px_hsl(var(--fail)/.55),0_0_24px_-4px_hsl(var(--fail)/.45)]',
          step.status === 'blocked' && 'shadow-[0_0_0_1px_hsl(var(--warn)/.45)]',
        )}
      >
        <div className="flex gap-2.5">
          <Thumb id={step.screenshotId} className="h-12 w-[72px]" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-faint font-mono text-[10.5px]">#{step.index}</span>
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-[12.5px] font-medium',
                  step.status === 'thinking' && 'text-muted animate-pulse',
                )}
              >
                {step.label}
              </span>
              <Badge tone={STEP_TONE[step.status]} className="shrink-0">
                {STEP_LABEL[step.status]}
              </Badge>
            </div>
            {step.thought && (
              <p className="text-muted mt-1 line-clamp-2 text-[11.5px] leading-snug">
                {step.thought}
              </p>
            )}
            {step.message && step.status !== 'thinking' && (
              <p
                className={cn(
                  'mt-1 text-[11.5px] leading-snug',
                  bad ? 'text-fail' : step.status === 'blocked' ? 'text-warn' : 'text-faint',
                )}
              >
                {step.message}
              </p>
            )}
            {step.healed && (
              <div className="bg-warn/10 text-warn ring-warn/25 mt-1.5 flex gap-1.5 rounded-md px-1.5 py-1 text-[11px] ring-1">
                <Wand2 className="mt-px size-3 shrink-0" />
                <span>{step.healed}</span>
              </div>
            )}
            <div className="text-faint mt-1.5 flex items-center gap-1.5 text-[10.5px]">
              {step.source === 'replay' ? (
                <span className="text-accent inline-flex items-center gap-1">
                  <Repeat className="size-3" /> Replayed from cache
                </span>
              ) : (
                <>
                  <Bot className="size-3" /> AI decided{step.retried && ' · retried invalid reply'}
                </>
              )}
              {step.endedAt && (
                <span>· {((step.endedAt - step.startedAt) / 1000).toFixed(1)}s</span>
              )}
            </div>
          </div>
        </div>
        {canExplain && (
          <div className="border-line/60 mt-2.5 border-t pt-2.5">
            {run.explanation ? (
              <div className="flex gap-2 text-[12px] leading-relaxed">
                <Lightbulb className="text-warn mt-0.5 size-3.5 shrink-0" />
                <p className="text-muted">{run.explanation}</p>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                loading={explaining}
                icon={<Lightbulb className="size-3.5" />}
                onClick={() => void explain()}
              >
                Explain failure
              </Button>
            )}
          </div>
        )}
      </Card>
    </motion.li>
  );
}

export function RunView({
  run,
  onRerun,
  onNew,
  inSuite,
}: {
  run: RunRecord;
  onRerun: () => void;
  onNew: () => void;
  /** Part of a running suite: the next test starts on its own. */
  inSuite?: boolean;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const running = run.status === 'running';
  const lastFailureIndex = [...run.steps]
    .reverse()
    .find((s) => s.status === 'failed' || s.status === 'fail')?.index;
  // If nothing failed but the run did (e.g. unchecked assertions), explain from the last step.
  const explainAt =
    lastFailureIndex ??
    (run.status === 'failed' || run.status === 'error' ? run.steps.at(-1)?.index : undefined);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [run.steps.length, run.status]);

  // Esc in the panel stops the run, like Esc in the page.
  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void send('control:set', { status: 'stopping' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running]);

  return (
    <div className="space-y-3">
      <Header run={run} />
      <AnimatePresence>
        <ConfirmBanner run={run} />
      </AnimatePresence>

      {run.error &&
        run.status !== 'running' &&
        !/^\d+ assertion\(s\) failed\.$/.test(run.error) && (
          <div className="bg-fail/10 ring-fail/30 flex gap-2 rounded-xl px-3 py-2.5 text-[12px] ring-1">
            <AlertOctagon className="text-fail mt-0.5 size-4 shrink-0" />
            <span>{run.error}</span>
          </div>
        )}
      {run.summary && run.status === 'passed' && (
        <div className="bg-pass/10 ring-pass/30 flex gap-2 rounded-xl px-3 py-2.5 text-[12px] ring-1">
          <CheckCircle2 className="text-pass mt-0.5 size-4 shrink-0" />
          <span>{run.summary}</span>
        </div>
      )}
      {run.injectionFlags.length > 0 && (
        <div className="bg-warn/10 ring-warn/30 rounded-xl px-3 py-2.5 text-[12px] ring-1">
          <div className="text-warn flex items-center gap-2 font-medium">
            <ShieldAlert className="size-4" /> Page text tried to instruct the agent (ignored)
          </div>
          {run.injectionFlags.map((f, i) => (
            <div key={i} className="text-muted mt-1 line-clamp-2 pl-6">
              “{f}”
            </div>
          ))}
        </div>
      )}

      {run.replay && <ReplaySummary run={run} />}
      <Assertions run={run} />
      <VideoPanel run={run} />
      <ConsolePanel run={run} />
      <NetworkPanel run={run} />

      <div>
        <div className="text-faint mb-2 px-1 text-[11px] font-medium tracking-wide uppercase">
          Timeline
        </div>
        <ol className="before:bg-line relative space-y-2 before:absolute before:top-3 before:bottom-3 before:left-[10px] before:w-px">
          {run.steps.map((s) => (
            <StepCard key={s.index} step={s} run={run} isLastFailure={s.index === explainAt} />
          ))}
        </ol>
        {running && run.steps.length === 0 && (
          <div className="text-muted px-1 text-[12px]">Observing the page…</div>
        )}
        <div ref={endRef} />
      </div>

      {!running && inSuite && (
        <div className="text-muted pb-2 text-center text-[12px]">Next test starts in a moment…</div>
      )}
      {!running && !inSuite && (
        <div className="flex gap-2">
          <ExportMenu run={run} className="flex-1" />
          {!run.testId && (
            <SaveTestButton
              className="flex-1"
              test={run.test}
              plan={run.plan}
              startUrl={run.startUrl}
            />
          )}
        </div>
      )}
      {!running && !inSuite && (
        <div className="flex gap-2 pb-2">
          <Button
            className="flex-1"
            variant="secondary"
            icon={<Plus className="size-4" />}
            onClick={onNew}
          >
            New test
          </Button>
          <Button
            className="flex-1"
            variant="primary"
            icon={<RotateCcw className="size-4" />}
            onClick={onRerun}
          >
            Run again
          </Button>
        </div>
      )}
    </div>
  );
}
