import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ChevronDown, Film, Globe, TerminalSquare } from 'lucide-react';
import { getVideo } from '@/shared/db';
import type { RunRecord } from '@/shared/run';
import { isSeriousNetwork } from '@/shared/telemetry';
import { Badge, Card } from '@/ui/components';
import { cn } from '@/ui/lib/cn';

const offset = (ts: number, start: number) => `+${((ts - start) / 1000).toFixed(1)}s`;

function Section({
  icon,
  title,
  count,
  tone,
  defaultOpen,
  children,
}: {
  icon: ReactNode;
  title: string;
  count?: number;
  tone?: 'fail' | 'warn' | 'neutral';
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="hover:bg-surface-2/60 flex w-full cursor-pointer items-center gap-2 px-3 py-2.5 text-left"
      >
        <span className="text-muted">{icon}</span>
        <span className="flex-1 font-medium">{title}</span>
        {count !== undefined && <Badge tone={count ? (tone ?? 'fail') : 'neutral'}>{count}</Badge>}
        <ChevronDown
          className={cn('text-faint size-4 transition-transform', open && 'rotate-180')}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden"
          >
            <div className="border-line/60 border-t">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <div className="text-faint px-3 py-3 text-[12px]">{children}</div>
);

function StepChip({ step }: { step: number }) {
  return (
    <span className="bg-surface-2 text-muted ring-line shrink-0 rounded px-1 font-mono text-[10px] ring-1">
      #{step || '–'}
    </span>
  );
}

export function ConsolePanel({ run }: { run: RunRecord }) {
  const errors = run.console.filter((c) => c.level === 'error').length;
  return (
    <Section
      icon={<TerminalSquare className="size-4" />}
      title="Console"
      count={errors}
      tone="fail"
      defaultOpen={errors > 0 && run.status !== 'running'}
    >
      {run.telemetry === 'off' ? (
        <Empty>Console capture is off (Settings → Runs).</Empty>
      ) : run.telemetry === 'failed' ? (
        <Empty>{run.telemetryError ?? 'Could not attach to the tab.'}</Empty>
      ) : !run.console.length ? (
        <Empty>No console errors or warnings.</Empty>
      ) : (
        <ul className="divide-line/50 max-h-64 divide-y overflow-y-auto">
          {run.console.map((c, i) => (
            <li key={i} className="flex items-start gap-2 px-3 py-2 text-[11.5px]">
              <StepChip step={c.step} />
              <span
                className={cn(
                  'mt-[5px] size-1.5 shrink-0 rounded-full',
                  c.level === 'error' ? 'bg-fail' : 'bg-warn',
                )}
              />
              <div className="min-w-0 flex-1">
                <div
                  className={cn(
                    'font-mono break-words',
                    c.level === 'error' ? 'text-fail' : 'text-warn',
                  )}
                >
                  {c.text}
                </div>
                <div className="text-faint mt-0.5 truncate text-[10.5px]">
                  {offset(c.ts, run.startedAt)} · {c.source}
                  {c.url && ` · ${c.url.split('/').pop()}${c.line ? `:${c.line}` : ''}`}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {run.telemetry === 'lost' && (
        <Empty>Capture stopped mid-run (the debugger was detached).</Empty>
      )}
    </Section>
  );
}

export function NetworkPanel({ run }: { run: RunRecord }) {
  const serious = run.network.filter(isSeriousNetwork).length;
  return (
    <Section
      icon={<Globe className="size-4" />}
      title="Failed requests"
      count={run.network.length}
      tone={serious ? 'fail' : 'warn'}
    >
      {run.telemetry === 'off' || run.telemetry === 'failed' ? (
        <Empty>Network capture unavailable.</Empty>
      ) : !run.network.length ? (
        <Empty>No failed requests (status ≥ 400 or network errors).</Empty>
      ) : (
        <ul className="divide-line/50 max-h-64 divide-y overflow-y-auto">
          {run.network.map((n, i) => {
            const path = n.url.replace(/^[a-z]+:\/\/[^/]+/i, '') || '/';
            return (
              <li key={i} className="flex items-start gap-2 px-3 py-2 text-[11.5px]">
                <StepChip step={n.step} />
                <Badge tone={isSeriousNetwork(n) ? 'fail' : 'warn'} className="shrink-0 font-mono">
                  {n.status ?? 'ERR'}
                </Badge>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono" title={n.url}>
                    <span className="text-muted">{n.method}</span> {path}
                  </div>
                  <div className="text-faint mt-0.5 truncate text-[10.5px]">
                    {offset(n.ts, run.startedAt)}
                    {n.resourceType && ` · ${n.resourceType}`}
                    {n.error ? ` · ${n.error}` : n.statusText ? ` · ${n.statusText}` : ''}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/** MediaRecorder WebM has no duration header; force the browser to compute it so seeking works. */
function fixDuration(v: HTMLVideoElement) {
  if (v.duration !== Infinity) return;
  const back = () => {
    v.removeEventListener('timeupdate', back);
    v.currentTime = 0;
  };
  v.addEventListener('timeupdate', back);
  v.currentTime = 1e101;
}

export function VideoPanel({ run }: { run: RunRecord }) {
  const [url, setUrl] = useState<string | null>(null);
  const ref = useRef<HTMLVideoElement>(null);
  const video = run.video;

  useEffect(() => {
    if (!video) return;
    let objectUrl: string | null = null;
    void getVideo(video.id).then((v) => {
      if (!v) return;
      objectUrl = URL.createObjectURL(v.blob);
      setUrl(objectUrl);
    });
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [video]);

  if (!video && !run.videoError && !run.recording) return null;
  const seek = (ts: number) => {
    if (!ref.current || !video) return;
    ref.current.currentTime = Math.max(0, (ts - video.startedAt) / 1000 - 0.3);
    void ref.current.play();
  };

  return (
    <Section icon={<Film className="size-4" />} title="Video" defaultOpen>
      {run.recording ? (
        <div className="text-muted flex items-center gap-2 px-3 py-3 text-[12px]">
          <span className="bg-fail size-2 animate-pulse rounded-full" /> Recording…
        </div>
      ) : run.videoError ? (
        <div className="text-warn flex gap-2 px-3 py-3 text-[12px]">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {run.videoError}
        </div>
      ) : url && video ? (
        <div className="p-2">
          <video
            ref={ref}
            src={url}
            controls
            muted
            onLoadedMetadata={(e) => fixDuration(e.currentTarget)}
            className="ring-line w-full rounded-lg bg-black ring-1"
          />
          <div className="mt-2 flex flex-wrap gap-1">
            {run.steps.map((s) => (
              <button
                key={s.index}
                type="button"
                title={s.label}
                onClick={() => seek(s.startedAt)}
                className={cn(
                  'hover:bg-surface-2 h-6 cursor-pointer rounded-md px-1.5 font-mono text-[10.5px] ring-1 transition-colors',
                  s.status === 'failed' || s.status === 'fail'
                    ? 'text-fail ring-fail/40'
                    : 'text-muted ring-line',
                )}
              >
                #{s.index}
              </button>
            ))}
          </div>
          <div className="text-faint mt-1.5 text-[10.5px]">
            {(video.durationMs / 1000).toFixed(0)}s · {(video.bytes / 1e6).toFixed(1)} MB · click a
            step to jump
          </div>
        </div>
      ) : (
        <Empty>Loading…</Empty>
      )}
    </Section>
  );
}
