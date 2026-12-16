import '@/assets/styles.css';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { initSettings } from './hooks/useSettings';
import { useApplyTheme } from './hooks/useTheme';
import { Toaster } from './components';

function Shell({ children }: { children: ReactNode }) {
  useApplyTheme();
  return (
    <MotionConfig reducedMotion="user">
      {children}
      <Toaster />
    </MotionConfig>
  );
}

/** Shared bootstrap for every React page (side panel, options, report, welcome). */
export function mount(node: ReactNode): void {
  initSettings();
  const el = document.getElementById('root');
  if (!el) throw new Error('#root missing');
  createRoot(el).render(
    <StrictMode>
      <Shell>{node}</Shell>
    </StrictMode>,
  );
}
