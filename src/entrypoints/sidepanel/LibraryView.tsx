import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bot,
  Check,
  Eraser,
  FolderPlus,
  History,
  Layers,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Save,
  Store,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  clearReplayCache,
  deleteProject,
  deleteSuite,
  deleteTest,
  saveProject,
  saveSuite,
  type Project,
  type SavedTest,
  type Suite,
  validCache,
} from '@/shared/library';
import { DEMO_PROJECT_ID, installDemo } from '@/shared/demo';
import { send } from '@/shared/messages';
import type { RunStatus } from '@/shared/run';
import { Badge, Button, Card, Field, Input, Menu, Modal, Select, type Tone } from '@/ui/components';
import type { ActiveTab } from '@/ui/hooks/useActiveTab';
import { useComposer } from '@/ui/hooks/useComposer';
import { libraryChanged, useLibrary } from '@/ui/hooks/useLibrary';
import { useActiveRun, useActiveSuite } from '@/ui/hooks/useRun';
import { toast } from '@/ui/hooks/useToast';
import { cn } from '@/ui/lib/cn';
import { Hero } from '@/ui/three/Hero';
import { errMsg, usePreflight, useRunStarter } from './useRunStarter';

const STATUS_TONE: Record<RunStatus, Tone> = {
  passed: 'pass',
  failed: 'fail',
  error: 'fail',
  stopped: 'neutral',
  running: 'accent',
};
const ago = (ts: number) => {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/** "" = all, "none" = tests without a project, otherwise a project id. */
type Scope = string;

export function LibraryView({
  tab,
  allowed,
  onOpenTest,
}: {
  tab: ActiveTab | null;
  allowed: boolean;
  onOpenTest: () => void;
}) {
  const lib = useLibrary();
  const composer = useComposer();
  const { run } = useActiveRun();
  const suite = useActiveSuite();
  const busy = run?.status === 'running' || suite?.status === 'running';
  const [scope, setScope] = useState<Scope>(composer.projectId ?? '');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [projectModal, setProjectModal] = useState<Partial<Project> | null>(null);
  const [suiteModal, setSuiteModal] = useState<Partial<Suite> | null>(null);
  const { start } = useRunStarter(tab, allowed);
  const preflight = usePreflight(tab, allowed);

  const projectOf = (id?: string) => lib.projects.find((p) => p.id === id);
  const inScope = <T extends { projectId?: string }>(x: T) =>
    scope === '' ? true : scope === 'none' ? !x.projectId : x.projectId === scope;
  const tests = useMemo(() => lib.tests.filter(inScope), [lib.tests, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const suites = useMemo(() => lib.suites.filter(inScope), [lib.suites, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const project = scope && scope !== 'none' ? projectOf(scope) : undefined;

  const changeScope = (v: Scope) => {
    setScope(v);
    setSelected(new Set());
    composer.setProject(v && v !== 'none' ? v : undefined);
  };

  const runTest = async (t: SavedTest, replay = true) => {
    if (busy) return toast({ tone: 'warn', title: 'A test is already running' });
    composer.setProject(t.projectId);
    const opts = { testId: t.id, projectId: t.projectId, startUrl: t.startUrl, replay };
    if (await start(t.test, t.plan, opts)) onOpenTest();
  };

  const runSuite = async (
    name: string,
    testIds: string[],
    suiteId?: string,
    projectId?: string,
  ) => {
    if (busy) return toast({ tone: 'warn', title: 'A test is already running' });
    const first = lib.tests.find((t) => t.id === testIds[0]);
    if (!preflight({ navigatingTo: first?.startUrl })) return;
    try {
      await send('suite:start', { tabId: tab!.id!, testIds, name, suiteId, projectId });
      onOpenTest();
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not start the suite', body: errMsg(e) });
    }
  };

  const addDemo = async () => {
    try {
      const { tests } = await installDemo();
      libraryChanged();
      changeScope(DEMO_PROJECT_ID);
      toast({
        tone: 'pass',
        title: `Added ${tests} demo tests`,
        body: 'Start the shop with pnpm demo, then run a test or the Demo smoke suite.',
      });
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not add the demo tests', body: errMsg(e) });
    }
  };

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const orderedSelection = tests.filter((t) => selected.has(t.id)).map((t) => t.id);

  if (!lib.loaded) return null;

  return (
    <div className="space-y-3">
      {/* Project picker */}
      <div className="flex items-center gap-2">
        <Select
          className="min-w-0 flex-1"
          value={scope}
          onChange={(e) => changeScope(e.target.value)}
          aria-label="Project"
        >
          <option value="">All tests</option>
          <option value="none">No project</option>
          {lib.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {project ? (
          <ProjectMenu
            onEdit={() => setProjectModal(project)}
            onDelete={async () => {
              if (
                !confirm(
                  `Delete the project "${project.name}"? Its tests and suites move to "No project".`,
                )
              )
                return;
              await deleteProject(project.id);
              libraryChanged();
              changeScope('');
            }}
          />
        ) : null}
        <Button
          size="icon"
          variant="secondary"
          aria-label="New project"
          title="New project"
          onClick={() => setProjectModal({})}
        >
          <FolderPlus className="size-4" />
        </Button>
      </div>
      {project?.baseUrl && (
        <div className="text-faint truncate px-1 font-mono text-[11px]">{project.baseUrl}</div>
      )}

      {/* Tests */}
      {tests.length === 0 ? (
        <Card className="p-4 text-center">
          <Hero className="mx-auto h-28 w-full" />
          <div className="font-medium">No saved tests{project ? ` in ${project.name}` : ''}</div>
          <p className="text-muted mx-auto mt-1 max-w-[260px] text-[12px]">
            Plan a test in the Test tab, then press <span className="text-fg">Save test</span> to
            keep it here with its reviewed plan.
          </p>
          <Button
            className="mt-3"
            size="sm"
            variant="secondary"
            icon={<Plus className="size-3.5" />}
            onClick={() => {
              composer.reset();
              onOpenTest();
            }}
          >
            Write a test
          </Button>
          {!scope && (
            <div className="border-line/60 mt-4 border-t pt-3">
              <p className="text-muted mx-auto max-w-[260px] text-[12px]">
                Or try the demo shop: run <code className="text-fg font-mono">pnpm demo</code>, then
                add its five tests with their plans and demo login.
              </p>
              <Button
                className="mt-2"
                size="sm"
                variant="ghost"
                icon={<Store className="size-3.5" />}
                onClick={() => void addDemo()}
              >
                Add demo tests
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <Card className="divide-line/60 divide-y overflow-visible">
          <div className="text-faint flex items-center px-3 py-2 text-[11px] font-medium tracking-wide uppercase">
            <span className="flex-1">Tests · {tests.length}</span>
            <button
              type="button"
              className="hover:text-fg cursor-pointer normal-case"
              onClick={() =>
                setSelected(
                  selected.size === tests.length ? new Set() : new Set(tests.map((t) => t.id)),
                )
              }
            >
              {selected.size === tests.length ? 'Clear' : 'Select all'}
            </button>
          </div>
          {tests.map((t) => (
            <TestRow
              key={t.id}
              test={t}
              project={scope === '' ? projectOf(t.projectId) : undefined}
              selected={selected.has(t.id)}
              onToggle={() => toggle(t.id)}
              onRun={() => void runTest(t)}
              onRunAI={() => void runTest(t, false)}
              onClearCache={async () => {
                await clearReplayCache(t.id);
                libraryChanged();
                toast({
                  tone: 'info',
                  title: 'Replay cache cleared',
                  body: 'The next run asks the AI for every step.',
                });
              }}
              onEdit={() => {
                composer.load(t);
                onOpenTest();
              }}
              onHistory={() => void send('ui:openReport', { testId: t.id })}
              onDelete={async () => {
                if (!confirm(`Delete "${t.name}"? Its past reports are kept.`)) return;
                await deleteTest(t.id);
                libraryChanged();
              }}
              disabled={busy}
            />
          ))}
        </Card>
      )}

      {/* Selection actions */}
      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="glass ring-line sticky bottom-2 z-10 flex items-center gap-2 rounded-xl p-2 ring-1"
          >
            <span className="text-muted flex-1 pl-1 text-[12px]">{selected.size} selected</span>
            <Button
              size="sm"
              variant="ghost"
              icon={<Save className="size-3.5" />}
              onClick={() => setSuiteModal({ testIds: orderedSelection, projectId: project?.id })}
            >
              Save as suite
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy}
              icon={<Play className="size-3 fill-current" />}
              onClick={() =>
                void runSuite(
                  `${selected.size} selected tests`,
                  orderedSelection,
                  undefined,
                  project?.id,
                )
              }
            >
              Run {selected.size}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Suites */}
      {suites.length > 0 && (
        <Card className="divide-line/60 divide-y">
          <div className="text-faint px-3 py-2 text-[11px] font-medium tracking-wide uppercase">
            Suites · {suites.length}
          </div>
          {suites.map((s) => {
            const n = s.testIds.filter((id) => lib.tests.some((t) => t.id === id)).length;
            return (
              <div key={s.id} className="group flex items-center gap-2.5 px-3 py-2.5">
                <Layers className="text-accent size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="text-faint text-[11.5px]">
                    {n} test{n === 1 ? '' : 's'}
                    {scope === '' && projectOf(s.projectId)
                      ? ` · ${projectOf(s.projectId)!.name}`
                      : ''}
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Edit suite ${s.name}`}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                  onClick={() => setSuiteModal(s)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Delete suite ${s.name}`}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                  onClick={async () => {
                    if (!confirm(`Delete the suite "${s.name}"? Its tests are kept.`)) return;
                    await deleteSuite(s.id);
                    libraryChanged();
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !n}
                  icon={<Play className="size-3 fill-current" />}
                  onClick={() => void runSuite(s.name, s.testIds, s.id, s.projectId)}
                >
                  Run
                </Button>
              </div>
            );
          })}
        </Card>
      )}

      <button
        type="button"
        onClick={() => void send('ui:openReport', {})}
        className="text-muted hover:text-fg mx-auto flex cursor-pointer items-center gap-1.5 py-1 text-[12px]"
      >
        <History className="size-3.5" /> All reports
      </button>

      <ProjectModal
        value={projectModal}
        onClose={() => setProjectModal(null)}
        onSaved={(p) => changeScope(p.id)}
      />
      <SuiteModal
        value={suiteModal}
        tests={lib.tests}
        projects={lib.projects}
        onClose={() => setSuiteModal(null)}
        onSaved={() => setSelected(new Set())}
      />
    </div>
  );
}

function TestRow({
  test,
  project,
  selected,
  onToggle,
  onRun,
  onRunAI,
  onClearCache,
  onEdit,
  onHistory,
  onDelete,
  disabled,
}: {
  test: SavedTest;
  project?: Project;
  selected: boolean;
  onToggle: () => void;
  onRun: () => void;
  onRunAI: () => void;
  onClearCache: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onDelete: () => void;
  disabled: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const cached = !!validCache(test);
  return (
    <div className={cn('group flex items-center gap-2.5 px-3 py-2.5', selected && 'bg-accent/5')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={`Select ${test.name}`}
        onClick={onToggle}
        className={cn(
          'grid size-4 shrink-0 cursor-pointer place-items-center rounded-[5px] ring-1 transition-colors',
          selected ? 'bg-accent ring-accent text-white' : 'ring-line-strong hover:ring-accent',
        )}
      >
        {selected && <Check className="size-3" strokeWidth={3} />}
      </button>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 cursor-pointer text-left">
        <div className="truncate font-medium">{test.name}</div>
        <div className="text-faint flex items-center gap-1.5 truncate text-[11.5px]">
          {test.lastRun ? (
            <>
              <Badge tone={STATUS_TONE[test.lastRun.status]} className="h-4 px-1.5 text-[10px]">
                {test.lastRun.status}
              </Badge>
              {ago(test.lastRun.at)}
            </>
          ) : (
            'Never run'
          )}
          {cached && (
            <span
              className="text-accent inline-flex items-center gap-0.5"
              title="Replays its last passing run without the model"
            >
              · <Zap className="size-3" /> cached
            </span>
          )}
          {project && <span className="truncate">· {project.name}</span>}
          <span>
            · {test.plan.steps.length} step{test.plan.steps.length === 1 ? '' : 's'}
          </span>
        </div>
      </button>
      <div className="relative">
        <Button
          size="icon"
          variant="ghost"
          aria-label={`More for ${test.name}`}
          className="opacity-60 group-hover:opacity-100"
          onClick={() => setMenu(!menu)}
        >
          <MoreHorizontal className="size-4" />
        </Button>
        <Menu
          open={menu}
          onClose={() => setMenu(false)}
          items={[
            { label: 'Edit plan', icon: <Pencil className="size-3.5" />, onSelect: onEdit },
            ...(cached
              ? [
                  {
                    label: 'Run with AI (skip cache)',
                    icon: <Bot className="size-3.5" />,
                    onSelect: onRunAI,
                  },
                  {
                    label: 'Clear replay cache',
                    icon: <Eraser className="size-3.5" />,
                    onSelect: onClearCache,
                  },
                ]
              : []),
            { label: 'Run history', icon: <History className="size-3.5" />, onSelect: onHistory },
            {
              label: 'Delete',
              icon: <Trash2 className="size-3.5" />,
              onSelect: onDelete,
              danger: true,
            },
          ]}
        />
      </div>
      <Button
        size="icon"
        variant="secondary"
        aria-label={`Run ${test.name}`}
        title="Run"
        disabled={disabled}
        onClick={onRun}
      >
        <Play className="size-3.5 fill-current" />
      </Button>
    </div>
  );
}

function ProjectMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button
        size="icon"
        variant="secondary"
        aria-label="Project options"
        onClick={() => setOpen(!open)}
      >
        <MoreHorizontal className="size-4" />
      </Button>
      <Menu
        open={open}
        onClose={() => setOpen(false)}
        items={[
          { label: 'Edit project', icon: <Pencil className="size-3.5" />, onSelect: onEdit },
          {
            label: 'Delete project',
            icon: <Trash2 className="size-3.5" />,
            onSelect: onDelete,
            danger: true,
          },
        ]}
      />
    </div>
  );
}

function ProjectModal({
  value,
  onClose,
  onSaved,
}: {
  value: Partial<Project> | null;
  onClose: () => void;
  onSaved: (p: Project) => void;
}) {
  return (
    <Modal open={!!value} onClose={onClose} title={value?.id ? 'Edit project' : 'New project'}>
      {value && (
        <ProjectForm key={value.id ?? 'new'} value={value} onClose={onClose} onSaved={onSaved} />
      )}
    </Modal>
  );
}

function ProjectForm({
  value,
  onClose,
  onSaved,
}: {
  value: Partial<Project>;
  onClose: () => void;
  onSaved: (p: Project) => void;
}) {
  const [name, setName] = useState(value.name ?? '');
  const [baseUrl, setBaseUrl] = useState(value.baseUrl ?? '');
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const p = await saveProject({ ...value, name, baseUrl });
        libraryChanged();
        onSaved(p);
        onClose();
      }}
    >
      <Field label="Name">
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Demo shop"
        />
      </Field>
      <Field
        label="Base URL"
        hint="Optional. For your reference; each test keeps its own start page."
      >
        <Input
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="http://localhost:3000"
          className="font-mono text-[12px]"
        />
      </Field>
      <p className="text-faint text-[11.5px]">
        Project secrets are set in Settings → Test secrets.
      </p>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          {value.id ? 'Save' : 'Create project'}
        </Button>
      </div>
    </form>
  );
}

function SuiteModal({
  value,
  tests,
  projects,
  onClose,
  onSaved,
}: {
  value: Partial<Suite> | null;
  tests: SavedTest[];
  projects: Project[];
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Modal open={!!value} onClose={onClose} title={value?.id ? 'Edit suite' : 'Save as suite'}>
      {value && (
        <SuiteForm
          key={value.id ?? 'new'}
          value={value}
          tests={tests}
          projects={projects}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

function SuiteForm({
  value,
  tests,
  projects,
  onClose,
  onSaved,
}: {
  value: Partial<Suite>;
  tests: SavedTest[];
  projects: Project[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(value.name ?? '');
  const [projectId, setProjectId] = useState(value.projectId ?? '');
  const [ids, setIds] = useState<string[]>(value.testIds ?? []);
  const move = (i: number, d: -1 | 1) =>
    setIds((xs) => {
      const n = [...xs];
      const j = i + d;
      if (j < 0 || j >= n.length) return xs;
      [n[i], n[j]] = [n[j]!, n[i]!];
      return n;
    });
  const byId = (id: string) => tests.find((t) => t.id === id);
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await saveSuite({
            ...value,
            name,
            projectId: projectId || undefined,
            testIds: ids.filter(byId),
          });
          libraryChanged();
          onSaved();
          onClose();
          toast({ tone: 'pass', title: 'Suite saved' });
        } catch (err) {
          toast({ tone: 'fail', title: 'Could not save', body: errMsg(err) });
        }
      }}
    >
      <Field label="Name">
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Smoke tests"
        />
      </Field>
      <Field label="Project">
        <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">No project</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <div>
        <div className="text-muted mb-1.5 text-[12px] font-medium">Run order</div>
        <ol className="ring-line divide-line/60 max-h-56 divide-y overflow-y-auto rounded-xl ring-1">
          {ids.map((id, i) => (
            <li key={id} className="flex items-center gap-2 px-2.5 py-1.5 text-[12.5px]">
              <span className="text-faint w-4 font-mono text-[11px]">{i + 1}</span>
              <span
                className={cn('min-w-0 flex-1 truncate', !byId(id) && 'text-faint line-through')}
              >
                {byId(id)?.name ?? 'Deleted test'}
              </span>
              <button
                type="button"
                aria-label="Move up"
                className="text-faint hover:text-fg cursor-pointer px-1 disabled:opacity-30"
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label="Move down"
                className="text-faint hover:text-fg cursor-pointer px-1 disabled:opacity-30"
                disabled={i === ids.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                aria-label="Remove"
                className="text-faint hover:text-fail cursor-pointer px-1"
                onClick={() => setIds(ids.filter((x) => x !== id))}
              >
                ×
              </button>
            </li>
          ))}
          {!ids.length && <li className="text-faint px-2.5 py-2 text-[12px]">No tests.</li>}
        </ol>
        {tests.some((t) => !ids.includes(t.id)) && (
          <Select
            className="mt-2"
            value=""
            onChange={(e) => e.target.value && setIds([...ids, e.target.value])}
            aria-label="Add a test"
          >
            <option value="">+ Add a test…</option>
            {tests
              .filter((t) => !ids.includes(t.id))
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </Select>
        )}
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={!name.trim() || !ids.length}>
          Save suite
        </Button>
      </div>
    </form>
  );
}
