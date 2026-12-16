import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  MessageSquareText,
  MousePointerClick,
  PanelRight,
} from 'lucide-react';
import { DEMO_TEST } from '@/shared/examples';
import { useSettings } from '../hooks/useSettings';
import { Button, Card, Kbd, Logo } from '../components';
import { Hero } from '../three/Hero';
import { ProviderSettings } from '../settings/ProviderSettings';
import { cn } from '../lib/cn';

const FEATURES = [
  {
    icon: MessageSquareText,
    title: 'Describe it',
    body: 'Write the test the way you would tell a teammate.',
  },
  {
    icon: MousePointerClick,
    title: 'Watch it run',
    body: 'An agent clicks, types and checks results in your tab.',
  },
  {
    icon: Camera,
    title: 'Get proof',
    body: 'Pass/fail per assertion with screenshots, console and network evidence.',
  },
];

const variants = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 28 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir * -28 }),
};

export function Onboarding({
  variant = 'panel',
  onDone,
}: {
  variant?: 'panel' | 'page';
  onDone?: () => void;
}) {
  const [[step, dir], setStep] = useState<[number, number]>([0, 1]);
  const { update } = useSettings();
  const page = variant === 'page';
  const go = (to: number) => setStep([to, to > step ? 1 : -1]);

  const finish = async () => {
    await update({ onboarded: true });
    onDone?.();
  };

  const openPanel = async () => {
    const win = await chrome.windows.getCurrent();
    if (win.id !== undefined) await chrome.sidePanel.open({ windowId: win.id });
    await finish();
  };

  return (
    <div
      className={cn(
        'flex h-full flex-col',
        page ? 'mx-auto max-w-xl px-6 py-10' : 'px-4 pt-4 pb-3',
      )}
    >
      <div className="flex items-center justify-between">
        <Logo />
        <div className="flex gap-1.5" aria-label={`Step ${step + 1} of 3`}>
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              animate={{ width: i === step ? 20 : 6, opacity: i <= step ? 1 : 0.35 }}
              className="bg-accent h-1.5 rounded-full"
            />
          ))}
        </div>
      </div>

      <div className="relative flex-1 overflow-x-hidden overflow-y-auto">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.section
            key={step}
            custom={dir}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="py-4"
          >
            {step === 0 && (
              <div>
                <Hero className={page ? 'h-72' : 'h-56'} />
                <h1
                  className={cn(
                    'font-semibold tracking-[-0.02em]',
                    page ? 'text-3xl' : 'text-[22px] leading-7',
                  )}
                >
                  <span className="text-gradient">Tests in plain English.</span>
                  <br />
                  Proof in every step.
                </h1>
                <p className="text-muted mt-2">
                  Proofrun is an AI QA tester that lives in your browser. It runs your test in the
                  current tab and shows you exactly what broke.
                </p>
                <div className="mt-5 space-y-2">
                  {FEATURES.map((f, i) => (
                    <motion.div
                      key={f.title}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 + i * 0.07 }}
                    >
                      <Card className="flex items-start gap-3 p-3">
                        <span className="bg-accent/14 text-accent grid size-8 shrink-0 place-items-center rounded-lg">
                          <f.icon className="size-4" />
                        </span>
                        <span>
                          <span className="block font-medium">{f.title}</span>
                          <span className="text-muted block text-[12px]">{f.body}</span>
                        </span>
                      </Card>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}

            {step === 1 && (
              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Choose your model</h2>
                <p className="text-muted mt-1 mb-4">
                  Ollama runs a model on your own computer for free. Cloud providers need your own
                  key and bill you per use. Either way there is no Proofrun server.
                </p>
                <ProviderSettings compact={!page} />
              </div>
            )}

            {step === 2 && (
              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Try the demo test</h2>
                <p className="text-muted mt-1 mb-4">
                  A demo store with switchable bugs ships with Proofrun. Here is the test you will
                  run:
                </p>
                <Card className="p-3.5">
                  <div className="text-faint mb-2 text-[11px] font-medium tracking-wide uppercase">
                    Demo test
                  </div>
                  <p className="leading-relaxed">
                    {DEMO_TEST.split(/(\{\{[A-Z_]+\}\})/).map((part, i) =>
                      /^\{\{/.test(part) ? (
                        <span
                          key={i}
                          className="bg-accent/14 text-accent rounded px-1 font-mono text-[12px]"
                        >
                          {part}
                        </span>
                      ) : (
                        part
                      ),
                    )}
                  </p>
                </Card>
                <ol className="text-muted mt-4 space-y-2.5">
                  <li className="flex gap-2.5">
                    <StepNum n={1} />
                    <span>
                      Start the demo store:{' '}
                      <code className="bg-surface-2 text-fg rounded px-1.5 py-0.5 font-mono text-[12px]">
                        pnpm demo
                      </code>
                      <span className="text-faint block text-[11.5px]">
                        It runs at localhost:4173. Demo login: demo@proofrun.test / proofrun-demo
                      </span>
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <StepNum n={2} />
                    <span>Open it in a tab, then open the Proofrun side panel.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <StepNum n={3} />
                    <span>
                      Paste the test and press <Kbd>⌘</Kbd> <Kbd>↵</Kbd>, or add all five demo tests
                      from the Library tab.
                    </span>
                  </li>
                </ol>
              </div>
            )}
          </motion.section>
        </AnimatePresence>
      </div>

      <div className="border-line/60 flex items-center justify-between gap-2 border-t pt-3">
        {step > 0 ? (
          <Button
            variant="ghost"
            icon={<ArrowLeft className="size-4" />}
            onClick={() => go(step - 1)}
          >
            Back
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => void finish()}>
            Skip
          </Button>
        )}
        {step < 2 ? (
          <Button variant="primary" onClick={() => go(step + 1)}>
            {step === 0 ? 'Get started' : 'Continue'} <ArrowRight className="size-4" />
          </Button>
        ) : page ? (
          <Button
            variant="primary"
            icon={<PanelRight className="size-4" />}
            onClick={() => void openPanel()}
          >
            Open side panel
          </Button>
        ) : (
          <Button
            variant="primary"
            icon={<Check className="size-4" />}
            onClick={() => void finish()}
          >
            Start testing
          </Button>
        )}
      </div>
    </div>
  );
}

function StepNum({ n }: { n: number }) {
  return (
    <span className="bg-surface-2 text-fg ring-line grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ring-1">
      {n}
    </span>
  );
}
