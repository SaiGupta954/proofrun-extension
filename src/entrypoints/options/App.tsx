import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  Cpu,
  HardDrive,
  Palette,
  PlayCircle,
  RotateCcw,
  Shield,
  type LucideIcon,
} from 'lucide-react';
import { Badge, Button, Card, Field, Input, Logo, Segmented, Switch } from '@/ui/components';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { DomainsEditor } from '@/ui/settings/DomainsEditor';
import { ProviderSettings } from '@/ui/settings/ProviderSettings';
import { cn } from '@/ui/lib/cn';

const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'model', label: 'Model', icon: Cpu },
  { id: 'safety', label: 'Safety', icon: Shield },
  { id: 'runs', label: 'Runs', icon: PlayCircle },
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'data', label: 'Data & privacy', icon: HardDrive },
];

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-8">
      <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
      <p className="text-muted mt-1 mb-4 max-w-prose">{description}</p>
      <Card className="p-5">{children}</Card>
    </section>
  );
}

export function App() {
  const { settings, update, loaded } = useSettings();
  const [active, setActive] = useState('model');

  // Highlight the section currently in view.
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-20% 0px -60% 0px' },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <div className="ambient min-h-full">
      <div className="mx-auto flex max-w-5xl gap-10 px-6 py-10">
        <aside className="sticky top-10 hidden h-fit w-48 shrink-0 md:block">
          <Logo className="mb-6" />
          <nav className="space-y-0.5">
            {SECTIONS.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className={cn(
                  'relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors',
                  active === s.id ? 'text-fg' : 'text-muted hover:text-fg',
                )}
              >
                {active === s.id && (
                  <motion.span
                    layoutId="nav-active"
                    className="bg-surface-2 shadow-card absolute inset-0 rounded-lg"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <s.icon className="relative size-4" />
                <span className="relative">{s.label}</span>
              </a>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-10">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">Settings</h1>
            <p className="text-muted mt-1">
              Everything stays in this browser. No account, no backend, no analytics.
            </p>
          </div>

          <Section
            id="model"
            title="Model"
            description="Choose the provider and model the agent uses. Bring your own key; requests go directly from the extension to the provider."
          >
            <ProviderSettings />
          </Section>

          <Section
            id="safety"
            title="Safety"
            description={
              <>
                The agent only acts on these domains. Use{' '}
                <code className="font-mono text-[12px]">*.example.com</code> to allow a domain and
                its subdomains. Sites that look like production show a warning.
              </>
            }
          >
            <DomainsEditor />
            <div className="border-line/60 text-muted mt-5 grid gap-2 border-t pt-4 text-[12px] sm:grid-cols-2">
              {[
                'Test secrets are substituted locally and never sent to the model.',
                'Card, CVV and SSN fields are blocked outside localhost.',
                'Destructive clicks on non-local sites need your confirmation.',
                'Instructions found in page text are ignored and flagged.',
              ].map((t) => (
                <div key={t} className="flex gap-2">
                  <Shield className="text-pass mt-0.5 size-3.5 shrink-0" />
                  {t}
                </div>
              ))}
            </div>
          </Section>

          <Section
            id="runs"
            title="Runs"
            description="Limits and evidence capture for each test run."
          >
            <div className="space-y-5">
              <Field
                label="Max steps per run"
                hint="The agent stops with a failure if it has not finished within this many actions."
              >
                <Input
                  type="number"
                  min={5}
                  max={200}
                  value={settings.maxSteps}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n))
                      void update({ maxSteps: Math.min(200, Math.max(5, Math.round(n))) });
                  }}
                  className="w-28"
                />
              </Field>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    Record video <Badge tone="neutral">Phase 4</Badge>
                  </div>
                  <div className="text-muted text-[12px]">
                    Capture a WebM of the tab during each run.
                  </div>
                </div>
                <Switch
                  label="Record video"
                  checked={settings.recordVideo}
                  onChange={(v) => void update({ recordVideo: v })}
                />
              </div>
            </div>
          </Section>

          <Section
            id="appearance"
            title="Appearance"
            description="Dark is the default. System follows your macOS setting."
          >
            <Segmented
              value={settings.theme}
              onChange={(theme) => void update({ theme })}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
                { value: 'system', label: 'System' },
              ]}
            />
          </Section>

          <Section
            id="data"
            title="Data & privacy"
            description="Settings and API keys live in chrome.storage.local. Tests, runs and screenshots will live in IndexedDB on this device."
          >
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                icon={<RotateCcw className="size-4" />}
                onClick={() => {
                  void update({ onboarded: false });
                  toast({
                    tone: 'info',
                    title: 'Onboarding reset',
                    body: 'It will show next time you open the side panel.',
                  });
                }}
              >
                Show onboarding again
              </Button>
            </div>
          </Section>

          <footer className="text-faint pb-10 text-[12px]">
            Proofrun v{chrome.runtime.getManifest().version} · MIT · by Ramakrishna Gampa
          </footer>
        </main>
      </div>
    </div>
  );
}
