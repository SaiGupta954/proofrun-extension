import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bug,
  FlaskConical,
  Library,
  Moon,
  Play,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Sun,
} from 'lucide-react';
import { PROVIDERS } from '@/llm/catalog';
import { isUrlAllowed, looksLikeProduction } from '@/shared/domains';
import { EXAMPLE_PROMPTS } from '@/shared/examples';
import { send } from '@/shared/messages';
import { Badge, Button, Card, Kbd, Logo, Segmented, Textarea } from '@/ui/components';
import { DebugView } from './DebugView';
import { useActiveTab } from '@/ui/hooks/useActiveTab';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { Onboarding } from '@/ui/onboarding/Onboarding';
import { ProviderDot } from '@/ui/settings/ProviderSettings';
import { Hero } from '@/ui/three/Hero';

export function App() {
  const { settings, loaded } = useSettings();
  if (!loaded) return null;
  return settings.onboarded ? <Main /> : <Onboarding variant="panel" />;
}

function Main() {
  const { settings, update } = useSettings();
  const tab = useActiveTab();
  const [draft, setDraft] = useState('');
  const [view, setView] = useState<'test' | 'debug'>('test');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const provider = settings.providers[settings.activeProvider];
  const needsKey = PROVIDERS[settings.activeProvider].needsKey && !provider.apiKey;

  const url = tab?.url ?? '';
  const isWeb = /^https?:/.test(url);
  const allowed = isWeb && isUrlAllowed(url, settings.allowedDomains);
  const prodLike = isWeb && looksLikeProduction(url);

  const run = () => {
    if (!draft.trim()) return inputRef.current?.focus();
    // The agent loop arrives in Phase 3; for now Run validates the setup.
    if (needsKey)
      return toast({
        tone: 'warn',
        title: 'Add an API key first',
        body: 'Open Settings to choose a model.',
      });
    if (!allowed)
      return toast({
        tone: 'warn',
        title: 'This site is not on your allowed list',
        body: 'Add it under Settings → Safety.',
      });
    toast({ tone: 'info', title: 'Ready to run', body: 'The agent loop lands in Phase 3.' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && view === 'test') {
        e.preventDefault();
        run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleTheme = () => void update({ theme: settings.theme === 'light' ? 'dark' : 'light' });

  return (
    <div className="ambient flex h-full flex-col">
      <header className="flex items-center gap-1 px-3 pt-3 pb-2">
        <Logo />
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Test library"
          title="Test library"
          onClick={() => void send('ui:openReport', {})}
        >
          <Library className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          title="Toggle theme"
          onClick={toggleTheme}
        >
          {settings.theme === 'light' ? <Moon className="size-4" /> : <Sun className="size-4" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Settings"
          title="Settings"
          onClick={() => void chrome.runtime.openOptionsPage()}
        >
          <Settings2 className="size-4" />
        </Button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        {/* Target tab */}
        <Card className="flex items-center gap-2.5 px-3 py-2.5">
          {tab?.favIconUrl ? (
            <img src={tab.favIconUrl} alt="" className="size-4 rounded-sm" />
          ) : (
            <span className="bg-surface-2 ring-line size-4 rounded-sm ring-1" />
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium">{tab?.title || 'No tab'}</div>
            <div className="text-faint truncate font-mono text-[11px]">{url || '—'}</div>
          </div>
          {isWeb ? (
            allowed ? (
              <Badge tone="pass">
                <ShieldCheck className="size-3" /> Allowed
              </Badge>
            ) : (
              <Badge tone="neutral">
                <ShieldOff className="size-3" /> Not allowed
              </Badge>
            )
          ) : (
            <Badge tone="neutral">Not a web page</Badge>
          )}
        </Card>

        <AnimatePresence>
          {prodLike && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
            >
              <div className="bg-warn/10 ring-warn/30 flex gap-2.5 rounded-xl px-3 py-2.5 text-[12px] ring-1">
                <AlertTriangle className="text-warn mt-0.5 size-4 shrink-0" />
                <div>
                  <div className="text-warn font-medium">This looks like a production site</div>
                  <div className="text-muted">
                    Proofrun is meant for local and staging apps. Real accounts and real data could
                    be affected.
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <Segmented
          className="w-full [&>button]:flex-1 [&>button]:justify-center"
          value={view}
          onChange={setView}
          options={[
            {
              value: 'test',
              label: (
                <>
                  <FlaskConical className="size-3.5" /> Test
                </>
              ),
            },
            {
              value: 'debug',
              label: (
                <>
                  <Bug className="size-3.5" /> Debug
                </>
              ),
            },
          ]}
        />

        {view === 'debug' ? (
          // Keyed by tab: element refs belong to one page.
          <DebugView key={tab?.id} tab={tab} />
        ) : (
          <>
            {/* Composer */}
            <Card className="p-2.5">
              <Textarea
                ref={inputRef}
                rows={5}
                value={draft}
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
                  <span className="truncate font-mono text-[11.5px]">
                    {provider.model || 'no model'}
                  </span>
                </button>
                <div className="flex-1" />
                <Button
                  variant="primary"
                  onClick={run}
                  icon={<Play className="size-3.5 fill-current" />}
                >
                  Run <Kbd className="ml-0.5">⌘↵</Kbd>
                </Button>
              </div>
            </Card>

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

            {/* Empty state */}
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
          </>
        )}
      </div>
    </div>
  );
}
