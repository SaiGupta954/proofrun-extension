import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Braces,
  Bug,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  FileText,
  Film,
  Layers,
  Search,
  Settings2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { deleteRun, getRun, getVideo, listRuns } from '@/shared/db';
import { getTest, listSuiteRuns, type SavedTest, type SuiteRun } from '@/shared/library';
import { fmtDuration, summaryParts, verdictOf } from '@/shared/report';
import { getActiveRun, type RunRecord } from '@/shared/run';
import { Badge, Button, Card, Input, Logo, type Tone } from '@/ui/components';
import { toast } from '@/ui/hooks/useToast';
import { buildHtml, copyIssue, downloadVideo, exportRun } from '@/ui/lib/exports';
import { Hero } from '@/ui/three/Hero';

type Route = { kind: 'list' } | { kind: 'run'; id: string } | { kind: 'test'; id: string };

function useRoute(): Route {
  const parse = (): Route => {
    const m = /^#\/(run|test)\/(.+)$/.exec(location.hash);
    return m ? { kind: m[1] as 'run' | 'test', id: decodeURIComponent(m[2]!) } : { kind: 'list' };
  };
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

const TONE: Record<string, Tone> = {
  PASS: 'pass',
  FAIL: 'fail',
  ERROR: 'fail',
  STOPPED: 'neutral',
  RUNNING: 'accent',
  passed: 'pass',
  failed: 'fail',
  stopped: 'neutral',
  running: 'accent',
};
const when = (ts: number) =>
  new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export function App() {
  const route = useRoute();
  useEffect(() => {
    document.title = route.kind === 'list' ? 'Proofrun reports' : 'Proofrun report';
  }, [route]);
  return (
    <div className="ambient min-h-full">
      <header className="glass border-line/60 sticky top-0 z-20 border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-6">
          <a href="#" className="flex items-center">
            <Logo />
          </a>
          <span className="text-faint text-[13px]">Reports</span>
          <div className="flex-1" />
          <Button
            variant="ghost"
            icon={<Settings2 className="size-4" />}
            onClick={() => void chrome.runtime.openOptionsPage()}
          >
            Settings
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        {route.kind === 'run' ? (
          <RunReport key={route.id} id={route.id} />
        ) : (
          <RunList
            testId={route.kind === 'test' ? route.id : undefined}
            key={route.kind === 'test' ? route.id : 'all'}
          />
        )}
      </main>
    </div>
  );
}

function RunList({ testId }: { testId?: string }) {
  const [runs, setRuns] = useState<RunRecord[] | null>(null);
  const [suites, setSuites] = useState<SuiteRun[]>([]);
  const [test, setTest] = useState<SavedTest | undefined>();
  const [q, setQ] = useState('');
  const load = () => {
    void listRuns(500, testId).then(setRuns);
    if (!testId) void listSuiteRuns(10).then(setSuites);
    else void getTest(testId).then(setTest);
  };
  useEffect(load, [testId]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (runs ?? []).filter(
      (r) => !needle || `${r.plan.title} ${r.test} ${r.startUrl}`.toLowerCase().includes(needle),
    );
  }, [runs, q]);
  if (!runs) return null;

  const total = runs.length;
  const passed = runs.filter((r) => r.status === 'passed').length;

  if (!total && !testId)
    return (
      <div className="mx-auto max-w-md pt-6 text-center">
        <Hero className="mx-auto h-64 w-full" />
        <h1 className="text-xl font-semibold tracking-[-0.02em]">No reports yet</h1>
        <p className="text-muted mt-2">
          Every test run saves a report here: pass/fail per assertion, a step timeline with
          screenshots, console and network issues, and exports to HTML, Markdown, JSON and GitHub
          issues.
        </p>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1">
          {testId && (
            <a
              href="#"
              className="text-muted hover:text-fg mb-2 inline-flex items-center gap-1 text-[12.5px]"
            >
              <ArrowLeft className="size-3.5" /> All reports
            </a>
          )}
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">
            {testId ? (test?.name ?? 'Deleted test') : 'Reports'}
          </h1>
          <p className="text-muted mt-1 text-[13px]">
            {total} run{total === 1 ? '' : 's'} · {total ? Math.round((passed / total) * 100) : 0}%
            passed
            {test && <span className="text-faint"> · {test.test}</span>}
          </p>
        </div>
        <div className="relative w-72">
          <Search className="text-faint pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search reports"
            className="pl-9"
          />
        </div>
      </div>

      {suites.length > 0 && (
        <div>
          <h2 className="text-faint mb-2 text-[11px] font-medium tracking-wide uppercase">
            Recent suites
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {suites.map((s) => {
              const ok = s.items.filter((i) => i.status === 'passed').length;
              return (
                <Card key={s.id} className="p-3">
                  <div className="flex items-center gap-2">
                    <Layers className="text-accent size-4" />
                    <div className="min-w-0 flex-1 truncate font-medium">{s.name}</div>
                    <Badge tone={TONE[s.status]}>{s.status}</Badge>
                  </div>
                  <div className="text-faint mt-1 text-[12px]">
                    {ok}/{s.items.length} passed · {when(s.startedAt)}
                  </div>
                  <div className="mt-2 flex gap-1">
                    {s.items.map((i, k) => (
                      <a
                        key={k}
                        href={i.runId ? `#/run/${i.runId}` : undefined}
                        title={`${i.name}: ${i.status}`}
                        className={`h-1.5 flex-1 rounded-full ${i.status === 'passed' ? 'bg-pass' : i.status === 'failed' || i.status === 'error' ? 'bg-fail' : 'bg-line'}`}
                      />
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        <table className="w-full text-[13px]">
          <thead className="text-faint text-left text-[11px] tracking-wide uppercase">
            <tr className="border-line/60 border-b">
              <th className="px-4 py-2.5 font-medium">Result</th>
              <th className="px-2 py-2.5 font-medium">Test</th>
              <th className="px-2 py-2.5 font-medium">Summary</th>
              <th className="px-2 py-2.5 font-medium">When</th>
              <th className="px-2 py-2.5 font-medium">Duration</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const v = verdictOf(r);
              return (
                <tr
                  key={r.id}
                  className="border-line/50 hover:bg-surface-2/60 group cursor-pointer border-t"
                  onClick={() => (location.hash = `#/run/${r.id}`)}
                >
                  <td className="px-4 py-2.5">
                    <Badge tone={TONE[v]} dot>
                      {v}
                    </Badge>
                  </td>
                  <td className="max-w-[260px] px-2 py-2.5">
                    <div className="truncate font-medium">{r.plan.title}</div>
                    <div className="text-faint truncate font-mono text-[11px]">{r.startUrl}</div>
                  </td>
                  <td className="text-muted px-2 py-2.5 text-[12px]">
                    {summaryParts(r).join(' · ')}
                  </td>
                  <td className="text-muted px-2 py-2.5 whitespace-nowrap">{when(r.startedAt)}</td>
                  <td className="text-muted px-2 py-2.5">
                    {fmtDuration((r.endedAt ?? r.startedAt) - r.startedAt)}
                  </td>
                  <td className="pr-3">
                    <button
                      type="button"
                      aria-label="Delete report"
                      className="text-faint hover:text-fail cursor-pointer rounded-md p-1 opacity-0 group-hover:opacity-100 focus:opacity-100"
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (
                          !confirm(
                            `Delete this report, its screenshots and video? This cannot be undone.`,
                          )
                        )
                          return;
                        await deleteRun(r.id);
                        load();
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!filtered.length && (
              <tr>
                <td colSpan={6} className="text-faint px-4 py-6 text-center">
                  {q ? 'No reports match.' : 'No runs yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function RunReport({ id }: { id: string }) {
  const [run, setRun] = useState<RunRecord | null | undefined>(undefined);
  const [html, setHtml] = useState<string>('');
  const [video, setVideo] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const active = await getActiveRun();
      const r = (active?.id === id ? active : null) ?? (await getRun(id)) ?? null;
      setRun(r);
      if (r) setHtml(await buildHtml(r));
    })();
  }, [id]);

  useEffect(() => {
    if (!run?.video) return;
    let url: string | null = null;
    void getVideo(run.video.id).then((v) => {
      if (v) setVideo((url = URL.createObjectURL(v.blob)));
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [run?.video]);

  if (run === undefined) return null;
  if (!run)
    return (
      <div className="mx-auto max-w-md pt-6 text-center">
        <Hero className="mx-auto h-56 w-full" />
        <h1 className="text-xl font-semibold">Report not found</h1>
        <p className="text-muted mt-2">It may have been deleted.</p>
        <a href="#" className="text-accent mt-4 inline-block">
          All reports
        </a>
      </div>
    );

  const v = verdictOf(run);
  const act = (fn: () => Promise<unknown>, ok?: string) => () =>
    void fn().then(
      () => ok && toast({ tone: 'pass', title: ok }),
      (e: Error) => toast({ tone: 'fail', title: 'Export failed', body: e.message }),
    );
  const Icon = v === 'PASS' ? CheckCircle2 : XCircle;

  return (
    <div className="space-y-4">
      <a
        href={run.testId ? `#/test/${run.testId}` : '#'}
        className="text-muted hover:text-fg inline-flex items-center gap-1 text-[12.5px]"
      >
        <ArrowLeft className="size-3.5" /> {run.testId ? 'Test history' : 'All reports'}
      </a>
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <Card className="flex flex-wrap items-center gap-4 p-4">
          <Icon
            className={`size-9 ${v === 'PASS' ? 'text-pass' : v === 'STOPPED' ? 'text-muted' : 'text-fail'}`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Badge tone={TONE[v]}>{v}</Badge>
              <span className="text-faint inline-flex items-center gap-1 text-[12px]">
                <Clock className="size-3" /> {when(run.startedAt)} ·{' '}
                {fmtDuration((run.endedAt ?? run.startedAt) - run.startedAt)}
              </span>
            </div>
            <h1 className="mt-1 truncate text-lg font-semibold tracking-[-0.01em]">
              {run.plan.title}
            </h1>
            <div className="text-muted text-[12.5px]">{summaryParts(run).join(' · ')}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Bug className="size-4" />}
              onClick={act(() => copyIssue(run), 'GitHub issue copied to the clipboard')}
            >
              Copy as GitHub issue
            </Button>
            <Button
              variant="secondary"
              icon={<FileCode2 className="size-4" />}
              onClick={act(() => exportRun(run, 'html'))}
            >
              HTML
            </Button>
            <Button
              variant="secondary"
              icon={<FileText className="size-4" />}
              onClick={act(() => exportRun(run, 'md'))}
            >
              Markdown
            </Button>
            <Button
              variant="secondary"
              icon={<Braces className="size-4" />}
              onClick={act(() => exportRun(run, 'json'))}
            >
              JSON
            </Button>
            {run.video && (
              <Button
                variant="secondary"
                icon={<Film className="size-4" />}
                onClick={act(() => downloadVideo(run))}
              >
                <Download className="size-3.5" /> Video
              </Button>
            )}
          </div>
        </Card>
      </motion.div>
      {video && (
        <video
          src={video}
          controls
          muted
          className="ring-line w-full rounded-2xl bg-black ring-1"
        />
      )}
      {/* The same self-contained HTML that "Download HTML" saves, shown in a sandbox. */}
      <iframe
        title="Report"
        sandbox="allow-popups"
        srcDoc={html}
        className="ring-line h-[calc(100vh-15rem)] min-h-[600px] w-full rounded-2xl bg-transparent ring-1"
      />
    </div>
  );
}
