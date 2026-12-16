import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bug,
  FileText,
  FlaskConical,
  Library,
  Moon,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Sun,
} from 'lucide-react';
import { isUrlAllowed, looksLikeProduction } from '@/shared/domains';
import { send } from '@/shared/messages';
import { Badge, Button, Card, Logo, Segmented } from '@/ui/components';
import { DebugView } from './DebugView';
import { LibraryView } from './LibraryView';
import { TestView } from './TestView';
import { useActiveTab } from '@/ui/hooks/useActiveTab';
import { useSettings } from '@/ui/hooks/useSettings';
import { Onboarding } from '@/ui/onboarding/Onboarding';

export function App() {
  const { settings, loaded } = useSettings();
  if (!loaded) return null;
  return settings.onboarded ? <Main /> : <Onboarding variant="panel" />;
}

function Main() {
  const { settings, update } = useSettings();
  const tab = useActiveTab();
  const [view, setView] = useState<'test' | 'library' | 'debug'>('test');

  const url = tab?.url ?? '';
  const isWeb = /^https?:/.test(url);
  const allowed = isWeb && isUrlAllowed(url, settings.allowedDomains);
  const prodLike = isWeb && looksLikeProduction(url);

  const toggleTheme = () => void update({ theme: settings.theme === 'light' ? 'dark' : 'light' });

  return (
    <div className="ambient flex h-full flex-col">
      <header className="flex items-center gap-1 px-3 pt-3 pb-2">
        <Logo />
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Reports"
          title="Reports"
          onClick={() => void send('ui:openReport', {})}
        >
          <FileText className="size-4" />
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
              <button
                type="button"
                title="Not on your allowed list: tasks start in a new tab and this page is never read. Click to let Proofrun use this site."
                className="bg-surface-2 text-muted hover:text-fg ring-line inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] ring-1"
                onClick={() => {
                  const host = new URL(url).hostname;
                  if (
                    !confirm(
                      `Let Proofrun read and act on ${host}?\n\nIt is added to your allowed sites (Settings → Safety).`,
                    )
                  )
                    return;
                  void update({ allowedDomains: [...settings.allowedDomains, host] });
                }}
              >
                <ShieldOff className="size-3" /> Allow site
              </button>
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
              value: 'library',
              label: (
                <>
                  <Library className="size-3.5" /> Library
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
        ) : view === 'library' ? (
          <LibraryView tab={tab} allowed={allowed} onOpenTest={() => setView('test')} />
        ) : (
          <TestView tab={tab} allowed={allowed} />
        )}
      </div>
    </div>
  );
}
