import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useToast, type ToastTone } from '../hooks/useToast';
import { cn } from '../lib/cn';

const icons: Record<ToastTone, typeof Info> = {
  info: Info,
  pass: CheckCircle2,
  fail: XCircle,
  warn: AlertTriangle,
};
const colors: Record<ToastTone, string> = {
  info: 'text-info',
  pass: 'text-pass',
  fail: 'text-fail',
  warn: 'text-warn',
};

export function Toaster() {
  const { toasts, dismiss } = useToast();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex flex-col items-center gap-2 px-3">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = icons[t.tone];
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              onClick={() => dismiss(t.id)}
              className="glass shadow-pop pointer-events-auto flex w-full max-w-sm cursor-pointer items-start gap-2.5 rounded-xl px-3.5 py-3"
            >
              <Icon className={cn('mt-0.5 size-4 shrink-0', colors[t.tone])} />
              <div className="min-w-0">
                <div className="font-medium">{t.title}</div>
                {t.body && <div className="text-muted mt-0.5 text-[12px]">{t.body}</div>}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
