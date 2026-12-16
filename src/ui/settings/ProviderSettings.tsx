import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  PlugZap,
  XCircle,
} from 'lucide-react';
import { PROVIDERS } from '@/llm/catalog';
import { send, type TestConnectionResult } from '@/shared/messages';
import { PROVIDER_IDS, type ProviderId } from '@/shared/settings';
import { useSettings } from '../hooks/useSettings';
import { Badge, Button, Field, Input } from '../components';
import { cn } from '../lib/cn';

function ProviderDot({ id }: { id: ProviderId }) {
  const hue = PROVIDERS[id].hue;
  return (
    <span
      className="size-2 shrink-0 rounded-full"
      style={{
        background: id === 'ollama' ? 'hsl(var(--fg))' : `hsl(${hue} 85% 62%)`,
        boxShadow: `0 0 10px hsl(${hue} 85% 62% / .6)`,
      }}
    />
  );
}

export function ProviderSettings({ compact }: { compact?: boolean }) {
  const { settings, update } = useSettings();
  const [results, setResults] = useState<Partial<Record<ProviderId, TestConnectionResult>>>({});
  const [testing, setTesting] = useState(false);
  const [reveal, setReveal] = useState(false);

  const active = settings.activeProvider;
  const meta = PROVIDERS[active];
  const cfg = settings.providers[active];
  const result = results[active];
  const models = Array.from(new Set([...(result?.models ?? []), ...meta.suggestedModels]));

  const patchCfg = (patch: Partial<typeof cfg>) =>
    update((s) => ({
      ...s,
      providers: { ...s.providers, [active]: { ...s.providers[active], ...patch } },
    }));

  const test = async () => {
    setTesting(true);
    try {
      const r = await send('provider:test', {
        provider: active,
        apiKey: cfg.apiKey,
        baseUrl: cfg.baseUrl,
      });
      setResults((prev) => ({ ...prev, [active]: r }));
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [active]: {
          ok: false,
          latencyMs: 0,
          models: [],
          error: err instanceof Error ? err.message : String(err),
        },
      }));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
        {PROVIDER_IDS.map((id) => {
          const p = PROVIDERS[id];
          const selected = id === active;
          const ok = results[id]?.ok;
          return (
            <button
              key={id}
              type="button"
              onClick={() => void update({ activeProvider: id })}
              className={cn(
                'card relative cursor-pointer p-3 text-left transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5',
                selected ? 'shadow-glow' : 'hover:shadow-pop',
              )}
            >
              <div className="flex items-center gap-2">
                <ProviderDot id={id} />
                <span className="font-semibold">{p.name}</span>
                {ok && <CheckCircle2 className="text-pass ml-auto size-3.5" />}
              </div>
              <div className="text-faint mt-1 text-[11.5px]">
                {p.vendor}
                {p.needsKey ? '' : ' · no key'}
              </div>
              {selected && (
                <motion.span
                  layoutId="provider-active"
                  className="ring-accent/70 absolute inset-0 rounded-(--radius-card) ring-1"
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                />
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={active}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
          className="space-y-3"
        >
          {meta.needsKey && (
            <Field
              label="API key"
              aside={
                meta.keyUrl && (
                  <a
                    href={meta.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent inline-flex items-center gap-1 hover:underline"
                  >
                    Get a key <ExternalLink className="size-3" />
                  </a>
                )
              }
              hint={
                <span className="inline-flex items-center gap-1">
                  <Lock className="size-3" /> Stored only in this browser. Never logged, never
                  exported.
                </span>
              }
            >
              <div className="relative">
                <KeyRound className="text-faint pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
                <Input
                  type={reveal ? 'text' : 'password'}
                  value={cfg.apiKey}
                  placeholder={meta.keyPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => void patchCfg({ apiKey: e.target.value })}
                  className="pr-9 pl-8 font-mono text-[12px]"
                />
                <button
                  type="button"
                  aria-label={reveal ? 'Hide key' : 'Show key'}
                  onClick={() => setReveal((v) => !v)}
                  className="text-faint hover:text-fg absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-md"
                >
                  {reveal ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
            </Field>
          )}

          {active === 'ollama' && (
            <Field label="Server URL" hint={meta.note}>
              <Input
                value={cfg.baseUrl ?? ''}
                placeholder="http://localhost:11434"
                onChange={(e) => void patchCfg({ baseUrl: e.target.value })}
                className="font-mono text-[12px]"
              />
            </Field>
          )}

          <Field
            label="Model"
            hint={
              result?.ok
                ? `${result.models.length} models available on this account.`
                : 'Type any model ID, or test the connection to load the list.'
            }
          >
            <Input
              list={`models-${active}`}
              value={cfg.model}
              onChange={(e) => void patchCfg({ model: e.target.value })}
              spellCheck={false}
              className="font-mono text-[12px]"
            />
            <datalist id={`models-${active}`}>
              {models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="outline"
              icon={<PlugZap className="size-4" />}
              loading={testing}
              onClick={() => void test()}
            >
              Test connection
            </Button>
            <AnimatePresence mode="wait">
              {result && !testing && (
                <motion.div
                  key={`${result.ok}-${result.latencyMs}`}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  className="min-w-0 flex-1"
                >
                  {result.ok ? (
                    <Badge tone="pass" dot>
                      Connected · {result.latencyMs} ms
                    </Badge>
                  ) : (
                    <div className="text-fail flex items-start gap-1.5 text-[12px]">
                      <XCircle className="mt-0.5 size-3.5 shrink-0" />
                      <span>
                        {result.error}
                        {result.hint && <span className="text-muted block">{result.hint}</span>}
                      </span>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export { ProviderDot };
