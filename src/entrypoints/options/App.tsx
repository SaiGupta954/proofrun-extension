import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  Cpu,
  HardDrive,
  KeyRound,
  Palette,
  PlayCircle,
  RotateCcw,
  Shield,
  type LucideIcon,
} from 'lucide-react';
import { Button, Card, Field, Input, Logo, Segmented, Switch } from '@/ui/components';
import { pricingKey } from '@/shared/cost';
import { say } from '@/shared/voice';
import { openMicPermission } from '@/ui/hooks/useVoiceInput';
import { useSettings } from '@/ui/hooks/useSettings';
import { toast } from '@/ui/hooks/useToast';
import { DomainsEditor } from '@/ui/settings/DomainsEditor';
import { ProviderSettings } from '@/ui/settings/ProviderSettings';
import { SecretsEditor } from '@/ui/settings/SecretsEditor';
import { cn } from '@/ui/lib/cn';

const SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'model', label: 'Model', icon: Cpu },
  { id: 'safety', label: 'Safety', icon: Shield },
  { id: 'secrets', label: 'Test secrets', icon: KeyRound },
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

/** Optional token prices for the active model, used for cost estimates. */
function PricingField() {
  const { settings, update } = useSettings();
  const provider = settings.activeProvider;
  const model = settings.providers[provider].model;
  const key = pricingKey(provider, model);
  const price = settings.pricing[key] ?? { input: 0, output: 0 };
  const set = (patch: Partial<typeof price>) =>
    void update((s) => ({ ...s, pricing: { ...s.pricing, [key]: { ...price, ...patch } } }));
  const num = (v: string) => Math.max(0, Number(v) || 0);
  return (
    <Field
      label={`Token prices for ${model || 'the active model'} (USD per 1M tokens)`}
      hint="Optional. Copy them from your provider's pricing page to see estimated cost per run. Leave at 0 to show tokens only."
    >
      <div className="flex items-center gap-2">
        <span className="text-faint text-[12px]">Input $</span>
        <Input
          type="number"
          min={0}
          step="0.01"
          value={price.input || ''}
          placeholder="0"
          onChange={(e) => set({ input: num(e.target.value) })}
          className="w-24"
        />
        <span className="text-faint ml-2 text-[12px]">Output $</span>
        <Input
          type="number"
          min={0}
          step="0.01"
          value={price.output || ''}
          placeholder="0"
          onChange={(e) => set({ output: num(e.target.value) })}
          className="w-24"
        />
      </div>
    </Field>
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
            id="secrets"
            title="Test secrets"
            description={
              <>
                Write <code className="text-fg">{'{{TEST_PASSWORD}}'}</code> in a test and Proofrun
                types the real value locally. The model only ever sees the placeholder; values are
                masked in screenshots sent to it, in the timeline and in exports. Stored only in
                this browser.
              </>
            }
          >
            <SecretsEditor />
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
                  <div className="flex items-center gap-2 font-medium">Record video</div>
                  <div className="text-muted text-[12px]">
                    Capture a WebM of the tab during each run (stored on this device).
                  </div>
                </div>
                <Switch
                  label="Record video"
                  checked={settings.recordVideo}
                  onChange={(v) => void update({ recordVideo: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">Capture console and network</div>
                  <div className="text-muted text-[12px]">
                    Records console errors and failed requests through chrome.debugger. Chrome shows
                    a “debugging this browser” banner during runs.
                  </div>
                </div>
                <Switch
                  label="Capture console and network"
                  checked={settings.captureTelemetry}
                  onChange={(v) => void update({ captureTelemetry: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">Replay saved tests from cache</div>
                  <div className="text-muted text-[12px]">
                    When a saved test passes, its steps are remembered. Later runs replay them
                    without the model (faster, no tokens) and hand over to the AI wherever the page
                    changed. Checks are always re-verified on the current page.
                  </div>
                </div>
                <Switch
                  label="Replay saved tests from cache"
                  checked={settings.replayCache}
                  onChange={(v) => void update({ replayCache: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">Send screenshots to local models</div>
                  <div className="text-muted text-[12px]">
                    Off (faster): a local Ollama model gets the list of buttons, fields and text on
                    the page. On: it also gets a screenshot each step, which can add 30 seconds or
                    more per step on a laptop. Cloud models always get screenshots.
                  </div>
                </div>
                <Switch
                  label="Send screenshots to local models"
                  checked={settings.localScreenshots}
                  onChange={(v) => void update({ localScreenshots: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">Read results aloud</div>
                  <div className="text-muted text-[12px]">
                    When a test or suite finishes, Proofrun says the verdict and what went wrong,
                    using a voice on this computer. Secrets are never read out.{' '}
                    <button
                      type="button"
                      className="text-accent underline-offset-2 hover:underline"
                      onClick={async () => {
                        const ok = await say(
                          'Login works: failed. A welcome message is shown. Saw: Invalid email or password.',
                        );
                        if (!ok)
                          toast({
                            tone: 'warn',
                            title: 'No local voice found',
                            body: 'Add a voice in System Settings → Accessibility → Spoken Content.',
                          });
                      }}
                    >
                      Play a sample
                    </button>
                  </div>
                </div>
                <Switch
                  label="Read results aloud"
                  checked={settings.speakResults}
                  onChange={(v) => void update({ speakResults: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">Run voice commands right away</div>
                  <div className="text-muted text-[12px]">
                    After you speak with 🎤, Proofrun plans and starts at once, without the plan
                    review. Turn off to check the plan first.{' '}
                    <button
                      type="button"
                      className="text-accent underline-offset-2 hover:underline"
                      onClick={() => void openMicPermission()}
                    >
                      Allow the microphone
                    </button>
                  </div>
                </div>
                <Switch
                  label="Run voice commands right away"
                  checked={settings.voiceAutoRun}
                  onChange={(v) => void update({ voiceAutoRun: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium">Use Google’s speech service when needed</div>
                  <div className="text-muted text-[12px]">
                    Proofrun turns speech into text on this computer when Chrome can. If it can’t,
                    this lets Chrome send your voice to Google (free) while 🎤 is on.
                  </div>
                </div>
                <Switch
                  label="Use Google’s speech service when needed"
                  checked={settings.voiceCloudOk}
                  onChange={(v) => void update({ voiceCloudOk: v })}
                />
              </div>
              <PricingField />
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
            description="Settings, API keys and test secrets live in chrome.storage.local. Tests, runs, screenshots and videos live in IndexedDB on this device. Nothing is sent anywhere except to the model provider you chose."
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
