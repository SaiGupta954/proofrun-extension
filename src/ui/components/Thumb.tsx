import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ImageOff } from 'lucide-react';
import { getMedia } from '@/shared/db';
import { cn } from '../lib/cn';

// Object URLs are cached for the page's lifetime; screenshots never change.
const cache = new Map<string, Promise<{ thumb: string; full: string } | null>>();
function load(id: string) {
  let p = cache.get(id);
  if (!p) {
    p = getMedia(id).then((m) =>
      m ? { thumb: URL.createObjectURL(m.thumb), full: URL.createObjectURL(m.full) } : null,
    );
    cache.set(id, p);
  }
  return p;
}

/** Screenshot thumbnail from IndexedDB; click to view full size. */
export function Thumb({ id, className }: { id?: string; className?: string }) {
  const [urls, setUrls] = useState<{ thumb: string; full: string } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    if (id) void load(id).then((u) => live && setUrls(u));
    return () => {
      live = false;
    };
  }, [id]);

  if (!id || !urls)
    return (
      <div
        className={cn(
          'bg-surface-2 ring-line grid shrink-0 place-items-center rounded-lg ring-1',
          className,
        )}
      >
        {!id && <ImageOff className="text-faint size-3.5" />}
      </div>
    );
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'ring-line hover:ring-accent/60 shrink-0 cursor-zoom-in overflow-hidden rounded-lg ring-1 transition',
          className,
        )}
      >
        <img src={urls.thumb} alt="Step screenshot" className="size-full object-cover object-top" />
      </button>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-50 grid cursor-zoom-out place-items-center bg-black/70 p-3 backdrop-blur-sm"
            >
              <motion.img
                initial={{ scale: 0.94 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0.96 }}
                src={urls.full}
                alt="Screenshot"
                className="shadow-pop max-h-full max-w-full rounded-xl"
              />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
