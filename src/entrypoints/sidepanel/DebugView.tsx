import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, Copy, Crosshair, Play, ScanSearch, Search, ShieldAlert } from 'lucide-react';
import { actionSchema, type ActResult, type BrowserAction } from '@/shared/actions';
import { getControl, IDLE, watchControl, type ControlState } from '@/shared/control';
import { formatElement, formatObservation, type ElementInfo, type Observation } from '@/shared/dom';
import { send } from '@/shared/messages';
import { Badge, Button, Card, Field, Input, Select, Switch, type Tone } from '@/ui/components';
import type { ActiveTab } from '@/ui/hooks/useActiveTab';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { cn } from '@/ui/lib/cn';

type Kind = BrowserAction['type'];
const KINDS: Kind[] = ['click', 'type', 'select', 'press', 'scroll', 'navigate', 'wait'];
const NEEDS_REF: Kind[] = ['click', 'type', 'select'];

function useControl(): ControlState {
  const [state, setState] = useState<ControlState>(IDLE);
  useEffect(() => {
    void getControl().then(setState);
    return watchControl(setState);
  }, []);
  return state;
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function DebugView({ tab }: { tab: ActiveTab | null }) {
  const { settings, update } = useSettings();
  const control = useControl();
  const [obs, setObs] = useState<Observation | null>(null);
  const [shot, setShot] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ActResult | null>(null);
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState({
    type: 'click' as Kind,
    ref: '',
    text: '',
    value: '',
    key: 'Enter',
    direction: 'down',
    url: '',
    ms: '1000',
    waitText: '',
  });
  const tabId = tab?.id;
  const sessionOn =
    control.status !== 'idle' && control.source === 'debug' && control.tabId === tabId;

  async function guard<T>(
    label: string,
    fn: (tabId: number) => Promise<T>,
  ): Promise<T | undefined> {
    if (tabId === undefined) return;
    setBusy(label);
    try {
      return await fn(tabId);
    } catch (e) {
      toast({ tone: 'fail', title: `${label} failed`, body: errMsg(e) });
    } finally {
      setBusy(null);
    }
  }

  const observe = () =>
    guard('Observe', async (id) => setObs(await send('debug:observe', { tabId: id })));
  const screenshot = () =>
    guard('Screenshot', async (id) => setShot(await send('debug:screenshot', { tabId: id })));

  const execute = () =>
    guard('Action', async (id) => {
      const raw: Record<string, unknown> = { type: form.type };
      if (NEEDS_REF.includes(form.type)) raw.ref = form.ref.trim();
      if (form.type === 'type') raw.text = form.text;
      if (form.type === 'select') raw.value = form.value;
      if (form.type === 'press') raw.key = form.key;
      if (form.type === 'scroll') raw.direction = form.direction;
      if (form.type === 'navigate') raw.url = form.url;
      if (form.type === 'wait') {
        if (form.waitText.trim()) raw.text = form.waitText.trim();
        raw.ms = Number(form.ms) || (form.waitText ? 8000 : 1000);
      }
      const parsed = actionSchema.safeParse(raw);
      if (!parsed.success)
        throw new Error(
          parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        );
      const r = await send('debug:act', { tabId: id, action: parsed.data as BrowserAction });
      setResult(r);
      // Refs may have changed; refresh the element list.
      if (r.ok) setObs(await send('debug:observe', { tabId: id }));
    });

  const pick = (e: ElementInfo) => {
    setForm((f) => ({ ...f, ref: e.ref, type: NEEDS_REF.includes(f.type) ? f.type : 'click' }));
    if (tabId !== undefined) void send('debug:highlight', { tabId, ref: e.ref }).catch(() => {});
  };

  const visible = useMemo(() => {
    if (!obs) return [];
    const q = filter.trim().toLowerCase();
    return q
      ? obs.elements.filter((e) => formatElement(e).toLowerCase().includes(q))
      : obs.elements;
  }, [obs, filter]);

  const resultTone: Tone = !result
    ? 'neutral'
    : result.blocked
      ? 'warn'
      : result.ok
        ? 'pass'
        : 'fail';

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-3">
        <div className="flex gap-2">
          <Button
            className="flex-1"
            icon={<ScanSearch className="size-4" />}
            loading={busy === 'Observe'}
            onClick={() => void observe()}
          >
            Observe
          </Button>
          <Button
            className="flex-1"
            icon={<Camera className="size-4" />}
            loading={busy === 'Screenshot'}
            onClick={() => void screenshot()}
          >
            Screenshot
          </Button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-medium">
              Control bar
              {sessionOn && (
                <Badge
                  tone={control.status === 'paused' ? 'warn' : 'pass'}
                  dot
                  pulse={control.status === 'running'}
                >
                  {control.status}
                </Badge>
              )}
            </div>
            <div className="text-faint text-[11.5px]">
              Show Pause / Stop on the page. Esc stops.
            </div>
          </div>
          <Switch
            label="Control bar"
            checked={sessionOn}
            onChange={(on) =>
              tabId !== undefined &&
              void send('debug:session', { tabId, on }).catch((e) =>
                toast({ tone: 'fail', title: 'Could not start', body: errMsg(e) }),
              )
            }
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-medium">Trusted input</div>
            <div className="text-faint text-[11.5px]">
              Click and type through chrome.debugger. Chrome shows a debugging banner.
            </div>
          </div>
          <Switch
            label="Trusted input"
            checked={settings.inputMode === 'debugger'}
            onChange={(v) => void update({ inputMode: v ? 'debugger' : 'dom' })}
          />
        </div>
      </Card>

      <AnimatePresence>
        {shot && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoom((z) => !z)}
            className="card block w-full cursor-zoom-in overflow-hidden p-1"
          >
            <img
              src={shot}
              alt="Tab screenshot"
              className={cn(
                'w-full rounded-[10px] object-cover object-top transition-[max-height] duration-300',
                zoom ? 'max-h-[900px]' : 'max-h-40',
              )}
            />
          </motion.button>
        )}
      </AnimatePresence>

      <Card className="space-y-3 p-3">
        <div className="grid grid-cols-[1fr_88px] gap-2">
          <Field label="Action">
            <Select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as Kind })}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
          </Field>
          {NEEDS_REF.includes(form.type) && (
            <Field label="Ref">
              <Input
                value={form.ref}
                placeholder="e12"
                onChange={(e) => setForm({ ...form, ref: e.target.value })}
                className="font-mono text-[12px]"
              />
            </Field>
          )}
        </div>
        {form.type === 'type' && (
          <Field label="Text">
            <Input value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </Field>
        )}
        {form.type === 'select' && (
          <Field label="Option (value or label)">
            <Input
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          </Field>
        )}
        {form.type === 'press' && (
          <Field label="Key">
            <Select value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })}>
              {['Enter', 'Tab', 'Escape', 'Backspace', 'ArrowDown', 'ArrowUp', 'Space'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
        )}
        {form.type === 'scroll' && (
          <Field label="Direction">
            <Select
              value={form.direction}
              onChange={(e) => setForm({ ...form, direction: e.target.value })}
            >
              {['down', 'up', 'top', 'bottom'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
        )}
        {form.type === 'navigate' && (
          <Field
            label="URL"
            hint="Relative paths resolve against the current page. Must be an allowed domain."
          >
            <Input
              value={form.url}
              placeholder="/cart"
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              className="font-mono text-[12px]"
            />
          </Field>
        )}
        {form.type === 'wait' && (
          <div className="grid grid-cols-[1fr_88px] gap-2">
            <Field label="Until text appears (optional)">
              <Input
                value={form.waitText}
                onChange={(e) => setForm({ ...form, waitText: e.target.value })}
              />
            </Field>
            <Field label="ms">
              <Input
                value={form.ms}
                onChange={(e) => setForm({ ...form, ms: e.target.value })}
                className="font-mono text-[12px]"
              />
            </Field>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            icon={<Play className="size-3.5 fill-current" />}
            loading={busy === 'Action'}
            onClick={() => void execute()}
          >
            Execute
          </Button>
          <AnimatePresence mode="wait">
            {result && (
              <motion.div
                key={result.message}
                initial={{ opacity: 0, x: -4 }}
                animate={{ opacity: 1, x: 0 }}
                className="flex min-w-0 flex-1 items-start gap-1.5 text-[12px]"
              >
                <Badge tone={resultTone}>
                  {result.blocked ? (
                    <>
                      <ShieldAlert className="size-3" /> blocked
                    </>
                  ) : result.ok ? (
                    'ok'
                  ) : (
                    'failed'
                  )}
                </Badge>
                <span className="text-muted min-w-0">
                  {result.message}
                  {result.navigated && <span className="text-info"> · navigated</span>}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Card>

      {obs && (
        <Card className="overflow-hidden">
          <div className="border-line/60 flex items-center gap-2 border-b px-3 py-2">
            <span className="font-medium">Elements</span>
            <span className="text-faint text-[11.5px]">
              {obs.elements.length}
              {obs.truncated ? '+' : ''} · {obs.tookMs} ms
            </span>
            <div className="flex-1" />
            <Button
              variant="ghost"
              size="sm"
              icon={<Copy className="size-3.5" />}
              onClick={() => {
                void navigator.clipboard.writeText(formatObservation(obs));
                toast({ tone: 'pass', title: 'Copied the model view' });
              }}
            >
              Model view
            </Button>
          </div>
          <div className="relative px-3 pt-2">
            <Search className="text-faint pointer-events-none absolute top-1/2 left-5.5 mt-1 size-3.5 -translate-y-1/2" />
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter…"
              className="h-8 pl-7 text-[12px]"
            />
          </div>
          <ul className="max-h-[420px] overflow-y-auto p-1.5">
            {visible.map((e) => (
              <li key={e.ref}>
                <button
                  type="button"
                  onClick={() => pick(e)}
                  className={cn(
                    'group hover:bg-surface-2 flex w-full cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 text-left',
                    form.ref === e.ref && 'bg-accent/10',
                  )}
                >
                  <span className="bg-surface-2 text-accent ring-line mt-px rounded px-1 font-mono text-[10.5px] ring-1">
                    {e.ref}
                  </span>
                  <span className="min-w-0 flex-1 text-[12px] leading-[18px]">
                    <span className={cn('mr-1', e.kind === 'text' ? 'text-faint' : 'text-info')}>
                      {e.role}
                    </span>
                    <span className={cn(e.offscreen && 'opacity-50')}>
                      {e.name || <i className="text-faint">unnamed</i>}
                    </span>
                    {e.value ? (
                      <span className="text-faint ml-1 font-mono text-[11px]">
                        = {JSON.stringify(e.value)}
                      </span>
                    ) : null}
                    {e.disabled && <span className="text-warn ml-1 text-[11px]">disabled</span>}
                  </span>
                  <Crosshair className="text-faint mt-0.5 size-3.5 shrink-0 opacity-0 group-hover:opacity-100" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
