import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), onClose());
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 backdrop-blur-[2px] sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-label={title}
            className="bg-surface shadow-pop ring-line w-full max-w-[420px] rounded-2xl p-4 ring-1"
            initial={{ y: 16, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 12, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            <div className="mb-3 flex items-center">
              <div className="flex-1 text-[14px] font-semibold">{title}</div>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="text-faint hover:text-fg hover:bg-surface-2 cursor-pointer rounded-md p-1"
              >
                <X className="size-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Small anchored dropdown menu. */
export function Menu({
  open,
  onClose,
  items,
  align = 'right',
}: {
  open: boolean;
  onClose: () => void;
  items: {
    label: string;
    icon?: ReactNode;
    onSelect: () => void;
    danger?: boolean;
    hint?: string;
  }[];
  align?: 'left' | 'right';
}) {
  useEffect(() => {
    if (!open) return;
    const close = () => onClose();
    const t = setTimeout(() => window.addEventListener('click', close), 0);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => {
      clearTimeout(t);
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="menu"
          initial={{ opacity: 0, y: -4, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.12 }}
          className={`bg-surface shadow-pop ring-line absolute z-40 mt-1 min-w-[200px] rounded-xl p-1 ring-1 ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              type="button"
              onClick={() => {
                onClose();
                it.onSelect();
              }}
              className={`hover:bg-surface-2 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] ${it.danger ? 'text-fail' : ''}`}
            >
              <span className="text-muted">{it.icon}</span>
              <span className="flex-1">{it.label}</span>
              {it.hint && <span className="text-faint text-[11px]">{it.hint}</span>}
            </button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
