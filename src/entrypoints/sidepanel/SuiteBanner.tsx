import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Circle,
  Layers,
  Loader2,
  MinusCircle,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import type { SuiteItemStatus, SuiteRun } from '@/shared/library';
import { send } from '@/shared/messages';
import { Badge, Button, Card } from '@/ui/components';
import { toast } from '@/ui/hooks/useToast';
import { cn } from '@/ui/lib/cn';

const ICON: Record<SuiteItemStatus, { el: typeof Circle; cls: string }> = {
  pending: { el: Circle, cls: 'text-faint' },
  running: { el: Loader2, cls: 'text-accent animate-spin' },
  passed: { el: CheckCircle2, cls: 'text-pass' },
  failed: { el: XCircle, cls: 'text-fail' },
  error: { el: XCircle, cls: 'text-fail' },
  stopped: { el: Square, cls: 'text-muted' },
  skipped: { el: MinusCircle, cls: 'text-faint' },
};

export function SuiteBanner({ suite }: { suite: SuiteRun }) {
  const running = suite.status === 'running';
  const done = suite.items.filter((i) => !['pending', 'running'].includes(i.status)).length;
  const passed = suite.items.filter((i) => i.status === 'passed').length;
  const act = (type: 'suite:stop' | 'suite:dismiss') => () =>
    void send(type, undefined).catch((e: Error) => toast({ tone: 'fail', title: e.message }));
  return (
    <Card
      className={cn(
        'overflow-hidden p-3',
        !running && (suite.status === 'passed' ? 'ring-pass/40 ring-1' : 'ring-fail/40 ring-1'),
      )}
    >
      <div className="flex items-center gap-2">
        <Layers className="text-accent size-4" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{suite.name}</div>
          <div className="text-faint text-[11.5px]">
            {running
              ? `Test ${Math.min(done + 1, suite.items.length)} of ${suite.items.length}`
              : `${passed}/${suite.items.length} passed`}
          </div>
        </div>
        {running ? (
          <Button
            size="sm"
            variant="danger"
            icon={<Square className="size-3 fill-current" />}
            onClick={act('suite:stop')}
          >
            Stop suite
          </Button>
        ) : (
          <>
            <Badge
              tone={
                suite.status === 'passed' ? 'pass' : suite.status === 'stopped' ? 'neutral' : 'fail'
              }
            >
              {suite.status}
            </Badge>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Close suite results"
              onClick={act('suite:dismiss')}
            >
              <X className="size-4" />
            </Button>
          </>
        )}
      </div>
      <div className="bg-surface-2 mt-2.5 h-1 overflow-hidden rounded-full">
        <motion.div
          className="h-full bg-[linear-gradient(90deg,var(--color-accent),var(--color-accent-2))]"
          animate={{ width: `${(done / suite.items.length) * 100}%` }}
        />
      </div>
      <ul className="mt-2 space-y-1">
        {suite.items.map((it, i) => {
          const I = ICON[it.status];
          return (
            <li key={i} className="flex items-center gap-2 text-[12px]">
              <I.el className={cn('size-3.5 shrink-0', I.cls)} />
              <span
                className={cn('min-w-0 flex-1 truncate', it.status === 'pending' && 'text-muted')}
              >
                {it.name}
              </span>
              {it.runId && !running && (
                <button
                  type="button"
                  className="text-faint hover:text-fg cursor-pointer text-[11px] underline-offset-2 hover:underline"
                  onClick={() => void send('ui:openReport', { runId: it.runId })}
                >
                  report
                </button>
              )}
              {it.error && it.status !== 'failed' && (
                <span className="text-faint max-w-[45%] truncate text-[11px]" title={it.error}>
                  {it.error}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
