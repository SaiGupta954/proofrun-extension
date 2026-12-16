import { useEffect, useState } from 'react';
import { FileText, FolderKanban, Library, Settings2 } from 'lucide-react';
import { Button, Logo, Segmented } from '@/ui/components';
import { Hero } from '@/ui/three/Hero';

type View = 'library' | 'runs';

/** Reads "#/run/<id>" so the side panel can deep-link a report. */
function useHashRoute() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const runId = /^#\/run\/(.+)$/.exec(hash)?.[1];
  return { runId };
}

export function App() {
  const { runId } = useHashRoute();
  const [view, setView] = useState<View>(runId ? 'runs' : 'library');

  return (
    <div className="ambient min-h-full">
      <header className="glass border-line/60 sticky top-0 z-10 border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-6">
          <Logo />
          <Segmented
            value={view}
            onChange={setView}
            options={[
              {
                value: 'library',
                label: (
                  <>
                    <Library className="size-3.5" /> Test library
                  </>
                ),
              },
              {
                value: 'runs',
                label: (
                  <>
                    <FileText className="size-3.5" /> Reports
                  </>
                ),
              },
            ]}
          />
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

      <main className="mx-auto max-w-6xl px-6 py-12">
        <div className="mx-auto max-w-md text-center">
          <Hero className="mx-auto h-64 w-full" />
          {view === 'library' ? (
            <>
              <h1 className="text-xl font-semibold tracking-[-0.02em]">
                Your test library is empty
              </h1>
              <p className="text-muted mt-2">
                Saved tests, projects, secrets and suites will live here. Save a test from the side
                panel after a run.
              </p>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold tracking-[-0.02em]">
                {runId ? 'Report not found' : 'No reports yet'}
              </h1>
              <p className="text-muted mt-2">
                Each run produces a report with pass/fail per assertion, a step timeline with
                screenshots, console and network issues, and exports to HTML, Markdown and JSON.
              </p>
            </>
          )}
          <div className="text-faint mt-6 inline-flex items-center gap-2 text-[12px]">
            <FolderKanban className="size-3.5" /> Library and reports arrive in Phase 5.
          </div>
        </div>
      </main>
    </div>
  );
}
